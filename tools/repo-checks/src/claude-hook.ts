// Claude Code 훅 판정: 도구 호출(PreToolUse) 하나를 보고 "막을지, 이유는 무엇인지"를 돌려주는 순수 함수(#100, 스펙 #92).
// 쓰는 곳: hook.ts(stdin 실행기) ← .claude/settings.json의 PreToolUse 훅. 디스크·git·환경을 읽지 않는다.
// 막는 것: ① 되돌리기 어려운 git 명령(강제 푸시, reset --hard, clean -f, branch -D) ② 원격 DB를 지우는 supabase 명령
// ③ `.env*`(`.env.example` 제외)와 `.private/` 쓰기(Write·Edit 도구와, 쓰기 명령이 든 Bash).
// 주의: 정규식 휴리스틱이라 `bash -c "..."`처럼 감싼 명령이나 변수로 만든 경로는 놓칠 수 있다. 실수 방지용이지 보안 경계가 아니다.

/** PreToolUse 훅이 받는 JSON 중 판정에 쓰는 부분. */
export type HookInput = {
  tool_name?: string;
  tool_input?: { command?: unknown; file_path?: unknown; notebook_path?: unknown };
};

/** 차단 결과. `null`이면 통과. reason은 Claude에게 돌려주는 한국어 안내다. */
export type HookBlock = { reason: string } | null;

const FILE_TOOLS = new Set(['Write', 'Edit', 'MultiEdit', 'NotebookEdit']);

/** 경로가 비밀 파일(.env*, .private/ 아래)이면 true. `.env.example`은 커밋하는 예시라 허용한다. */
export function isSecretPath(path: string): boolean {
  const norm = path.replace(/\\/g, '/');
  if (/(^|\/)\.private(\/|$)/.test(norm)) return true;
  const base = norm.split('/').pop() ?? '';
  return /^\.env/.test(base) && base !== '.env.example';
}

// 하위 명령에 따옴표·백슬래시를 쓰지 않은 `git ...` 한 덩어리를 본다(; && | 로 이어진 명령은 각각 따로 본다).
const GIT_RULES: { test: (args: string) => boolean; reason: string }[] = [
  {
    test: (a) => /^push\b/.test(a) && /(\s--force\b|\s--force-with-lease\b|\s-[a-zA-Z]*f[a-zA-Z]*\b|\s\+\S)/.test(a),
    reason: '강제 푸시(git push --force, -f, +ref)는 원격 기록을 덮어씁니다.',
  },
  { test: (a) => /^reset\b.*\s--hard\b/.test(a), reason: 'git reset --hard는 커밋하지 않은 변경을 지웁니다.' },
  { test: (a) => /^clean\b.*\s-[a-zA-Z]*f/.test(a), reason: 'git clean -f는 추적하지 않는 파일을 지웁니다.' },
  { test: (a) => /^branch\b.*\s-D\b/.test(a), reason: 'git branch -D는 머지되지 않은 브랜치를 강제로 지웁니다.' },
];

/** 값을 다음 토큰으로 받는 git 전역 옵션. 여기 없는 옵션은 값이 없다고 보고 한 토큰만 건너뛴다. */
const GIT_VALUE_OPTIONS = new Set([
  '-C',
  '-c',
  '--git-dir',
  '--work-tree',
  '--namespace',
  '--config-env',
  '--super-prefix',
  '--attr-source',
]);

/**
 * 맨 앞 토큰(따옴표·백슬래시로 묶은 공백 포함)과 뒤의 공백. 짝 없는 따옴표부터는 공백까지 그대로 삼킨다.
 * 뒤의 `\S*\s*`는 항상 맞으므로 되짚기가 없다.
 */
const TOKEN = /^(?:"(?:\\.|[^"\\])*"|'[^']*'|\\.|[^\s"'\\])*\S*\s*/;

/** 옵션마다 뒤의 토큰 하나를 값으로 보고 건너뛴다. 따옴표를 모르는 대신, 따옴표가 깨진 명령에서도 하위 명령을 찾는다. */
function looseArgs(rest: string): string {
  while (/^-\S+\s/.test(rest)) rest = rest.replace(/^-\S+\s+/, '').replace(/^\S+\s+/, '');
  return rest;
}

