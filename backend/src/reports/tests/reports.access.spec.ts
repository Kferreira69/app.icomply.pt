import { ForbiddenException } from '@nestjs/common';
import { ReportsService } from '../reports.service';
import { buildReport } from '../report-builders';
import { ReportDataset } from '../report-data';
import { AREA_FEATURE, keptAreas, SUMMARY_AREAS } from '../report-access';
import { boardModules } from '../report-board-pack';

const ORG = 'org-1';
const NOW = new Date('2026-12-07T10:00:00Z');
const EVERY = Object.fromEntries(Object.keys(AREA_FEATURE).map((area) => [area, 1]));
const without = (...areas: string[]) => ({ ...EVERY, ...Object.fromEntries(areas.map((a) => [a, 0])) });

const dataset: ReportDataset = {
  organization: 'Org', filters: {}, now: NOW, complianceScore: 70, scoreIsOfProjects: false,
  projects: [{ id: 'p1', name: 'Projeto Alfa', status: 'ACTIVE', complianceScore: 50 }],
  tasks: [{ id: 't1', title: 'Tarefa Beta', status: 'TODO', projectId: 'p1', priority: 'LOW', createdAt: NOW, _count: { evidences: 0 } }],
  risks: [{ id: 'r1', title: 'Risco Gama', status: 'ASSESSED', inherentScore: 20, likelihood: 'LIKELY', impact: 'MAJOR', createdAt: NOW }],
  evidence: [], audits: [{ id: 'a1', title: 'Auditoria Delta', status: 'PLANNED', type: 'INTERNAL', findings: [] }], capas: [],
};

function setup({ levels = EVERY as Record<string, number>, addon = false, closed = [] as string[], mode = 'all' } = {}) {
  const prisma: any = {
    project: { findMany: jest.fn().mockResolvedValue([]), findFirst: jest.fn() },
    framework: { findMany: jest.fn().mockResolvedValue([]) },
    organization: { findUnique: jest.fn().mockResolvedValue({ name: 'Org' }) },
    report: {
      create: jest.fn(({ data }) => Promise.resolve({ id: 'r1', ...data })),
      updateMany: jest.fn(), findMany: jest.fn().mockResolvedValue([]), findFirst: jest.fn(),
    },
    reportSchedule: {
      create: jest.fn(({ data }) => Promise.resolve(data)), update: jest.fn().mockResolvedValue({}),
      findFirst: jest.fn(), findMany: jest.fn().mockResolvedValue([]),
    },
  };
  const advanced: any = { hasAddon: jest.fn().mockResolvedValue(addon), assertAddon: jest.fn() };
  const entitlements: any = {
    mode: () => mode,
    decide: jest.fn((_org: string, [feature]: string[]) => Promise.resolve({ allowed: !closed.includes(feature) })),
  };
  const service = new ReportsService(
    prisma, {} as any, { getMode: () => 'stub' } as any, { get: jest.fn() } as any, {} as any, advanced,
    { getUserPermissions: jest.fn().mockResolvedValue(levels) } as any, entitlements,
  );
  (service as any).processReport = jest.fn().mockResolvedValue(undefined);
  return { service, prisma };
}

