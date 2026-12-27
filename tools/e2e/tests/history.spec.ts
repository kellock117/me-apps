/**
 * 이전 운동 기록(#136): 러닝·근력 한 목록, 필터 넷, 러닝·근력 상세, 빈 안내 문구, 근력 저장 뒤 목록 갱신.
 * 지어낸 2032년 기록을 DB에 넣고, 끝나면 그 행과 이 시나리오가 저장한 운동만 지운다.
 */
import { expect, test, type Page } from '@playwright/test';
import { appUrl } from '../src/env.ts';
import { dbDelete, dbInsert, dbRows, login } from '../src/helpers.ts';

const MINE = 'date=gte.2032-01-01&date=lt.2033-01-01';
const at = (time: string) => `2032-03-05T${time}+09:00`;

/** 화면에서 저장한 운동(날짜가 오늘이라 id로 지운다) */
let saved: string[] = [];

async function clean(): Promise<void> {
  await dbDelete('workout_runs', MINE);
  await dbDelete('workout_sessions', MINE); // 세트는 on delete cascade
  for (const id of saved) await dbDelete('workout_sessions', `id=eq.${id}`);
}

test.beforeAll(clean);
test.afterAll(clean);

async function openHistory(page: Page): Promise<void> {
  await page.getByRole('tab', { name: '이전 운동 기록' }).click();
}

const filter = (page: Page, name: string) => page.getByRole('group', { name: '필터' }).getByRole('button', { name, exact: true });
const items = (page: Page) => page.getByRole('list', { name: '운동 기록' }).getByRole('listitem');
const tile = (page: Page, name: string) =>
  page
    .locator('.tile')
    .filter({ has: page.getByText(name, { exact: true }) })
    .locator('dd');

