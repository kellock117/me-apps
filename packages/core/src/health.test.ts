import { describe, expect, it } from 'vitest';
import { checkHealth, healthResponse, judgeHealth } from './health';

describe('헬스 판정', () => {
  it('에러가 없으면 200 ok', () => {
    expect(judgeHealth(null)).toEqual({ status: 200, body: { ok: true } });
  });
  it('에러가 있으면 503 not ok, 본문에 에러 내용이 없다', () => {
    const r = judgeHealth({ message: 'secret detail' });
    expect(r).toEqual({ status: 503, body: { ok: false } });
    expect(JSON.stringify(r)).not.toContain('secret');
  });
});

describe('checkHealth', () => {
  it('질의 성공 → 200', async () => {
    expect((await checkHealth(async () => ({ error: null }))).status).toBe(200);
  });
  it('질의가 error를 돌려주면 503', async () => {
    expect((await checkHealth(async () => ({ error: new Error('x') }))).status).toBe(503);
  });
  it('질의가 던지면 503', async () => {
    expect((await checkHealth(async () => Promise.reject(new Error('down')))).status).toBe(503);
  });
  it('시간이 넘으면 503', async () => {
    expect((await checkHealth(() => new Promise(() => {}), 20)).status).toBe(503);
  });
});

describe('healthResponse', () => {
  it('상태 코드와 no-store, 본문은 ok만', async () => {
    const res = healthResponse({ status: 503, body: { ok: false } });
    expect(res.status).toBe(503);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.json()).toEqual({ ok: false });
  });
});