/** 값 받는 옵션만 값을 건너뛴다. `--no-pager` 같은 값 없는 옵션 뒤의 하위 명령을 놓치지 않는다. */
function exactArgs(rest: string): string {
  let skipValue = false;
  while (rest && (skipValue || rest.startsWith('-'))) {
    const token = TOKEN.exec(rest)![0];
    skipValue = !skipValue && GIT_VALUE_OPTIONS.has(token.trimEnd());
    rest = rest.slice(token.length);
  }
  return rest;
}

/**
 * `git [전역 옵션] <하위 명령> ...`에서 하위 명령부터라고 볼 수 있는 문자열들. git 명령이 아니면 빈 배열.
 * 두 방식 중 하나라도 규칙에 걸리면 막는다(놓치는 것보다 더 막는 쪽).
 */
function gitArgs(segment: string): string[] {
  const git = /^git\s+/.exec(segment);
  if (!git) return [];
  const rest = segment.slice(git[0].length);
  return [looseArgs(rest), exactArgs(rest)];
}

/** `supabase db reset`은 로컬 개발용으로 평소에 쓰므로 원격(--linked, --db-url)을 가리킬 때만 막는다. */
function checkSupabase(segment: string): string | null {
  const m = /^(?:npx\s+|pnpm\s+(?:exec\s+|dlx\s+)?)?supabase\s+(.*)$/.exec(segment);
  if (!m) return null;
  const rest = m[1] ?? '';
  if (/^db\s+reset\b/.test(rest) && /(--linked\b|--db-url\b)/.test(rest)) {
    return '원격 DB를 초기화하는 명령(supabase db reset --linked/--db-url)입니다. 로컬 초기화는 옵션 없이 쓰세요.';
  }
  if (/^projects\s+delete\b/.test(rest)) return 'supabase 프로젝트 삭제는 막습니다.';
  return null;
}

const WRITE_CMD = /(^|[\s;&|])(tee|cp|mv|rm|dd|truncate|install)\s|\bsed\s+(-\S*i|--in-place)|>/;

function checkBash(command: string): string | null {
  // 비밀 파일을 쓰는 명령: 쓰기 연산자가 있고 비밀 경로가 토큰으로 나오면 막는다. 읽기(cat 등)는 통과.
  if (WRITE_CMD.test(command)) {
    const tokens = command.split(/[\s;&|<>()]+/).map((t) => t.replace(/^['"]|['"]$/g, ''));
    if (tokens.some((t) => t && isSecretPath(t))) {
      return '`.env*`·`.private/`는 쓰기를 막습니다. 값은 사용자가 직접 넣어야 합니다(`.env.example`은 가능).';
    }
  }
  for (const raw of command.split(/&&|\|\||;|\||\n/)) {
    const segment = raw.trim().replace(/^(?:\w+=\S+\s+)+/, '');
    const args = gitArgs(segment);
    const rule = GIT_RULES.find((r) => args.some((a) => r.test(a)));
    if (rule) return rule.reason;
    const sb = checkSupabase(segment);
    if (sb) return sb;
  }
  return null;
}

/** 도구 호출 하나를 판정한다. 막으면 이유를, 통과면 null을 돌려준다. */
export function checkToolUse(input: HookInput): HookBlock {
  const name = input.tool_name ?? '';
  const ti = input.tool_input ?? {};
  if (name === 'Bash' && typeof ti.command === 'string') {
    const reason = checkBash(ti.command);
    return reason ? { reason: `차단: ${reason}` } : null;
  }
  if (FILE_TOOLS.has(name)) {
    const path = typeof ti.file_path === 'string' ? ti.file_path : typeof ti.notebook_path === 'string' ? ti.notebook_path : '';
    if (path && isSecretPath(path)) {
      return {
        reason: `차단: ${path}은(는) 비밀 파일(.env*, .private/)이라 쓰지 않습니다. 필요한 값은 사용자에게 직접 넣어 달라고 하세요.`,
      };
    }
  }
  return null;
}
