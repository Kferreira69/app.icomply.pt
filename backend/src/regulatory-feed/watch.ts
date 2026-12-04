// What one organisation follows, and the database filter that follows from it.

import { DEFAULT_SOURCE_KEYS, MONITORED_PREFIX, SOURCE_KEYS, Topic, TOPICS } from './sources';

export interface Watch {
  topics: Topic[];
  sources: string[];
  emailAlerts: boolean;
  /** False until someone saves a choice: all topics, Portuguese and EU sources meanwhile. */
  configured: boolean;
}

export const watchOf = (row?: { topics: string[]; sources: string[]; emailAlerts: boolean } | null): Watch =>
  row
    ? {
        topics: TOPICS.filter((t) => row.topics.includes(t)),
        sources: SOURCE_KEYS.filter((s) => row.sources.includes(s)),
        emailAlerts: row.emailAlerts,
        configured: true,
      }
    : { topics: [...TOPICS], sources: [...DEFAULT_SOURCE_KEYS], emailAlerts: false, configured: false };

export const itemsFor = (watch: Watch) => ({
  id: { startsWith: MONITORED_PREFIX },
  source: { in: watch.sources },
  topics: { hasSome: watch.topics },
});
