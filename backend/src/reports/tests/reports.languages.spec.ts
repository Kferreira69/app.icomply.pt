// Every report, in every language, with records and without: it is written, and no sentence is left untranslated.
import * as fs from 'fs';
import * as path from 'path';
import { LANGS } from '../../common/i18n/language';
import { AdvancedReportingService } from '../advanced/advanced.service';
import { boardDocuments, withApprovals } from '../report-board-pack';
import { approvalDoneEmail, approvalRequestEmail } from '../report-email';
import { conflicts, missing, translationsOf } from '../report-i18n';
import { ALL_KINDS, ReportDoc } from '../report-model';
import { reportPdf } from '../report-pdf';
import { reportWorkbook } from '../report-excel';
import { ReportsService } from '../reports.service';

const ORG = 'org-1';
const past = new Date('2026-01-10T10:00:00Z');
const future = new Date('2027-06-10T10:00:00Z');
const who = { id: 'u1', firstName: 'Ana', lastName: 'Silva' };

function records(): Record<string, any[]> {
  const framework = { id: 'f1', name: 'ISO 27001', code: 'ISO27001', version: '2022' };
  const finding = {
    id: 'fd1', title: 'F', description: 'D', severity: 'MAJOR', status: 'OPEN', dueDate: past, createdAt: past, closedAt: null,
    capas: [], control: null, requirement: null, audit: { title: 'A' },
  };
  const audit = {
    id: 'a1', title: 'A', type: 'INTERNAL', status: 'COMPLETED', startDate: past, endDate: past, completedAt: past, createdAt: past,
    score: 80, scope: 'S', objectives: null, leadAuditor: null, summary: null, project: { name: 'P' }, participants: [{ user: who }],
    findings: [finding], _count: { findings: 1 }, organization: { name: 'Org' },
  };
  const day = (offset: number) => ({ day: new Date(Date.now() - offset * 86_400_000), values: { compliance_score: 60, risks_open: 3, risks_critical: 1, risks_high: 1, tasks_overdue: 2, findings_open: 4, capas_open: 1, capas_overdue: 1, audits_completed: 1, incidents_open: 0 } });
  return {
    organization: [{ id: ORG, name: 'Org' }],
    framework: [framework],
    project: [{ id: 'p1', name: 'P', status: 'ACTIVE', complianceScore: 40, targetDate: future, frameworkId: 'f1', framework }],
    control: [{ id: 'c1', code: 'A.5.1', title: 'C', frameworkId: 'f1', framework }, { id: 'c2', code: 'A.5.2', title: 'C2', frameworkId: 'f1', framework }],
    task: [{ id: 't1', controlId: 'c1', title: 'T', status: 'IN_PROGRESS', priority: 'HIGH', dueDate: past, completedAt: null, createdAt: past, projectId: 'p1', project: { name: 'P' }, assignee: who, _count: { evidences: 0 } }],
    risk: [{ id: 'r1', title: 'R', category: null, status: 'ASSESSED', inherentScore: 20, residualScore: 8, likelihood: 'LIKELY', impact: 'MAJOR', owner: who, treatmentType: 'MITIGATE', treatmentPlan: null, createdAt: past, closedAt: null, project: null }],
    evidence: [{ id: 'e1', controlId: 'c1', title: 'E', status: 'APPROVED', expiresAt: past, createdAt: past, projectId: 'p1', project: { name: 'P' }, uploadedBy: who }],
    audit: [audit],
    finding: [finding],
    capa: [
      { id: 'k1', title: 'K', status: 'OPEN', dueDate: past, createdAt: past, closedAt: null, assignee: who, finding: { title: 'F', severity: 'MAJOR', audit: { title: 'A' } } },
      { id: 'k2', title: 'K2', status: 'CLOSED', dueDate: past, createdAt: past, closedAt: new Date('2026-02-10'), assignee: null, finding: null },
    ],
    soaControl: [
      { controlCode: 'A.5.1', title: 'S', theme: 'ORGANIZATIONAL', status: 'PARTIALLY_IMPLEMENTED', applicable: true, owner: null, targetDate: past, justification: null },
      { controlCode: 'A.7.1', title: 'S2', theme: 'PHYSICAL', status: 'NOT_STARTED', applicable: false, owner: null, targetDate: null, justification: null },
    ],
    vendor: [{ id: 'v1', name: 'V', category: 'Cloud Services', riskLevel: 'HIGH', status: 'ACTIVE', dataProcessor: true, lastAssessedAt: null, nextReviewAt: past, contractEnd: past, createdAt: past, assessments: [], questionnaires: [{ title: 'Q', status: 'SENT', score: null, expiresAt: past, completedAt: null, createdAt: past }], dpaSignedAt: null }],
    policy: [{ id: 'po1', title: 'Pol', status: 'APPROVED', category: 'DATA_PROTECTION', version: '1.0', approvedAt: past, reviewDate: past, expiresAt: past, owner: who, acknowledgments: [] }],
    user: [who],
    dataProcessingActivity: [{ id: 'd1', name: 'Act', purpose: 'p', legalBasis: 'CONTRACT', dataCategories: ['x'], retentionPeriod: '5 anos', internationalTransfers: true, transferCountries: ['US'], transferSafeguards: null, status: 'ACTIVE', reviewDate: past }],
    dpia: [{ id: 'dp1', title: 'D', status: 'DRAFT', outcome: 'HIGH_RISK_PROCEED', reviewedAt: null, activity: { name: 'Act' } }],
    breachNotification: [{ id: 'b1', title: 'B', discoveredAt: past, affectedDataSubjects: 3, severity: 'HIGH', status: 'ASSESSING', supervisoryAuthorityNotifiedAt: null, dataSubjectsNotifiedAt: null }],
    dataSubjectRequest: [
      { id: '11111111-aaaa', requestType: 'ACCESS', status: 'IN_PROGRESS', receivedAt: past, dueAt: past, respondedAt: null, extendedAt: past, subjectName: 'Segredo' },
      { id: '22222222-bbbb', requestType: 'ERASURE', status: 'COMPLETED', receivedAt: past, dueAt: future, respondedAt: new Date('2026-01-20'), extendedAt: null },
    ],
    nis2IncidentNotification: [{ id: 'n1', incidentRef: 'N-1', title: 'N', detectionDate: past, severity: 'MAJOR', status: 'DRAFT', earlyWarningAt: null, initialReportAt: null, finalReportAt: null }],
    doraIncident: [{ id: 'do1', title: 'DO', detectedAt: past, resolvedAt: past, severity: 'MAJOR', status: 'RESOLVED', reportedToRegulator: false, estimatedLoss: 1000 }],
    itsmIncident: [{ id: 'i1', incidentId: 'INC-1', title: 'I', category: 'HARDWARE', priority: 'P1', status: 'RESOLVED', createdAt: past, resolvedAt: new Date('2026-01-11'), closedAt: null, slaBreached: true }],
    metricSnapshot: [day(35), day(2)],
    reportDefinition: [{
      id: 'def1', name: 'Mensal da direção',
      config: { indicators: ['compliance_score', 'risks_open'], compare: 'month', sections: ['risks', 'tasks', 'evidence', 'audits', 'findings', 'capas'].map((key) => ({ key, statuses: [], projectId: null, sort: 'title', direction: 'asc', limit: 1 })) },
    }],
  };
}

