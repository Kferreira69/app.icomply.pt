// A4 drawing of a ReportDoc: cover band, executive summary, indicators, charts, tables that wrap and repeat
// their header on a new page, and numbered pages. Montserrat from assets/fonts.
import * as fs from 'fs';
import * as path from 'path';
import type { Block, Column, ReportDoc, Tone } from './report-model';
import { pair, register, translator } from './report-i18n';

const FONT_DIR = path.join(process.cwd(), 'assets', 'fonts');
const INK = '#0F172A';
const MUTED = '#64748B';
const LINE = '#E2E8F0';
const PANEL = '#F1F5F9';
const BRAND = '#1E3A8A';
const SERIES = '#2563EB';

// Status steps: always next to a label or number, never colour alone.
const TONE: Record<Tone, string> = { neutral: SERIES, good: '#15803D', warning: '#B45309', serious: '#C2410C', critical: '#B91C1C' };
const TINT: Record<Tone, string> = { neutral: '#DBEAFE', good: '#DCFCE7', warning: '#FEF3C7', serious: '#FFEDD5', critical: '#FEE2E2' };

const MARGIN = 44;
const FOOTER = 52;
// Without ligatures "fi" stays two letters when the text of the PDF is searched or copied
const PLAIN: any = { features: { liga: false, clig: false } };

const NOT_IN_FONT = /(?![©®™])(?:[\p{Extended_Pictographic}\p{Regional_Indicator}\u{1F3FB}-\u{1F3FF}]|\u{FE0F}|\u{200D}|\u{20E3})/gu;

// French writes thousands with a narrow space the font does not have either.
const THIN_SPACE = /[\u2007\u2009\u202F]/g;

/** The font has no emojis: they would be drawn as empty boxes. The other formats keep them. */
export const printable = <T>(value: T): T => {
  if (typeof value === 'string') return value.replace(NOT_IN_FONT, '').replace(THIN_SPACE, '\u00A0') as T;
  if (Array.isArray(value)) return value.map(printable) as T;
  if (value && Object.getPrototypeOf(value) === Object.prototype) {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, printable(v)])) as T;
  }
  return value;
};

/** An empty chart above an empty table would print the same sentence twice: the table alone says it. */
export const printableBlocks = (blocks: Block[]) =>
  blocks.filter((block) => {
    if (block.kind !== 'bars') return true;
    const empty = !block.bars.length || (block.max === undefined && block.bars.every((b) => !b.value));
    return !(empty && blocks.some((t) => t.kind === 'table' && !t.rows.length && t.empty === block.empty));
  });

