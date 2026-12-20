/**
 * 모임 완료 → 다음 책 선정(스펙 #79, 하위 #104): 관리자가 현재 모임을 완료하고 위시리스트의 책을 다음 책으로 정하면
 * 이전 책은 읽은 책이 되고, 고른 책이 읽는 중이 되며, 새 모임이 생기는 것을 화면에서 확인한다.
 *
 * DB를 바꾸는 시나리오다. 시작 전에 시험 데이터의 현재 모임(회차 91)을 오늘로 당겨 "기록할 수 있는" 상태로 만들고,
 * 끝나면(성공이든 실패든) 만든 모임·바뀐 책·날짜를 되돌려 뒤따르는 시나리오가 같은 시험 데이터를 보게 한다.
 */
import { expect, test } from '@playwright/test';
import { appUrl } from '../src/env.ts';
import { dbDelete, dbPatch, dbRows, login, loginAdmin, SEED_BOOKS } from '../src/helpers.ts';

const CURRENT_MEETING_NUMBER = 91;
const READING = SEED_BOOKS.읽는중;
const NEXT = SEED_BOOKS.읽고싶은;

/** YYYY-MM-DD(Asia/Seoul)에 일수를 더한다. 앱의 todayInSeoul과 같은 기준이다. */
function seoulDate(addDays = 0): string {
  const now = new Date(Date.now() + addDays * 86_400_000);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(now);
}

type Meeting = { id: string; number: number; date: string; book_id: string | null };

let original: Meeting;

test.beforeAll(async () => {
  const [m] = await dbRows<Meeting>('book_meetings', `select=id,number,date,book_id&number=eq.${CURRENT_MEETING_NUMBER}`);
  if (!m) throw new Error(`시험 데이터에 ${CURRENT_MEETING_NUMBER}회 모임이 없어요. seed:dev를 먼저 돌려야 해요`);
  original = m;
  // 모임 날짜가 되어야 기록·완료할 수 있다(canRecordMeeting). 시험 데이터의 현재 모임을 오늘로 당긴다.
  await dbPatch('book_meetings', `id=eq.${m.id}`, { date: seoulDate(0) });
});

test.afterAll(async () => {
  // 새로 생긴 모임(회차 91 뒤)·선정 흔적을 지우고, 책 상태와 모임 날짜를 시험 데이터대로 되돌린다.
  await dbDelete('book_meetings', `number=gt.${CURRENT_MEETING_NUMBER}`);
  // 읽는 책은 한 권만 가능(book_books_one_reading_idx)이라, 새로 고른 책을 먼저 내리고 원래 책을 올린다.
  await dbPatch('book_books', `id=eq.${NEXT}`, { status: 'wishlist', selected_by: null, selection_reason: null });
  await dbPatch('book_books', `id=eq.${READING}`, { status: 'reading' });
  await dbPatch('book_meetings', `id=eq.${original.id}`, { date: original.date });
});

test('관리자가 모임을 완료하고 위시리스트 책을 다음 책으로 정한다', async ({ page }) => {
  // 사이트 로그인 → "나는 누구" 멤버 선택 → 관리자 로그인
  await login(page, 'book');
  await page.goto(appUrl('book', '/who'));
  await page.locator('form button[type="submit"]').first().click();
  await page.waitForURL((u) => u.pathname !== '/who');
  await loginAdmin(page);

  // 관리자 모임 목록에서 현재 모임의 기록하기로 들어간다(모임 날짜가 오늘이라 열려 있다)
  await page.goto(appUrl('book', '/admin/meetings'));
  const card = page.locator(`#m-${original.id}`);
  await expect(card.getByRole('paragraph').filter({ hasText: '시험용 읽는 중 책' })).toBeVisible();
  await card.getByRole('link', { name: '기록하기' }).click();
  await page.getByRole('button', { name: '모임 완료 · 다음 책 정하기' }).click();

  // 다음 책 정하기 화면: 이전 책은 아직 읽는 중이다
  await expect(page.getByRole('heading', { name: '다음 책 정하기' })).toBeVisible();
  await expect(page.getByText('『시험용 읽는 중 책』 모임을 마쳤어요')).toBeVisible();
  expect((await dbRows<{ status: string }>('book_books', `select=status&id=eq.${READING}`))[0]?.status).toBe('reading');

  // 위시리스트의 책을 고르고 날짜(끝나는 모임보다 늦은 날)를 정해 저장한다
  const nextDate = seoulDate(14);
  await page.locator('select#bookId').selectOption(NEXT);
  await page.locator('input#date').fill(nextDate);
  await page.locator('textarea#reason').fill('E2E 선정 이유');
  await page.getByRole('button', { name: '모임 완료하고 다음 책 정하기' }).click();

  // 화면: 홈으로 가서 완료 토스트가 뜬다
  await page.waitForURL((u) => u.pathname === '/');
  await expect(page.getByText('이번 달 책을 정했어요')).toBeVisible();

  // 관리자 모임 목록: 새 회차(92)가 새 책으로 생겼다
  await page.goto(appUrl('book', '/admin/meetings'));
  await expect(page.getByText('92회')).toBeVisible();
  await expect(page.locator('li', { hasText: '92회' }).getByRole('paragraph').filter({ hasText: '시험용 읽고 싶은 책' })).toBeVisible();
  // 끝난 모임으로 다시 완료 화면에 들어가면 목록으로 돌려보내며 이유를 보여 준다
  await page.goto(appUrl('book', `/admin/meetings/${original.id}/finish`));
  await expect(page.getByText('읽는 중인 책의 모임에서만 완료할 수 있어요')).toBeVisible();

  // DB: 이전 책 done, 고른 책 reading(선정 이유 저장), 새 모임이 새 책·날짜로 생겼다
  const [prev] = await dbRows<{ status: string }>('book_books', `select=status&id=eq.${READING}`);
  expect(prev?.status).toBe('done');
  const [picked] = await dbRows<{ status: string; selection_reason: string }>('book_books', `select=status,selection_reason&id=eq.${NEXT}`);
  expect(picked).toEqual({ status: 'reading', selection_reason: 'E2E 선정 이유' });
  const created = await dbRows<Meeting>('book_meetings', `select=id,number,date,book_id&number=gt.${CURRENT_MEETING_NUMBER}`);
  expect(created).toHaveLength(1);
  expect(created[0]).toMatchObject({ number: 92, date: nextDate, book_id: NEXT });
});
