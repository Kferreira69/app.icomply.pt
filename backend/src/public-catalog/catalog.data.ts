// The product manifest: what iComply does today, by governance domain. This file is the single
// source of truth the website reads (GET /public/catalog) — the site must not promise anything
// that is not listed here as `available`, and everything built here is published to the site.
//
// Maintenance rule: when a module, domain or standard ships (or stops being a promise), change it
// HERE in the same commit. Tests keep it honest: every standard of the generic engine must be
// listed as available, and every module key must be a real permission module.

export type StandardStatus =
  | 'available'  // a module or checklist exists in the app
  | 'partial'    // exists in part (diagnostic, control mapping…) — see `note`
  | 'roadmap';   // promised / planned, not in the app yet

export interface CatalogStandard {
  name: string;
  status: StandardStatus;
  note?: string;
  /** In-app path, when there is one (not exposed to the site as a link, informational). */
  appPath?: string;
}

export interface CatalogDomain {
  /** Machine key. */
  id: string;
  /** Number on the website ("07"); null when the site has no card for it yet. */
  number: string | null;
  name: string;
  tagline: string;
  standards: CatalogStandard[];
  capabilities: string[];
  /** Permission modules (backend/src/permissions) that make up the domain. */
  modules: string[];
  /**
   * Icon of the domain: the lucide icon (kebab-case name) that the app's menu shows for this governance
   * (frontend/src/components/layout/, useNavModel). The website uses the same icon.
   */
  icon: string;
  /** Colour of the domain in the menu: hex of the Tailwind 600 shade the menu uses (`bg-<colour>-600`). */
  color: string;
}

export const CATALOG_VERSION = '1.2.0';
export const CATALOG_RELEASED = '2026-10-01';

export const RELEASE_HIGHLIGHTS: string[] = [
  'ISO 14001 (Gestão Ambiental) no domínio ESG & Sustentabilidade, com objetivos ambientais ligados às métricas ESG',
  'Gestão Documental por norma ISO, com versões e aprovação',
  'Pesquisa global que encontra qualquer palavra do conteúdo',
  'Novas normas: ISO 22000, ISO 13485, ISO 20000-1, ISO 27018, ISO 27036, NIST AI RMF e ISO 23894',
];

