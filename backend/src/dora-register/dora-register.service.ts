import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { Prisma } from '../generated/prisma/client';
import { boolStrict, date, oneOf, required, text, textList } from '../common/utils/input';
import { queryEnum } from '../common/utils/query';
import { csvCell } from '../common/utils/csv-cell';

export const DORA_SERVICE_TYPES = ['ICT_SERVICES', 'CLOUD', 'SAAS', 'DATA_CENTER', 'NETWORK', 'SOFTWARE', 'OTHER'] as const;
export const DORA_SUBSTITUTABILITY = ['EASY', 'MODERATE', 'DIFFICULT', 'IMPOSSIBLE'] as const;
export const DORA_ENTRY_STATUSES = ['ACTIVE', 'TERMINATED', 'UNDER_REVIEW'] as const;
const MAX_SUBCONTRACTORS = 50;

const assertContractPeriod = (start?: Date | string | null, end?: Date | string | null) => {
  if (start && end && new Date(end) < new Date(start)) {
    throw new BadRequestException('O fim do contrato não pode ser anterior ao início');
  }
};
const MAX_SUBCONTRACTORS_JSON = 20000;

// DORA Article 28 — Register of Information fields required by ESA
@Injectable()
export class DoraRegisterService {
  constructor(private prisma: PrismaService) {}

  async getDashboard(organizationId: string) {
    const entries = await (this.prisma as any).doraRegisterEntry.findMany({
      where: { organizationId },
    });
    const critical    = entries.filter((e: any) => e.isCritical).length;
    const active      = entries.filter((e: any) => e.status === 'ACTIVE').length;
    const expiring    = entries.filter((e: any) => {
      if (!e.contractEnd || e.status === 'TERMINATED') return false; // a contract that already ended is not about to
      const in90 = new Date(Date.now() + 90 * 86400000);
      return new Date(e.contractEnd) <= in90 && new Date(e.contractEnd) >= new Date();
    }).length;
    const byCountry = entries.reduce((acc: any, e: any) => {
      acc[e.providerCountry] = (acc[e.providerCountry] || 0) + 1;
      return acc;
    }, {});
    return { total: entries.length, critical, active, expiring, byCountry, entries };
  }

  async list(organizationId: string, params?: any) {
    const where: any = { organizationId };
    // Only plain, known values become a filter (an object or a misspelt status is a 400, not an operator or a 500).
    const critical = queryEnum(params?.isCritical, ['true', 'false'] as const, 'Função crítica');
    if (critical) where.isCritical = critical === 'true';
    const status = queryEnum(params?.status, DORA_ENTRY_STATUSES, 'Estado');
    if (status) where.status = status;
    return (this.prisma as any).doraRegisterEntry.findMany({
      where,
      orderBy: [{ isCritical: 'desc' }, { providerName: 'asc' }],
    });
  }

  private subContractors(v: unknown): any[] | typeof Prisma.DbNull {
    if (v === null || v === '') return Prisma.DbNull;
    if (!Array.isArray(v)) throw new BadRequestException('Subcontratantes deve ser uma lista');
    if (v.length > MAX_SUBCONTRACTORS) throw new BadRequestException(`Subcontratantes: no máximo ${MAX_SUBCONTRACTORS} itens`);
    if (JSON.stringify(v).length > MAX_SUBCONTRACTORS_JSON) throw new BadRequestException('Subcontratantes demasiado extenso');
    return v;
  }

  private stringList(v: unknown, label: string): string[] {
    return v === null ? [] : textList(v, label);
  }

