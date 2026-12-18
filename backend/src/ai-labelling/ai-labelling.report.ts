// ── The documents (PDF): the record of one content, and the labelling policy ──
import { LANGUAGES, Policy } from './ai-labelling.rules';
import {
  AI_USE_PT, day, decisionText, FORMAT_PT, ICON_PT, LANGUAGE_PT, markingsText, obligationsText, placementsText,
  reasonsText, RESULT_PT, ROLE_PT, SOURCE_PT, yesNo,
} from './ai-labelling.labels';
import type { AiLabellingService } from './ai-labelling.service';

type ItemData = Awaited<ReturnType<AiLabellingService['document']>>;
type PolicyData = Awaited<ReturnType<AiLabellingService['policyDocument']>>;

const stamp = (d: Date) => d.toLocaleDateString('pt-PT', { timeZone: 'Europe/Lisbon' });
// the standard PDF fonts write Windows-1252 only: other accented letters lose the accent, the rest shows as "?"
const OUTSIDE = /[^\t\n\r\x20-\x7e\xa0-\xff–—‘’‚“”„†‡•…‰‹›€™ŒœŠšŸŽžƒˆ˜]/gu;
const PLAIN: Record<string, string> = { Ł: 'L', ł: 'l', Đ: 'D', đ: 'd', Ħ: 'H', ħ: 'h', ı: 'i' };
export const printable = (s: string) => s.replace(OUTSIDE, (c) => {
  const bare = PLAIN[c] ?? c.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  return /^[\x20-\x7e]+$/.test(bare) ? bare : '?';
});

interface Page {
  write: (text: string, font?: string, size?: number, color?: string) => void;
  heading: (label: string) => void;
  field: (label: string, value: string | null | undefined) => void;
  gap: (lines?: number) => void;
}

async function pdf(footer: string, body: (page: Page) => void): Promise<Buffer> {
  const pdfkit = await import('pdfkit');
  const PDFDocument = (pdfkit as any).default ?? pdfkit;
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 48, bufferPages: true });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const left = 48;
    const width = doc.page.width - 96;
    const room = (h: number) => { if (doc.y + h > doc.page.height - 60) doc.addPage(); };
    const write: Page['write'] = (value, font = 'Helvetica', size = 9.5, color = '#0f172a') => {
      doc.font(font).fontSize(size).fillColor(color).text(printable(value), left, doc.y, { width });
    };
    body({
      write,
      heading: (label) => {
        room(70);
        doc.moveDown(0.9);
        write(label, 'Helvetica-Bold', 11.5);
        doc.moveDown(0.3);
      },
      field: (label, value) => {
        room(36);
        write(label, 'Helvetica-Bold', 9, '#475569');
        write(value?.trim() || '—');
        doc.moveDown(0.35);
      },
      gap: (lines = 0.4) => doc.moveDown(lines),
    });

    const pages = doc.bufferedPageRange();
    for (let i = pages.start; i < pages.start + pages.count; i++) {
      doc.switchToPage(i);
      doc.page.margins.bottom = 0; // the footer sits in the margin without starting a page
      doc.font('Helvetica').fontSize(7).fillColor('#94a3b8')
        .text(printable(`${footer} · Gerado pelo iComply · página ${i + 1} de ${pages.count}`),
          left, doc.page.height - 30, { width, align: 'right', lineBreak: false });
    }
    doc.end();
  });
}

