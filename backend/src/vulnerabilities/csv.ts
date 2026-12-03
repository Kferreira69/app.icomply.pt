// ── CSV: reading scanner exports and writing the register ─────

/** UTF-8 (with or without BOM), UTF-16 with BOM, or the Windows code page Excel uses in Portugal. */
export function decodeText(buffer: Buffer): string {
  if (buffer[0] === 0xff && buffer[1] === 0xfe) return new TextDecoder('utf-16le').decode(buffer.subarray(2));
  if (buffer[0] === 0xfe && buffer[1] === 0xff) return new TextDecoder('utf-16be').decode(buffer.subarray(2));
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer); // drops a UTF-8 BOM
  } catch {
    return new TextDecoder('windows-1252').decode(buffer);
  }
}

/** The separator that splits the first lines into the most columns, outside quotes. */
export function detectDelimiter(content: string): ',' | ';' | '\t' {
  const counts: Record<string, number> = { ',': 0, ';': 0, '\t': 0 };
  let quoted = false;
  for (const ch of content.slice(0, 20_000)) {
    if (ch === '"') quoted = !quoted;
    else if (!quoted && ch in counts) counts[ch]++;
  }
  return (Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0]) as ',' | ';' | '\t';
}

/** RFC 4180: quoted fields may hold separators, quotes and line breaks. Empty lines are dropped. */
export function parseCsv(content: string, delimiter = detectDelimiter(content), maxRows = Infinity): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  const endRow = () => {
    row.push(field);
    field = '';
    if (row.some((c) => c.trim() !== '')) rows.push(row);
    row = [];
  };
  for (let i = 0; i < content.length && rows.length < maxRows; i++) {
    const ch = content[i];
    if (quoted) {
      if (ch !== '"') field += ch;
      else if (content[i + 1] === '"') { field += '"'; i++; }
      else quoted = false;
    } else if (ch === '"' && field === '') quoted = true;
    else if (ch === delimiter) { row.push(field); field = ''; }
    else if (ch === '\n') endRow();
    else if (ch !== '\r') field += ch;
  }
  if ((field !== '' || row.length) && rows.length < maxRows) endRow();
  return rows;
}

/** A cell a spreadsheet would run as a formula is written as text. */
export function csvCell(value: unknown): string {
  let s = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Semicolons and a BOM: opens correctly in Excel with Portuguese settings. */
export const toCsv = (rows: unknown[][]) => '\uFEFF' + rows.map((r) => r.map(csvCell).join(';')).join('\r\n') + '\r\n';
