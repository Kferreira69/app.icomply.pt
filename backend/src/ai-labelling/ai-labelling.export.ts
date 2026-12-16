// The control matrix as an Excel file: one row per content, and a sheet with the checks made.
import { assess, assessmentOf, contentRef, liveOf, nameOf, treatmentOf } from './ai-labelling.rules';
import {
  AI_USE_PT, day, decisionText, FORMAT_PT, ICON_PT, markingsText, obligationsText, placementsText, reasonsText,
  RESULT_PT, ROLE_PT, SOURCE_PT, STATUS_PT, yesNo,
} from './ai-labelling.labels';

const FONT = 'Montserrat';

interface Row { row: any; a: ReturnType<typeof assessmentOf>; t: ReturnType<typeof treatmentOf>; o: ReturnType<typeof assess> }

const MATRIX: Array<[string, number, (r: Row) => string | number]> = [
  ['Referência', 12, ({ row }) => contentRef(row.number)],
  ['Título', 36, ({ row }) => row.title],
  ['Unidade de negócio', 18, ({ row }) => row.businessUnit ?? ''],
  ['Canal', 18, ({ row }) => row.channel ?? ''],
  ['Formato', 16, ({ row }) => row.formats.map((f: string) => FORMAT_PT[f] ?? f).join(', ')],
  ['Sistema de IA', 24, ({ row }) => row.aiSystem?.name ?? ''],
  ['Versão do sistema', 14, ({ row }) => row.systemVersion ?? row.aiSystem?.version ?? ''],
  ['Fornecedor do conteúdo', 22, ({ row }) => row.supplier ?? ''],
  ['Responsável pelo conteúdo', 22, ({ row }) => row.ownerName ?? nameOf(row.owner) ?? ''],
  ['Versão do conteúdo', 12, ({ row }) => row.contentVersion ?? ''],
  ['Utilização de IA', 34, ({ a }) => (a.aiUse ? AI_USE_PT[a.aiUse] : '')],
  ['Papel da organização', 34, ({ a }) => (a.role ? ROLE_PT[a.role] : '')],
  ['O que o artigo 50.º pede', 48, ({ o }) => obligationsText(o)],
  ['Fundamentos', 40, ({ o }) => reasonsText(o)],
  ['Decisão de rotulagem', 14, ({ o, t }) => decisionText(o, t)],
  ['Justificação', 36, ({ t }) => t.rationale ?? ''],
  ['Aviso ou texto aprovado', 40, ({ t }) => t.disclosureText ?? ''],
  ['Ícone', 14, ({ t }) => ICON_PT[t.icon]],
  ['Onde aparece', 30, ({ t }) => placementsText(t)],
  ['Marcação técnica', 28, ({ t }) => markingsText(t)],
  ['Acessível', 10, ({ t }) => yesNo(t.accessible)],
  ['Revisão humana', 14, ({ a }) => yesNo(a.humanReview)],
  ['Responsável editorial', 24, ({ a }) => a.editorialResponsible ?? ''],
  ['Estado', 20, ({ row }) => STATUS_PT[row.status] ?? row.status],
  ['Versão', 8, ({ row }) => row.version],
  ['Aprovado por', 20, ({ row }) => row.approvedByName ?? ''],
  ['Aprovado em', 13, ({ row }) => day(row.approvedAt)],
  ['Publicado em', 13, ({ row }) => day(row.publishedAt)],
  ['Endereço da publicação', 36, ({ row }) => row.publishedUrl ?? ''],
  ['Evidência', 36, ({ t }) => t.evidenceUrl ?? ''],
  ['Próxima verificação', 14, ({ row }) => day(row.nextCheckAt)],
  ['Falhas em aberto', 10, ({ row }) => (row.checks ?? []).filter((c: any) => c.result === 'NONCONFORMITY' && !c.closedAt).length],
];

const lineOf = (row: any, outcome?: ReturnType<typeof assess>): Row => {
  const a = assessmentOf(row);
  return {
    row, a, t: treatmentOf(row),
    o: outcome ?? assess({ formats: row.formats, assessment: a, plannedAt: row.plannedAt, publishedAt: row.publishedAt }),
  };
};

