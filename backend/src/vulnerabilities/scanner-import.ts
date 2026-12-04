// ── Reading the CSV of a scanning tool ────────────────────────
// Column names of the common tools (Nessus, Qualys, OpenVAS/Greenbone, Defender) and of a spreadsheet made by hand.
import { createHash } from 'crypto';
import { BadRequestException } from '@nestjs/common';
import { decodeText, detectDelimiter, parseCsv } from './csv';
import { atNoon, Severity, severityFromCvss, today } from './vulnerability-rules';

export const IMPORT_MAX_BYTES = 5 * 1024 * 1024;
export const IMPORT_MAX_ROWS = 5000;

export const FIELDS = [
  'title', 'asset', 'severity', 'cvss', 'cve', 'port', 'protocol', 'description', 'solution', 'externalId',
  'discoveredAt', 'cvssVector',
] as const;
export type Field = (typeof FIELDS)[number];
export type Mapping = Partial<Record<Field, string>>;

// in order of preference
const ALIASES: Record<Field, string[]> = {
  title: ['titulo', 'title', 'name', 'nvt name', 'vulnerability', 'vulnerability name', 'vulnerabilidade', 'nome', 'plugin name'],
  asset: ['ativo', 'ativo afetado', 'asset', 'asset name', 'host', 'hostname', 'dns', 'ip', 'ip address', 'device name', 'devicename', 'servidor'],
  severity: ['gravidade', 'severity', 'risk', 'severidade', 'criticidade', 'vulnerability severity level'],
  cvss: ['cvss v3.0 base score', 'cvss v3 base score', 'cvss3.1 base', 'cvss3 base', 'cvss v4.0 base score', 'cvss', 'cvss score', 'cvss base score', 'cvss v2.0 base score', 'cvss base'],
  cve: ['cve', 'cves', 'cve id', 'cveid', 'cve ids'],
  port: ['porta', 'port'],
  protocol: ['protocolo', 'protocol', 'port protocol'],
  description: ['descricao', 'description', 'synopsis', 'summary', 'threat', 'vulnerability description'],
  solution: ['solucao', 'correcao', 'solution', 'recommendation', 'remediation', 'recommended security update'],
  externalId: ['plugin id', 'qid', 'nvt oid', 'id externo', 'external id'],
  discoveredAt: ['data', 'data de detecao', 'detetada em', 'detected', 'discovered', 'first detected', 'first discovered', 'first found', 'firstseentimestamp', 'first seen', 'timestamp'],
  cvssVector: ['cvss vector', 'cvss v3.0 vector', 'cvss3.1 vector', 'vetor cvss'],
};

export const normalise = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[_\s]+/g, ' ').trim();

const KNOWN = new Set(Object.values(ALIASES).flat());

export function suggestMapping(headers: string[]): Mapping {
  const byName = new Map(headers.map((h) => [normalise(h), h]));
  const mapping: Mapping = {};
  for (const field of FIELDS) {
    const found = ALIASES[field].find((alias) => byName.has(alias));
    if (found) mapping[field] = byName.get(found)!;
  }
  return mapping;
}

export function readTable(buffer: Buffer): { headers: string[]; rows: string[][]; headerLine: number } {
  const content = decodeText(buffer);
  if (content.includes('\u0000')) throw new BadRequestException('O ficheiro não é um CSV de texto');
  const all = parseCsv(content, detectDelimiter(content), IMPORT_MAX_ROWS + 40);
  // some tools write a few lines about the report before the column names
  let at = all.slice(0, 20).findIndex((r) => r.filter((c) => KNOWN.has(normalise(c))).length >= 2);
  if (at < 0) at = 0;
  const headers = (all[at] ?? []).map((h) => h.trim());
  const rows = all.slice(at + 1);
  if (headers.length < 2 || !rows.length) throw new BadRequestException('O ficheiro não tem colunas e linhas que se possam ler');
  if (rows.length > IMPORT_MAX_ROWS) {
    throw new BadRequestException(`Máximo de ${IMPORT_MAX_ROWS} linhas por ficheiro. Divida o ficheiro e importe por partes.`);
  }
  return { headers, rows, headerLine: at + 1 };
}

export function parseCvss(value: string): number | null {
  const m = /^\s*(\d{1,2}(?:[.,]\d+)?)/.exec(value);
  if (!m) return null;
  const n = Number(m[1].replace(',', '.'));
  return n >= 0 && n <= 10 ? Math.round(n * 10) / 10 : null;
}

const WORDS: Record<string, Severity> = {
  critical: 'CRITICAL', critica: 'CRITICAL', critico: 'CRITICAL', urgent: 'CRITICAL',
  high: 'HIGH', alta: 'HIGH', alto: 'HIGH', elevada: 'HIGH', elevado: 'HIGH',
  medium: 'MEDIUM', media: 'MEDIUM', medio: 'MEDIUM', moderate: 'MEDIUM', moderada: 'MEDIUM',
  low: 'LOW', baixa: 'LOW', baixo: 'LOW',
  info: 'INFO', informational: 'INFO', informativa: 'INFO', informativo: 'INFO', none: 'INFO', nenhuma: 'INFO', log: 'INFO',
};
// Qualys numbers its severities 1 to 5
const QUALYS: Record<string, Severity> = { '5': 'CRITICAL', '4': 'HIGH', '3': 'MEDIUM', '2': 'LOW', '1': 'INFO' };

