/**
 * 모든 페이지가 열리고(에러 없이), 시험 데이터가 화면에 실제로 뜨는지 본다(#105).
 *
 * 구성:
 * 1. 라우트 목록 대조: 앱의 `app/**\/page.tsx`·`route.ts`를 스캔해 이 파일의 목록(BOOK_ROUTES, WORKOUT_ROUTES)과 양쪽으로 맞춘다.
 *    새 라우트를 만들고 여기에 안 더하면 이 테스트가 실패한다(반대로 지운 라우트가 목록에 남아도 실패).
 * 2. 로그인한 멤버·관리자로 목록의 모든 라우트를 열어 200과 기대하는 내용(데이터)을 본다.
 *    "에러 없음"만 보면 빈 화면도 통과하므로, 시험 데이터의 책·리뷰·문장 같은 DB 값이 화면에 있어야 통과한다.
 *
 * 로그인은 IP당 10분 10회 제한이라 한 번만 하고 여러 테스트가 같은 로그인 상태를 쓴다(serial).
 */
import { readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { ADMIN_PASSWORD, appUrl } from '../src/env.ts';
import { dbRows, login, SEED_BOOKS } from '../src/helpers.ts';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));

/** `apps/<앱>/app` 아래의 page.tsx·route.ts를 훑어 라우트 주소로 바꾼다. `(그룹)`은 주소에 없고 `[id]`는 그대로 둔다. */
function scanRoutes(app: string): string[] {
  const root = join(REPO, 'apps', app, 'app');
  const found: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const full = join(dir, name);
      if (statSync(full).isDirectory()) walk(full);
      else if (/^(page\.tsx|route\.ts)$/.test(name)) {
        const segs = relative(root, dir)
          .split('/')
          .filter((s) => s && !/^\(.*\)$/.test(s));
        found.push('/' + segs.join('/'));
      }
    }
  };
  walk(root);
  return found.sort();
}

/**
 * book의 모든 라우트. 키가 라우트(폴더 구조 그대로), 값은 이 파일이 어떻게 확인하는지 적은 메모다.
 * 실제 확인은 아래 테스트들이 한다. 라우트를 더하면 여기와 해당 테스트를 함께 고친다.
 */
const BOOK_ROUTES: Record<string, string> = {
  '/': '홈: 읽는 중 책',
  '/login': '로그인 화면(로그아웃 상태)',
  '/who': '멤버 고르기',
  '/books': '책장: 책 제목',
  '/books/[id]': '책 상세: 리뷰·문장',
  '/meetings': '모임 기록',
  '/wishlist': '위시리스트: 읽고 싶은 책',
  '/wishlist/new': '위시리스트 추가 폼',
  '/quotes': '오늘의 문장',
  '/rules': '규칙(파일 콘텐츠)',
  '/rate': '평점 폼(책 지정)',
  '/select': '책 정하기',
  '/members/[id]': '멤버 상세: 평점·리뷰',
  '/admin': '관리자 첫 화면: 멤버·평점',
  '/admin/books': '관리 책 목록',
  '/admin/meetings': '관리 모임 목록',
  '/admin/meetings/[id]/schedule': '일정 바꾸기',
  '/admin/meetings/[id]/edit': '모임 기록하기',
  '/admin/meetings/[id]/finish': '모임 완료 화면(읽는 중이 아니면 목록으로 돌려보냄, 완료 흐름은 #104)',
  '/admin/backup': '백업 내려받기(JSON)',
  '/api/health': '상태 확인',
  '/api/books/search': '책 검색 API(빈 검색어)',
  '/api/cron/daily': '크론(토큰 없으면 401)',
  '/api/cron/progress-push': '크론(토큰 없으면 401)',
};
const WORKOUT_ROUTES: Record<string, string> = {
  '/': '홈(로그인 후)',
  '/login': '로그인 화면',
  '/api/health': '상태 확인',
};

test.describe('라우트 목록', () => {
  for (const [app, table] of [
    ['book', BOOK_ROUTES],
    ['workout', WORKOUT_ROUTES],
  ] as const) {
    test(`${app}: app 폴더의 page·route와 목록이 같다`, () => {
      const scanned = scanRoutes(app);
      expect(scanned, `${app}에 새 라우트가 생겼거나 사라졌어요. all-pages.spec.ts의 목록과 확인 코드를 고쳐 주세요`).toEqual(
        Object.keys(table).sort(),
      );
    });
  }
});

