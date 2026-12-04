import type { DiagnosticContent } from './types';
import { pt } from './pt';
import { en } from './en';
import { es } from './es';
import { fr } from './fr';

export type { DiagnosticContent };

const CONTENT: Record<string, DiagnosticContent> = { pt, en, es, fr };

export const diagnosticContent = (locale: string): DiagnosticContent => CONTENT[locale] ?? pt;
