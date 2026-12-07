import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { CATEGORY_TYPES, NotificationCategory } from './notification-category';
import { PrismaService } from '../common/prisma/prisma.service';
import { escapeHtml, MailService } from '../common/mail/mail.service';
import { ComplianceMetricsService } from '../common/services/compliance-metrics.service';
import { NotificationType } from '../generated/prisma/client';
import { NotificationSettingsDto } from './dto/preferences.dto';
import { emailChannel, readSettings, summaryDue } from './delivery';

interface CreateNotificationDto {
  organizationId: string;
  userId: string;
  type: NotificationType;
  title: string;
  message: string;
  entityType?: string;
  entityId?: string;
  sendEmail?: boolean;
}

// Every type offered by the notifications screen, with the value used while the person has not chosen.
const PREFERENCE_DEFAULTS: Array<{ type: string; email: boolean }> = [
  { type: 'TASK_DUE_SOON', email: false },
  { type: 'TASK_OVERDUE', email: true },
  { type: 'RISK_HIGH', email: true },
  { type: 'CAPA_DUE_SOON', email: false },
  { type: 'CAPA_OVERDUE', email: true },
  { type: 'EVIDENCE_EXPIRING', email: false },
  { type: 'POLICY_REVIEW', email: false },
  { type: 'VENDOR_EXPIRY', email: false },
  { type: 'RISK_NO_TREATMENT', email: false },
  { type: 'AUDIT_FINDING', email: false },
  { type: 'AUDIT_SCHEDULED', email: true },
  { type: 'USER_INVITED', email: true },
  { type: 'REPORT_READY', email: true },
];

// An alert still waiting after this long is no longer news.
const PENDING_MAX_DAYS = 14;
// Lines written in one summary; the rest is counted.
const SUMMARY_LINES = 50;

