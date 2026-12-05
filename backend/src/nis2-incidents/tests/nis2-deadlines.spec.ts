import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import * as ts from 'typescript';

// The deadline rules live in the frontend, which has no test runner of its own.
const file = join(__dirname, '..', '..', '..', '..', 'frontend', 'src', 'lib', 'nis2-deadlines.ts');

// the frontend is absent when the backend is built on its own (Docker image)
(existsSync(file) ? describe : describe.skip)('NIS2 notification deadlines on screen', () => {
  const load = () => {
    const exports: any = {};
    const code = ts.transpileModule(readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
    new Function('exports', code)(exports);
    return exports;
  };
  const HOUR = 3600000;
  const detectionDate = '2026-12-01T00:00:00Z';
  const after = (hours: number) => new Date(detectionDate).getTime() + hours * HOUR;
  const sent = '2026-12-01T10:00:00Z';

  it('is not late after 72 hours when the early warning and the initial report are on record', () => {
    const { isOverdue, nextDeadline } = load();
    const incident = { detectionDate, earlyWarningAt: sent, initialReportAt: sent };
    expect(isOverdue(incident, after(100))).toBe(false);
    expect(isOverdue(incident, after(30 * 24 + 1))).toBe(true);
    expect(nextDeadline(incident)).toBe(after(30 * 24));
  });

  it('is late as soon as a missing notification passes its own deadline', () => {
    const { isOverdue } = load();
    expect(isOverdue({ detectionDate }, after(23))).toBe(false);
    expect(isOverdue({ detectionDate }, after(25))).toBe(true);
    expect(isOverdue({ detectionDate, earlyWarningAt: sent }, after(71))).toBe(false);
    expect(isOverdue({ detectionDate, earlyWarningAt: sent }, after(73))).toBe(true);
  });

  it('only offers the next stage to be recorded', () => {
    const { canRegister, nextDeadline } = load();
    const stages = ['EARLY_WARNING', 'INITIAL_REPORT', 'FINAL_REPORT'];
    expect(stages.map(s => canRegister({ detectionDate }, s))).toEqual([true, false, false]);
    expect(stages.map(s => canRegister({ detectionDate, earlyWarningAt: sent }, s))).toEqual([false, true, false]);
    const done = { detectionDate, earlyWarningAt: sent, initialReportAt: sent, finalReportAt: sent };
    expect(stages.map(s => canRegister(done, s))).toEqual([false, false, false]);
    expect(nextDeadline(done)).toBeNull();
  });
});
