import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { ReportsService } from '../reports.service';
import { AdvancedReportingService } from '../advanced/advanced.service';
import { change, compareDate, parseConfig, pickBaseline } from '../advanced/advanced-rules';
import { changeText, comparisonText } from '../advanced/advanced-docs';
import { translator } from '../report-i18n';

const ORG = 'org-1';
const day = (s: string) => new Date(`${s}T00:00:00Z`);
const pt = translator('pt');

describe('Advanced reporting – configuration', () => {
  it('keeps the chosen order and drops what it does not know about', () => {
    const config = parseConfig({
      indicators: ['tasks_overdue', 'compliance_score', 'tasks_overdue'],
      sections: [{ key: 'capas', projectId: 'p1', extra: 1 }, { key: 'risks', statuses: ['ASSESSED'], projectId: 'p1', sort: 'title', direction: 'desc', limit: 5 }],
      compare: 'month',
      organizationId: 'other',
    });
    expect(config).toEqual({
      indicators: ['tasks_overdue', 'compliance_score'],
      sections: [
        { key: 'capas', statuses: [], projectId: null, sort: 'due', direction: 'asc', limit: 100 },
        { key: 'risks', statuses: ['ASSESSED'], projectId: 'p1', sort: 'title', direction: 'desc', limit: 5 },
      ],
      compare: 'month',
    });
  });

  it.each([
    [{}],
    [{ indicators: ['nope'] }],
    [{ sections: [{ key: 'users' }] }],
    [{ sections: [{ key: 'risks' }, { key: 'risks' }] }],
    [{ sections: [{ key: 'risks', statuses: ['DONE'] }] }],
    [{ sections: [{ key: 'risks', sort: 'password' }] }],
    [{ sections: [{ key: 'risks', limit: 501 }] }],
    [{ indicators: ['risks_open'], compare: 'week' }],
  ])('refuses %j', (input) => {
    expect(() => parseConfig(input)).toThrow(BadRequestException);
  });
});

describe('Advanced reporting – comparison', () => {
  it('goes back whole months and stays inside short months', () => {
    expect(compareDate(day('2026-03-31'), 'month')).toEqual(day('2026-02-28'));
    expect(compareDate(day('2026-01-15'), 'quarter')).toEqual(day('2025-10-15'));
    expect(compareDate(day('2028-02-29'), 'year')).toEqual(day('2027-02-28'));
    expect(compareDate(day('2026-03-31'), 'none')).toBeNull();
  });

  it('takes the closest earlier record, never one too old or too recent', () => {
    const records = ['2026-10-20', '2026-11-01', '2026-11-03', '2026-11-05'].map((d) => ({ day: day(d) }));
    expect(pickBaseline(records, day('2026-11-04'))).toEqual({ day: day('2026-11-03') });
    expect(pickBaseline(records, day('2026-10-30'))).toBeNull();
  });

  it('knows which way is an improvement', () => {
    expect(change('compliance_score', 80, 70)).toEqual({ previous: 70, difference: 10, trend: 'better' });
    expect(change('tasks_overdue', 5, 2)?.trend).toBe('worse');
    expect(change('audits_completed', 5, 2)?.trend).toBe('neutral');
    expect(change('risks_open', 2, 2)?.trend).toBe('same');
    expect(change('risks_open', 2, undefined)).toBeNull();
  });

  it('says how a number moved, in the language of the report', () => {
    const indicator = { key: 'compliance_score' as const, label: 'x', unit: '%', value: 75, change: change('compliance_score', 75, 60) };
    expect(changeText(indicator, pt)).toBe('+15 p.p. (antes 60%) · melhor');
    expect(changeText(indicator, translator('en'))).toBe('+15 p.p. (was 60%) · better');
    expect(comparisonText({ compare: 'year', comparedWith: null }, pt)).toContain('Ainda não há registo de há um ano');
  });
});

