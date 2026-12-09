import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { date, intBetween, oneOf, required, text, textList } from '../common/utils/input';

export const BCP_PLAN_STATUSES = ['DRAFT', 'APPROVED', 'ACTIVE', 'OBSOLETE'] as const;
export const BCP_TEST_TYPES = ['TABLETOP', 'WALKTHROUGH', 'SIMULATION', 'FULL_TEST', 'DR_TEST'] as const;
export const BCP_TEST_RESULTS = ['PASSED', 'PARTIAL', 'FAILED'] as const;
export const BCP_ASSET_TYPES = ['SYSTEM', 'APPLICATION', 'DATA', 'PERSONNEL', 'FACILITY', 'SUPPLIER'] as const;
export const BCP_CRITICALITIES = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'] as const;
const MAX_MINUTES = 10_000_000;

const optInt = (v: unknown, label: string): number | null =>
  v === undefined || v === null || v === '' ? null : intBetween(v, 0, MAX_MINUTES, label);

/** Only these fields of a plan can be written; ownerId, organizationId, approval and test dates cannot. */
function planFields(dto: any, isCreate: boolean) {
  const data: any = {};
  if (isCreate || dto?.name !== undefined) data.name = required(dto?.name, 'Nome', 300);
  if (dto?.scope !== undefined) data.scope = text(dto.scope);
  if (dto?.version !== undefined) data.version = text(dto.version, 50) ?? '1.0';
  if (dto?.status !== undefined) data.status = oneOf(dto.status, BCP_PLAN_STATUSES, 'Estado');
  if (dto?.rtoTarget !== undefined) data.rtoTarget = optInt(dto.rtoTarget, 'RTO alvo');
  if (dto?.rpoTarget !== undefined) data.rpoTarget = optInt(dto.rpoTarget, 'RPO alvo');
  if (dto?.nextTestAt !== undefined) data.nextTestAt = date(dto.nextTestAt, 'Data do próximo teste');
  return data;
}

function assetFields(dto: any, isCreate: boolean) {
  const data: any = {};
  if (isCreate || dto?.assetName !== undefined) data.assetName = required(dto?.assetName, 'Nome do ativo', 300);
  if (isCreate || dto?.assetType !== undefined) data.assetType = oneOf(dto?.assetType, BCP_ASSET_TYPES, 'Tipo de ativo');
  if (isCreate || dto?.criticality !== undefined) data.criticality = oneOf(dto?.criticality, BCP_CRITICALITIES, 'Criticidade');
  if (dto?.rtoRequired !== undefined) data.rtoRequired = optInt(dto.rtoRequired, 'RTO requerido');
  if (dto?.rpoRequired !== undefined) data.rpoRequired = optInt(dto.rpoRequired, 'RPO requerido');
  if (dto?.recoveryOwner !== undefined) data.recoveryOwner = text(dto.recoveryOwner, 300);
  if (dto?.recoverySteps !== undefined) data.recoverySteps = text(dto.recoverySteps);
  if (dto?.dependencies !== undefined) data.dependencies = dto.dependencies === null ? [] : textList(dto.dependencies, 'Dependências', 50, 300);
  return data;
}

function testFields(dto: any, isCreate: boolean) {
  const data: any = {};
  if (isCreate || dto?.testType !== undefined) data.testType = oneOf(dto?.testType, BCP_TEST_TYPES, 'Tipo de teste');
  if (isCreate || dto?.result !== undefined) data.result = oneOf(dto?.result, BCP_TEST_RESULTS, 'Resultado');
  if (dto?.testedAt !== undefined && dto.testedAt !== null && dto.testedAt !== '') data.testedAt = date(dto.testedAt, 'Data do teste');
  if (dto?.rtoActual !== undefined) data.rtoActual = optInt(dto.rtoActual, 'RTO real');
  if (dto?.rpoActual !== undefined) data.rpoActual = optInt(dto.rpoActual, 'RPO real');
  if (dto?.findings !== undefined) data.findings = text(dto.findings);
  if (dto?.correctiveActions !== undefined) data.correctiveActions = text(dto.correctiveActions);
  return data;
}

@Injectable()
export class BusinessContinuityService {
  constructor(private prisma: PrismaService) {}

  // ── Dashboard ─────────────────────────────────────────────────

  async getDashboard(organizationId: string) {
    const now = new Date();
    const [plans, recentTests] = await Promise.all([
      this.prisma.bcpPlan.findMany({
        where: { organizationId },
        select: { id: true, status: true, lastTestedAt: true, nextTestAt: true },
      }),
      this.prisma.bcpTest.findMany({
        where: { plan: { organizationId } },
        orderBy: { testedAt: 'desc' },
        take: 5,
        include: { plan: { select: { id: true, name: true } } },
      }),
    ]);

    const totalPlans = plans.length;
    const activePlans = plans.filter(p => p.status === 'ACTIVE').length;
    const lastTestDate = recentTests[0]?.testedAt ?? null;
    // a plan that is no longer in use has no test to do
    const overduePlans = plans.filter(p => p.status !== 'OBSOLETE' && p.nextTestAt && new Date(p.nextTestAt) < now).length;

    return { totalPlans, activePlans, lastTestDate, overduePlans, recentTests };
  }

