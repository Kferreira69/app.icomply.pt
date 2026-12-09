import { createHash } from 'crypto';

// What identifies an event at each provider, read from the details kept with the evidence.
const EVENT_ID: Record<string, (details: any, happenedAt: string) => string | undefined> = {
  GITHUB: (d) => d?._document_id,
  AWS_CLOUDTRAIL: (d) => d?.eventId,
  AZURE_AD: (d) => d?.id,
  // Google repeats an insertId only for the same entry of the same log at the same moment
  GCP_AUDIT: (d, happenedAt) => (d?.insertId ? `${d.logName}|${d.insertId}|${happenedAt}` : undefined),
};

/** The same text for the same content, whatever the order of the keys. */
const stable = (value: any): string => {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${stable(value[k])}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
};

/**
 * The key under which one event is kept once per organisation (`Evidence.dedupKey`). Without an identifier of the
 * provider, the whole content of the event stands for it.
 */
export function eventKey(organizationId: string, provider: string, details: unknown, happenedAt: string): string {
  const id = EVENT_ID[provider]?.(details, happenedAt) ?? stable(details);
  return `${organizationId}:${createHash('sha256').update(`${provider}\n${id}`).digest('hex')}`;
}