function setup({ addon = true, records = [] as any[], definition = null as any, levels = {} as Record<string, number> } = {}) {
  const none = () => ({ findMany: jest.fn().mockResolvedValue([]), count: jest.fn().mockResolvedValue(0) });
  const prisma: any = {
    organization: { findUnique: jest.fn().mockResolvedValue({ name: 'Empresa' }) },
    framework: { findUnique: jest.fn().mockResolvedValue(null) },
    project: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]) },
    risk: none(), task: none(), evidence: none(), audit: none(), finding: none(), capa: none(),
    nis2IncidentNotification: none(), doraIncident: none(), itsmIncident: { count: jest.fn().mockResolvedValue(2) },
    metricSnapshot: { upsert: jest.fn(), findMany: jest.fn().mockResolvedValue(records) },
    reportDefinition: {
      count: jest.fn().mockResolvedValue(0),
      findFirst: jest.fn().mockResolvedValue(definition),
      create: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'd1', ...data })),
      deleteMany: jest.fn(),
    },
    reportSchedule: {
      updateMany: jest.fn(),
      create: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 's1', ...data })),
      findMany: jest.fn().mockResolvedValue([]),
      update: jest.fn().mockResolvedValue({}),
    },
    report: {
      create: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'rep1', ...data })),
      update: jest.fn(),
      findUnique: jest.fn().mockResolvedValue({ status: 'READY' }),
    },
    licenseAddon: { findMany: jest.fn().mockResolvedValue([{ license: { organizationId: ORG } }]) },
  };
  const licensing: any = { hasActiveAddon: jest.fn().mockResolvedValue(addon) };
  const metrics: any = { getComplianceScore: jest.fn().mockResolvedValue(75) };
  const permissions: any = { getUserPermissions: jest.fn().mockResolvedValue(levels) };
  const advanced = new AdvancedReportingService(prisma, licensing, metrics, permissions);
  const storage: any = { uploadFile: jest.fn().mockResolvedValue({ key: 'k', url: 'u' }) };
  const mail: any = { getMode: () => 'smtp', sendDocument: jest.fn() };
  const reports = new ReportsService(prisma, storage, mail, { get: jest.fn((_k, d) => d) } as any, metrics, advanced, permissions, { mode: () => 'log', decide: jest.fn() } as any);
  return { advanced, reports, prisma, storage, mail, licensing };
}

