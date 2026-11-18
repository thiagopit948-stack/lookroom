import { describe, expect, it } from 'vitest';
import { buildSecurityHeaders } from '@/lib/security/headers';

describe('HTTP Security Headers & Content Security Policy', () => {
  it('enforces strict CSP without unsafe-eval in production mode', () => {
    const prodHeaders = buildSecurityHeaders(false);
    const headerMap = new Map(prodHeaders.map((h) => [h.key, h.value]));

    const csp = headerMap.get('Content-Security-Policy');
    expect(csp).toBeDefined();
    expect(csp).not.toContain("'unsafe-eval'");
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain('upgrade-insecure-requests');

    expect(headerMap.get('X-Frame-Options')).toBe('DENY');
    expect(headerMap.get('X-Content-Type-Options')).toBe('nosniff');
    expect(headerMap.get('Referrer-Policy')).toBe('strict-origin-when-cross-origin');
    expect(headerMap.get('Cross-Origin-Opener-Policy')).toBe('same-origin');
    expect(headerMap.get('Strict-Transport-Security')).toContain('max-age=63072000');
  });

  it('restricts sensitive browser APIs via Permissions-Policy', () => {
    const prodHeaders = buildSecurityHeaders(false);
    const permissions = prodHeaders.find((h) => h.key === 'Permissions-Policy')?.value;

    expect(permissions).toContain('camera=()');
    expect(permissions).toContain('microphone=()');
    expect(permissions).toContain('geolocation=()');
    expect(permissions).toContain('payment=()');
  });
});
