import { emailChannel, summaryDue } from './delivery';
import { NotificationsService } from './notifications.service';
import { VendorReviewsService } from '../vendors/vendor-reviews.service';
import { NotificationType } from '../generated/prisma/client';

const daily = { frequency: 'daily' };
const weekly = { frequency: 'weekly', days: ['mon', 'thu'], time: '12:00' };

describe('email channel and summary times', () => {
  it('sends at once while nothing was chosen, and never with email switched off', () => {
    expect(emailChannel(null)).toBe('now');
    expect(emailChannel(daily)).toBe('later');
    expect(emailChannel(weekly)).toBe('later');
    expect(emailChannel({ ...weekly, emailEnabled: false })).toBe('off');
  });

  it('daily: from 09:30 in Lisbon, with what was there by then', () => {
    const queued = new Date('2026-12-06T18:00:00Z');
    expect(summaryDue(daily, queued, new Date('2026-12-07T09:15:00Z'))).toBe(false);
    expect(summaryDue(daily, queued, new Date('2026-12-07T09:30:00Z'))).toBe(true);
    // arrived after today's time: tomorrow's summary
    expect(summaryDue(daily, new Date('2026-12-07T10:00:00Z'), new Date('2026-12-07T10:15:00Z'))).toBe(false);
  });

  it('follows the Lisbon clock in summer time', () => {
    const queued = new Date('2026-07-05T18:00:00Z');
    expect(summaryDue(daily, queued, new Date('2026-07-06T08:15:00Z'))).toBe(false); // 09:15 there
    expect(summaryDue(daily, queued, new Date('2026-07-06T08:30:00Z'))).toBe(true); // 09:30 there
  });

  it('weekly: only on the chosen days, at the chosen time', () => {
    const queued = new Date('2026-12-05T18:00:00Z');
    expect(summaryDue(weekly, queued, new Date('2026-12-07T11:45:00Z'))).toBe(false); // Monday, early
    expect(summaryDue(weekly, queued, new Date('2026-12-07T12:00:00Z'))).toBe(true); // Monday
    expect(summaryDue(weekly, queued, new Date('2026-12-08T12:00:00Z'))).toBe(false); // Tuesday
    expect(summaryDue(weekly, queued, new Date('2026-12-10T12:00:00Z'))).toBe(true); // Thursday
  });

  it('weekly without any day chosen goes out on Mondays', () => {
    const none = { ...weekly, days: [] };
    expect(summaryDue(none, new Date('2026-12-05T18:00:00Z'), new Date('2026-12-07T12:00:00Z'))).toBe(true);
    expect(summaryDue(none, new Date('2026-12-05T18:00:00Z'), new Date('2026-12-10T12:00:00Z'))).toBe(false);
  });
});

