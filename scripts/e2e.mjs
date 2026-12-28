// E2E를 로컬에서 한 명령으로 돌린다: `pnpm e2e` (옵션: `--no-build` 빌드 건너뛰기, 나머지 인자는 playwright에 그대로 넘긴다).
// 하는 일: (1) 로컬 Supabase 확인·없으면 시작 (2) 시험 데이터(seed:dev) 주입 (3) 두 앱 빌드 (4) Chromium 확인 (5) Playwright 실행.
// 필요한 것: Docker가 켜져 있어야 한다. 끝나도 Supabase는 끄지 않는다(다음 실행이 빠르다). 끄려면 `npx supabase stop`.
// 안전: 접속 주소가 로컬이 아니면 멈춘다. 운영 키는 읽지도 쓰지도 않는다(`supabase status`의 로컬 키만 쓴다).
// 겹쳐 돌리기: 앱 포트와 로컬 DB를 모든 worktree가 같이 쓰므로, 앞 실행이 끝날 때까지 기다린다(전용 포트를 잠금으로 잡는다).
// CI는 이 파일을 쓰지 않는다(.github/workflows/e2e.yml이 같은 순서를 단계로 푼다). 설명: docs/features/e2e.md
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync } from 'node:fs';
import { connect, createServer } from 'node:net';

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

// 0) 차례 기다리기
// 잠금은 파일이 아니라 포트다. 프로세스가 어떻게 죽든(kill -9 포함) OS가 풀어 주어 남는 잠금이 없다.
// 모든 worktree가 같은 번호를 봐야 하므로 번호는 고정한다.
const LOCK_PORT = 4199;
const APP_PORTS = [4200, 4201]; // tools/e2e/src/env.ts의 PORTS와 같아야 한다
const MINUTE = 60_000;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** 잠금 포트를 잡으면 true, 남이 쥐고 있으면 false. 잡은 포트는 이 프로세스가 끝날 때 풀린다. */
function tryLock() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', (e) => (e.code === 'EADDRINUSE' ? resolve(false) : reject(e)));
    server.listen(LOCK_PORT, '127.0.0.1', () => {
      server.unref();
      resolve(true);
    });
  });
}

/** 누가 포트를 듣는지 접속해 본다. 시험 삼아 listen하면 macOS에서는 와일드카드 주소의 서버를 놓칠 수 있다. */
function isListening(port) {
  return new Promise((resolve) => {
    const socket = connect({ port, host: 'localhost' });
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('error', () => resolve(false));
  });
}

/** `isReady`가 참이 될 때까지 기다린다. 시간이 넘으면 원인을 찾는 명령을 알리고 끝낸다. */
async function waitFor(isReady, { message, ports, timeout }) {
  const hint = `누가 쓰는지: lsof -nP ${ports.map((p) => `-iTCP:${p}`).join(' ')} -sTCP:LISTEN`;
  const deadline = Date.now() + timeout;
  for (let first = true; !(await isReady()); first = false) {
    if (first) console.log(`→ ${message} ${hint}`);
    if (Date.now() > deadline) {
      console.error(`✗ ${timeout / MINUTE}분을 기다려도 비지 않아요. ${hint}`);
      process.exit(1);
    }
    await sleep(3000);
  }
}

await waitFor(tryLock, { message: '다른 `pnpm e2e`가 끝나기를 기다립니다.', ports: [LOCK_PORT], timeout: 30 * MINUTE });
// 잠금 밖에서 앱 포트를 쓰는 것(직접 돌린 playwright, 강제 종료 뒤 남은 서버, 잠금이 없는 옛 스크립트)도 기다린다.
await waitFor(async () => !(await Promise.all(APP_PORTS.map(isListening))).includes(true), {
  message: `포트 ${APP_PORTS.join('·')}이 비기를 기다립니다.`,
  ports: APP_PORTS,
  timeout: 10 * MINUTE,
});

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
