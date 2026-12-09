import { emitDomainEvent } from '../common/events/domain-events';
import { BadRequestException, Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { CreatePolicyDto } from './dto/create-policy.dto';
import { PolicyCategory, PolicyStatus } from '../generated/prisma/client';
import { PolicyAttachmentsService } from './policy-attachments.service';
import { date, oneOf, required, text, textList } from '../common/utils/input';
import { writeVersion } from '../common/utils/reference';

const POLICY_CATEGORIES = Object.values(PolicyCategory) as readonly PolicyCategory[];
const POLICY_STATUSES = Object.values(PolicyStatus) as readonly PolicyStatus[];
/** A filter in the query string: empty means "all"; anything that is not a valid value is a 400, never a database error. */
const filterOf = <T extends string>(v: unknown, allowed: readonly T[], label: string): T | undefined =>
  v === undefined || v === null || v === '' ? undefined : oneOf(v, allowed, label);

@Injectable()
export class PoliciesService {
  constructor(
    private prisma: PrismaService,
    private attachments: PolicyAttachmentsService,
  ) {}

  // ── Create ────────────────────────────────────────────────────

  // Only these fields can be set from a request. status / version / ownerId / approverId / approvedAt belong to the
  // workflow (submit / approve / archive / revert, attachments) and organizationId to the session: never from the body.
  private async policyChanges(dto: any, creating: boolean) {
    const data: any = {};
    if (creating || dto?.title !== undefined) data.title = required(dto?.title, 'Título', 300);
    // Stored as typed: the page resends it on every edit and a changed value starts a new version.
    if (creating || dto?.content !== undefined) {
      required(dto?.content, 'Conteúdo', 200000);
      data.content = String(dto.content);
    }
    if (dto?.description !== undefined) data.description = text(dto.description);
    if (dto?.category !== undefined) data.category = oneOf(dto.category, POLICY_CATEGORIES, 'Categoria');
    if (dto?.effectiveDate !== undefined) data.effectiveDate = date(dto.effectiveDate, 'Data de entrada em vigor');
    if (dto?.reviewDate !== undefined) data.reviewDate = date(dto.reviewDate, 'Data de revisão');
    if (dto?.expiresAt !== undefined) data.expiresAt = date(dto.expiresAt, 'Data de expiração');
    if (dto?.tags !== undefined) data.tags = textList(dto.tags, 'Tags', 50, 100);
    if (dto?.frameworkId !== undefined) {
      const frameworkId = text(dto.frameworkId, 100);
      if (frameworkId) {
        const framework = await this.prisma.framework.findUnique({ where: { id: frameworkId }, select: { id: true } });
        if (!framework) throw new BadRequestException('Framework inválida');
      }
      data.frameworkId = frameworkId;
    }
    return data;
  }

  async create(dto: CreatePolicyDto, ownerId: string, organizationId: string) {
    const changes = await this.policyChanges(dto, true);
    const policy = await this.prisma.policy.create({
      data: {
        ...changes,
        ownerId,
        organizationId,
        version: '1.0',
        status: PolicyStatus.DRAFT,
      },
      include: this.defaultInclude(),
    });

    // Save first version snapshot
    await this.prisma.policyVersion.create({
      data: {
        policyId: policy.id,
        version: '1.0',
        content: changes.content,
        changedById: ownerId,
        changeNote: 'Versão inicial',
      },
    });

    return policy;
  }

  // ── Read ─────────────────────────────────────────────────────

  async findAll(organizationId: string, status?: unknown, category?: unknown) {
    const wantedStatus = filterOf(status, POLICY_STATUSES, 'Estado');
    const wantedCategory = filterOf(category, POLICY_CATEGORIES, 'Categoria');
    return this.prisma.policy.findMany({
      where: {
        organizationId,
        ...(wantedStatus && { status: wantedStatus }),
        ...(wantedCategory && { category: wantedCategory }),
      },
      orderBy: [{ status: 'asc' }, { updatedAt: 'desc' }],
      include: {
        owner: { select: { id: true, firstName: true, lastName: true } },
        approver: { select: { id: true, firstName: true, lastName: true } },
        framework: { select: { id: true, name: true, code: true } },
        _count: { select: { acknowledgments: true, versions: true, attachments: true } },
      },
    });
  }

  async findOne(id: string, organizationId: string) {
    const policy = await this.prisma.policy.findFirst({
      where: { id, organizationId },
      include: {
        ...this.defaultInclude(),
        versions: { orderBy: { createdAt: 'desc' }, include: { changedBy: { select: { id: true, firstName: true, lastName: true } } } },
        acknowledgments: { include: { user: { select: { id: true, firstName: true, lastName: true } } } },
        attachments: {
          orderBy: { createdAt: 'asc' },
          include: {
            versions: {
              orderBy: { createdAt: 'desc' },
              include: { uploadedBy: { select: { id: true, firstName: true, lastName: true } } },
            },
          },
        },
      },
    });
    if (!policy) throw new NotFoundException('Policy not found');
    return policy;
  }

  // ── Update ────────────────────────────────────────────────────

  async update(id: string, organizationId: string, data: Partial<CreatePolicyDto> & { changeNote?: string }, userId: string) {
    const policy = await this.prisma.policy.findFirst({ where: { id, organizationId } });
    if (!policy) throw new NotFoundException('Policy not found');

    const policyData = await this.policyChanges(data, false);
    const changeNote = text(data?.changeNote, 500);

    // A new text or a new title is a new version: bump it and keep a snapshot. A browser sends the text back
    // with its own line endings.
    const lines = (v: string) => v.split('\r\n').join('\n').split('\r').join('\n');
    const contentChanged = !!policyData.content && lines(policyData.content) !== lines(policy.content);
    const titleChanged = policyData.title !== undefined && policyData.title !== policy.title;
    // The approval (or the review under way) was of the previous document: same rule as for the attached files.
    const approved = policy.status === PolicyStatus.APPROVED || policy.status === PolicyStatus.IN_REVIEW;
    const backToDraft = approved && (contentChanged || titleChanged);
    // A draft can be renamed freely; a new title only becomes a version of its own when it withdraws an approval.
    const newVersionNeeded = contentChanged || backToDraft;
    let newVersion = policy.version;
    if (newVersionNeeded) {
      const parts = policy.version.split('.');
      const minor = parseInt(parts[1] ?? '0') + 1;
      newVersion = `${parts[0]}.${minor}`;

      await writeVersion(
        newVersion,
        async (version) => {
          newVersion = version;
          const note = changeNote || (contentChanged ? `Atualizado para v${version}` : `Título alterado em v${version}`);
          await this.prisma.policyVersion.create({
            data: {
              policyId: id,
              version,
              content: policyData.content ?? policy.content,
              changedById: userId,
              // the history says that the approval was withdrawn, and by which edit
              changeNote: backToDraft ? `${note} (voltou a rascunho: exige nova aprovação)` : note,
            },
          });
        },
        async () =>
          (await this.prisma.policyVersion.findMany({ where: { policyId: id }, select: { version: true } }))
            .map((v) => v.version),
      );
    }

    return this.prisma.policy.update({
      where: { id },
      data: {
        ...policyData,
        version: newVersion,
        ...(backToDraft && { status: PolicyStatus.DRAFT, approverId: null, approvedAt: null }),
      },
      include: this.defaultInclude(),
    });
  }

  // ── Workflow actions ──────────────────────────────────────────

  async submitForReview(id: string, organizationId: string) {
    return this.changeStatus(id, organizationId, PolicyStatus.IN_REVIEW, PolicyStatus.DRAFT);
  }

  async approve(id: string, organizationId: string, approverId: string) {
    const policy = await this.prisma.policy.findFirst({ where: { id, organizationId } });
    if (!policy) throw new NotFoundException('Policy not found');
    if (policy.status !== PolicyStatus.IN_REVIEW) {
      throw new ForbiddenException('Policy must be IN_REVIEW to approve');
    }
    if (policy.ownerId === approverId) {
      throw new ForbiddenException('O criador da política não pode aprovar a sua própria política (separação de funções)');
    }
    // Same principle for the attached files: whoever uploaded the latest file
    // version cannot be the one approving it.
    if ((await this.attachments.lastUploaderId(id)) === approverId) {
      throw new ForbiddenException('Quem carregou o último anexo não pode aprovar a política (separação de funções)');
    }
    const approved = await this.prisma.policy.update({
      where: { id },
      data: { status: PolicyStatus.APPROVED, approverId, approvedAt: new Date() },
      include: this.defaultInclude(),
    });
    emitDomainEvent(organizationId, 'policy.approved', { id, title: policy.title, version: policy.version });
    return approved;
  }

  async archive(id: string, organizationId: string) {
    return this.changeStatus(id, organizationId, PolicyStatus.ARCHIVED);
  }

  async revertToDraft(id: string, organizationId: string) {
    return this.changeStatus(id, organizationId, PolicyStatus.DRAFT);
  }

  private async changeStatus(id: string, organizationId: string, status: PolicyStatus, from?: PolicyStatus) {
    const policy = await this.prisma.policy.findFirst({ where: { id, organizationId } });
    if (!policy) throw new NotFoundException('Policy not found');
    if (from && policy.status !== from) {
      throw new BadRequestException('Só um rascunho pode ser enviado para revisão');
    }
    return this.prisma.policy.update({
      where: { id },
      // A draft has no approver: the same as when its text or files change.
      data: { status, ...(status === PolicyStatus.DRAFT && { approverId: null, approvedAt: null }) },
      include: this.defaultInclude(),
    });
  }

  // ── Acknowledgment ────────────────────────────────────────────

  async acknowledge(policyId: string, organizationId: string, userId: string, ipAddress?: string) {
    const policy = await this.prisma.policy.findFirst({ where: { id: policyId, organizationId } });
    if (!policy) throw new NotFoundException('Policy not found');

    return this.prisma.policyAcknowledgment.upsert({
      where: { policyId_userId: { policyId, userId } },
      create: { policyId, userId, policyVersion: policy.version, ipAddress, acknowledgedAt: new Date() },
      update: { policyVersion: policy.version, ipAddress, acknowledgedAt: new Date() },
    });
  }

  async getAcknowledgmentStatus(policyId: string, organizationId: string) {
    const policy = await this.prisma.policy.findFirst({ where: { id: policyId, organizationId } });
    if (!policy) throw new NotFoundException('Policy not found');

    const [total, acknowledged] = await Promise.all([
      this.prisma.user.count({ where: { organizationId } }),
      this.prisma.policyAcknowledgment.count({ where: { policyId } }),
    ]);

    return { total, acknowledged, pending: total - acknowledged, rate: total > 0 ? Math.round((acknowledged / total) * 100) : 0 };
  }

  // ── Delete ────────────────────────────────────────────────────

  async remove(id: string, organizationId: string) {
    const policy = await this.prisma.policy.findFirst({ where: { id, organizationId } });
    if (!policy) throw new NotFoundException('Policy not found');
    await this.attachments.deleteAllFilesOfPolicy(id);
    return this.prisma.policy.delete({ where: { id } });
  }

  // ── Stats ─────────────────────────────────────────────────────

  async getStats(organizationId: string) {
    const [total, byStatus, expiringSoon] = await Promise.all([
      this.prisma.policy.count({ where: { organizationId } }),
      this.prisma.policy.groupBy({ by: ['status'], where: { organizationId }, _count: true }),
      this.prisma.policy.count({
        where: {
          organizationId,
          reviewDate: { lte: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000) },
          status: PolicyStatus.APPROVED,
        },
      }),
    ]);
    return {
      total,
      byStatus: byStatus.reduce((acc, s) => ({ ...acc, [s.status]: s._count }), {}),
      expiringSoon,
    };
  }

  private defaultInclude() {
    return {
      owner: { select: { id: true, firstName: true, lastName: true } },
      approver: { select: { id: true, firstName: true, lastName: true } },
      framework: { select: { id: true, name: true, code: true } },
      _count: { select: { acknowledgments: true, versions: true, attachments: true } },
    };
  }
}
