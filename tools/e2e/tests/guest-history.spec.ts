/**
 * 게스트의 이전 운동 기록(#140): 목록·필터·달력·상세는 보이고, 경로와 임시 저장은 응답에 없고, 기록하기와 쓰기는 막힌다.
 * 지어낸 2034년 기록(공원 근처의 지어낸 좌표)을 넣고 끝나면 지운다. 임시 저장 한 줄은 있던 값을 되돌린다.
 */
import { expect, test, type Page } from '@playwright/test';
import { appUrl } from '../src/env.ts';
import { dbDelete, dbInsert, dbRows, postAction } from '../src/helpers.ts';

const MINE = 'date=gte.2034-01-01&date=lt.2035-01-01';
const TILES = 'https://tile.openstreetmap.org/**';
const LATS = ['37.525902', '37.527002'];
const MEMO = '게스트도 보는 시험 메모';
const DRAFT_MARK = '게스트가-보면-안-되는-임시저장';
const DRAFT = 'id=eq.current';

let oldDraft: Record<string, unknown>[] = [];

async function cleanRows(): Promise<void> {
  await dbDelete('workout_runs', MINE);
  await dbDelete('workout_sessions', MINE); // 세트는 on delete cascade
}

test.beforeAll(async () => {
  await cleanRows();
  await dbInsert('workout_runs', [
    {
      source: 'import',
      date: '2034-04-02',
      started_at: '2034-04-02T07:00:00+09:00',
      duration_sec: 1200,
      distance_km: 4.4,
      pace_sec: 273,
      details: {
        elapsedSec: 1200,
        route: [
          [0, Number(LATS[0]), 126.922502, 10, 2.7],
          [60, Number(LATS[1]), 126.924002, 10, 2.7],
        ],
      },
    },
  ]);
  const id = 'e2e-guest-strength';
  await dbDelete('workout_sessions', `id=eq.${id}`);
  await dbInsert('workout_sessions', [{ id, part: 'upper', date: '2034-04-01', finished: true, memo: MEMO }]);
  await dbInsert('workout_sets', [{ session_id: id, exercise: '시험 종목', ord: 1, set_no: 1, reps: 12, unit: '회' }]);
  oldDraft = await dbRows('workout_drafts', `select=*&${DRAFT}`);
  await dbDelete('workout_drafts', DRAFT);
  await dbInsert('workout_drafts', [{ id: 'current', state: { memo: DRAFT_MARK } }]);
});

test.afterAll(async () => {
  await cleanRows();
  await dbDelete('workout_drafts', DRAFT);
  if (oldDraft.length) await dbInsert('workout_drafts', oldDraft);
});

const items = (page: Page) => page.getByRole('list', { name: '운동 기록' }).getByRole('listitem');
const filter = (page: Page, name: string) => page.getByRole('group', { name: '필터' }).getByRole('button', { name, exact: true });
const tab = (page: Page, name: string) => page.getByRole('tab', { name });

test('게스트가 목록·필터·달력·상세를 보고, 경로와 임시 저장은 응답에 없다', async ({ page }) => {
  // 게스트 화면이 받는 문서·데이터 응답을 모두 모은다(JS·CSS 파일은 빼고)
  const bodies: Promise<string>[] = [];
  page.on('response', (res) => {
    if (['document', 'fetch', 'xhr'].includes(res.request().resourceType())) bodies.push(res.text().catch(() => ''));
  });
  const posts: string[] = [];
  page.on('request', (req) => req.method() === 'POST' && posts.push(req.url()));
  let tiles = 0;
  await page.route(TILES, (route) => {
    tiles += 1;
    return route.abort();
  });

  await page.goto(appUrl('workout', '/'));
  await expect(tab(page, '근육 지도')).toHaveAttribute('aria-selected', 'true');
  await expect(tab(page, '운동 기록하기')).toHaveCount(0);
  await tab(page, '이전 운동 기록').click();
  await expect(page.getByRole('link', { name: '로그인' })).toBeVisible();
  await expect(items(page).filter({ hasText: '2034.04.02' })).toContainText('러닝 · 4.40 km');
  await expect(items(page).filter({ hasText: '2034.04.01' })).toContainText('1세트');

  await filter(page, '상체').click();
  await expect(items(page).filter({ hasText: '2034.04.01' })).toBeVisible();
  await expect(items(page).filter({ hasText: '2034.04.02' })).toHaveCount(0);
  await filter(page, '전체').click();

  await page.getByRole('button', { name: '달력 열기' }).click();
  await page.getByRole('button', { name: '4월 2일 러닝' }).click();
  await expect(items(page).filter({ hasText: '2034.04.02' }).getByRole('button')).toHaveClass(/picked/);

  await items(page).filter({ hasText: '2034.04.02' }).getByRole('button').click();
  await expect(page.getByText('시작 시각', { exact: true })).toBeVisible();
  await page.waitForLoadState('networkidle');
  await expect(page.getByRole('region', { name: '달리기 경로 지도' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: '로그인' })).toBeVisible();
  await page.getByRole('button', { name: '← 목록으로' }).click();

  await items(page).filter({ hasText: '2034.04.01' }).getByRole('button').click();
  await expect(page.getByText(MEMO)).toBeVisible();
  await expect(page.getByRole('cell', { name: '시험 종목' })).toBeVisible();

  const received = (await Promise.all(bodies)).join('\n');
  // 받은 응답을 제대로 모았는지부터 본다(빈 문자열이면 아래 '없다' 확인이 모두 통과해 버린다)
  expect(received).toContain(MEMO);
  for (const lat of LATS) expect(received).not.toContain(lat);
  expect(received).not.toContain(DRAFT_MARK);
  expect(tiles).toBe(0);
  expect(posts).toEqual([]);
});

test('게스트는 마지막 탭이 기록하기였어도 기록 화면이 열리지 않는다', async ({ page }) => {
  await page.goto(appUrl('workout', '/'));
  await page.evaluate(() => localStorage.setItem('workout-tab', 'log'));
  await page.reload();
  await expect(tab(page, '근육 지도')).toHaveAttribute('aria-selected', 'true');
  await page.evaluate(() => localStorage.setItem('workout-tab', 'history'));
  await page.reload();
  await expect(tab(page, '이전 운동 기록')).toHaveAttribute('aria-selected', 'true');
});

test('게스트가 임시 저장 액션을 직접 불러도 바뀌지 않는다', async ({ request }) => {
  const before = await dbRows('workout_drafts', 'select=*');
  const res = await postAction(request, 'workout', '/', 'saveDraft', { payload: '{}' });
  expect(res.status()).toBe(303);
  expect(res.headers().location).toContain('/login');
  expect(await dbRows('workout_drafts', 'select=*')).toEqual(before);
});
