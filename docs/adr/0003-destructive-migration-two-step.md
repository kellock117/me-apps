# 파괴적 마이그레이션은 두 단계로 나눈다

drop·rename 마이그레이션은 "앱이 안 쓰게 하는 배포"가 먼저 나가고, 그다음 PR에서 지운다. 두 번째 PR의 마이그레이션 파일에 `-- 선행 배포: #PR번호` 주석이 없으면 CI `verify`(`pnpm repo:check`)가 실패한다(스펙 #92, 티켓 #98).

## 왜

DB 하나를 앱 여러 개가 나눠 쓰고, 마이그레이션(`supabase` job)과 앱 배포(Vercel)는 따로 돈다. 열·테이블을 지우는 PR이 한 번에 나가면 새 마이그레이션이 먼저 적용된 동안 옛 앱이 없는 열을 읽어 운영이 깨진다.

## 규칙

1. 1단계 PR: 앱 코드가 그 열·테이블·이름을 안 쓰게 바꿔 배포한다. DB는 건드리지 않는다.
2. 2단계 PR: drop/rename 마이그레이션을 더한다. 파일 안에 SQL 주석 한 줄을 단다: `-- 선행 배포: #123` (123 = 1단계 PR 번호).
3. 검사 대상: `drop table|column|view|materialized view|function|schema|type`, `alter table|view … rename column|to`, `truncate`. constraint·index·trigger 이름 변경과 `add`·`create`는 안전한 변경으로 본다. 주석·문자열 속 단어는 무시한다.
4. 표시는 번호 형식만 검사한다. 그 PR이 정말 먼저 배포됐는지는 리뷰에서 본다.

## 기준 이전 파일

파일명 버전이 `20261220000000` 미만인 마이그레이션은 검사하지 않는다. 이미 적용된 이력(열 drop 4건, 접두사 rename 다수)에 표시를 소급할 수 없어서다. 기준은 `tools/repo-checks/src/destructive-migration.ts`의 `BASELINE`이다.

## 버린 안

- 모든 DDL 금지/수동 승인: 신규 테이블과 열 추가까지 막혀 과하다.
- PR 번호 실재·머지 여부를 `gh`로 확인: CI가 네트워크·토큰에 기대고 순수 함수 규칙 구조(#94)가 깨진다.
