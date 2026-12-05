// The emails sent about reports, in the language of the report. Everything typed by a person is escaped.
import type { Lang } from '../common/i18n/language';
import { register, Tr, translator } from './report-i18n';

export const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** The frame every notice shares: brand header, body, one button and a footer. */
export function emailFrame(tr: Tr, o: { heading: string; subheading: string; body: string; button?: { label: string; link: string }; footer: string }) {
  const button = o.button
    ? `<p style="margin: 24px 0;"><a href="${escapeHtml(o.button.link)}" style="display: inline-block; background: #1e40af; color: #ffffff; padding: 12px 28px; border-radius: 6px; text-decoration: none; font-weight: bold; font-size: 14px;">${escapeHtml(o.button.label)}</a></p>`
    : '';
  return `<div lang="${tr.lang}" style="font-family: Montserrat, Arial, sans-serif; max-width: 600px; margin: 0 auto; color: #1e293b;">
  <div style="background: #1e40af; padding: 24px 28px; border-radius: 8px 8px 0 0;">
    <div style="color: #ffffff; font-size: 20px; font-weight: bold;">iComply</div>
    <div style="color: #bfdbfe; font-size: 13px; margin-top: 6px;">${escapeHtml(o.subheading)}</div>
  </div>
  <div style="background: #ffffff; padding: 28px; border: 1px solid #e2e8f0; border-top: none; border-radius: 0 0 8px 8px;">
    <h2 style="margin: 0 0 12px; color: #1e40af; font-size: 18px;">${escapeHtml(o.heading)}</h2>
    ${o.body}
    ${button}
  </div>
  <p style="text-align: center; color: #94a3b8; font-size: 11px; margin-top: 16px;">${escapeHtml(o.footer)}</p>
</div>`;
}

export const paragraph = (value: string) => `<p style="margin: 0 0 12px; color: #475569; line-height: 1.5;">${escapeHtml(value)}</p>`;

const FREQUENCY_PT: Record<string, string> = { DAILY: 'diário', WEEKLY: 'semanal', MONTHLY: 'mensal', QUARTERLY: 'trimestral' };

export interface ReportStats {
  complianceScore: number;
  highRisks: number;
  openCapas: number;
  auditsCompleted: number;
  totalAudits: number;
}

export function scheduledReportEmail(o: {
  lang: Lang;
  schedule: string;
  report: string;
  organization: string;
  frequency: string;
  link: string;
  attached: boolean;
  stats?: ReportStats;
}): { subject: string; html: string } {
  const tr = translator(o.lang);
  const frequency = tr.label(FREQUENCY_PT, o.frequency);
  const figure = (value: string | number, label: string) =>
    `<td width="25%" style="text-align: center; padding: 12px 6px; background: #f8fafc; border: 1px solid #e2e8f0;"><div style="font-size: 24px; font-weight: bold; color: #1e40af;">${value}</div><div style="font-size: 11px; color: #64748b; margin-top: 4px;">${escapeHtml(label)}</div></td>`;
  const stats = o.stats
    ? `<table width="100%" cellpadding="0" cellspacing="0" style="margin: 20px 0; border-collapse: collapse;"><tr>${figure(`${o.stats.complianceScore}%`, tr('Índice de conformidade'))}${figure(o.stats.highRisks, tr('Riscos críticos/altos'))}${figure(o.stats.openCapas, tr('CAPA em aberto'))}${figure(`${o.stats.auditsCompleted}/${o.stats.totalAudits}`, tr('Auditorias concluídas'))}</tr></table>`
    : '';
  const body = [
    paragraph(tr(o.attached
      ? 'O relatório «{report}» de {organization} foi gerado e segue em anexo.'
      : 'O relatório «{report}» de {organization} foi gerado e está pronto para consulta.', { report: o.report, organization: o.organization })),
    paragraph(tr('Agendamento: {name} ({frequency}).', { name: o.schedule, frequency })),
    stats,
  ].join('');
  return {
    // a line break in a name must not reach the mail headers
    subject: `[iComply] ${o.report} — ${o.schedule}`.replace(/[\r\n]+/g, ' '),
    html: emailFrame(tr, {
      subheading: tr('Relatório automático'),
      heading: tr('Relatório disponível'),
      body,
      button: { label: tr('Ver na plataforma'), link: o.link },
      footer: tr('Para alterar ou parar este envio, abra os agendamentos na página de Relatórios.'),
    }),
  };
}

export interface BoardNotice {
  lang: Lang;
  title: string;
  period: string;
  organization: string;
  link: string;
}

const boardName = (o: BoardNotice) => (o.period ? `${o.title} (${o.period})` : o.title);
const oneLine = (value: string) => value.replace(/[\r\n]+/g, ' ');

/** To a signatory: a document is waiting for their approval. The document itself is read in the application. */
export function approvalRequestEmail(o: BoardNotice & { requester: string }): { subject: string; html: string } {
  const tr = translator(o.lang);
  return {
    subject: oneLine(`[iComply] ${tr('Pedido de aprovação')} — ${o.title}`),
    html: emailFrame(tr, {
      subheading: tr('Relatórios para o Conselho'),
      heading: tr('Pedido de aprovação'),
      body: [
        paragraph(tr('{requester} pede a sua aprovação do documento «{document}» de {organization}.', { requester: o.requester, document: boardName(o), organization: o.organization })),
        paragraph(tr('Entre na aplicação com o seu utilizador, abra o documento, leia-o e assine.')),
      ].join(''),
      button: { label: tr('Abrir o documento'), link: o.link },
      footer: tr('Recebe este email porque foi indicado como signatário. A aprovação só fica registada depois de assinar na aplicação.'),
    }),
  };
}

