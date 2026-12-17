/**
 * 헬스체크 판정. 앱 생존과 DB 연결만 본다. 두 앱의 `app/api/health/route.ts`가 같이 쓴다.
 * 응답에는 상태(ok)만 담고 데이터·에러 메시지·버전은 내보내지 않는다(로그인 없이 열린 주소이기 때문이다).
 * 사용법은 docs/features/health-and-security-headers.md.
 */

export type HealthResult = { status: 200 | 503; body: { ok: boolean } };

/** DB 확인 결과를 응답으로 바꾸는 순수 판정. error가 없으면 정상, 있으면 503. */
export function judgeHealth(error: unknown): HealthResult {
  return error ? { status: 503, body: { ok: false } } : { status: 200, body: { ok: true } };
}

/**
 * DB에 가벼운 질의를 보내(`ping`) 판정한다. 던지거나 `error`를 돌려주거나 시간이 넘으면 실패다.
 * 시간 제한이 없으면 DB가 멈췄을 때 요청이 끝나지 않아 "실패 응답"이 아니라 "응답 없음"이 된다.
 */
export async function checkHealth(ping: () => PromiseLike<{ error: unknown }>, timeoutMs = 5000): Promise<HealthResult> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('timeout')), timeoutMs);
    });
    const { error } = await Promise.race([Promise.resolve(ping()), timeout]);
    return judgeHealth(error);
  } catch (e) {
    return judgeHealth(e);
  } finally {
    clearTimeout(timer);
  }
}

/** 헬스 응답. 캐시하면 죽은 앱이 살아 있다고 보이므로 no-store. */
export function healthResponse(result: HealthResult): Response {
  return Response.json(result.body, { status: result.status, headers: { 'Cache-Control': 'no-store' } });
}
