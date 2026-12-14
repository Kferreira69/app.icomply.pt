import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import * as ts from 'typescript';
import { addWorkingDays, nis2Stages, regimeOf } from '../nis2-deadlines';

const HOUR = 3600000;
const at = (iso: string) => new Date(iso);
const detectionDate = '2026-12-01T00:00:00Z';
const after = (hours: number) => new Date(at(detectionDate).getTime() + hours * HOUR);
const sent = '2026-12-01T10:00:00Z';
const byKey = (stages: ReturnType<typeof nis2Stages>) => Object.fromEntries(stages.map((s) => [s.key, s]));

describe('which rule applies', () => {
  it('is the Portuguese one for Portugal and when no country is filled in', () => {
    expect([undefined, null, '', 'PT', ' pt ', 'Portugal'].map(regimeOf)).toEqual(Array(6).fill('PT'));
    expect(['ES', 'FR', 'Espanha'].map(regimeOf)).toEqual(Array(3).fill('EU'));
  });
});

describe('working days in Portugal', () => {
  // the day counted from does not count; the deadline is the end of the day, Lisbon time
  const due = (from: string, n: number) => addWorkingDays(at(from), n).toISOString();

  it('skips weekends', () => {
    expect(due('2026-03-06T12:00:00Z', 1)).toBe('2026-03-09T23:59:59.999Z'); // Friday → Monday
  });

  it.each([
    ['Ano Novo', '2026-12-31', '2027-01-04'],
    ['Sexta-feira Santa', '2027-03-25', '2027-03-29'],
    ['Liberdade', '2027-04-23', '2027-04-26'], // 25 April falls on a Sunday
    ['Corpo de Deus', '2027-05-26', '2027-05-28'],
    ['Dia de Portugal', '2027-06-09', '2027-06-11'],
    ['Assunção', '2028-08-14', '2028-08-16'],
    ['República', '2027-10-04', '2027-10-06'],
    ['Todos os Santos', '2027-10-29', '2027-11-02'],
    ['Restauração', '2026-11-30', '2026-12-02'],
    ['Imaculada Conceição', '2026-12-07', '2026-12-09'],
    ['Natal', '2026-12-24', '2026-12-28'],
  ])('skips %s', (_name, from, next) => {
    expect(due(`${from}T12:00:00Z`, 1).slice(0, 10)).toBe(next);
  });

  it('counts from the day it was in Lisbon, and ends at Lisbon midnight in summer', () => {
    // 23:30 UTC on 6 July is already 7 July in Lisbon
    expect(due('2027-07-06T23:30:00Z', 1)).toBe('2027-07-08T22:59:59.999Z');
  });

  it('gives thirty of them', () => {
    // from Monday 7 December 2026: 8 Dec, 25 Dec and 1 Jan are holidays
    expect(due('2026-12-07T09:00:00Z', 30).slice(0, 10)).toBe('2027-01-21');
  });
});

describe('Decreto-Lei 125/2025', () => {
  it('counts the 24 and 72 hours from the conclusion that the incident is significant', () => {
    const s = byKey(nis2Stages({ detectionDate, significantAt: after(5) }, 'PT'));
    expect(s.EARLY_WARNING.due).toEqual(after(29));
    expect(s.INITIAL_REPORT.due).toEqual(after(77));
    expect(byKey(nis2Stages({ detectionDate }, 'PT')).EARLY_WARNING.due).toEqual(after(24));
  });

  it('does not require the 72 hour update', () => {
    expect(byKey(nis2Stages({ detectionDate }, 'PT')).INITIAL_REPORT.required).toBe(false);
  });

  it('gives 24 hours after the impact ends, and the final report from that notification', () => {
    const open = byKey(nis2Stages({ detectionDate, earlyWarningAt: sent }, 'PT'));
    expect(open.IMPACT_END).toMatchObject({ due: null, canRegister: false });
    expect(open.FINAL_REPORT).toMatchObject({ due: null, canRegister: false });

    const ended = byKey(nis2Stages({ detectionDate, earlyWarningAt: sent, impactEndedAt: after(48) }, 'PT'));
    expect(ended.IMPACT_END).toMatchObject({ due: after(72), canRegister: true });

    const told = byKey(nis2Stages({ detectionDate, earlyWarningAt: sent, impactEndedAt: after(48), impactEndNotifiedAt: '2026-12-07T09:00:00Z' }, 'PT'));
    expect(told.FINAL_REPORT.due!.toISOString()).toBe('2027-01-21T23:59:59.999Z');
    expect(told.FINAL_REPORT.canRegister).toBe(true);
  });

  it('asks only for the end of impact when resolved within two hours of detection', () => {
    const s = byKey(nis2Stages({ detectionDate, resolvedAt: after(2), impactEndedAt: after(1) }, 'PT'));
    expect(Object.values(s).filter((x) => x.required).map((x) => x.key)).toEqual(['IMPACT_END']);
    expect(s.IMPACT_END.canRegister).toBe(true);
    const slower = byKey(nis2Stages({ detectionDate, resolvedAt: after(3), impactEndedAt: after(1) }, 'PT'));
    expect(slower.EARLY_WARNING.required).toBe(true);
    expect(slower.IMPACT_END.canRegister).toBe(false);
  });
});

describe('the directive, outside Portugal', () => {
  it('keeps 24 hours, 72 hours and one month, in order', () => {
    const s = nis2Stages({ detectionDate, significantAt: after(5), earlyWarningAt: sent }, 'EU');
    expect(s.map((x) => x.key)).toEqual(['EARLY_WARNING', 'INITIAL_REPORT', 'FINAL_REPORT']);
    expect(s.map((x) => x.due)).toEqual([after(24), after(72), at('2027-01-04T00:00:00Z')]);
    expect(s.map((x) => x.canRegister)).toEqual([false, true, false]);
  });
});

// What the screens make of the stages lives in the frontend, which has no test runner of its own.
const file = join(__dirname, '..', '..', '..', '..', 'frontend', 'src', 'lib', 'nis2-deadlines.ts');

// the frontend is absent when the backend is built on its own (Docker image)
(existsSync(file) ? describe : describe.skip)('NIS2 notification deadlines on screen', () => {
  const load = () => {
    const exports: any = {};
    const code = ts.transpileModule(readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
    new Function('exports', code)(exports);
    return exports;
  };
  const stage = (key: string, over: object) => ({ key, sentAt: null, due: after(24).toISOString(), required: true, canRegister: false, ...over });

  it('is late only for a required notification still missing after its deadline', () => {
    const { isOverdue, nextDeadline } = load();
    const incident = { stages: [stage('EARLY_WARNING', { sentAt: sent }), stage('INITIAL_REPORT', { required: false }), stage('IMPACT_END', { due: null })] };
    expect(isOverdue(incident, after(100).getTime())).toBe(false);
    expect(nextDeadline(incident)).toBeNull();
    const missing = { stages: [stage('EARLY_WARNING', {}), stage('FINAL_REPORT', { due: after(500).toISOString() })] };
    expect(isOverdue(missing, after(23).getTime())).toBe(false);
    expect(isOverdue(missing, after(25).getTime())).toBe(true);
    expect(nextDeadline(missing)).toBe(after(24).getTime());
  });

  it('offers what the server says can be recorded', () => {
    const { canRegister } = load();
    const incident = { stages: [stage('EARLY_WARNING', { canRegister: true }), stage('FINAL_REPORT', {})] };
    expect([canRegister(incident, 'EARLY_WARNING'), canRegister(incident, 'FINAL_REPORT'), canRegister(incident, 'IMPACT_END')]).toEqual([true, false, false]);
  });
});
