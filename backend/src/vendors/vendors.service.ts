import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { VendorStatus, VendorRiskLevel } from '../generated/prisma/client';
import { boolStrict, date, intBetween, oneOf, required, text } from '../common/utils/input';
import { StorageService } from '../common/storage/storage.service';
import { riskLevelFor } from '../vendor-questionnaire/scoring';
import { addMonths, afterAssessment, REVIEW_INTERVALS } from './review-schedule';
import { assertVendorAddon, hasVendorAddon } from './vendor-addon';
import { LicensingService } from '../licensing/licensing.service';

const VENDOR_STATUSES = ['ACTIVE', 'INACTIVE', 'UNDER_REVIEW', 'TERMINATED'] as const;
const VENDOR_RISK_LEVELS = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const;
const EMAIL_RE = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]+$/;

@Injectable()
export class VendorsService {
  constructor(
    private prisma: PrismaService,
    private storage: StorageService,
    private licensing: LicensingService,
  ) {}

  // The editable fields of a vendor. The score and the date of the last assessment come from assessments.
  private vendorChanges(dto: any, creating: boolean) {
    const data: any = {};
    if (creating || dto?.name !== undefined) data.name = required(dto?.name, 'Nome', 200);
    if (dto?.category !== undefined) {
      const category = text(dto.category, 100);
      if (category) data.category = category; // non-null column with a default
    }
    if (dto?.contactName !== undefined) data.contactName = text(dto.contactName, 200);
    if (dto?.contactEmail !== undefined) {
      const email = text(dto.contactEmail, 254);
      if (email && !EMAIL_RE.test(email)) throw new BadRequestException('Email de contacto inválido');
      data.contactEmail = email;
    }
    if (dto?.website !== undefined) data.website = text(dto.website, 500);
    if (dto?.countries !== undefined) data.countries = text(dto.countries, 200);
    if (dto?.status !== undefined) data.status = oneOf(dto.status, VENDOR_STATUSES, 'Estado');
    if (dto?.riskLevel !== undefined) data.riskLevel = oneOf(dto.riskLevel, VENDOR_RISK_LEVELS, 'Nível de risco');
    if (dto?.contractStart !== undefined) data.contractStart = date(dto.contractStart, 'Início do contrato');
    if (dto?.contractEnd !== undefined) data.contractEnd = date(dto.contractEnd, 'Fim do contrato');
    if (dto?.dataProcessor !== undefined) data.dataProcessor = boolStrict(dto.dataProcessor, 'dataProcessor');
    if (dto?.dataShared !== undefined) data.dataShared = text(dto.dataShared, 500);
    if (dto?.notes !== undefined) data.notes = text(dto.notes, 4000);
    if (dto?.reviewIntervalMonths !== undefined) {
      const raw = dto.reviewIntervalMonths;
      const months = raw === null || raw === '' ? null : Number(raw);
      if (months !== null && !(REVIEW_INTERVALS as readonly number[]).includes(months)) {
        throw new BadRequestException(`Periodicidade inválida. Permitidas (meses): ${REVIEW_INTERVALS.join(', ')}`);
      }
      data.reviewIntervalMonths = months;
    }
    return data;
  }

  private assessmentScore(v: unknown) {
    return intBetween(v, 0, 100, 'Pontuação');
  }

  // ── Dashboard ─────────────────────────────────────────────────

  async getDashboard(organizationId: string) {
    const [byStatus, byRisk, byCategory, total, expiring, dataProcessors, reviewsDue] = await Promise.all([
      this.prisma.vendor.groupBy({ by: ['status'], where: { organizationId }, _count: true }),
      this.prisma.vendor.groupBy({ by: ['riskLevel'], where: { organizationId }, _count: true }),
      this.prisma.vendor.groupBy({ by: ['category'], where: { organizationId }, _count: true }),
      this.prisma.vendor.count({ where: { organizationId } }),
      this.prisma.vendor.count({
        where: {
          organizationId,
          status: VendorStatus.ACTIVE,
          contractEnd: { lte: new Date(Date.now() + 60 * 24 * 60 * 60 * 1000) }, // 60 days
        },
      }),
      this.prisma.vendor.count({ where: { organizationId, dataProcessor: true } }),
      this.prisma.vendor.count({
        where: {
          organizationId,
          status: { notIn: [VendorStatus.INACTIVE, VendorStatus.TERMINATED] },
          nextReviewAt: { lte: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000) },
        },
      }),
    ]);

