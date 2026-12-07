import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { ReportsService, reportName } from '../reports.service';
import { buildReport, overview } from '../report-builders';
import { loadDataset, ReportDataset } from '../report-data';
import { reportPdf } from '../report-pdf';
import { reportWorkbook } from '../report-excel';
import { REPORT_KINDS } from '../report-model';
import { AREA_FEATURE } from '../report-access';
import { context } from '../report-context';
import { translator } from '../report-i18n';
import { gdprStatus, incidentReport } from '../report-privacy-incidents';
import { finalReportDue } from '../../nis2-incidents/nis2-deadlines';
import { buildAuditReport } from '../report-audit';
import { printable, printableBlocks } from '../report-pdf';
import { pair } from '../report-i18n';
import { isBasicKind } from '../report-builders';

const ORG = 'org-1';
const NOW = new Date('2026-12-04T10:00:00Z');

function dataset(extra: Partial<ReportDataset> = {}): ReportDataset {
  return {
    organization: 'Org', filters: {}, now: NOW, complianceScore: 70, scoreIsOfProjects: false,
    projects: [], tasks: [], risks: [], evidence: [], audits: [], capas: [],
    ...extra,
  };
}

const risk = (over: any = {}) => ({
  id: 'r', title: 'Risco', category: 'Cibersegurança', status: 'ASSESSED', inherentScore: 20, residualScore: null,
  likelihood: 'LIKELY', impact: 'CATASTROPHIC', owner: null, treatmentPlan: null, createdAt: NOW, closedAt: null, ...over,
});

describe('report content', () => {
  it.each(REPORT_KINDS.filter(isBasicKind))('%s renders with no data, saying so', async (kind) => {
    const doc = buildReport(kind, dataset());
    expect(doc.summary.length).toBeGreaterThan(0);
    expect(doc.sections.length).toBeGreaterThan(0);
    expect((await reportPdf(doc)).subarray(0, 4).toString()).toBe('%PDF');
    expect((await reportWorkbook(doc)).subarray(0, 2).toString()).toBe('PK');
  });

  it('counts open risks only, by level and in the probability × impact matrix', () => {
    const data = overview(dataset({
      risks: [risk(), risk({ status: 'CLOSED' }), risk({ inherentScore: 4, likelihood: 'RARE', impact: 'MINOR' })],
    }));
    expect(data.risks).toEqual({ CRITICAL: 1, HIGH: 0, MEDIUM: 0, LOW: 1 });
    expect(data.riskMatrix[3][4]).toBe(1);
    expect(data.riskMatrix[0][1]).toBe(1);
    expect(data.totals).toMatchObject({ risks: 3, openRisks: 2 });
  });

  it('treats an approved evidence past its expiry date as expired, not as valid', () => {
    const data = overview(dataset({
      evidence: [
        { status: 'APPROVED', expiresAt: new Date('2026-01-01') },
        { status: 'APPROVED', expiresAt: new Date('2027-01-01') },
      ],
    }));
    expect(data.evidence).toMatchObject({ APPROVED: 1, EXPIRED: 1 });
  });

  it('names the file with the date first', () => {
    expect(reportName('Registo de Riscos', NOW)).toBe('20261204_Registo_de_Riscos');
    expect(reportName('Mensal: a/b'+String.fromCharCode(13, 10), NOW)).toBe('20261204_Mensal_a_b');
  });
});

describe('report filters', () => {
  const prismaFor = () => {
    const many = () => jest.fn().mockResolvedValue([]);
    return {
      organization: { findUnique: jest.fn().mockResolvedValue({ name: 'Org' }) },
      framework: { findUnique: jest.fn().mockResolvedValue({ name: 'ISO' }) },
      project: { findMany: jest.fn().mockResolvedValue([{ id: 'p1', name: 'P', complianceScore: 40 }]) },
      task: { findMany: many() }, risk: { findMany: many() }, evidence: { findMany: many() },
      audit: { findMany: many() }, capa: { findMany: many() },
    } as any;
  };

  it('applies the project to every kind of record, tasks and risks included', async () => {
    const prisma = prismaFor();
    const data = await loadDataset(prisma, ORG, { projectId: 'p1' }, async () => 99, NOW);
    expect(prisma.task.findMany.mock.calls[0][0].where.projectId).toEqual({ in: ['p1'] });
    expect(JSON.stringify(prisma.risk.findMany.mock.calls[0][0].where)).toContain('"projectId":{"in":["p1"]}');
    expect(prisma.evidence.findMany.mock.calls[0][0].where.AND[0].projectId).toEqual({ in: ['p1'] });
    expect(data).toMatchObject({ complianceScore: 40, scoreIsOfProjects: true, projectName: 'P' });
  });

  it('without filters uses the index of the organisation and keeps audits with no project', async () => {
    const prisma = prismaFor();
    const data = await loadDataset(prisma, ORG, {}, async () => 99, NOW);
    expect(data.complianceScore).toBe(99);
    expect(prisma.audit.findMany.mock.calls[0][0].where.AND[0]).toEqual({ OR: [{ organizationId: ORG }, { project: { organizationId: ORG } }] });
  });
});

