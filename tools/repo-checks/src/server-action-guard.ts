// 규칙 "server-action-guard": `'use server'` 파일의 export 함수는 로그인 확인을 불러야 한다.
// 왜: 서버 액션은 화면과 따로 누구나 호출할 수 있다. 버튼을 숨기는 것으로는 쓰기가 막히지 않는다(CLAUDE.md "읽기 전용 공개").
// 쓰는 곳: run.ts (verify에서 실행). 파일 경로와 텍스트만 받는 순수 함수다.
// 읽는 법: 파일 맨 앞(0열)에서 시작하는 최상위 선언마다 다음 선언 전까지를 그 함수의 범위로 본다(oxfmt로 서식이 맞는다는 전제).
//   범위 안에서 requireSite / getCurrentMember / isAdmin 호출이 있거나, 같은 파일의 도우미(예: requireAdmin)를 거쳐 닿으면 통과.
//   "첫 줄에서" 부르는지까지는 보지 않는다(있는지만 본다). 주석·문자열 속 이름은 세지 않는다.
// 한계: 다른 파일의 도우미를 거쳐 부르는 가드는 못 본다 → 그런 함수는 이 파일 안 도우미로 감싸거나 허용 목록에 이유와 함께 넣는다.
import { maskNonCode } from './mask';
import type { Violation } from './types';

const RULE = 'server-action-guard';

/** 로그인 확인으로 인정하는 함수. 앞에 `.` 이나 글자가 붙은 것(obj.isAdmin, myisAdmin)은 제외한다. */
const GUARD_CALL = /(?<![.\w])(?:requireSite|getCurrentMember|isAdmin)\s*\(/;

/**
 * 로그인 확인 없이 둬도 되는 export. (파일 경로 끝부분, 함수 이름)이 모두 같아야 한다.
 * 늘릴 때는 이유를 적고, 게스트가 호출해도 되는지(쓰기·실명 노출이 없는지) 먼저 확인한다.
 */
export const ALLOWED_UNGUARDED: readonly { file: string; name: string; reason: string }[] = [
  {
    file: 'apps/book/app/(auth)/login/actions.ts',
    name: 'login',
    reason: '로그인: 로그인 전에 불린다(rate-limit 있음)',
  },
  {
    file: 'apps/workout/app/(auth)/login/actions.ts',
    name: 'login',
    reason: '로그인: 로그인 전에 불린다(rate-limit 있음)',
  },
  {
    file: 'apps/book/app/(main)/admin/actions.ts',
    name: 'adminLogin',
    reason: '관리자 로그인: 로그인 전에 불린다(rate-limit 있음)',
  },
  {
    file: 'apps/book/app/(main)/admin/actions.ts',
    name: 'adminLogout',
    reason: '관리자 로그아웃: 쿠키만 지운다',
  },
  {
    file: 'apps/book/app/(auth)/who/actions.ts',
    name: 'chooseMember',
    reason: 'who: 자체 로그인 확인(isLoggedIn)이 있고 멤버 선택은 로그인 직후 단계다',
  },
  {
    file: 'apps/book/app/(main)/quotes/actions.ts',
    name: 'getDailyQuote',
    reason: '오늘의 문장 읽기: 읽기 전용, 게스트가 쓴다(실명은 getClubData가 가린다)',
  },
];

type Decl = { name: string; exported: boolean; line: number; span: string };

const FN_DECL = /^(export\s+)?(?:async\s+)?function\s*\*?\s*(\w+)/;
const CONST_FN_DECL = /^(export\s+)?const\s+(\w+)\s*(?::[^=]+)?=\s*(?:async\b|\(|\w+\s*=>)/;
const UNSUPPORTED_EXPORT = /^export\s*(?:\{|\*|default\b)/;

function hasUseServer(text: string): boolean {
  // 블록 주석은 겹쳐 읽히지 않는 모양으로 쓴다(`[\s\S]*?`는 주석이 여러 개면 되짚기가 지수로 늘어난다)
  return /^(?:\s|\/\/[^\n]*\n|\/\*[^*]*\*+(?:[^/*][^*]*\*+)*\/)*(['"])use server\1/.test(text);
}

function isAllowed(file: string, name: string): boolean {
  const path = file.replaceAll('\\', '/');
  return ALLOWED_UNGUARDED.some((a) => a.name === name && (path === a.file || path.endsWith(`/${a.file}`)));
}

/** 0열에서 시작하는 함수 선언과, 다음 최상위 선언 전까지의 범위 */
function readDecls(masked: string): { decls: Decl[]; unsupported: number[] } {
  const lines = masked.split('\n');
  const decls: Decl[] = [];
  const unsupported: number[] = [];
  let current: { decl: Omit<Decl, 'span'>; start: number } | null = null;
  const close = (end: number) => {
    if (current) decls.push({ ...current.decl, span: lines.slice(current.start, end).join('\n') });
    current = null;
  };
  lines.forEach((l, i) => {
    if (l === '' || /^\s/.test(l) || /^[})\];,]/.test(l)) return; // 줄 이어짐
    close(i);
    if (UNSUPPORTED_EXPORT.test(l)) unsupported.push(i + 1);
    const m = FN_DECL.exec(l) ?? CONST_FN_DECL.exec(l);
    if (m?.[2]) current = { decl: { name: m[2], exported: Boolean(m[1]), line: i + 1 }, start: i };
  });
  close(lines.length);
  return { decls, unsupported };
}

/** 가드를 직접 부르거나, 가드된 도우미를 부르는 선언의 이름 집합 */
function guardedNames(decls: Decl[]): Set<string> {
  const guarded = new Set(decls.filter((d) => GUARD_CALL.test(d.span)).map((d) => d.name));
  for (let changed = true; changed;) {
    changed = false;
    for (const d of decls) {
      if (guarded.has(d.name)) continue;
      for (const g of guarded) {
        if (new RegExp(`(?<![.\\w])${g}\\s*\\(`).test(d.span.slice(d.span.indexOf('\n') + 1))) {
          guarded.add(d.name);
          changed = true;
          break;
        }
      }
    }
  }
  return guarded;
}

/**
 * `'use server'` 파일 하나의 가드 위반을 찾는다. 그 지시어가 없는 파일은 검사하지 않는다.
 * @param file 저장소 루트 기준 경로(허용 목록 비교와 출력에 쓴다)
 * @param text 파일 내용
 */
export function checkServerActionGuards(file: string, text: string): Violation[] {
  if (!hasUseServer(text)) return [];
  const { decls, unsupported } = readDecls(maskNonCode(text));
  const guarded = guardedNames(decls);
  const out: Violation[] = unsupported.map((line) => ({
    rule: RULE,
    file,
    line,
    message: '이 export 형태(export { }, export default, export *)는 가드를 검사할 수 없어요. `export async function 이름()`으로 쓰세요',
  }));
  for (const d of decls) {
    if (!d.exported || guarded.has(d.name) || isAllowed(file, d.name)) continue;
    out.push({
      rule: RULE,
      file,
      line: d.line,
      message: `${d.name}: 로그인 확인(requireSite·getCurrentMember·isAdmin)이 없어요. 읽기 전용이라 게스트에게 열어도 되면 ALLOWED_UNGUARDED에 이유와 함께 넣으세요`,
    });
  }
  return out.sort((a, b) => a.line - b.line);
}
