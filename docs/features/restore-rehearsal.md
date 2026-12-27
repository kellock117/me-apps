# 백업 복원 리허설

## 무엇
주 1회 GitHub Actions가 러너에서 로컬 Supabase를 띄우고, 시험 백업을 빈 DB에 복원한 뒤 **모든 백업 대상 표(`packages/core/src/backup-tables.ts`)의 행 수**를 원본과 비교한다. 같으면 성공, 다르면 실패한다. 백업·복원이 "있다"가 아니라 "실제로 된다"를 계속 확인하려는 장치다(하네스 보강 스펙 #92, 티켓 #102). 복원 방법 자체는 `docs/features/backup.md`.

운영 DB·운영 키·비밀 값을 쓰지 않는다. 지우는 것은 러너의 일회용 로컬 DB뿐이고, 스크립트는 `localhost`·`127.0.0.1`이 아니면 멈춘다.

## 구성
| 파일 | 역할 |
|---|---|
| `.github/workflows/restore-rehearsal.yml` | 매주 월요일 05:00 KST(`0 20 * * 0` UTC) + 수동 실행(`workflow_dispatch`). `local-supabase` 재사용 단계(#93)를 부른다. |
| `apps/book/scripts/restore-rehearsal.ts` | `pnpm --filter book rehearsal prepare｜wipe｜verify`. 백업 파일 3종·기대 행 수를 만들고, DB를 비우고, 행 수를 비교한다. |
| `apps/book/scripts/restore.ts` | **실제 복원 스크립트를 그대로** 쓴다. 리허설이 검증하는 대상이 이 경로이기 때문이다. |

## 흐름 (한 job, 약 1~2분)
1. 로컬 Supabase 부팅(마이그레이션 + `seed:dev`).
2. `prepare`: 참석자·관심·숨김·운동 기록처럼 `seed:dev`가 안 넣는 표에 시험 행을 넣어 **모든 표가 1행 이상**이 되게 한다(0 = 0 비교로 통과하는 걸 막는다. 비어 있는 표가 있으면 `prepare`가 실패). 그다음 `exportAll`로 백업을 뽑고 표별 행 수를 `expected.json`에 적는다.
3. 케이스 3개. 각각 `wipe`(자식 표부터 비우기) → `restore` → `verify`.

| 케이스 | 입력 | 기대 |
|---|---|---|
| 정상 | `good.json` (방금 뽑은 백업) | 모든 표 행 수가 원본과 같다 |
| 옛 형식 | `legacy.json`: 접두사 없는 옛 표 이름(`members`…), `one_liner` 열, 이미 지운 `place`·`questions` 열, 나중에 생긴 표(문장·진도·숨김·운동) 없음 | 옛 백업에 있던 표는 원본과 같고, 없던 표는 0행(`expected-legacy.json`) |
| 어긋남 | `tampered.json`: 평점 한 행을 뺀 것 | `verify`가 **실패해야** 한다. 통과하면 워크플로가 실패한다(비교가 고장난 것) |

## 확인한 것
`workout_runs`(#135)는 시험 행과 옛 형식의 "나중에 생긴 표"에 더했다. 로컬 DB를 비우는 리허설은 다시 돌리지 않았다 `[미확인]`.

2026-12-20 로컬(Docker, Supabase CLI 3.6.0)에서 세 케이스 모두 기대대로 나왔다.
- 정상: 11개 표 모두 원본 = 복원(예: `book_ratings` 9/9, `workout_sets` 2/2).
- 어긋남: `book_ratings` 원본 9 / 복원 8 → `verify` 종료 코드 1.
- 옛 형식(옛 표 이름·`one_liner`·`place`·`questions`): `members`→`book_members` 등 5개 표가 새 이름으로 복원되고 행 수가 원본과 같다. 나중에 생긴 표는 0행. **→ `backup.md`의 `[미확인]`("옛 이름 백업의 실제 복원은 단위 테스트로만 확인")이 해소됐다.** 옛 파일은 실제 옛 백업이 아니라 현재 백업을 옛 형식으로 바꿔 만든 것이라, 옛 구조를 코드가 아는 만큼만 흉내 낸다.
- GitHub Actions 수동 실행 결과는 아래 "CI 실행" 참고.

## 특이사항
- **옛 형식 백업은 합성이다.** 실제 옛 백업 파일은 공개 저장소에 둘 수 없어서(개인 기록) 현재 데이터를 `LEGACY_TABLE_RENAMES` 등에 맞춰 옛 모양으로 바꾼다. 옛 `quote` 열 → `book_quotes` 변환(`splitLegacyQuotes`)은 이 리허설이 다루지 않는다(11-20에 로컬에서 따로 확인, `backup.md`).
- **새 표를 백업 표에 등록하면 리허설이 자동으로 그 표를 본다.** 다만 `prepare`의 시험 행(`addRehearsalRows`)에 그 표 행을 더해야 한다. 안 더하면 "원본에 행이 없는 표" 오류로 실패해서 빠뜨림을 알려 준다.
- 로컬에서 돌릴 때 `prepare`는 지금 DB의 내용을 원본으로 삼고 시험 행을 **upsert**한다. `wipe`는 백업 대상 표를 전부 비우므로 로컬 DB에서 쓰던 데이터가 있으면 날아간다. 돌린 뒤 `npx supabase db reset` + `pnpm --filter book seed:dev`로 되돌린다.
- `wipe` 직후 `seed:dev`는 "활동 멤버가 없어요"로 멈춘다(멤버도 지워서). 다시 시험 데이터가 필요하면 `db reset` 먼저.
- 예약 실행은 기본 브랜치(main)에 워크플로가 있어야 돈다. 머지 전에는 `workflow_dispatch`로만 돌릴 수 있다. GitHub은 60일간 저장소 활동이 없으면 예약 워크플로를 꺼 버린다 `[미확인: 이 저장소는 커밋이 잦아 해당 없음 추정]`.
- 실패하면 GitHub이 저장소 소유자에게 메일을 보낸다(`backup-mirror`와 같은 방식, 별도 알림 장치는 없다).

## CI 실행
- 2026-12-20 수동 실행 1회 성공([실행](https://github.com/kellock117/me-apps/actions/runs/50617586285)): 정상 백업 복원 뒤 행 수 일치, 옛 형식 백업 복원 뒤 행 수 기대와 일치, 어긋난 백업은 비교가 실패함. 예약(월요일 05:00 KST) 실행의 첫 결과는 아직 보지 못했다 `[미확인]`.