describe('Advanced reporting – saved reports', () => {
  const dto = { name: 'Direção', config: { indicators: ['risks_open'] } };

  it('asks for the add-on to save, preview, compare and generate', async () => {
    const { advanced, reports, prisma } = setup({ addon: false, definition: { id: 'd1', name: 'n', config: dto.config } });
    await expect(advanced.create(ORG, 'u', dto)).rejects.toThrow(ForbiddenException);
    await expect(advanced.overview(ORG, 'month')).rejects.toThrow(ForbiddenException);
    await expect(advanced.build(ORG, parseConfig(dto.config))).rejects.toThrow(ForbiddenException);
    await expect(reports.generateCustom(ORG, 'u', 'd1', 'PDF', undefined)).rejects.toThrow(ForbiddenException);
    expect(prisma.reportDefinition.create).not.toHaveBeenCalled();
    expect(prisma.report.create).not.toHaveBeenCalled();
  });

  it('saves for the caller organisation only the cleaned configuration', async () => {
    const { advanced, prisma } = setup({ levels: { risks: 1 } });
    await advanced.create(ORG, 'u1', { ...dto, organizationId: 'other' });
    expect(prisma.reportDefinition.create.mock.calls[0][0].data).toEqual({
      organizationId: ORG, createdById: 'u1', name: 'Direção',
      config: { indicators: ['risks_open'], sections: [], compare: 'none' },
    });
  });

  it('only lets a person list the modules they can read', async () => {
    const lists = { name: 'n', config: { sections: [{ key: 'risks' }, { key: 'findings' }] } };
    const partial = setup({ levels: { risks: 2, audits: 0 } });
    await expect(partial.advanced.create(ORG, 'u', lists)).rejects.toThrow(ForbiddenException);
    const both = setup({ levels: { risks: 1, audits: 1 } });
    await expect(both.advanced.create(ORG, 'u', lists)).resolves.toMatchObject({ name: 'n' });
  });

  it('asks for the module of an indicator too, to save and to delete', async () => {
    const without = setup({ definition: { id: 'd1', organizationId: ORG, config: dto.config } });
    await expect(without.advanced.create(ORG, 'u', dto)).rejects.toThrow(ForbiddenException);
    await expect(without.advanced.remove(ORG, 'd1', 'u')).rejects.toThrow(ForbiddenException);
    expect(without.prisma.reportDefinition.deleteMany).not.toHaveBeenCalled();
    const score = setup();
    await expect(score.advanced.create(ORG, 'u', { name: 'n', config: { indicators: ['compliance_score'] } })).resolves.toMatchObject({ name: 'n' });
  });

  it('does not switch on again the schedule of a deleted saved report', async () => {
    const levels = { reports: 2, risks: 1, tasks: 1, evidence: 1, audits: 1, capa: 1, nis2: 1 };
    const { reports, prisma } = setup({ levels });
    prisma.reportSchedule.findFirst = jest.fn().mockResolvedValue({ id: 's1', organizationId: ORG, type: 'CUSTOM_REPORT', definitionId: 'gone' });
    await expect(reports.updateSchedule('s1', ORG, { isActive: true }, 'u')).rejects.toThrow('Relatório não encontrado');
    expect(prisma.reportSchedule.update).not.toHaveBeenCalled();
    await reports.updateSchedule('s1', ORG, { isActive: false }, 'u');
    expect(prisma.reportSchedule.update).toHaveBeenCalledTimes(1);
  });

  it('refuses a project filter from another organisation', async () => {
    const { advanced, prisma } = setup();
    await expect(advanced.create(ORG, 'u', { name: 'n', config: { sections: [{ key: 'tasks', projectId: 'foreign' }] } }))
      .rejects.toThrow(BadRequestException);
    expect(prisma.project.count.mock.calls[0][0].where).toEqual({ organizationId: ORG, id: { in: ['foreign'] } });
  });

  it('switches off, without deleting, the schedules of a removed report', async () => {
    const { advanced, prisma } = setup({ definition: { id: 'd1', organizationId: ORG } });
    await advanced.remove(ORG, 'd1');
    expect(prisma.reportSchedule.updateMany).toHaveBeenCalledWith({ where: { organizationId: ORG, definitionId: 'd1' }, data: { isActive: false } });
  });

  it('does not find a report of another organisation', async () => {
    const { advanced, prisma } = setup();
    await expect(advanced.find(ORG, 'x')).rejects.toThrow(NotFoundException);
    expect(prisma.reportDefinition.findFirst).toHaveBeenCalledWith({ where: { id: 'x', organizationId: ORG } });
  });
});

