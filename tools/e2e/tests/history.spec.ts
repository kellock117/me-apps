/**
 * 이전 운동 기록(#136): 러닝·근력 한 목록, 필터 넷, 러닝·근력 상세, 빈 안내 문구, 근력 저장 뒤 목록 갱신.
 * 달력(#138): 열고 닫기, 달 옮기기, 날짜별 종류와 필터, 날짜를 눌러 목록의 항목으로 이동.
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

test('달력: 날짜를 누르면 목록의 그날 첫 항목으로 옮긴다', async ({ page }) => {
  const runAt = (date: string, startedAt = `${date}T07:00:00+09:00`) => ({
    source: 'import',
    date,
    started_at: startedAt,
    duration_sec: 600,
    distance_km: 2,
    pace_sec: 300,
    details: {},
  });
  // 누를 항목 위아래로 여러 건을 둬서 화면이 실제로 스크롤되게 한다
  const fill = (month: string) => Array.from({ length: 10 }, (_, i) => runAt(`2032-${month}-${11 + i}`));
  await dbInsert('workout_runs', [
    ...fill('06'),
    ...fill('04'),
    runAt('2032-06-10'),
    // 새벽 2시에 시작해 전날로 저장된 달리기
    runAt('2032-06-24', '2032-06-25T02:00:00+09:00'),
  ]);
  const session = (id: string, part: string, date: string) => ({
    id,
    part,
    date,
    started_at: `${date}T20:00:00+09:00`,
    ended_at: `${date}T20:05:00+09:00`,
    finished: true,
    memo: null,
  });
  await dbInsert('workout_sessions', [
    session('s_e2e_cal_upper', 'upper', '2032-06-10'),
    session('s_e2e_cal_lower', 'lower', '2032-05-15'),
  ]);

  await page.setViewportSize({ width: 375, height: 700 });
  await login(page, 'workout');
  await page.goto(appUrl('workout', '/'));
  await openHistory(page);

  const calendar = page.getByRole('region', { name: '달력' });
  const day = (name: string) => calendar.getByRole('button', { name, exact: true });
  await expect(calendar).toHaveCount(0);
  await page.getByRole('button', { name: '달력 열기' }).click();
  // 가장 최근 기록의 달
  await expect(calendar.getByText('2032년 6월')).toBeVisible();
  await page.getByRole('button', { name: '달력 닫기' }).click();
  await expect(calendar).toHaveCount(0);
  await page.getByRole('button', { name: '달력 열기' }).click();

  await expect(day('6월 10일 러닝, 상체')).toBeVisible();
  await expect(day('6월 24일 러닝')).toBeVisible();
  await expect(calendar.getByRole('button', { name: /^6월 25일/ })).toHaveCount(0);

  await calendar.getByRole('button', { name: '이전 달' }).click();
  await expect(day('5월 15일 하체')).toBeVisible();
  await calendar.getByRole('button', { name: '다음 달' }).click();

  /** 날짜를 누른 뒤 그 항목이 강조되고, 고정 바에 가리지 않고 화면 안에 있다 */
  const expectMovedTo = async (text: string) => {
    const target = items(page).filter({ hasText: text }).getByRole('button');
    await expect(target).toHaveClass(/picked/);
    await expect(target).toBeInViewport({ ratio: 1 });
    const bar = (await page.locator('.bar').boundingBox())!;
    expect((await target.boundingBox())!.y).toBeGreaterThanOrEqual(bar.y + bar.height);
  };
  await day('6월 10일 러닝, 상체').click();
  await expectMovedTo('2032.06.10 (목) 20:00'); // 그날 두 건 중 목록의 첫 항목(상체)

  // 필터는 달력에도 적용된다
  await filter(page, '러닝').click();
  await day('6월 10일 러닝').click();
  await expectMovedTo('2032.06.10 (목) 7:00');
  await filter(page, '하체').click();
  await expect(calendar.getByRole('button', { name: /^6월 \d+일/ })).toHaveCount(0);
  await calendar.getByRole('button', { name: '이전 달' }).click();
  await expect(day('5월 15일 하체')).toBeVisible();

  // 상세를 다녀와도 달력과 보던 달이 남는다
  await items(page).filter({ hasText: '2032.05.15' }).getByRole('button').click();
  await page.getByRole('button', { name: '← 목록으로' }).click();
  await expect(calendar.getByText('2032년 5월')).toBeVisible();
});
