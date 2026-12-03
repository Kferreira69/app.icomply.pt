// ── Signed evidence: rules without database or network ──
// A request freezes a document; each signature is a row of its own, chained to the previous one of the request.
// Open to everyone: signing what was asked, and reading what was already collected.
// Only with the add-on: creating requests, adding people and sending reminders.
//
// The chain is a plain SHA-256: it shows a record that was changed or removed in the middle. Against someone with full
// access to the database the proof is the hash printed on the receipt each person received.
import { createHash, randomBytes } from 'crypto';

export const SIGNED_EVIDENCE_ADDON_KEY = 'signed_evidence';

export const KINDS = ['AI_POLICY', 'POLICY'] as const;
export type Kind = (typeof KINDS)[number];

/** ISO/IEC 42001 controls each kind of request is evidence for (proposal: the licensed standard prevails). */
export const KIND_CONTROLS: Record<Kind, string[]> = {
  AI_POLICY: ['5.2', '7.3', 'A.2.2', 'A.2.4'],
  POLICY: [],
};

export const DEFAULT_STATEMENT =
  'Declaro que li e compreendi este documento, na versão aqui indicada, e que me comprometo a cumpri-lo.';

export const LINK_DAYS = 30;
export const MAX_RECIPIENTS = 500;

export const sha256 = (data: string | Buffer) => createHash('sha256').update(data).digest('hex');

/** Personal link: the token travels by email only; the database keeps its hash. */
export const newToken = () => randomBytes(32).toString('base64url');

/** The link lasts 30 days, and never ends before a week after the deadline of the request. */
export function linkExpiry(dueDate: Date | null | undefined, now = new Date()): Date {
  const base = now.getTime() + LINK_DAYS * 86_400_000;
  return new Date(Math.max(base, dueDate ? dueDate.getTime() + 7 * 86_400_000 : 0));
}

/** JSON with sorted keys, so that the same content always gives the same hash. */
export function canonical(value: unknown): string {
  if (value === undefined || value === null) return 'null';
  if (value instanceof Date) return JSON.stringify(value.toISOString());
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    return `{${Object.keys(obj).sort().map((k) => `${JSON.stringify(k)}:${canonical(obj[k])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

export interface FrozenDocument {
  title: string;
  version: string;
  statement: string;
  text: string;
  attachments: { fileName: string; sha256: string }[];
}

export function documentHash(doc: FrozenDocument): string {
  return sha256(canonical({
    title: doc.title,
    version: doc.version,
    statement: doc.statement,
    text: doc.text,
    attachments: doc.attachments.map((a) => ({ fileName: a.fileName, sha256: a.sha256 })),
  }));
}

export interface ChainedRecord {
  organizationId: string;
  requestId: string;
  recipientId: string;
  sequence: number;
  method: string;
  signerName: string;
  signerEmail: string;
  signerRole: string;
  userId: string | null;
  sourceVersion: string;
  documentSha256: string;
  statement: string;
  signedAt: Date;
  ip: string | null;
  userAgent: string | null;
  previousHash: string | null;
}

export function recordHash(r: ChainedRecord): string {
  // field by field: extra properties of a database row (id, hash, relations) must not change the result
  return sha256(canonical({
    organizationId: r.organizationId,
    requestId: r.requestId,
    recipientId: r.recipientId,
    sequence: r.sequence,
    method: r.method,
    signerName: r.signerName,
    signerEmail: r.signerEmail,
    signerRole: r.signerRole,
    userId: r.userId,
    sourceVersion: r.sourceVersion,
    documentSha256: r.documentSha256,
    statement: r.statement,
    signedAt: r.signedAt,
    ip: r.ip,
    userAgent: r.userAgent,
    previousHash: r.previousHash,
  }));
}

/** `records` of one request, any order. Broken when a number is missing or a hash does not match. */
export function verifyChain(records: (ChainedRecord & { hash: string })[]): { ok: boolean; brokenAt: number | null } {
  const sorted = [...records].sort((a, b) => a.sequence - b.sequence);
  let previous: string | null = null;
  for (let i = 0; i < sorted.length; i++) {
    const r = sorted[i];
    if (r.sequence !== i + 1 || r.previousHash !== previous || recordHash(r) !== r.hash) {
      return { ok: false, brokenAt: i + 1 };
    }
    previous = r.hash;
  }
  return { ok: true, brokenAt: null };
}

export interface Person { userId: string | null; name: string; email: string; jobTitle: string | null }

/** One entry per email; an account wins over the same email typed by hand. */
export function mergePeople(accounts: Person[], typed: Person[]): Person[] {
  const byEmail = new Map<string, Person>();
  for (const p of [...accounts, ...typed]) {
    const email = p.email.trim().toLowerCase();
    if (!byEmail.has(email)) byEmail.set(email, { ...p, email });
  }
  return [...byEmail.values()];
}

/** Does the title look like the organisation's AI policy? Only used to pre-select the kind on screen. */
export const looksLikeAiPolicy = (title: string) =>
  /(^|[^\p{L}])(IA|AI)([^\p{L}]|$)|intelig[eê]ncia artificial|artificial intelligence/u.test(title);
