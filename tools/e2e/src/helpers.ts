/**
 * E2E 시나리오가 함께 쓰는 헬퍼. 새 시나리오(#104 모임 완료→선정, #105 모든 페이지·데이터 표시)도 여기서 가져다 쓴다.
 * - 화면 흐름은 Playwright 브라우저(`page`)로, 헤더·쓰기 시도처럼 화면 없이 보는 것은 `request`로 확인한다.
 * - DB는 `dbRows`로 읽는다. DB를 바꾸는 시나리오(#104)만 `dbPatch`·`dbDelete`로 준비·정리한다(다른 시나리오가 시험 데이터를 믿으므로 끝나면 되돌린다).
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, type APIRequestContext, type APIResponse, type Page } from '@playwright/test';
import { ADMIN_PASSWORD, appUrl, dbEnv, PASSWORDS, type AppId } from './env.ts';

/** 시험 데이터(apps/book/scripts/seed-dev.ts)의 고정 id. 책 가·나·다는 읽은 책, 라는 읽는 중, 마는 읽고 싶은 책. */
export const SEED_BOOKS = {
  가: '11111111-1111-4111-8111-111111111111',
  나: '22222222-2222-4222-8222-222222222222',
  다: '33333333-3333-4333-8333-333333333333',
  읽는중: '44444444-4444-4444-8444-444444444444',
  읽고싶은: '55555555-5555-4555-8555-555555555555',
} as const;

/** 모든 응답에 붙어야 하는 보안 헤더 4개. 값은 packages/core/src/security-headers.ts와 같다. */
export const SECURITY_HEADERS: Record<string, string> = {
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()',
};

/** 응답에 보안 헤더 4개가 값까지 맞게 붙었고 report-only CSP도 있는지 본다. */
export function expectSecurityHeaders(res: APIResponse): void {
  const headers = res.headers();
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) expect(headers[name], `${res.url()}의 ${name}`).toBe(value);
  // CSP는 막지 않고 관찰만 한다(report-only). 막는 헤더(content-security-policy)가 붙으면 화면이 깨질 수 있어 따로 확인한다.
  expect(headers['content-security-policy-report-only'], `${res.url()}의 CSP report-only`).toContain("default-src 'self'");
  expect(headers['content-security-policy'], '막는 CSP는 아직 켜지 않는다').toBeUndefined();
}

/**
 * 서버 액션 id를 빌드 결과에서 찾는다(`apps/<앱>/.next/server/server-reference-manifest.json`).
 * id는 빌드마다 바뀌므로 이름으로 찾는다. `page`는 그 액션을 쓰는 화면 경로(manifest의 workers 키 일부, 예: `books/[id]/page`).
 * 액션은 그 액션을 가진 화면의 주소로만 호출할 수 있다(다른 주소에 보내면 "없는 액션"으로 거절된다).
 */
export function serverActionId(app: AppId, exportedName: string): string {
  const path = fileURLToPath(new URL(`../../../apps/${app}/.next/server/server-reference-manifest.json`, import.meta.url));
  const manifest = JSON.parse(readFileSync(path, 'utf8')) as { node: Record<string, { exportedName: string }> };
  const hit = Object.entries(manifest.node).find(([, v]) => v.exportedName === exportedName);
  if (!hit) throw new Error(`서버 액션 ${exportedName}을 ${app}의 빌드 결과에서 못 찾았어요. 먼저 pnpm build`);
  return hit[0];
}

/**
 * 로그인 없이 서버 액션을 직접 부른다(화면 없이 HTTP로). 브라우저의 JS 없는 폼 전송과 같은 모양이다.
 * 화면 버튼을 숨긴 것과 상관없이, 액션 자체가 게스트를 막는지 보려는 용도다. 리다이렉트는 따라가지 않는다.
 */
export async function postAction(
  request: APIRequestContext,
  app: AppId,
  pagePath: string,
  exportedName: string,
  fields: Record<string, string>,
): Promise<APIResponse> {
  return request.post(appUrl(app, pagePath), {
    multipart: { [`$ACTION_ID_${serverActionId(app, exportedName)}`]: '', ...fields },
    maxRedirects: 0,
  });
}

