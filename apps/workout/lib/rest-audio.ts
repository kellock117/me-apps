/**
 * 휴식 삑 소리의 AudioContext 다루기. `components/use-workout.ts`가 쓴다.
 * 주의: iOS는 화면 전환·전화·잠금 뒤 context를 `suspended`나 `interrupted`로 둔다.
 * `running`이 아닐 때 oscillator를 예약하면 소리가 밀려 쌓이므로 예약하지 않는다.
 */

/** 멈춰 있으면 되살리기를 시도한다. 실패해도 조용히 넘어간다. */
export function resumeContext(ctx: AudioContext): void {
  if (ctx.state !== 'running' && ctx.state !== 'closed') void ctx.resume().catch(() => {});
}

/** 사용자 동작 안에서 부른다. context가 없거나 닫혔으면 새로 만들고, 멈춰 있으면 되살린다. */
export function unlockContext(ctx: AudioContext | null, create: () => AudioContext | null): AudioContext | null {
  const next = ctx && ctx.state !== 'closed' ? ctx : create();
  if (next) resumeContext(next);
  return next;
}

/** 삑삑 두 번. 실제로 예약했으면 true, 아직 못 울리면 되살리기만 하고 false. */
export function playBeep(ctx: AudioContext): boolean {
  if (ctx.state !== 'running') {
    resumeContext(ctx);
    return false;
  }
  const t = ctx.currentTime;
  for (const d of [0, 0.25]) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.value = 880;
    g.gain.setValueAtTime(0.0001, t + d);
    g.gain.exponentialRampToValueAtTime(0.4, t + d + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.18);
    o.connect(g);
    g.connect(ctx.destination);
    o.start(t + d);
    o.stop(t + d + 0.2);
  }
  return true;
}