export const CATALOG_DOMAINS: CatalogDomain[] = [
  {
    id: 'security', number: '01', name: 'Governança de Segurança',
    icon: 'shield-check', color: '#2563eb',
    tagline: 'Segurança da informação e resiliência digital com controlos partilhados.',
    standards: [
      { name: 'ISO 27001 (Declaração de Aplicabilidade)', status: 'available', appPath: '/soa' },
      { name: 'ISO 27002', status: 'available', note: 'Controlos do Anexo A na Declaração de Aplicabilidade', appPath: '/soa' },
      { name: 'NIS2', status: 'available', appPath: '/nis2' },
      { name: 'DORA', status: 'available', note: 'Inclui o Registo de Informação', appPath: '/dora' },
      { name: 'CIS Controls v8', status: 'available', appPath: '/cis' },
      { name: 'SOC 2', status: 'available', appPath: '/soc2' },
      { name: 'TISAX', status: 'available', appPath: '/tisax' },
      { name: 'ISO 20000-1', status: 'available', appPath: '/standards/ISO_20000' },
    ],
    capabilities: ['Checklists por norma', 'Notificação de incidentes NIS2', 'Gestão de serviços de TI (incidentes, problemas, mudanças)', 'Monitorização de dispositivos (iGuard)', 'Add-on Vulnerability Tracking: registo de vulnerabilidades, prazos de correção por gravidade, importação CSV e relatório para auditor'],
    modules: ['soa', 'nis2', 'dora', 'cis', 'soc2', 'tisax', 'itsm', 'iguard'],
  },
  {
    id: 'privacy', number: '02', name: 'Governança de Privacidade',
    icon: 'eye', color: '#9333ea',
    tagline: 'RGPD operacional: registos, avaliações de impacto e pedidos de titulares.',
    standards: [
      { name: 'RGPD', status: 'available', note: 'ROPA, AIPD/DPIA, violações de dados, pedidos de titulares', appPath: '/gdpr' },
      { name: 'ISO 27701', status: 'available', appPath: '/iso27701' },
      { name: 'ISO 27018', status: 'available', appPath: '/standards/ISO_27018' },
      { name: 'ePrivacy', status: 'partial', note: 'Diagnóstico e mapeamento de controlos' },
    ],
    capabilities: [
      'Registo de atividades de tratamento',
      'Avaliações de impacto',
      'Add-on DPIA Wizard: questionário de obrigatoriedade, matriz de risco, parecer do encarregado de proteção de dados e documento para assinar',
      'Portal público de pedidos de titulares',
      'Add-on DSAR Workflows: responsável e avisos de prazo, prorrogação, resposta ao titular com comprovativo e dossiê para auditoria',
      'Gestão de consentimentos',
    ],
    modules: ['gdpr', 'iso27701'],
  },
  {
    id: 'ai', number: '03', name: 'Governança de IA',
    icon: 'brain', color: '#7c3aed',
    tagline: 'Inventário e risco dos sistemas de IA, alinhados com o AI Act e normas de referência.',
    standards: [
      { name: 'EU AI Act', status: 'available', appPath: '/ai-governance' },
      { name: 'ISO 42001', status: 'available', appPath: '/ai-governance' },
      { name: 'NIST AI RMF', status: 'available', appPath: '/standards/NIST_AI_RMF' },
      { name: 'ISO 23894', status: 'available', appPath: '/standards/ISO_23894' },
    ],
    capabilities: [
      'Inventário de sistemas de IA',
      'Add-on AI Inventory: perguntas guiadas do Regulamento de IA com justificação, ligações à ISO/IEC 42001 e exportação em Excel e PDF',
      'Riscos e avaliações de impacto de IA',
      'Add-on FRIA Engine: avaliação de impacto nos direitos fundamentais (artigo 27.º do Regulamento de IA) com aprovação, revisão e documento em PDF',
      'Add-on AI Labelling: rotulagem de conteúdos de IA (artigo 50.º do Regulamento de IA) com classificação guiada, política, aprovação com versões, verificações e documentos em Excel e PDF',
      'Checklists NIST AI RMF e ISO 23894',
    ],
    modules: ['aiGovernance'],
  },
  {
    id: 'ethics', number: '04', name: 'Governança de Ética & Integridade',
    icon: 'scale', color: '#ea580c',
    tagline: 'Canal de denúncias, anticorrupção e prevenção do branqueamento.',
    standards: [
      { name: 'Canal de denúncias', status: 'available', appPath: '/denuncias' },
      { name: 'ISO 37001', status: 'available', appPath: '/anti-bribery' },
      { name: 'ISO 37301', status: 'available', appPath: '/anti-bribery' },
      { name: 'RGPC', status: 'partial', note: 'Diagnóstico e plano de ação' },
      { name: 'AML / KYC', status: 'available', note: 'Casos e rastreios; verificação de identidade (KYC/KYB/sanções) em modo manual desde já e automática quando houver fornecedor ligado e condições aceites', appPath: '/aml' },
    ],
    capabilities: ['Canal de denúncias com acompanhamento', 'Código de conduta e formação', 'Casos e rastreios AML'],
    modules: ['denuncias', 'antiBribery', 'aml'],
  },
  {
    id: 'people', number: '05', name: 'Governança de Pessoas',
    icon: 'briefcase', color: '#16a34a',
    tagline: 'Transparência salarial, saúde e segurança no trabalho e conformidade laboral.',
    standards: [
      { name: 'Transparência salarial (UE)', status: 'available', note: 'Bandas salariais e análise de disparidades', appPath: '/hr-compliance' },
      { name: 'ISO 45001', status: 'available', appPath: '/workforce' },
    ],
    capabilities: ['Bandas salariais e análise de disparidades', 'Formação e incidentes de SST', 'Contratos e trabalho remoto'],
    modules: ['hrCompliance', 'workforce'],
  },
  {
    id: 'third-parties', number: '06', name: 'Governança de Terceiros',
    icon: 'building-2', color: '#0d9488',
    tagline: 'Risco de fornecedores e cadeia de fornecimento TIC.',
    standards: [
      { name: 'Gestão de risco de terceiros (TPRM)', status: 'available', appPath: '/vendors' },
      { name: 'DORA — registo de prestadores TIC', status: 'available', appPath: '/dora/register' },
      { name: 'ISO 27036', status: 'available', appPath: '/standards/ISO_27036' },
    ],
    capabilities: [
      'Inventário e classificação de risco de fornecedores',
      'Questionários de segurança com respostas visíveis e pontuação por pergunta',
      'Add-on Vendor Security: modelos próprios, reavaliação periódica com avisos e anexos de prova',
      'Checklist ISO 27036',
    ],
    modules: ['vendors'],
  },
  {
    id: 'esg', number: '07', name: 'Governança ESG e Sustentabilidade',
    icon: 'leaf', color: '#059669',
    tagline: 'Reporte CSRD/ESRS e GRI e Sistema de Gestão Ambiental ISO 14001, no mesmo domínio.',
    standards: [
      { name: 'CSRD / ESRS', status: 'available', appPath: '/esg' },
      { name: 'GRI', status: 'available', appPath: '/esg' },
      { name: 'ISO 14001', status: 'available', note: 'Requisitos, aspetos e impactos, objetivos (ligados às métricas ESG) e requisitos legais', appPath: '/environment' },
      { name: 'Taxonomia UE', status: 'roadmap' },
    ],
    capabilities: ['Métricas CSRD/ESRS e GRI', 'Aspetos e impactos ambientais com significância', 'Objetivos ambientais ligados às métricas ESG', 'Requisitos legais ambientais'],
    modules: ['esg', 'environment'],
  },
  {
    id: 'quality', number: '08', name: 'Governança de Qualidade e Operações',
    icon: 'clipboard-list', color: '#0891b2',
    tagline: 'Sistemas de gestão da qualidade com documentação controlada e ações corretivas.',
    standards: [
      { name: 'ISO 9001', status: 'available', appPath: '/quality' },
      { name: 'ISO 13485', status: 'available', appPath: '/standards/ISO_13485' },
      { name: 'ISO 22000', status: 'available', appPath: '/standards/ISO_22000' },
    ],
    capabilities: ['Não conformidades e ações corretivas (CAPA)', 'Gestão Documental com versões e aprovação', 'Checklists por norma'],
    modules: ['quality'],
  },
  {
    id: 'audit', number: '09', name: 'Governança de Auditoria & Garantia de Conformidade',
    // The menu has no governance block for audit: icon of the "Audit" area, colour of the "Audit & Assurance" domain.
    icon: 'shield', color: '#4f46e5',
    tagline: 'Auditorias internas, ações corretivas e portal para auditores externos.',
    standards: [
      { name: 'Auditoria interna', status: 'available', appPath: '/audits' },
      { name: 'CAPA', status: 'available', appPath: '/capa' },
      { name: 'Portal de auditores externos', status: 'available', appPath: '/auditor-sessions' },
    ],
    capabilities: ['Planeamento e execução de auditorias', 'Constatações e ações corretivas', 'Partilha segura com auditores externos'],
    modules: ['audits', 'capa'],
  },
  {
    id: 'regulatory-change', number: '10', name: 'Governança de Mudança Regulatória',
    icon: 'calendar-days', color: '#db2777',
    tagline: 'Acompanhar alterações legais e o seu impacto.',
    standards: [
      { name: 'Horizonte regulatório e calendário', status: 'available', appPath: '/regulatory-change' },
    ],
    capabilities: [
      'Registo de alterações regulatórias e impacto', 'Calendário de obrigações', 'Feed regulatório',
      'Add-on Regulatory Monitoring: recolha das fontes oficiais, filtro por temas, alertas por email e passagem a alterações e tarefas',
    ],
    modules: ['regulatoryChange'],
  },
  {
    // Built, but without a card on the website yet.
    id: 'resilience', number: null, name: 'Continuidade e Resiliência',
    icon: 'shield-alert', color: '#d97706',
    tagline: 'Planos de continuidade de negócio e recuperação de desastres.',
    standards: [
      { name: 'ISO 22301', status: 'available', appPath: '/business-continuity' },
    ],
    capabilities: ['Planos BCP/DR', 'Testes e ativos críticos'],
    modules: ['bcp'],
  },
];