/**
 * One line per version that matters. A published version that is still out while a newer one is being prepared
 * gets its own line, as it was approved: the draft's answers never stand next to what was published.
 */
export function matrixLines(row: any): Row[] {
  const live = liveOf<any>(row.versions);
  if (!live || live.version === row.version) return [lineOf(row)];
  const s = live.snapshot as any;
  const checks: any[] = row.checks ?? [];
  const published = {
    number: row.number, title: s.title, formats: s.formats, channel: s.channel, businessUnit: s.businessUnit,
    contentVersion: s.contentVersion, supplier: s.supplier, ownerName: s.owner ?? '',
    aiSystem: s.system, systemVersion: s.system?.version ?? null,
    assessment: s.assessment, treatment: s.treatment,
    status: 'PUBLISHED', version: live.version, approvedAt: live.approvedAt, approvedByName: live.approvedByName,
    publishedAt: live.publishedAt, publishedUrl: live.publishedUrl, nextCheckAt: row.nextCheckAt,
    checks: checks.filter((c) => c.version === live.version),
  };
  const draft = { ...row, nextCheckAt: null, checks: checks.filter((c) => c.version !== live.version) };
  return [lineOf(published, live.publishedOutcome ?? s.outcome), lineOf(draft)];
}

function head(sheet: any, title: string, organization: string, columns: string[]) {
  sheet.addRow([title]).font = { name: FONT, bold: true, size: 14 };
  sheet.addRow([`Organização: ${organization}`]).font = { name: FONT };
  sheet.addRow([`Gerado em: ${day(new Date())}`]).font = { name: FONT };
  const header = sheet.addRow(columns);
  header.eachCell((cell: any) => {
    cell.font = { name: FONT, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E40AF' } };
    cell.alignment = { vertical: 'middle', wrapText: true };
  });
  sheet.autoFilter = { from: { row: 4, column: 1 }, to: { row: 4, column: columns.length } };
}

export async function buildLabellingWorkbook(organization: string, rows: any[]): Promise<Buffer> {
  const exceljs = await import('exceljs');
  const ExcelJS = (exceljs as any).default ?? exceljs;
  const workbook = new ExcelJS.Workbook();

  const matrix = workbook.addWorksheet('Matriz de controlo', { views: [{ state: 'frozen', ySplit: 4, xSplit: 2 }] });
  head(matrix, 'iComply — Rotulagem de IA: matriz de controlo', organization, MATRIX.map(([name]) => name));
  MATRIX.forEach(([, width], i) => { matrix.getColumn(i + 1).width = width; });
  for (const data of rows.flatMap(matrixLines)) {
    const line = matrix.addRow(MATRIX.map(([, , value]) => value(data)));
    line.font = { name: FONT };
    line.alignment = { vertical: 'top', wrapText: true };
  }

  const columns: Array<[string, number]> = [
    ['Referência', 12], ['Versão', 8], ['Data', 13], ['Origem', 26], ['Resultado', 14], ['O que se encontrou', 40],
    ['Impacto', 32], ['Causa', 32], ['Correção', 32], ['Registado por', 20], ['Encerrado em', 13], ['Encerrado por', 20],
  ];
  const checks = workbook.addWorksheet('Verificações', { views: [{ state: 'frozen', ySplit: 4 }] });
  head(checks, 'iComply — Rotulagem de IA: verificações e não conformidades', organization, columns.map(([n]) => n));
  columns.forEach(([, width], i) => { checks.getColumn(i + 1).width = width; });
  for (const row of rows) {
    for (const c of [...(row.checks ?? [])].sort((x: any, y: any) => +new Date(x.checkedAt) - +new Date(y.checkedAt))) {
      const line = checks.addRow([
        contentRef(row.number), c.version, day(c.checkedAt), SOURCE_PT[c.source] ?? c.source, RESULT_PT[c.result] ?? c.result,
        c.findings ?? '', c.impact ?? '', c.cause ?? '', c.correction ?? '', c.checkedByName, day(c.closedAt), c.closedByName ?? '',
      ]);
      line.font = { name: FONT };
      line.alignment = { vertical: 'top', wrapText: true };
    }
  }

  return Buffer.from(await workbook.xlsx.writeBuffer());
}