describe('Advanced reporting – building', () => {
  const now = new Date('2026-12-04T10:00:00Z');

  it('compares with the record of a month before and keeps only the chosen indicators', async () => {
    const records = [{ day: day('2026-11-04'), values: { compliance_score: 60, incidents_open: 9 } }];
    const { advanced, prisma } = setup({ records });
    const report = await advanced.build(ORG, parseConfig({ indicators: ['compliance_score'], compare: 'month' }), pt, now);
    expect(report.comparedWith).toBe('2026-11-04');
    expect(report.indicators).toEqual([
      { key: 'compliance_score', label: 'Pontuação de conformidade', unit: '%', value: 75, change: { previous: 60, difference: 15, trend: 'better' } },
    ]);
    expect(report.history).toEqual([{ day: '2026-11-04', values: { compliance_score: 60 } }]);
    expect(prisma.metricSnapshot.upsert.mock.calls[0][0].where).toEqual({ organizationId_day: { organizationId: ORG, day: day('2026-12-04') } });
  });

  it('only lists records of the caller organisation, with the filters chosen', async () => {
    const { advanced, prisma } = setup();
    await advanced.build(ORG, parseConfig({
      sections: [{ key: 'risks', statuses: ['ASSESSED'], limit: 3 }, { key: 'tasks' }, { key: 'evidence' }, { key: 'audits' }, { key: 'findings' }, { key: 'capas' }],
    }), pt, now);
    // the first call of each model is the one that measures the indicators
    const where = (model: string) => prisma[model].findMany.mock.calls.at(-1)[0].where;
    expect(prisma.risk.findMany.mock.calls.at(-1)[0]).toMatchObject({ where: { organizationId: ORG, status: { in: ['ASSESSED'] } }, take: 3, orderBy: { inherentScore: 'desc' } });
    const ofOrg = { OR: [{ organizationId: ORG }, { project: { organizationId: ORG } }] };
    expect(where('task')).toEqual({ project: { organizationId: ORG } });
    expect(where('evidence')).toEqual({ OR: [{ project: { organizationId: ORG } }, { projectId: null, uploadedBy: { organizationId: ORG } }] });
    expect(where('audit')).toEqual(ofOrg);
    expect(where('finding')).toEqual({ audit: ofOrg });
    expect(where('capa')).toEqual({ createdBy: { organizationId: ORG } });
  });

  it('records the day of every organisation with the add-on', async () => {
    const { advanced, prisma } = setup();
    await advanced.recordDay();
    expect(prisma.licenseAddon.findMany.mock.calls[0][0].where).toEqual({ addonKey: 'advanced_reporting', enabled: true, OR: [{ expiresAt: null }, { expiresAt: { gt: expect.any(Date) } }] });
    expect(prisma.metricSnapshot.upsert).toHaveBeenCalledTimes(1);
  });
});

describe('Advanced reporting – scheduled email', () => {
  it('asks for the add-on to attach the file or send a saved report, not to switch it off', async () => {
    const { reports, prisma } = setup({ addon: false, levels: { projects: 1, risks: 1, tasks: 1, evidence: 1, audits: 1, capa: 1 } });
    await expect(reports.createSchedule(ORG, 'u', { name: 'n', attachFile: true })).rejects.toThrow(ForbiddenException);
    await expect(reports.createSchedule(ORG, 'u', { name: 'n', definitionId: 'd1' })).rejects.toThrow(ForbiddenException);
    await reports.createSchedule(ORG, 'u', { name: 'n', attachFile: false, definitionId: null });
    expect(prisma.reportSchedule.create.mock.calls[0][0].data).toMatchObject({ attachFile: false, definitionId: null });
  });

  it('does not run a saved report once the add-on ends', async () => {
    const { reports, prisma } = setup({ addon: false });
    prisma.reportSchedule.findMany.mockResolvedValue([{ id: 's1', organizationId: ORG, definitionId: 'd1', frequency: 'WEEKLY', recipients: ['a@x.pt'] }]);
    await reports.runScheduledReports();
    expect(prisma.report.create).not.toHaveBeenCalled();
    expect(prisma.reportSchedule.update.mock.calls[0][0].data.nextRunAt.getTime()).toBeGreaterThan(Date.now());
  });

  it.each([
    [true, 1],
    [false, 0],
  ])('attaches the file only while the add-on is active (%s)', async (addon, files) => {
    const { reports, prisma, mail } = setup({ addon });
    prisma.reportSchedule.findMany.mockResolvedValue([{
      id: 's1', organizationId: ORG, type: 'RISK_REGISTER', format: 'PDF', frequency: 'WEEKLY', name: 'Semanal <b>',
      recipients: ['a@x.pt'], attachFile: true, parameters: { language: 'en' },
    }]);
    await reports.runScheduledReports();
    expect(mail.sendDocument).toHaveBeenCalledTimes(1);
    const [to, subject, html, attachment] = mail.sendDocument.mock.calls[0];
    expect(to).toBe('a@x.pt');
    expect(subject).toBe('[iComply] Risk Register — Semanal <b>');
    expect(html).toContain('Report available');
    expect(html).not.toContain('<b>');
    expect(attachment ? 1 : 0).toBe(files);
  });
});
