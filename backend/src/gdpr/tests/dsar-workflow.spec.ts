import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { DsarWorkflowService } from '../dsar-workflow.service';
import { DsarRemindersService, dsarReminderDue } from '../dsar-reminders.service';
import { GdprService } from '../gdpr.service';
import { addMonths } from '../dsar-common';

const DAY = 86400000;
const NOW = new Date('2026-03-10T10:00:00Z');
const user = { id: 'u1', email: 'dpo@org.pt', firstName: 'Rita', lastName: 'Sá', organizationId: 'org1' };

function request(extra: any = {}) {
  return {
    id: 'abcdef12-0000', organizationId: 'org1', status: 'IN_PROGRESS', subjectEmail: 'ana@example.pt',
    receivedAt: new Date('2026-03-01T09:00:00Z'), dueAt: new Date('2026-03-31T09:00:00Z'),
    extendedAt: null, respondedAt: null, handlerId: null, ...extra,
  };
}

function setup(options: { addon?: boolean; mode?: string; req?: any } = {}) {
  const current = options.req ?? request();
  const db: any = {
    dataSubjectRequest: {
      findFirst: jest.fn().mockResolvedValue(current),
      update: jest.fn().mockImplementation(({ data }) => ({ ...current, ...data })),
      create: jest.fn().mockImplementation(({ data }) => ({ id: 'new', ...data })),
      delete: jest.fn(),
      findMany: jest.fn(),
    },
    dsarEvent: { create: jest.fn() },
    dsarMessage: { create: jest.fn().mockResolvedValue({ id: 'm1' }), count: jest.fn().mockResolvedValue(0) },
    dsarAttachment: {
      findMany: jest.fn().mockResolvedValue([]), findFirst: jest.fn(), updateMany: jest.fn(),
      count: jest.fn().mockResolvedValue(0), create: jest.fn().mockImplementation(({ data }) => data), delete: jest.fn(),
    },
    identityVerification: { findFirst: jest.fn().mockResolvedValue(null) },
    organization: { findUnique: jest.fn().mockResolvedValue({ name: 'Org', slug: 'org' }) },
    user: { findFirst: jest.fn().mockResolvedValue({ id: 'u2' }) },
    notification: { create: jest.fn() },
  };
  const mail: any = {
    getMode: jest.fn().mockReturnValue(options.mode ?? 'smtp'),
    sendDsarMessage: jest.fn().mockResolvedValue(undefined),
    sendTicketEmail: jest.fn().mockResolvedValue(undefined),
    sendDsarConfirmation: jest.fn(),
    appLink: (p: string) => `https://app${p}`,
  };
  const storage: any = {
    uploadFile: jest.fn().mockResolvedValue({ key: 'dsar/k.pdf' }),
    readLocalFile: jest.fn().mockReturnValue(Buffer.from('x')),
    readS3Buffer: jest.fn(),
    deleteFile: jest.fn().mockResolvedValue(undefined),
  };
  const licensing: any = { hasActiveAddon: jest.fn().mockResolvedValue(options.addon !== false) };
  return {
    db, mail, storage, licensing, current,
    workflow: new DsarWorkflowService(db, mail, storage, licensing),
    gdpr: new GdprService(db, mail, licensing),
    reminders: new DsarRemindersService(db, mail, licensing),
  };
}

describe('addMonths', () => {
  it('keeps the day, or takes the last one of a shorter month', () => {
    expect(addMonths(new Date('2026-03-31T09:00:00Z'), 2).toISOString()).toBe('2026-05-31T09:00:00.000Z');
    expect(addMonths(new Date('2026-01-31T09:00:00Z'), 1).toISOString()).toBe('2026-02-28T09:00:00.000Z');
  });
});

