// The Excel file of a ReportDoc: a summary sheet (filters, executive summary, indicators, chart numbers) and one
// sheet per table, with filters and a frozen header, so the data can be worked on.
import type { Block, ReportDoc, Tone } from './report-model';
import { pair, register, translator } from './report-i18n';

const FONT = 'Montserrat';
const BRAND = 'FF1E3A8A';
const TINT: Record<Tone, string> = { neutral: 'FFDBEAFE', good: 'FFDCFCE7', warning: 'FFFEF3C7', serious: 'FFFFEDD5', critical: 'FFFEE2E2' };

const font = (extra: any = {}) => ({ name: FONT, size: 10, ...extra });
const solid = (argb: string) => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });

const header = (row: any) =>
  row.eachCell((cell: any) => {
    cell.font = font({ bold: true, color: { argb: 'FFFFFFFF' } });
    cell.fill = solid(BRAND);
    cell.alignment = { vertical: 'middle', wrapText: true };
  });

/** Sheet names: 31 characters at most, none of []:*?/\ and no repeats. */
function sheetName(wanted: string, used: Set<string>): string {
  const clean = wanted.replace(/[[\]:*?/\\]/g, ' ').trim().slice(0, 31) || 'Dados';
  let name = clean;
  for (let n = 2; used.has(name.toLowerCase()); n++) name = `${clean.slice(0, 28)} ${n}`;
  used.add(name.toLowerCase());
  return name;
}

export async function reportWorkbook(report: ReportDoc): Promise<Buffer> {
  const tr = translator(report.lang);
  const exceljs = await import('exceljs');
  const ExcelJS = (exceljs as any).default ?? exceljs;
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'iComply';
  const used = new Set<string>();

  const summary = workbook.addWorksheet(sheetName(tr('Resumo'), used));
  summary.columns = [{ width: 44 }, { width: 14 }, { width: 14 }, { width: 14 }, { width: 14 }, { width: 16 }];
  const line = (values: any[], style: any = {}) => {
    const row = summary.addRow(values);
    row.font = font(style);
    return row;
  };
  /** A paragraph across the columns, so long sentences are readable. */
  const paragraph = (value: string, style: any = {}) => {
    const row = line([value], style);
    summary.mergeCells(row.number, 1, row.number, 6);
    row.getCell(1).alignment = { wrapText: true, vertical: 'top' };
    row.height = Math.max(1, Math.ceil(value.length / 105)) * 15;
  };
  const section = (title: string) => {
    summary.addRow([]);
    line([title], { bold: true, size: 12, color: { argb: BRAND } });
  };

  line([report.title], { bold: true, size: 16, color: { argb: BRAND } });
  line([pair(tr.lang, tr('Organização'), report.organization)]);
  line([pair(tr.lang, tr('Emitido em'), tr.moment(report.generatedAt))]);
  for (const f of report.filters) line([pair(tr.lang, f.label, f.value)]);

  section(tr('Resumo executivo'));
  report.summary.forEach((s) => paragraph(s));

  section(tr('Indicadores'));
  const noted = report.kpis.some((k) => k.note);
  header(summary.addRow([tr('Indicador'), tr('Valor'), ...(noted ? [tr('Variação')] : [])]));
  for (const kpi of report.kpis) {
    const row = line(noted ? [kpi.label, kpi.value, kpi.note ?? ''] : [kpi.label, kpi.value]);
    if (kpi.tone && kpi.tone !== 'neutral') row.getCell(2).fill = solid(TINT[kpi.tone]);
  }

  const chart = (block: Extract<Block, { kind: 'bars' | 'matrix' | 'line' }>, title: string) => {
    section(title);
    if (block.kind === 'line') {
      header(summary.addRow([tr('Data'), tr('Valor')]));
      for (const point of block.points) line([point.label, point.value]);
    } else if (block.kind === 'matrix') {
      header(summary.addRow([`${block.rowAxis} / ${block.colAxis}`, ...block.cols]));
      block.rows.forEach((name, r) => {
        const row = line([name, ...block.cells[r].map((c) => c.value)]);
        block.cells[r].forEach((c, i) => { row.getCell(i + 2).fill = solid(TINT[c.tone]); });
      });
    } else if (!block.bars.length) {
      line([block.empty], { italic: true });
    } else {
      header(summary.addRow([tr('Item'), tr(block.suffix === '%' ? 'Percentagem' : 'Número')]));
      for (const bar of block.bars) line([bar.label, bar.value]);
    }
  };

  for (const s of report.sections) {
    for (const block of s.blocks) {
      if (block.kind === 'text') {
        section(s.title);
        paragraph(block.text);
      } else if (block.kind !== 'table') {
        chart(block, block.title ?? s.title);
      } else {
        const title = block.title ?? s.title;
        const sheet = workbook.addWorksheet(sheetName(title, used), { views: [{ state: 'frozen', ySplit: 1 }] });
        sheet.columns = block.columns.map((c) => ({ width: Math.round(Math.max(12, c.width * 14)) }));
        header(sheet.addRow(block.columns.map((c) => c.label)));
        for (const values of block.rows) {
          const row = sheet.addRow(values);
          row.font = font();
          row.alignment = { vertical: 'top', wrapText: true };
        }
        if (block.rows.length) {
          sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: block.columns.length } };
        } else {
          sheet.addRow([block.empty]).font = font({ italic: true });
        }
      }
    }
  }

  if (report.notes.length) {
    section(tr('Como ler este relatório'));
    report.notes.forEach((n) => paragraph(n, { size: 9, color: { argb: 'FF64748B' } }));
  }

  return Buffer.from((await workbook.xlsx.writeBuffer()) as any);
}

register({
  'Resumo': ['Summary', 'Resumen', 'Synthèse'],
  'Organização': ['Organisation', 'Organización', 'Organisation'],
  'Emitido em': ['Issued on', 'Emitido el', 'Émis le'],
  'Indicadores': ['Indicators', 'Indicadores', 'Indicateurs'],
  'Indicador': ['Indicator', 'Indicador', 'Indicateur'],
  'Valor': ['Value', 'Valor', 'Valeur'],
  'Variação': ['Change', 'Variación', 'Variation'],
  'Data': ['Date', 'Fecha', 'Date'],
  'Item': ['Item', 'Elemento', 'Élément'],
  'Percentagem': ['Percentage', 'Porcentaje', 'Pourcentage'],
  'Número': ['Number', 'Número', 'Nombre'],
});
