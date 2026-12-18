import { checkHealth, healthResponse } from '@me/core/health';
import { createAdminClient } from '@me/core/server/supabase';

export const dynamic = 'force-dynamic';

/**
 * 헬스체크(로그인 없이 호출). 앱이 살아 있고 DB에 붙는지만 본다. 정상 200 `{ok:true}`, DB 실패 503 `{ok:false}`.
 * 데이터는 내보내지 않는다(행 수·에러 메시지 포함). proxy.ts matcher에서 제외돼 잠금을 거치지 않는다.
 * 사용법: docs/features/health-and-security-headers.md
 */
export async function GET() {
  // createAdminClient()가 환경변수 누락으로 던져도 checkHealth가 503으로 바꾼다
  return healthResponse(await checkHealth(() => createAdminClient().from('workout_sessions').select('id').limit(1)));
}