/** 로컬 DB 표의 행을 읽는다. `query`는 PostgREST 쿼리 문자열(예: `select=id&status=eq.done`). */
export async function dbRows<T = Record<string, unknown>>(table: string, query = 'select=*'): Promise<T[]> {
  const { url, key } = dbEnv();
  const res = await fetch(`${url}/rest/v1/${table}?${query}`, { headers: { apikey: key, Authorization: `Bearer ${key}` } });
  if (!res.ok) throw new Error(`${table} 읽기 실패: HTTP ${res.status}`);
  return (await res.json()) as T[];
}

/** 로컬 DB 행을 고친다(PostgREST PATCH). `query`는 대상 조건(예: `id=eq.…`). 시나리오의 준비·정리 전용. */
export async function dbPatch(table: string, query: string, body: Record<string, unknown>): Promise<void> {
  const { url, key } = dbEnv();
  const res = await fetch(`${url}/rest/v1/${table}?${query}`, {
    method: 'PATCH',
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${table} 수정 실패: HTTP ${res.status} ${await res.text()}`);
}

/** 로컬 DB에 행을 넣는다(PostgREST POST). 시나리오의 준비 전용이고, 넣은 행은 끝나면 `dbDelete`로 지운다. */
export async function dbInsert(table: string, rows: Record<string, unknown>[]): Promise<void> {
  const { url, key } = dbEnv();
  const res = await fetch(`${url}/rest/v1/${table}`, {
    method: 'POST',
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(rows),
  });
  if (!res.ok) throw new Error(`${table} 넣기 실패: HTTP ${res.status} ${await res.text()}`);
}

/** 로컬 DB 행을 지운다(PostgREST DELETE). 조건 없는 호출은 막는다. 시나리오의 정리 전용. */
export async function dbDelete(table: string, query: string): Promise<void> {
  if (!query.trim()) throw new Error('dbDelete에는 조건이 꼭 필요해요');
  const { url, key } = dbEnv();
  const res = await fetch(`${url}/rest/v1/${table}?${query}`, {
    method: 'DELETE',
    headers: { apikey: key, Authorization: `Bearer ${key}` },
  });
  if (!res.ok) throw new Error(`${table} 삭제 실패: HTTP ${res.status} ${await res.text()}`);
}

/**
 * book 관리자 로그인. 먼저 `login(page, 'book')`으로 사이트에 로그인하고 "나는 누구"에서 멤버를 고른 상태여야 한다.
 * 끝나면 관리자 쿠키가 남는다(12시간). 관리자 로그인도 IP당 10분 10회 제한이다.
 */
export async function loginAdmin(page: Page): Promise<void> {
  await page.goto(appUrl('book', '/admin'));
  await page.locator('input[type="password"]').fill(ADMIN_PASSWORD);
  await page.getByRole('button', { name: '관리 화면 열기' }).click();
  await expect(page.getByRole('button', { name: '잠그기' })).toBeVisible();
}

/**
 * 비밀번호로 로그인한다(로그인 화면 → 비밀번호 → 제출). 끝나면 로그인 쿠키가 `page`의 컨텍스트에 남는다.
 * 주의: 로그인은 IP당 10분에 10회로 제한된다. 시나리오마다 새로 하지 말고 한 번 한 상태를 재사용한다.
 */
export async function login(page: Page, app: AppId): Promise<void> {
  await page.goto(appUrl(app, '/login'));
  await page.locator('input[type="password"]').fill(PASSWORDS[app]);
  await page.locator('form button[type="submit"]').click();
  // 로그인 직후 한 번 더 리다이렉트될 수 있다(book은 /로 갔다가 "나는 누구" 선택 /who로). 화면이 가라앉을 때까지 기다린다.
  await page.waitForURL((u) => u.pathname !== '/login');
  await page.waitForLoadState('networkidle');
}