describe('DSAR add-on gating', () => {
  it('refuses the paid actions without the add-on', async () => {
    const { workflow, db } = setup({ addon: false });
    await expect(workflow.verifyIdentity('x', { method: 'DOCUMENT' }, user)).rejects.toThrow(ForbiddenException);
    await expect(workflow.extend('x', { months: 1, reason: 'r', sendEmail: true }, user, NOW)).rejects.toThrow(ForbiddenException);
    await expect(workflow.respond('x', { channel: 'EMAIL', subject: 's', body: 'b' }, user, NOW)).rejects.toThrow(ForbiddenException);
    await expect(workflow.addAttachment('x', { originalname: 'a.pdf', size: 1 } as any, user)).rejects.toThrow(ForbiddenException);
    expect(db.dataSubjectRequest.update).not.toHaveBeenCalled();
  });

  it('keeps ordinary updates open, and gates only putting someone new in charge', async () => {
    const { gdpr, db } = setup({ addon: false, req: request({ handlerId: 'u9' }) });
    await gdpr.updateDsar('x', 'org1', { status: 'COMPLETED', responseNotes: 'feito' }, user);
    await gdpr.updateDsar('x', 'org1', { handlerId: 'u9' }, user); // unchanged
    await gdpr.updateDsar('x', 'org1', { handlerId: null }, user); // cleared
    expect(db.dataSubjectRequest.update).toHaveBeenCalledTimes(3);
    await expect(gdpr.updateDsar('x', 'org1', { handlerId: 'u2' }, user)).rejects.toThrow(ForbiddenException);
  });

  it('writes only the editable fields', async () => {
    const { gdpr, db } = setup();
    await gdpr.updateDsar('x', 'org1', { subjectName: 'Novo', organizationId: 'u9', respondedAt: '2020-01-01' }, user);
    expect(db.dataSubjectRequest.update.mock.calls[0][0].data).toEqual({ subjectName: 'Novo' });
  });

  it('does not treat saving the same day again as a new deadline', async () => {
    const { gdpr, db } = setup();
    await gdpr.updateDsar('x', 'org1', { dueAt: '2026-03-31T00:00:00.000Z' }, user);
    expect(db.dataSubjectRequest.update.mock.calls[0][0].data).toEqual({});
  });

  it('keeps a request that has recorded communications', async () => {
    const { gdpr, db } = setup();
    db.dsarMessage.count.mockResolvedValue(1);
    await expect(gdpr.removeDsar('x', 'org1')).rejects.toThrow(BadRequestException);
    expect(db.dataSubjectRequest.delete).not.toHaveBeenCalled();
  });
});

describe('DSAR extension', () => {
  const dto = { months: 2, reason: 'Volume de pedidos', sendEmail: true };

  it('moves the deadline, keeps the original and informs the data subject', async () => {
    const { workflow, db, mail } = setup();
    await workflow.extend('x', dto, user, NOW);
    expect(mail.sendDsarMessage).toHaveBeenCalledWith('ana@example.pt', expect.objectContaining({ replyTo: 'dpo@org.pt' }));
    const data = db.dataSubjectRequest.update.mock.calls[0][0].data;
    expect(data.dueAt.toISOString().slice(0, 10)).toBe('2026-05-31');
    expect(data.originalDueAt.toISOString().slice(0, 10)).toBe('2026-03-31');
    expect(db.dsarMessage.create.mock.calls[0][0].data).toMatchObject({ kind: 'EXTENSION', channel: 'EMAIL' });
  });

  it('is refused after the first month, twice, or without a reason', async () => {
    await expect(setup().workflow.extend('x', dto, user, new Date('2026-04-03T10:00:00Z'))).rejects.toThrow(/um mês/);
    await expect(setup({ req: request({ extendedAt: NOW }) }).workflow.extend('x', dto, user, NOW)).rejects.toThrow(/já foi prorrogado/);
    await expect(setup().workflow.extend('x', { months: 1, sendEmail: true }, user, NOW)).rejects.toThrow(/Justificação/);
    await expect(setup().workflow.extend('x', { ...dto, months: 3 }, user, NOW)).rejects.toThrow(BadRequestException);
  });

  it('can record a notice given by other means, within the month', async () => {
    const { workflow, db, mail } = setup();
    await workflow.extend('x', { months: 1, reason: 'r', informedAt: '2026-03-09' }, user, new Date('2026-04-20T10:00:00Z'));
    expect(mail.sendDsarMessage).not.toHaveBeenCalled();
    expect(db.dsarMessage.create.mock.calls[0][0].data).toMatchObject({ channel: 'OTHER' });
  });

  it('changes nothing when the email cannot be sent', async () => {
    const noMail = setup({ mode: 'stub' });
    await expect(noMail.workflow.extend('x', dto, user, NOW)).rejects.toThrow(/não está configurado/);
    const failing = setup();
    failing.mail.sendDsarMessage.mockRejectedValue(new Error('down'));
    await expect(failing.workflow.extend('x', dto, user, NOW)).rejects.toThrow(/não foi enviado/);
    expect(noMail.db.dataSubjectRequest.update).not.toHaveBeenCalled();
    expect(failing.db.dataSubjectRequest.update).not.toHaveBeenCalled();
  });
});

