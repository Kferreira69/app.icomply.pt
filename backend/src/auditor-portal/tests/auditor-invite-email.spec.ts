import { AuditorPortalService } from '../auditor-portal.service';

const SESSION = { id: 's1', token: 'tk', auditorName: 'Ana', auditorEmail: 'ana@example.test', expiresAt: new Date(Date.now() + 86_400_000) };

function setup(send: () => Promise<boolean>) {
  const prisma = {
    auditorSession: { create: jest.fn(async () => SESSION), findFirst: jest.fn(async () => SESSION) },
    organization: { findUnique: jest.fn(async () => ({ name: 'Org' })) },
  };
  const mail = { sendAuditorInvite: jest.fn(send) };
  return { mail, service: new AuditorPortalService(prisma as any, mail as any, {} as any) };
}

const dto = { auditorName: 'Ana', auditorEmail: 'ana@example.test' };

describe.each([
  ['the email goes out', async () => true, true],
  ['no mail provider is configured', async () => false, false],
  ['the mail provider fails', async () => { throw new Error('connection refused'); }, false],
])('auditor invite when %s', (_, send, emailSent) => {
  it('creates the access and says whether the email left', async () => {
    const { service, mail } = setup(send);
    await expect(service.createSession('org', 'user', dto)).resolves.toMatchObject({ id: 's1', token: 'tk', emailSent });
    expect(mail.sendAuditorInvite).toHaveBeenCalledWith('ana@example.test', 'Ana', 'Org', expect.stringContaining('/auditor/tk'), SESSION.expiresAt);
  });

  it('says the same when the invite is sent again', async () => {
    const { service } = setup(send);
    await expect(service.resendInvite('s1', 'org')).resolves.toEqual({ ok: true, emailSent });
  });
});
