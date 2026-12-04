import { apiDocsPt, type ApiDocsContent } from './content.pt';
import { apiDocsEn } from './content.en';
import { apiDocsEs } from './content.es';
import { apiDocsFr } from './content.fr';

export type { ApiDocsContent };

const CONTENT: Record<string, ApiDocsContent> = { pt: apiDocsPt, en: apiDocsEn, es: apiDocsEs, fr: apiDocsFr };

export const apiDocsContent = (locale: string): ApiDocsContent => CONTENT[locale] ?? apiDocsPt;