/** Platform-wide capabilities that cut across domains. */
export const CATALOG_PLATFORM_FEATURES: string[] = [
  'Add-on Evidência Assinada: assinatura da política de IA e de outras políticas por quem tem e quem não tem conta, com comprovativo em PDF e ligação aos controlos ISO/IEC 42001 (assinatura eletrónica simples); 49 €/mês ou 490 €/ano (sem IVA)',
  'Add-on API Access: chaves de API com permissões, API de integração (riscos, tarefas, evidências e incidentes) e webhooks assinados com novas tentativas',
  'Gestão Documental por norma ISO (versões, aprovação, separação de funções), com documentos partilhados entre normas',
  'Pesquisa global em todo o conteúdo',
  'Controlos unificados entre normas',
  'Riscos, tarefas, evidências e relatórios partilhados por todos os domínios',
  'Relatórios em PDF, Excel e JSON em português, inglês, espanhol e francês: conformidade, riscos, tarefas, evidências, normas e SoA, fornecedores, políticas, RGPD, incidentes e auditorias; Board Pack em PDF com aprovação registada na aplicação',
  'Add-on Advanced Reporting: painel executivo, auditorias, constatações e CAPA consolidados, relatórios à medida, evolução face ao período anterior e envio do ficheiro em anexo; 59 €/mês (sem IVA)',
  'Permissões por função e por módulo e autenticação de dois fatores (2FA)',
  'Add-on Trust Center: portal de confiança público; 29 €/mês ou 290 €/ano (sem IVA), incluído no plano Enterprise',
  'Assistente de IA ao lado de qualquer página, com a possibilidade de usar a chave de IA da própria organização (Anthropic ou OpenAI)',
  'Add-on AI Copilot: 99 €/mês; 49 €/mês com a chave de IA da própria organização (valores sem IVA)',
  'Add-on Verificação de Identidade automática: 15 €/mês com 15 € de consumo incluído; no pack: pessoa (KYC) 1,20 €, empresa (KYB) 4,40 €, rastreio de sanções/PEP 0,40 €; fora do pack: 2,50 €, 9,00 € e 0,75 €; sem taxa de arranque; teto mensal ajustável (valores sem IVA). O modo manual não tem custo',
];