const asHtml = (text: string) => escapeHtml(text ?? '').replace(/\n/g, '<br>');

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private prisma: PrismaService,
    private mail: MailService,
    private complianceMetrics: ComplianceMetricsService,
  ) {}

  // ── Create ────────────────────────────────────────────────

  /**
   * The recipient's choices decide what happens. `sendEmail` is what applies to a type they never chose.
   * The record is always written, even when hidden from them: the daily checks rely on it not to repeat.
   */
  async create(dto: CreateNotificationDto) {
    const [user, choice] = await Promise.all([
      this.prisma.user.findUnique({ where: { id: dto.userId }, select: { email: true, notificationSettings: true } }),
      this.prisma.notificationPreference.findUnique({
        where: { userId_type: { userId: dto.userId, type: dto.type } },
      }),
    ]);
    const wantsEmail = choice?.email ?? dto.sendEmail ?? false;
    const channel = wantsEmail && user?.email ? emailChannel(user.notificationSettings) : 'off';

    const notification = await this.prisma.notification.create({
      data: {
        organizationId: dto.organizationId,
        userId: dto.userId,
        type: dto.type,
        title: dto.title,
        message: dto.message,
        entityType: dto.entityType,
        entityId: dto.entityId,
        inApp: choice?.inApp ?? true,
        emailPending: channel === 'later',
      },
    });

    if (channel === 'now') {
      try {
        // The message is plain text that may carry what people typed (titles, names): the email is HTML.
        await this.mail.sendNotification(user!.email, dto.title, asHtml(dto.message));
        await this.prisma.notification.update({
          where: { id: notification.id },
          data: { emailSent: true },
        });
      } catch (e: any) {
        // The notification exists: what caused it must not fail because of the mail server.
        this.logger.warn(`Notification email failed: ${e?.message}`);
      }
    }

    return notification;
  }

  // ── Daily and weekly summaries ────────────────────────────

  @Cron('*/15 * * * *')
  async sendPendingEmails(now: Date = new Date()) {
    const at = now instanceof Date ? now : new Date();
    const pending = await this.prisma.notification.findMany({
      where: { emailPending: true },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true, userId: true, type: true, title: true, message: true, createdAt: true,
        user: { select: { email: true, status: true, notificationSettings: true } },
      },
    });

    const byUser = new Map<string, typeof pending>();
    for (const row of pending) byUser.set(row.userId, [...(byUser.get(row.userId) ?? []), row]);

    let sent = 0;
    for (const [userId, rows] of byUser) {
      try {
        sent += await this.sendSummary(userId, rows, at);
      } catch (e: any) {
        this.logger.error(`Notification summary failed for user ${userId}: ${e?.message}`);
      }
    }
    return sent;
  }

  private async sendSummary(
    userId: string,
    rows: Array<{
      id: string; type: NotificationType; title: string; message: string; createdAt: Date;
      user: { email: string; status: string; notificationSettings: unknown };
    }>,
    at: Date,
  ): Promise<number> {
    const { email, status, notificationSettings } = rows[0].user;
    // Choices may have changed while the alerts were waiting.
    const refused = new Set(
      (await this.prisma.notificationPreference.findMany({ where: { userId, email: false } })).map((p) => p.type),
    );
    const nobody =
      !email || status === 'SUSPENDED' || status === 'DELETED' || !readSettings(notificationSettings).emailEnabled;
    const oldest = at.getTime() - PENDING_MAX_DAYS * 86400000;
    const unwanted = rows.filter((r) => nobody || refused.has(r.type) || r.createdAt.getTime() < oldest);
    if (unwanted.length) {
      await this.prisma.notification.updateMany({
        where: { id: { in: unwanted.map((r) => r.id) } },
        data: { emailPending: false },
      });
    }

    const due = rows.filter((r) => !unwanted.includes(r) && summaryDue(notificationSettings, r.createdAt, at));
    if (!due.length) return 0;

    const ids = due.map((r) => r.id);
    // Taken before sending, so that a second run does not send them again.
    const taken = await this.prisma.notification.updateMany({
      where: { id: { in: ids }, emailPending: true },
      data: { emailPending: false },
    });
    if (!taken.count) return 0;

    const lines = due.slice(0, SUMMARY_LINES).map((r) => `<strong>${escapeHtml(r.title)}</strong><br>${asHtml(r.message)}`);
    if (due.length > SUMMARY_LINES) lines.push(`E mais ${due.length - SUMMARY_LINES} na plataforma.`);
    const title = due.length === 1 ? due[0].title : `Resumo de notificações (${due.length})`;
    try {
      await this.mail.sendNotification(email, title, lines.join('<br><br>'));
    } catch (e) {
      await this.prisma.notification.updateMany({ where: { id: { in: ids } }, data: { emailPending: true } });
      throw e;
    }
    await this.prisma.notification.updateMany({ where: { id: { in: ids } }, data: { emailSent: true } });
    return 1;
  }

  // ── Read ──────────────────────────────────────────────────

  async findAll(
    userId: string,
    organizationId: string,
    page = 1,
    limit = 20,
    unreadOnly = false,
    category?: NotificationCategory,
  ) {
    const skip = (page - 1) * limit;
    const mine = { userId, organizationId, inApp: true };
    const where: any = { ...mine };
    if (unreadOnly) where.read = false;
    if (category) where.type = { in: CATEGORY_TYPES[category] };

    const [items, total, unreadCount] = await Promise.all([
      this.prisma.notification.findMany({
        where,
        // Notifications created together share the date: without the id, pages could repeat or skip some
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take: limit,
      }),
      this.prisma.notification.count({ where }),
      this.prisma.notification.count({ where: { ...mine, read: false } }),
    ]);

    return { items, total, unreadCount, page, limit };
  }

  async getUnreadCount(userId: string, organizationId: string): Promise<number> {
    return this.prisma.notification.count({ where: { userId, organizationId, inApp: true, read: false } });
  }

  // ── Mark read ─────────────────────────────────────────────

  async markAsRead(id: string, userId: string) {
    return this.prisma.notification.updateMany({
      where: { id, userId },
      data: { read: true, readAt: new Date() },
    });
  }

  async markAllAsRead(userId: string) {
    return this.prisma.notification.updateMany({
      where: { userId, read: false },
      data: { read: true, readAt: new Date() },
    });
  }

  // ── Delete ────────────────────────────────────────────────

  async remove(id: string, userId: string) {
    return this.prisma.notification.deleteMany({ where: { id, userId } });
  }

  // ── Preferences ───────────────────────────────────────────────

  async getPreferences(userId: string) {
    const prefs = await (this.prisma as any).notificationPreference.findMany({ where: { userId } });
    const prefMap = Object.fromEntries((prefs as any[]).map((p: any) => [p.type, p]));
    return PREFERENCE_DEFAULTS.map(({ type, email }) => ({
      type,
      inApp: (prefMap as any)[type]?.inApp ?? true,
      email: (prefMap as any)[type]?.email ?? email,
    }));
  }

  async updatePreferences(userId: string, prefs: Array<{ type: string; inApp: boolean; email: boolean }>) {
    for (const pref of prefs) {
      await (this.prisma as any).notificationPreference.upsert({
        where: { userId_type: { userId, type: pref.type } },
        create: { userId, type: pref.type, inApp: pref.inApp, email: pref.email },
        update: { inApp: pref.inApp, email: pref.email },
      });
    }
    return this.getPreferences(userId);
  }

  async getSettings(userId: string): Promise<NotificationSettingsDto> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { notificationSettings: true },
    });
    return readSettings(user?.notificationSettings);
  }

  async updateSettings(userId: string, dto: NotificationSettingsDto): Promise<NotificationSettingsDto> {
    const { emailEnabled, frequency, days, time } = dto;
    await this.prisma.user.update({
      where: { id: userId },
      data: { notificationSettings: { emailEnabled, frequency, days, time } },
    });
    return this.getSettings(userId);
  }

  // ── Cron: weekly digest (Monday 7:30 AM) ────────────────────

  @Cron('30 7 * * 1') // Every Monday at 07:30
  async sendWeeklyDigest() {
    this.logger.log('Sending weekly compliance digest...');
    try {
      // Get all active organizations
      const orgs = await this.prisma.organization.findMany({
        where: { isActive: true },
        select: {
          id: true,
          name: true,
          users: { where: { role: 'ADMIN', status: 'ACTIVE' }, select: { email: true, firstName: true, notificationSettings: true } },
        },
      });

      for (const org of orgs) {
        const [overdueTasks, highRisks, openCapas, expiringEvidence] = await Promise.all([
          this.prisma.task.count({ where: { project: { organizationId: org.id }, status: { notIn: ['DONE','CANCELLED'] }, dueDate: { lt: new Date() } } }),
          this.prisma.risk.count({ where: { organizationId: org.id, inherentScore: { gte: 12 }, status: { notIn: ['CLOSED','ACCEPTED'] } } }),
          this.prisma.capa.count({ where: { createdBy: { organizationId: org.id }, status: { notIn: ['CLOSED'] } } }),
          this.prisma.evidence.count({ where: { uploadedBy: { organizationId: org.id }, expiresAt: { lte: new Date(Date.now() + 30 * 86400000) } } }),
        ]);

        const hasIssues = overdueTasks > 0 || highRisks > 0 || openCapas > 0 || expiringEvidence > 0;
        if (!hasIssues) continue;

        for (const admin of org.users) {
          if (!admin.email || !readSettings(admin.notificationSettings).emailEnabled) continue;
          await this.mail.sendWeeklyDigest(admin.email, admin.firstName, org.name, {
            overdueTasks, highRisks, openCapas, expiringEvidence,
          }).catch(e => this.logger.warn(`Weekly digest failed for ${admin.email}: ${e.message}`));
        }
      }
    } catch (err) {
      this.logger.error(`Weekly digest cron failed: ${err.message}`);
    }
    this.logger.log('Weekly digest cron complete.');
  }

  // ── Cron: deadline alerts (runs daily at 8:00 AM) ────────

  @Cron(CronExpression.EVERY_DAY_AT_8AM)
  async handleDeadlineAlerts() {
    this.logger.log('Running deadline alerts cron...');
    try {
      await Promise.all([
        this.checkTasksDueSoon(),
        this.checkTasksOverdue(),
        this.checkCapaDueSoon(),
        this.checkCapaOverdue(),
        this.checkEvidenceExpiring(),
        this.checkPoliciesNeedingReview(),
        this.checkHighRisksNoTreatment(),
        this.checkVendorContractsExpiring(),
      ]);
    } catch (err) {
      this.logger.error('Deadline alerts cron failed', err);
    }
    this.logger.log('Deadline alerts cron complete.');
  }

  // ── Tasks due in 3 days ──────────────────────────────────

  private async checkTasksDueSoon() {
    const in3Days = new Date();
    in3Days.setDate(in3Days.getDate() + 3);
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);

    const tasks = await this.prisma.task.findMany({
      where: {
        dueDate: { gte: tomorrow, lte: in3Days },
        status: { notIn: ['DONE', 'CANCELLED'] },
        assigneeId: { not: null },
      },
      include: {
        assignee: { select: { id: true, organizationId: true } },
        project: { select: { id: true, name: true, organizationId: true } },
      },
    });

    for (const task of tasks) {
      if (!task.assigneeId || !task.project) continue;
      const orgId = task.project.organizationId;

      const existing = await this.prisma.notification.findFirst({
        where: {
          userId: task.assigneeId,
          entityId: task.id,
          type: NotificationType.TASK_DUE_SOON,
          createdAt: { gte: new Date(new Date().setHours(0, 0, 0, 0)) },
        },
      });
      if (existing) continue;

      await this.create({
        organizationId: orgId,
        userId: task.assigneeId,
        type: NotificationType.TASK_DUE_SOON,
        title: 'Tarefa com prazo próximo',
        message: `A tarefa "${task.title}" do projecto "${task.project.name}" vence em 3 dias.`,
        entityType: 'Task',
        entityId: task.id,
        sendEmail: false,
      });
    }
  }

  // ── Tasks overdue ────────────────────────────────────────

  private async checkTasksOverdue() {
    const now = new Date();

    const tasks = await this.prisma.task.findMany({
      where: {
        dueDate: { lt: now },
        status: { notIn: ['DONE', 'CANCELLED'] },
        assigneeId: { not: null },
      },
      include: {
        assignee: { select: { id: true, organizationId: true } },
        project: { select: { id: true, name: true, organizationId: true } },
      },
    });

    for (const task of tasks) {
      if (!task.assigneeId || !task.project) continue;
      const orgId = task.project.organizationId;

      const existing = await this.prisma.notification.findFirst({
        where: {
          userId: task.assigneeId,
          entityId: task.id,
          type: NotificationType.TASK_OVERDUE,
          createdAt: { gte: new Date(new Date().setHours(0, 0, 0, 0)) },
        },
      });
      if (existing) continue;

      await this.create({
        organizationId: orgId,
        userId: task.assigneeId,
        type: NotificationType.TASK_OVERDUE,
        title: 'Tarefa em atraso',
        message: `A tarefa "${task.title}" do projecto "${task.project.name}" está em atraso.`,
        entityType: 'Task',
        entityId: task.id,
        sendEmail: true,
      });
    }
  }

  // ── CAPA due soon ─────────────────────────────────────────

  private async checkCapaDueSoon() {
    const in7Days = new Date();
    in7Days.setDate(in7Days.getDate() + 7);
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);

    const capas = await this.prisma.capa.findMany({
      where: {
        dueDate: { gte: tomorrow, lte: in7Days },   // field is dueDate, not targetDate
        status: { notIn: ['CLOSED'] },
        assigneeId: { not: null },
      },
      include: {
        assignee: { select: { id: true } },
        createdBy: { select: { organizationId: true } },
      },
    });

    for (const capa of capas) {
      if (!capa.assigneeId || !capa.createdBy) continue;
      const orgId = capa.createdBy.organizationId;

      const existing = await this.prisma.notification.findFirst({
        where: {
          userId: capa.assigneeId,
          entityId: capa.id,
          type: NotificationType.CAPA_DUE_SOON,
          createdAt: { gte: new Date(new Date().setHours(0, 0, 0, 0)) },
        },
      });
      if (existing) continue;

      await this.create({
        organizationId: orgId,
        userId: capa.assigneeId,
        type: NotificationType.CAPA_DUE_SOON,
        title: 'CAPA com prazo próximo',
        message: `A acção correctiva "${capa.title}" vence em 7 dias.`,
        entityType: 'Capa',
        entityId: capa.id,
        sendEmail: false,
      });
    }
  }

  // ── CAPA overdue ─────────────────────────────────────────

  private async checkCapaOverdue() {
    const now = new Date();
    const capas = await this.prisma.capa.findMany({
      where: {
        dueDate: { lt: now },                        // field is dueDate, not targetDate
        status: { notIn: ['CLOSED'] },
        assigneeId: { not: null },
      },
      include: {
        assignee: { select: { id: true } },
        createdBy: { select: { organizationId: true } },
      },
    });

    for (const capa of capas) {
      if (!capa.assigneeId || !capa.createdBy) continue;
      const orgId = capa.createdBy.organizationId;

      const existing = await this.prisma.notification.findFirst({
        where: {
          userId: capa.assigneeId,
          entityId: capa.id,
          type: NotificationType.CAPA_OVERDUE,
          createdAt: { gte: new Date(new Date().setHours(0, 0, 0, 0)) },
        },
      });
      if (existing) continue;

      await this.create({
        organizationId: orgId,
        userId: capa.assigneeId,
        type: NotificationType.CAPA_OVERDUE,
        title: 'CAPA em atraso',
        message: `A acção correctiva "${capa.title}" está em atraso e requer atenção imediata.`,
        entityType: 'Capa',
        entityId: capa.id,
        sendEmail: true,
      });
    }
  }

  // ── Evidence expiring in 30 days ─────────────────────────

  private async checkEvidenceExpiring() {
    const in30Days = new Date();
    in30Days.setDate(in30Days.getDate() + 30);
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);

    const evidences = await this.prisma.evidence.findMany({
      where: {
        expiresAt: { gte: tomorrow, lte: in30Days },
        status: { not: 'REJECTED' },
      },
      include: {
        uploadedBy: { select: { id: true, organizationId: true } },
      },
    });

    for (const ev of evidences) {
      if (!ev.uploadedById) continue;
      const orgId = ev.uploadedBy.organizationId;

      const existing = await this.prisma.notification.findFirst({
        where: {
          userId: ev.uploadedById,
          entityId: ev.id,
          type: NotificationType.EVIDENCE_EXPIRING,
          createdAt: { gte: new Date(new Date().setHours(0, 0, 0, 0)) },
        },
      });
      if (existing) continue;

      await this.create({
        organizationId: orgId,
        userId: ev.uploadedById,
        type: NotificationType.EVIDENCE_EXPIRING,
        title: 'Evidência a expirar',
        message: `A evidência "${ev.title}" expira em 30 dias. Renove para manter a conformidade.`,
        entityType: 'Evidence',
        entityId: ev.id,
        sendEmail: false,
      });
    }
  }

  // ── Policies needing review ───────────────────────────────────

  private async checkPoliciesNeedingReview() {
    const in14Days = new Date();
    in14Days.setDate(in14Days.getDate() + 14);
    const now = new Date();

    const policies = await this.prisma.policy.findMany({
      where: { reviewDate: { gte: now, lte: in14Days }, status: 'APPROVED' },
      include: { owner: { select: { id: true, organization: { select: { id: true } } } } },
    });

    for (const policy of policies) {
      if (!policy.ownerId || !policy.owner?.organization) continue;
      const existing = await this.prisma.notification.findFirst({
        where: { entityId: policy.id, type: NotificationType.POLICY_REVIEW, createdAt: { gte: new Date(new Date().setHours(0,0,0,0)) } },
      });
      if (existing) continue;
      await this.create({
        organizationId: policy.owner.organization.id,
        userId: policy.ownerId,
        type: NotificationType.POLICY_REVIEW,
        title: 'Política a necessitar de revisão',
        message: `A política "${policy.title}" requer revisão em 14 dias.`,
        entityType: 'Policy', entityId: policy.id, sendEmail: false,
      });
    }
  }

  // ── High risks without treatment plan (consolidated per org) ─

  private async checkHighRisksNoTreatment() {
    // Gather all orgs that have untreated high/critical risks
    const risksWithoutTreatment = await this.prisma.risk.findMany({
      where: {
        inherentScore: { gte: 12 },
        treatmentPlan: null,
        status: { notIn: ['CLOSED', 'ACCEPTED'] },
      } as any,
      include: { owner: { select: { id: true, organizationId: true } } },
    });

    // Group risks by organizationId to avoid per-risk alerts that contradict each other
    const byOrg = new Map<string, { ownerId: string; risks: typeof risksWithoutTreatment }>();
    for (const risk of risksWithoutTreatment) {
      if (!risk.ownerId || !risk.owner) continue;
      const orgId = risk.owner.organizationId;
      if (!byOrg.has(orgId)) byOrg.set(orgId, { ownerId: risk.ownerId, risks: [] });
      byOrg.get(orgId)!.risks.push(risk);
    }

    const sevenDaysAgo = new Date(new Date().setDate(new Date().getDate() - 7));

    for (const [orgId, { ownerId, risks }] of byOrg) {
      // Single consolidated notification per org per week (not per individual risk)
      const existing = await this.prisma.notification.findFirst({
        where: {
          organizationId: orgId,
          type: NotificationType.RISK_HIGH,
          entityType: 'RiskSummary',
          createdAt: { gte: sevenDaysAgo },
        },
      });
      if (existing) continue;

      // Use ComplianceMetricsService for accurate, consistent counts
      const riskCounts = await this.complianceMetrics.getRiskCounts(orgId);
      const parts: string[] = [];
      if (riskCounts.critical > 0) parts.push(`${riskCounts.critical} risco(s) CRÍTICO(S)`);
      if (riskCounts.high > 0)     parts.push(`${riskCounts.high} risco(s) ALTO(S)`);

      const summary = parts.join(' e ');
      const untreated = risks.length;

      await this.create({
        organizationId: orgId,
        userId: ownerId,
        type: NotificationType.RISK_HIGH,
        title: 'Riscos elevados sem plano de tratamento',
        message: `Existem ${summary} activos. ${untreated} risco(s) ainda não têm plano de tratamento definido. Aceda ao Registo de Riscos para tomar acção.`,
        entityType: 'RiskSummary',
        entityId: orgId,
        sendEmail: riskCounts.critical > 0,
      });
    }
  }

  // ── Vendor contracts expiring in 30 days ─────────────────────

  private async checkVendorContractsExpiring() {
    const in30Days = new Date();
    in30Days.setDate(in30Days.getDate() + 30);
    const now = new Date();

    const vendors = await this.prisma.vendor.findMany({
      where: { contractEnd: { gte: now, lte: in30Days }, status: 'ACTIVE' },
      include: { organization: { select: { id: true, users: { where: { role: 'ADMIN' }, select: { id: true }, take: 1 } } } },
    });

    for (const vendor of vendors) {
      const adminUser = vendor.organization?.users?.[0];
      if (!adminUser) continue;
      const existing = await this.prisma.notification.findFirst({
        where: { entityId: vendor.id, type: NotificationType.VENDOR_EXPIRY, createdAt: { gte: new Date(new Date().setHours(0,0,0,0)) } },
      });
      if (existing) continue;
      await this.create({
        organizationId: vendor.organizationId,
        userId: adminUser.id,
        type: NotificationType.VENDOR_EXPIRY,
        title: 'Contrato de fornecedor a expirar',
        message: `O contrato com "${vendor.name}" expira em 30 dias. Renove ou termine a relação contratual.`,
        entityType: 'Vendor', entityId: vendor.id, sendEmail: false,
      });
    }
  }
}
