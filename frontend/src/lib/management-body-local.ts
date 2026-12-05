/**
 * Until 2026.12 the Management Body meetings and decisions were kept only in this browser. These helpers read what
 * is still there and move aside what the server has confirmed. Nothing is ever erased: an imported record goes to a
 * second key, and a record that could not be imported stays where it was.
 */
export const LOCAL_MEETINGS_KEY = 'icomply_meetings_v1';
export const IMPORTED_MEETINGS_KEY = 'icomply_meetings_v1_imported';

export interface LocalMeeting {
  id: string;
  title?: string;
  date?: string;
  decisions?: unknown[];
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

export function readLocalMeetings(): LocalMeeting[] {
  if (typeof window === 'undefined') return [];
  return readList(LOCAL_MEETINGS_KEY).filter(m => m && typeof m === 'object' && typeof m.id === 'string');
}

/** Called after the server confirmed one record: keeps a copy, then takes it off the pending list. */
export function markImported(meeting: LocalMeeting, organizationId: string) {
  const kept = readList(IMPORTED_MEETINGS_KEY);
  // The copy is written first: if it fails (storage full), the record stays pending.
  localStorage.setItem(IMPORTED_MEETINGS_KEY, JSON.stringify([...kept, { ...meeting, importedTo: organizationId, importedAt: new Date().toISOString() }]));
  const pending = readList(LOCAL_MEETINGS_KEY).filter(m => m?.id !== meeting.id);
  localStorage.setItem(LOCAL_MEETINGS_KEY, JSON.stringify(pending));
}
