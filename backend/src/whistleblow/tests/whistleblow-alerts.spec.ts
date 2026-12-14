// Delivery of the channel alerts. Who receives each one is decided elsewhere (channel-access.spec).
import { Logger } from '@nestjs/common';
import { WhistleblowAlertsService } from '../whistleblow-alerts.service';

const ORG = 'org-1';
const PEOPLE = [{ id: 'a', email: 'a@acme.pt' }, { id: 'b', email: 'b@acme.pt' }];

function make(mode = 'smtp') {
  const prisma: any = {
    notification: {
      createManyAndReturn: jest.fn(async ({ data }: any) => data.map((n: any) => ({ id: `n-${n.userId}`, userId: n.userId }))),
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
  };
  const mail: any = {
    sendTicketEmail: jest.fn().mockResolvedValue(undefined),
    appLink: jest.fn((path: string) => `https://app.test${path}`),
    getMode: jest.fn(() => mode),
  };
  return { alerts: new WhistleblowAlertsService(prisma, mail), prisma, mail };
}

const alert = {
  title: 'Nova denúncia no canal de denúncias',
  message: 'Referência DEN-2026-ABCDEF.',
  facts: [['Referência', 'DEN-2026-ABCDEF']] as Array<[string, string]>,
  reportId: 'r1',
};

describe('WhistleblowAlertsService', () => {
  afterEach(() => jest.restoreAllMocks());

  it('writes the notice, sends the email with a link and marks it sent', async () => {
    const { alerts, prisma, mail } = make();
    await alerts.send(ORG, PEOPLE, alert);

    expect(prisma.notification.createManyAndReturn.mock.calls[0][0].data[0]).toEqual({
      organizationId: ORG, userId: 'a', type: 'SYSTEM', title: alert.title, message: alert.message,
      entityType: 'WhistleblowReport', entityId: 'r1',
    });
    expect(mail.sendTicketEmail.mock.calls[0][2]).toMatchObject({ facts: alert.facts, url: 'https://app.test/denuncias' });
    expect(prisma.notification.updateMany).toHaveBeenCalledWith({ where: { id: { in: ['n-a', 'n-b'] } }, data: { emailSent: true } });
  });

  it('goes on when one email fails, and does not mark that one', async () => {
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const { alerts, prisma, mail } = make();
    mail.sendTicketEmail.mockRejectedValueOnce(new Error('mailbox full'));
    await alerts.send(ORG, PEOPLE, alert);

    expect(mail.sendTicketEmail).toHaveBeenCalledTimes(2);
    expect(prisma.notification.updateMany.mock.calls[0][0].where).toEqual({ id: { in: ['n-b'] } });
  });

  it('marks nothing as sent without a mail provider', async () => {
    const { alerts, prisma } = make('stub');
    await alerts.send(ORG, PEOPLE, alert);
    expect(prisma.notification.createManyAndReturn).toHaveBeenCalled();
    expect(prisma.notification.updateMany).not.toHaveBeenCalled();
  });

  it('says so when there is nobody to alert, and never throws', async () => {
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const error = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);

    const empty = make();
    await empty.alerts.send(ORG, [], alert);
    expect(empty.prisma.notification.createManyAndReturn).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalled();

    const broken = make();
    broken.prisma.notification.createManyAndReturn.mockRejectedValue(new Error('db down'));
    await expect(broken.alerts.send(ORG, PEOPLE, alert)).resolves.toBeUndefined();
    expect(error).toHaveBeenCalled();
  });
});
