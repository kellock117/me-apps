# 보안 헤더와 헬스 라우트

스펙은 GitHub 이슈 #92(결정 D18·D19), 이 기능은 #96입니다. 코드는 `packages/core/src/security-headers.ts`, `health.ts`와 각 앱의 `next.config.ts`, `app/api/health/route.ts`, `proxy.ts`입니다.

## 무엇
1. **보안 응답 헤더**: 두 앱(book·workout)의 모든 경로(페이지·정적 파일)에 붙습니다. `next.config.ts`의 `headers()`가 `securityHeaders()`를 `/:path*`에 걸고, book은 그 뒤에 `/sw.js` 캐시 헤더를 따로 둡니다(키가 달라 서로 덮지 않습니다).
2. **헬스 라우트** `GET /api/health`: 로그인 없이 부릅니다. 앱이 살아 있고 DB에 붙는지만 알려 줍니다.

## 헤더 목록
| 헤더 | 값 | 이유 |
|---|---|---|
| `X-Content-Type-Options` | `nosniff` | 브라우저가 파일 종류를 추측해 실행하지 않게 |
| `X-Frame-Options` | `DENY` | 다른 사이트가 iframe으로 끼워 넣지 못하게 |
| `Referrer-Policy` | `strict-origin-when-cross-origin` | 다른 사이트로 갈 때 주소의 경로를 넘기지 않게 |
| `Permissions-Policy` | `camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()` | 쓰지 않는 브라우저 기능을 끔 |
| `Content-Security-Policy-Report-Only` | `cspReportOnly()` 참고 | **막지 않고 위반을 로그만 남김** |

## 헬스 라우트 사용법
- 정상: `200 {"ok":true}`. DB 질의가 실패하거나(에러·연결 불가·환경변수 없음) 5초가 넘으면 `503 {"ok":false}`.
- 응답에 데이터·에러 메시지·버전은 없습니다. `Cache-Control: no-store`.
- 확인 질의는 book `book_members`, workout `workout_sessions`에서 1행(`select id limit 1`)입니다.
- 예: `curl -i https://book.jaewon-choi.dev/api/health`, `curl -i https://workout.jaewon-choi.dev/api/health`. 매일 운영 헬스체크(#101)와 E2E(#103)가 이 주소를 씁니다.
- 판정은 `health.ts`의 순수 함수(`judgeHealth`, `checkHealth`)라서 `health.test.ts`로 고정했습니다.

## 특이사항
- **proxy matcher에서 `api/health`를 제외했습니다**(book은 `api/cron`과 같은 방식). 게스트 허용 목록(`GUEST_PAGES`)은 "화면" 규칙이라 API는 matcher 제외가 맞습니다. 새 쓰기 동작이 아니라 GET 읽기 라우트라 로그인 확인 규칙 대상이 아닙니다.
- **CSP는 report-only입니다.** 위반은 브라우저 콘솔에서만 보입니다(`report-uri`가 없습니다). 막는 CSP로 바꾸려면 운영에서 위반이 없는지 관찰한 뒤, 인라인 스크립트용 nonce 도입이 필요합니다(지금은 `script-src 'unsafe-inline'`).
- **외부 폰트**: 두 앱 layout이 구글 폰트와 Pretendard(`cdn.jsdelivr.net`, book)를 `<link>`로 불러와서 CSP에 `fonts.googleapis.com`·`cdn.jsdelivr.net`(style)과 `fonts.gstatic.com`·`cdn.jsdelivr.net`(font)을 허용했습니다. 개발 서버에서는 `va.vercel-scripts.com`(Vercel 분석 스크립트)도 script에 허용합니다. 개발 서버에서 처음엔 위반 로그가 수백 건 나와 발견했습니다. 외부 출처를 새로 쓰면(이미지 `https:`는 전체 허용) CSP에 더해야 로그가 안 쌓입니다.
- `unsafe-eval`과 웹소켓(`ws:`)은 개발 서버(`next dev`)에서만 허용합니다.
- 헤더는 `next.config.ts`가 붙이므로 `proxy.ts`가 리다이렉트하는 응답(307)에도 붙습니다.
