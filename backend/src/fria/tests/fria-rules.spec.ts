import {
  applicability, emptyContent, missingElements, parseContent, reviewDue, reviewOverdue, toNotify,
} from '../fria-rules';

const group = { id: 'g1', name: 'Candidatos a emprego' };
const risk = { description: 'Exclusão injusta', rights: ['NON_DISCRIMINATION'], groupIds: ['g1'], likelihood: 3, severity: 4 };
const complete = () => parseContent({
  area: 'H_EMPLOYMENT', deployer: 'PUBLIC_BODY', process: 'Triagem de candidaturas', periodStart: '2027-12-02',
  frequency: 'DAILY', groups: [group], providerInfo: 'Instruções do prestador, secção 4', risks: [risk],
  oversight: 'Revisão humana de cada exclusão', response: 'Suspender o sistema', governance: 'Comissão de IA',
  complaints: 'Formulário e provedor', conclusion: 'PROCEED',
});

describe('whether art. 27(1) asks for the assessment', () => {
  const base = { area: 'H_EMPLOYMENT' as const, deployer: null, point5b: false, point5c: false };

  it('is not known without the area, or without the kind of deployer', () => {
    expect(applicability({ ...base, area: null })).toBe('UNDETERMINED');
    expect(applicability(base)).toBe('UNDETERMINED');
  });

  it('is asked of public bodies and of private providers of public services', () => {
    expect(applicability({ ...base, deployer: 'PUBLIC_BODY' })).toBe('REQUIRED');
    expect(applicability({ ...base, deployer: 'PUBLIC_SERVICE' })).toBe('REQUIRED');
    expect(applicability({ ...base, deployer: 'OTHER' })).toBe('NOT_REQUIRED');
  });

  it('is asked of anyone for credit scoring and life or health insurance pricing', () => {
    const five = { ...base, area: 'H_ESSENTIAL_SERVICES' as const, deployer: 'OTHER' as const };
    expect(applicability({ ...five, point5b: true })).toBe('REQUIRED');
    expect(applicability({ ...five, point5c: true })).toBe('REQUIRED');
    expect(applicability(five)).toBe('NOT_REQUIRED');
  });

  it('leaves out critical infrastructure and what is not in Annex III', () => {
    expect(applicability({ ...base, area: 'H_CRITICAL_INFRA', deployer: 'PUBLIC_BODY' })).toBe('NOT_REQUIRED');
    expect(applicability({ ...base, area: 'NOT_ANNEX_III', deployer: 'PUBLIC_BODY' })).toBe('NOT_REQUIRED');
  });
});

describe('the answers', () => {
  it('may be saved bit by bit, keeping what was not sent', () => {
    const first = parseContent({ process: 'Triagem' });
    const second = parseContent({ frequency: 'DAILY' }, first);
    expect(second.process).toBe('Triagem');
    expect(second.frequency).toBe('DAILY');
  });

  it('refuses values outside the lists, bad dates and a period that ends before it starts', () => {
    expect(() => parseContent({ area: 'X' })).toThrow();
    expect(() => parseContent({ periodStart: '2027-02-30' })).toThrow('data inválida');
    expect(() => parseContent({ periodStart: '2027-02-02', periodEnd: '2027-01-01' })).toThrow();
    expect(() => parseContent({ risks: [{ ...risk, likelihood: 6 }] })).toThrow();
    expect(() => parseContent({ risks: [{ ...risk, rights: ['OTHER'] }] })).toThrow();
    expect(() => parseContent({ risks: [{ ...risk, residualLikelihood: 2 }] })).toThrow();
    expect(() => parseContent({ groups: [{ id: 'g' }] })).toThrow();
    expect(() => parseContent([])).toThrow();
  });

  it('takes a removed group out of the risks that pointed at it', () => {
    const next = parseContent({ groups: [] }, complete());
    expect(next.risks[0].groupIds).toEqual([]);
    expect(missingElements(next)).toEqual(['GROUPS', 'RISKS']);
  });
});

describe('what is missing before approval', () => {
  it('is everything on an empty assessment', () => {
    expect(missingElements(emptyContent())).toHaveLength(8);
  });

  it('is nothing once the six elements of art. 27(1) and the conclusion are there', () => {
    expect(missingElements(complete())).toEqual([]);
  });

  it('asks for the grounds when the conclusion has conditions or is negative', () => {
    expect(missingElements(parseContent({ conclusion: 'CONDITIONS' }, complete()))).toEqual(['CONCLUSION']);
    expect(missingElements(parseContent({ conclusion: 'DO_NOT_DEPLOY', conclusionNotes: 'Não' }, complete()))).toEqual([]);
  });

  it('asks that each risk says which rights and which groups', () => {
    expect(missingElements(parseContent({ risks: [{ ...risk, rights: [] }] }, complete()))).toEqual(['RISKS']);
    expect(missingElements(parseContent({ providerInfo: '' }, complete()))).toEqual(['RISKS']);
  });
});

describe('review and notification', () => {
  const now = new Date('2028-03-01T10:00:00Z');
  const approved = { status: 'APPROVED', reminderStage: null, nextReviewAt: new Date('2028-03-20T12:00:00Z') };

  it('reminds 30 days before and once more after the date, never twice', () => {
    expect(reviewDue(approved, now)).toBe('SOON');
    expect(reviewDue({ ...approved, reminderStage: 'SOON' }, now)).toBeNull();
    const late = { ...approved, reminderStage: 'SOON', nextReviewAt: new Date('2028-02-28T12:00:00Z') };
    expect(reviewDue(late, now)).toBe('OVERDUE');
    expect(reviewDue({ ...late, reminderStage: 'OVERDUE' }, now)).toBeNull();
    expect(reviewDue({ ...approved, nextReviewAt: new Date('2028-06-01T12:00:00Z') }, now)).toBeNull();
    expect(reviewDue({ ...approved, status: 'DRAFT' }, now)).toBeNull();
  });

  it('is overdue only the day after', () => {
    expect(reviewOverdue({ status: 'APPROVED', nextReviewAt: new Date('2028-03-01T12:00:00Z') }, now)).toBe(false);
    expect(reviewOverdue({ status: 'APPROVED', nextReviewAt: new Date('2028-02-29T12:00:00Z') }, now)).toBe(true);
  });

  it('asks to notify a required assessment whose current version was not notified', () => {
    const f = { status: 'APPROVED', content: complete(), latest: { notifiedAt: null, notificationExempt: null } };
    expect(toNotify(f)).toBe(true);
    expect(toNotify({ ...f, latest: { notifiedAt: new Date(), notificationExempt: null } })).toBe(false);
    expect(toNotify({ ...f, latest: { notifiedAt: null, notificationExempt: 'Art. 46.º' } })).toBe(false);
    expect(toNotify({ ...f, status: 'DRAFT' })).toBe(false);
    expect(toNotify({ ...f, content: parseContent({ deployer: 'OTHER' }, f.content) })).toBe(false);
  });
});
