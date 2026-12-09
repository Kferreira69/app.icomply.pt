import { emitDomainEvent } from '../common/events/domain-events';
import { Injectable, Logger, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { MailService } from '../common/mail/mail.service';
import { StorageService } from '../common/storage/storage.service';
import { boolStrict, date, required, text } from '../common/utils/input';
import { isPast, linkAudit, linkEnd, linkUnavailable, LinkAction, newLinkToken } from '../common/security/public-link';
import { afterAssessment } from '../vendors/review-schedule';
import { assertVendorAddon, hasVendorAddon } from '../vendors/vendor-addon';
import { LicensingService } from '../licensing/licensing.service';
import {
  cleanSections, publicSections, sectionsOf, Section, Question, YES_NO,
  QUESTIONNAIRE_SECTIONS, STANDARD_TEMPLATE_ID, STANDARD_TEMPLATE_NAME,
} from './questionnaire-catalog';
import { evaluate, SCORING_VERSION, Answer } from './scoring';
import { safeFileName } from '../common/storage/upload-rules';

export { QUESTIONNAIRE_SECTIONS };

// Evidence uploaded by the vendor (a third party without an account): small, few, documents and images only.
export const EVIDENCE_MAX_BYTES = 10 * 1024 * 1024;
export const EVIDENCE_MAX_FILES = 10;
export const EVIDENCE_EXT = ['pdf', 'doc', 'docx', 'odt', 'xls', 'xlsx', 'ods', 'csv', 'txt', 'png', 'jpg', 'jpeg'];
export const isAllowedEvidence = (name: string): boolean =>
  EVIDENCE_EXT.includes((name.split('.').pop() || '').toLowerCase());

const DAYS = 86400000;
const ATTACHMENT_FIELDS = { id: true, fileName: true, mimeType: true, size: true, createdAt: true };

@Injectable()
export class VendorQuestionnaireService {
  private readonly logger = new Logger(VendorQuestionnaireService.name);

  constructor(
    private prisma: PrismaService,
    private mail: MailService,
    private storage: StorageService,
    private licensing: LicensingService,
  ) {}

  private get db() {
    return this.prisma as any;
  }

  /** What this organisation can use, for the screens to explain instead of failing. */
  async features(organizationId: string) {
    return { addonActive: await hasVendorAddon(this.licensing, organizationId) };
  }

  // ── Templates ────────────────────────────────────────────────

  async listTemplates(organizationId: string) {
    const own = await this.db.vendorQuestionnaireTemplate.findMany({
      where: { organizationId },
      orderBy: { name: 'asc' },
    });
    return [
      { id: STANDARD_TEMPLATE_ID, name: STANDARD_TEMPLATE_NAME, description: null, readOnly: true, sections: QUESTIONNAIRE_SECTIONS },
      ...own.map((t: any) => ({ id: t.id, name: t.name, description: t.description, readOnly: false, sections: t.sections, updatedAt: t.updatedAt })),
    ];
  }

  async createTemplate(organizationId: string, userId: string, dto: any) {
    await assertVendorAddon(this.licensing, organizationId);
    return this.db.vendorQuestionnaireTemplate.create({
      data: {
        organizationId,
        createdById: userId,
        name: required(dto?.name, 'Nome do modelo', 200),
        description: text(dto?.description, 1000),
        sections: cleanSections(dto?.sections),
      },
    });
  }

  private async ownTemplate(id: string, organizationId: string) {
    const template = await this.db.vendorQuestionnaireTemplate.findFirst({ where: { id, organizationId } });
    if (!template) throw new NotFoundException('Modelo não encontrado');
    return template;
  }

  async updateTemplate(id: string, organizationId: string, dto: any) {
    await assertVendorAddon(this.licensing, organizationId);
    await this.ownTemplate(id, organizationId);
    const data: any = {};
    if (dto?.name !== undefined) data.name = required(dto.name, 'Nome do modelo', 200);
    if (dto?.description !== undefined) data.description = text(dto.description, 1000);
    if (dto?.sections !== undefined) data.sections = cleanSections(dto.sections);
    return this.db.vendorQuestionnaireTemplate.update({ where: { id }, data });
  }

  /** Questionnaires already sent keep their own copy of the questions. */
  async removeTemplate(id: string, organizationId: string) {
    await this.ownTemplate(id, organizationId);
    await this.db.vendorQuestionnaireTemplate.delete({ where: { id } });
    return { success: true };
  }

  // ── Create questionnaire ─────────────────────────────────────

  async create(vendorId: string, organizationId: string, userId: string, dto: any) {
    const vendor = await this.prisma.vendor.findFirst({ where: { id: vendorId, organizationId } });
    if (!vendor) throw new NotFoundException('Vendor not found');

    const templateId = text(dto?.templateId, 100);
    const own = !!templateId && templateId !== STANDARD_TEMPLATE_ID;
    if (own) await assertVendorAddon(this.licensing, organizationId);
    const template = own ? await this.ownTemplate(templateId!, organizationId) : null;

    const expiresAt = date(dto?.expiresAt, 'Validade') ?? new Date(Date.now() + 30 * DAYS);
    // One that is already over would be sent to the vendor as "expired" the moment it arrives.
    if (expiresAt.getTime() <= Date.now()) throw new BadRequestException('A validade do questionário tem de ser futura');
    const q = await this.db.vendorQuestionnaire.create({
      data: {
        vendorId,
        createdById: userId,
        token: newLinkToken(),
        title: text(dto?.title, 300) || `Questionário de Segurança — ${vendor.name}`,
        instructions: text(dto?.instructions, 4000),
        expiresAt,
        ...(template && { templateId: template.id, sections: template.sections }),
      },
    });

    let emailSent = false;
    // without a mail provider nothing leaves the server, so it must not be reported as sent
    if (vendor.contactEmail && dto?.sendEmail !== false && this.mail.getMode() !== 'stub') {
      const url = this.mail.appLink(`/vendor-assessment/${q.token}`);
      const organization = await this.prisma.organization.findUnique({ where: { id: organizationId }, select: { name: true } });
      try {
        await this.mail.sendVendorQuestionnaire(vendor.contactEmail, vendor.name, url, expiresAt, organization?.name);
        emailSent = true;
      } catch (e: any) {
        // The questionnaire exists and its link can be copied: do not fail the request because of the mail server.
        this.logger.warn(`Questionnaire email not sent: ${e?.message}`);
      }
    }

    return { ...q, emailSent };
  }

  // ── Answers (authenticated) ──────────────────────────────────

  private present(q: any) {
    const sections = sectionsOf(q.sections);
    const completed = q.status === 'COMPLETED';
    const evaluation = completed
      ? evaluate(sections, q.responses as Answer[], { countUnanswered: !!q.scoringVersion })
      : null;
    const expired = q.status === 'PENDING' && q.expiresAt && new Date(q.expiresAt) < new Date();
    return {
      id: q.id,
      vendorId: q.vendorId,
      token: q.token,
      title: q.title,
      instructions: q.instructions,
      status: expired ? 'EXPIRED' : q.status,
      templateId: q.templateId ?? STANDARD_TEMPLATE_ID,
      expiresAt: q.expiresAt,
      linkDisabled: !!q.linkDisabledAt,
      completedAt: q.completedAt,
      createdAt: q.createdAt,
      vendorName: q.vendorName,
      vendorContact: q.vendorContact,
      score: evaluation?.score ?? null,
      /** true when the answers were given before per-question scoring: the vendor's stored score may be wrong. */
      legacyScoring: completed && !q.scoringVersion,
      evaluation,
      attachments: q.attachments ?? [],
    };
  }

  private readonly include = {
    responses: true,
    attachments: { select: ATTACHMENT_FIELDS, orderBy: { createdAt: 'asc' as const } },
  };

  /** The link that lets someone answer as the vendor goes only to who can send questionnaires. */
  async list(vendorId: string, organizationId: string, canManage = false) {
    const vendor = await this.prisma.vendor.findFirst({ where: { id: vendorId, organizationId } });
    if (!vendor) throw new NotFoundException('Vendor not found');
    const rows = await this.db.vendorQuestionnaire.findMany({
      where: { vendorId },
      include: this.include,
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((q: any) => {
      const presented = this.present(q);
      return canManage ? presented : { ...presented, token: undefined };
    });
  }

  private async ownQuestionnaire(id: string, organizationId: string) {
    const q = await this.db.vendorQuestionnaire.findFirst({
      where: { id, vendor: { organizationId } },
      include: this.include,
    });
    if (!q) throw new NotFoundException('Questionnaire not found');
    return q;
  }

  // ── The link sent to the vendor ──────────────────────────────

  /** A new link; the previous one stops opening the questionnaire as soon as this is saved. */
  async rotateLink(id: string, organizationId: string, userId: string) {
    const q = await this.answerable(id, organizationId);
    const token = newLinkToken();
    await this.saveLink(q, organizationId, userId, { token }, ['LINK_ROTATED']);
    return { token };
  }

  /** Switches the link off or on, and sets or removes the date it stops working. */
  async setLink(id: string, organizationId: string, userId: string, dto: any) {
    const q = await this.answerable(id, organizationId);
    const data: { linkDisabledAt?: Date | null; expiresAt?: Date | null; status?: string } = {};
    const actions: LinkAction[] = [];
    if (dto?.enabled !== undefined) {
      const enabled = boolStrict(dto.enabled, 'enabled');
      if (enabled === !!q.linkDisabledAt) {
        data.linkDisabledAt = enabled ? null : new Date();
        actions.push(enabled ? 'LINK_ENABLED' : 'LINK_DISABLED');
      }
    }
    if (dto?.expiresAt !== undefined) {
      data.expiresAt = linkEnd(dto.expiresAt);
      data.status = 'PENDING'; // one marked as expired is waiting for the answer again
      actions.push('LINK_EXPIRY_CHANGED');
    }
    if (actions.length) await this.saveLink(q, organizationId, userId, data, actions);
    return { success: true };
  }

  /** An answered questionnaire has no link left to manage. */
  private async answerable(id: string, organizationId: string) {
    const q = await this.ownQuestionnaire(id, organizationId);
    if (q.status === 'COMPLETED') throw new BadRequestException('Este questionário já foi preenchido');
    return q;
  }

  // The change and its trail are written together.
  private async saveLink(q: any, organizationId: string, userId: string, data: any, actions: LinkAction[]) {
    await this.db.$transaction([
      this.db.vendorQuestionnaire.update({ where: { id: q.id }, data }),
      ...actions.map((action) => this.db.auditLog.create(linkAudit(
        organizationId, userId, 'vendor-questionnaires', q.id, action,
        { title: q.title, ...(action === 'LINK_EXPIRY_CHANGED' && { expiresAt: data.expiresAt?.toISOString() ?? null }) },
      ))),
    ]);
  }

  /** Writes the (re)calculated score of a completed questionnaire on the vendor, on request. */
  async applyScore(id: string, organizationId: string) {
    const q = await this.ownQuestionnaire(id, organizationId);
    if (q.status !== 'COMPLETED') throw new BadRequestException('O questionário ainda não foi preenchido');
    const { score, riskLevel } = this.present(q).evaluation!;
    if (score === null) throw new BadRequestException('As respostas não permitem calcular uma pontuação');
    await this.db.vendorQuestionnaire.update({ where: { id }, data: { score } });
    await this.prisma.vendor.update({
      where: { id: q.vendorId },
      data: { riskScore: score, riskLevel: riskLevel as any, lastAssessedAt: q.completedAt ?? new Date() },
    });
    return { score, riskLevel };
  }

  async getAttachment(id: string, attachmentId: string, organizationId: string) {
    await this.ownQuestionnaire(id, organizationId);
    const file = await this.db.vendorQuestionnaireAttachment.findFirst({ where: { id: attachmentId, questionnaireId: id } });
    if (!file) throw new NotFoundException('Anexo não encontrado');
    const buffer = this.storage.readLocalFile(file.storageKey) ?? (await this.storage.readS3Buffer(file.storageKey));
    if (!buffer) throw new NotFoundException('Ficheiro não encontrado no armazenamento');
    return { buffer, fileName: file.fileName as string };
  }

  // ── Public form (no auth: the token is the credential) ───────

  private async openQuestionnaire(token: string) {
    const q = await this.db.vendorQuestionnaire.findUnique({
      where: { token },
      include: {
        vendor: { select: { name: true, organizationId: true, reviewIntervalMonths: true, organization: { select: { isActive: true } } } },
      },
    });
    if (!q || q.linkDisabledAt || q.vendor?.organization?.isActive === false) throw linkUnavailable();
    if (q.status === 'COMPLETED') throw new BadRequestException('Este questionário já foi preenchido');
    if (isPast(q.expiresAt)) {
      if (q.status !== 'EXPIRED') await this.db.vendorQuestionnaire.update({ where: { id: q.id }, data: { status: 'EXPIRED' } });
      throw linkUnavailable();
    }
    return q;
  }

  async getPublicForm(token: string) {
    const q = await this.openQuestionnaire(token);
    const [evidence, attachments, organization] = await Promise.all([
      hasVendorAddon(this.licensing, q.vendor.organizationId),
      this.db.vendorQuestionnaireAttachment.findMany({ where: { questionnaireId: q.id }, select: ATTACHMENT_FIELDS, orderBy: { createdAt: 'asc' } }),
      this.prisma.organization.findUnique({ where: { id: q.vendor.organizationId }, select: { name: true } }),
    ]);
    return {
      id: q.id,
      token: q.token,
      title: q.title,
      instructions: q.instructions,
      vendorName: q.vendor?.name,
      requestedBy: organization?.name,
      expiresAt: q.expiresAt,
      sections: publicSections(sectionsOf(q.sections)),
      attachments,
      // null: this questionnaire does not take files
      evidence: evidence ? { maxBytes: EVIDENCE_MAX_BYTES, maxFiles: EVIDENCE_MAX_FILES, extensions: EVIDENCE_EXT } : null,
    };
  }

  async addAttachment(token: string, file?: Express.Multer.File) {
    const q = await this.openQuestionnaire(token);
    // said to the vendor, a third party: nothing about the client's subscription
    if (!(await hasVendorAddon(this.licensing, q.vendor.organizationId))) {
      throw new BadRequestException('Este questionário não aceita anexos');
    }
    if (!file) throw new BadRequestException('Ficheiro em falta');
    const fileName = safeFileName(file.originalname);
    if (!isAllowedEvidence(fileName)) {
      throw new BadRequestException(`Tipo de ficheiro não permitido. Permitidos: ${EVIDENCE_EXT.join(', ')}`);
    }
    if (file.size > EVIDENCE_MAX_BYTES) throw new BadRequestException('Ficheiro demasiado grande (máx. 10 MB)');
    const count = await this.db.vendorQuestionnaireAttachment.count({ where: { questionnaireId: q.id } });
    if (count >= EVIDENCE_MAX_FILES) throw new BadRequestException(`No máximo ${EVIDENCE_MAX_FILES} ficheiros`);

    const stored = await this.storage.uploadFile(file.buffer, fileName, 'application/octet-stream', 'vendor-evidence');
    return this.db.vendorQuestionnaireAttachment.create({
      data: { questionnaireId: q.id, fileName, mimeType: String(file.mimetype).slice(0, 150), size: file.size, storageKey: stored.key },
      select: ATTACHMENT_FIELDS,
    });
  }

  async removeAttachment(token: string, attachmentId: string) {
    const q = await this.openQuestionnaire(token);
    const file = await this.db.vendorQuestionnaireAttachment.findFirst({ where: { id: attachmentId, questionnaireId: q.id } });
    if (!file) throw new NotFoundException('Anexo não encontrado');
    await this.db.vendorQuestionnaireAttachment.delete({ where: { id: file.id } });
    await this.storage.deleteFile(file.storageKey).catch(() => undefined);
    return { success: true };
  }

  /** Only answers to questions of this questionnaire are stored (one per question), in the expected format. */
  private cleanResponses(v: unknown, sections: Section[]): Array<Answer> {
    const questions = new Map<string, Question>();
    for (const s of sections) for (const q of s.questions) questions.set(`${s.key}/${q.key}`, q);

    if (!Array.isArray(v)) throw new BadRequestException('responses deve ser uma lista');
    if (v.length > questions.size) throw new BadRequestException(`No máximo ${questions.size} respostas`);
    const seen = new Set<string>();

    return v.map((r: any) => {
      const sectionKey = text(r?.sectionKey, 100);
      const questionKey = text(r?.questionKey, 100);
      const id = `${sectionKey}/${questionKey}`;
      const question = questions.get(id);
      if (!sectionKey || !questionKey || !question) throw new BadRequestException('Resposta a uma pergunta inexistente');
      if (seen.has(id)) throw new BadRequestException('Pergunta respondida mais do que uma vez');
      seen.add(id);

      let answer = typeof r?.answer === 'boolean' ? (r.answer ? 'Sim' : 'Não') : text(r?.answer, 2000);
      if (answer) {
        const options: string[] | undefined = question.type === 'yesno' ? YES_NO : question.options;
        const chosen = question.type === 'multiselect' ? answer.split(',').filter(Boolean) : [answer];
        if (options && chosen.some((c) => !options.includes(c))) {
          throw new BadRequestException(`Resposta fora das opções: «${question.label}»`);
        }
        if (question.type === 'multiselect') answer = [...new Set(chosen)].join(',');
      }
      return { sectionKey, questionKey, answer };
    });
  }

  async submit(token: string, dto: any) {
    const q = await this.openQuestionnaire(token);
    const sections = sectionsOf(q.sections);
    const responses = this.cleanResponses(dto?.responses, sections);
    const evaluation = evaluate(sections, responses);
    const completedAt = new Date();

    // Claim the questionnaire first so two simultaneous submissions cannot both be stored.
    await this.db.$transaction(async (tx: any) => {
      const claimed = await tx.vendorQuestionnaire.updateMany({
        where: { id: q.id, status: { not: 'COMPLETED' } },
        data: {
          status: 'COMPLETED',
          completedAt,
          vendorName: text(dto?.vendorName, 200),
          vendorContact: text(dto?.vendorContact, 200),
          score: evaluation.score,
          scoringVersion: SCORING_VERSION,
        },
      });
      if (!claimed.count) throw new BadRequestException('Este questionário já foi preenchido');
      await tx.vendorQuestionnaireResponse.createMany({
        data: responses.map((r) => ({ questionnaireId: q.id, ...r })),
      });
      await tx.vendor.update({
        where: { id: q.vendorId },
        data: {
          ...(evaluation.score !== null && { riskScore: evaluation.score, riskLevel: evaluation.riskLevel }),
          lastAssessedAt: completedAt,
          ...afterAssessment(q.vendor ?? {}, completedAt),
        },
      });
    });

    if (q.vendor?.organizationId) {
      emitDomainEvent(q.vendor.organizationId, 'vendor.assessment_completed', {
        vendorId: q.vendorId, questionnaireId: q.id, score: evaluation.score, riskLevel: evaluation.riskLevel,
      });
    }
    await this.notifyCompleted(q, evaluation.score).catch((e) => this.logger.warn(`Notification not created: ${e?.message}`));
    return { success: true, score: evaluation.score };
  }

  private async notifyCompleted(q: any, score: number | null) {
    const organizationId = q.vendor?.organizationId;
    if (!organizationId || !q.createdById) return;
    const user = await this.prisma.user.findFirst({ where: { id: q.createdById, organizationId }, select: { id: true } });
    if (!user) return;
    await this.prisma.notification.create({
      data: {
        organizationId,
        userId: user.id,
        type: 'VENDOR_ASSESSMENT_COMPLETED',
        title: 'Questionário de fornecedor preenchido',
        message: `"${q.vendor.name}" respondeu ao questionário${score === null ? '' : ` (pontuação ${score}/100)`}.`,
        entityType: 'Vendor',
        entityId: q.vendorId,
      },
    });
  }
}
