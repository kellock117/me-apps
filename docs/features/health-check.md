# 운영 헬스체크 (매일 예약 job)

## 무엇
`.github/workflows/health-check.yml`이 매일 한국 09:30(UTC 00:30)에 두 운영 앱의 `/api/health`를 부릅니다(book.jaewon-choi.dev, workout.jaewon-choi.dev). 스펙은 GitHub 이슈 #92, 이 구현은 #101입니다. 헬스 라우트 자체는 `docs/features/health-and-security-headers.md`입니다.

## 동작
- **배포 직후에도 돈다** (D89): `deploy.yml`의 `health` job이 이 워크플로를 불러 vercel 잡 뒤에 확인합니다. 앱이 안 바뀌어 배포를 건너뛴 실행에서도 돕니다.
- **정상** = HTTP 200이고 본문이 정확히 `{"ok":true}`. 둘 다 정상이면 job 성공.
- **비정상** = 503, 다른 상태 코드(401·404·307 포함), 20초 시간 초과, 본문 불일치. 하나라도 비정상이면 job 실패. 두 앱 모두 먼저 확인한 뒤 마지막에 실패 처리합니다.
- 네트워크 오류는 `curl --retry 2`로 두 번까지 다시 시도합니다(5xx도 다시 시도함).
- 결과는 job 요약(Step Summary)에 앱별 ✅/❌로 남습니다.
- 푸시 알림 실패 감시는 범위 밖입니다(스펙 #92).

## 수동 실행으로 두 경우 확인하기
Actions 탭 → health-check → Run workflow, 또는:

```bash
gh workflow run health-check.yml                          # 정상 경로: 성공해야 한다
gh workflow run health-check.yml -f path=/api/no-such     # 실패 경로: 없는 주소라 실패해야 한다
gh run list --workflow health-check.yml --limit 3
```

- `path` 입력으로 없는 주소를 주면 200이 아니므로 실패하고, 메일 경로까지 시험됩니다.
- 코드를 건드리지 않고 운영을 일부러 망가뜨리지 않아도 되는 방법이라 이렇게 정했습니다(버린 안: 운영 헬스를 503으로 만들기, 워크플로에 시험 전용 모드 넣기).
- 워크플로는 기본 브랜치에 있어야 `gh workflow run`으로 돌릴 수 있습니다. 머지 전에는 실행할 수 없습니다.

## 60일 무활동 규칙 (확인함)
GitHub 공식 문서 "Disabling and enabling a workflow"(`docs.github.com/en/actions/managing-workflow-runs-and-deployments/managing-workflow-runs/disabling-and-enabling-a-workflow`)의 경고문: **공개 저장소에서는 저장소 활동이 60일 동안 없으면 예약(schedule) 워크플로가 자동으로 꺼진다.** 이 저장소(me-apps)는 공개라서 해당됩니다.
- 다시 켜기: Actions 탭 → 왼쪽 목록에서 워크플로 선택 → Enable workflow, 또는 `gh workflow enable health-check.yml`.
- 이 규칙은 `backup-mirror`, `audit` 같은 다른 예약 job에도 똑같이 적용됩니다.
- 무엇이 "저장소 활동"으로 세어지는지(커밋만인지, 워크플로 실행도 되는지)는 위 문서에서 확인하지 못했습니다 `[미확인]`. 사용자가 두 달 넘게 저장소를 만지지 않는 시기가 있다면, 그 뒤에 Actions 탭에서 예약 job이 켜져 있는지 봅니다. 알림 없이 꺼질 수 있으니 이 job이 조용하면 "정상"이 아니라 "꺼짐"일 수도 있습니다.

## 실패 메일
- 문서에 따르면 예약 워크플로의 알림은 **cron 문구를 마지막으로 고친 사용자**에게 갑니다(이 문장은 이벤트 문서 `schedule` 절의 요약에서 가져왔고 원문 대조는 못 했습니다 `[미확인]`). 수동 실행은 실행한 사람에게 갑니다 `[미확인]`.
- 메일이 오려면 GitHub 설정 → Notifications → Actions("Failed workflows only" 등)가 켜져 있어야 합니다. 이 설정은 사용자 몫입니다.
- 메일이 실제로 오는지는 위 수동 실패 시험으로 확인합니다(아직 하지 않았음 — 아래 "남은 확인").

## 특이사항
- `schedule`은 기본 브랜치에서만 돌고, GitHub 부하가 크면 지연되거나 일부 실행이 빠질 수 있다고 합니다 `[미확인: 이벤트 문서 요약 기준]`. 하루 한 번이라 하루쯤 빠져도 다음 날 잡힙니다.
- 운영 주소는 워크플로에 직접 적었습니다(앱 `site.ts`와 무관). 도메인이 바뀌면 이 파일의 `for host in` 줄을 고칩니다.
- Cloudflare 앞단이 있어 봇 차단이 걸리면 GitHub 러너 요청이 막혀 오탐이 날 수 있습니다. 처음 수동 실행에서 통과함을 확인해야 합니다.

## 남은 확인 (머지 뒤)
1. 머지 뒤 `gh workflow run health-check.yml`로 정상 실행 한 번 → 성공 확인(완료 기준 3번).
2. `-f path=/api/no-such`로 실패 실행 한 번 → 실패 + 메일 도착 확인(완료 기준 1번).
