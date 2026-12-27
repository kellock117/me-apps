/**
 * 달리기 가져오기(#135): 지어낸 export.zip을 화면에서 올려 러닝 목록에 뜨는지, 다시 올려도 늘지 않는지,
 * 잘못된 파일과 게스트가 아무것도 저장하지 못하는지 본다. 2031년 날짜로 만들고 끝나면 그 행만 지운다.
 */
import { expect, test, type Page } from '@playwright/test';
import { exportZip, zip } from '../../../apps/workout/lib/health-export.fixture';
import { appUrl } from '../src/env.ts';
import { dbDelete, dbRows, login, postAction } from '../src/helpers.ts';

const MINE = 'date=gte.2031-01-01&date=lt.2032-01-01';
const myRuns = () =>
  dbRows<{ distance_km: number; details: { route?: unknown[] } }>('workout_runs', `select=distance_km,details&${MINE}&order=started_at`);

const FILE = exportZip([
  { start: '2031-03-02 07:00:00', end: '2031-03-02 07:21:00', minutes: 20, km: 3.2, route: true },
  { start: '2031-03-02 07:25:00', end: '2031-03-02 07:30:00', minutes: 4, km: 0.5 },
]);

async function upload(page: Page, buffer: Buffer): Promise<void> {
  await page.locator('#health-export').setInputFiles({ name: 'export.zip', mimeType: 'application/zip', buffer });
}

test.beforeAll(() => dbDelete('workout_runs', MINE));
test.afterAll(() => dbDelete('workout_runs', MINE));

test('가져오면 러닝 목록에 뜨고, 다시 올려도 늘지 않는다', async ({ page }) => {
  await login(page, 'workout');
  await page.goto(appUrl('workout', '/'));
  await page.getByRole('tab', { name: '운동 기록하기' }).click();
  await page.getByRole('button', { name: /^달리기/ }).click();

  await upload(page, zip({ 'a.txt': 'x' }));
  await expect(page.getByRole('alert').filter({ hasText: 'export.xml이 없어요' })).toBeVisible();
  expect(await myRuns()).toHaveLength(0);

  await upload(page, FILE);
  await expect(page.getByText('새로 넣음 2건 · 건너뜀 0건')).toBeVisible();
  const rows = await myRuns();
  expect(rows.map((r) => r.distance_km)).toEqual([3.2, 0.5]);
  expect(rows[0]!.details.route).toHaveLength(2);

  await upload(page, FILE);
  await expect(page.getByText('새로 넣음 0건 · 건너뜀 2건')).toBeVisible();
  expect(await myRuns()).toHaveLength(2);

  await page.getByRole('tab', { name: '이전 운동 기록' }).click();
  const list = page.getByRole('list', { name: '러닝 기록' });
  const item = list.getByRole('listitem').filter({ hasText: '2031.03.02' });
  await expect(item).toHaveCount(2);
  await expect(item.first()).toContainText('0.50 km'); // 최신순
  await expect(item.last()).toContainText(`페이스 6'15"`);
});

test('게스트에게는 새 탭이 없고, 가져오기 액션을 직접 불러도 저장되지 않는다', async ({ page, request }) => {
  await page.goto(appUrl('workout', '/'));
  await expect(page.getByRole('tab', { name: '근육 지도' })).toBeVisible();
  await expect(page.getByRole('tab', { name: '이전 운동 기록' })).toHaveCount(0);
  await expect(page.getByRole('tab', { name: '운동 기록하기' })).toHaveCount(0);

  const before = await dbRows('workout_runs', 'select=id');
  const res = await postAction(request, 'workout', '/', 'importRun', { payload: '{}' });
  expect(res.status()).toBe(303);
  expect(res.headers()['location']).toContain('/login');
  expect(await dbRows('workout_runs', 'select=id')).toHaveLength(before.length);
});
