// Every screen of the app, with the words people use to look for it.
// `keywords` are matched like the title (accent/case-insensitive, plurals, typos) —
// add the everyday words a user would type, in Portuguese and English.
// This file holds the Portuguese text; pages.{en,es,fr}.ts hold the other languages (a new screen needs
// an entry in all four). Use getPages(locale).

import pagesEn from './pages.en';
import pagesEs from './pages.es';
import pagesFr from './pages.fr';

export interface PageEntry {
  href: string;
  title: string;
  /** Where it lives in the menu — also searchable. */
  group: string;
  keywords: string;
  /** Words of the same screen in Portuguese and English, so they keep working in the other languages. */
  aliases?: string;
}

export const PAGES: PageEntry[] = [
  // ── Principal ──────────────────────────────────────────────
  { href: '/dashboard', title: 'Dashboard', group: 'Principal', keywords: 'painel principal visão geral kpi score conformidade overview indicadores home início' },
  { href: '/diagnostic', title: 'Diagnóstico', group: 'Principal', keywords: 'questionário maturidade diagnóstico rápido lacunas gap assessment avaliação inicial' },
  { href: '/diagnostics', title: 'Histórico de Diagnósticos', group: 'Principal', keywords: 'diagnósticos anteriores resultados runs avaliações' },
  { href: '/tasks', title: 'Tarefas', group: 'Principal', keywords: 'tasks kanban atividades pendentes ações por fazer prazos atribuídas' },
  { href: '/risks', title: 'Riscos', group: 'Principal', keywords: 'risk registo de riscos matriz 5x5 mapa de calor heatmap tratamento mitigação ameaças vulnerabilidades' },
  // ── Gerir ──────────────────────────────────────────────────
  { href: '/projects', title: 'Projetos', group: 'Projetos & Tarefas', keywords: 'projects programas de conformidade frameworks implementação' },
  { href: '/itsm', title: 'IT Service Management', group: 'Projetos & Tarefas', keywords: 'itsm incidentes pedidos de mudança change problemas service desk tecnologia' },
  { href: '/evidence', title: 'Evidências', group: 'Risco & Evidências', keywords: 'evidence ficheiros upload comprovativos provas anexos documentos de suporte descarregar download' },
  { href: '/audits', title: 'Auditorias', group: 'Auditoria & Garantia', keywords: 'audit auditoria interna externa constatações findings planeamento auditor' },
  { href: '/capa', title: 'CAPA — Ações corretivas e preventivas', group: 'Auditoria & Garantia', keywords: 'corretiva preventiva não conformidades causa raiz ações de melhoria corrective preventive' },
  { href: '/policies', title: 'Políticas', group: 'Políticas & Relatórios', keywords: 'policy procedimentos normas regulamentos documentos versões aprovação revisão anexos word manual' },
  { href: '/signatures', title: 'Assinaturas', group: 'Políticas & Relatórios', keywords: 'assinar aceitação política de IA evidência assinada comprovativo quem falta ISO 42001 signature acknowledgment' },
  { href: '/reports', title: 'Relatórios', group: 'Políticas & Relatórios', keywords: 'reports exportar pdf excel board reports relatório de conformidade agendar histórico mapa de calor resumo executivo lacunas de evidência registo de riscos board pack painel executivo declaração de aplicabilidade fornecedores políticas aceitações rgpd incidentes à medida' },
  { href: '/reports/time-report', title: 'Relatório de Tempo', group: 'Políticas & Relatórios', keywords: 'horas registo de tempo time tracking consultores faturação' },
  { href: '/unified-controls', title: 'Biblioteca Unificada de Controlos', group: 'Controlos Unificados', keywords: 'controlos unified controls mapeamento frameworks iso 27001 nis2 dora reutilização' },
  { href: '/governance/controls', title: 'Control Library', group: 'Controlos Unificados', keywords: 'biblioteca de controlos catálogo requisitos' },
  { href: '/governance/framework-map', title: 'Framework Map', group: 'Controlos Unificados', keywords: 'mapa de frameworks correspondência cruzada crosswalk cobertura de controlos coverage percentagem' },
  { href: '/governance/gaps', title: 'Gap & Impact', group: 'Controlos Unificados', keywords: 'lacunas análise de impacto gap analysis' },
  { href: '/governance/obligations', title: 'Regulatory Horizon', group: 'Controlos Unificados', keywords: 'obrigações regulatórias legislação horizonte regulamentar' },
  // ── Conformidade ───────────────────────────────────────────
  { href: '/soa', title: 'ISO 27001 — Declaração de Aplicabilidade (SoA)', group: 'Segurança & Governação', keywords: 'iso27001 soa statement of applicability anexo a controlos segurança da informação isms' },
  { href: '/nis2', title: 'NIS2 Compliance', group: 'Segurança & Governação', keywords: 'diretiva nis2 cibersegurança entidades essenciais importantes medidas' },
  { href: '/nis2/incidents', title: 'NIS2 — Notificação de Incidentes', group: 'Segurança & Governação', keywords: 'incidentes notificação 24 horas 72 horas ccn cncs violação' },
  { href: '/dora', title: 'DORA — Resiliência Operacional Digital', group: 'Segurança & Governação', keywords: 'dora resiliência tic testes setor financeiro' },
  { href: '/dora/register', title: 'DORA — Register of Information', group: 'Segurança & Governação', keywords: 'registo de informação prestadores tic terceiros contratos' },
  { href: '/soc2', title: 'SOC 2 — Trust Criteria', group: 'Segurança & Governação', keywords: 'soc2 critérios de confiança disponibilidade confidencialidade' },
  { href: '/vulnerabilities', title: 'Vulnerabilidades', group: 'Segurança & Governação', keywords: 'vulnerability tracking vulnerabilidades cve cvss correção patch prazos scanner nessus qualys openvas importar csv pentest nis2 dora' },
  { href: '/cis', title: 'CIS Controls v8', group: 'Segurança & Governação', keywords: 'cis controls benchmark segurança técnica' },
  { href: '/tisax', title: 'TISAX — VDA ISA', group: 'Segurança & Governação', keywords: 'tisax automóvel vda isa avaliação' },
  { href: '/gdpr', title: 'RGPD · ROPA · DPIA', group: 'Privacidade', keywords: 'gdpr privacidade proteção de dados ropa atividades de tratamento aipd dpia avaliação de impacto matriz de risco obrigatoriedade parecer do encarregado epd dpo risco residual violação de dados pedidos dos titulares dsar formulário público prazo prorrogação resposta ao titular dossiê consentimento' },
  { href: '/iso27701', title: 'ISO 27701 — PIMS', group: 'Privacidade', keywords: 'gestão de privacidade pims extensão iso 27001' },
  { href: '/ai-governance', title: 'AI Act · ISO 42001', group: 'Governação de IA', keywords: 'inteligência artificial ai act sistemas de ia risco algoritmos inventário classificação anexo iii risco elevado práticas proibidas transparência iso 42001 avaliação de impacto exportar' },
  { href: '/fria', title: 'FRIA · Impacto nos direitos fundamentais', group: 'Governação de IA', keywords: 'fria direitos fundamentais impacto artigo 27 ai act risco elevado responsável pela implantação supervisão humana queixas notificação autoridade' },
  { href: '/ai-labelling', title: 'Rotulagem de conteúdos de IA', group: 'Governação de IA', keywords: 'rotulagem rotulo etiqueta ia deepfake falsificação profunda artigo 50 ai act transparência conteúdo gerado marca de água aviso política editorial' },
  { href: '/denuncias', title: 'Canal de Denúncias', group: 'Ética & Denúncias', keywords: 'whistleblowing denúncia irregularidades ética código de conduta formação anónimo' },
  { href: '/identity-verification', title: 'Verificação de Identidade (KYC · KYB · Sanções)', group: 'Ética & Denúncias', keywords: 'kyc kyb verificação de identidade due diligence cliente sanções rastreio pessoas empresas manual automática fornecedor sumsub trulioo custos pay as you go setup condições comerciais decisão aprovar rejeitar' },
  { href: '/aml', title: 'AML · KYC · Sanções', group: 'Ética & Denúncias', keywords: 'branqueamento de capitais lavagem aml kyc sanções pep diligência cliente' },
  { href: '/anti-bribery', title: 'ISO 37001 · Anti-Bribery', group: 'Ética & Denúncias', keywords: 'anticorrupção suborno corrupção integridade presentes' },
  { href: '/hr-compliance', title: 'RH & Conformidade', group: 'Pessoas & Trabalho', keywords: 'recursos humanos hr formação colaboradores contratos igualdade salarial segurança no trabalho' },
  { href: '/workforce', title: 'ISO 45001 · Saúde e Segurança no Trabalho', group: 'Pessoas & Trabalho', keywords: 'ohs sst segurança e saúde acidentes trabalhadores' },
  { href: '/vendors', title: 'Fornecedores (TPRM)', group: 'Terceiros', keywords: 'vendors supplier terceiros avaliação de fornecedores questionários subcontratantes risco modelos reavaliação respostas anexos pontuação' },
  { href: '/esg', title: 'ESG · CSRD · GRI', group: 'Sustentabilidade', keywords: 'sustentabilidade ambiente social governança métricas relatório csrd' },
  { href: '/business-continuity', title: 'Continuidade de Negócio (ISO 22301)', group: 'Resiliência', keywords: 'bcp plano de continuidade disaster recovery dr rto rpo testes' },
  { href: '/quality', title: 'ISO 9001 · Qualidade · CAPA', group: 'Qualidade & Operações', keywords: 'qualidade sgq não conformidades nc capa melhoria contínua objetivos de qualidade' },
  { href: '/quality/documents', title: 'Gestão Documental (Documentos da Qualidade)', group: 'Qualidade & Operações', keywords: 'documentos docs documento manual da qualidade manual ambiental procedimentos instruções de trabalho formulários registos informação documentada cláusula 7.5 controlo documental versões revisões aprovação word pdf ficheiros sgq sga iso 9001 iso 14001 iso 45001 iso 27001 norma' },
  { href: '/quality/documents?standard=ISO_14001', title: 'Documentos ISO 14001 (Ambiente)', group: 'ESG & Sustentabilidade', keywords: 'documentos ambientais manual de gestão ambiental procedimentos sga informação documentada versões aprovação' },
  { href: '/standards/ISO_22000', title: 'ISO 22000 — Segurança Alimentar', group: 'Qualidade & Operações', keywords: 'haccp segurança alimentar pré-requisitos ppr rastreabilidade perigos alimentos fsms norma checklist' },
  { href: '/standards/ISO_13485', title: 'ISO 13485 — Dispositivos Médicos', group: 'Qualidade & Operações', keywords: 'dispositivos médicos medical devices mdr projeto e desenvolvimento esterilização vigilância reclamações norma checklist' },
  { href: '/standards/ISO_20000', title: 'ISO 20000-1 — Serviços de TI', group: 'Segurança & Governação', keywords: 'itil serviços de ti sla incidentes problemas mudanças catálogo de serviços service management norma checklist' },
  { href: '/standards/ISO_27018', title: 'ISO 27018 — Dados pessoais em nuvem', group: 'Privacidade', keywords: 'cloud nuvem pública subcontratante pii dados pessoais norma checklist' },
  { href: '/standards/ISO_27036', title: 'ISO 27036 — Segurança nas relações com fornecedores', group: 'Terceiros', keywords: 'fornecedores cadeia de fornecimento supply chain tic nuvem terceiros norma checklist' },
  { href: '/standards/NIST_AI_RMF', title: 'NIST AI RMF — Gestão do risco de IA', group: 'Governação de IA', keywords: 'nist govern map measure manage inteligência artificial risco de ia norma checklist' },
  { href: '/standards/ISO_23894', title: 'ISO 23894 — Risco de IA', group: 'Governação de IA', keywords: 'iso 31000 gestão do risco ia inteligência artificial orientações norma checklist' },
  { href: '/environment', title: 'ISO 14001 · Gestão Ambiental', group: 'ESG & Sustentabilidade', keywords: 'esg sustentabilidade ambiente ambiental sga sistema de gestão ambiental aspetos e impactos ambientais objetivos metas requisitos legais resíduos emissões energia água ruído licenças preparação emergências avaliação do cumprimento environment ems' },
  { href: '/regulatory-change', title: 'Alterações Regulatórias · Calendário', group: 'Alterações Regulatórias', keywords: 'regulatory change calendário prazos legislação novas leis impacto' },
  // ── Intelligence ───────────────────────────────────────────
  { href: '/regulatory-feed', title: 'Regulatory Feed', group: 'Intelligence & Insights', keywords: 'notícias regulatórias novidades atualizações legislação feed monitorização fontes oficiais diário da república eur-lex cnpd cncs alertas' },
  { href: '/compliance-monitor', title: 'Compliance Monitor', group: 'Intelligence & Insights', keywords: 'monitorização contínua alertas score tendência' },
  { href: '/board-reports', title: 'Board Reports', group: 'Intelligence & Insights', keywords: 'relatórios para administração conselho órgão de gestão executivo' },
  { href: '/management-body', title: 'Órgão de Gestão', group: 'Intelligence & Insights', keywords: 'administração direção reuniões atas decisões membros' },
  { href: '/client-hub', title: 'Client Hub', group: 'Intelligence & Insights', keywords: 'clientes carteira consultor multi organização' },
  { href: '/auditor-sessions', title: 'Portal de Auditores Externos', group: 'Intelligence & Insights', keywords: 'auditor externo sessão acesso partilha convidado' },
  { href: '/ai-tools', title: 'AI Compliance Tools', group: 'Intelligence & Insights', keywords: 'inteligência artificial ferramentas geração automática ia' },
  { href: '/audit-templates', title: 'Audit Templates', group: 'Intelligence & Insights', keywords: 'modelos de auditoria checklists templates' },
  { href: '/integrations', title: 'Integration Hub', group: 'Intelligence & Insights', keywords: 'integrações ligar ferramentas externas conectores api' },
  { href: '/iguard', title: 'iGuard — Dispositivos', group: 'Intelligence & Insights', keywords: 'dispositivos endpoints agente monitorização encriptação antivírus firewall computadores' },
  { href: '/iguard/install', title: 'Instalar o iGuard', group: 'Intelligence & Insights', keywords: 'instalação agente macos windows download' },
  { href: '/portfolio', title: 'Portfolio', group: 'Intelligence & Insights', keywords: 'carteira visão geral organizações' },
  { href: '/raci', title: 'Matriz RACI', group: 'Gerir', keywords: 'responsabilidades responsável aprovador consultado informado papéis' },
  { href: '/approvals', title: 'Aprovações', group: 'Gerir', keywords: 'pedidos de aprovação workflow votos pendentes' },
  { href: '/intake', title: 'Intake — Formulários', group: 'Gerir', keywords: 'pedidos entrada formulários submissões' },
  { href: '/action-plans', title: 'Planos de Ação', group: 'Gerir', keywords: 'ação plano tarefas objetivos' },
  { href: '/program-templates', title: 'Modelos de Programa', group: 'Gerir', keywords: 'templates programa de conformidade ativar' },
  { href: '/automation', title: 'Automações', group: 'Ferramentas', keywords: 'regras fluxos de trabalho workflows automático gatilhos' },
  // ── Ferramentas, ajuda e definições ────────────────────────
  { href: '/ai-assistant', title: 'Assistente de IA', group: 'Ferramentas', keywords: 'chat assistente perguntar copilot ia painel lateral atalhos' },
  { href: '/excel-import', title: 'Importar dados (Excel)', group: 'Ferramentas', keywords: 'importação xlsx folha de cálculo carregar dados em massa' },
  { href: '/academy', title: 'Centro de Formação', group: 'Ajuda & Formação', keywords: 'academia academy cursos tutoriais aprender' },
  { href: '/academy/rotulagem-ia', title: 'Curso: Rotulagem de conteúdos de IA', group: 'Ajuda & Formação', keywords: 'formação curso teste artigo 50 regulamento ia rotulagem deepfake transparência' },
  { href: '/help', title: 'Centro de Ajuda', group: 'Ajuda & Formação', keywords: 'ajuda suporte faq base de conhecimento perguntas frequentes tickets contactar' },
  { href: '/changelog', title: 'Novidades (Changelog)', group: 'Ajuda & Formação', keywords: 'novidades versões versão 2026.12 alterações lançamentos release notes' },
  { href: '/docs/api', title: 'Documentação da API', group: 'Ajuda & Formação', keywords: 'api rest swagger programadores integração' },
  { href: '/docs/iguard', title: 'Documentação do iGuard', group: 'Ajuda & Formação', keywords: 'manual técnico agente instalação' },
  { href: '/notifications', title: 'Notificações', group: 'Definições', keywords: 'alertas avisos mensagens' },
  { href: '/settings/profile', title: 'O meu perfil', group: 'Definições', keywords: 'conta palavra-passe password idioma dados pessoais avatar' },
  { href: '/settings/organization', title: 'Organização', group: 'Definições', keywords: 'empresa dados da organização nif setor país logótipo' },
  { href: '/settings/users', title: 'Utilizadores', group: 'Definições', keywords: 'convidar utilizador equipa membros acessos convites' },
  { href: '/settings/roles', title: 'Roles & Permissões', group: 'Definições', keywords: 'papéis permissões acessos perfis' },
  { href: '/settings/security', title: 'Segurança da conta', group: 'Definições', keywords: 'autenticação dois fatores 2fa mfa sessões palavra-passe' },
  { href: '/settings/sso', title: 'Configuração SSO', group: 'Definições', keywords: 'single sign-on saml oidc azure ad google login' },
  { href: '/settings/notifications', title: 'Preferências de notificações', group: 'Definições', keywords: 'emails alertas avisos preferências' },
  { href: '/settings/integrations', title: 'Integrações (definições)', group: 'Definições', keywords: 'ligações conectores terceiros' },
  { href: '/settings/webhooks', title: 'Webhooks', group: 'Definições', keywords: 'eventos notificações http endpoints integração' },
  { href: '/settings/api', title: 'Chaves de API', group: 'Definições', keywords: 'api key integração token acesso externo erp ligar sistemas' },
  { href: '/settings/trust-center', title: 'Trust Center', group: 'Definições', keywords: 'página pública certificações confiança clientes' },
  { href: '/settings/billing', title: 'Faturação e plano', group: 'Definições', keywords: 'subscrição plano pagamento faturas licença' },
  { href: '/settings/audit-log', title: 'Registo de auditoria', group: 'Definições', keywords: 'audit log atividade histórico de ações quem fez' },
  { href: '/settings/legal', title: 'Avisos legais', group: 'Definições', keywords: 'dpa acordo de tratamento de dados subcontratantes privacidade aviso oposição rgpd' },
  { href: '/settings/translations', title: 'Traduções', group: 'Definições', keywords: 'idiomas textos personalizar' },
  { href: '/settings/ai-usage', title: 'Utilização de IA', group: 'Definições', keywords: 'créditos consumo ia tokens saldo pack comprar chave api própria anthropic openai chatgpt claude' },
];

// ── Languages ─────────────────────────────────────────────────
export interface PagesText {
  /** Portuguese group name → translated name. */
  groups: Record<string, string>;
  /** href → [title, keywords]. */
  pages: Record<string, [title: string, keywords: string]>;
}

const TRANSLATIONS: Record<string, PagesText> = { en: pagesEn, es: pagesEs, fr: pagesFr };

/**
 * The screens with title, group and keywords in the given language. Portuguese and English words are kept as
 * `aliases`, so they still find the screen whatever the language. A missing translation falls back to Portuguese.
 */
export function getPages(locale: string): PageEntry[] {
  const text = TRANSLATIONS[locale];
  if (!text) return PAGES;
  return PAGES.map(p => {
    const [title, keywords] = text.pages[p.href] ?? [p.title, p.keywords];
    const aliases = [p.title, p.group, p.keywords];
    const english = locale === 'en' ? undefined : pagesEn.pages[p.href];
    if (english) aliases.push(...english);
    return { href: p.href, title, group: text.groups[p.group] ?? p.group, keywords, aliases: aliases.join(' ') };
  });
}
