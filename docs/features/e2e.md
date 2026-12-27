# E2E (Playwright)

## 무엇
빌드한 두 앱(book, workout)을 운영과 같은 `next start`로 띄우고, 로컬 Supabase의 시험 데이터로 화면 흐름을 브라우저·HTTP로 확인한다. 하네스 보강 스펙 #92의 E2E 기반 티켓(#103)이다. 뒤따르는 #104(모임 완료→선정), #105(모든 페이지·데이터 표시)가 같은 기반 위에 시나리오를 더한다.

## 지금 확인하는 것 (`tools/e2e/tests`)
| 파일 | 확인 |
|---|---|
| `guest.spec.ts` | 게스트에게 읽는 화면(홈·책장·모임·위시리스트·문장·규칙·책 상세)이 열리고 시험 데이터(책 제목·리뷰·문장)가 뜬다. 멤버 실명은 "멤버 A"로 가려진다. 쓰는·관리하는 화면(`/rate`, `/select`, `/admin…`, `/who`, `/wishlist/new`)과 책 검색 API는 로그인으로 보낸다(401·307). **게스트가 열려 있는 화면 주소로 쓰기 액션을 직접 보내도** 액션이 로그인 확인에서 돌려보내고 DB가 그대로다(book `saveProgress`, workout `finishWorkout`). workout은 홈만 열리고 나머지는 로그인으로 간다. |
| `runs.spec.ts` | 지어낸 `export.zip`(`apps/workout/lib/health-export.fixture.ts`)을 화면에서 올려 러닝 목록에 뜨는지, 다시 올려도 늘지 않는지, 잘못된 파일은 저장하지 않는지 본다. 수기 입력(확인 화면, 저장 직후 목록, "이미 있어요")과 가져오기가 가장 가까운 수기 기록 하나만 덮는지도 본다. 게스트는 새 탭이 없고 `importRun`·`addManualRun`을 직접 불러도 저장되지 않는다. 2031년 날짜 행만 만들고 지운다. |
| `headers-health.spec.ts` | 두 앱의 화면(200)·리다이렉트(307)·API·정적 파일 응답에 보안 헤더 4개가 값까지 맞게 붙고 report-only CSP도 있다(막는 CSP는 없다). `/api/health`는 로그인 없이 `200 {"ok":true}`, `no-store`. |
| `all-pages.spec.ts` | (1) **라우트 목록 대조**: 두 앱의 `app/**/page.tsx`·`route.ts`를 스캔해 파일 안의 목록과 양쪽으로 맞춘다. 새 라우트를 만들고 목록에 안 더하면(또는 지우고 안 뺐으면) 실패한다. (2) 로그인한 멤버·관리자로 book의 모든 화면·API(`/admin/backup`, 크론 401 포함)와 workout 홈·로그인을 열어 200과 **시험 데이터가 화면에 실제로 보이는지**(책 제목·리뷰·문장·멤버 이름·모임 회차) 본다. |
| `meeting-finish.spec.ts` | 관리자 로그인(사이트 로그인 → "나는 누구" → `/admin` 비밀번호) 후 현재 모임(회차 91)의 `기록하기` → `모임 완료 · 다음 책 정하기` → 위시리스트 책·날짜·이유로 저장하면, 홈에 완료 토스트가 뜨고 관리자 모임 목록에 새 회차(92)가 새 책으로 생기며 DB에서 이전 책 `done`·고른 책 `reading`·새 모임이 확인된다. 이전 책은 저장 전까지 `reading`이다. 끝난 모임의 완료 화면은 다시 열리지 않는다. |
| `login-helper.spec.ts` | 헬퍼 `login()`이 두 앱에서 실제로 로그인된다(뒤따르는 시나리오가 믿고 쓰는 바닥 확인). |

## 로컬에서 돌리기 (한 명령)
Docker를 켜고 루트에서:
```bash
pnpm e2e
```
`scripts/e2e.mjs`가 순서대로 한다: 로컬 Supabase 확인(없으면 `supabase start`, 처음엔 이미지를 받느라 몇 분) → 시험 데이터 주입(`seed:dev`, 멱등) → 두 앱 빌드 → Chromium 확인 → Playwright 실행. 끝나도 Supabase는 끄지 않는다(다음이 빠르다). 끄려면 `npx supabase stop`.
- 빌드를 건너뛰려면(코드를 안 바꿨을 때): `pnpm e2e --no-build`. 뒤의 인자는 Playwright에 넘어간다(`pnpm e2e --no-build guest`, `--headed`, `--debug`).
- 직접 돌리려면: Supabase와 빌드를 준비하고 `SUPABASE_URL`·`SUPABASE_SECRET_KEY`를 준 뒤 `pnpm --filter @me/e2e e2e`. 두 값이 없거나 로컬 주소가 아니면 설정이 던지며 멈춘다(운영 DB를 건드리지 않게).
- 앱은 포트 4200(book)·4201(workout)에 뜬다. 이미 떠 있는 서버는 재사용하지 않는다(오래된 빌드가 섞이는 것을 막으려고). 포트가 쓰이고 있으면 실패한다.
- 실패하면 `tools/e2e/test-results/`에 trace가 남는다: `pnpm --filter @me/e2e exec playwright show-trace <trace.zip>`.