function service(data: Record<string, any[]>) {
  const prisma: any = new Proxy({}, {
    get: (_t, model: string) => ({
      findMany: async () => data[model] ?? [],
      findFirst: async () => data[model]?.[0] ?? null,
      findUnique: async () => data[model]?.[0] ?? null,
      count: async () => (data[model] ?? []).length,
      upsert: async () => ({}),
    }),
  });
  const metrics: any = { getComplianceScore: async () => 72 };
  const advanced = new AdvancedReportingService(prisma, { hasActiveAddon: async () => true } as any, metrics, {} as any);
  return new ReportsService(prisma, {} as any, {} as any, { get: () => undefined } as any, metrics, advanced, {} as any, { mode: () => 'log' } as any);
}

const CASES: [string, Record<string, any>][] = [
  ...ALL_KINDS.map((kind): [string, Record<string, any>] => [kind, kind === 'CUSTOM_REPORT' ? { definitionId: 'def1' } : {}]),
  ['AUDIT_REPORT', { auditId: 'a1' }],
];

const text = (doc: ReportDoc) => JSON.stringify(doc);

describe('reports in four languages', () => {
  it('has no sentence translated in two different ways', () => {
    expect(conflicts).toEqual([]);
  });

  it('translates every sentence written in the source', () => {
    const root = path.join(__dirname, '..');
    const files = [...fs.readdirSync(root), ...fs.readdirSync(path.join(root, 'advanced')).map((f) => `advanced/${f}`)].filter((f) => f.endsWith('.ts'));
    const literal = /\btr(?:\.n)?\(\s*(?:[\w.]+\s*,\s*)?(?:[^'()]*\?\s*)?'((?:[^'\\\n]|\\.)+)'(?:\s*[:,]\s*'((?:[^'\\\n]|\\.)+)')?/g;
    const absent = files.flatMap((file) =>
      [...fs.readFileSync(path.join(root, file), 'utf8').matchAll(literal)]
        .flatMap((m) => [m[1], m[2]])
        .filter((s): s is string => !!s && !translationsOf(s))
        .map((s) => `${file}: ${s}`));
    expect(absent).toEqual([]);
  });

  it.each([['with records', records()], ['with none', { organization: [{ name: 'Org' }] } as Record<string, any[]>]])(
    'writes every report in every language %s',
    async (_label, data) => {
      const s = service(data);
      missing.clear();
      for (const [content, extra] of CASES) {
        if (!data.reportDefinition && (extra.definitionId || extra.auditId)) continue;
        const docs: ReportDoc[] = [];
        for (const language of LANGS) {
          const doc: ReportDoc = await (s as any).buildDocument(ORG, 'Org', content, { language, ...extra });
          expect(doc.lang).toBe(language);
          expect(doc.title).toBeTruthy();
          expect(text(doc)).not.toContain('undefined');
          expect(text(doc)).not.toContain('NaN');
          docs.push(doc);
        }
        // The same report, the same shape: only the words change.
        for (const doc of docs.slice(1)) expect(doc.sections.length).toBe(docs[0].sections.length);
        expect(docs[1].summary).not.toEqual(docs[0].summary);
        expect((await reportPdf(docs[3])).subarray(0, 4).toString()).toBe('%PDF');
        expect((await reportWorkbook(docs[2])).subarray(0, 2).toString()).toBe('PK');
      }
      expect([...missing]).toEqual([]);
    },
    120_000,
  );

  it.each([['with records', records()], ['with none', { organization: [{ name: 'Org' }] } as Record<string, any[]>]])(
    'writes the board pack in every language %s',
    async (_label, data) => {
      missing.clear();
      const prisma: any = (service(data) as any).prisma;
      const docs = await boardDocuments(
        { prisma, metrics: { getComplianceScore: async () => 72 }, organizationId: ORG, title: 'T', period: 'Q3', sections: [] },
        LANGS,
      );
      for (const language of LANGS) {
        const doc = withApprovals(
          docs[language],
          [{ name: 'Ana', email: 'a@x.pt', signedAt: past }, { name: 'Rui', email: 'r@x.pt' }],
          { at: past, reference: 'abc' },
        );
        // the ten sections and the approvals
        expect(doc.sections.length).toBe(11);
        expect(text(doc)).not.toContain('undefined');
        expect(text(doc)).not.toContain('NaN');
        expect(text(doc)).not.toContain('Segredo');
        expect(withApprovals(docs[language], []).notes.length).toBe(doc.notes.length);
        expect((await reportPdf(doc)).subarray(0, 4).toString()).toBe('%PDF');
        const notice = { lang: language, title: 'T', period: '', organization: 'O', link: 'https://x' };
        approvalRequestEmail({ ...notice, requester: 'Ana' });
        approvalDoneEmail(notice);
      }
      expect([...missing]).toEqual([]);
    },
    120_000,
  );

  it('never writes the name of a data subject', async () => {
    const doc = await (service(records()) as any).buildDocument(ORG, 'Org', 'GDPR_STATUS', { language: 'pt' });
    expect(text(doc)).not.toContain('Segredo');
  });
});
