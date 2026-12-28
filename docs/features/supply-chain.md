# 공급망 관리 (Dependabot · SHA 고정 · audit)

## 무엇
의존성·외부 액션·배포 도구가 바뀌어서 배포가 깨지거나 변조된 코드가 들어오는 일을 줄이는 장치다. 스펙은 GitHub 이슈 #92(결정 D16), 이 구현은 #97이다.

## 구성
| 장치 | 파일 | 내용 |
|---|---|---|
| Dependabot | `.github/dependabot.yml` | 월요일 06:00(KST) 주 1회. npm(pnpm)과 github-actions 각각 묶음 PR 하나. 보안 업데이트도 묶음 설정이 있다. |
| 액션 SHA 고정 | `.github/workflows/*.yml`, `.github/actions/local-supabase/action.yml` | 외부 `uses:`는 전부 `owner/repo@<40자 SHA> # vX.Y.Z`. 로컬 재사용 액션(`./.github/actions/...`)은 SHA가 필요 없다. |
| 배포 CLI 고정 | `deploy.yml` | `turbo@2.11.10`(바뀐 앱 판정, 2026-12-28 고정 당시 잠금 파일의 버전), `vercel@68.9.0`(최근 성공 배포 로그의 `Vercel CLI 68.9.0`과 같은 값), `supabase/setup-cli`의 CLI는 `3.6.0`(로컬 재사용 단계와 같은 값). 둘 다 `latest`가 아니다. |
| 저장소 보안 설정 | GitHub 저장소 설정(코드 아님) | Dependabot alerts·security updates, CodeQL default setup을 2026-12-28에 켰다(D89). CodeQL은 필수 검사가 아니라 머지를 막지 않는다. |
| audit 경고 | `.github/workflows/audit.yml` | `pnpm audit --audit-level=moderate`. PR마다 + 주 1회. 취약점이 있어도 job은 성공으로 끝나고 요약(Step Summary)·경고 주석만 남긴다. |

## audit이 머지를 막지 않는 이유
- 별도 워크플로이고 `verify`에 넣지 않았다. main의 ruleset 필수 검사에도 등록하지 않는다(등록하면 막힌다).
- 보안 권고 DB는 코드와 무관하게 바뀐다. 필수로 두면 어제 통과한 PR이 오늘 막힌다.
- 스크립트가 `exit 0`으로 끝나므로 조회 오류(네트워크)도 PR을 막지 않는다. 대신 경고 주석이 뜬다.

## 갱신 방법 (SHA 고정을 어떻게 올리나)
1. **보통은 Dependabot이 한다.** github-actions 묶음 PR이 SHA와 뒤의 `# vX.Y.Z` 주석을 같이 고친다. PR의 CI(verify, local-supabase, audit)가 통과하는지 보고 머지한다.
2. 손으로 올릴 때: 태그의 실제 커밋 SHA를 조회한다. 추측하지 않는다.
   ```bash
   gh api repos/actions/checkout/git/ref/tags/v4.4.0 --jq .object
   ```
   `type`이 `tag`(주석 태그)면 한 번 더 따라간다: `gh api repos/<owner>/<repo>/git/tags/<sha> --jq .object.sha`. `commit`이면 그 sha가 답이다.
3. 새 외부 액션을 추가할 때도 같은 형식(`@SHA # 버전`)으로 쓴다.
4. `deploy.yml`의 `turbo`와 `vercel`·`supabase` CLI 버전은 Dependabot이 못 올린다(워크플로 안의 숫자). 올릴 때는 숫자를 바꾸고 PR의 실행(supabase는 `local-supabase`)과 배포 로그로 확인한다.

## 특이사항
- **메이저 버전은 올리지 않고 고정했다.** 쓰던 메이저의 최신 패치로 고정(checkout·setup-node·pnpm/action-setup v4.4.0, supabase/setup-cli v1.7.3). 더 높은 메이저(예: checkout v7)는 Dependabot PR로 검토한다.
- **저장소 설정은 사용자 몫이다 (이 PR로 바뀌지 않는다).** Settings → Advanced Security(또는 Code security)에서 Dependency graph, Dependabot alerts, Dependabot security updates를 켜야 보안 업데이트 PR이 올라온다(alerts·security updates는 2026-12-28에 켰다). Settings → Actions → General의 "Require actions to be pinned to a full-length commit SHA"를 켜면 SHA 아닌 액션이 아예 실행되지 않는다(켜기 전에 모든 워크플로가 SHA 고정인지 확인).
- **Dependabot과 pnpm 워크스페이스**: `directories`에 루트와 `apps/*`, `packages/*`, `tools/*`를 적었다. 워크스페이스 구성이 공식 문서에서 명시적으로 확인되지는 않았다 `[미확인]`. 첫 PR이 올라오면 `pnpm-lock.yaml`이 제대로 갱신됐는지, 폴더마다 PR이 따로 갈라지지 않았는지 본다. 갈라지면 `directory: /` 하나로 줄인다.
- **로컬 재사용 액션 폴더 스캔**: `/.github/actions/*`도 목록에 넣었다. 문서에서 확인하지 못했다 `[미확인]`. 첫 PR에서 `action.yml`의 SHA가 갱신 대상에 오르는지 본다.
- Dependabot은 기본 브랜치(main)에 이 파일이 있어야 돈다. 머지 전에는 첫 PR이 올라오지 않는다 `[미확인]`. 확인법: 머지 뒤 저장소 Insights → Dependency graph → Dependabot 탭에서 "Last checked" 또는 "Check for updates"로 즉시 실행, `gh pr list --author app/dependabot`.
- `workflow_dispatch`로 `audit`을 손으로 돌릴 수 있다.