## CI (`.github/workflows/e2e.yml`)
- PR마다(그리고 수동 실행) 도는 `e2e` job. 재사용 단계 `.github/actions/local-supabase`로 로컬 Supabase·시험 데이터를 준비하고, 빌드 → Chromium 설치 → `pnpm --filter @me/e2e e2e`. 실패하면 trace를 아티팩트(7일)로 남긴다. 비밀 값은 쓰지 않는다.
- **문서만 바뀐 PR은 건너뛴다.** 바뀐 파일이 모두 `docs/` 아래이거나 루트의 `*.md`면(`apps/book/content/*.md`는 `/rules` 화면이 그리는 앱 콘텐츠라 문서로 치지 않는다) 뒤 단계를 건너뛰고 job은 성공으로 끝난다. workflow를 `paths-ignore`로 막지 않는 이유: job이 아예 생기지 않으면 필수 검사가 "대기 중"으로 남아 머지가 막힌다. 건너뛴 job은 성공이라 필수 검사를 통과한다. 수동 실행은 항상 돈다.
- **머지를 막으려면** main 보호 규칙의 필수 검사에 `e2e`를 더해야 한다(저장소 설정이라 코드로는 못 한다). 등록 전까지는 실패해도 머지를 못 막는다. 등록 상태는 아래 "확인 기록"에 적는다.

## 새 라우트를 만들면
`all-pages.spec.ts`의 `BOOK_ROUTES`(또는 `WORKOUT_ROUTES`)에 라우트를 더하고, 그 화면을 여는 테스트에 "시험 데이터가 보이는지" 확인을 넣는다. 안 더하면 `라우트 목록` 테스트가 새 라우트 이름을 찍으며 실패한다. 동적 라우트(`[id]`)는 DB에서 읽은 실제 id로 연다. 이 목록 대조는 폴더 구조를 읽을 뿐이라 `next build`의 라우트 표에 기대지 않는다(빌드 출력 형식이 바뀌어도 안 깨진다).

