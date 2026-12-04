// ── The assessment as a document (PDF) ────────────────────────
import { applicability, ELEMENT_PT, FriaContent, RIGHTS_PT } from './fria-rules';
import type { FriaService } from './fria.service';

type DocumentData = Awaited<ReturnType<FriaService['document']>>;

const AREA_PT: Record<string, string> = {
  H_BIOMETRICS: '1. Biometria', H_CRITICAL_INFRA: '2. Infraestruturas críticas', H_EDUCATION: '3. Educação e formação profissional',
  H_EMPLOYMENT: '4. Emprego e gestão de trabalhadores', H_ESSENTIAL_SERVICES: '5. Acesso a serviços essenciais',
  H_LAW_ENFORCEMENT: '6. Aplicação da lei', H_MIGRATION: '7. Migração, asilo e fronteiras',
  H_JUSTICE_DEMOCRACY: '8. Administração da justiça e processos democráticos',
  NOT_ANNEX_III: 'Não é um sistema de risco elevado do anexo III',
};
const DEPLOYER_PT: Record<string, string> = {
  PUBLIC_BODY: 'Organismo de direito público', PUBLIC_SERVICE: 'Entidade privada que presta serviços públicos',
  OTHER: 'Outra entidade',
};
const FREQUENCY_PT: Record<string, string> = {
  CONTINUOUS: 'Contínua', DAILY: 'Diária', WEEKLY: 'Semanal', MONTHLY: 'Mensal', OCCASIONAL: 'Ocasional',
};
const CONCLUSION_PT: Record<string, string> = {
  PROCEED: 'Pode ser utilizado', CONDITIONS: 'Pode ser utilizado com condições', DO_NOT_DEPLOY: 'Não deve ser utilizado',
};
const APPLICABILITY_PT: Record<string, string> = {
  REQUIRED: 'Exigida pelo artigo 27.º, n.º 1', NOT_REQUIRED: 'Não exigida pelo artigo 27.º, n.º 1 (feita voluntariamente)',
  UNDETERMINED: 'Enquadramento por determinar',
};

const day = (v: Date | string | null | undefined) =>
  v ? new Date(v).toISOString().slice(0, 10).split('-').reverse().join('/') : '—';
const stamp = (d: Date) => d.toLocaleDateString('pt-PT', { timeZone: 'Europe/Lisbon' });

// the standard PDF fonts have no emoji or other symbols outside Latin-1 and a few typographic marks
const printable = (s: string) => s.replace(/[^\t\n\r\x20-\x7e\xa0-\xff–—‘’“”•…€]/g, '?');

