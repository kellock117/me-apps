import { describe, expect, it } from 'vitest';
import { cspReportOnly, securityHeaders } from './security-headers';

describe('보안 헤더', () => {
  const map = (dev: boolean) => Object.fromEntries(securityHeaders(dev).map((h) => [h.key, h.value]));

  it('헤더 4개가 값과 함께 있다', () => {
    const h = map(false);
    expect(h['X-Content-Type-Options']).toBe('nosniff');
    expect(h['X-Frame-Options']).toBe('DENY');
    expect(h['Referrer-Policy']).toBeTruthy();
    expect(h['Permissions-Policy']).toContain('camera=()');
  });

  it('CSP는 report-only 이름으로만 나간다(막는 헤더는 없다)', () => {
    const keys = securityHeaders(false).map((h) => h.key);
    expect(keys).toContain('Content-Security-Policy-Report-Only');
    expect(keys).not.toContain('Content-Security-Policy');
  });

  it('unsafe-eval과 웹소켓은 개발 모드에서만 허용한다', () => {
    expect(cspReportOnly(true)).toContain("'unsafe-eval'");
    expect(cspReportOnly(true)).toContain('ws:');
    expect(cspReportOnly(false)).not.toContain('unsafe-eval');
    expect(cspReportOnly(false)).not.toContain('ws:');
  });

  it('구글 폰트를 허용한다(layout이 <link>로 불러온다)', () => {
    expect(cspReportOnly(false)).toContain('https://fonts.googleapis.com');
    expect(cspReportOnly(false)).toContain('https://fonts.gstatic.com');
  });

  it('서비스 워커와 매니페스트를 자기 출처에서 허용한다', () => {
    expect(cspReportOnly(false)).toContain("worker-src 'self'");
    expect(cspReportOnly(false)).toContain("manifest-src 'self'");
  });
});