  // ── Plans ─────────────────────────────────────────────────────

  async listPlans(organizationId: string) {
    return this.prisma.bcpPlan.findMany({
      where: { organizationId },
      orderBy: { updatedAt: 'desc' },
      include: {
        assets: true,
        tests: { orderBy: { testedAt: 'desc' }, take: 3 },
      },
    });
  }

  async createPlan(organizationId: string, dto: any, ownerId: string) {
    return this.prisma.bcpPlan.create({
      data: { ...planFields(dto, true), organizationId, ownerId },
      include: {
        assets: true,
        tests: { orderBy: { testedAt: 'desc' }, take: 3 },
      },
    });
  }

  async getPlan(id: string, organizationId: string) {
    const plan = await this.prisma.bcpPlan.findFirst({
      where: { id, organizationId },
      include: {
        assets: true,
        tests: { orderBy: { testedAt: 'desc' } },
      },
    });
    if (!plan) throw new NotFoundException('BCP Plan not found');
    return plan;
  }

  async updatePlan(id: string, organizationId: string, dto: any) {
    const plan = await this.prisma.bcpPlan.findFirst({ where: { id, organizationId } });
    if (!plan) throw new NotFoundException('BCP Plan not found');
    return this.prisma.bcpPlan.update({
      where: { id },
      data: planFields(dto, false),
      include: {
        assets: true,
        tests: { orderBy: { testedAt: 'desc' }, take: 3 },
      },
    });
  }

  // ── Assets ────────────────────────────────────────────────────

  /** Plans are the tenant boundary for assets and tests: always verify the plan belongs to the org. */
  private async assertPlan(planId: string, organizationId: string) {
    const plan = await this.prisma.bcpPlan.findFirst({ where: { id: planId, organizationId } });
    if (!plan) throw new NotFoundException('BCP Plan not found');
    return plan;
  }

  async addAsset(planId: string, organizationId: string, dto: any) {
    await this.assertPlan(planId, organizationId);
    return this.prisma.bcpAsset.create({ data: { ...assetFields(dto, true), planId } });
  }

  async updateAsset(assetId: string, planId: string, organizationId: string, dto: any) {
    await this.assertPlan(planId, organizationId);
    const asset = await this.prisma.bcpAsset.findFirst({ where: { id: assetId, planId } });
    if (!asset) throw new NotFoundException('BCP Asset not found');
    return this.prisma.bcpAsset.update({ where: { id: assetId }, data: assetFields(dto, false) });
  }

  async removeAsset(assetId: string, planId: string, organizationId: string) {
    await this.assertPlan(planId, organizationId);
    const asset = await this.prisma.bcpAsset.findFirst({ where: { id: assetId, planId } });
    if (!asset) throw new NotFoundException('BCP Asset not found');
    return this.prisma.bcpAsset.delete({ where: { id: assetId } });
  }

  // ── Tests ─────────────────────────────────────────────────────

  async listTests(organizationId: string) {
    return this.prisma.bcpTest.findMany({
      where: { organizationId },
      orderBy: { testedAt: 'desc' },
      include: { plan: { select: { id: true, name: true, rtoTarget: true, rpoTarget: true } } },
    });
  }

  async addTest(planId: string, organizationId: string, dto: any, conductedBy: string) {
    await this.assertPlan(planId, organizationId);
    const fields = testFields(dto, true);
    const [test] = await this.prisma.$transaction([
      this.prisma.bcpTest.create({
        data: {
          ...fields,
          planId,
          organizationId,
          conductedBy,
          testedAt: fields.testedAt ?? new Date(),
        },
      }),
    ]);
    await this.refreshLastTested(planId);
    return test;
  }

  async updateTest(testId: string, planId: string, organizationId: string, dto: any) {
    await this.assertPlan(planId, organizationId);
    const test = await this.prisma.bcpTest.findFirst({ where: { id: testId, planId, organizationId } });
    if (!test) throw new NotFoundException('BCP Test not found');
    const updated = await this.prisma.bcpTest.update({ where: { id: testId }, data: testFields(dto, false) });
    await this.refreshLastTested(planId);
    return updated;
  }

  async removeTest(testId: string, planId: string, organizationId: string) {
    await this.assertPlan(planId, organizationId);
    const test = await this.prisma.bcpTest.findFirst({ where: { id: testId, planId, organizationId } });
    if (!test) throw new NotFoundException('BCP Test not found');
    const removed = await this.prisma.bcpTest.delete({ where: { id: testId } });
    await this.refreshLastTested(planId);
    return removed;
  }

  /** The plan's last test date is the date of its most recent test (a test recorded late must not move it forward). */
  private async refreshLastTested(planId: string) {
    const latest = await this.prisma.bcpTest.findFirst({ where: { planId }, orderBy: { testedAt: 'desc' }, select: { testedAt: true } });
    await this.prisma.bcpPlan.update({ where: { id: planId }, data: { lastTestedAt: latest?.testedAt ?? null } });
  }
}
