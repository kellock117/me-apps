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

test.each([
  '/repo/.env',
  '/repo/apps/book/.env.local',
  '.env.production',
  '/repo/.private/memo.md',
  'apps/x/.private/a.json',
])('비밀 파일 쓰기는 막는다: %s', (p) => {
  expect(write(p)?.reason).toContain('비밀 파일');
  expect(write(p, 'Edit')).not.toBeNull();
});

test.each(['/repo/.env.example', '/repo/apps/book/app/page.tsx', '/repo/docs/environment.md', '/repo/.privately/a.md', '/repo/CLAUDE.md'])(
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
