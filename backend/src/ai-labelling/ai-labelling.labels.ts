// How the codes read in the documents (Excel and PDF), which are written in Portuguese.
import type { Duty, Outcome, Reason, Treatment } from './ai-labelling.rules';

export const FORMAT_PT: Record<string, string> = { TEXT: 'Texto', IMAGE: 'Imagem', AUDIO: 'Áudio', VIDEO: 'Vídeo' };
export const STATUS_PT: Record<string, string> = {
  DRAFT: 'Rascunho', APPROVED: 'Aprovado, por publicar', PUBLISHED: 'Publicado', WITHDRAWN: 'Retirado',
};
export const ROLE_PT: Record<string, string> = {
  DEPLOYER: 'Responsável pela implantação (usa a IA sob a sua autoridade)',
  PROVIDER: 'Prestador (disponibiliza o sistema que gera o conteúdo)',
  BOTH: 'Prestador e responsável pela implantação',
  THIRD_PARTY: 'Publica conteúdo de terceiros, sem controlo sobre o uso de IA',
};
export const AI_USE_PT: Record<string, string> = {
  NONE: 'Sem IA',
  ASSISTED_EDITING: 'Apoio à edição normalizada (ortografia, formatação, pequenos ajustes)',
  TRANSLATION: 'Tradução feita por IA',
  MANIPULATED: 'Conteúdo existente alterado de forma substancial por IA',
  GENERATED: 'Conteúdo gerado por IA',
};
export const DUTY_PT: Record<Duty, string> = {
  PROVIDER_MARKING: 'Marcação legível por máquina e deteção (artigo 50.º, n.º 2)',
  DEEPFAKE: 'Divulgar a falsificação profunda (artigo 50.º, n.º 4, primeiro parágrafo)',
  DEEPFAKE_ARTISTIC: 'Divulgação adequada à obra artística, criativa, satírica ou ficcional (artigo 50.º, n.º 4)',
  PUBLIC_TEXT: 'Rotular o texto sobre matéria de interesse público (artigo 50.º, n.º 4, segundo parágrafo)',
};
export const REASON_PT: Record<Reason, string> = {
  NO_AI: 'O conteúdo não foi gerado nem alterado por IA',
  STANDARD_EDITING: 'Apoio à edição normalizada, sem alteração substancial',
  LAW_ENFORCEMENT: 'Utilização autorizada por lei para prevenir ou investigar infrações penais',
  BEFORE_APPLICATION: 'Anterior a 2 de agosto de 2026: sem obrigação retroativa',
  NOT_DEEPFAKE: 'Não reúne os quatro critérios de falsificação profunda',
  NOT_PUBLIC_INTEREST: 'Não é publicado para informar o público sobre matérias de interesse público',
  EDITORIAL_REVIEW: 'Revisão humana substantiva e responsabilidade editorial identificada',
  EXCEPTION_INCOMPLETE: 'Dispensa não aplicada: falta identificar quem reviu, o que verificou ou quem tem a responsabilidade editorial',
  THIRD_PARTY: 'Sem dever direto de rotulagem: convém exigir a informação ao fornecedor',
};
export const ICON_PT: Record<string, string> = {
  NONE: 'Sem ícone', AI: 'AI', AI_GENERATED: 'AI gerado', AI_MODIFIED: 'AI modificado',
};
export const PLACEMENT_PT: Record<string, string> = {
  IMAGE_OVERLAY: 'Sobre a imagem', CAPTION: 'Legenda junto ao conteúdo', VIDEO_START: 'No início do vídeo',
  VIDEO_INTERVALS: 'Repetido ao longo do vídeo', VIDEO_PERSISTENT: 'Sempre visível no vídeo',
  AUDIO_SPOKEN_START: 'Aviso falado no início', AUDIO_SPOKEN_REPEAT: 'Aviso falado repetido',
  TEXT_TOP: 'No topo do texto, junto ao título', TEXT_COLOPHON: 'Ficha técnica no início',
  INTERFACE_NOTICE: 'Aviso na interface antes da exposição', CREDITS: 'Créditos ou ponto de entrada da obra',
};
export const MARKING_PT: Record<string, string> = {
  METADATA: 'Metadados assinados', WATERMARK: 'Marca de água impercetível', FINGERPRINT: 'Impressão digital do conteúdo',
  LOG: 'Registo de geração',
};
export const SOURCE_PT: Record<string, string> = {
  SAMPLE: 'Verificação por amostragem', COMPLAINT: 'Reclamação ou aviso recebido', SUPPLIER: 'Falha de fornecedor', OTHER: 'Outra',
};
export const RESULT_PT: Record<string, string> = { OK: 'Conforme', NONCONFORMITY: 'Não conforme' };
export const LANGUAGE_PT: Record<string, string> = { pt: 'Português', en: 'Inglês', es: 'Espanhol', fr: 'Francês' };

export const day = (v: Date | string | null | undefined) =>
  v ? new Date(v).toISOString().slice(0, 10).split('-').reverse().join('/') : '';
export const yesNo = (v: boolean | null | undefined) => (v === null || v === undefined ? '—' : v ? 'Sim' : 'Não');

export const obligationsText = (o: Outcome) =>
  o.blocked ? 'Proibido (artigo 5.º)' : o.duties.length ? o.duties.map((d) => DUTY_PT[d]).join('; ') : 'Sem dever de rotulagem';
export const reasonsText = (o: Outcome) => o.reasons.map((r) => REASON_PT[r]).join('; ');
export const decisionText = (o: Outcome, t: Treatment) => {
  if (o.blocked) return 'Não publicar';
  const label = t.label ?? o.labelSuggested;
  return label ? 'Rotular' : 'Não rotular';
};
export const placementsText = (t: Treatment) => t.placements.map((p) => PLACEMENT_PT[p] ?? p).join('; ');
export const markingsText = (t: Treatment) => t.markings.map((m) => MARKING_PT[m] ?? m).join('; ');
