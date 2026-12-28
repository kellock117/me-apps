/**
 * 러닝 상세의 경로 지도(#139): 경로가 있는 기록만 지도, 출처 표시, 지도 코드는 상세를 열 때만, 좌표는 첫 화면에 없음, 게스트는 못 읽음.
 * 타일 요청은 가로채서 밖으로 나가지 않는다. 지어낸 2033년 기록(공원 근처의 지어낸 좌표)을 넣고 끝나면 지운다.
 */
import { expect, test, type Page } from '@playwright/test';
import { appUrl } from '../src/env.ts';
import { dbDelete, dbInsert, login, postAction } from '../src/helpers.ts';

const MINE = 'date=gte.2033-01-01&date=lt.2034-01-01';
const TILES = 'https://tile.openstreetmap.org/**';
/** 1x1 PNG */
const TILE = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

const clean = () => dbDelete('workout_runs', MINE);
test.beforeAll(clean);
test.afterAll(clean);

const run = (date: string, km: number, details: Record<string, unknown>) => ({
  source: 'import',
  date,
  started_at: `${date}T07:00:00+09:00`,
  duration_sec: 1200,
  distance_km: km,
  pace_sec: 375,
  details: { elapsedSec: 1200, ...details },
});

async function openRun(page: Page, date: string): Promise<void> {
  await page.getByRole('list', { name: '운동 기록' }).getByRole('button').filter({ hasText: date }).click();
}

const map = (page: Page) => page.getByRole('region', { name: '달리기 경로 지도' });

test('경로가 있는 러닝만 지도가 나오고, 지도 코드는 그때 불러온다', async ({ page }) => {
  await dbInsert('workout_runs', [
    run('2033-05-01', 1.1, {
      route: [
        [0, 37.525901, 126.922501, 10, 2.7],
        [60, 37.527001, 126.924001, 10, 2.7],
        [120, 37.526001, 126.926001, 10, 2.7],
      ],
    }),
    run('2033-05-02', 2.2, {}),
    run('2033-05-03', 3.3, { route: [[0, 37.525901, 126.922501, 10, 2.7]] }),
  ]);

  let tiles = 0;
  await page.route(TILES, (route) => {
    tiles += 1;
    return route.fulfill({ contentType: 'image/png', body: TILE });
  });
  // Leaflet이 든 JS를 받았는지 본다
  const scripts: Promise<string>[] = [];
  page.on('response', (res) => {
    if (res.url().endsWith('.js')) scripts.push(res.text().catch(() => ''));
  });
  const loadedLeaflet = async () => (await Promise.all(scripts)).some((text) => text.includes('leaflet-container'));

  await login(page, 'workout');
  const res = await page.goto(appUrl('workout', '/'));
  expect(await res!.text()).not.toContain('37.525901');
  expect(await res!.text()).not.toContain('37.527001');
  await page.getByRole('tab', { name: '이전 운동 기록' }).click();

  // 경로 없는 기록: 지도 자리가 없다
  await openRun(page, '2033.05.02');
  await expect(page.getByText('시작 시각', { exact: true })).toBeVisible();
  await expect(map(page)).toHaveCount(0);
  await page.waitForLoadState('networkidle');
  expect(await loadedLeaflet()).toBe(false);
  expect(tiles).toBe(0);
  await page.getByRole('button', { name: '← 목록으로' }).click();

  // 점이 하나뿐인 기록: 선을 그릴 수 없으므로 지도 자리가 없다
  await openRun(page, '2033.05.03');
  await expect(page.getByText('시작 시각', { exact: true })).toBeVisible();
  await expect(map(page)).toHaveCount(0);
  await page.getByRole('button', { name: '← 목록으로' }).click();

  await openRun(page, '2033.05.01');
  await expect(map(page).locator('path.route')).toBeVisible();
  await expect(map(page).getByRole('link', { name: 'OpenStreetMap' })).toHaveAttribute('href', 'https://www.openstreetmap.org/copyright');
  await expect.poll(() => tiles).toBeGreaterThan(0);
  expect(await loadedLeaflet()).toBe(true);

  // 다시 열어도 그려진다
  await page.getByRole('button', { name: '← 목록으로' }).click();
  await openRun(page, '2033.05.01');
  await expect(map(page).locator('path.route')).toBeVisible();
});

test('게스트가 경로 읽기 액션을 직접 불러도 막힌다', async ({ request }) => {
  const res = await postAction(request, 'workout', '/', 'getRunRoute', { payload: '{}' });
  expect(res.status()).toBe(303);
  expect(res.headers()['location']).toContain('/login');
});
