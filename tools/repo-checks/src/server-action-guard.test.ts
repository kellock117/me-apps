// 서버 액션 가드 검사 테스트: 텍스트를 넣으면 위반 목록이 나온다. 걸리는 것 / 통과하는 것을 작은 예시로 고정한다.
import { expect, test } from 'vitest';

import { checkServerActionGuards } from './server-action-guard';

const PATH = 'apps/book/app/(main)/foo/actions.ts';

test('로그인 확인이 없는 export 함수는 위반으로 보고한다', () => {
  const text = `'use server';
export async function deleteAll() {
  await db.delete();
}
`;
  const v = checkServerActionGuards(PATH, text);
  expect(v).toHaveLength(1);
  expect(v[0]).toMatchObject({ rule: 'server-action-guard', file: PATH, line: 2 });
  expect(v[0]?.message).toContain('deleteAll');
});

test.each(['requireSite', 'getCurrentMember', 'isAdmin'])('%s 호출이 있으면 통과한다', (guard) => {
  const text = `'use server';
export async function save() {
  if (!(await ${guard}())) redirect('/');
  await db.save();
}
`;
  expect(checkServerActionGuards(PATH, text)).toEqual([]);
});

test('가드 이름이 주석이나 문자열에만 있으면 위반이다', () => {
  const text = `'use server';
/** getCurrentMember()로 확인한다 */
export async function a() {
  // await requireSite();
  const s = "isAdmin()";
  return s;
}
`;
  expect(checkServerActionGuards(PATH, text)).toHaveLength(1);
});

test('다른 함수의 가드는 세지 않는다: 가드 없는 함수만 정확히 집는다', () => {
  const text = `'use server';
export async function ok() {
  await requireSite();
}
export async function bad() {
  return 1;
}
`;
  const v = checkServerActionGuards(PATH, text);
  expect(v.map((x) => x.message)).toEqual([expect.stringContaining('bad')]);
});

test('같은 파일의 도우미가 가드를 부르면 통과하고, 안 부르면 위반이다', () => {
  const text = `'use server';
async function requireAdmin() {
  if (!(await isAdmin())) redirect('/admin');
}
async function noop() {}
export async function viaHelper(formData: FormData) {
  await requireAdmin();
}
export const viaArrow = async (id: string) => {
  await requireAdmin();
};
export async function viaNoop() {
  await noop();
}
`;
  const v = checkServerActionGuards(PATH, text);
  expect(v.map((x) => x.message)).toEqual([expect.stringContaining('viaNoop')]);
});

test('도우미를 거쳐도 이어서 찾는다 (export → remove → requireAdmin → isAdmin)', () => {
  const text = `'use server';
async function requireAdmin() { await isAdmin(); }
async function remove() {
  await requireAdmin();
}
export async function deleteBook() {
  return remove();
}
`;
  expect(checkServerActionGuards(PATH, text)).toEqual([]);
});

test('반환 타입에 중괄호가 있어도 함수를 제대로 읽는다', () => {
  const text = `'use server';
export async function a(_p: S, f: FormData): Promise<S & { message?: string }> {
  const me = await getCurrentMember();
  return {};
}
export async function b(): Promise<{ ok: boolean }> {
  return { ok: true };
}
`;
  const v = checkServerActionGuards(PATH, text);
  expect(v.map((x) => x.message)).toEqual([expect.stringContaining('b:')]);
});

test('export type 은 검사 대상이 아니다', () => {
  const text = `'use server';
export type State = { ok: boolean };
export async function a() { await requireSite(); }
`;
  expect(checkServerActionGuards(PATH, text)).toEqual([]);
});

test("'use server' 가 없는 파일은 검사하지 않는다", () => {
  const text = `export async function load() { return 1; }\n`;
  expect(checkServerActionGuards(PATH, text)).toEqual([]);
});

test('허용 목록: 정해 둔 (파일, 함수 이름)만 가드 없이 통과한다', () => {
  const text = `'use server';\nexport async function login() { return 1; }\n`;
  expect(checkServerActionGuards('apps/book/app/(auth)/login/actions.ts', text)).toEqual([]);
  expect(checkServerActionGuards('apps/workout/app/(auth)/login/actions.ts', text)).toEqual([]);
  // 이름이 같아도 다른 파일이면 위반
  expect(checkServerActionGuards(PATH, text)).toHaveLength(1);
});

test('허용 목록 3종: 로그인, who(chooseMember), 오늘의 문장 읽기(getDailyQuote)', () => {
  const who = `'use server';\nexport async function chooseMember() { return 1; }\n`;
  const quote = `'use server';\nexport async function getDailyQuote(seen: string[]) { return null; }\n`;
  expect(checkServerActionGuards('apps/book/app/(auth)/who/actions.ts', who)).toEqual([]);
  expect(checkServerActionGuards('apps/book/app/(main)/quotes/actions.ts', quote)).toEqual([]);
  // 같은 파일의 다른 함수까지 열어 주지는 않는다
  const extra = `'use server';\nexport async function getDailyQuote() { return null; }\nexport async function deleteQuote() { return 1; }\n`;
  expect(checkServerActionGuards('apps/book/app/(main)/quotes/actions.ts', extra)).toHaveLength(1);
});

test('검사할 수 없는 export 형태(export { }, export default, export *)는 위반으로 막는다', () => {
  for (const line of ['export { a };', 'export default async function () {}', "export * from './x';"]) {
    const text = `'use server';\nasync function a() { await requireSite(); }\n${line}\n`;
    expect(checkServerActionGuards(PATH, text), line).toHaveLength(1);
  }
});

test('파일 앞에 블록 주석이 많아도 바로 판정한다', () => {
  const comments = '/** a * b */\n'.repeat(40);
  expect(checkServerActionGuards('apps/x/actions.ts', `${comments}export async function save() {}\n`)).toEqual([]);
  expect(checkServerActionGuards('apps/x/actions.ts', `${comments}'use server';\nexport async function save() {}\n`)).toHaveLength(1);
});
