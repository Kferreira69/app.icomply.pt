/**
 * The version shown in the menus. What each version brought is written in backend/src/releases.ts (the single
 * source, served by GET /health/releases); a backend test checks that this number matches the newest entry there.
 */
export const APP_VERSION = '2026.12.59';

export type ChangeKind = 'novo' | 'melhorado' | 'corrigido' | 'seguranca';

export interface Release {
  version: string;
  date: string; // YYYY-MM-DD
  title: string;
  changes: { kind: ChangeKind; items: string[] }[];
}