describe('DSAR response', () => {
  const dto = { channel: 'EMAIL', subject: 'Resposta\r\nBcc: x', body: 'Segue em anexo', attachmentIds: ['a1'] };
  const file = { id: 'a1', fileName: 'dados.pdf', size: 100, storageKey: 'dsar/k.pdf' };

  it('sends, keeps the proof and completes the request', async () => {
    const { workflow, db, mail } = setup();
    db.dsarAttachment.findMany.mockResolvedValue([file]);
    await workflow.respond('x', dto, user, NOW);
    expect(mail.sendDsarMessage.mock.calls[0][1].subject).toBe('Resposta Bcc: x');
    expect(mail.sendDsarMessage.mock.calls[0][1].attachments).toHaveLength(1);
    expect(db.dsarAttachment.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: { messageId: 'm1' } }));
    expect(db.dataSubjectRequest.update.mock.calls[0][0].data).toMatchObject({ status: 'COMPLETED', respondedAt: NOW });
  });

  it('records nothing when the email fails, and refuses files of another request', async () => {
    const failing = setup();
    failing.mail.sendDsarMessage.mockRejectedValue(new Error('down'));
    await expect(failing.workflow.respond('x', { ...dto, attachmentIds: [] }, user, NOW)).rejects.toThrow(BadRequestException);
    expect(failing.db.dsarMessage.create).not.toHaveBeenCalled();
    await expect(setup().workflow.respond('x', dto, user, NOW)).rejects.toThrow(/não pertencem/);
  });

  it('records a response sent by other means with its date', async () => {
    const { workflow, db, mail } = setup({ mode: 'stub' });
    await workflow.respond('x', { channel: 'OTHER', subject: 's', body: 'b', recipient: 'Carta registada', sentAt: '2026-03-08', complete: false }, user, NOW);
    expect(mail.sendDsarMessage).not.toHaveBeenCalled();
    expect(db.dsarMessage.create.mock.calls[0][0].data).toMatchObject({ channel: 'OTHER', recipient: 'Carta registada' });
    expect(db.dataSubjectRequest.update).not.toHaveBeenCalled();
    await expect(workflow.respond('x', { channel: 'OTHER', subject: 's', body: 'b', recipient: 'c', sentAt: '2026-02-01' }, user, NOW)).rejects.toThrow(/anterior/);
  });

  it('is not possible on a closed request', async () => {
    await expect(setup({ req: request({ status: 'COMPLETED' }) }).workflow.respond('x', dto, user, NOW)).rejects.toThrow(/fechado/);
  });

  it('does not remove a file that was sent', async () => {
    const { workflow, db } = setup();
    db.dsarAttachment.findFirst.mockResolvedValue({ ...file, messageId: 'm1' });
    await expect(workflow.removeAttachment('x', 'a1', user)).rejects.toThrow(/comprovativo/);
    expect(db.dsarAttachment.delete).not.toHaveBeenCalled();
  });
});

describe('DSAR identity check', () => {
  it('needs an approved verification of the organisation when that is the method', async () => {
    const { workflow, db } = setup();
    await expect(workflow.verifyIdentity('x', { method: 'IDENTITY_VERIFICATION', reference: 'v1' }, user)).rejects.toThrow(/aprovada/);
    db.identityVerification.findFirst.mockResolvedValue({ id: 'v1', subjectName: 'Ana' });
    await workflow.verifyIdentity('x', { method: 'IDENTITY_VERIFICATION', reference: 'v1' }, user);
    expect(db.dataSubjectRequest.update.mock.calls[0][0].data).toMatchObject({ identityVerified: true, identityReference: 'v1', identityVerifiedBy: 'Rita Sá' });
  });
});

describe('DSAR reminders', () => {
  const at = (days: number, stage: string | null = null) => ({ dueAt: new Date(NOW.getTime() + days * DAY), reminderStage: stage });

  it('warns a week before, three days before and once overdue', () => {
    expect(dsarReminderDue(at(10), NOW)).toBeNull();
    expect(dsarReminderDue(at(6), NOW)).toBe('D7');
    expect(dsarReminderDue(at(6, 'D7'), NOW)).toBeNull();
    expect(dsarReminderDue(at(2, 'D7'), NOW)).toBe('D3');
    expect(dsarReminderDue(at(-1, 'D3'), NOW)).toBe('OVERDUE');
    expect(dsarReminderDue(at(-9, 'OVERDUE'), NOW)).toBeNull();
  });

  const row = (extra: any = {}) => ({
    ...request({ dueAt: new Date(NOW.getTime() + 2 * DAY), reminderStage: null }),
    handler: null,
    organization: { isActive: true, users: [{ id: 'adm', email: 'adm@org.pt' }] },
    ...extra,
  });

  it('writes to the person in charge, without naming the data subject', async () => {
    const { reminders, db, mail } = setup();
    db.dataSubjectRequest.findMany.mockResolvedValue([row({ handler: { id: 'h', email: 'h@org.pt', status: 'ACTIVE' } })]);
    expect(await reminders.remind(NOW)).toBe(1);
    expect(mail.sendTicketEmail).toHaveBeenCalledTimes(1);
    expect(mail.sendTicketEmail.mock.calls[0][0]).toBe('h@org.pt');
    expect(JSON.stringify(mail.sendTicketEmail.mock.calls[0])).not.toContain('ana@example.pt');
    expect(db.dataSubjectRequest.update.mock.calls[0][0].data).toEqual({ reminderStage: 'D3' });
  });

  it('stays quiet without the add-on and leaves the request unmarked', async () => {
    const { reminders, db, mail } = setup({ addon: false });
    db.dataSubjectRequest.findMany.mockResolvedValue([row()]);
    expect(await reminders.remind(NOW)).toBe(0);
    expect(mail.sendTicketEmail).not.toHaveBeenCalled();
    expect(db.dataSubjectRequest.update).not.toHaveBeenCalled();
  });
});
