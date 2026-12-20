/**
 * 로그인 헬퍼(src/helpers.ts의 login)가 두 앱에서 실제로 로그인되는지 본다.
 * #104·#105 같은 로그인 뒤 시나리오가 이 헬퍼를 믿고 쓰기 위한 바닥 확인이다. 로그인은 IP당 10분에 10회 제한이라 앱마다 한 번씩만 한다.
 */
import { expect, test } from '@playwright/test';
import { appUrl } from '../src/env.ts';
import { login } from '../src/helpers.ts';

test('book: 로그인하면 "나는 누구" 선택을 거치고 게스트 표시가 사라진다', async ({ page }) => {
  await login(page, 'book');
  // 로그인했지만 멤버를 아직 안 골랐으면 어느 화면이든 /who로 간다(게스트와 달리 읽는 화면도 /who를 거친다)
  await page.goto(appUrl('book', '/books'));
  expect(new URL(page.url()).pathname).toBe('/who');
});

test('workout: 로그인하면 홈에서 게스트용 로그인 버튼이 사라진다', async ({ page, context }) => {
  // 로그인 전(게스트): 홈에 "로그인" 링크가 있다
  await page.goto(appUrl('workout', '/'));
  await expect(page.getByRole('link', { name: '로그인' })).toBeVisible();
  await login(page, 'workout');
  await page.goto(appUrl('workout', '/'));
  await expect(page.getByRole('link', { name: '로그인' })).toHaveCount(0);
  expect((await context.cookies()).some((c) => c.name === 'site_workout')).toBe(true);
});
