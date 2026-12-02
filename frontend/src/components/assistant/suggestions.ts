/**
 * Starting points of the assistant. Choosing one only fills the message box: the person reads, adjusts and sends.
 * The keys of PAGE_SUGGESTIONS are the first segment of the page's path.
 */
export interface Suggestion { label: string; prompt: string }

export const DEFAULT_SUGGESTIONS: Suggestion[] = [
  { label: 'O que precisa da minha atenção?', prompt: 'Com base nos dados da organização, o que precisa de atenção primeiro e porquê?' },
  { label: 'Resumo para a gestão', prompt: 'Prepara um resumo curto do estado de conformidade para a gestão de topo.' },
  { label: 'Preparar a próxima auditoria', prompt: 'Que devo preparar para a próxima auditoria? Indica por ordem de prioridade.' },
];

export const PAGE_SUGGESTIONS: Record<string, Suggestion[]> = {
  risks: [
    { label: 'Riscos mais altos', prompt: 'Quais são os riscos mais altos e que tratamento propões para cada um?' },
    { label: 'Riscos sem tratamento', prompt: 'Que riscos precisam ainda de um plano de tratamento?' },
    { label: 'Resumo de risco para a gestão', prompt: 'Resume o perfil de risco da organização para a gestão de topo.' },
  ],
  audits: [
    { label: 'Preparar a próxima auditoria', prompt: 'Que devo preparar para a próxima auditoria? Indica evidências e responsáveis.' },
    { label: 'Perguntas que o auditor fará', prompt: 'Que perguntas é provável o auditor fazer e como devo responder?' },
    { label: 'Evidências em falta', prompt: 'Que evidências costumam faltar numa auditoria e como as recolho?' },
  ],
  'ai-governance': [
    { label: 'Rascunho de política de IA', prompt: 'Redige um rascunho de política de utilização de IA alinhada com a ISO/IEC 42001.' },
    { label: 'Obrigações do AI Act', prompt: 'Que obrigações do Regulamento de IA da UE se aplicam a quem usa sistemas de IA de terceiros?' },
    { label: 'Avaliação de impacto', prompt: 'Como faço a avaliação de impacto de um sistema de IA? Dá-me um guião.' },
  ],
  gdpr: [
    { label: 'Preciso de uma DPIA?', prompt: 'Em que casos preciso de uma avaliação de impacto (DPIA)? Dá-me os critérios.' },
    { label: 'Violação de dados: passos', prompt: 'Tivemos uma violação de dados pessoais. Que passos e prazos tenho de cumprir?' },
    { label: 'Rever o registo de tratamentos', prompt: 'O que deve constar do registo de atividades de tratamento (ROPA)?' },
  ],
  policies: [
    { label: 'Gerar rascunho de política', prompt: 'Redige um rascunho de política de segurança da informação com âmbito, responsabilidades e revisão.' },
    { label: 'Políticas em falta', prompt: 'Que políticas é habitual faltarem para a ISO 27001 e o RGPD?' },
    { label: 'Plano de revisão', prompt: 'Propõe um plano anual de revisão das políticas.' },
  ],
  nis2: [
    { label: 'Lacunas face à NIS2', prompt: 'Quais são as medidas exigidas pela NIS2 e onde estão as lacunas mais comuns?' },
    { label: 'Notificar um incidente', prompt: 'Que prazos e conteúdos tem a notificação de um incidente na NIS2?' },
    { label: 'Responsabilidade da gestão', prompt: 'Que obrigações tem o órgão de gestão ao abrigo da NIS2?' },
  ],
};

export const COMMANDS: (Suggestion & { command: string })[] = [
  { command: '/politica', label: 'Gerar rascunho de política', prompt: 'Gera um rascunho de política de [tema] para conformidade com [norma], com âmbito, definições, responsabilidades, requisitos e revisão.' },
  { command: '/lacunas', label: 'Análise de lacunas', prompt: 'Faz uma análise de lacunas face a [norma] com base nos dados da organização e ordena por prioridade.' },
  { command: '/auditoria', label: 'Preparar auditoria', prompt: 'Prepara a auditoria [interna/externa] de [norma]: lista de verificação, evidências e perguntas prováveis.' },
  { command: '/resumo', label: 'Resumo para a gestão', prompt: 'Prepara um resumo curto do estado de conformidade para a gestão de topo.' },
];