export async function friaPdf(data: DocumentData, now = new Date()): Promise<Buffer> {
  const pdfkit = await import('pdfkit');
  const PDFDocument = (pdfkit as any).default ?? pdfkit;
  const { snapshot: s, approved, notification } = data;
  const c: FriaContent = s.content;

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 48, bufferPages: true });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const left = 48;
    const width = doc.page.width - 96;
    const room = (h: number) => { if (doc.y + h > doc.page.height - 60) doc.addPage(); };
    const write = (text: string, font = 'Helvetica', size = 9.5, color = '#0f172a') => {
      doc.font(font).fontSize(size).fillColor(color).text(printable(text), left, doc.y, { width });
    };
    const heading = (label: string) => {
      room(70);
      doc.moveDown(0.9);
      write(label, 'Helvetica-Bold', 11.5);
      doc.moveDown(0.3);
    };
    const field = (label: string, value: string | null | undefined) => {
      room(36);
      write(label, 'Helvetica-Bold', 9, '#475569');
      write(value?.trim() || '—');
      doc.moveDown(0.35);
    };

    write('Avaliação de impacto nos direitos fundamentais', 'Helvetica-Bold', 17);
    write(`${s.ref} · versão ${s.version} · ${s.title}`, 'Helvetica', 11, '#475569');
    write(s.organization, 'Helvetica', 10, '#475569');
    doc.moveDown(0.4);
    write(
      approved
        ? `Aprovada em ${stamp(approved.at)} por ${approved.by}.`
        : 'RASCUNHO — por aprovar. Este documento ainda não é a avaliação.',
      'Helvetica-Bold', 10, approved ? '#166534' : '#b91c1c',
    );
    write(`Regulamento (UE) 2024/1689, artigo 27.º (alterado pelo Regulamento (UE) 2026/1744). Emitido em ${stamp(now)}.`, 'Helvetica', 8, '#64748b');

    heading(ELEMENT_PT.APPLICABILITY);
    field('Sistema de IA', s.system ? [s.system.name, s.system.version, s.system.vendor].filter(Boolean).join(' · ') : null);
    field('Finalidade prevista (inventário)', s.system?.purpose);
    field('Domínio do anexo III', c.area ? AREA_PT[c.area] : null);
    if (c.point5b || c.point5c) {
      field('Ponto 5', [c.point5b && 'alínea b) avaliação de crédito', c.point5c && 'alínea c) seguros de vida e de saúde'].filter(Boolean).join('; '));
    }
    field('Responsável pela implantação', c.deployer ? DEPLOYER_PT[c.deployer] : null);
    field('Enquadramento', APPLICABILITY_PT[applicability(c)]);
    field('Responsável pela avaliação', s.owner);
    if (c.reviewReason) field('Motivo desta revisão', c.reviewReason);
    if (c.reusedAssessments) field('Avaliações anteriores ou do prestador em que se baseia (n.º 2)', c.reusedAssessments);

    heading(ELEMENT_PT.PROCESS);
    write(c.process || '—');

    heading(ELEMENT_PT.PERIOD);
    field('Período', c.periodStart
      ? (c.periodEnd ? `De ${day(c.periodStart)} a ${day(c.periodEnd)}` : `Desde ${day(c.periodStart)}, sem data de fim`)
      : null);
    field('Frequência', c.frequency ? FREQUENCY_PT[c.frequency] : null);
    if (c.periodNotes) field('Observações', c.periodNotes);

    heading(ELEMENT_PT.GROUPS);
    if (!c.groups.length) write('—');
    for (const g of c.groups) {
      room(36);
      write(`• ${g.name}${g.vulnerable ? ' (grupo vulnerável)' : ''}${g.size ? ` · ${g.size}` : ''}`, 'Helvetica-Bold');
      if (g.description) write(g.description);
      doc.moveDown(0.25);
    }

    heading(ELEMENT_PT.RISKS);
    field('Informação do prestador tida em conta (artigo 13.º)', c.providerInfo);
    if (!c.risks.length) write('Sem riscos descritos.');
    c.risks.forEach((r, i) => {
      room(80);
      write(`Risco ${i + 1}: ${r.description}`, 'Helvetica-Bold');
      write(`Direitos: ${r.rights.map((x) => RIGHTS_PT[x] ?? x).join('; ') || '—'}`);
      write(`Grupos: ${r.groupIds.map((id) => c.groups.find((g) => g.id === id)?.name).filter(Boolean).join('; ') || '—'}`);
      write(`Probabilidade ${r.likelihood} e gravidade ${r.severity} (de 1 a 5)${
        r.residualLikelihood ? `; após as medidas ${r.residualLikelihood} e ${r.residualSeverity}` : ''}.`);
      write(`Medidas: ${r.measures || '—'}`);
      doc.moveDown(0.4);
    });

    heading(ELEMENT_PT.OVERSIGHT);
    field('Como é aplicada, de acordo com as instruções de utilização', c.oversight);
    field('Quem supervisiona', c.oversightPeople);
    field('Competência e formação', c.oversightTraining);

    heading(ELEMENT_PT.MEASURES);
    field('O que se faz se um risco se materializar', c.response);
    field('Governação interna', c.governance);
    field('Mecanismo de apresentação de queixas', c.complaints);

    if (s.dpia || c.dpiaSections) {
      heading('Avaliação de impacto sobre a proteção de dados (n.º 4)');
      field('DPIA relacionada', s.dpia ? `${s.dpia.title} (${s.dpia.status})` : null);
      field('Secções para que se remete ou partes integradas', c.dpiaSections);
    }

    heading(ELEMENT_PT.CONCLUSION);
    field('Decisão', c.conclusion ? CONCLUSION_PT[c.conclusion] : null);
    field('Fundamentação e condições', c.conclusionNotes);
    if (c.consultation) field('Pessoas ou entidades ouvidas', c.consultation);
    field('Próxima revisão', day(s.nextReviewAt));

    heading('Notificação à autoridade de fiscalização do mercado (n.º 3)');
    if (notification?.exempt) field('Dispensa (artigo 46.º, n.º 1)', notification.exempt);
    else if (notification?.notifiedAt) {
      field('Autoridade', notification.authorityName);
      field('Data e referência', `${day(notification.notifiedAt)}${notification.reference ? ` · ${notification.reference}` : ''}`);
    } else write('Sem notificação registada para esta versão.');
    doc.moveDown(0.3);
    write('A notificação do artigo 27.º, n.º 3, é feita com o modelo de questionário do Serviço para a IA. Este documento reúne a informação da avaliação e não substitui esse modelo.', 'Helvetica-Oblique', 8, '#64748b');

    const pages = doc.bufferedPageRange();
    for (let i = pages.start; i < pages.start + pages.count; i++) {
      doc.switchToPage(i);
      doc.page.margins.bottom = 0; // the footer sits in the margin without starting a page
      doc.font('Helvetica').fontSize(7).fillColor('#94a3b8')
        .text(`${s.ref} · versão ${s.version}${approved ? '' : ' · rascunho'} · Gerado pelo iComply · página ${i + 1} de ${pages.count}`,
          left, doc.page.height - 30, { width, align: 'right', lineBreak: false });
    }
    doc.end();
  });
}
