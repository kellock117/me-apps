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

// 따옴표·백슬래시 없이 쓴 `git ...` 한 덩어리를 본다(; && | 로 이어진 명령은 각각 따로 본다).
const GIT_RULES: { test: (args: string) => boolean; reason: string }[] = [
  {
    test: (a) => /^push\b/.test(a) && /(\s--force\b|\s--force-with-lease\b|\s-[a-zA-Z]*f[a-zA-Z]*\b|\s\+\S)/.test(a),
    reason: '강제 푸시(git push --force, -f, +ref)는 원격 기록을 덮어씁니다.',
  },
  { test: (a) => /^reset\b.*\s--hard\b/.test(a), reason: 'git reset --hard는 커밋하지 않은 변경을 지웁니다.' },
  { test: (a) => /^clean\b.*\s-[a-zA-Z]*f/.test(a), reason: 'git clean -f는 추적하지 않는 파일을 지웁니다.' },
  { test: (a) => /^branch\b.*\s-D\b/.test(a), reason: 'git branch -D는 머지되지 않은 브랜치를 강제로 지웁니다.' },
];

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
    const git = /^git\s+(?:-\S+\s+(?:\S+\s+)?)*(.*)$/.exec(segment);
    if (git) {
      const rule = GIT_RULES.find((r) => r.test(git[1] ?? ''));
      if (rule) return rule.reason;
    }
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
