# Claude Code 훅 (위험 명령·비밀 파일 차단)

스펙은 GitHub 이슈 #92(결정 D15), 이 훅은 #100입니다.

## 무엇
- Claude가 `Bash`·`Write`·`Edit`·`MultiEdit`·`NotebookEdit`을 부르기 전(PreToolUse)에 `.claude/settings.json`의 훅이 판정을 부르고, 막으면 이유를 Claude에게 돌려줍니다.
- 막는 것: ① `git push --force`·`-f`·`+ref`·`--force-with-lease`, `git reset --hard`, `git clean -f`, `git branch -D` ② `supabase db reset --linked`·`--db-url`, `supabase projects delete` ③ `.env*`(`.env.example` 제외)와 `.private/` 아래 쓰기.
- 안 막는 것: 일반 git(`status`·`push`·`commit`·`reset --soft`), 로컬 `supabase db reset`(`CLAUDE.md` 명령 절에 있는 평소 명령), 비밀 파일 **읽기**, 그 밖의 파일 쓰기. 자동 서식 훅은 이 범위가 아닙니다.

## 어떻게 동작하나
- `tools/repo-checks/src/claude-hook.ts`의 `checkToolUse()`가 순수 함수 판정입니다(테스트 `claude-hook.test.ts`가 차단/통과 예시를 고정). `hook.ts`가 stdin JSON을 읽어 막을 때만 `permissionDecision: "deny"` JSON을 냅니다.
- 설정은 `tsx`로 `hook.ts`를 부릅니다(`pnpm install` 후 동작). `.gitignore`는 `.claude/`를 무시하되 `settings.json`만 추적합니다.
- 규칙을 더하려면 `GIT_RULES`나 `checkSupabase`/`isSecretPath`를 고치고 테스트에 예시를 추가합니다.

## 특이사항
- **정규식 휴리스틱이라 보안 경계가 아닙니다.** `bash -c "..."`, 변수로 만든 경로, 스크립트 안에서 쓰는 비밀 파일은 놓칩니다. 실수 방지용입니다.
- git 전역 옵션은 값을 받는 것(`-C`, `-c`, `--git-dir` 등, `GIT_VALUE_OPTIONS`)만 다음 토큰을 건너뜁니다. git에 값을 따로 받는 옵션이 새로 생기면 이 목록에 더합니다(빠지면 그 값을 하위 명령으로 읽어 놓칩니다). 2026-12-28 전에는 `git --no-pager` 뒤의 강제 푸시 등을 놓쳤습니다.
- 입력 JSON이 깨지면 작업을 막지 않고 통과합니다(훅 고장으로 작업이 멈추지 않게).
- 훅은 `pnpm install`이 안 된 곳(`tsx` 없음)에서는 오류만 내고 막지 못합니다(비차단 오류).
- 실제 Claude Code 세션 확인(2026-12-20): 강제 푸시와 `.env*` Write는 차단 메시지가 Claude에 전달됐고, `docs/`에 일반 Write는 통과했습니다.
