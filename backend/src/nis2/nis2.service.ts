import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { Nis2MeasureStatus } from '../generated/prisma/client';
import { date, oneOf, required, text } from '../common/utils/input';

const NIS2_STATUSES = ['NOT_ASSESSED', 'NON_COMPLIANT', 'PARTIAL', 'COMPLIANT', 'NOT_APPLICABLE'] as const;
const MAX_BULK = 100;

// ── NIS2 Article 21 — 10 mandatory security measures ────────
// Directive (EU) 2022/2555, Article 21(2) a-j
const NIS2_MEASURES = [
  {
    measureCode: 'ART21_A',
    category: 'RISK_MANAGEMENT',
    title: 'Políticas de Análise de Risco e Segurança dos Sistemas',
    description: 'Políticas de análise de riscos e segurança dos sistemas de informação (Art. 21(2)(a))',
  },
  {
    measureCode: 'ART21_B',
    category: 'INCIDENT_RESPONSE',
    title: 'Tratamento de Incidentes',
    description: 'Tratamento de incidentes (prevenção, deteção, análise, contenção, recuperação e notificação) (Art. 21(2)(b))',
  },
  {
    measureCode: 'ART21_C',
    category: 'BCP',
    title: 'Continuidade de Negócio e Gestão de Crises',
    description: 'Continuidade das atividades e gestão de crises — backups, recuperação de desastres, gestão de crises (Art. 21(2)(c))',
  },
  {
    measureCode: 'ART21_D',
    category: 'SUPPLY_CHAIN',
    title: 'Segurança da Cadeia de Abastecimento',
    description: 'Segurança da cadeia de abastecimento, incluindo aspetos de segurança relativos às relações entre cada entidade e os seus fornecedores (Art. 21(2)(d))',
  },
  {
    measureCode: 'ART21_E',
    category: 'SUPPLY_CHAIN',
    title: 'Segurança na Aquisição, Desenvolvimento e Manutenção de Sistemas',
    description: 'Segurança na aquisição, desenvolvimento e manutenção de redes e sistemas de informação, incluindo tratamento e divulgação de vulnerabilidades (Art. 21(2)(e))',
  },
  {
    measureCode: 'ART21_F',
    category: 'RISK_MANAGEMENT',
    title: 'Políticas e Procedimentos para Avaliação da Eficácia',
    description: 'Políticas e procedimentos para avaliar a eficácia das medidas de gestão dos riscos de cibersegurança (Art. 21(2)(f))',
  },
  {
    measureCode: 'ART21_G',
    category: 'HR_SECURITY',
    title: 'Práticas de Ciberhigiene e Formação em Cibersegurança',
    description: 'Práticas de ciberhigiene básicas e formação em cibersegurança (Art. 21(2)(g))',
  },
  {
    measureCode: 'ART21_H',
    category: 'CRYPTOGRAPHY',
    title: 'Políticas e Procedimentos de Criptografia',
    description: 'Políticas e procedimentos relativos à utilização de criptografia e, se for caso disso, de cifragem (Art. 21(2)(h))',
  },
  {
    measureCode: 'ART21_I',
    category: 'ACCESS_CONTROL',
    title: 'Segurança dos Recursos Humanos, Controlo de Acessos e Gestão de Ativos',
    description: 'Segurança dos recursos humanos, políticas de controlo de acessos e gestão de ativos (Art. 21(2)(i))',
  },
  {
    measureCode: 'ART21_J',
    category: 'ACCESS_CONTROL',
    title: 'Autenticação Multifator e Soluções de Comunicação Segura',
    description: 'Utilização de soluções de autenticação multifator ou de autenticação contínua, comunicações de voz, vídeo e texto seguras e sistemas de comunicação de emergência (Art. 21(2)(j))',
  },
  // Article 23 — Reporting obligations
  {
    measureCode: 'ART23_EARLY',
    category: 'INCIDENT_RESPONSE',
    title: 'Alerta Precoce — 24 horas',
    description: 'Processo para emitir alerta precoce à CNCS em 24h após conhecimento de incidente significativo (Art. 23(1)(a))',
  },
  {
    measureCode: 'ART23_NOTIF',
    category: 'INCIDENT_RESPONSE',
    title: 'Notificação de Incidente — 72 horas',
    description: 'Processo para notificação de incidente à CNCS em 72h (Art. 23(1)(b))',
  },
  {
    measureCode: 'ART23_REPORT',
    category: 'INCIDENT_RESPONSE',
    title: 'Relatório Final — 1 mês',
    description: 'Processo para envio de relatório final à CNCS no prazo de 1 mês (Art. 23(1)(c))',
  },
  // Governance
  {
    measureCode: 'ART20_GOV',
    category: 'RISK_MANAGEMENT',
    title: 'Supervisão da Gestão',
    description: 'Os órgãos de gestão aprovam as medidas de cibersegurança e supervisionam a sua implementação (Art. 20)',
  },
  {
    measureCode: 'ART20_TRAIN',
    category: 'HR_SECURITY',
    title: 'Formação dos Órgãos de Gestão',
    description: 'Os membros dos órgãos de gestão recebem formação em cibersegurança (Art. 20(2))',
  },
];

