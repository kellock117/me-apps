# 커밋 전 Git 훅

## 무엇
- `git commit` 때 스테이지된 JS/TS 파일(`.js .jsx .ts .tsx .mjs .cjs .mts .cts`)에만 서식 검사(`oxfmt --check`)와 린트(`oxlint --type-aware --deny-warnings`)를 순서대로 돌려, 위반이 있으면 커밋을 막는다. 훅은 `.githooks/pre-commit`(셸 스크립트).
- 서식 설정은 루트 `.oxfmtrc.json`(작은따옴표, 폭 140; md·json·css·yml·`supabase/**`·`next-env.d.ts` 제외), 린트 설정은 `.oxlintrc.json`이다. CI `verify`의 `pnpm lint`와 같은 규칙이다. 린트는 `docs/features/lint.md`.

## 동작
- 설치: 루트 `package.json`의 `prepare` 스크립트가 `pnpm install` 때 `git config core.hooksPath .githooks`를 건다. 새 체크아웃은 `pnpm install`만 하면 켜진다. `.git`이 없는 곳(Vercel 설치 등)에서는 조용히 건너뛴다.
- 대상: `git diff --cached --diff-filter=ACMR`로 얻은 파일뿐이다. 스테이지하지 않은 파일, 삭제된 파일, JS/TS가 아닌 파일은 검사하지 않는다. 대상이 없거나 전부 ignore 대상(`next-env.d.ts` 등)이면 통과한다(`--no-error-on-unmatched-pattern`).
- 서식 위반으로 막히면 `pnpm exec oxfmt <파일>`로 고치고 다시 `git add` 한다.

## 확인한 것 (2026-12-20, `chore/oxfmt-format` 머지 뒤 main의 새 clone에서 `pnpm install --frozen-lockfile` 후 실제 `git commit`)
- `core.hooksPath`가 install 전에는 비어 있고, install 뒤 `.githooks`가 됐다.
- 큰따옴표·세미콜론 누락 등 서식 위반 파일은 커밋이 막혔고 커밋이 생기지 않았다. `oxfmt`로 고친 뒤에는 통과했다.
- await 없는 async 호출(`no-floating-promises`)이 든 파일(서식은 맞음)도 막혔다.
- 위반 파일이 스테이지되지 않은 채 작업 폴더에 있어도, 깨끗한 파일만 스테이지한 커밋은 통과했다(안 바뀐 파일은 검사 안 함).
- `next-env.d.ts`만 스테이지한 커밋은 통과했다(ignore 대상).

## 특이사항
- `oxfmt --check`는 작업 폴더의 파일을 읽는다. `git add -p`처럼 일부만 스테이지하면 스테이지되지 않은 부분의 서식까지 검사된다.
- 급할 때 `git commit --no-verify`로 건너뛸 수 있다. CI `verify`가 `pnpm lint`로 린트를 전체에 다시 돌린다(서식은 CI에서 검사하지 않는다).
- 타입 인식 린트 규칙은 파일 경로만 넘겨도 동작한다(위 확인으로 `no-floating-promises`가 잡혔다).
