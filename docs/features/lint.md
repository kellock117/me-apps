# 린트 (oxlint)

## 무엇
- 루트에서 `pnpm lint`(= `oxlint --type-aware --deny-warnings`). CI `verify`가 `typecheck test build`보다 먼저 돌리고, 위반이 있으면 실패한다. 설정은 루트 `.oxlintrc.json`.
- 범위는 최소 규칙이다: 정확성(correctness) 계열 + React 훅 규칙(`rules-of-hooks`, `exhaustive-deps`) + await 누락(`typescript/no-floating-promises`).
- `oxfmt`(서식)와 같은 oxc 계열이다. `oxlint`·`oxlint-tsgolint`는 루트 devDependencies에 고정한다.

## 동작
- await 누락 규칙은 타입 정보가 필요해서 `--type-aware`(`oxlint-tsgolint`)가 있어야 돈다. 플래그 없이 `oxlint`만 돌리면 이 규칙은 조용히 빠진다.
- 확인(2026-12-17): `apps/book/lib/`에 `async` 함수를 await 없이 부르는 임시 파일을 만들어 돌리니 `no-floating-promises`가 잡았다(파일은 지움). 플래그 없이는 잡지 않는다.

## 특이사항
- correctness 계열이라도 끈 규칙이 있다(이유는 `.oxlintrc.json` 주석). 가장 큰 것은 React Compiler식 `react/set-state-in-effect`(11곳)·`react/refs`(1곳): 고치려면 컴포넌트 동작을 바꿔야 해서 이번 범위에서 뺐다. 켜려면 별도 티켓으로 컴포넌트를 하나씩 고친다.
- `exhaustive-deps`: `first-run-guide.tsx`는 `savedEndpoints` 대신 `endpointsKey`(내용 문자열)로 일부러 비교한다. 줄 위에 `oxlint-disable-next-line`을 달았다. 설명을 같은 줄에 적는다.
- 새 린트 위반을 일부러 두려면 규칙을 끄지 말고 줄 단위로 `oxlint-disable-next-line <규칙> -- 이유`를 단다.
