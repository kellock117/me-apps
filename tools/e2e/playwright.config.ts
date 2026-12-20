/**
 * Playwright 설정. 빌드된 두 앱(book, workout)을 `next start`로 띄우고 tests/ 의 시나리오를 돌린다.
 *
 * 돌리는 법: 루트에서 `pnpm e2e` (로컬 Supabase·시험 데이터·빌드까지 준비한다). 자세한 것은 docs/features/e2e.md.
 * 직접 돌리려면: 로컬 Supabase를 띄우고 SUPABASE_URL·SUPABASE_SECRET_KEY를 환경 변수로 준 뒤 `pnpm build`, `pnpm --filter @me/e2e e2e`.
 * CI: .github/workflows/e2e.yml
 */
import { defineConfig } from '@playwright/test';
import { ADMIN_PASSWORD, dbEnv, PASSWORDS, PORTS } from './src/env.ts';

const { url, key } = dbEnv();

/** 앱을 띄우는 공통 환경. 운영 값은 하나도 쓰지 않는다. */
const serverEnv = {
  SUPABASE_URL: url,
  SUPABASE_SECRET_KEY: key,
  SITE_PASSWORD: PASSWORDS.book,
  WORKOUT_PASSWORD: PASSWORDS.workout,
  ADMIN_PASSWORD,
  CRON_SECRET: 'e2e-cron-secret',
};

export default defineConfig({
  testDir: './tests',
  // 시나리오가 같은 DB를 쓰므로 한 번에 하나씩 돈다(#104처럼 DB를 바꾸는 시나리오가 생겨도 서로 안 섞인다)
  workers: 1,
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['github']] : 'list',
  timeout: 30_000,
  use: {
    trace: 'retain-on-failure',
  },
  webServer: (['book', 'workout'] as const).map((app) => ({
    command: `pnpm --filter ${app} exec next start --port ${PORTS[app]}`,
    url: `http://localhost:${PORTS[app]}/api/health`,
    env: serverEnv,
    // 로컬에서는 이미 떠 있는 서버를 재사용하지 않는다(오래된 빌드·다른 환경 변수로 뜬 서버가 섞이는 것을 막는다)
    reuseExistingServer: false,
    timeout: 60_000,
  })),
});
