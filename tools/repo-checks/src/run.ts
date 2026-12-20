// 저장소 검사 실행기: apps/·packages/ 의 소스와 supabase/migrations/ 의 SQL을 읽어 RULES를 적용하고, 위반이 있으면 종료 코드 1로 끝난다.
// 쓰는 곳: CI `verify`(deploy.yml)와 로컬 `pnpm repo:check`. 규칙 자체는 rules.ts, 여기는 파일 읽기와 출력만 한다.
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import { checkFile } from './rules';

const ROOT = fileURLToPath(new URL('../../..', import.meta.url));
const SCAN_DIRS = ['apps', 'packages', 'supabase/migrations'];
const SKIP_DIRS = new Set(['node_modules', '.next', '.turbo', 'dist']);
const SOURCE = /\.(?:ts|tsx|sql)$/;

function* walk(dir: string): Generator<string> {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) {
      if (!SKIP_DIRS.has(e.name)) yield* walk(join(dir, e.name));
    } else if (SOURCE.test(e.name)) yield join(dir, e.name);
  }
}

let scanned = 0;
const violations = SCAN_DIRS.flatMap((d) =>
  [...walk(join(ROOT, d))].flatMap((abs) => {
    scanned++;
    return checkFile(relative(ROOT, abs).split(sep).join('/'), readFileSync(abs, 'utf8'));
  }),
);

if (scanned === 0) {
  console.error('검사할 파일을 하나도 못 찾았어요(경로가 바뀌었나요?)');
  process.exit(1);
}
for (const v of violations) console.error(`${v.file}:${v.line} [${v.rule}] ${v.message}`);
console.log(`${scanned}개 파일 검사, 위반 ${violations.length}건`);
process.exit(violations.length > 0 ? 1 : 0);
