// Claude Code 훅 판정 테스트: 막는 것 / 통과하는 것을 예시로 고정한다.
import { expect, test } from 'vitest';

import { checkToolUse } from './claude-hook';

const bash = (command: string) => checkToolUse({ tool_name: 'Bash', tool_input: { command } });
const write = (file_path: string, tool_name = 'Write') => checkToolUse({ tool_name, tool_input: { file_path } });

test.each([
  'git push --force',
  'git push -f origin main',
  'git push origin +main',
  'git push --force-with-lease',
  'git -C /tmp/x push -f',
  // 값 없는 옵션 뒤의 하위 명령을 옵션 값으로 먹지 않는다
  'git --no-pager push --force',
  'git -P reset --hard',
  'git --no-optional-locks clean -fd',
  'git --no-pager -c a.b=c branch -D feature',
  'git -C "/tmp/my dir" push -f',
  'git -c user.name="a b" --no-pager push --force',
  'git --git-dir /tmp/x/.git --work-tree /tmp/x reset --hard',
  'git --git-dir=/tmp/x/.git push -f',
  // 백슬래시로 이스케이프했거나 짝 없는 따옴표가 있어도 하위 명령까지 읽는다
  "git -C /tmp/it\\'s push -f",
  "git -c user.name=O\\'Brien reset --hard",
  'git -C /tmp/my\\ dir push -f',
  'git -c a="x \\" y" push -f',
  'echo "x && git -C it\'s push -f"',
  'git status && git push -f',
  'git reset --hard HEAD~1',
  'git clean -fd',
  'git branch -D feature',
  'supabase db reset --linked',
  'npx supabase db reset --db-url postgres://x',
  'supabase projects delete abc',
  'echo SECRET=1 > .env.local',
  'echo x >> apps/book/.env',
  'cp a .env.production',
  'sed -i s/a/b/ .env.local',
  'tee .private/notes.md',
  'rm -rf .private/',
])('막는다: %s', (cmd) => {
  expect(bash(cmd)?.reason).toMatch(/^차단: /);
});

test.each([
  'git status',
  'git push',
  'git push -u origin claude/x',
  'git push origin feature-fix',
  'git reset --soft HEAD~1',
  'git reset HEAD file.ts',
  'git clean -n',
  'git branch -d merged',
  'git commit -m "force push 금지 문서"',
  'npx supabase start && npx supabase db reset',
  'supabase db reset',
  'pnpm --filter @me/core db:types',
  'cat .env.local',
  'echo hi > notes.txt',
  'cp .env.example apps/book/.env.example',
  'ls .private',
])('통과한다: %s', (cmd) => {
  expect(bash(cmd)).toBeNull();
});

test.each(['/repo/.env', '/repo/apps/book/.env.local', '.env.production', '/repo/.private/memo.md', 'apps/x/.private/a.json'])(
  '비밀 파일 쓰기는 막는다: %s',
  (p) => {
    expect(write(p)?.reason).toContain('비밀 파일');
    expect(write(p, 'Edit')).not.toBeNull();
  },
);

test.each(['/repo/.env.example', '/repo/apps/book/app/page.tsx', '/repo/README.md', '/repo/.privately/a.md', '/repo/CLAUDE.md'])(
  '일반 파일 쓰기는 통과한다: %s',
  (p) => {
    expect(write(p)).toBeNull();
  },
);

test('모르는 도구나 빈 입력은 통과한다', () => {
  expect(checkToolUse({})).toBeNull();
  expect(checkToolUse({ tool_name: 'Read', tool_input: { file_path: '/repo/.env' } })).toBeNull();
  expect(checkToolUse({ tool_name: 'Bash', tool_input: {} })).toBeNull();
});
