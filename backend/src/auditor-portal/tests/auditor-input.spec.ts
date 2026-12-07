import { BadRequestException } from '@nestjs/common';
import { AuditorPortalService, MAX_REQUESTS_PER_SESSION } from '../auditor-portal.service';

const DAY = 86_400_000;

function setup(count = 0) {
  const prisma = {
    organization: { findUnique: jest.fn(async () => ({ name: 'Acme' })) },
    auditorSession: {
      create: jest.fn(async ({ data }: any) => ({ id: 's1', token: 'tk', ...data })),
      findUnique: jest.fn(async () => ({ id: 's1', isActive: true, expiresAt: new Date(Date.now() + DAY) })),
      update: jest.fn(),
    },
    auditorRequest: {
      create: jest.fn(async ({ data }: any) => data),
      count: jest.fn(async () => count),
      findFirst: jest.fn(async () => ({ id: 'r1' })),
      update: jest.fn(async ({ data }: any) => data),
    },
  };
  const mail = { sendAuditorInvite: jest.fn() };
  return { prisma, mail, service: new AuditorPortalService(prisma as any, mail as any, {} as any) };
}

const form = { auditorName: ' Ana ', auditorEmail: 'Ana@Firma.PT', auditorFirm: 'Firma', framework: 'ISO 27001' };

describe('AuditorPortalService.createSession', () => {
  it('stores the fields of the form, keeps the framework in the scope and shows it as `framework`', async () => {
    const { prisma, mail, service } = setup();
    const created = await service.createSession('org1', 'u1', { ...form, organizationId: 'org2', token: 'mine', isActive: false });
    const data = prisma.auditorSession.create.mock.calls[0][0].data;
    expect(data).toMatchObject({
      organizationId: 'org1', createdById: 'u1', auditorName: 'Ana', auditorEmail: 'ana@firma.pt', scope: { framework: 'ISO 27001' },
      permissions: ['EVIDENCE', 'CONTROLS', 'FINDINGS', 'POLICIES'],
    });
    expect(data.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(data).not.toHaveProperty('isActive');
    expect(created).toMatchObject({ framework: 'ISO 27001' });
    expect(mail.sendAuditorInvite).toHaveBeenCalledWith('ana@firma.pt', 'Ana', 'Acme', expect.stringContaining(`/auditor/${data.token}`), expect.any(Date));
  });

  it.each([
    ['no name', { ...form, auditorName: '' }],
    ['no email', { ...form, auditorEmail: undefined }],
    ['an email that is not one', { ...form, auditorEmail: 'a@b.pt, outra@c.pt' }],
    ['a permission that does not exist', { ...form, permissions: ['EVIDENCE', 'ADMIN'] }],
    ['no permission at all', { ...form, permissions: [] }],
    ['permissions that are not a list', { ...form, permissions: 'EVIDENCE' }],
    ['a date that is not one', { ...form, expiresAt: 'amanhã' }],
    ['a date in the past', { ...form, expiresAt: '2020-01-01' }],
    ['an access of years', { ...form, expiresAt: new Date(Date.now() + 5 * 365 * DAY).toISOString() }],
    ['a name sent as an object', { ...form, auditorName: { a: 1 } }],
  ])('refuses %s, and sends no invitation', async (_name, dto) => {
    const { prisma, mail, service } = setup();
    await expect(service.createSession('org1', 'u1', dto)).rejects.toThrow(BadRequestException);
    expect(prisma.auditorSession.create).not.toHaveBeenCalled();
    expect(mail.sendAuditorInvite).not.toHaveBeenCalled();
  });
});

describe('AuditorPortalService.createRequest (public)', () => {
  it('stores a known type and trims the text', async () => {
    const { service } = setup();
    await expect(service.createRequest('tk', { subject: ' Dúvida ', type: 'EVIDENCE_REQUEST', entityType: 'Policy', entityId: 'p1' }))
      .resolves.toMatchObject({ subject: 'Dúvida', type: 'EVIDENCE_REQUEST', entityType: 'Policy', entityId: 'p1', status: 'OPEN' });
  });

  it.each([
    ['a type that does not exist', { subject: 's', type: 'OUTRO' }],
    ['a message of a million characters', { subject: 's', message: 'x'.repeat(1_000_000) }],
    ['a kind of record that does not exist', { subject: 's', entityType: 'User' }],
    ['a subject sent as a list', { subject: ['a'] }],
  ])('refuses %s', async (_name, dto) => {
    const { prisma, service } = setup();
    await expect(service.createRequest('tk', dto)).rejects.toThrow(BadRequestException);
    expect(prisma.auditorRequest.create).not.toHaveBeenCalled();
  });

  it('stops a link that has used up its requests', async () => {
    const { prisma, service } = setup(MAX_REQUESTS_PER_SESSION);
    await expect(service.createRequest('tk', { subject: 's' })).rejects.toThrow('número máximo');
    expect(prisma.auditorRequest.create).not.toHaveBeenCalled();
  });
});

describe('AuditorPortalService.respondToRequest', () => {
  it('needs an answer', async () => {
    const { prisma, service } = setup();
    await expect(service.respondToRequest('r1', 'org1', undefined)).rejects.toThrow(BadRequestException);
    await expect(service.respondToRequest('r1', 'org1', { a: 1 })).rejects.toThrow(BadRequestException);
    expect(prisma.auditorRequest.update).not.toHaveBeenCalled();
  });

  it('records the answer', async () => {
    const { service } = setup();
    await expect(service.respondToRequest('r1', 'org1', ' Enviado ')).resolves.toMatchObject({ response: 'Enviado', status: 'RESPONDED' });
  });
});