function build({ settings = null as unknown, choice = null as any } = {}) {
  const prisma: any = {
    user: { findUnique: jest.fn().mockResolvedValue({ email: 'ana@example.test', notificationSettings: settings }) },
    notificationPreference: {
      findUnique: jest.fn().mockResolvedValue(choice),
      findMany: jest.fn().mockResolvedValue([]),
    },
    notification: {
      create: jest.fn().mockResolvedValue({ id: 'n1' }),
      update: jest.fn(),
      findMany: jest.fn(),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
  };
  const mail: any = { sendNotification: jest.fn().mockResolvedValue(undefined) };
  return { prisma, mail, service: new NotificationsService(prisma, mail, {} as any) };
}

const alert = (sendEmail: boolean) => ({
  organizationId: 'o1', userId: 'u1', type: NotificationType.TASK_OVERDUE,
  title: 'Tarefa em atraso', message: 'A tarefa "<b>" está em atraso.', sendEmail,
});

describe('creating a notification', () => {
  const stored = (prisma: any) => prisma.notification.create.mock.calls[0][0].data;

  it('keeps what the sender asked for while the type was never chosen', async () => {
    const yes = build();
    await yes.service.create(alert(true));
    expect(yes.mail.sendNotification).toHaveBeenCalledWith('ana@example.test', 'Tarefa em atraso', 'A tarefa &quot;&lt;b&gt;&quot; está em atraso.');
    expect(stored(yes.prisma)).toMatchObject({ inApp: true, emailPending: false });

    const no = build();
    await no.service.create(alert(false));
    expect(no.mail.sendNotification).not.toHaveBeenCalled();
  });

  it('lets the choice for the type win, either way', async () => {
    const refused = build({ choice: { inApp: true, email: false } });
    await refused.service.create(alert(true));
    expect(refused.mail.sendNotification).not.toHaveBeenCalled();

    const wanted = build({ choice: { inApp: true, email: true } });
    await wanted.service.create(alert(false));
    expect(wanted.mail.sendNotification).toHaveBeenCalledTimes(1);
    expect(wanted.prisma.notificationPreference.findUnique).toHaveBeenCalledWith({
      where: { userId_type: { userId: 'u1', type: 'TASK_OVERDUE' } },
    });
  });

  it('still records, hidden, a type switched off in the app', async () => {
    const { service, prisma } = build({ choice: { inApp: false, email: false } });
    await service.create(alert(true));
    expect(stored(prisma)).toMatchObject({ inApp: false, emailPending: false });
  });

  it('keeps the email for the summary instead of sending it', async () => {
    const { service, prisma, mail } = build({ settings: daily });
    await service.create(alert(true));
    expect(mail.sendNotification).not.toHaveBeenCalled();
    expect(stored(prisma)).toMatchObject({ emailPending: true });
  });

  it('sends and keeps nothing with email switched off', async () => {
    const { service, prisma, mail } = build({ settings: { emailEnabled: false, frequency: 'daily' }, choice: { inApp: true, email: true } });
    await service.create(alert(true));
    expect(mail.sendNotification).not.toHaveBeenCalled();
    expect(stored(prisma)).toMatchObject({ emailPending: false });
  });

  it('does not fail what caused it when the mail server does', async () => {
    const { service, prisma, mail } = build();
    mail.sendNotification.mockRejectedValue(new Error('smtp down'));
    await expect(service.create(alert(true))).resolves.toEqual({ id: 'n1' });
    expect(prisma.notification.update).not.toHaveBeenCalled();
  });
});

describe('sending the summaries', () => {
  const NOW = new Date('2026-12-07T09:30:00Z');
  const row = (id: string, over: Record<string, any> = {}, user: Record<string, any> = {}) => ({
    id, userId: 'u1', type: 'TASK_OVERDUE', title: `Título ${id}`, message: `Texto <${id}>`,
    createdAt: new Date('2026-12-06T08:00:00Z'),
    user: { email: 'ana@example.test', status: 'ACTIVE', notificationSettings: daily, ...user },
    ...over,
  });
  const changes = (prisma: any) =>
    prisma.notification.updateMany.mock.calls.map((c: any) => [c[0].where.id.in, c[0].data]);

  it('puts what is waiting for a person in one email', async () => {
    const { service, prisma, mail } = build();
    prisma.notification.findMany.mockResolvedValue([row('a'), row('b')]);
    await expect(service.sendPendingEmails(NOW)).resolves.toBe(1);
    expect(prisma.notification.findMany.mock.calls[0][0].where).toEqual({ emailPending: true });
    expect(mail.sendNotification).toHaveBeenCalledWith(
      'ana@example.test',
      'Resumo de notificações (2)',
      '<strong>Título a</strong><br>Texto &lt;a&gt;<br><br><strong>Título b</strong><br>Texto &lt;b&gt;',
    );
    expect(changes(prisma)).toEqual([[['a', 'b'], { emailPending: false }], [['a', 'b'], { emailSent: true }]]);
  });

  it('waits until the time has come', async () => {
    const { service, prisma, mail } = build();
    prisma.notification.findMany.mockResolvedValue([row('a')]);
    await expect(service.sendPendingEmails(new Date('2026-12-07T09:00:00Z'))).resolves.toBe(0);
    expect(mail.sendNotification).not.toHaveBeenCalled();
    expect(prisma.notification.updateMany).not.toHaveBeenCalled();
  });

  it('drops what the person no longer wants by then', async () => {
    const off = build();
    off.prisma.notification.findMany.mockResolvedValue([row('a', {}, { notificationSettings: { emailEnabled: false } })]);
    await off.service.sendPendingEmails(NOW);
    expect(off.mail.sendNotification).not.toHaveBeenCalled();
    expect(changes(off.prisma)).toEqual([[['a'], { emailPending: false }]]);

    const type = build();
    type.prisma.notification.findMany.mockResolvedValue([row('a'), row('b', { type: 'CAPA_OVERDUE' })]);
    type.prisma.notificationPreference.findMany.mockResolvedValue([{ type: 'CAPA_OVERDUE' }]);
    await type.service.sendPendingEmails(NOW);
    expect(type.mail.sendNotification).toHaveBeenCalledWith('ana@example.test', 'Título a', expect.any(String));
    expect(changes(type.prisma)[0]).toEqual([['b'], { emailPending: false }]);
  });

  it('keeps the alerts waiting when the email does not leave', async () => {
    const { service, prisma, mail } = build();
    prisma.notification.findMany.mockResolvedValue([row('a')]);
    mail.sendNotification.mockRejectedValue(new Error('smtp down'));
    await expect(service.sendPendingEmails(NOW)).resolves.toBe(0);
    expect(changes(prisma)).toEqual([[['a'], { emailPending: false }], [['a'], { emailPending: true }]]);
  });
});

describe('weekly compliance summary', () => {
  it('leaves out an administrator who switched email off', async () => {
    const count = { count: jest.fn().mockResolvedValue(1) };
    const prisma: any = {
      organization: {
        findMany: jest.fn().mockResolvedValue([{
          id: 'o1', name: 'Org',
          users: [
            { email: 'on@example.test', firstName: 'A', notificationSettings: null },
            { email: 'off@example.test', firstName: 'B', notificationSettings: { emailEnabled: false } },
          ],
        }]),
      },
      task: count, risk: count, capa: count, evidence: count,
    };
    const mail: any = { sendWeeklyDigest: jest.fn().mockResolvedValue(undefined) };
    await new NotificationsService(prisma, mail, {} as any).sendWeeklyDigest();
    expect(mail.sendWeeklyDigest.mock.calls.map((c: any) => c[0])).toEqual(['on@example.test']);
  });
});

describe('a reminder with its own email', () => {
  it.each([
    [null, 1, undefined],
    [daily, 0, true],
    [{ emailEnabled: false }, 0, undefined],
  ])('with settings %j sends %i email(s) at once', async (notificationSettings, emails, emailPending) => {
    const prisma: any = {
      vendor: {
        findMany: jest.fn().mockResolvedValue([{
          id: 'v1', organizationId: 'o1', name: 'Fornecedor', nextReviewAt: new Date('2026-12-01T00:00:00Z'), reviewRemindedAt: null,
          organization: { isActive: true, users: [{ id: 'u1', email: 'ana@example.test', notificationSettings }] },
        }]),
        update: jest.fn(),
      },
      notification: { create: jest.fn() },
    };
    const mail: any = { sendTicketEmail: jest.fn().mockResolvedValue(undefined), appLink: () => 'x' };
    const licensing: any = { hasActiveAddon: jest.fn().mockResolvedValue(true) };
    await new VendorReviewsService(prisma, mail, licensing).remind(new Date('2026-12-02T08:00:00Z'));
    expect(mail.sendTicketEmail).toHaveBeenCalledTimes(emails);
    expect(prisma.notification.create.mock.calls[0][0].data.emailPending).toBe(emailPending);
  });
});