describe('reports and the modules of the person', () => {
  it('writes only the parts of the compliance summary the person has', () => {
    const doc = buildReport('COMPLIANCE_SUMMARY', dataset, 'pt', ['projects', 'tasks']);
    const text = JSON.stringify(doc);
    expect(text).toContain('Projeto Alfa');
    expect(text).not.toContain('Risco Gama');
    expect(text).not.toContain('Auditoria Delta');
    expect(doc.sections.map((s) => s.title)).toEqual(['Pontos que pedem atenção', 'Projetos', 'Tarefas']);
    expect(doc.kpis.map((k) => k.label)).toEqual(['Índice de conformidade', 'Tarefas atrasadas']);
    expect(buildReport('COMPLIANCE_SUMMARY', dataset).sections).toHaveLength(5);
  });

  it('leaves the open tasks out of the evidence report for who has no Tasks', () => {
    const doc = buildReport('EVIDENCE_GAP', dataset, 'pt', ['evidence', 'projects']);
    expect(JSON.stringify(doc)).not.toContain('Tarefa Beta');
    expect(doc.kpis.map((k) => k.label)).not.toContain('Tarefas sem evidência');
  });

  it.each([['RISK_REGISTER', 'risks'], ['TASK_STATUS', 'tasks'], ['EVIDENCE_GAP', 'evidence']])('asks %s of who has %s', async (type, area) => {
    const { service, prisma } = setup({ levels: without(area) });
    await expect(service.generate(ORG, 'u', type as any, 'PDF' as any)).rejects.toThrow('Não tem acesso a um dos módulos deste relatório.');
    expect(prisma.report.create).not.toHaveBeenCalled();
  });

  it('keeps with the file the areas that went into it', async () => {
    const { service, prisma } = setup({ levels: without('risks', 'audits') });
    await service.generate(ORG, 'u', 'COMPLIANCE_SUMMARY' as any, 'PDF' as any);
    expect(prisma.report.create.mock.calls[0][0].data.parameters.modules).toEqual(['projects', 'tasks', 'evidence', 'capa']);
  });

  it('asks of a report made before the modules its file shows, without removing it', async () => {
    expect(keptAreas('RISK_REGISTER', null)).toEqual(['risks']);
    expect(keptAreas('EXECUTIVE_DASHBOARD', null)).toEqual(SUMMARY_AREAS);
    expect(keptAreas('AUDIT_REPORT', { auditId: 'a1' })).toEqual(['audits']);

    const { service, prisma } = setup({ levels: without('risks') });
    const kept = { id: 'old', organizationId: ORG, type: 'RISK_REGISTER', status: 'READY', parameters: { modules: [] } };
    prisma.report.findMany.mockResolvedValue([kept]);
    prisma.report.findFirst.mockResolvedValue(kept);
    expect(await service.findAll(ORG, 'u')).toEqual([]);
    await expect(service.findOne('old', ORG, 'u')).rejects.toThrow(ForbiddenException);
  });

  it('tells the page why a report is not offered and what another leaves out', async () => {
    const options = await setup({ levels: without('risks') }).service.getOptions(ORG, 'u');
    expect(options.unavailable.RISK_REGISTER).toEqual({ reason: 'profile', areas: ['risks'] });
    expect(options.partial.COMPLIANCE_SUMMARY).toEqual(['risks']);
    expect(options.kinds).toContain('COMPLIANCE_SUMMARY');
    expect(options.schedulable).not.toContain('COMPLIANCE_SUMMARY');
    expect(options.schedulable).toContain('TASK_STATUS');
    expect(options.limited).toBe(true);
    expect((await setup().service.getOptions(ORG, 'u')).limited).toBe(false);
  });

  it('asks Risks and Audits for those sections of a board pack', () => {
    expect(boardModules(['risk_summary', 'audit_results'])).toEqual(['risks', 'audits']);
  });
});

describe('reports and the plan of the organisation', () => {
  const PLAN = 'Esta funcionalidade não está incluída no plano da organização.';

  it('does not write or schedule a report of what the plan does not include', async () => {
    const { service, prisma } = setup({ closed: ['vendors'] });
    await expect(service.generate(ORG, 'u', 'VENDOR_RISK' as any, 'PDF' as any)).rejects.toThrow(PLAN);
    await expect(service.createSchedule(ORG, 'u', { name: 'n', type: 'VENDOR_RISK' })).rejects.toThrow(PLAN);
    expect(prisma.reportSchedule.create).not.toHaveBeenCalled();
    expect((await service.getOptions(ORG, 'u')).unavailable.VENDOR_RISK).toEqual({ reason: 'plan', areas: ['vendors'] });
  });

  it('skips the schedule of a report the plan no longer includes', async () => {
    const { service, prisma } = setup({ closed: ['policies'] });
    prisma.reportSchedule.findMany.mockResolvedValue([{ id: 's1', organizationId: ORG, type: 'POLICY_STATUS', frequency: 'WEEKLY', recipients: [] }]);
    await service.runScheduledReports();
    expect(prisma.report.create).not.toHaveBeenCalled();
  });

  it('refuses nothing while the plan rule only records', async () => {
    const { service, prisma } = setup({ closed: ['vendors'], mode: 'log' });
    await service.generate(ORG, 'u', 'VENDOR_RISK' as any, 'PDF' as any);
    expect(prisma.report.create).toHaveBeenCalled();
  });
});
