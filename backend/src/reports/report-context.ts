// What every report made outside the everyday dataset receives, and what it gives back.
import type { PrismaService } from '../common/prisma/prisma.service';
import type { ReportFilters } from './report-data';
import type { Tr } from './report-i18n';
import { Content, REPORT_TITLE, ReportDoc, ReportKind } from './report-model';
import { periodText } from './report-builders';

export const DAY_MS = 86_400_000;

export interface Ctx {
  prisma: PrismaService;
  organizationId: string;
  organization: string;
  filters: ReportFilters;
  from?: Date;
  to?: Date;
  now: Date;
  /** Midnight (UTC) of today: what is due before it is late. */
  today: Date;
  tr: Tr;
}

export async function context(
  prisma: PrismaService,
  organizationId: string,
  filters: ReportFilters,
  tr: Tr,
  now = new Date(),
): Promise<Ctx> {
  const org = await prisma.organization.findUnique({ where: { id: organizationId }, select: { name: true } });
  const today = new Date(now);
  today.setUTCHours(0, 0, 0, 0);
  return {
    prisma,
    organizationId,
    organization: org?.name ?? tr('Organização'),
    filters,
    from: filters.from ? new Date(`${filters.from}T00:00:00.000Z`) : undefined,
    to: filters.to ? new Date(`${filters.to}T23:59:59.999Z`) : undefined,
    now,
    today,
    tr,
  };
}

/** Whether a moment falls inside the period asked for (everything does when none was). */
export const inPeriod = (c: Pick<Ctx, 'from' | 'to'>, value: Date | string | null | undefined) => {
  if (!c.from && !c.to) return true;
  if (!value) return false;
  const t = new Date(value);
  return (!c.from || t >= c.from) && (!c.to || t <= c.to);
};

/** Not after the end of the period: what is still open appears in a report of an earlier period only if it existed. */
export const notAfter = (c: Pick<Ctx, 'to'>, value: Date | string) => !c.to || new Date(value) <= c.to;

export const periodFilter = (c: Ctx) => ({ label: c.tr('Período'), value: periodText(c, c.tr) });

export function document(
  c: Ctx,
  type: ReportKind,
  content: Content,
  filters: { label: string; value: string }[] = [],
  notes: string[] = [],
  title?: string,
): ReportDoc {
  return {
    type,
    lang: c.tr.lang,
    title: title ?? c.tr(REPORT_TITLE[type]),
    organization: c.organization,
    generatedAt: c.now.toISOString(),
    filters,
    ...content,
    notes: [c.tr('Os estados apresentados são os da data de emissão.'), ...notes],
  };
}