  /**
   * Only these fields can be stored; everything else in the body (id, organizationId, createdAt…)
   * is ignored — the page sends the whole row back on edit.
   */
  private entryChanges(dto: any, isCreate: boolean) {
    const data: any = {};
    const has = (k: string) => dto?.[k] !== undefined;
    if (isCreate || has('providerName')) data.providerName = required(dto?.providerName, 'Nome do fornecedor', 300);
    if (has('providerLei')) data.providerLei = text(dto.providerLei, 20);
    if (has('providerCnpj')) data.providerCnpj = text(dto.providerCnpj, 30);
    if (has('providerCountry')) data.providerCountry = text(dto.providerCountry, 10)?.toUpperCase() ?? 'PT';
    if (isCreate || has('serviceType')) data.serviceType = oneOf(dto?.serviceType, DORA_SERVICE_TYPES, 'Tipo de serviço');
    if (has('serviceDescription')) data.serviceDescription = text(dto.serviceDescription);
    if (has('contractRef')) data.contractRef = text(dto.contractRef, 200);
    if (has('contractStart')) data.contractStart = date(dto.contractStart, 'Início do contrato');
    if (has('contractEnd')) data.contractEnd = date(dto.contractEnd, 'Fim do contrato');
    if (has('isCritical')) data.isCritical = boolStrict(dto.isCritical, 'Função crítica');
    if (has('concentrationRisk')) data.concentrationRisk = boolStrict(dto.concentrationRisk, 'Risco de concentração');
    if (has('subContractors')) data.subContractors = this.subContractors(dto.subContractors);
    if (has('dataTypes')) data.dataTypes = this.stringList(dto.dataTypes, 'Tipos de dados');
    if (has('dataLocations')) data.dataLocations = this.stringList(dto.dataLocations, 'Localizações dos dados');
    if (has('exitStrategy')) data.exitStrategy = text(dto.exitStrategy);
    if (has('substitutability')) {
      data.substitutability = dto.substitutability === null || dto.substitutability === ''
        ? null
        : oneOf(dto.substitutability, DORA_SUBSTITUTABILITY, 'Substituibilidade');
    }
    if (has('lastAssessedAt')) data.lastAssessedAt = date(dto.lastAssessedAt, 'Última avaliação');
    if (has('status')) data.status = oneOf(dto.status, DORA_ENTRY_STATUSES, 'Estado');
    if (has('notes')) data.notes = text(dto.notes);
    return data;
  }

  async create(organizationId: string, dto: any) {
    const data = this.entryChanges(dto, true);
    assertContractPeriod(data.contractStart, data.contractEnd);
    return (this.prisma as any).doraRegisterEntry.create({
      data: { ...data, organizationId },
    });
  }

  async update(id: string, organizationId: string, dto: any) {
    const entry = await (this.prisma as any).doraRegisterEntry.findFirst({ where: { id, organizationId } });
    if (!entry) throw new NotFoundException('Register entry not found');
    const data = this.entryChanges(dto, false);
    // Only when a date changes: an older entry with bad dates can still have its other fields edited.
    if (data.contractStart !== undefined || data.contractEnd !== undefined) {
      assertContractPeriod(
        data.contractStart !== undefined ? data.contractStart : entry.contractStart,
        data.contractEnd !== undefined ? data.contractEnd : entry.contractEnd,
      );
    }
    return (this.prisma as any).doraRegisterEntry.update({ where: { id }, data });
  }

  async remove(id: string, organizationId: string) {
    const { count } = await (this.prisma as any).doraRegisterEntry.deleteMany({ where: { id, organizationId } });
    if (!count) throw new NotFoundException('Register entry not found');
    return { deleted: true };
  }

  /** Export as ESA-compatible CSV (xBRL-CSV format for DORA Article 28 reporting) */
  async exportCsv(organizationId: string): Promise<string> {
    const entries = await this.list(organizationId);
    const headers = [
      'Provider Name', 'LEI Code', 'Country', 'Service Type', 'Service Description',
      'Contract Ref', 'Contract Start', 'Contract End', 'Critical Function',
      'Substitutability', 'Concentration Risk', 'Data Types', 'Data Locations',
      'Sub-Contractors', 'Exit Strategy', 'Status', 'Last Assessed',
    ];
    const esc = csvCell; // text typed by people: a leading = + - @ must not be read as a formula
    const rows = entries.map((e: any) => [
      e.providerName, e.providerLei || '', e.providerCountry, e.serviceType,
      e.serviceDescription || '', e.contractRef || '',
      e.contractStart ? new Date(e.contractStart).toISOString().split('T')[0] : '',
      e.contractEnd ? new Date(e.contractEnd).toISOString().split('T')[0] : '',
      e.isCritical ? 'YES' : 'NO', e.substitutability || '',
      e.concentrationRisk ? 'YES' : 'NO',
      (e.dataTypes || []).join('; '), (e.dataLocations || []).join('; '),
      JSON.stringify(e.subContractors || []), e.exitStrategy || '', e.status,
      e.lastAssessedAt ? new Date(e.lastAssessedAt).toISOString().split('T')[0] : '',
    ].map(esc).join(','));
    return '﻿' + [headers.map(esc).join(','), ...rows].join('\r\n');
  }
}
