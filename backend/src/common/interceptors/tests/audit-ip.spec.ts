import { of } from 'rxjs';
import { AuditInterceptor } from '../audit.interceptor';
import { AuthController } from '../../../auth/auth.controller';

describe('The address recorded in the audit trail and in the login history', () => {
  it('is the one the proxy settled on, not the X-Forwarded-For the caller typed', async () => {
    const prisma = { auditLog: { create: jest.fn().mockResolvedValue({}) } };
    const interceptor = new AuditInterceptor(prisma as any);
    const request = {
      method: 'POST', url: '/api/v1/risks', ip: '203.0.113.7', params: {}, user: { id: 'u1', organizationId: 'o1' },
      headers: { 'x-forwarded-for': '10.0.0.1, 203.0.113.7', 'user-agent': 'x' },
    };
    const ctx: any = { switchToHttp: () => ({ getRequest: () => request }) };
    await new Promise<void>((resolve) => interceptor.intercept(ctx, { handle: () => of({ id: 'r1' }) } as any).subscribe({ complete: resolve }));
    await new Promise((r) => setImmediate(r));
    expect(prisma.auditLog.create.mock.calls[0][0].data.ipAddress).toBe('203.0.113.7');
  });

  it('is also the one given to the login', async () => {
    const auth = { login: jest.fn().mockResolvedValue({ mfaRequired: true }) };
    const controller = new AuthController(auth as any, {} as any);
    const req: any = { ip: '203.0.113.7', headers: { 'x-forwarded-for': '10.0.0.1', 'user-agent': 'x' } };
    await controller.login({ email: 'a@b.pt', password: 'x' } as any, req, {} as any);
    expect(auth.login).toHaveBeenCalledWith(expect.anything(), '203.0.113.7', 'x');
  });
});

import { redactBody } from '../audit-log.interceptor';

describe('The body of a request, as it is written to the log', () => {
  it('hides the sensitive fields at any depth, and leaves the rest', () => {
    expect(redactBody({
      key: 'github', credentials: { token: 'abc', other: 1 },
      nested: { list: [{ password: 'x', name: 'n' }], ApiKey: 'k' },
    })).toEqual({
      key: 'github', credentials: '[REDACTED]',
      nested: { list: [{ password: '[REDACTED]', name: 'n' }], ApiKey: '[REDACTED]' },
    });
  });

  it('does not follow a body that is deeper than anyone would write', () => {
    let body: any = { password: 'x' };
    for (let i = 0; i < 20; i++) body = { next: body };
    expect(JSON.stringify(redactBody(body))).not.toContain('"x"');
  });
});

import { maskTokenInUrl } from '../audit-log.interceptor';

describe('The address of a public page, as it is written to the log', () => {
  it.each([
    ['/api/v1/auditor-portal/public/abc-123/request', '/api/v1/auditor-portal/public/:token/request'],
    ['/api/v1/vendor-questionnaires/public/abc-123?x=1', '/api/v1/vendor-questionnaires/public/:token?x=1'],
    ['/api/v1/vendor-questionnaires/public/abc_-123/submit', '/api/v1/vendor-questionnaires/public/:token/submit'],
    ['/api/v1/public/intake/abc-123/submit', '/api/v1/public/intake/:token/submit'],
    ['/api/v1/risks/abc-123', '/api/v1/risks/abc-123'],
  ])('%s', (url, expected) => {
    expect(maskTokenInUrl(url)).toBe(expected);
  });
});
