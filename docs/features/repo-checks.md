# 저장소 검사 (`tools/repo-checks`)

코드 규칙을 사람 기억에만 맡기지 않도록, 파일 텍스트를 넣으면 위반 목록이 나오는 순수 함수 규칙을 모아 두고 CI `verify`에서 돌립니다. 스펙은 GitHub 이슈 #92(결정 D15), 이 규칙은 #94입니다.

## 무엇
- `src/rules.ts`의 `RULES`에 있는 규칙을 `apps/`·`packages/`의 `.ts`·`.tsx` 전부에 적용하고, 위반이 있으면 `파일:줄 [규칙] 메시지`를 출력하고 종료 코드 1로 끝납니다.
- 규칙은 둘입니다. **destructive-migration**(#98) — `supabase/migrations/` 새 파일(버전 20261220000000 이상)의 drop·rename·truncate는 `-- 선행 배포: #PR번호` 주석이 있어야 합니다(`docs/adr/0003-destructive-migration-two-step.md`). 이전 이력은 소급하지 않습니다. **server-action-guard** — `'use server'` 파일의 export 함수는 `requireSite` · `getCurrentMember` · `isAdmin` 중 하나를 불러야 합니다. 이유는 CLAUDE.md "읽기 전용 공개"(proxy는 POST를 구분하지 않아 방어선이 액션 안의 확인뿐).

## 어떻게 동작하나
- `src/server-action-guard.ts`: 주석·문자열을 가린 텍스트(`mask.ts`)에서 0열에서 시작하는 함수 선언마다 다음 선언 전까지를 그 함수의 범위로 봅니다. 범위에서 가드를 부르거나, 같은 파일의 도우미(예: `requireAdmin`)를 거쳐 닿으면 통과합니다.
- 허용 목록(`ALLOWED_UNGUARDED`)은 (파일 경로, 함수 이름) 쌍으로 코드에 박혀 있습니다: book·workout `login`, book `adminLogin`·`adminLogout`, book `chooseMember`(who), book `getDailyQuote`(오늘의 문장 읽기). 같은 이름이라도 다른 파일이면 위반입니다. 항목마다 `reason`이 있습니다.
- 규칙 추가: `(file, text) => Violation[]` 함수를 만들어 `RULES`에 한 줄 더합니다. 자기가 볼 파일이 아니면 빈 목록을 돌려줍니다(경로·내용으로 판단).
- Claude Code 훅 판정(`claude-hook.ts`)도 이 패키지에 있지만 규칙(RULES)이 아니라 별도입니다: `docs/features/claude-hooks.md`.
- 테스트는 `src/*.test.ts`(vitest)이고 `turbo test`에 포함됩니다. 실행기는 `pnpm repo:check`(= `pnpm --filter @me/repo-checks check`)이고 `deploy.yml`의 `verify`에서도 돕니다.

## 특이사항
- **`'use server'` 가 파일 맨 앞에 있는 파일만 봅니다.** 함수 안에 인라인으로 쓴 `'use server'`는 검사하지 않습니다(지금 없음).
- **`export { a }`, `export default`, `export *`는 위반으로 막습니다.** 가드를 못 읽는 형태라서 `export async function 이름()`으로 씁니다.
- **다른 파일의 도우미를 거친 가드는 못 봅니다.** 같은 파일 안 도우미로 감싸거나 허용 목록에 이유와 함께 넣습니다.
- **"첫 줄에서" 부르는지는 보지 않고, 호출이 있는지만 봅니다.** 가드 뒤에 쓰기가 있는 순서는 리뷰에서 봅니다.
- **서식 전제**: 최상위 선언이 0열에서 시작해야 범위가 맞습니다(oxfmt 서식이면 그렇습니다). 정규식 리터럴 안의 따옴표·주석 기호에는 속을 수 있습니다.
- 로그인 액션의 rate-limit 유무는 검사하지 않습니다.
