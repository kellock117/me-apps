# CI에서 로컬 Supabase 띄우기

## 무엇
PR마다 GitHub Actions 러너에서 로컬 Supabase(Docker)를 띄우고, 마이그레이션 적용과 시험 데이터(`seed:dev`) 주입까지 끝내는 재사용 단계다. E2E와 백업 복원 리허설 job이 같은 단계를 가져다 쓴다(하네스 보강 스펙 #92의 선행 조각, 티켓 #93).

## 동작
- 재사용 단계: `.github/actions/local-supabase/action.yml` (composite action). 호출하는 job이 `actions/checkout` 뒤에 `- uses: ./.github/actions/local-supabase` 한 줄만 쓰면 된다. pnpm·Node 설치부터 해 주므로 호출 job은 따로 준비할 게 없다.
- 끝나면 같은 job의 다음 단계에서 `SUPABASE_URL`, `SUPABASE_SECRET_KEY`(앱이 쓰는 이름 그대로)로 로컬 DB에 접근한다. `apps/book/.env.local`도 만들어 둔다(`seed:dev` 요구).
- 확인 명령: `node scripts/check-local-supabase.mjs`. 표 8개의 행 수를 읽어 마이그레이션과 시험 데이터가 들어갔는지 본다.
- 단독 실행·측정용 워크플로: `.github/workflows/local-supabase.yml` (PR마다). `deploy.yml`의 verify → supabase → vercel 순서와 production 승인과는 독립이다.
- `supabase/seed.sql`은 실명 때문에 레포에 없다. 단계가 `seed.example.sql`(가짜 이름)을 복사해 쓴다.
- 시작은 `supabase start` 하나다. 빈 DB에 마이그레이션과 seed.sql이 모두 적용되므로 `db reset`은 따로 안 한다.
- 앱이 안 쓰는 서비스(studio, imgproxy, mailpit, edge-runtime, logflare, vector, realtime)는 띄우지 않아 시간을 줄인다(`exclude` 입력).

## 측정값
| 항목 | 값 |
|---|---|
| 의존성 설치 | [미확인] 실제 PR 실행 후 기입 |
| `supabase start` (이미지 받기 포함) | [미확인] |
| `seed:dev` | [미확인] |
| 전체(checkout 제외) | [미확인] |

스펙의 `[추정]`("부팅이 몇 분일지")은 위 표가 채워지면 해소된다. 측정은 job 요약(Step Summary)에 자동으로 찍힌다.

## verify에 넣을지, 별도 job으로 둘지
[미확인] 측정 후 결정한다. 잠정(`[가정]`): 별도 job. 이유 — `verify`는 main 보호의 필수 검사이고 `deploy.yml`의 `supabase`·`vercel`이 `needs: verify`로 기다린다. Docker 이미지 받기가 들어가면 verify가 길어지고, 그 시간이 모든 배포에 더해진다. 별도 job이면 verify는 그대로 빠르고, 이 job은 E2E(#103)가 필수 검사로 올릴 때 함께 판단한다.

## 특이사항
- 러너에서 `docker`가 이미 깔려 있어야 한다(ubuntu-latest는 있음).
- 로컬 환경에서는 Docker가 켜져 있어야 같은 단계를 흉내 낼 수 있다(`npx supabase start`). 이 작업 중에는 Docker가 꺼져 있어 로컬 재현은 못 했다.
