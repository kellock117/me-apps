import { describe, expect, it, vi } from 'vitest';
import { playBeep, unlockContext } from './rest-audio';

/** AudioContext 흉내. 상태를 바꿔 가며 iOS의 중단·복구를 재현한다. */
function fake(state: string) {
  const starts: number[] = [];
  const node = () => ({ connect: vi.fn() });
  const ctx = {
    state,
    currentTime: 0,
    destination: {},
    resume: vi.fn(() => Promise.resolve()),
    createOscillator: () => ({ ...node(), type: '', frequency: { value: 0 }, start: (t: number) => starts.push(t), stop: vi.fn() }),
    createGain: () => ({ ...node(), gain: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() } }),
  };
  return { ctx: ctx as unknown as AudioContext, raw: ctx, starts };
}

describe('playBeep', () => {
  it('running이면 두 번 울리고 true', () => {
    const f = fake('running');
    expect(playBeep(f.ctx)).toBe(true);
    expect(f.starts).toHaveLength(2);
  });

  it.each(['suspended', 'interrupted'])('%s면 예약하지 않고 resume만 한 뒤 false', (state) => {
    const f = fake(state);
    expect(playBeep(f.ctx)).toBe(false);
    expect(f.raw.resume).toHaveBeenCalled();
    expect(f.starts).toHaveLength(0);
  });

  it('되살아난 뒤 다음 시도에서 한 번만 예약된다', () => {
    const f = fake('interrupted');
    playBeep(f.ctx);
    f.raw.state = 'running';
    expect(playBeep(f.ctx)).toBe(true);
    expect(f.starts).toHaveLength(2);
  });
});

describe('unlockContext', () => {
  it('없으면 새로 만든다', () => {
    const f = fake('suspended');
    expect(unlockContext(null, () => f.ctx)).toBe(f.ctx);
    expect(f.raw.resume).toHaveBeenCalled();
  });

  it('interrupted면 같은 것을 resume한다', () => {
    const f = fake('interrupted');
    const create = vi.fn();
    expect(unlockContext(f.ctx, create)).toBe(f.ctx);
    expect(create).not.toHaveBeenCalled();
    expect(f.raw.resume).toHaveBeenCalled();
  });

  it('closed면 새로 만든다', () => {
    const next = fake('running');
    expect(unlockContext(fake('closed').ctx, () => next.ctx)).toBe(next.ctx);
  });
});
