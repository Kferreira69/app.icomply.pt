import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { useAuthStore } from '@/store/auth-store';
import { useTranslations } from 'next-intl';
import { format } from 'date-fns';

/** The user's own calendar day (not UTC, which is another day around midnight). */
function today(): string {
  return format(new Date(), 'yyyy-MM-dd');
}

function makeHeader(doc: jsPDF, title: string, orgName: string, generatedOn: string): number {
  const pageWidth = doc.internal.pageSize.getWidth();

  // Left: bold "iComply" + org name
  doc.setFontSize(11);
  doc.setFont('helvetica', 'bold');
  doc.text('iComply', 14, 14);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(orgName, 14, 20);

  // Center: report title
  doc.setFontSize(13);
  doc.setFont('helvetica', 'bold');
  doc.text(title, pageWidth / 2, 14, { align: 'center' });

  // Right: generated date
  doc.setFontSize(8);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(120, 120, 120);
  doc.text(generatedOn, pageWidth - 14, 14, { align: 'right' });
  doc.setTextColor(0, 0, 0);

  // Horizontal separator
  doc.setDrawColor(200, 200, 200);
  doc.line(14, 24, pageWidth - 14, 24);

  return 30; // y position after header
}

export function usePdfExport() {
  const orgName = useAuthStore(s => s.user?.organization?.name ?? 'iComply');

  const t = useTranslations('reports.pdf');
  const header = (doc: jsPDF, title: string) => makeHeader(doc, title, orgName, t('generatedOn', { date: today() }));
  const cols = (...keys: string[]) => keys.map(k => t(`col.${k}`));
  const tAudits = useTranslations('audits');
  const tCapa = useTranslations('capa');
  const tRisks = useTranslations('risks');
  // The stored code in the user's language; whatever has no text stays as it is.
  const label = (tr: typeof tAudits, group: string, code?: string) =>
    !code ? '—' : tr.has(`${group}.${code}`) ? tr(`${group}.${code}`) : code;

  function exportAudits(audits: any[]): void {
    const doc = new jsPDF({ orientation: 'landscape' });
    header(doc, t('auditsTitle'));

    autoTable(doc, {
      startY: 30,
      head: [cols('reference', 'title', 'type', 'status', 'leadAuditor', 'date', 'score')],
      body: audits.map((a: any) => [
        a.reference ?? a.id?.slice(0, 8) ?? '—',
        a.title ?? '—',
        label(tAudits, 'type', a.type),
        label(tAudits, 'status', a.status),
        a.leadAuditor ?? '—',
        a.startDate ? a.startDate.slice(0, 10) : '—',
        a.score ?? a.overallScore ?? '—',
      ]),
      styles: { fontSize: 8 },
      headStyles: { fillColor: [59, 130, 246] },
    });

    doc.save(`icomply-auditorias-${today()}.pdf`);
  }

  function exportRisks(risks: any[]): void {
    const doc = new jsPDF({ orientation: 'landscape' });
    header(doc, t('risksTitle'));

    autoTable(doc, {
      startY: 30,
      head: [cols('id', 'title', 'category', 'likelihood', 'impact', 'riskScore', 'status', 'owner')],
      body: risks.map((r: any) => [
        r.id?.slice(0, 8) ?? '—',
        r.title ?? '—',
        r.category ?? '—',
        label(tRisks, 'likelihood_values', r.likelihood),
        label(tRisks, 'impact_values', r.impact),
        r.inherentScore ?? '—',
        label(tRisks, 'status', r.status),
        r.owner ? `${r.owner.firstName} ${r.owner.lastName}` : r.treatmentOwnerName ?? '—',
      ]),
      styles: { fontSize: 8 },
      headStyles: { fillColor: [239, 68, 68] },
    });

    doc.save(`icomply-riscos-${today()}.pdf`);
  }

  function exportCapas(capas: any[]): void {
    const doc = new jsPDF({ orientation: 'landscape' });
    header(doc, t('capaTitle'));

    autoTable(doc, {
      startY: 30,
      head: [cols('ref', 'title', 'type', 'priority', 'status', 'owner', 'due')],
      body: capas.map((c: any) => [
        c.reference ?? c.id?.slice(0, 8) ?? '—',
        c.title ?? '—',
        c.type ?? '—',
        c.priority ?? '—',
        label(tCapa, 'status', c.status),
        c.assignee
          ? `${c.assignee.firstName ?? ''} ${c.assignee.lastName ?? ''}`.trim()
          : '—',
        c.dueDate ? c.dueDate.slice(0, 10) : '—',
      ]),
      styles: { fontSize: 8 },
      headStyles: { fillColor: [16, 185, 129] },
    });

    doc.save(`icomply-capa-${today()}.pdf`);
  }

  return { exportAudits, exportRisks, exportCapas };
}
