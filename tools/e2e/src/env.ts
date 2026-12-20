/**
 * E2E 공통 설정값: 앱 포트·시험용 비밀번호·로컬 DB 접속 정보. playwright.config.ts와 테스트 헬퍼가 함께 쓴다.
 *
 * - 앱은 빌드된 결과를 `next start`로 띄운다(운영과 같은 동작: 개발 서버의 로그인 생략이 없다).
 * - DB 접속 정보(SUPABASE_URL, SUPABASE_SECRET_KEY)는 환경 변수로 받는다. CI는 .github/actions/local-supabase가 넣어 주고,
 *   로컬은 `pnpm e2e`(scripts/e2e.mjs)가 `supabase status`에서 읽어 넣는다.
 * - 로컬 DB가 아니면 멈춘다. 시험이 DB를 읽고 쓰기 시도를 하므로 운영 DB에 닿으면 안 된다.
 */

export const APP_IDS = ['book', 'workout'] as const;
export type AppId = (typeof APP_IDS)[number];

/** 앱별 포트(개발 서버 3000·스모크 4100대와 겹치지 않게 42xx). */
export const PORTS: Record<AppId, number> = { book: 4200, workout: 4201 };

/** 시험용 비밀번호. 로컬 일회용 DB에만 쓰이는 값이고 실제 비밀번호가 아니다. */
export const PASSWORDS = { book: 'e2e-book-password', workout: 'e2e-workout-password' } as const;

/** book 관리자 화면(/admin)의 시험용 비밀번호. 사이트 비밀번호와 다른 값이다. */
export const ADMIN_PASSWORD = 'e2e-admin-password';

/** 앱 주소. `appUrl('book', '/books')` */
export function appUrl(app: AppId, path = '/'): string {
  return `http://localhost:${PORTS[app]}${path}`;
}

/** 로컬 DB 접속 정보. 없거나 로컬이 아니면 던진다. */
export function dbEnv(): { url: string; key: string } {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key)
    throw new Error('SUPABASE_URL / SUPABASE_SECRET_KEY가 필요해요. 로컬은 `pnpm e2e`로 돌리면 채워 줘요(docs/features/e2e.md)');
  const host = new URL(url).hostname;
  if (host !== 'localhost' && host !== '127.0.0.1') throw new Error(`로컬 DB가 아니에요(${host}). E2E는 로컬 Supabase에서만 돌려요`);
  return { url, key };
}
