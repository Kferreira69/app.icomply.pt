import { CATALOG_VERSION, ISO_42001_CATALOG, MOVED_TO, SAME_MEANING, type CatalogItem } from './iso42001.catalog';

/*
 * Brings an organisation's ISO 42001 list to the catalogue of the standard without losing anything:
 *  - rows with the same meaning keep everything the customer wrote;
 *  - rows of the previous list that did not match the standard are RETIRED (kept, read-only), and what was written
 *    in them is copied to the right control. A status is never carried as "implemented": the meaning changed, so a
 *    person has to confirm it, and an exclusion (not applicable) has to be decided again.
 */

export interface ControlRow {
  id: string;
  controlCode: string;
  title: string;
  status: string;
  applicable: boolean;
  justification?: string | null;
  implementationNotes?: string | null;
  owner?: string | null;
  evidence?: string | null;
  targetDate?: Date | null;
  completedAt?: Date | null;
  catalogVersion?: string | null;
  retiredAt?: Date | null;
}

export interface MigrationPlan {
  retire: { id: string; data: Record<string, unknown> }[];
  update: { id: string; data: Record<string, unknown> }[];
  create: Record<string, unknown>[];
}

const STATUS_PT: Record<string, string> = {
  NOT_STARTED: 'não iniciado', PLANNED: 'planeado', IN_PROGRESS: 'em curso', IMPLEMENTED: 'implementado', NOT_APPLICABLE: 'não aplicável',
};

export function hasUserData(r: ControlRow): boolean {
  return r.status !== 'NOT_STARTED' || r.applicable === false
    || !!(r.justification || r.implementationNotes || r.owner || r.evidence || r.targetDate || r.completedAt);
}

/** What was written in the previous items that now belongs to one control. */
function carried(rows: ControlRow[]) {
  const notes = rows.map(r => [
    `Trazido da lista anterior (${r.controlCode} ${r.title}; estava: ${STATUS_PT[r.status] ?? r.status}${r.applicable ? '' : ', marcado como não aplicável'}). Confirmar neste controlo.`,
    r.implementationNotes,
    r.justification ? `Justificação: ${r.justification}` : null,
  ].filter(Boolean).join('\n')).join('\n\n');
  const started = rows.map(r => r.status).filter(s => ['PLANNED', 'IN_PROGRESS', 'IMPLEMENTED'].includes(s));
  const dates = rows.map(r => r.targetDate).filter((d): d is Date => !!d).sort((a, b) => a.getTime() - b.getTime());
  return {
    notes,
    status: !started.length ? 'NOT_STARTED' : started.every(s => s === 'PLANNED') ? 'PLANNED' : 'IN_PROGRESS',
    owner: rows.find(r => r.owner)?.owner ?? null,
    evidence: rows.map(r => r.evidence).filter(Boolean).join('\n') || null,
    targetDate: dates[0] ?? null,
  };
}

export function planMigration(rows: ControlRow[], now: Date = new Date()): MigrationPlan {
  const plan: MigrationPlan = { retire: [], update: [], create: [] };
  const current = new Map<string, ControlRow | null>(); // code → existing row that stays (null: to be created)
  const moved = new Map<string, ControlRow[]>();        // new code → previous rows with something written
  const byCode = new Map<string, CatalogItem>(ISO_42001_CATALOG.map(c => [c.controlCode, c]));

  for (const row of rows) {
    if (row.retiredAt) continue;
    const item = byCode.get(row.controlCode);
    if (row.catalogVersion === CATALOG_VERSION || (!row.catalogVersion && item && SAME_MEANING.has(row.controlCode))) {
      current.set(row.controlCode, row);
      continue;
    }
    // an item of the previous list that is not in the standard under that code
    plan.retire.push({ id: row.id, data: { controlCode: `ANT-${row.controlCode}`, retiredAt: now, catalogVersion: 'anterior' } });
    const target = MOVED_TO[row.controlCode];
    if (target && hasUserData(row)) moved.set(target, [...(moved.get(target) ?? []), row]);
  }

  for (const item of ISO_42001_CATALOG) {
    const row = current.get(item.controlCode);
    const from = moved.get(item.controlCode);
    const extra = from ? carried(from) : null;
    const base = { clause: item.clause, title: item.title, catalogVersion: CATALOG_VERSION };
    if (!row) {
      plan.create.push({
        controlCode: item.controlCode, ...base, applicable: true, status: extra?.status ?? 'NOT_STARTED',
        ...(extra ? { implementationNotes: extra.notes, owner: extra.owner, evidence: extra.evidence, targetDate: extra.targetDate } : {}),
      });
      continue;
    }
    const data: Record<string, unknown> = {};
    if (row.catalogVersion !== CATALOG_VERSION) Object.assign(data, base);
    if (extra) {
      data.implementationNotes = [row.implementationNotes, extra.notes].filter(Boolean).join('\n\n');
      if (!hasUserData(row)) Object.assign(data, { status: extra.status, owner: extra.owner, evidence: extra.evidence, targetDate: extra.targetDate });
    }
    if (Object.keys(data).length) plan.update.push({ id: row.id, data });
  }
  return plan;
}

export const isUpToDate = (plan: MigrationPlan) => !plan.retire.length && !plan.update.length && !plan.create.length;

/** Current controls in the order of the standard, then the retired items that have something written. */
export function presentControls<T extends ControlRow>(rows: T[]): T[] {
  const order = new Map(ISO_42001_CATALOG.map((c, i) => [c.controlCode, i]));
  const current = rows.filter(r => !r.retiredAt).sort((a, b) => (order.get(a.controlCode) ?? 999) - (order.get(b.controlCode) ?? 999));
  const previous = rows.filter(r => r.retiredAt && hasUserData(r)).sort((a, b) => a.controlCode.localeCompare(b.controlCode, 'en', { numeric: true }));
  return [...current, ...previous];
}
