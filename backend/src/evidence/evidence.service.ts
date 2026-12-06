import { emitDomainEvent } from '../common/events/domain-events';
import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { StorageService } from '../common/storage/storage.service';
import { EvidenceStatus } from '../generated/prisma/client';
import { safeFileName } from '../common/storage/upload-rules';

export const EVIDENCE_FILE_GONE = 'O ficheiro desta evidência já não está disponível.';

/** The stored URL points at the storage server and never leaves the API: files are read through download(). */
const withoutStorageUrl = <T extends { s3Url?: string | null }>({ s3Url, ...evidence }: T) => evidence;

@Injectable()
export class EvidenceService {
  constructor(
    private prisma: PrismaService,
    private storage: StorageService,
  ) {}

  async upload(
    file: Express.Multer.File,
    metadata: {
      title: string;
      description?: string;
      projectId?: string;
      taskId?: string;
      controlId?: string;
      riskId?: string;
      tags?: string[];
      expiresAt?: string;
    },
    uploadedById: string,
    organizationId: string,
  ) {
    if (!file) throw new BadRequestException('No file provided');
    // before the file is stored: a refused upload leaves nothing behind
    const links = await this.ownLinks(metadata, organizationId);

    const { key, size } = await this.storage.uploadFile(
      file.buffer,
      file.originalname,
      file.mimetype,
      `evidence/${organizationId}`,
    );

    const created = await this.prisma.evidence.create({
      data: {
        title: metadata.title,
        description: metadata.description,
        fileName: safeFileName(file.originalname),
        fileSize: size,
        mimeType: file.mimetype,
        s3Key: key,
        uploadedById,
        ...links,
        tags: metadata.tags || [],
        expiresAt: metadata.expiresAt ? new Date(metadata.expiresAt) : null,
        status: EvidenceStatus.PENDING,
      },
      include: {
        uploadedBy: { select: { id: true, firstName: true, lastName: true } },
      },
    });
    return withoutStorageUrl(created);
  }

  /**
   * The records an evidence file is attached to come from the request: each must belong to the caller's organisation,
   * because the auditor portal hands out evidence by the organisation of its project.
   * Controls are the shared framework library (no organisation), so they only have to exist.
   */
  private async ownLinks(
    metadata: { projectId?: string; taskId?: string; controlId?: string; riskId?: string },
    organizationId: string,
  ) {
    // multipart fields can arrive as lists or objects, which Prisma would read as a filter
    const link = async (value: unknown, exists: (id: string) => Promise<unknown>, refusal: () => Error) => {
      if (!value) return null;
      if (typeof value !== 'string' || !(await exists(value))) throw refusal();
      return value;
    };
    const select = { id: true };

    return {
      projectId: await link(
        metadata.projectId,
        (id) => this.prisma.project.findFirst({ where: { id, organizationId }, select }),
        () => new BadRequestException('Projeto inválido'),
      ),
      taskId: await link(
        metadata.taskId,
        (id) => this.prisma.task.findFirst({ where: { id, project: { organizationId } }, select }),
        () => new BadRequestException('Tarefa inválida'),
      ),
      controlId: await link(
        metadata.controlId,
        (id) => this.prisma.control.findUnique({ where: { id }, select }),
        () => new BadRequestException('Controlo inválido'),
      ),
      riskId: await link(
        metadata.riskId,
        (id) => this.prisma.risk.findFirst({ where: { id, organizationId }, select }),
        () => new BadRequestException('Risco inválido'),
      ),
    };
  }