## 새 시나리오를 더하는 법 (#104, #105)
- `tools/e2e/tests/<이름>.spec.ts`를 만들면 로컬·CI가 그대로 돌린다(설정·job을 안 건드린다).
- 헬퍼는 `tools/e2e/src/helpers.ts`: `loginAdmin(page)`(book 관리자 로그인; 먼저 `login`과 "나는 누구" 선택이 필요, 관리자도 10분 10회 제한), `dbPatch`·`dbDelete`(DB를 바꾸는 시나리오의 준비·정리 전용), `login(page, app)`(로그인; **IP당 10분 10회 제한**이라 시나리오마다 새로 하지 말고 재사용), `postAction(...)`(화면 없이 서버 액션 직접 호출), `serverActionId`, `dbRows(table, query)`(DB 읽기 전용), `expectSecurityHeaders`, `SEED_BOOKS`(시험 데이터 고정 id). 주소·포트·비밀번호는 `src/env.ts`.
- 테스트는 한 번에 하나씩 돈다(`workers: 1`). 같은 DB를 쓰므로, DB를 바꾸는 시나리오(#104)는 시작 전에 시험 데이터를 되돌리거나(`seed:dev`는 고정 id를 upsert하는 멱등) 자기가 만든 행만 만든다.

## 특이사항
- **관리자 비밀번호는 `src/env.ts`의 `ADMIN_PASSWORD`(시험용)를 설정이 `ADMIN_PASSWORD` 환경 변수로 앱에 넣는다.** 관리자 화면(`/admin…`)은 사이트 로그인 뒤에 이 두 번째 비밀번호가 필요하다.
- 로그인 뒤 book은 `/who` 화면을 그리지만 **주소는 `/` 그대로**다. 멤버를 고른 뒤에는 `waitForURL`이 아니라 "나는 누구?" 제목이 사라지기를 기다린다.
- 화면이 스트리밍 중에 `redirect()`하면 응답은 200이고 주소가 조금 뒤에 바뀐다(예: 읽는 중이 아닌 책의 모임 완료 화면 → `/admin/meetings`). 이럴 땐 `waitForURL`로 기다린다.
- workout은 시험 데이터를 주입하지 않아(`seed:dev`는 book 전용) 홈의 "데이터가 보이는지"는 보지 못하고, 로그인 후 "운동 기록하기" 탭이 열리는지만 본다. 달리기 데이터는 `runs.spec.ts`가 직접 만들고 지운다.
- 크론 API(`/api/cron/*`)는 토큰 없는 401만 본다. 토큰을 주면 백업 업로드·푸시 발송이 일어나서 시험에서 부르지 않는다.
- **DB를 바꾸는 시나리오는 끝나면 되돌린다**(`meeting-finish.spec.ts`의 `afterAll`). 모임 완료는 모임 날짜가 되어야 열려서, 시작 전에 시험 데이터의 현재 모임(91회) 날짜를 오늘로 당기고, 끝나면 새 모임(92회)을 지우고 책 상태·날짜를 시험 데이터대로 돌린다. 읽는 책은 한 권만 가능(`book_books_one_reading_idx`)이라 새 책을 먼저 위시로 내리고 원래 책을 올린다. 같은 DB를 다른 앱·세션이 동시에 쓰면 서로 섞이니 한 번에 하나만 돌린다.
- **쓰기 막힘 테스트는 액션이 실제로 돌았는지도 본다.** 서버 액션은 그 액션을 가진 화면의 주소로만 호출된다(다른 주소로 보내면 409/400 "없는 액션"). 그래서 `postAction`은 액션을 가진 화면 주소로 보내고, 303 + `Location`(book `/who`, workout `/login`)을 확인한다. 가드를 일부러 빼면 두 테스트가 실패하는 것을 확인했다(변이 시험, 아래의 한계 참고).
- 서버 액션 id는 빌드마다 바뀐다. `serverActionId`가 `apps/<앱>/.next/server/server-reference-manifest.json`에서 이름으로 찾는다. 그래서 **빌드 뒤에** 돌려야 한다.
- 로그인 직후 book은 `/`로 갔다가 `/who`로 한 번 더 간다. `login()`은 화면이 가라앉을 때까지(`networkidle`) 기다린다.
- 홈·책 상세 같은 화면은 일부가 스트리밍으로 늦게 채워진다("불러오는 중…"). 본문을 읽기 전에 기다릴 표시를 `expect(...).toBeVisible()`로 먼저 기다린다(처음에 이름 가림 테스트가 이것 때문에 흔들렸다).
- `@playwright/test`는 루트의 `playwright-core`(부팅 스모크용)와 같은 `1.65.1`로 고정했다. 브라우저 내려받기가 한 벌만 되게 하려는 것이다. 올릴 때는 둘을 같이 올린다.
- CI는 `verify`가 한 번 빌드하고 `e2e`가 다시 빌드한다(약 30초). 두 job이 독립이라 캐시를 공유하지 않는다.
- `tools/e2e`의 스크립트 이름은 `test`가 아니라 `e2e`다. `turbo test`(필수 검사 `verify`)가 이 패키지를 집어 DB 없이 돌리다 실패하는 것을 막으려는 것이다.

## 확인 기록
- (2026-12-20) #105 `all-pages.spec.ts`: 로컬 10개 통과. 일부러 시험 데이터를 안 넣는 확인(되돌림): `book_quotes`를 비우면 책 상세 시나리오가 "밑줄 친 문장 안 보임"으로 실패했다. 새 라우트 확인: 빈 `app/zz-tmp/page.tsx`를 만들면 라우트 목록 테스트가 `+ "/zz-tmp"`를 찍으며 실패했다(파일은 지움).
- (2026-12-20) #104 모임 완료→선정: 로컬 통과. 일부러 흐름을 깨뜨리는 변이 시험(되돌림): `finishAndSelect`가 DB 함수에 끝나는 책 대신 새 책 id를 넘기게 하면(`p_prev_book_id: bookId`) 저장이 거절되어 홈으로 못 가고 시나리오가 실패했다(30초 시간 초과). 원래대로 되돌리면 통과한다.
- (2026-12-20) 로컬: `pnpm e2e` 12개 통과, 같은 시나리오를 5번 반복해도(50개) 전부 통과. 가드 변이 시험(되돌림): workout `finishWorkout`의 `requireSite()`를 빼면 응답이 303이 아닌 200이 되어 workout 쓰기 테스트가 실패했다. book `saveProgress`는 로그인 확인을 완전히 빼면 타입 오류로 빌드가 안 돼서, 가짜 멤버를 끼워 넣어 확인했고 응답이 303이 아닌 500(TypeError)이 되어 실패했다. 즉 book은 "가드가 없으면 쓰기가 성공하는 것"까지 보인 것이 아니라 "가드의 303 응답이 달라지면 잡는다"까지만 확인했다.
- (2026-12-20) CI: PR #120에서 `e2e` job이 통과했다(1분 47초, 로컬 Supabase 준비·빌드·Chromium 설치·12개 시나리오 포함). main 보호 규칙의 필수 검사에 `e2e`를 `verify`와 함께 등록했다.
- 문서만 바뀐 PR 건너뛰기: (2026-12-20) 이 문서만 고친 PR #122에서 확인했다: `e2e` job은 6초에 성공으로 끝났고(뒤 단계 건너뜀), 필수 검사 `verify`·`e2e`가 모두 통과해 머지 가능(CLEAN) 상태가 됐다.
