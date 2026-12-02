import { cleanSections, QUESTIONNAIRE_SECTIONS } from '../questionnaire-catalog';
import { evaluate, riskLevelFor, isScored } from '../scoring';
import { addMonths } from '../../vendors/review-schedule';
import { reminderDue } from '../../vendors/vendor-reviews.service';

/** Answers every question with the option that scores best (or worst). */
const answerAll = (best: boolean) =>
  QUESTIONNAIRE_SECTIONS.flatMap((s) =>
    s.questions.filter(isScored).map((q) => {
      let answer: string;
      if (q.favourable) answer = best ? q.favourable : q.favourable === 'Sim' ? 'Não' : 'Sim';
      else {
        const sorted = Object.entries(q.points!).sort((a, b) => b[1] - a[1]);
        answer = (best ? sorted[0] : sorted[sorted.length - 1])[0];
      }
      return { sectionKey: s.key, questionKey: q.key, answer };
    }),
  );

describe('vendor questionnaire scoring', () => {
  it('gives 100 to the safest answers and 0 to the worst', () => {
    expect(evaluate(QUESTIONNAIRE_SECTIONS, answerAll(true))).toMatchObject({ score: 100, riskLevel: 'LOW', attention: 0 });
    expect(evaluate(QUESTIONNAIRE_SECTIONS, answerAll(false))).toMatchObject({ score: 0, riskLevel: 'CRITICAL' });
  });

  it('treats "yes" to past incidents as bad and subprocessors as neutral', () => {
    const e = evaluate(QUESTIONNAIRE_SECTIONS, [
      { sectionKey: 'compliance', questionKey: 'incident_history', answer: 'Sim' },
      { sectionKey: 'data_processing', questionKey: 'subprocessors', answer: 'Sim' },
    ], { countUnanswered: false });
    expect(e.score).toBe(0);
    const sub = e.sections.find((s) => s.key === 'data_processing')!.questions.find((q) => q.key === 'subprocessors')!;
    expect(sub).toMatchObject({ status: 'info', points: null });
  });

  it('scores choices option by option', () => {
    const only = (sectionKey: string, questionKey: string, answer: string) =>
      evaluate(QUESTIONNAIRE_SECTIONS, [{ sectionKey, questionKey, answer }], { countUnanswered: false }).score;
    expect(only('data_security', 'penetration_testing', 'Nunca')).toBe(0);
    expect(only('data_processing', 'breach_notification', '48 horas')).toBe(75);
    expect(only('organization', 'certifications', 'ISO 9001,SOC 2')).toBe(100);
    expect(only('organization', 'certifications', 'Nenhuma')).toBe(0);
  });

  it('has no score when nothing that scores was answered', () => {
    expect(evaluate(QUESTIONNAIRE_SECTIONS, []).score).toBeNull();
    expect(evaluate(QUESTIONNAIRE_SECTIONS, [{ sectionKey: 'organization', questionKey: 'employees', answer: '<10' }]).score).toBeNull();
  });

  it('keeps the risk thresholds', () => {
    expect([80, 79, 60, 40, 39].map(riskLevelFor)).toEqual(['LOW', 'MEDIUM', 'MEDIUM', 'HIGH', 'CRITICAL']);
  });
});

describe('custom templates', () => {
  const section = (q: any) => [{ label: 'S', questions: [q] }];

  it('keeps only what is allowed and creates the keys', () => {
    const [s] = cleanSections(section({ label: 'Cifram?', type: 'yesno', favourable: 'Sim', weight: 9, evil: 1 }));
    expect(s).toEqual({ key: 's1', label: 'S', questions: [{ key: 'q1', label: 'Cifram?', type: 'yesno', favourable: 'Sim', weight: 1 }] });
  });

  it('refuses unusable questionnaires', () => {
    expect(() => cleanSections([])).toThrow();
    expect(() => cleanSections(section({ label: '', type: 'text' }))).toThrow();
    expect(() => cleanSections(section({ label: 'A', type: 'file' }))).toThrow();
    expect(() => cleanSections(section({ label: 'A', type: 'select', options: ['só uma'] }))).toThrow();
    expect(() => cleanSections(section({ label: 'A', type: 'select', options: ['a,b', 'c'] }))).toThrow();
    expect(() => cleanSections(section({ label: 'A', type: 'select', options: ['a', 'b'], points: { a: 101 } }))).toThrow();
  });

  it('keeps the standard questionnaire valid', () => {
    const count = (s: typeof QUESTIONNAIRE_SECTIONS) => s.flatMap((x) => x.questions).length;
    expect(count(cleanSections(QUESTIONNAIRE_SECTIONS))).toBe(count(QUESTIONNAIRE_SECTIONS));
  });
});

describe('periodic reassessment', () => {
  it('adds months without spilling into the next one', () => {
    expect(addMonths(new Date('2026-01-31T10:00:00Z'), 1).toISOString()).toBe('2026-02-28T10:00:00.000Z');
    expect(addMonths(new Date('2026-12-02T00:00:00Z'), 12).toISOString()).toBe('2027-12-02T00:00:00.000Z');
  });

  it('reminds once before the date and once after it', () => {
    const next = new Date('2027-01-20');
    expect(reminderDue({ nextReviewAt: next, reviewRemindedAt: null }, new Date('2026-12-01'))).toBeNull();
    expect(reminderDue({ nextReviewAt: next, reviewRemindedAt: null }, new Date('2027-01-10'))).toBe('soon');
    expect(reminderDue({ nextReviewAt: next, reviewRemindedAt: new Date('2027-01-10') }, new Date('2027-01-11'))).toBeNull();
    expect(reminderDue({ nextReviewAt: next, reviewRemindedAt: new Date('2027-01-10') }, new Date('2027-01-21'))).toBe('overdue');
    expect(reminderDue({ nextReviewAt: next, reviewRemindedAt: new Date('2027-01-21') }, new Date('2027-01-22'))).toBeNull();
  });
});
