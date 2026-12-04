// ── Reading RSS 2.0 and Atom ──────────────────────────────────
// Small on purpose: only the handful of fields the monitoring keeps, as plain text.

export interface FeedEntry {
  title: string;
  link: string;
  summary: string;
  publishedAt: Date | null;
  categories: string[];
}

const NAMED: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', hellip: '…',
  lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', laquo: '«', raquo: '»', euro: '€', ordm: 'º', ordf: 'ª', sect: '§', deg: '°', middot: '·',
};

// &aacute; &Ccedil; &otilde; … : the letter followed by the combining mark the name stands for
const MARKS: Record<string, string> = { acute: '́', grave: '̀', circ: '̂', tilde: '̃', uml: '̈', cedil: '̧' };
const named = (code: string): string | undefined => {
  const accented = /^([a-zA-Z])(acute|grave|circ|tilde|uml|cedil)$/.exec(code);
  if (accented) return (accented[1] + MARKS[accented[2]]).normalize('NFC');
  return NAMED[code.toLowerCase()];
};

export const entities = (s: string) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code: string) => {
    if (code[0] !== '#') return named(code) ?? whole;
    const n = code[1] === 'x' || code[1] === 'X' ? parseInt(code.slice(2), 16) : Number(code.slice(1));
    return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : whole;
  });

const uncdata = (s: string) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');

/** Markup out, entities decoded, one space between words. Feeds often escape their HTML, so both go twice. */
export const plainText = (s: string): string => {
  const strip = (v: string) => v.replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/gi, ' ').replace(/<\/?[a-zA-Z!][^<>]*>/g, ' ');
  return entities(strip(entities(strip(uncdata(s))))).replace(/(\u200B|\uFEFF)/g, '').replace(/\s+/g, ' ').trim();
};

/** The contents of every <name …>…</name>, found by position (no backtracking on large documents). */
function blocks(xml: string, name: string): string[] {
  const out: string[] = [];
  const close = `</${name}>`;
  let from = 0;
  for (;;) {
    const start = xml.indexOf(`<${name}`, from);
    if (start < 0) return out;
    const after = xml[start + name.length + 1];
    const open = xml.indexOf('>', start);
    if (open < 0) return out;
    if (!/[\s>/]/.test(after ?? '')) { from = open + 1; continue; }
    if (xml[open - 1] === '/') { from = open + 1; continue; }
    const end = xml.indexOf(close, open);
    if (end < 0) return out;
    out.push(xml.slice(open + 1, end));
    from = end + close.length;
  }
}

const first = (xml: string, ...names: string[]): string => {
  for (const name of names) {
    const found = blocks(xml, name)[0];
    if (found !== undefined && found.trim()) return found;
  }
  return '';
};

const webLink = (v: string): string => {
  // some publishers leave spaces in the query string
  const url = entities(uncdata(v)).trim().replace(/ /g, '%20');
  return /^https?:\/\/[^\s"<>]+$/i.test(url) ? url : '';
};

function linkOf(xml: string): string {
  const rss = webLink(first(xml, 'link'));
  if (rss) return rss;
  // Atom: <link href="…" rel="alternate"/>
  for (const tag of xml.match(/<link\b[^<>]*>/g) ?? []) {
    const rel = /\brel\s*=\s*["']([^"']*)["']/.exec(tag)?.[1];
    const href = /\bhref\s*=\s*["']([^"']*)["']/.exec(tag)?.[1];
    if (href && (!rel || rel === 'alternate')) return webLink(href);
  }
  return webLink(first(xml, 'guid'));
}

const dateOf = (v: string): Date | null => {
  // "Friday, December 4, 2026 - 10:02" is how some publishers write it
  const written = plainText(v).replace(/^[A-Za-z]+day, /, '').replace(' - ', ' ');
  const d = new Date(written);
  return written && !Number.isNaN(d.getTime()) ? d : null;
};

function entryOf(item: string): FeedEntry {
  const title = plainText(first(item, 'title'));
  const description = first(item, 'description', 'summary', 'content');
  let summary = plainText(description);
  // some descriptions open by repeating the title and the date
  if (title && summary.startsWith(title)) summary = summary.slice(title.length).replace(/^\s*\d{1,2} [A-Z][a-z]+ \d{4}/, '').trim();
  // without a date element, the page markup inside the description may carry it
  const publishedAt = dateOf(first(item, 'pubDate', 'published', 'updated', 'dc:date'))
    ?? dateOf(/<time\b[^<>]*\bdatetime\s*=\s*"([^"<>]+)"/.exec(entities(uncdata(description)))?.[1] ?? '');
  return { title, link: linkOf(item), summary, publishedAt, categories: blocks(item, 'category').map(plainText).filter(Boolean) };
}

export function parseFeed(xml: string): FeedEntry[] {
  const items = blocks(xml, 'item');
  const list = items.length ? items : blocks(xml, 'entry');
  return list.map(entryOf).filter((e) => e.title && e.link);
}
