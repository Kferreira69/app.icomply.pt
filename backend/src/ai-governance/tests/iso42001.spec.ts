import { ISO_42001_CATALOG, MOVED_TO, SAME_MEANING } from '../iso42001.catalog';
import { isUpToDate, planMigration, presentControls, type ControlRow } from '../iso42001.migration';

const OLD_CODES = [
  '4.1', '4.2', '4.3', '4.4', '5.1', '5.2', '5.3', '6.1', '6.1.1', '6.1.2', '6.1.3', '6.2', '7.1', '7.2', '7.3', '7.4', '7.5',
  '8.1', '8.2', '8.3', '8.4', '8.5', '8.6', '8.7', '9.1', '9.2', '9.3', '10.1', '10.2',
  'A.2.2', 'A.2.3', 'A.2.4', 'A.3.1', 'A.3.2', 'A.4.1', 'A.4.2', 'A.5.1', 'A.5.2', 'A.5.3', 'A.6.1', 'A.6.2', 'A.6.2.3',
  'A.7.1', 'A.8.1', 'A.8.2', 'A.9.1', 'A.9.2', 'A.9.3', 'A.10.1',
];

const row = (controlCode: string, over: Partial<ControlRow> = {}): ControlRow =>
  ({ id: `id-${controlCode}`, controlCode, title: `old ${controlCode}`, status: 'NOT_STARTED', applicable: true, ...over });

/** Applies a plan to rows in memory, refusing duplicate codes as the database would. */
function apply(rows: ControlRow[], plan: ReturnType<typeof planMigration>): ControlRow[] {
  const out = rows.map(r => ({ ...r }));
  for (const step of [...plan.retire, ...plan.update]) Object.assign(out.find(r => r.id === step.id)!, step.data);
  for (const data of plan.create) out.push({ id: `new-${data.controlCode}`, ...(data as any) });
  expect(new Set(out.map(r => r.controlCode)).size).toBe(out.length);
  return out;
}

describe('ISO/IEC 42001 catalogue', () => {
  it('has the clauses of the standard and the 38 Annex A controls, without repeats', () => {
    const codes = ISO_42001_CATALOG.map(c => c.controlCode);
    expect(new Set(codes).size).toBe(codes.length);
    expect(codes.filter(c => c.startsWith('A.'))).toHaveLength(38);
    expect(codes).toEqual(expect.arrayContaining(['6.1.4', '6.3', '8.4', 'A.6.2.8']));
    for (const gone of ['8.5', '8.6', '8.7', 'A.3.1', 'A.10.1']) expect(codes).not.toContain(gone);
  });

  it('says what happens to every code of the previous list', () => {
    for (const code of OLD_CODES) expect(SAME_MEANING.has(code) || code in MOVED_TO).toBe(true);
    const codes = new Set(ISO_42001_CATALOG.map(c => c.controlCode));
    for (const target of Object.values(MOVED_TO)) if (target) expect(codes.has(target)).toBe(true);
  });
});

describe('migration of an organisation’s list', () => {
  it('creates the whole catalogue for a new organisation, once', () => {
    const plan = planMigration([]);
    expect(plan.create).toHaveLength(ISO_42001_CATALOG.length);
    expect(isUpToDate(planMigration(apply([], plan)))).toBe(true);
  });

  it('keeps what was written, retires the wrong items and never claims implementation by itself', () => {
    const before = OLD_CODES.map(c => row(c));
    const set = (code: string, over: Partial<ControlRow>) => Object.assign(before.find(r => r.controlCode === code)!, over);
    set('5.2', { status: 'IMPLEMENTED', implementationNotes: 'política aprovada', owner: 'Ana' });
    set('A.8.1', { status: 'IMPLEMENTED', implementationNotes: 'revisão humana', evidence: 'ata 3' });
    set('A.8.2', { status: 'NOT_APPLICABLE', applicable: false, justification: 'não usamos' });
    set('A.5.2', { status: 'PLANNED', implementationNotes: 'contrato de dados' });
    const after = apply(before, planMigration(before));
    const get = (code: string) => after.find(r => r.controlCode === code)!;

    expect(after.length).toBeGreaterThan(before.length); // nothing removed
    expect(get('5.2')).toMatchObject({ status: 'IMPLEMENTED', implementationNotes: 'política aprovada', owner: 'Ana' });
    expect(get('ANT-A.8.1')).toMatchObject({ status: 'IMPLEMENTED', implementationNotes: 'revisão humana' });
    expect(get('A.9.2')).toMatchObject({ status: 'IN_PROGRESS', applicable: true, evidence: 'ata 3' });
    expect(get('A.9.2').implementationNotes).toContain('revisão humana');
    expect(get('A.9.2').implementationNotes).toContain('não usamos');
    // the new A.5.2 is a different control from the old one: it starts empty, the text went to A.7.3
    expect(get('A.5.2')).toMatchObject({ status: 'NOT_STARTED' });
    expect(get('A.5.2').implementationNotes).toBeUndefined();
    expect(get('A.7.3')).toMatchObject({ status: 'PLANNED' });
    expect(isUpToDate(planMigration(after))).toBe(true);
  });

  it('shows the standard in order, then only the previous items that have something written', () => {
    const before = [row('A.8.1', { implementationNotes: 'x' }), row('A.8.2'), row('10.1'), row('4.1')];
    const shown = presentControls(apply(before, planMigration(before)));
    expect(shown[0].controlCode).toBe('4.1');
    expect(shown.filter(r => r.retiredAt).map(r => r.controlCode)).toEqual(['ANT-A.8.1']);
    expect(shown.filter(r => !r.retiredAt)).toHaveLength(ISO_42001_CATALOG.length);
  });
});
