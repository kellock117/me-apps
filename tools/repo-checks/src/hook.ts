// Claude Code PreToolUse 훅 실행기: stdin의 도구 호출 JSON을 claude-hook.ts에 넘겨, 막을 때만 deny JSON을 stdout으로 낸다.
// 쓰는 곳: .claude/settings.json. 입력이 깨졌으면 작업을 막지 않고(통과) 경고만 stderr에 남긴다.
import { type HookInput, checkToolUse } from './claude-hook';

let raw = '';
for await (const chunk of process.stdin) raw += chunk;

let input: HookInput;
try {
  input = JSON.parse(raw) as HookInput;
} catch {
  console.error('[repo-checks hook] 입력 JSON을 읽지 못해 검사를 건너뜁니다.');
  process.exit(0);
}

const block = checkToolUse(input);
if (block) {
  console.log(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'deny',
        permissionDecisionReason: block.reason,
      },
    }),
  );
}