export async function reportPdf(source: ReportDoc): Promise<Buffer> {
  const report = printable(source);
  const tr = translator(report.lang);
  const pdfkit = await import('pdfkit');
  const PDFDocument = (pdfkit as any).default ?? pdfkit;
  const doc = new PDFDocument({
    size: 'A4', margin: MARGIN, bufferPages: true,
    info: { Title: `${report.title} · ${report.organization}`, Author: 'iComply' },
  });
  const chunks: Buffer[] = [];
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });

  // The PDF is still produced if the image lacks the font files
  const regular = path.join(FONT_DIR, 'Montserrat-Regular.ttf');
  const bold = path.join(FONT_DIR, 'Montserrat-Bold.ttf');
  const own = fs.existsSync(regular) && fs.existsSync(bold);
  const R = own ? 'regular' : 'Helvetica';
  const B = own ? 'bold' : 'Helvetica-Bold';
  if (own) {
    doc.registerFont('regular', regular);
    doc.registerFont('bold', bold);
  }

  const width = doc.page.width - MARGIN * 2;
  const bottom = () => doc.page.height - FOOTER;
  const newPage = () => { doc.addPage(); doc.x = MARGIN; doc.y = MARGIN; };
  const room = (h: number) => { if (doc.y + h > bottom()) newPage(); };
  const text = (value: string, size: number, font = R, color = INK, options: any = {}) =>
    doc.font(font).fontSize(size).fillColor(color).text(value, MARGIN, doc.y, { width, ...PLAIN, ...options });
  /** One line that never wraps: cut with "…" when it does not fit. */
  const fit = (value: string, max: number) => {
    if (doc.widthOfString(value) <= max) return value;
    let cut = value;
    while (cut.length > 1 && doc.widthOfString(`${cut}…`) > max) cut = cut.slice(0, -1);
    return `${cut}…`;
  };
  const oneLine = (value: string, x: number, y: number, w: number, align: 'left' | 'right' | 'center' = 'left') =>
    doc.text(fit(value, w), x, y, { width: w, align, lineBreak: false, ...PLAIN });

  // ── Cover band ──
  // The title is written whole: a long one gets smaller letters and as many lines as it needs.
  doc.font(B).fontSize(20);
  const titleSize = doc.widthOfString(report.title, PLAIN) > width ? 15 : 20;
  doc.fontSize(titleSize);
  const more = Math.max(0, Math.ceil(doc.heightOfString(report.title, { width, ...PLAIN }) - doc.currentLineHeight()));
  doc.rect(0, 0, doc.page.width, 104 + more).fill(BRAND);
  doc.font(B).fontSize(9).fillColor('#BFDBFE');
  oneLine('iComply', MARGIN, 22, width);
  doc.font(B).fontSize(titleSize).fillColor('#FFFFFF');
  doc.text(report.title, MARGIN, 40, { width, ...PLAIN });
  doc.font(R).fontSize(9).fillColor('#DBEAFE');
  oneLine(report.organization, MARGIN, 70 + more, width);
  oneLine(tr('Emitido em {when} (hora de Lisboa)', { when: tr.moment(report.generatedAt) }), MARGIN, 84 + more, width);
  doc.x = MARGIN;
  doc.y = 118 + more;
  text(report.filters.map((f) => pair(tr.lang, f.label, f.value)).join('   ·   '), 8.5, R, MUTED);

  const heading = (value: string, space = 70) => {
    room(space);
    doc.y += 14;
    text(value, 13, B, BRAND);
    const y = doc.y + 3;
    doc.moveTo(MARGIN, y).lineTo(MARGIN + width, y).lineWidth(0.8).strokeColor(LINE).stroke();
    doc.y = y + 9;
  };
  const subheading = (value: string, space = 50) => {
    room(space);
    doc.y += 6;
    text(value, 10, B);
    doc.y += 4;
  };

  // ── Executive summary and indicators ──
  heading(tr('Resumo executivo'));
  for (const line of report.summary) {
    text(line, 10, R, INK, { lineGap: 2 });
    doc.y += 3;
  }

  const perRow = 3;
  const gap = 8;
  const boxW = (width - gap * (perRow - 1)) / perRow;
  const boxH = report.kpis.some((k) => k.note) ? 60 : 48;
  doc.y += 6;
  for (let i = 0; i < report.kpis.length; i += perRow) {
    room(boxH + 6);
    const y = doc.y;
    report.kpis.slice(i, i + perRow).forEach((kpi, j) => {
      const x = MARGIN + j * (boxW + gap);
      doc.roundedRect(x, y, boxW, boxH, 4).fill(PANEL);
      doc.rect(x, y, 3, boxH).fill(TONE[kpi.tone ?? 'neutral']);
      doc.font(B).fontSize(18).fillColor(INK);
      oneLine(String(kpi.value), x + 12, y + 8, boxW - 20);
      doc.font(R).fontSize(8).fillColor(MUTED);
      oneLine(kpi.label, x + 12, y + 32, boxW - 20);
      if (kpi.note) {
        doc.font(R).fontSize(7).fillColor(TONE[kpi.tone ?? 'neutral']);
        oneLine(kpi.note, x + 12, y + 45, boxW - 20);
      }
    });
    doc.y = y + boxH + gap;
  }

  // ── Blocks ──
  const bars = (block: Extract<Block, { kind: 'bars' }>) => {
    const total = block.bars.reduce((sum, b) => sum + b.value, 0);
    if (block.title) subheading(block.title, 40 + Math.min(block.bars.length, 6) * 17);
    if (!block.bars.length || (!total && block.max === undefined)) {
      text(block.empty, 9, R, MUTED);
      return;
    }
    const labelW = 150;
    const valueW = 40;
    const track = width - labelW - valueW - 12;
    const max = block.max ?? Math.max(...block.bars.map((b) => b.value), 1);
    for (const bar of block.bars) {
      room(17);
      const y = doc.y;
      doc.font(R).fontSize(8.5).fillColor(INK);
      oneLine(bar.label, MARGIN, y + 2, labelW - 8);
      const w = bar.value > 0 ? Math.max((Math.min(bar.value, max) / max) * track, 3) : 0;
      doc.rect(MARGIN + labelW, y + 1, 0.8, 12).fill(LINE);
      if (w) doc.roundedRect(MARGIN + labelW + 1, y + 2, w, 10, 2).fill(TONE[bar.tone ?? 'neutral']);
      doc.font(B).fontSize(8.5).fillColor(INK);
      oneLine(`${bar.value}${block.suffix ?? ''}`, MARGIN + labelW + w + 6, y + 2, valueW);
      doc.y = y + 17;
    }
  };

  const matrix = (block: Extract<Block, { kind: 'matrix' }>) => {
    // Room for the heading of the first column, which is the longest label in some languages.
    doc.font(B).fontSize(7.5);
    const labelW = Math.min(150, Math.max(96, doc.widthOfString(`${block.rowAxis} / ${block.colAxis}`) + 8));
    const cellW = (width - labelW) / block.cols.length;
    const cellH = 24;
    const height = 30 + cellH * block.rows.length;
    if (block.title) subheading(block.title, height + 30);
    const top = doc.y;
    doc.font(B).fontSize(7.5).fillColor(MUTED);
    oneLine(`${block.rowAxis} / ${block.colAxis}`, MARGIN, top + 4, labelW - 4);
    block.cols.forEach((c, i) => oneLine(c, MARGIN + labelW + i * cellW, top + 4, cellW - 2, 'center'));
    block.rows.forEach((row, r) => {
      const y = top + 18 + r * cellH;
      doc.font(R).fontSize(8).fillColor(INK);
      oneLine(row, MARGIN, y + 8, labelW - 6);
      block.cells[r].forEach((cell, c) => {
        const x = MARGIN + labelW + c * cellW;
        doc.rect(x + 1, y + 1, cellW - 2, cellH - 2).fill(TINT[cell.tone]);
        doc.font(cell.value ? B : R).fontSize(cell.value ? 10 : 8).fillColor(cell.value ? INK : MUTED);
        oneLine(cell.value ? String(cell.value) : '·', x, y + 7, cellW, 'center');
      });
    });
    doc.x = MARGIN;
    doc.y = top + height - 4;
  };

  /**
   * The relative widths of the builder, except that no column gets less than its longest word needs (up to a limit):
   * otherwise "Tratamento" or "Cibersegurança" were broken in the middle.
   */
  const columnWidths = (columns: Column[], cells: string[][]) => {
    const total = columns.reduce((sum, c) => sum + c.width, 0);
    const wanted = columns.map((c) => (c.width / total) * width);
    const needed = columns.map((c, i) => {
      const longest = (value: string, font: string) => {
        doc.font(font).fontSize(8);
        return Math.max(0, ...value.split(/\s+/).map((word) => doc.widthOfString(word, PLAIN)));
      };
      return Math.min(110, Math.max(longest(c.label, B), ...cells.slice(0, 300).map((row) => longest(row[i], R))) + 9);
    });
    const widths = wanted.map((w, i) => Math.max(w, needed[i]));
    const excess = widths.reduce((sum, w) => sum + w, 0) - width;
    if (excess <= 0) return widths;
    const spare = widths.map((w, i) => w - needed[i]);
    const totalSpare = spare.reduce((sum, w) => sum + w, 0);
    return totalSpare >= excess ? widths.map((w, i) => w - (spare[i] / totalSpare) * excess) : wanted;
  };

  // A cell longer than a few lines is cut: the full text is in the Excel file.
  const table = (columns: Column[], rows: (string | number)[][], empty: string, title?: string) => {
    if (title) subheading(title, 80);
    if (!rows.length) {
      room(18);
      text(empty, 9, R, MUTED);
      return;
    }
    const cut = (v: string) => (v.length > 420 ? `${v.slice(0, 380)}… (${tr('texto completo no ficheiro Excel')})` : v);
    const all = rows.map((r) => r.map((c) => cut(String(c === '' || c === null || c === undefined ? '—' : c))));
    const widths = columnWidths(columns, all);
    const height = (cells: string[], font: string) => {
      doc.font(font).fontSize(8);
      return Math.max(...cells.map((c, i) => doc.heightOfString(c, { width: widths[i] - 8, ...PLAIN }))) + 8;
    };
    const draw = (cells: string[], font: string, fill: string | null, h: number) => {
      const y = doc.y;
      if (fill) doc.rect(MARGIN, y, width, h).fill(fill);
      let x = MARGIN;
      cells.forEach((c, i) => {
        doc.font(font).fontSize(8).fillColor(INK).text(c, x + 4, y + 4, { width: widths[i] - 8, height: h - 4, ...PLAIN });
        x += widths[i];
      });
      doc.moveTo(MARGIN, y + h).lineTo(MARGIN + width, y + h).lineWidth(0.4).strokeColor(LINE).stroke();
      doc.x = MARGIN;
      doc.y = y + h;
    };
    const header = columns.map((c) => c.label);
    const headerH = height(header, B);
    room(headerH + height(all[0], R));
    draw(header, B, PANEL, headerH);
    for (const row of all) {
      const h = height(row, R);
      if (doc.y + h > bottom()) {
        newPage();
        draw(header, B, PANEL, headerH);
      }
      draw(row, R, null, h);
    }
  };

  /** Evolution of one number over the recorded days. */
  const line = (block: Extract<Block, { kind: 'line' }>) => {
    const plotH = 70;
    if (block.title) subheading(block.title, plotH + 50);
    else room(plotH + 24);
    if (block.points.length < 2) {
      text(block.empty, 9, R, MUTED);
      return;
    }
    const values = block.points.map((p) => p.value);
    const max = Math.max(...values, block.suffix === '%' ? 100 : 1);
    const min = Math.min(...values, 0);
    const top = doc.y;
    const left = MARGIN + 34;
    const plotW = width - 34 - 6;
    const px = (i: number) => left + (i / (block.points.length - 1)) * plotW;
    const py = (v: number) => top + plotH - ((v - min) / (max - min || 1)) * (plotH - 6);
    doc.font(R).fontSize(7).fillColor(MUTED);
    oneLine(`${max}${block.suffix ?? ''}`, MARGIN, py(max) - 3, 30, 'right');
    oneLine(`${min}${block.suffix ?? ''}`, MARGIN, py(min) - 6, 30, 'right');
    doc.moveTo(left, top + plotH).lineTo(left + plotW, top + plotH).lineWidth(0.6).strokeColor(LINE).stroke();
    doc.moveTo(px(0), py(values[0]));
    values.slice(1).forEach((v, i) => doc.lineTo(px(i + 1), py(v)));
    doc.lineWidth(1.4).strokeColor(SERIES).stroke();
    doc.circle(px(values.length - 1), py(values[values.length - 1]), 2.2).fill(SERIES);
    const first = block.points[0];
    const last = block.points[block.points.length - 1];
    doc.font(R).fontSize(7.5).fillColor(INK);
    oneLine(pair(tr.lang, first.label, `${first.value}${block.suffix ?? ''}`), left, top + plotH + 5, plotW / 2);
    oneLine(pair(tr.lang, last.label, `${last.value}${block.suffix ?? ''}`), left + plotW / 2, top + plotH + 5, plotW / 2, 'right');
    doc.x = MARGIN;
    doc.y = top + plotH + 18;
  };

  const startOf = (block: Block | undefined) => {
    if (!block || block.kind === 'text') return 60;
    const title = block.title ? 24 : 0;
    if (block.kind === 'line') return title + 100;
    if (block.kind === 'matrix') return title + 60 + block.rows.length * 24;
    if (block.kind === 'bars') return title + 20 + Math.min(block.bars.length || 1, 6) * 17;
    return title + 70;
  };

  for (const section of report.sections) {
    const blocks = printableBlocks(section.blocks);
    heading(section.title, 45 + startOf(blocks[0]));
    for (const block of blocks) {
      if (block.kind === 'text') text(block.text, 9.5);
      else if (block.kind === 'bars') bars(block);
      else if (block.kind === 'matrix') matrix(block);
      else if (block.kind === 'line') line(block);
      else table(block.columns, block.rows, block.empty, block.title);
      doc.y += 6;
    }
  }

  if (report.notes.length) {
    heading(tr('Como ler este relatório'));
    for (const note of report.notes) text(note, 8, R, MUTED, { lineGap: 1 });
  }

  // ── Footers ── (the bottom margin is lifted, otherwise writing there would add a page)
  const pages = doc.bufferedPageRange();
  for (let i = 0; i < pages.count; i++) {
    doc.switchToPage(pages.start + i);
    doc.page.margins.bottom = 0;
    const y = doc.page.height - 30;
    doc.moveTo(MARGIN, y - 8).lineTo(MARGIN + width, y - 8).lineWidth(0.4).strokeColor(LINE).stroke();
    doc.font(R).fontSize(7.5).fillColor(MUTED);
    oneLine(`${report.organization} · ${report.title} · ${tr('Confidencial')}`, MARGIN, y, width - 90);
    oneLine(tr('Página {page} de {pages}', { page: i + 1, pages: pages.count }), MARGIN + width - 90, y, 90, 'right');
  }

  doc.end();
  return done;
}

register({
  'Emitido em {when} (hora de Lisboa)': ['Issued on {when} (Lisbon time)', 'Emitido el {when} (hora de Lisboa)', 'Émis le {when} (heure de Lisbonne)'],
  'texto completo no ficheiro Excel': ['full text in the Excel file', 'texto completo en el archivo Excel', 'texte complet dans le fichier Excel'],
  'Resumo executivo': ['Executive summary', 'Resumen ejecutivo', 'Synthèse'],
  'Como ler este relatório': ['How to read this report', 'Cómo leer este informe', 'Comment lire ce rapport'],
  'Confidencial': ['Confidential', 'Confidencial', 'Confidentiel'],
  'Página {page} de {pages}': ['Page {page} of {pages}', 'Página {page} de {pages}', 'Page {page} sur {pages}'],
});
