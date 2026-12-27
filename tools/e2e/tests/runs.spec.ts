/**
 * 달리기 가져오기(#135)와 수기 입력·대조(#137): 지어낸 export.zip을 화면에서 올려 러닝 목록에 뜨는지, 다시 올려도 늘지 않는지,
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
  await page.getByRole('button', { name: /^가져오기/ }).click();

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
  const list = page.getByRole('list', { name: '운동 기록' });
  const item = list.getByRole('listitem').filter({ hasText: '2031.03.02' });
  await expect(item).toHaveCount(2);
  await expect(item.first()).toContainText('0.50 km'); // 최신순
  await expect(item.last()).toContainText(`페이스 6'15"`);
});

/** 수기 입력 화면에서 값을 넣고 확인 화면까지 간다 */
async function fillManual(page: Page, date: string, time: string, km: string): Promise<void> {
  await page.getByLabel('날짜').fill(date);
  await page.getByLabel('시작 시각').fill(time);
  await page.getByLabel('거리 (km)').fill(km);
  await page.getByLabel('분', { exact: true }).fill('30');
  await page.getByRole('button', { name: '다음' }).click();
}

test('수기 입력은 확인 뒤 저장하고, 가져오기가 가장 가까운 하나를 덮는다', async ({ page }) => {
  await dbDelete('workout_runs', MINE);
  const rows = () =>
    dbRows<{ source: string; date: string; distance_km: number }>(
      'workout_runs',
      `select=source,date,distance_km&${MINE}&order=distance_km`,
    );
  await login(page, 'workout');
  await page.goto(appUrl('workout', '/'));
  await page.getByRole('tab', { name: '운동 기록하기' }).click();
  await page.getByRole('button', { name: /^달리기/ }).click();

  const add = async (time: string, km: string) => {
    await page.getByRole('button', { name: /^수기 입력/ }).click();
    await fillManual(page, '2031-04-02', time, km);
    await page.getByRole('button', { name: '저장', exact: true }).click();
  };
  const saved = async () => {
    await expect(page.getByRole('status').filter({ hasText: '저장했어요' })).toBeVisible();
    await page.getByRole('button', { name: '확인' }).click();
    await page.getByRole('button', { name: /^달리기/ }).click();
  };

  // 새벽 5시 전 시작은 확인 화면에서부터 전날이다. 저장을 누르기 전에는 아무것도 없다
  await page.getByRole('button', { name: /^수기 입력/ }).click();
  await fillManual(page, '2031-04-02', '02:00', '7');
  await expect(page.getByRole('row').filter({ hasText: '날짜' })).toContainText('2031.04.01');
  expect(await rows()).toHaveLength(0);
  await page.getByRole('button', { name: '저장', exact: true }).click();
  await saved();
  // 저장하면 러닝 목록이 바로 새로 읽힌다
  await page.getByRole('tab', { name: '이전 운동 기록' }).click();
  await expect(page.getByRole('list', { name: '운동 기록' })).toContainText('7.00 km');
  await page.getByRole('tab', { name: '운동 기록하기' }).click();

  // 07:00은 아래 가져오기 기록과 같은 시작 시각이지만 거리가 달라 따로 남는다
  await add('07:00', '5');
  await saved();
  await add('19:00', '3.25');
  await saved();
  // 3.25와 0.13 차이라 저장되고, 가져올 3.2와도 0.1 이내라 후보가 둘이 된다
  await add('18:00', '3.12');
  await saved();
  await add('20:00', '3.35'); // 3.25와 0.1km 차이(경계 포함)
  await expect(page.getByRole('alert').filter({ hasText: '이미 있어요' })).toBeVisible();
  expect(await rows()).toHaveLength(4);
  await page.getByRole('button', { name: '고치기' }).click();
  await page.getByRole('button', { name: '돌아가기' }).click();

  const file = exportZip([{ start: '2031-04-02 07:00:00', end: '2031-04-02 07:21:00', minutes: 20, km: 3.2 }]);
  await page.getByRole('button', { name: /^가져오기/ }).click();
  await upload(page, file);
  await expect(page.getByText('새로 넣음 0건 · 건너뜀 0건 · 수기 기록 덮음 1건')).toBeVisible();
  const after = [
    { source: 'manual', date: '2031-04-02', distance_km: 3.12 },
    { source: 'import', date: '2031-04-02', distance_km: 3.2 },
    { source: 'manual', date: '2031-04-02', distance_km: 5 },
    { source: 'manual', date: '2031-04-01', distance_km: 7 },
  ];
  expect(await rows()).toEqual(after);

  await upload(page, file);
  await expect(page.getByText('새로 넣음 0건 · 건너뜀 1건 · 수기 기록 덮음 0건')).toBeVisible();
  expect(await rows()).toEqual(after);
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

  const manual = await postAction(request, 'workout', '/', 'addManualRun', { payload: '{}' });
  expect(manual.status()).toBe(303);
  expect(manual.headers()['location']).toContain('/login');
  expect(await dbRows('workout_runs', 'select=id')).toHaveLength(before.length);
});