  async findAll(
    organizationId: string,
    projectId?: string,
    taskId?: string,
    status?: EvidenceStatus,
    page = 1,
    limit = 20,
  ) {
    const skip = (page - 1) * limit;
    const where: any = {
      uploadedBy: { organizationId },
      ...(projectId && { projectId }),
      ...(taskId && { taskId }),
      ...(status && { status }),
    };

    const [data, total] = await Promise.all([
      this.prisma.evidence.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          uploadedBy: { select: { id: true, firstName: true, lastName: true } },
          project: { select: { id: true, name: true } },
          task: { select: { id: true, title: true } },
        },
      }),
      this.prisma.evidence.count({ where }),
    ]);

    return { data: data.map(withoutStorageUrl), total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  async findOne(id: string, organizationId: string) {
    const ev = await this.prisma.evidence.findFirst({
      where: { id, uploadedBy: { organizationId } },
      include: {
        uploadedBy: { select: { id: true, firstName: true, lastName: true } },
        project: { select: { id: true, name: true } },
        task: { select: { id: true, title: true } },
        control: { select: { id: true, code: true, title: true } },
      },
    });
    if (!ev) throw new NotFoundException('Evidence not found');

    return withoutStorageUrl(ev);
  }

  async download(id: string, organizationId: string) {
    const ev = await this.prisma.evidence.findFirst({
      where: { id, uploadedBy: { organizationId } },
      select: { s3Key: true, fileName: true },
    });
    if (!ev) throw new NotFoundException('Evidence not found');
    const buffer = await this.storage.readFile(ev.s3Key);
    if (!buffer) throw new NotFoundException(EVIDENCE_FILE_GONE);
    return { buffer, fileName: ev.fileName };
  }

  async updateStatus(id: string, status: EvidenceStatus, organizationId: string) {
    const before = await this.findOne(id, organizationId);
    const updated = await this.prisma.evidence.update({
      where: { id },
      data: { status, reviewedAt: new Date() },
    });
    if (status === EvidenceStatus.APPROVED && before?.status !== EvidenceStatus.APPROVED) {
      emitDomainEvent(organizationId, 'evidence.approved', { id, title: updated?.title, expiresAt: updated?.expiresAt });
    }
    return withoutStorageUrl(updated);
  }

  async bulkUpdateStatus(ids: string[], status: EvidenceStatus, organizationId: string) {
    if (!Array.isArray(ids) || !ids.length || ids.some((id) => typeof id !== 'string')) {
      throw new BadRequestException('Selecione pelo menos uma evidência');
    }
    if (!Object.values(EvidenceStatus).includes(status)) throw new BadRequestException('Estado de evidência inválido');
    const unique = [...new Set(ids)];

    // Verify all belong to this org
    const count = await this.prisma.evidence.count({
      where: { id: { in: unique }, uploadedBy: { organizationId } },
    });
    if (count !== unique.length) throw new NotFoundException('Some evidence records not found');

    const approving = status === EvidenceStatus.APPROVED
      ? await this.prisma.evidence.findMany({
        where: { id: { in: unique }, uploadedBy: { organizationId }, status: { not: EvidenceStatus.APPROVED } },
        select: { id: true, title: true, expiresAt: true },
      })
      : [];
    await this.prisma.evidence.updateMany({
      where: { id: { in: unique }, uploadedBy: { organizationId } },
      data: { status, reviewedAt: new Date() },
    });
    for (const evidence of approving ?? []) emitDomainEvent(organizationId, 'evidence.approved', evidence);
    return { updated: unique.length, status };
  }

  async getGapAnalysis(organizationId: string, frameworkId: string) {
    const controls = await this.prisma.control.findMany({
      where: { frameworkId },
      include: {
        evidences: {
          where: {
            uploadedBy: { organizationId },
            status: EvidenceStatus.APPROVED,
          },
          select: { id: true },
        },
      },
    });

    const total = controls.length;
    const covered = controls.filter(c => c.evidences.length > 0).length;
    const gap = total - covered;

    return {
      total,
      covered,
      gap,
      coveragePercentage: total > 0 ? Math.round((covered / total) * 100) : 0,
      controls: controls.map(c => ({
        id: c.id,
        code: c.code,
        title: c.title,
        hasCoverage: c.evidences.length > 0,
        evidenceCount: c.evidences.length,
      })),
    };
  }
}