/** To who asked and who signed: every signature is in. */
export function approvalDoneEmail(o: BoardNotice): { subject: string; html: string } {
  const tr = translator(o.lang);
  return {
    subject: oneLine(`[iComply] ${tr('Documento aprovado')} — ${o.title}`),
    html: emailFrame(tr, {
      subheading: tr('Relatórios para o Conselho'),
      heading: tr('Documento aprovado'),
      body: paragraph(tr('O documento «{document}» de {organization} foi assinado por todos os signatários.', { document: boardName(o), organization: o.organization })),
      button: { label: tr('Abrir o documento'), link: o.link },
      footer: tr('Pode descarregar o PDF com o registo das assinaturas na página de Relatórios para o Conselho.'),
    }),
  };
}

register({
  'Pedido de aprovação': ['Approval request', 'Solicitud de aprobación', 'Demande d’approbation'],
  'Relatórios para o Conselho': ['Board reports', 'Informes para el Consejo', 'Rapports pour le Conseil'],
  '{requester} pede a sua aprovação do documento «{document}» de {organization}.': ['{requester} is asking you to approve the document “{document}” of {organization}.', '{requester} solicita su aprobación del documento «{document}» de {organization}.', '{requester} demande votre approbation du document « {document} » de {organization}.'],
  'Entre na aplicação com o seu utilizador, abra o documento, leia-o e assine.': ['Sign in to the application with your account, open the document, read it and sign.', 'Entre en la aplicación con su usuario, abra el documento, léalo y fírmelo.', 'Connectez-vous à l’application avec votre compte, ouvrez le document, lisez-le et signez.'],
  'Abrir o documento': ['Open the document', 'Abrir el documento', 'Ouvrir le document'],
  'Recebe este email porque foi indicado como signatário. A aprovação só fica registada depois de assinar na aplicação.': ['You receive this email because you were named as a signatory. The approval is only recorded once you sign in the application.', 'Recibe este correo porque ha sido indicado como firmante. La aprobación solo queda registrada cuando firme en la aplicación.', 'Vous recevez cet e-mail parce que vous avez été désigné signataire. L’approbation n’est enregistrée qu’après votre signature dans l’application.'],
  'Documento aprovado': ['Document approved', 'Documento aprobado', 'Document approuvé'],
  'O documento «{document}» de {organization} foi assinado por todos os signatários.': ['The document “{document}” of {organization} has been signed by every signatory.', 'El documento «{document}» de {organization} ha sido firmado por todos los firmantes.', 'Le document « {document} » de {organization} a été signé par tous les signataires.'],
  'Pode descarregar o PDF com o registo das assinaturas na página de Relatórios para o Conselho.': ['You can download the PDF with the record of signatures on the Board reports page.', 'Puede descargar el PDF con el registro de firmas en la página de Informes para el Consejo.', 'Vous pouvez télécharger le PDF avec le relevé des signatures sur la page Rapports pour le Conseil.'],
  'diário': ['daily', 'diario', 'quotidien'],
  'semanal': ['weekly', 'semanal', 'hebdomadaire'],
  'mensal': ['monthly', 'mensual', 'mensuel'],
  'trimestral': ['quarterly', 'trimestral', 'trimestriel'],
  'Índice de conformidade': ['Compliance index', 'Índice de cumplimiento', 'Indice de conformité'],
  'Riscos críticos/altos': ['Critical/high risks', 'Riesgos críticos/altos', 'Risques critiques/élevés'],
  'CAPA em aberto': ['Open CAPA', 'CAPA abiertas', 'CAPA ouvertes'],
  'O relatório «{report}» de {organization} foi gerado e segue em anexo.': ['The report “{report}” of {organization} has been generated and is attached.', 'El informe «{report}» de {organization} se ha generado y va adjunto.', 'Le rapport « {report} » de {organization} a été généré et se trouve en pièce jointe.'],
  'O relatório «{report}» de {organization} foi gerado e está pronto para consulta.': ['The report “{report}” of {organization} has been generated and is ready to view.', 'El informe «{report}» de {organization} se ha generado y está listo para consultar.', 'Le rapport « {report} » de {organization} a été généré et est prêt à consulter.'],
  'Agendamento: {name} ({frequency}).': ['Schedule: {name} ({frequency}).', 'Programación: {name} ({frequency}).', 'Planification : {name} ({frequency}).'],
  'Relatório automático': ['Automatic report', 'Informe automático', 'Rapport automatique'],
  'Relatório disponível': ['Report available', 'Informe disponible', 'Rapport disponible'],
  'Ver na plataforma': ['Open in the platform', 'Ver en la plataforma', 'Voir sur la plateforme'],
  'Para alterar ou parar este envio, abra os agendamentos na página de Relatórios.': ['To change or stop these emails, open the schedules on the Reports page.', 'Para cambiar o detener este envío, abra las programaciones en la página de Informes.', 'Pour modifier ou arrêter cet envoi, ouvrez les planifications sur la page Rapports.'],
});
