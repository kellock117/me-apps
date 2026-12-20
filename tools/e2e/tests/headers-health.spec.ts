/**
 * 보안 헤더 4개(+ report-only CSP)와 헬스 응답(docs/features/health-and-security-headers.md).
 * 두 앱 모두, 응답 종류(화면·리다이렉트·API·정적 파일)별로 헤더가 붙는지 본다.
 */
import { expect, test } from '@playwright/test';
import { APP_IDS, appUrl } from '../src/env.ts';
import { expectSecurityHeaders } from '../src/helpers.ts';

for (const app of APP_IDS) {
  test.describe(`${app}`, () => {
    test('보안 헤더가 모든 종류의 응답에 붙는다', async ({ request, page }) => {
      // 화면(200), 로그인으로 보내는 응답(307), API(200), 정적 파일
      expectSecurityHeaders(await request.get(appUrl(app, '/login')));
      expectSecurityHeaders(await request.get(appUrl(app, '/history'), { maxRedirects: 0 }));
      expectSecurityHeaders(await request.get(appUrl(app, '/api/health')));
      expectSecurityHeaders(await request.get(appUrl(app, '/manifest.webmanifest')));
      // 정적 파일: 화면이 받는 CSS를 하나 찾아 확인한다
      await page.goto(appUrl(app, '/login'));
      const css = await page.locator('link[rel="stylesheet"][href^="/_next/static"]').first().getAttribute('href');
      expect(css, '정적 CSS 링크').toBeTruthy();
      expectSecurityHeaders(await request.get(appUrl(app, css!)));
    });

    test('헬스: 로그인 없이 200 {"ok":true}, 데이터 없음, 캐시 안 함', async ({ request }) => {
      const res = await request.get(appUrl(app, '/api/health'), { maxRedirects: 0 });
      expect(res.status()).toBe(200);
      expect(await res.json()).toEqual({ ok: true });
      expect(res.headers()['cache-control']).toContain('no-store');
    });
  });
}
