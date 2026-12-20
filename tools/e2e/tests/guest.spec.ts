/**
 * 게스트 흐름: 로그인하지 않은 사람에게는 읽는 화면만 열리고 쓰기는 막힌다(docs/features/guest-mode.md).
 * 쓰기 막힘은 두 겹으로 본다: (1) 화면: 쓰는 화면은 로그인으로 보낸다 (2) 액션: 열려 있는 화면 주소로 쓰기 액션을 직접 보내도 DB가 안 바뀐다.
 */
import { expect, test } from '@playwright/test';
import { appUrl } from '../src/env.ts';
import { dbRows, postAction, SEED_BOOKS } from '../src/helpers.ts';

test.describe('book 게스트', () => {
  test('읽는 화면은 열리고 시험 데이터가 보인다', async ({ page }) => {
    // 게스트가 보는 화면(proxy.ts GUEST_PAGES). 열렸다면 로그인 화면으로 밀려나지 않는다.
    for (const path of ['/', '/books', '/meetings', '/wishlist', '/quotes', '/rules']) {
      const res = await page.goto(appUrl('book', path));
      expect(res?.status(), path).toBe(200);
      expect(new URL(page.url()).pathname, `${path}가 로그인으로 밀려남`).toBe(path);
      await expect(page.getByText('읽기 전용으로 보는 중이에요'), path).toBeVisible();
    }

    // 책장에는 시험 데이터의 책이 뜬다(빈 화면이 아니다)
    await page.goto(appUrl('book', '/books'));
    await expect(page.getByText('시험용 책 가').first()).toBeVisible();

    // 책 상세: 리뷰·문장이 보이고 쓰는 컨트롤(평점 저장)은 없다
    const res = await page.goto(appUrl('book', `/books/${SEED_BOOKS.가}`));
    expect(res?.status()).toBe(200);
    await expect(page.getByRole('heading', { name: '시험용 책 가' }).first()).toBeVisible();
    await expect(page.getByText('첫 줄이에요.').first()).toBeVisible();
    await expect(page.getByText('밑줄 친 첫 번째 문장입니다.').first()).toBeVisible();
    await expect(page.getByRole('link', { name: '로그인' }).first()).toBeVisible();
  });

  test('멤버 실명은 가려진다', async ({ page }) => {
    const members = await dbRows<{ name: string }>('book_members', 'select=name');
    expect(members.length).toBeGreaterThan(0);
    await page.goto(appUrl('book', `/books/${SEED_BOOKS.가}`));
    // 리뷰가 스트리밍으로 늦게 채워지므로, 이름이 가려진 표시가 뜬 뒤에 본문을 읽는다
    await expect(page.locator('body')).toContainText('멤버 A');
    const text = await page.locator('body').innerText();
    for (const { name } of members) expect(text, `실명 ${name}이 게스트 화면에 보임`).not.toContain(name);
  });

  test('쓰거나 관리하는 화면은 로그인으로 보낸다', async ({ request }) => {
    for (const path of ['/rate', '/select', '/who', '/admin', '/admin/books', '/admin/meetings', '/wishlist/new']) {
      const res = await request.get(appUrl('book', path), { maxRedirects: 0 });
      expect(res.status(), path).toBe(307);
      expect(res.headers().location, path).toContain('/login');
    }
    // 책 검색 API(쓰기 쪽 도구)와 백업 내려받기도 로그인이 필요하다
    const search = await request.get(appUrl('book', '/api/books/search?q=test'), { maxRedirects: 0 });
    expect(search.status()).toBe(401);
    const backup = await request.get(appUrl('book', '/admin/backup'), { maxRedirects: 0 });
    expect(backup.status()).toBe(307);
  });

  test('열려 있는 화면 주소로 쓰기 액션을 직접 보내도 막힌다', async ({ request }) => {
    const before = await dbRows<{ pages: number }>('book_reading_progress', 'select=pages&order=pages');
    // 책 상세(게스트에게 열림)의 진도 저장 액션을 게스트가 직접 호출한다. 액션이 로그인 확인에서 /who로 돌려보내야 한다.
    const res = await postAction(request, 'book', `/books/${SEED_BOOKS.읽는중}`, 'saveProgress', {
      bookId: SEED_BOOKS.읽는중,
      week: '1',
      pages: '299',
    });
    expect(res.status()).toBe(303);
    expect(res.headers().location).toBe('/who');
    // 액션이 실제로 돌았다는 것(없는 액션이면 409·400)과 DB가 그대로인 것을 함께 본다
    const after = await dbRows<{ pages: number }>('book_reading_progress', 'select=pages&order=pages');
    expect(after).toEqual(before);
  });
});

test.describe('workout 게스트', () => {
  test('홈은 열리고 기록 화면은 로그인으로 보낸다', async ({ page, request }) => {
    const res = await page.goto(appUrl('workout', '/'));
    expect(res?.status()).toBe(200);
    expect(new URL(page.url()).pathname).toBe('/');

    for (const path of ['/history', '/admin']) {
      const r = await request.get(appUrl('workout', path), { maxRedirects: 0 });
      expect(r.status(), path).toBe(307);
      expect(r.headers().location, path).toContain('/login');
    }
  });

  test('열려 있는 홈으로 기록 저장 액션을 직접 보내도 막힌다', async ({ request }) => {
    const before = await dbRows('workout_sessions', 'select=id');
    const res = await postAction(request, 'workout', '/', 'finishWorkout', { payload: '{}' });
    // 액션이 돌아서 requireSite()가 로그인으로 돌려보낸다(없는 액션이면 409·400이라 여기서 걸린다)
    expect(res.status()).toBe(303);
    expect(res.headers().location).toBe('/login');
    expect(await dbRows('workout_sessions', 'select=id')).toEqual(before);
  });
});
