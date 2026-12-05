import { ExecutionContext, INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { PrismaService } from '../../common/prisma/prisma.service';
import { MailService } from '../../common/mail/mail.service';
import { ComplianceMetricsService } from '../../common/services/compliance-metrics.service';
import { NotificationType } from '../../generated/prisma/client';
import { CATEGORY_TYPES, NotificationCategory } from '../notification-category';
import { NotificationsController } from '../notifications.controller';
import { NotificationsService } from '../notifications.service';

// Over real HTTP, down to the database call: what the page asks for and whose rows it can get.
describe('GET /notifications', () => {
  let app: INestApplication;
  let url: string;
  const notification = {
    findMany: jest.fn().mockResolvedValue([{ id: 'n1' }]),
    count: jest.fn().mockResolvedValue(1),
  };
  const session = {
    canActivate: (context: ExecutionContext) => {
      context.switchToHttp().getRequest().user = { id: 'u1', organizationId: 'o1' };
      return true;
    },
  };

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [NotificationsController],
      providers: [
        NotificationsService,
        { provide: PrismaService, useValue: { notification } },
        { provide: MailService, useValue: {} },
        { provide: ComplianceMetricsService, useValue: {} },
      ],
    })
      .overrideGuard(JwtAuthGuard).useValue(session)
      .compile();
    app = module.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true })); // as main.ts
    await app.listen(0, '127.0.0.1');
    url = await app.getUrl();
  });

  afterAll(() => app.close());
  beforeEach(() => jest.clearAllMocks());

  const asked = () => notification.findMany.mock.calls[0][0];

  it('lists the notifications of the person signed in, in their organisation', async () => {
    const res = await fetch(`${url}/notifications`);
    expect(await res.json()).toEqual({ items: [{ id: 'n1' }], total: 1, unreadCount: 1, page: 1, limit: 20 });
    expect(asked().where).toEqual({ userId: 'u1', organizationId: 'o1', inApp: true });
    expect(notification.count.mock.calls.map((c) => c[0].where)).toEqual([
      { userId: 'u1', organizationId: 'o1', inApp: true },
      { userId: 'u1', organizationId: 'o1', inApp: true, read: false },
    ]);
  });

  it.each(Object.values(NotificationCategory))('"%s" keeps only its own types, still of the same person', async (category) => {
    const res = await fetch(`${url}/notifications?category=${category}`);
    expect(res.status).toBe(200);
    expect(asked().where).toEqual({ userId: 'u1', organizationId: 'o1', inApp: true, type: { in: CATEGORY_TYPES[category] } });
    // The total follows the filter, so that "load more" ends where the tab ends
    expect(notification.count.mock.calls[0][0].where).toEqual(asked().where);
  });

  it('combines the filter with unread only and with the page', async () => {
    await fetch(`${url}/notifications?category=capa&unreadOnly=true&page=3&limit=20`);
    expect(asked()).toMatchObject({
      where: { userId: 'u1', organizationId: 'o1', inApp: true, read: false, type: { in: CATEGORY_TYPES.capa } },
      skip: 40,
      take: 20,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
  });

  it('takes the owner from the session, not from the address', async () => {
    await fetch(`${url}/notifications?userId=u2&organizationId=o2`);
    expect(asked().where).toEqual({ userId: 'u1', organizationId: 'o1', inApp: true });
  });

  it('refuses a tab that does not exist', async () => {
    const res = await fetch(`${url}/notifications?category=everything`);
    expect(res.status).toBe(400);
    expect(notification.findMany).not.toHaveBeenCalled();
  });

  it('counts the unread ones of the same person and organisation', async () => {
    const res = await fetch(`${url}/notifications/unread-count`);
    expect(await res.json()).toEqual({ count: 1 });
    expect(notification.count).toHaveBeenCalledWith({ where: { userId: 'u1', organizationId: 'o1', inApp: true, read: false } });
  });

  it('puts every task, risk, evidence and CAPA type under its tab', () => {
    const prefixes: Record<NotificationCategory, string> = { tasks: 'TASK_', risks: 'RISK_', evidence: 'EVIDENCE_', capa: 'CAPA_' };
    for (const category of Object.values(NotificationCategory)) {
      const stored = Object.values(NotificationType).filter((t) => t.startsWith(prefixes[category]));
      expect([...CATEGORY_TYPES[category]].sort()).toEqual(stored.sort());
    }
  });
});