@Injectable()
export class Nis2Service {
  constructor(private prisma: PrismaService) {}

  // ── Bootstrap: ensure all 15 measures exist for org ──────────

  async initOrganization(organizationId: string) {
    const existing = await this.prisma.nis2Assessment.findMany({
      where: { organizationId },
      select: { measureCode: true },
    });
    const existingCodes = new Set(existing.map(e => e.measureCode));

    const toCreate = NIS2_MEASURES.filter(m => !existingCodes.has(m.measureCode));
    if (toCreate.length > 0) {
      await this.prisma.nis2Assessment.createMany({
        data: toCreate.map(m => ({ ...m, organizationId })),
        skipDuplicates: true,
      });
    }
  }

  // ── Dashboard ─────────────────────────────────────────────────

  async getDashboard(organizationId: string) {
    await this.initOrganization(organizationId);

    const assessments = await this.prisma.nis2Assessment.findMany({
      where: { organizationId },
      include: { responsible: { select: { id: true, firstName: true, lastName: true } } },
      orderBy: { measureCode: 'asc' },
    });

    const total = assessments.length;
    const compliant = assessments.filter(a => a.status === 'COMPLIANT').length;
    const partial = assessments.filter(a => a.status === 'PARTIAL').length;
    const nonCompliant = assessments.filter(a => a.status === 'NON_COMPLIANT').length;
    const notAssessed = assessments.filter(a => a.status === 'NOT_ASSESSED').length;
    const notApplicable = assessments.filter(a => a.status === 'NOT_APPLICABLE').length;

    const applicable = total - notApplicable;
    const score = applicable > 0
      ? Math.round(((compliant + partial * 0.5) / applicable) * 100)
      : 0;

    const byCategory = assessments.reduce((acc: any, a) => {
      if (!acc[a.category]) acc[a.category] = { total: 0, compliant: 0 };
      acc[a.category].total++;
      if (a.status === 'COMPLIANT') acc[a.category].compliant++;
      if (a.status === 'PARTIAL') acc[a.category].compliant += 0.5;
      return acc;
    }, {});

    return { score, total, compliant, partial, nonCompliant, notAssessed, notApplicable, byCategory, assessments };
  }

  // ── Update a measure ──────────────────────────────────────────

  private async assertResponsible(organizationId: string, userId: unknown): Promise<string | null> {
    const id = text(userId, 100);
    if (!id) return null;
    const user = await this.prisma.user.findFirst({ where: { id, organizationId }, select: { id: true } });
    if (!user) throw new BadRequestException('Responsável inválido (não pertence à organização)');
    return user.id;
  }