    return {
      total,
      active: byStatus.find(s => s.status === 'ACTIVE')?._count ?? 0,
      highRisk: (byRisk.find(r => r.riskLevel === 'HIGH')?._count ?? 0) +
                (byRisk.find(r => r.riskLevel === 'CRITICAL')?._count ?? 0),
      expiring,
      dataProcessors,
      // without the add-on no reminders are sent, so nothing is presented as due
      reviewsDue: (await hasVendorAddon(this.licensing, organizationId)) ? reviewsDue : 0,
      byStatus: byStatus.reduce((a, s) => ({ ...a, [s.status]: s._count }), {}),
      byRisk: byRisk.reduce((a, r) => ({ ...a, [r.riskLevel]: r._count }), {}),
      byCategory: byCategory.reduce((a, c) => ({ ...a, [c.category]: c._count }), {}),
    };
  }

  // ── CRUD ──────────────────────────────────────────────────────

  async create(organizationId: string, data: any) {
    const changes = this.vendorChanges(data, true);
    if (changes.reviewIntervalMonths) {
      await assertVendorAddon(this.licensing, organizationId);
      changes.nextReviewAt = addMonths(new Date(), changes.reviewIntervalMonths);
    }
    return this.prisma.vendor.create({
      data: { ...changes, organizationId },
      include: { _count: { select: { assessments: true } } },
    });
  }

  // The filters come from the query string: only simple values are read, a bad one is a 400, never a database error.
  async findAll(organizationId: string, params: Record<string, unknown> = {}) {
    const given = (v: unknown) => v !== undefined && v !== null && v !== '';
    const flag = (v: unknown, label: string) => given(v) && boolStrict(v, label);
    const status = given(params?.status) ? oneOf(params.status, VENDOR_STATUSES, 'Estado') : undefined;
    const riskLevel = given(params?.riskLevel) ? oneOf(params.riskLevel, VENDOR_RISK_LEVELS, 'Nível de risco') : undefined;
    if (given(params?.category) && typeof params.category !== 'string') throw new BadRequestException('Categoria inválida');
    const category = given(params?.category) ? text(params.category, 100) : undefined;
    const dataProcessor = flag(params?.dataProcessor, 'Subcontratante (art. 28.º)');
    const unassessed = flag(params?.unassessed, 'Por avaliar');
    const take = given(params?.limit) ? intBetween(params.limit, 1, 200, 'Limite') : 50;
    const page = given(params?.page) ? intBetween(params.page, 1, 100_000, 'Página') : 1;
    const skip = (page - 1) * take;

    const where: any = {
      organizationId,
      ...(status && { status }),
      ...(riskLevel && { riskLevel }),
      ...(category && { category }),
      ...(dataProcessor && { dataProcessor: true }),
      ...(unassessed && { riskScore: null }),
    };

    const [total, items] = await Promise.all([
      this.prisma.vendor.count({ where }),
      this.prisma.vendor.findMany({
        where,
        orderBy: [{ riskLevel: 'desc' }, { name: 'asc' }],
        include: {
          _count: { select: { assessments: true } },
          assessments: { orderBy: { createdAt: 'desc' }, take: 1 },
        },
        take,
        skip,
      }),
    ]);

    return { items, total, page, limit: take };
  }

  // ── CSV Export ────────────────────────────────────────────────

  async exportCsv(organizationId: string): Promise<string> {
    const vendors = await this.prisma.vendor.findMany({
      where: { organizationId },
      orderBy: [{ riskLevel: 'desc' }, { name: 'asc' }],
      include: { assessments: { orderBy: { createdAt: 'desc' }, take: 1 } },
    });

    const headers = [
      'Name', 'Category', 'Status', 'Risk Level', 'Risk Score',
      'Data Processor (Art.28)', 'Data Shared', 'Countries',
      'Contact Name', 'Contact Email', 'Website',
      'Contract Start', 'Contract End', 'Last Assessed', 'Assessments',
    ];

    const rows = vendors.map(v => [
      v.name,
      v.category,
      v.status,
      v.riskLevel ?? '',
      v.riskScore != null ? String(v.riskScore) : '',
      v.dataProcessor ? 'Yes' : 'No',
      v.dataShared ?? '',
      v.countries ?? '',
      v.contactName ?? '',
      v.contactEmail ?? '',
      v.website ?? '',
      v.contractStart ? v.contractStart.toISOString().slice(0, 10) : '',
      v.contractEnd   ? v.contractEnd.toISOString().slice(0, 10)   : '',
      v.lastAssessedAt ? v.lastAssessedAt.toISOString().slice(0, 10) : '',
      String((v as any)._count?.assessments ?? 0),
    ]);

    const escape = (s: string) => `"${s.replace(/"/g, '""')}"`;
    const lines  = [headers, ...rows].map(r => r.map(escape).join(','));
    return '﻿' + lines.join('\r\n');
  }

  async findOne(id: string, organizationId: string) {
    const vendor = await this.prisma.vendor.findFirst({
      where: { id, organizationId },
      include: {
        assessments: {
          orderBy: { createdAt: 'desc' },
          include: { assessedBy: { select: { id: true, firstName: true, lastName: true } } },
        },
      },
    });
    if (!vendor) throw new NotFoundException('Vendor not found');
    return vendor;
  }

  async update(id: string, organizationId: string, data: any) {
    const vendor = await this.prisma.vendor.findFirst({ where: { id, organizationId } });
    if (!vendor) throw new NotFoundException('Vendor not found');
    const changes = this.vendorChanges(data, false);
    // A new periodicity counts from the last assessment (or from now if there is none yet).
    if (changes.reviewIntervalMonths !== undefined && changes.reviewIntervalMonths !== (vendor.reviewIntervalMonths ?? null)) {
      // switching it off, or saving the form with the value already there, needs no add-on
      if (changes.reviewIntervalMonths) await assertVendorAddon(this.licensing, organizationId);
      changes.nextReviewAt = changes.reviewIntervalMonths
        ? addMonths(vendor.lastAssessedAt ?? new Date(), changes.reviewIntervalMonths)
        : null;
      changes.reviewRemindedAt = null;
    }
    return this.prisma.vendor.update({
      where: { id },
      data: changes,
      include: { _count: { select: { assessments: true } } },
    });
  }

  async remove(id: string, organizationId: string) {
    const vendor = await this.prisma.vendor.findFirst({ where: { id, organizationId } });
    if (!vendor) throw new NotFoundException('Vendor not found');
    const files = await (this.prisma as any).vendorQuestionnaireAttachment.findMany({
      where: { questionnaire: { vendorId: id } },
      select: { storageKey: true },
    });
    const deleted = await this.prisma.vendor.delete({ where: { id } });
    // The rows go with the vendor (cascade); the stored files have to be removed here.
    await Promise.all(files.map((f: any) => this.storage.deleteFile(f.storageKey).catch(() => undefined)));
    return deleted;
  }

  // ── Assessments ───────────────────────────────────────────────

  async addAssessment(vendorId: string, organizationId: string, assessedById: string, body: any) {
    const vendor = await this.prisma.vendor.findFirst({ where: { id: vendorId, organizationId } });
    if (!vendor) throw new NotFoundException('Vendor not found');

    const data = { score: this.assessmentScore(body?.score), findings: text(body?.findings, 4000) ?? undefined };
    const riskLevel = riskLevelFor(data.score) as VendorRiskLevel;

    const [assessment] = await Promise.all([
      this.prisma.vendorAssessment.create({
        data: { vendorId, assessedById, score: data.score, riskLevel, findings: data.findings },
        include: { assessedBy: { select: { id: true, firstName: true, lastName: true } } },
      }),
      this.prisma.vendor.update({
        where: { id: vendorId },
        data: { riskScore: data.score, riskLevel, lastAssessedAt: new Date(), ...afterAssessment(vendor) },
      }),
    ]);

    return assessment;
  }

  // ── Assessment CRUD (tab) ─────────────────────────────────────

  async listAllAssessments(organizationId: string) {
    return this.prisma.vendorAssessment.findMany({
      where: { vendor: { organizationId } },
      orderBy: { createdAt: 'desc' },
      include: {
        vendor: { select: { id: true, name: true } },
        assessedBy: { select: { id: true, firstName: true, lastName: true } },
      },
    });
  }

  async createAssessment(organizationId: string, assessedById: string, body: any) {
    const vendorId = text(body?.vendorId, 100);
    const vendor = vendorId ? await this.prisma.vendor.findFirst({ where: { id: vendorId, organizationId } }) : null;
    if (!vendor) throw new NotFoundException('Vendor not found');

    const data = {
      vendorId: vendor.id,
      score: this.assessmentScore(body?.score),
      riskLevel: body?.riskLevel ? oneOf(body.riskLevel, VENDOR_RISK_LEVELS, 'Nível de risco') as VendorRiskLevel : undefined,
      findings: text(body?.findings, 4000) ?? undefined,
    };

    const riskLevel = data.riskLevel ?? (riskLevelFor(data.score) as VendorRiskLevel);

    const [assessment] = await Promise.all([
      this.prisma.vendorAssessment.create({
        data: { vendorId: data.vendorId, assessedById, score: data.score, riskLevel, findings: data.findings },
        include: {
          vendor: { select: { id: true, name: true } },
          assessedBy: { select: { id: true, firstName: true, lastName: true } },
        },
      }),
      this.prisma.vendor.update({
        where: { id: data.vendorId },
        data: { riskScore: data.score, riskLevel, lastAssessedAt: new Date(), ...afterAssessment(vendor) },
      }),
    ]);

    return assessment;
  }

  async updateAssessment(id: string, organizationId: string, body: any) {
    const existing = await this.prisma.vendorAssessment.findFirst({
      where: { id, vendor: { organizationId } },
    });
    if (!existing) throw new NotFoundException('Assessment not found');

    // Editable: score, riskLevel and findings.
    const data = {
      score: body?.score !== undefined && body?.score !== null ? this.assessmentScore(body.score) : undefined,
      riskLevel: body?.riskLevel ? oneOf(body.riskLevel, VENDOR_RISK_LEVELS, 'Nível de risco') as VendorRiskLevel : undefined,
      findings: body?.findings !== undefined ? text(body.findings, 4000) : undefined,
    };

    const score = data.score ?? existing.score;
    const riskLevel = data.riskLevel ?? (riskLevelFor(score) as VendorRiskLevel);

    return this.prisma.vendorAssessment.update({
      where: { id },
      data: { score, riskLevel, findings: data.findings },
      include: {
        vendor: { select: { id: true, name: true } },
        assessedBy: { select: { id: true, firstName: true, lastName: true } },
      },
    });
  }
}
