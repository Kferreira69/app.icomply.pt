/**
 * International transfers and sub-processors used to be kept only in this browser, with no note of the organisation
 * they belong to. These helpers read what is still there and move aside what the server has confirmed. Nothing is
 * erased: an imported record goes to a second key, and one that could not be imported stays where it was.
 */
import type { Iso27701Register } from '@/lib/api';

export const LOCAL_KEYS: Record<Iso27701Register, string> = {
  'transfers': 'iso27701_transfers',
  'sub-processors': 'iso27701_subprocessors',
};

export interface LocalRecord {
  id: string;
  [key: string]: unknown;
}

function readList(key: string): any[] {
  try {
    const value = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(value) ? value : [];
  } catch {
    return []; // unreadable content is left untouched
  }
}

export function readLocalRecords(register: Iso27701Register): LocalRecord[] {
  if (typeof window === 'undefined') return [];
  return readList(LOCAL_KEYS[register]).filter(r => r && typeof r === 'object' && typeof r.id === 'string');
}

/** Called after the server confirmed one record: keeps a copy, then takes it off the pending list. */
export function markImported(register: Iso27701Register, record: LocalRecord, organizationId: string) {
  const key = LOCAL_KEYS[register];
  const keptKey = `${key}_imported`;
  // The copy is written first: if it fails (storage full), the record stays pending.
  localStorage.setItem(keptKey, JSON.stringify([...readList(keptKey), { ...record, importedTo: organizationId, importedAt: new Date().toISOString() }]));
  localStorage.setItem(key, JSON.stringify(readList(key).filter(r => r?.id !== record.id)));
}