  /** Only these fields can be changed; everything else in the body (organizationId, measureCode, category…) is ignored. */
  private async measureChanges(organizationId: string, dto: any) {
    const data: {
      status?: Nis2MeasureStatus;
      evidence?: string | null;
      notes?: string | null;
      responsibleId?: string | null;
      targetDate?: Date | null;
      completedAt?: Date | null;
    } = {};
    // completedAt is stamped by applyChanges, which knows the previous status.
    if (dto?.status !== undefined) data.status = oneOf(dto.status, NIS2_STATUSES, 'Estado') as Nis2MeasureStatus;
    if (dto?.evidence !== undefined) data.evidence = text(dto.evidence);
    if (dto?.notes !== undefined) data.notes = text(dto.notes);
    if (dto?.targetDate !== undefined) data.targetDate = date(dto.targetDate, 'Data-alvo');
    if (dto?.responsibleId !== undefined) data.responsibleId = await this.assertResponsible(organizationId, dto.responsibleId);
    return data;
  }

  private async applyChanges(organizationId: string, measureCode: string, data: Awaited<ReturnType<Nis2Service['measureChanges']>>) {
    const assessment = await this.prisma.nis2Assessment.findFirst({
      where: { organizationId, measureCode },
      select: { id: true, status: true, completedAt: true },
    });
    if (!assessment) throw new NotFoundException('Measure not found');

    return this.prisma.nis2Assessment.update({
      where: { organizationId_measureCode: { organizationId, measureCode } },
      data: { ...data, ...this.completion(assessment, data.status) },
      include: { responsible: { select: { id: true, firstName: true, lastName: true } } },
    });
  }

  /** The date a measure became compliant: stamped on the way in (saving it again keeps it), cleared on the way out. */
  private completion(before: { status: string; completedAt: Date | null }, status?: Nis2MeasureStatus) {
    if (status === undefined) return {};
    if (status === 'COMPLIANT') return { completedAt: before.status === 'COMPLIANT' && before.completedAt ? before.completedAt : new Date() };
    return { completedAt: null };
  }

  async updateMeasure(organizationId: string, measureCode: string, dto: any) {
    const data = await this.measureChanges(organizationId, dto);
    return this.applyChanges(organizationId, required(measureCode, 'Código', 100), data);
  }

  // ── Bulk update ───────────────────────────────────────────────

  async bulkUpdateStatus(organizationId: string, updates: Array<{ measureCode: string; status: Nis2MeasureStatus }>) {
    if (!Array.isArray(updates) || updates.length === 0) throw new BadRequestException('Sem alterações para aplicar');
    if (updates.length > MAX_BULK) throw new BadRequestException(`No máximo ${MAX_BULK} alterações por pedido`);
    // Validate everything before touching anything.
    const prepared = await Promise.all(updates.map(async u => {
      const data = await this.measureChanges(organizationId, { status: u?.status });
      if (data.status === undefined) throw new BadRequestException('Estado é obrigatório');
      return { code: required(u?.measureCode, 'Código', 100), data };
    }));
    // All or nothing: a code that does not exist must not leave the others half applied.
    const codes = [...new Set(prepared.map(p => p.code))];
    const rows = await this.prisma.nis2Assessment.findMany({
      where: { organizationId, measureCode: { in: codes } },
      select: { id: true, measureCode: true, status: true, completedAt: true },
    });
    const byCode = new Map(rows.map(r => [r.measureCode, r]));
    if (codes.some(c => !byCode.has(c))) throw new NotFoundException('Measure not found');
    return this.prisma.$transaction(
      prepared.map(p => this.prisma.nis2Assessment.update({
        where: { id: byCode.get(p.code)!.id },
        data: { ...p.data, ...this.completion(byCode.get(p.code)!, p.data.status) },
        include: { responsible: { select: { id: true, firstName: true, lastName: true } } },
      })),
    );
  }
}
