/**
 * 보안 응답 헤더 목록. 두 앱의 `next.config.ts` `headers()`가 같이 쓴다.
 * 순수 데이터라 테스트로 고정한다(`security-headers.test.ts`). 설명은 docs/features/health-and-security-headers.md.
 *
 * 헤더 4개는 바로 켜고, CSP는 report-only로만 켠다(위반을 보고만 하고 막지 않는다).
 * CSP를 막는 쪽으로 바꾸려면 위반이 없는지 먼저 관찰해야 한다(인라인 스크립트·PWA 때문에 깨질 수 있다).
 */

export type HeaderEntry = { key: string; value: string };

/**
 * report-only CSP 값. 막지 않으므로 화면은 깨지지 않는다.
 * - style의 fonts.googleapis.com·font의 fonts.gstatic.com: 구글 폰트·Pretendard(cdn.jsdelivr.net) (layout.tsx). 개발 서버로 열어 보고서 위반 로그가 나와 추가했다.
 * - script/style의 'unsafe-inline': Next가 하이드레이션용 인라인 스크립트를 넣고, 막는 CSP는 nonce가 필요하다(관찰 뒤 결정).
 * - 'unsafe-eval'은 개발 모드(React 디버깅)에서만 허용한다.
 * - img의 https:·data:·blob: : 책 표지가 외부 주소이고 PWA 아이콘·생성 이미지가 있다.
 * - worker-src 'self': 서비스 워커(/sw.js).
 * - report-uri는 두지 않는다(받을 곳이 없다). 위반은 브라우저 콘솔에서 본다.
 */
export function cspReportOnly(isDev: boolean): string {
  return [
    "default-src 'self'",
    // 개발 서버에서는 Vercel Analytics·Speed Insights 스크립트를 va.vercel-scripts.com에서 받는다(운영은 같은 출처 /_vercel)
    `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval' https://va.vercel-scripts.com" : ''}`,
    // 두 앱 layout이 구글 폰트 스타일시트를 <link>로 불러온다
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://cdn.jsdelivr.net",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data: https://fonts.gstatic.com https://cdn.jsdelivr.net",
    // 개발 서버는 HMR 웹소켓을 쓴다
    `connect-src 'self'${isDev ? ' ws: wss:' : ''}`,
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
}

/** 모든 경로에 붙는 보안 헤더. */
export function securityHeaders(isDev: boolean): HeaderEntry[] {
  return [
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    { key: 'X-Frame-Options', value: 'DENY' },
    { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
    // 쓰지 않는 기능을 끈다
    { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()' },
    { key: 'Content-Security-Policy-Report-Only', value: cspReportOnly(isDev) },
  ];
}
