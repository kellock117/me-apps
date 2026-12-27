# CI에서 로컬 Supabase 띄우기

## 무엇
PR마다 GitHub Actions 러너에서 로컬 Supabase(Docker)를 띄우고, 마이그레이션 적용과 시험 데이터(`seed:dev`) 주입까지 끝내는 재사용 단계다. E2E와 백업 복원 리허설 job이 같은 단계를 가져다 쓴다(하네스 보강 스펙 #92의 선행 조각, 티켓 #93).

## 동작
- 재사용 단계: `.github/actions/local-supabase/action.yml` (composite action). 호출하는 job이 `actions/checkout` 뒤에 `- uses: ./.github/actions/local-supabase` 한 줄만 쓰면 된다. pnpm·Node 설치부터 해 주므로 호출 job은 따로 준비할 게 없다.
- 끝나면 같은 job의 다음 단계에서 `SUPABASE_URL`, `SUPABASE_SECRET_KEY`(앱이 쓰는 이름 그대로)로 로컬 DB에 접근한다. `apps/book/.env.local`도 만들어 둔다(`seed:dev` 요구).
- 확인 명령: `node scripts/check-local-supabase.mjs`. 표 8개의 행 수를 읽어 마이그레이션과 시험 데이터가 들어갔는지 본다.
- 단독 실행·측정용 워크플로: `.github/workflows/local-supabase.yml` (PR마다). `deploy.yml`의 verify → db-plan → supabase → vercel 순서와 마이그레이션 승인과는 독립이다.
- `supabase/seed.sql`은 실명 때문에 레포에 없다. 단계가 `seed.example.sql`(가짜 이름)을 복사해 쓴다.
- 시작은 `supabase start` 하나다. 빈 DB에 마이그레이션과 seed.sql이 모두 적용되므로 `db reset`은 따로 안 한다.
- 앱이 안 쓰는 서비스(studio, imgproxy, mailpit, edge-runtime, logflare, vector, realtime)는 띄우지 않아 시간을 줄인다(`exclude` 입력).

## 측정값
PR #106의 CI 실행 1회(2026-12-16, ubuntu-latest, 이미지 받기 포함). `[추정]`("몇 분일지")이 해소됐다: **약 1분**이다.
| 항목 | 값 |
|---|---|
| 의존성 설치 (pnpm 캐시 적중) | 1초 |
| `supabase start` (이미지 받기, 마이그레이션 15개, seed.sql 포함) | 53초 |
| `seed:dev` + 확인 | 약 1초 |
| 단계 합계(checkout 제외) | 약 64초 |
| job 전체 | 약 71초 (08:44:46 → 08:45:57) |

한계: 실행 1회뿐이라 편차를 모른다. 이미지 캐시가 없는 러너였으니 느린 쪽에 가깝다고 `[추정]`한다. 같은 job의 시간은 Step Summary 표에 매번 찍힌다.

## verify에 넣을지, 별도 job으로 둘지
**별도 job으로 둔다.** 이유:
1. 1분은 `verify`(약 1분 20초)에 더해도 감당할 수준이라 시간 때문에 못 넣는 건 아니다.
2. 그래도 `verify`는 main 보호의 필수 검사이고 `deploy.yml`의 `db-plan`이 `needs: verify`로 기다리고 `supabase`·`vercel`이 그 뒤에 돈다. Docker 이미지 받기는 네트워크에 따라 흔들리는데, 그 실패가 곧 모든 배포 차단이 된다.
3. 이 단계의 주 사용처는 E2E(#103)와 복원 리허설(#102)이다. 각자 job이 이 단계를 부르므로, `verify`에도 넣으면 같은 부팅을 두 번 하게 된다.
4. 지금은 필수 검사가 아니다(보호 규칙의 필수 목록에 `verify`만 있다). E2E(#103)는 이 단계를 쓰는 별도 `e2e` job으로 만들었다(`docs/features/e2e.md`). 필수 검사에 올릴지는 거기서 다룬다.

## 특이사항
- 러너에서 `docker`가 이미 깔려 있어야 한다(ubuntu-latest는 있음).
- 로컬에서 같은 흐름을 흉내 내려면 Docker를 켜고 `npx supabase start` 뒤 `pnpm --filter book seed:dev`. 이 작업 중에는 Docker가 꺼져 있어 로컬 재현은 못 했고 CI로만 확인했다.
- **Supabase CLI 버전은 3.6.0으로 고정**(`action.yml`의 `setup-cli`). 첫 성공 실행(run 49756363560)이 `latest`로 받아 실제 쓴 버전이다. `latest`는 최신 릴리스를 GitHub API로 조회하는데, 마지막 커밋의 실행(run 49757112276)에서 "rate limit exceeded"로 실패했다.
- 버전 올리는 법: `action.yml`의 숫자를 바꾸고 PR의 `local-supabase` 실행이 통과하는지 본다. 자동 갱신은 스펙 #92의 공급망 티켓(#97)이 Dependabot 등으로 이어받는다. 그 전에는 손으로 올린다.
