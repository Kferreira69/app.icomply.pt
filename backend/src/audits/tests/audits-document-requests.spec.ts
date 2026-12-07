import { BadRequestException, NotFoundException } from '@nestjs/common';
import { AuditsService } from '../audits.service';
import { MailService } from '../../common/mail/mail.service';

const ORG = 'org-1';
const BODY = { recipient: ' Ana@Example.PT ', documents: ' Política de acessos ', deadline: '2999-01-31', language: 'en' };

function make(mailResult: boolean | Error = true) {
  const prisma: any = {
    audit: { findFirst: jest.fn().mockResolvedValue({ id: 'a1', title: 'ISO 27001 audit' }) },
    user: { findUnique: jest.fn().mockResolvedValue({ firstName: 'Rui', lastName: 'Costa', email: 'rui@example.test' }) },
    organization: { findUnique: jest.fn().mockResolvedValue({ name: 'Acme' }) },
    auditDocumentRequest: {
      create: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'r1', status: 'PENDING', ...data })),
      update: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'r1', ...data })),
      findMany: jest.fn().mockResolvedValue([]),
    },
  };
  const mail: any = {
    sendAuditDocumentRequest: jest.fn().mockImplementation(async () => {
      if (mailResult instanceof Error) throw mailResult;
      return mailResult;
    }),
  };
  return { service: new AuditsService(prisma, mail), prisma, mail };
}

describe('Audit document requests', () => {
  it('sends the email, records the request on the audit and says it was sent', async () => {
    const { service, prisma, mail } = make(true);
    const result = await service.requestDocuments('a1', BODY, ORG, 'u1');

    expect(prisma.audit.findFirst.mock.calls[0][0].where).toEqual({ id: 'a1', organizationId: ORG });
    expect(prisma.auditDocumentRequest.create.mock.calls[0][0].data).toMatchObject({
      auditId: 'a1', requestedById: 'u1', requestedByName: 'Rui Costa', recipientEmail: 'ana@example.pt', documents: 'Política de acessos',
    });
    expect(mail.sendAuditDocumentRequest).toHaveBeenCalledWith('ana@example.pt', expect.objectContaining({
      language: 'en', auditTitle: 'ISO 27001 audit', organizationName: 'Acme', requesterName: 'Rui Costa', requesterEmail: 'rui@example.test',
      documents: 'Política de acessos',
    }));
    expect(result).toMatchObject({ status: 'SENT', error: null });
    expect(result.sentAt).toBeInstanceOf(Date);
  });

  it('keeps the request and says so when this environment has no mail service', async () => {
    const { service } = make(false);
    const result = await service.requestDocuments('a1', BODY, ORG, 'u1');
    expect(result).toMatchObject({ status: 'NOT_SENT', sentAt: null, error: null });
  });

  it('keeps the request as failed, without throwing, when the provider refuses the email', async () => {
    const { service, prisma } = make(new Error('550 mailbox unavailable'));
    const result = await service.requestDocuments('a1', BODY, ORG, 'u1');
    expect(result).toMatchObject({ status: 'FAILED', sentAt: null, error: '550 mailbox unavailable' });
    expect(prisma.auditDocumentRequest.update).toHaveBeenCalledTimes(1);
  });

  it('refuses an audit of another organisation: nothing recorded, nothing sent', async () => {
    const { service, prisma, mail } = make();
    prisma.audit.findFirst.mockResolvedValue(null);
    await expect(service.requestDocuments('a1', BODY, ORG, 'u1')).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.auditDocumentRequest.create).not.toHaveBeenCalled();
    expect(mail.sendAuditDocumentRequest).not.toHaveBeenCalled();
  });

  it.each([
    ['no recipient', { documents: 'x' }],
    ['an address without a domain', { recipient: 'ana', documents: 'x' }],
    ['two addresses', { recipient: 'a@b.pt, c@d.pt', documents: 'x' }],
    ['a header injected in the address', { recipient: 'a@b.pt\r\nBcc: c@d.pt', documents: 'x' }],
    ['no documents', { recipient: 'a@b.pt', documents: '  ' }],
    ['too many characters', { recipient: 'a@b.pt', documents: 'x'.repeat(2001) }],
    ['a date that is not a date', { recipient: 'a@b.pt', documents: 'x', deadline: 'soon' }],
    ['a deadline before today', { recipient: 'a@b.pt', documents: 'x', deadline: '2020-01-01' }],
  ])('rejects %s without recording or sending anything', async (_name, body) => {
    const { service, prisma, mail } = make();
    await expect(service.requestDocuments('a1', body, ORG, 'u1')).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.auditDocumentRequest.create).not.toHaveBeenCalled();
    expect(mail.sendAuditDocumentRequest).not.toHaveBeenCalled();
  });

  it('accepts today as the deadline and falls back to Portuguese for an unknown language', async () => {
    const { service, mail } = make();
    await service.requestDocuments('a1', { recipient: 'a@b.pt', documents: 'x', deadline: new Date().toISOString().slice(0, 10), language: 'de' }, ORG, 'u1');
    expect(mail.sendAuditDocumentRequest.mock.calls[0][1].language).toBe('pt');
  });

  it('lists the requests of this organisation\'s audit only', async () => {
    const { service, prisma } = make();
    await service.listDocumentRequests('a1', ORG);
    expect(prisma.auditDocumentRequest.findMany.mock.calls[0][0].where).toEqual({ auditId: 'a1' });
    prisma.audit.findFirst.mockResolvedValue(null);
    await expect(service.listDocumentRequests('a1', ORG)).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('MailService.sendAuditDocumentRequest', () => {
  const data = {
    language: 'fr', auditTitle: 'Audit <one>', organizationName: 'Acme & Co', requesterName: 'Rui Costa', requesterEmail: 'rui@example.test',
    documents: 'Line one\n<script>alert(1)</script>', deadline: new Date('2999-01-31T00:00:00Z'),
  };

  it('does nothing and says so when there is no mail provider', async () => {
    const mail = new MailService({ get: (_k: string, d?: any) => d } as any);
    await expect(mail.sendAuditDocumentRequest('a@b.pt', data)).resolves.toBe(false);
  });

  it('sends it with the requester as reply-to, in their language, with everything escaped', async () => {
    const settings: Record<string, string> = { SMTP_HOST: 'localhost', SMTP_USER: 'u', SMTP_PASS: 'p' };
    const mail = new MailService({ get: (k: string, d?: any) => settings[k] ?? d } as any);
    const sendMail = jest.fn().mockResolvedValue({ messageId: 'm1' });
    (mail as any).transporter = { sendMail };

    await expect(mail.sendAuditDocumentRequest('a@b.pt', data)).resolves.toBe(true);
    const sent = sendMail.mock.calls[0][0];
    expect(sent).toMatchObject({ to: 'a@b.pt', replyTo: 'rui@example.test' });
    expect(sent.subject).toBe('Demande de documents: Audit <one>');
    expect(sent.html).toContain('Acme &amp; Co');
    expect(sent.html).toContain('Line one<br>&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(sent.html).toContain('2999-01-31');
    expect(sent.html).not.toContain('<script>');
  });

  it('lets the provider\'s refusal through', async () => {
    const settings: Record<string, string> = { SMTP_HOST: 'localhost', SMTP_USER: 'u', SMTP_PASS: 'p' };
    const mail = new MailService({ get: (k: string, d?: any) => settings[k] ?? d } as any);
    (mail as any).transporter = { sendMail: jest.fn().mockRejectedValue(new Error('refused')) };
    await expect(mail.sendAuditDocumentRequest('a@b.pt', data)).rejects.toThrow('refused');
  });
});