export function contentPdf(data: ItemData, now = new Date()): Promise<Buffer> {
  const { snapshot: s, approved, published, withdrawnAt, outcomeAtPublication, checks } = data;
  // the day it really went out can bring a duty that the planned date did not
  const outcome = outcomeAtPublication ?? s.outcome;
  const a = s.assessment;
  const t = s.treatment;
  return pdf(`${s.ref} · versão ${s.version}${approved ? '' : ' · rascunho'}`, ({ write, heading, field, gap }) => {
    write('Registo de rotulagem de conteúdo de IA', 'Helvetica-Bold', 17);
    write(`${s.ref} · versão ${s.version} · ${s.title}`, 'Helvetica', 11, '#475569');
    write(s.organization, 'Helvetica', 10, '#475569');
    gap();
    write(
      approved ? `Aprovado em ${stamp(approved.at)} por ${approved.by}.` : 'RASCUNHO — por aprovar. Este documento ainda não é prova de decisão.',
      'Helvetica-Bold', 10, approved ? '#166534' : '#b91c1c',
    );
    write(`Regulamento (UE) 2024/1689, artigo 50.º, e Orientações da Comissão C/2026/6005. Emitido em ${stamp(now)}.`, 'Helvetica', 8, '#64748b');

    heading('Conteúdo');
    field('Formato', s.formats.map((f) => FORMAT_PT[f] ?? f).join(', '));
    field('Canal e público', [s.channel, s.audience].filter(Boolean).join(' · '));
    field('Unidade de negócio', s.businessUnit);
    field('Versão do conteúdo', s.contentVersion);
    field('Responsável', s.owner);
    field('Registado por', s.createdBy);
    field('Sistema de IA', s.system ? [s.system.name, s.system.version, s.system.vendor].filter(Boolean).join(' · ') : null);
    if (s.supplier) field('Fornecedor do conteúdo', s.supplier);
    if (a.supplierDeclaration) field('O que o fornecedor declarou', a.supplierDeclaration);

    heading('Avaliação');
    field('Utilização de IA', a.aiUse ? AI_USE_PT[a.aiUse] : null);
    field('Papel da organização', a.role ? ROLE_PT[a.role] : null);
    if (a.generatedAt) field('Criado em', day(a.generatedAt));
    if (a.lawEnforcement) field('Autorização legal (aplicação da lei)', a.legalBasis);
    if (s.formats.some((f) => f !== 'TEXT')) {
      field('Conteúdo proibido pelo artigo 5.º', yesNo(a.prohibited));
      field('Falsificação profunda: semelhança apreciável / pessoas, objetos, locais ou acontecimentos / existentes ou plausíveis / pareceria autêntico',
        [a.dfResembles, a.dfSubject, a.dfExisting, a.dfSeemsAuthentic].map(yesNo).join(' / '));
      if (a.artistic !== null) field('Obra manifestamente artística, criativa, satírica ou ficcional', yesNo(a.artistic));
      if (a.informative !== null) field('Caráter informativo ou comercial reconhecível', yesNo(a.informative));
    }
    if (s.formats.includes('TEXT')) {
      field('Publicado para informar o público sobre matéria de interesse público', yesNo(a.publicInterest));
      if (a.humanReview !== null) field('Revisão humana substantiva ou controlo editorial', yesNo(a.humanReview));
      if (a.humanReview) {
        field('Quem reviu', a.reviewerName);
        field('O que foi verificado', a.reviewNotes);
        field('Responsabilidade editorial', [a.editorialResponsible, a.editorialContact].filter(Boolean).join(' · '));
        field('Alterações substantivas feitas por IA depois da revisão', yesNo(a.aiAfterReview));
      }
    }

    heading('Resultado');
    field('O que o artigo 50.º pede', obligationsText(outcome));
    if (outcome.reasons.length) field('Fundamentos', reasonsText(outcome));
    if (obligationsText(outcome) !== obligationsText(s.outcome)) {
      field('Avaliado de novo com a data de publicação. Na aprovação, o resultado era', obligationsText(s.outcome));
    }
    field('Decisão da organização', decisionText(outcome, t));
    if (t.rationale) field('Justificação', t.rationale);

    heading('Tratamento');
    field('Aviso ou texto aprovado', t.disclosureText);
    field('Idioma e ícone', `${LANGUAGE_PT[t.language]} · ${ICON_PT[t.icon]}`);
    field('Onde aparece', placementsText(t));
    field('Visível na primeira exposição / claro e distinguível / acessível',
      `${yesNo(t.firstExposure)} / ${yesNo(t.clear)} / ${yesNo(t.accessible)}`);
    field('Marcação legível por máquina', markingsText(t) ? `${markingsText(t)}${t.markingTested ? ' (testada)' : ''}` : null);
    if (t.evidenceUrl) field('Evidência', t.evidenceUrl);
    if (t.notes) field('Notas', t.notes);

    heading('Publicação e verificações');
    field('Publicação', published ? `${day(published.at)}${published.url ? ` · ${published.url}` : ''}` : null);
    if (withdrawnAt) field('Retirado em', day(withdrawnAt));
    if (!checks.length) write('Sem verificações registadas para esta versão.');
    for (const c of checks) {
      field(`${day(c.checkedAt)} · ${SOURCE_PT[c.source] ?? c.source} · ${RESULT_PT[c.result] ?? c.result} · ${c.checkedByName}`,
        [
          c.findings,
          c.impact && `Impacto: ${c.impact}`,
          c.cause && `Causa: ${c.cause}`,
          c.correction && `Correção: ${c.correction}`,
          c.closedAt && `Encerrada em ${day(c.closedAt)} por ${c.closedByName}.`,
          c.result === 'NONCONFORMITY' && !c.closedAt && 'Em aberto.',
        ].filter(Boolean).join('\n'));
    }
  });
}

const WORDING_PT = { generated: 'Conteúdo gerado', modified: 'Conteúdo modificado', audio: 'Aviso falado', text: 'Aviso em texto' };

export function policyPdf(data: PolicyData, now = new Date()): Promise<Buffer> {
  const p: Policy = data.policy;
  return pdf(`Política de rotulagem de IA · ${data.organization}`, ({ write, heading, field }) => {
    write('Política de rotulagem de conteúdos de inteligência artificial', 'Helvetica-Bold', 16);
    write(data.organization, 'Helvetica', 11, '#475569');
    write(
      data.updatedAt ? `Última alteração em ${stamp(data.updatedAt)} por ${data.updatedByName}.` : 'Ainda não foi preenchida.',
      'Helvetica', 9, '#64748b',
    );
    write(`Regulamento (UE) 2024/1689, artigo 50.º. Emitido em ${stamp(now)}.`, 'Helvetica', 8, '#64748b');

    heading('Responsabilidade editorial');
    field('Pessoa ou função responsável', [p.responsibleName, p.responsibleRole].filter(Boolean).join(' · '));
    field('Contacto publicado', p.responsibleContact);
    field('Onde o público o encontra', p.publicUrl);

    heading('Como se identifica, decide, aprova e publica');
    write(p.process || '—');
    heading('Exemplos aplicados à organização');
    write(p.examples || '—');
    heading('Meios humanos e organizativos');
    write(p.resources || '—');
    heading('Sensibilização e formação');
    write(p.training || '—');

    heading('Verificação e correção');
    field('Periodicidade das verificações', `De ${p.checkEveryMonths} em ${p.checkEveryMonths} meses`);
    field('Canal para comunicar falhas', p.reportingChannel);
    field('Aprovação por uma segunda pessoa', yesNo(p.secondPerson));

    heading('Textos aprovados');
    for (const lang of LANGUAGES) {
      write(LANGUAGE_PT[lang], 'Helvetica-Bold');
      for (const [key, name] of Object.entries(WORDING_PT)) write(`${name}: ${p.wording[lang][key as keyof typeof WORDING_PT]}`);
      write(' ');
    }
  });
}