describe('download and requests', () => {
  const EVERY = Object.fromEntries(Object.keys(AREA_FEATURE).map((area) => [area, 1]));
  const service = (prisma: any, storage: any = {}, addon = false, levels: Record<string, number> = EVERY) =>
    new ReportsService(
      prisma, storage, {} as any, { get: jest.fn() } as any, {} as any,
      { hasAddon: jest.fn().mockResolvedValue(addon) } as any,
      { getUserPermissions: jest.fn().mockResolvedValue(levels) } as any,
      { mode: () => 'log', decide: jest.fn() } as any,
    );

  const ready = { id: 'r1', organizationId: ORG, type: 'RISK_REGISTER', status: 'READY', s3Key: 'reports/org-1/a.pdf', format: 'PDF', name: '20261204_Registo_de_Riscos' };

  // The storage service is only reachable inside the server's network: a redirect to it gave "Network Error".
  it('sends the file itself, also when it lives in object storage', async () => {
    const res: any = { set: jest.fn(), redirect: jest.fn() };
    const storage = { readLocalFile: jest.fn().mockReturnValue(null), readS3Buffer: jest.fn().mockResolvedValue(Buffer.from('%PDF-1.7')) };
    const file = await service({ report: { findFirst: jest.fn().mockResolvedValue(ready) } }, storage).downloadReport('r1', ORG, res);
    expect(file.getStream().read().toString()).toBe('%PDF-1.7');
    expect(res.redirect).not.toHaveBeenCalled();
    expect(res.set).toHaveBeenCalledWith('Content-Disposition', expect.stringContaining('filename="20261204_Registo_de_Riscos.pdf"'));
  });

  it('says so when the file is gone, and never reads another organisation', async () => {
    const findFirst = jest.fn().mockResolvedValue(ready);
    const storage = { readLocalFile: () => null, readS3Buffer: async () => null };
    await expect(service({ report: { findFirst } }, storage).downloadReport('r1', ORG, {} as any)).rejects.toBeInstanceOf(NotFoundException);
    expect(findFirst.mock.calls[0][0].where).toEqual({ id: 'r1', organizationId: ORG });
  });

  it('does not expose the storage key or address in the history', async () => {
    const prisma = {
      report: {
        updateMany: jest.fn(),
        findMany: jest.fn().mockResolvedValue([{ ...ready, s3Url: 'http://minio:9000/x', parameters: { labels: [{ label: 'Projeto', value: 'P' }] } }]),
      },
    };
    const [item] = await service(prisma).findAll(ORG);
    expect(item).not.toHaveProperty('s3Key');
    expect(item).not.toHaveProperty('s3Url');
    expect(item.filters).toEqual([{ label: 'Projeto', value: 'P' }]);
  });

  // Both were accepted before there was content of their own for them: whoever uses them keeps the compliance summary.
  it.each(['AUDIT_REPORT', 'EXECUTIVE_DASHBOARD'])('still accepts %s with no audit, as a compliance summary', async (type) => {
    const create = jest.fn(async ({ data }) => ({ ...ready, ...data }));
    const s = service({ organization: { findUnique: jest.fn().mockResolvedValue({ name: 'Org' }) }, report: { create } });
    const written = jest.spyOn(s as any, 'processReport').mockResolvedValue(undefined);
    await s.generate(ORG, 'u', type as any, 'PDF' as any);
    expect(create.mock.calls[0][0].data).toMatchObject({ type, name: expect.stringMatching(/_Resumo_de_Conformidade$/) });
    expect(written).toHaveBeenCalled();
  });

  it.each([
    ['EXECUTIVE_DASHBOARD', 'en', /_Executive_Dashboard$/],
    ['AUDIT_REPORT', 'fr', /_Rapport_Consolidé_des_Audits$/],
  ])('gives %s its own content to who has the add-on, in the language asked for', async (type, language, name) => {
    const create = jest.fn(async ({ data }) => ({ ...ready, ...data }));
    const s = service({ organization: { findUnique: jest.fn().mockResolvedValue({ name: 'Org' }) }, report: { create } }, {}, true);
    jest.spyOn(s as any, 'processReport').mockResolvedValue(undefined);
    await s.generate(ORG, 'u', type as any, 'PDF' as any, {}, language);
    expect(create.mock.calls[0][0].data.name).toMatch(name);
    expect(create.mock.calls[0][0].data.parameters).toMatchObject({ language, content: type });
  });

  it('neither writes nor shows a report of a module the person cannot read', async () => {
    const create = jest.fn();
    const hidden = { ...ready, type: 'GDPR_STATUS', parameters: { modules: ['gdpr'] } };
    const prisma = {
      organization: { findUnique: jest.fn() },
      report: { create, updateMany: jest.fn(), findMany: jest.fn().mockResolvedValue([hidden, ready]), findFirst: jest.fn().mockResolvedValue(hidden) },
    };
    const s = service(prisma, {}, false, { reports: 2, risks: 1, gdpr: 0 });
    await expect(s.generate(ORG, 'u', 'GDPR_STATUS' as any, 'PDF' as any)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(s.downloadReport('r1', ORG, {} as any, 'u')).rejects.toBeInstanceOf(ForbiddenException);
    await expect(s.remove('r1', ORG, 'u')).rejects.toBeInstanceOf(ForbiddenException);
    expect((await s.findAll(ORG, 'u')).map((r) => r.type)).toEqual([ready.type]);
    expect(create).not.toHaveBeenCalled();
  });

  it('refuses a type it does not know and a period that ends before it starts', async () => {
    const s = service({});
    await expect(s.generate(ORG, 'u', 'OTHER' as any, 'PDF' as any)).rejects.toBeInstanceOf(BadRequestException);
    await expect(s.getComplianceSummary(ORG, { from: '2026-02-01', to: '2026-01-01' })).rejects.toBeInstanceOf(BadRequestException);
    await expect(s.getComplianceSummary(ORG, { from: '2026-02-31' })).rejects.toBeInstanceOf(BadRequestException);
  });

  // With the time of day kept, a daily schedule was due seconds after the 06:00 job and ran every other day.
  it('makes a daily schedule due before the next morning job, and months follow the calendar', () => {
    const next = (frequency: string, now: string) => (service({}) as any).calcNextRun(frequency, new Date(now)).toISOString();
    expect(next('DAILY', '2026-12-04T06:00:03Z')).toBe('2026-12-05T00:00:00.000Z');
    expect(next('MONTHLY', '2027-01-31T06:00:00Z')).toBe('2027-02-28T00:00:00.000Z');
    expect(next('QUARTERLY', '2026-12-04T06:00:00Z')).toBe('2027-03-04T00:00:00.000Z');
  });
});

describe('what the reports count', () => {
  const day = (iso: string) => new Date(iso);
  const finding = (over: any = {}) => ({ title: 'F', severity: 'MAJOR', status: 'OPEN', createdAt: NOW, capas: [], ...over });

  it('counts a cancelled action as no action, and says when an open one is late', () => {
    const doc = buildAuditReport({
      title: 'A', type: 'INTERNAL', status: 'IN_PROGRESS', completedAt: day('2026-01-02'),
      findings: [finding({ capas: [{ title: 'K', status: 'CANCELLED', dueDate: day('2026-01-01') }] }), finding({ title: 'G', capas: [{ title: 'L', status: 'OVERDUE', dueDate: null }] })],
    }, 'Org', NOW);
    const value = (label: string) => doc.kpis.find((k) => k.label === label)!.value;
    expect(value('Ações corretivas')).toBe(1);
    expect(value('Sem ação corretiva')).toBe(1);
    // an audit in progress has no completion date, whatever is left in the record
    expect(JSON.stringify(doc.sections[0])).toContain('["Concluída em","—"]');
    expect(JSON.stringify(doc.sections[2])).toContain('— (em atraso)');
    expect(overview(dataset({ capas: [{ status: 'OVERDUE', dueDate: null }, { status: 'CANCELLED', dueDate: day('2026-01-01') }] })).overdueCapas).toBe(1);
  });

  it('gives one month from the notification for the NIS2 final report', () => {
    expect(finalReportDue(day('2026-01-28T10:00:00Z'), day('2026-01-31T09:00:00Z'))).toEqual(day('2026-02-28T09:00:00Z'));
    expect(finalReportDue(day('2026-03-10T10:00:00Z'))).toEqual(day('2026-04-13T10:00:00Z'));
  });

  const prismaOf = (data: Record<string, any[]>) => new Proxy({}, {
    get: (_t, model: string) => ({ findMany: async () => data[model] ?? [], findUnique: async () => ({ name: 'Org' }) }),
  }) as any;
  const request = (over: any) => ({ id: 'abcdefgh1', requestType: 'ACCESS', status: 'IN_PROGRESS', receivedAt: day('2026-11-04'), dueAt: day('2026-12-04T00:00:00Z'), respondedAt: null, extendedAt: null, ...over });

  it('gives the whole last day to answer a data subject, and only counts answers of closed requests', async () => {
    const c = await context(prismaOf({
      dataSubjectRequest: [
        request({}),
        request({ status: 'COMPLETED', respondedAt: day('2026-12-04T18:00:00Z') }),
        request({ status: 'IN_PROGRESS', dueAt: day('2027-01-04'), respondedAt: day('2026-11-10') }),
      ],
    }), ORG, {}, translator('pt'), NOW);
    const doc = await gdprStatus(c);
    const value = (label: string) => doc.kpis.find((k) => k.label === label)!.value;
    expect(value('Pedidos em atraso')).toBe(0);
    expect(value('Respondidos no prazo')).toBe('100%');
  });

  it('keeps a breach beyond 72 hours until the notice to the authority is recorded, even closed', async () => {
    const breach = (over: any) => ({ title: 'V', severity: 'HIGH', status: 'CLOSED', discoveredAt: day('2026-11-01T10:00:00Z'), supervisoryAuthorityNotifiedAt: null, affectedDataSubjects: null, ...over });
    const late = async (breaches: any[]) => {
      const doc = await gdprStatus(await context(prismaOf({ breachNotification: breaches }), ORG, {}, translator('pt'), NOW));
      return doc.summary.join(' ').match(/Fora do prazo de 72 horas: (\d+)/)![1];
    };
    expect(await late([breach({})])).toBe('1');
    expect(await late([breach({ supervisoryAuthorityNotifiedAt: day('2026-11-02T10:00:00Z') })])).toBe('0');
    // recorded, but after the deadline: it stays counted as late
    expect(await late([breach({ supervisoryAuthorityNotifiedAt: day('2026-11-10T10:00:00Z') })])).toBe('1');
    expect(await late([breach({ status: 'IDENTIFIED', discoveredAt: day('2026-12-03T10:00:00Z') })])).toBe('0');
  });

  it('leaves out of the incident report the registers the person cannot read, and says so', async () => {
    const prisma = prismaOf({ itsmIncident: [{ status: 'NEW', createdAt: NOW, priority: 'P1', slaBreached: false, incidentId: 'INC-1', title: 'segredo' }] });
    const doc = await incidentReport(await context(prisma, ORG, {}, translator('pt'), NOW), ['nis2']);
    expect(doc.sections.map((s) => s.title)).toEqual(['Evolução', 'NIS2']);
    expect(JSON.stringify(doc)).not.toContain('segredo');
    expect(doc.notes.join(' ')).toContain('DORA, Operação de TI');
    const all = await incidentReport(await context(prisma, ORG, {}, translator('pt'), NOW));
    // no incident carries the service level mark: the report does not claim any was met
    expect(JSON.stringify(all)).not.toContain('SLA');
  });

  it('keeps an incident still open out of a period that ended before it happened', async () => {
    const prisma = prismaOf({ doraIncident: [{ status: 'OPEN', detectedAt: day('2026-11-01'), severity: 'MAJOR', title: 'depois' }] });
    const doc = await incidentReport(await context(prisma, ORG, { from: '2026-01-01', to: '2026-03-31' }, translator('pt'), NOW));
    expect(JSON.stringify(doc)).not.toContain('depois');
  });
});

describe('text written in the PDF', () => {
  it('puts the French space before the colon', () => {
    expect(pair('fr', 'Période', 'Q4')).toBe('Période : Q4');
    expect(pair('pt', 'Período', 'Q4')).toBe('Período: Q4');
  });

  it('has no character the font cannot draw', () => {
    expect(printable({ a: ['Perte : 125\u202F500 \u{1F600}'], n: 3 })).toEqual({ a: ['Perte : 125\u00A0500 '], n: 3 });
    // flag, joined emoji with skin tone and keycap: nothing of the sequence is left behind
    expect(printable('a\u{1F1F5}\u{1F1F9}b\u{1F469}\u{1F3FD}‍\u{1F4BB}c1️⃣d')).toBe('abc1d');
    expect(printable('© ® ™')).toBe('© ® ™');
  });
});

describe('sections without data', () => {
  const bars = { kind: 'bars' as const, title: 'By severity', bars: [], empty: 'No breaches.' };
  const table = { kind: 'table' as const, columns: [], rows: [], empty: 'No breaches.' };

  it('says only once that there is nothing', () => {
    expect(printableBlocks([bars, table])).toEqual([table]);
  });

  it('keeps a chart with data, or one without a table that says the same', () => {
    const filled = { ...bars, bars: [{ label: 'High', value: 1 }] };
    const filledTable = { ...table, rows: [['High']] };
    expect(printableBlocks([filled, filledTable])).toEqual([filled, filledTable]);
    expect(printableBlocks([bars])).toEqual([bars]);
  });
});