test('빈 안내, 필터 넷, 러닝·근력 상세', async ({ page }) => {
  // 로컬에 직접 만든 기록이 있으면 빈 안내는 볼 수 없다(CI의 새 DB에서는 항상 본다)
  const noUpper = (await dbRows('workout_sessions', 'select=id&part=eq.upper')).length === 0;
  const empty = (await dbRows('workout_runs', 'select=id')).length + (await dbRows('workout_sessions', 'select=id')).length === 0;

  await login(page, 'workout');
  await page.goto(appUrl('workout', '/'));
  await openHistory(page);
  if (empty) await expect(page.getByText('아직 운동 기록이 없어요')).toBeVisible();

  await dbInsert('workout_runs', [
    {
      source: 'import',
      date: '2032-03-05',
      started_at: at('07:00:00'),
      duration_sec: 1200,
      distance_km: 3.2,
      pace_sec: 375,
      details: { elapsedSec: 1200, activeKcal: 200, basalKcal: 30.4, elevationM: 15, route: [[0, 37.5, 126.9, 10, 2.7]] },
    },
  ]);
  await page.reload();
  await openHistory(page);
  if (noUpper) {
    await filter(page, '상체').click();
    await expect(page.getByText('상체 기록이 없어요.')).toBeVisible();
  }

  await dbInsert('workout_sessions', [
    {
      id: 's_e2e_upper',
      part: 'upper',
      date: '2032-03-06',
      started_at: '2032-03-06T08:00:00+09:00',
      ended_at: '2032-03-06T08:05:00+09:00',
      finished: false,
      memo: '어깨가 뻐근했어요',
    },
    { id: 's_e2e_lower', part: 'lower', date: '2032-03-04', started_at: null, ended_at: null, finished: true, memo: null },
  ]);
  const set = (
    session_id: string,
    exercise: string,
    ord: number,
    set_no: number,
    reps: number,
    from: string | null,
    to: string | null,
  ) => ({
    session_id,
    exercise,
    ord,
    set_no,
    reps,
    unit: '회',
    started_at: from && `2032-03-06T${from}+09:00`,
    ended_at: to && `2032-03-06T${to}+09:00`,
  });
  await dbInsert('workout_sets', [
    set('s_e2e_upper', '템포 푸시업', 1, 1, 12, '08:00:00', '08:00:30'),
    set('s_e2e_upper', '템포 푸시업', 1, 2, 10, '08:01:30', '08:02:00'),
    set('s_e2e_lower', '한 다리 힙 브릿지', 1, 1, 15, null, null), // 지금 목록에 없는 종목
  ]);
  await page.reload();
  await openHistory(page);

  // 최신순: 상체(3/6) → 러닝(3/5) → 하체(3/4)
  const mine = items(page).filter({ hasText: '2032.03.0' });
  await expect(mine).toHaveCount(3);
  await expect(mine.nth(0)).toContainText('상체');
  await expect(mine.nth(0)).toContainText('중간에 끝냄');
  await expect(mine.nth(1)).toContainText('러닝 · 3.20 km');
  await expect(mine.nth(2)).toContainText('하체');

  for (const [name, text] of [
    ['러닝', '2032.03.05'],
    ['상체', '2032.03.06'],
    ['하체', '2032.03.04'],
  ] as const) {
    await filter(page, name).click();
    await expect(mine).toHaveCount(1);
    await expect(mine).toContainText(text);
  }
  await filter(page, '전체').click();
  await expect(mine).toHaveCount(3);

  // 러닝 상세
  await mine.nth(1).getByRole('button').click();
  await expect(tile(page, '시작 시각')).toHaveText('7:00');
  await expect(tile(page, '거리')).toHaveText('3.20 km');
  await expect(tile(page, '시간')).toHaveText('20:00');
  await expect(tile(page, '페이스')).toHaveText(`6'15"`);
  await expect(tile(page, '총 칼로리')).toHaveText('230 kcal');
  await expect(tile(page, '상승 고도')).toHaveText('15 m');
  await page.getByRole('button', { name: '← 목록으로' }).click();

  // 근력 상세: 중간에 끝냄 + 메모
  await mine.nth(0).getByRole('button').click();
  await expect(tile(page, '총 시간')).toHaveText('5:00');
  await expect(tile(page, '휴식')).toHaveText('1:00');
  await expect(page.getByRole('row', { name: /템포 푸시업/ })).toContainText('12 · 10회');
  await expect(page.getByText('어깨가 뻐근했어요')).toBeVisible();
  await expect(page.getByText('중간에 끝냄')).toBeVisible();
  await page.getByRole('button', { name: '← 목록으로' }).click();

  // 근력 상세: 시각 없는 옛 기록, 목록에서 뺀 종목
  await mine.nth(2).getByRole('button').click();
  await expect(tile(page, '총 시간')).toHaveText('-');
  await expect(tile(page, '휴식')).toHaveText('-');
  await expect(page.getByRole('row', { name: /한 다리 힙 브릿지/ })).toContainText('15회');
  await expect(page.getByText('중간에 끝냄')).toHaveCount(0);
});

test('근력 운동을 저장하면 새로고침 없이 목록에 뜬다', async ({ page }) => {
  const before = new Set((await dbRows<{ id: string }>('workout_sessions', 'select=id')).map((r) => r.id));
  await login(page, 'workout');
  await page.goto(appUrl('workout', '/'));
  await page.getByRole('tab', { name: '운동 기록하기' }).click();
  await page.getByRole('button', { name: /^상체/ }).click();
  await page.getByRole('button', { name: '1세트 시작' }).first().click();
  await page.getByRole('button', { name: '1세트 끝' }).click();
  await page.getByRole('button', { name: '운동 완료' }).click();
  await page.locator('.modal').getByRole('button', { name: '운동 완료' }).click();
  await page.getByRole('button', { name: '저장', exact: true }).click();
  await expect(page.getByText('저장했어요.')).toBeVisible();
  saved = (await dbRows<{ id: string }>('workout_sessions', 'select=id')).map((r) => r.id).filter((id) => !before.has(id));
  expect(saved).toHaveLength(1);

  await openHistory(page);
  await expect(items(page).filter({ hasText: '중간에 끝냄' }).filter({ hasText: '1세트' })).not.toHaveCount(0);
  await page.getByRole('tab', { name: '운동 기록하기' }).click();
  await expect(page.getByText('저장했어요.')).toBeVisible();
});