/** 응답이 열렸고 에러 경계(error.tsx)가 아닌지 본다. */
async function expectOpens(page: Page, path: string, finalPath = path) {
  const res = await page.goto(appUrl('book', path));
  expect(res?.status(), path).toBe(200);
  expect(new URL(page.url()).pathname, `${path}가 다른 곳으로 밀려남`).toBe(finalPath);
  await expect(page.getByText('서버가 잠들어 있어요'), `${path}가 에러 화면`).toHaveCount(0);
}

test.describe.serial('book 멤버·관리자', () => {
  let ctx: BrowserContext;
  let page: Page;
  let members: { id: string; name: string }[];
  let meetings: Record<number, string>;

  test.beforeAll(async ({ browser }) => {
    ctx = await browser.newContext();
    page = await ctx.newPage();
    members = await dbRows('book_members', 'select=id,name&status=eq.active&order=rotation_order');
    const ms = await dbRows<{ id: string; number: number }>('book_meetings', 'select=id,number');
    meetings = Object.fromEntries(ms.map((m) => [m.number, m.id]));
    expect(members.length, '시험 데이터(멤버)가 없어요. pnpm --filter book seed:dev').toBeGreaterThan(0);
    expect(meetings[90] && meetings[91], '시험 데이터(모임 90·91)가 없어요').toBeTruthy();

    // 로그아웃 상태의 로그인 화면
    await page.goto(appUrl('book', '/login'));
    await expect(page.getByRole('heading', { name: '독서 모임' })).toBeVisible();
    await login(page, 'book');
    // 로그인 뒤 "나는 누구": 첫 멤버를 고른다
    await expect(page.getByRole('heading', { name: '나는 누구?' })).toBeVisible();
    for (const m of members) await expect(page.getByRole('button', { name: m.name })).toBeVisible();
    await page.getByRole('button', { name: members[0]!.name }).click();
    // 주소는 그대로 '/'라(화면만 /who로 바뀜) 고르기 화면이 사라질 때까지 기다린다
    await expect(page.getByRole('heading', { name: '나는 누구?' })).toHaveCount(0);

    // 관리자: 두 번째 비밀번호
    await page.goto(appUrl('book', '/admin'));
    await expect(page.getByText('관리자 비밀번호를 한 번 더 입력해야 열려요')).toBeVisible();
    await page.locator('input[type="password"]').fill(ADMIN_PASSWORD);
    await page.locator('form button[type="submit"]').click();
    await expect(page.getByRole('heading', { name: '관리' }).first()).toBeVisible();
  });
  test.afterAll(async () => ctx.close());

  test('홈·책장·모임·위시리스트: 시험 데이터 제목이 보인다', async () => {
    await expectOpens(page, '/');
    await expect(page.getByText('시험용 읽는 중 책').first()).toBeVisible();

    await expectOpens(page, '/books');
    for (const t of ['시험용 책 가', '시험용 책 나', '시험용 책 다']) await expect(page.getByText(t).first(), t).toBeVisible();

    await expectOpens(page, '/meetings');
    await expect(page.getByText('시험용 책 가').first()).toBeVisible();

    await expectOpens(page, '/wishlist');
    await expect(page.getByText('시험용 읽고 싶은 책').first()).toBeVisible();
  });

  test('책 상세: 리뷰와 문장이 보인다', async () => {
    await expectOpens(page, `/books/${SEED_BOOKS.가}`);
    await expect(page.getByRole('heading', { name: '시험용 책 가' }).first()).toBeVisible();
    await expect(page.getByText('첫 줄이에요.').first()).toBeVisible();
    await expect(page.getByText('밑줄 친 첫 번째 문장입니다.').first()).toBeVisible();
  });

  test('오늘의 문장·규칙·위시리스트 추가·책 정하기·평점 폼이 열린다', async () => {
    await expectOpens(page, '/quotes');
    await expect(page.getByRole('heading', { name: '오늘의 문장' })).toBeVisible();
    await expect(page.getByText('밑줄 친').first()).toBeVisible();

    await expectOpens(page, '/rules');
    await expect(page.locator('h1').first()).toBeVisible();

    await expectOpens(page, '/wishlist/new');
    await expect(page.getByRole('heading', { name: '위시리스트 추가하기' })).toBeVisible();

    await expectOpens(page, '/select');
    await expect(page.getByRole('heading', { name: '이번 달 책 정하기' }).first()).toBeVisible();

    await expectOpens(page, `/rate?book=${SEED_BOOKS.가}`, '/rate');
    await expect(page.getByRole('heading', { name: '시험용 책 가' })).toBeVisible();
  });

  test('멤버 상세: 이름과 남긴 리뷰가 보인다', async () => {
    const first = members[0]!;
    await expectOpens(page, `/members/${first.id}`);
    await expect(page.getByRole('heading', { name: first.name }).first()).toBeVisible();
    // 첫 멤버는 책 가에 리뷰를 남겼다(seed-dev)
    await expect(page.getByText('첫 줄이에요.').first()).toBeVisible();
    for (const m of members.slice(1)) {
      await expectOpens(page, `/members/${m.id}`);
      await expect(page.getByRole('heading', { name: m.name }).first()).toBeVisible();
    }
  });

  test('관리자 화면: 멤버·책·모임 데이터가 보인다', async () => {
    await expectOpens(page, '/admin');
    for (const m of members) await expect(page.getByText(m.name).first(), m.name).toBeVisible();
    await expect(page.getByText('시험용 책').first()).toBeVisible();

    await expectOpens(page, '/admin/books');
    await expect(page.getByText('시험용 책 가').first()).toBeVisible();
    await expect(page.getByText('시험용 읽고 싶은 책').first()).toBeVisible();

    await expectOpens(page, '/admin/meetings');
    await expect(page.getByText('시험용 읽는 중 책').first()).toBeVisible();

    await expectOpens(page, `/admin/meetings/${meetings[91]}/schedule`);
    await expect(page.getByRole('heading', { name: '91회 일정 바꾸기' })).toBeVisible();
    await expect(page.getByText('시험용 읽는 중 책').first()).toBeVisible();

    // 90회는 지난 모임이라 기록 화면이 열린다
    await expectOpens(page, `/admin/meetings/${meetings[90]}/edit`);
    await expect(page.getByRole('heading', { name: '90회 모임 기록하기' })).toBeVisible();
  });

  test('모임 완료 화면: 읽는 중이 아닌 책의 모임이면 목록으로 돌려보낸다', async () => {
    // 90회의 책은 읽은 책이라 완료할 수 없다. 화면이 스트리밍 중에 돌려보내므로 응답은 200이고 주소는 조금 뒤에 바뀐다.
    // 실제로 완료→선정하는 흐름은 #104가 본다.
    const res = await page.goto(appUrl('book', `/admin/meetings/${meetings[90]}/finish`));
    expect(res?.status()).toBe(200);
    await page.waitForURL((u) => u.pathname === '/admin/meetings');
    await expect(page.getByText('읽는 중인 책의 모임에서만 완료할 수 있어요')).toBeVisible();
  });

  test('백업 내려받기·API가 열린다', async () => {
    const backup = await ctx.request.get(appUrl('book', '/admin/backup?fresh=1'));
    expect(backup.status()).toBe(200);
    expect(await backup.text()).toContain('시험용 책 가');

    const health = await ctx.request.get(appUrl('book', '/api/health'));
    expect(await health.json()).toEqual({ ok: true });

    const search = await ctx.request.get(appUrl('book', '/api/books/search?q='));
    expect(search.status()).toBe(200);
    expect(await search.json()).toEqual({ books: [] });

    // 크론은 토큰이 없으면 401(토큰 있는 실행은 백업 업로드·푸시를 일으키므로 여기서는 부르지 않는다)
    for (const p of ['/api/cron/daily', '/api/cron/progress-push']) {
      const res = await ctx.request.get(appUrl('book', p));
      expect(res.status(), p).toBe(401);
    }
  });
});

test.describe.serial('workout 로그인 후', () => {
  test('로그인 화면과 홈이 열린다', async ({ page, request }) => {
    await page.goto(appUrl('workout', '/login'));
    await expect(page.getByRole('heading', { name: '운동' })).toBeVisible();
    await login(page, 'workout');
    await expectOpensWorkout(page);
    expect((await request.get(appUrl('workout', '/api/health'))).status()).toBe(200);
  });
});

/** workout 홈: 로그인하면 게스트용 근육 지도만 보이는 대신 기록 탭이 열린다. */
async function expectOpensWorkout(page: Page) {
  const res = await page.goto(appUrl('workout', '/'));
  expect(res?.status()).toBe(200);
  expect(new URL(page.url()).pathname).toBe('/');
  // 로그인하면 게스트에게 없는 "운동 기록하기" 탭이 열린다(top-bar.tsx)
  await expect(page.getByRole('tab', { name: '운동 기록하기' })).toBeVisible();
}
