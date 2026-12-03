import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { LicensingService } from '../licensing/licensing.service';
import { required } from '../common/utils/input';
import { ISO_42001_CATALOG } from './iso42001.catalog';
import { AI_INVENTORY_ADDON_KEY, parseClassification, systemFields } from './ai-inventory.rules';
import { buildInventoryWorkbook } from './ai-inventory.export';

const CODES = ISO_42001_CATALOG.map((c) => c.controlCode);

const DETAIL = {
  risks: { select: { id: true, title: true, status: true, riskScore: true }, orderBy: { riskScore: 'desc' as const } },
  impactAssessments: { select: { id: true, title: true, status: true, createdAt: true }, orderBy: { createdAt: 'desc' as const } },
};

@Injectable()
export class AiInventoryService {
  constructor(
    private prisma: PrismaService,
    private licensing: LicensingService,
  ) {}

  async features(orgId: string) {
    return { addon: await this.licensing.hasActiveAddon(orgId, AI_INVENTORY_ADDON_KEY) };
  }

  private async assertAddon(orgId: string) {
    if (!(await this.licensing.hasActiveAddon(orgId, AI_INVENTORY_ADDON_KEY))) {
      throw new ForbiddenException('Disponível com o add-on AI Inventory.');
    }
  }

  private async find(orgId: string, id: string) {
    const system = await this.prisma.aiSystem.findFirst({ where: { id, organizationId: orgId }, include: DETAIL });
    if (!system) throw new NotFoundException('Sistema de IA não encontrado.');
    return system;
  }

  /** Reading what is recorded is open to everyone. */
  getSystem(orgId: string, id: string) {
    return this.find(orgId, id);
  }

  async updateSystem(orgId: string, id: string, dto: any) {
    await this.assertAddon(orgId);
    await this.find(orgId, id);
    return this.prisma.aiSystem.update({ where: { id }, data: systemFields(dto, false), include: DETAIL });
  }

  async deleteSystem(orgId: string, id: string) {
    await this.assertAddon(orgId);
    await this.find(orgId, id);
    return this.prisma.aiSystem.delete({ where: { id } });
  }

  /** Retiring keeps the record and its history: it only leaves the inventory in use. */
  async setRetirement(orgId: string, id: string, dto: any) {
    await this.assertAddon(orgId);
    await this.find(orgId, id);
    if (typeof dto?.retired !== 'boolean') throw new BadRequestException('Indique se o sistema é retirado ou reposto.');
    const data = dto.retired
      ? { retiredAt: new Date(), retiredReason: required(dto.reason, 'Motivo', 1000) }
      : { retiredAt: null, retiredReason: null };
    return this.prisma.aiSystem.update({ where: { id }, data, include: DETAIL });
  }

  async classify(orgId: string, userId: string, id: string, dto: any) {
    await this.assertAddon(orgId);
    await this.find(orgId, id);
    const result = parseClassification(dto);
    const user = await this.prisma.user.findFirst({
      where: { id: userId, organizationId: orgId },
      select: { firstName: true, lastName: true },
    });
    return this.prisma.aiSystem.update({
      where: { id },
      data: {
        aiActRiskLevel: result.level,
        classification: {
          ...result,
          assessedAt: new Date().toISOString(),
          assessedBy: user ? `${user.firstName} ${user.lastName}` : null,
        },
      },
      include: DETAIL,
    });
  }

  /** The Annex A controls and clauses of ISO/IEC 42001 and the impact assessments of one system. */
  async setLinks(orgId: string, id: string, dto: any) {
    await this.assertAddon(orgId);
    await this.find(orgId, id);
    const { controlCodes, assessmentIds } = dto ?? {};

    let codes: string[] | undefined;
    if (controlCodes !== undefined) {
      if (!Array.isArray(controlCodes) || controlCodes.some((c) => !CODES.includes(c))) {
        throw new BadRequestException('Controlo da ISO/IEC 42001 desconhecido.');
      }
      codes = CODES.filter((c) => controlCodes.includes(c));
    }

    let ids: string[] | undefined;
    if (assessmentIds !== undefined) {
      if (!Array.isArray(assessmentIds) || assessmentIds.length > 200 || assessmentIds.some((a) => typeof a !== 'string')) {
        throw new BadRequestException('Lista de avaliações inválida.');
      }
      ids = [...new Set<string>(assessmentIds)];
      // only assessments of the organisation that are free or already of this system
      const usable = await this.prisma.aiImpactAssessment.count({
        where: { id: { in: ids }, organizationId: orgId, OR: [{ aiSystemId: null }, { aiSystemId: id }] },
      });
      if (usable !== ids.length) throw new BadRequestException('Há uma avaliação que não pode ser associada a este sistema.');
    }

    await this.prisma.$transaction(async (tx) => {
      if (codes) await tx.aiSystem.update({ where: { id }, data: { iso42001Controls: codes } });
      if (ids) {
        await tx.aiImpactAssessment.updateMany({ where: { organizationId: orgId, aiSystemId: id, id: { notIn: ids } }, data: { aiSystemId: null } });
        await tx.aiImpactAssessment.updateMany({ where: { organizationId: orgId, id: { in: ids } }, data: { aiSystemId: id } });
      }
    });
    return this.find(orgId, id);
  }

  async exportWorkbook(orgId: string) {
    await this.assertAddon(orgId);
    const [organization, systems] = await Promise.all([
      this.prisma.organization.findUnique({ where: { id: orgId }, select: { name: true } }),
      this.prisma.aiSystem.findMany({ where: { organizationId: orgId }, include: DETAIL, orderBy: { name: 'asc' } }),
    ]);
    return buildInventoryWorkbook(organization?.name ?? '', systems);
  }
}
