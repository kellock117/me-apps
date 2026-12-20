// E2E를 로컬에서 한 명령으로 돌린다: `pnpm e2e` (옵션: `--no-build` 빌드 건너뛰기, 나머지 인자는 playwright에 그대로 넘긴다).
// 하는 일: (1) 로컬 Supabase 확인·없으면 시작 (2) 시험 데이터(seed:dev) 주입 (3) 두 앱 빌드 (4) Chromium 확인 (5) Playwright 실행.
// 필요한 것: Docker가 켜져 있어야 한다. 끝나도 Supabase는 끄지 않는다(다음 실행이 빠르다). 끄려면 `npx supabase stop`.
// 안전: 접속 주소가 로컬이 아니면 멈춘다. 운영 키는 읽지도 쓰지도 않는다(`supabase status`의 로컬 키만 쓴다).
// CI는 이 파일을 쓰지 않는다(.github/workflows/e2e.yml이 같은 순서를 단계로 푼다). 설명: docs/features/e2e.md
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync } from 'node:fs';

const args = process.argv.slice(2);
const noBuild = args.includes('--no-build');
const passthrough = args.filter((a) => a !== '--no-build');

function run(cmd, cmdArgs, { env = process.env, capture = false } = {}) {
  const r = spawnSync(cmd, cmdArgs, { env, encoding: 'utf8', stdio: capture ? ['ignore', 'pipe', 'pipe'] : 'inherit' });
  return r;
}
function must(cmd, cmdArgs, opts) {
  const r = run(cmd, cmdArgs, opts);
  if (r.status !== 0) {
    console.error(`✗ 실패: ${cmd} ${cmdArgs.join(' ')}`);
    process.exit(r.status ?? 1);
  }
  return r;
}

// 1) 로컬 Supabase
function readStatus() {
  const r = run('npx', ['supabase', 'status', '-o', 'env'], { capture: true });
  if (r.status !== 0) return null;
  const val = (name) => r.stdout.match(new RegExp(`^${name}="?([^"\\n]*)"?$`, 'm'))?.[1];
  const url = val('API_URL');
  const key = val('SECRET_KEY') ?? val('SERVICE_ROLE_KEY');
  return url && key ? { url, key } : null;
}
let db = readStatus();
if (!db) {
  console.log('→ 로컬 Supabase를 시작합니다(처음엔 이미지를 받느라 몇 분 걸립니다). Docker가 켜져 있어야 해요.');
  // seed.sql은 실명 때문에 레포에 없다. 가짜 이름의 예시를 쓴다.
  if (!existsSync('supabase/seed.sql')) copyFileSync('supabase/seed.example.sql', 'supabase/seed.sql');
  must('npx', ['supabase', 'start', '--exclude', 'studio,imgproxy,mailpit,edge-runtime,logflare,vector,realtime']);
  db = readStatus();
}
if (!db) {
  console.error('✗ supabase status에서 URL/키를 못 읽었어요');
  process.exit(1);
}
const host = new URL(db.url).hostname;
if (host !== 'localhost' && host !== '127.0.0.1') {
  console.error(`✗ 로컬 DB가 아니에요(${host})`);
  process.exit(1);
}
const env = { ...process.env, SUPABASE_URL: db.url, SUPABASE_SECRET_KEY: db.key };

// 2) 시험 데이터(멱등: 몇 번을 돌려도 같다). .env.local을 만들지 않으려고 환경 변수로 넘긴다.
console.log('→ 시험 데이터 주입');
must('pnpm', ['--filter', 'book', 'exec', 'tsx', 'scripts/seed-dev.ts'], { env });
must('node', ['scripts/check-local-supabase.mjs'], { env });

// 3) 빌드(운영과 같은 `next start`로 띄우므로 빌드 결과가 필요하다)
if (noBuild) console.log('→ 빌드 건너뜀(--no-build)');
else {
  console.log('→ 두 앱 빌드');
  must('pnpm', ['turbo', 'build'], { env: { ...env, SITE_PASSWORD: 'build-placeholder', WORKOUT_PASSWORD: 'build-placeholder' } });
}

// 4) 브라우저(이미 있으면 바로 끝난다)
must('pnpm', ['--filter', '@me/e2e', 'exec', 'playwright', 'install', 'chromium']);

// 5) 시나리오 실행
console.log('→ Playwright 실행');
const r = run('pnpm', ['--filter', '@me/e2e', 'e2e', ...passthrough], { env });
process.exit(r.status ?? 1);
