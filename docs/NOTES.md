# 특이사항 (NOTES)

발견할 때마다 바로 추가한다. 코드로 알 수 없는 것, 함정, 가정, 사용자가 해야 할 일.
- 기능별 특이사항은 앱 전용이면 [`docs/book/features/`](book/features/)·[`docs/workout/features/`](workout/features/), 두 앱 이상이 쓰거나 도구면 [`docs/features/`](features/)에 있다. 여기에는 여러 기능에 걸친 것만 둔다.

## 환경·도구
- `pnpm e2e`는 포트(4200·4201)와 로컬 DB를 모든 worktree가 같이 써서, 다른 실행이 끝날 때까지 기다린다([E2E](features/e2e.md)의 「겹쳐 돌리기」). 이 변경이 없는 옛 브랜치의 worktree가 나중에 돌리면 여전히 `already used`로 멈춘다. 개발 편의 도구라 스펙 없이 고쳤다(2026-12-27, 사용자 결정) (D86). 2026-12-27에 `meeting-finish`가 한 번 시간 초과로 실패하고 다시 돌리면 통과했다(같은 DB를 동시에 쓴 탓인지는 `[미확인]`). #138 작업 중에도 같은 시나리오가 30초 시간 초과로 한 번 실패하고 다시 돌리면 통과했다(원인 `[미확인]`).
- 새로 배포하면 열려 있던 옛 화면의 서버 액션 호출이 "Failed to find Server Action"으로 실패할 수 있다(Next `server-actions.md`의 Deployment considerations). 배포 워크플로가 `.next/cache`를 되살리지 않아 배포할 때마다 action ID가 바뀔 것으로 보인다(로컬 재현: 캐시를 지운 빌드는 코드가 같아도 바뀜, 같은 `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY`를 주면 안 바뀜. Vercel에 이 키가 있는지는 확인 안 함). 키는 고정하지 않기로 함(D76). 운동 앱 저장은 이때 "새 버전"이라고 안내한다(`lib/save-error.ts`, 그 코드가 없는 옛 화면은 "네트워크가 불안정해요"). 앱을 완전히 껐다 다시 열면 기기 기록으로 저장된다. 2026-12-27 운동 중 배포 때 겪음. 운동 시간에는 운동 앱 배포를 피한다.
- corepack이 pnpm 12를 읽지 못해(`pnpm.cjs` 없음) pnpm 10.18.3으로 고정했다. 루트 `package.json`의 `packageManager`.
- pnpm이 esbuild 빌드 스크립트를 막아서 `pnpm.onlyBuiltDependencies: ["esbuild"]`를 둔다(tsx가 필요로 함).
- `next dev`가 가끔 레포 루트에 `.next`를 만든다. 지워도 된다.
- Next 16은 `middleware.ts` 대신 `proxy.ts`를 쓴다.
- zsh에서 `grep --include=*.ts`는 glob 오류가 난다. 따옴표로 감싸거나 `--exclude-dir=node_modules`로 거른다. macOS `sed -i`는 `sed -i ''`다(여러 줄 편집은 python이 안전).
- 로컬 Supabase나 Docker가 꺼져 있으면 앱이 "fetch failed" 500만 보여 준다. 먼저 Docker와 `npx supabase status`를 본다.
- `.claude/launch.json`(개발 서버 설정: book 3000, workout 3001)은 gitignore라서 새 체크아웃에는 없다.
- `.gitignore`의 `tools/*/tsconfig.json`(priority-mod validate가 만드는 파일용)이 `tools/` 아래 새 패키지의 `tsconfig.json`도 막는다. `git add`가 경고만 내고 나머지는 올라가서, 모르고 push하면 CI `typecheck`가 `tsc` 도움말만 출력하며 실패한다. 새 `tools/<이름>`을 만들면 `.gitignore`에 `!tools/<이름>/tsconfig.json` 예외를 더하고, 커밋 뒤 `git ls-files tools/<이름>`으로 빠진 파일이 없는지 본다(#94에서 겪음, `tools/repo-checks`는 예외 처리됨).
- `noUnusedLocals`가 켜져 있어 안 쓰는 변수·import는 `typecheck`에서 실패한다. `.next/dev/types/validator.ts`는 Next가 만드는 파일이라 workout tsconfig에서 제외했다.

- oxlint의 await 누락 규칙(`no-floating-promises`)은 타입 인식이라 `--type-aware`가 있어야 돈다. 이 레포에서 잡는 것을 임시 파일로 확인했다. 자세한 것은 `docs/features/lint.md`.

## 이동·호환
- 독서 전용이던 쿠키 이름은 `apps/book/lib/auth/cookies.ts`, 토스트 문구는 `apps/book/lib/toast-messages.ts`.
- `apps/book/lib/stats.ts`가 `todayInSeoul`, `daysBetween`을 core에서 다시 내보낸다(기존 import 호환용, 나중에 정리 가능).
- 노션 스냅샷 경로는 `apps/book/scripts/fixtures/notion-snapshot.json`(개인정보, git 제외).
- 공개 레포에 못 쓰는 실명·개인 기록은 루트 `.private/`(git 제외)에 둔다. 폴더가 없으면 만든다.

## 배포 (사용자가 할 일)
- 기존 Vercel 프로젝트(이름은 옛 이름 `book-club` 그대로)의 Root Directory를 `apps/book`으로 바꾼다. 바꾸기 전에 main에 머지하면 배포가 깨진다.
- `workout` 프로젝트를 새로 만든다(Root Directory `apps/workout`). env: SUPABASE_URL, SUPABASE_SECRET_KEY, WORKOUT_PASSWORD.
- 도메인: `book.jaewon-choi.dev` → book, `workout.jaewon-choi.dev` → workout. 기존 `*.vercel.app`은 book에 그대로 둔다.
- GitHub 시크릿: `VERCEL_PROJECT_ID_BOOK`, `VERCEL_PROJECT_ID_WORKOUT`.

## 가정
- 운동 원본은 Supabase만. 노션 🏋️ DB는 더 쓰지 않기로 정했다(2026-11-17, DB 자체는 남아 있다).

## CI
- `.github/workflows/deploy.yml`: verify(전체 `pnpm turbo typecheck test build`)와 e2e-main(main에서만, `e2e.yml` 재사용) → db-plan(dry-run) → supabase(db push, 적용할 것이 있을 때만) → vercel(앱 matrix) → health(`health-check.yml` 재사용) (D89). 비밀 값 없이 도는 verify는 자리표시 env로 빌드한 뒤, `scripts/smoke.mjs`로 빌드된 앱을 띄워 `/login`·PWA 파일·잠금 응답(리다이렉트·401)을 확인한다. DB가 필요한 화면, 서버 액션, 브라우저 동작, 실제 환경 변수는 못 잡는다.
- Vercel 잡은 `turbo query affected --packages <앱> --base HEAD^1`로 "그 앱 또는 의존 패키지가 바뀐 경우"만 배포한다. 수동 실행(workflow_dispatch)은 항상 배포한다. 마이그레이션(supabase/)만 바뀐 커밋은 앱을 다시 배포하지 않는다.
- **main의 e2e가 실패하면 그 커밋은 배포되지 않는다.** 다음 커밋이 테스트만 고치면 `turbo query affected`가 직전 커밋하고만 비교해 앞의 앱 변경이 배포에서 빠질 수 있다. 실패한 실행을 다시 돌리거나 `CI & Deploy`를 수동 실행한다. 배포 뒤 health 실패는 알리기만 하고 되돌리지 않는다. 응답에 버전이 없어 새 배포가 응답했다는 증거는 아니다.
- 시크릿 이름이 바뀌었다: 기존 `VERCEL_PROJECT_ID` → `VERCEL_PROJECT_ID_BOOK`. 새로 `VERCEL_PROJECT_ID_WORKOUT`이 필요하다. 머지 전에 GitHub에서 추가해야 한다.
- 이 워크플로는 아직 GitHub에서 돌려 보지 않았다 (PR을 올려야 verify를 확인할 수 있고, vercel 잡은 main 머지 때만 돈다).
  > ⚠️ 폐기 (2026-11-25): verify는 PR #71부터 GitHub에서 돌고 있다. vercel 잡은 main 머지 때 돈다.
- **CI/CD 소요 시간(2026-12-28 측정, D94)**: PR 검사는 병렬이라 가장 긴 `e2e`가 좌우해 약 2~2분 30초(`e2e` 120~152초, #146~#154). 머지 뒤에는 main에서 `e2e`를 다시 돌리기 시작한 뒤의 실행이 220초였다(#153, 앱 배포는 건너뜀). 앱까지 배포하면 40~50초쯤 더 걸릴 것으로 본다 `[추정]`.
- **main 보호(2026-11-25)**: 규칙 "main: verify 필수"(ruleset)가 PR을 거치게 하고 `verify`·`e2e` 통과를 머지 조건으로 건다(2026-12-28 규칙 확인. 규칙 이름은 "verify 필수"지만 `e2e`도 들어 있다). 지금 값은 `gh api repos/kellock117/me-apps/rulesets`로 본다(여기에 적으면 설정이 바뀔 때 낡는다). 관리자 우회는 2026-11-25에 껐다. 장애 때 직접 푸시해야 하면 규칙의 `bypass_actors`를 잠시 열고 끝나면 비운다. PR을 올린 뒤 `gh pr merge <번호> --auto --merge`를 걸면 verify 통과 때 GitHub이 머지한다. 마이그레이션이 든 PR은 머지 뒤 `production-db` 승인 단계에서 기다린다(D80). 승인 규칙이 실제로 걸려 있는지는 `gh api repos/kellock117/me-apps/environments/production-db`로 본다. 규칙은 확인했다: verify가 실패한 PR은 auto-merge를 걸어도 `BLOCKED`로 열려 있었다.
- **마이그레이션 승인(2026-12-27, D80)**: Supabase GitHub 연동의 운영 자동 적용은 꺼 둔다. 켜져 있으면 승인 전에 DB가 바뀐다(그동안 그랬던 것으로 보임 `[추정]`: CI의 `db push`에는 늘 적용할 것이 없었다). 워크플로가 없는 환경 이름을 참조하면 GitHub이 규칙 없이 만든다(`production`은 규칙이 없어 한 번도 멈추지 않았다).
- 승인을 기다리는 동안 다음 main 배포는 줄을 서고, 대기 중인 것은 하나만 남는다. `turbo query affected`는 직전 커밋하고만 비교해서 취소·거절된 실행의 앱 변경이 빠질 수 있다. 그때는 `CI & Deploy`를 수동 실행(workflow_dispatch)한다.
- `db:types`는 임시 파일(`database.ts.tmp`)에 쓴 뒤 옮긴다. 예전 방식(`> database.ts`)은 `supabase` 실행이 실패하면 파일을 빈 파일로 만들었다(이번에 실제로 겪음, git으로 복구). 생성 결과는 줄 모양이 지금 파일과 다르지만 내용은 같다. 확인: 직접 쓴 workout 3개 테이블 타입이 생성본과 열·null 여부가 모두 일치했다.
- 로컬 Supabase는 Docker Desktop을 켜야 한다 (`open -a Docker`). 이미지가 캐시돼 있으면 `supabase start`가 1분 안에 끝난다.
- `next dev`가 `AGENTS.md`를 자동 생성/재생성한다. 각 앱 next.config에 `agentRules: false`를 두어 앱 폴더에는 만들지 않게 했다. 루트 `AGENTS.md`(CLAUDE.md가 `@AGENTS.md`로 읽음)만 커밋한다.

## 테이블 접두사 (2026-11-14)
- 독서 모임 테이블에 `book_`를 붙였다: `members`→`book_members`, `books`→`book_books`, `meetings`→`book_meetings`, `meeting_attendees`→`book_meeting_attendees`, `ratings`→`book_ratings`, 뷰 `member_stats`→`book_member_stats`. `book_interests`·`book_stats`·`workout_*`는 원래 접두사가 있어 그대로다. 마이그레이션은 `20261114000000_book_prefix.sql`이고 데이터는 그대로다(이름표만 바뀜).
- `books`가 `book_books`가 된 것은 어색하지만 "예외 없음" 규칙이 더 중요하다고 정했다(접두사만 보고 앱을 가르기 위해). 규칙은 CLAUDE.md "테이블 이름".
- 이름을 바꾸지 않은 것: 외래 키·check·unique 제약의 자동 이름(`books_selected_by_fkey` 등). 앱이 이름으로 쓰지 않는다. 기본 키와 인덱스, 트리거는 바꿨다.
- 옛 이름 백업의 복원 방법은 [백업](features/backup.md).

## 이 레포 첫 rpc 사용 (2026-12-09)
- `book_finish_and_select`가 이 레포에서 `db.rpc`를 쓰는 첫 Postgres 함수다(supabase-js에는 다중 문 트랜잭션이 없어서). 함수는 service 키만 실행하게 `revoke`한다(새 함수는 기본으로 anon에도 열려 있다). 결정은 [ADR 0005](book/adr/0005-finish-select-in-db-function.md), 로컬 확인은 `pnpm --filter book verify:finish-select`.

## 책 검색 (카카오)
- 카카오 책 검색의 `contents`(→ 책 소개)는 255자 안팎에서 문장 중간에 끊긴다. 2026-12-27 『멋진 신세계』·『1984』 검색 결과에서 확인했다(147~271자). 화면이 자르는 것이 아니므로, 전체 소개가 필요하면 관리 화면에서 "책 소개"를 직접 고친다(3000자까지).