export function parseSeverity(value: string, qualys: boolean): Severity | null {
  const v = normalise(value);
  return WORDS[v] ?? (qualys ? QUALYS[v] ?? null : null);
}

/** AAAA-MM-DD or DD/MM/AAAA (MM/DD/AAAA only when the second number cannot be a month). Future dates are ignored. */
export function parseDay(value: string, now = new Date()): Date | null {
  const v = value.trim();
  let y: number, m: number, d: number;
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(v);
  const slashed = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/.exec(v);
  if (iso) [y, m, d] = [+iso[1], +iso[2], +iso[3]];
  else if (slashed) {
    [d, m, y] = [+slashed[1], +slashed[2], +slashed[3]];
    if (m > 12) [d, m] = [m, d];
  } else return null;
  const date = new Date(Date.UTC(y, m - 1, d, 12));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
  return y >= 2000 && date.toISOString().slice(0, 10) <= today(now) ? date : null;
}

export interface Finding {
  key: string;
  title: string;
  asset: string;
  severity: Severity;
  cvssScore: number | null;
  cvssVector: string | null;
  cve: string | null;
  port: string | null;
  description: string | null;
  solution: string | null;
  discoveredAt: Date;
}

const clip = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);

export function readFindings(
  table: { headers: string[]; rows: string[][]; headerLine: number },
  mapping: Mapping,
  options: { includeInfo?: boolean; now?: Date } = {},
): { findings: Finding[]; invalid: Array<{ line: number; reason: string }>; skippedInfo: number; repeated: number } {
  const now = options.now ?? new Date();
  const index: Partial<Record<Field, number>> = {};
  for (const field of FIELDS) {
    const header = mapping[field];
    if (!header) continue;
    const i = table.headers.indexOf(header);
    if (i < 0) throw new BadRequestException(`A coluna "${header}" não existe no ficheiro`);
    index[field] = i;
  }
  if (index.title === undefined) throw new BadRequestException('Indique a coluna do título');
  if (index.asset === undefined) throw new BadRequestException('Indique a coluna do ativo afetado');
  if (index.severity === undefined && index.cvss === undefined) {
    throw new BadRequestException('Indique a coluna da gravidade ou a do CVSS');
  }
  const qualys = table.headers.some((h) => normalise(h) === 'qid');

  const byKey = new Map<string, Finding>();
  const invalid: Array<{ line: number; reason: string }> = [];
  let skippedInfo = 0;
  let repeated = 0;

  table.rows.forEach((row, n) => {
    const line = table.headerLine + n + 1;
    const cell = (f: Field) => (index[f] === undefined ? '' : (row[index[f]!] ?? '').trim());
    const title = cell('title');
    const asset = cell('asset');
    if (!title || !asset) { invalid.push({ line, reason: !title ? 'sem título' : 'sem ativo afetado' }); return; }
    const cvssScore = parseCvss(cell('cvss'));
    // a severity word wins; without one, the CVSS score decides
    const severity = parseSeverity(cell('severity'), qualys) ?? (cvssScore === null ? null : severityFromCvss(cvssScore));
    if (!severity) { invalid.push({ line, reason: 'sem gravidade nem CVSS reconhecidos' }); return; }
    if (severity === 'INFO' && !options.includeInfo) { skippedInfo++; return; }

    const cves = [...new Set((cell('cve').toUpperCase().match(/CVE-\d{4}-\d{4,}/g) ?? []))];
    const port = [cell('port'), cell('protocol')].filter((p) => p && p !== '0').join('/') || null;
    const identity = cell('externalId') || cves.join(',') || normalise(title);
    const key = createHash('sha256').update([identity, normalise(asset), port ?? ''].join('|')).digest('hex').slice(0, 40);

    const known = byKey.get(key);
    if (known) {
      // the same finding listed once per CVE
      repeated++;
      const all = [...new Set([...(known.cve?.split(', ') ?? []), ...cves])];
      known.cve = all.length ? clip(all.join(', '), 500) : null;
      return;
    }
    byKey.set(key, {
      key,
      title: clip(title, 300),
      asset: clip(asset, 200),
      severity,
      cvssScore,
      cvssVector: cell('cvssVector') ? clip(cell('cvssVector'), 200) : null,
      cve: cves.length ? clip(cves.join(', '), 500) : null,
      port: port ? clip(port, 40) : null,
      description: cell('description') ? clip(cell('description'), 5000) : null,
      solution: cell('solution') ? clip(cell('solution'), 5000) : null,
      discoveredAt: parseDay(cell('discoveredAt'), now) ?? atNoon(new Date(`${today(now)}T12:00:00.000Z`)),
    });
  });

  return { findings: [...byKey.values()], invalid, skippedInfo, repeated };
}
