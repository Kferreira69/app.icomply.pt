// Help-centre content (FAQ + knowledge-base articles) — shared by the Help page and the global search.
// This file holds the Portuguese text and the layout (ids, icons, colours); help-kb.{en,es,fr}.ts hold the
// other languages, in the same order. Use getFaq(locale) / getKbCategories(locale).
import {
AlertTriangle, BarChart3, Brain, CheckCircle2, Database, FileText, Globe, Laptop, Recycle, Settings, Target
 } from 'lucide-react';
import helpKbEn from './help-kb.en';
import helpKbEs from './help-kb.es';
import helpKbFr from './help-kb.fr';

// ── FAQ ───────────────────────────────────────────────────────
export const FAQ = [
  {
    q: 'Como começo a usar o iComply?',
    a: 'Acede a Diagnóstico → preenche o questionário de maturidade → o sistema gera automaticamente um plano de acção com tarefas prioritárias.',
  },
  {
    q: 'Como adiciono utilizadores à minha organização?',
    a: 'Vai a Definições → Utilizadores → Convidar utilizador. O convite é enviado por email com instruções de acesso.',
  },
  {
    q: 'O que é o iGuard?',
    a: 'iGuard é o agente de conformidade de dispositivos. Monitoriza endpoints e servidores em tempo real, verificando encriptação, antivírus, actualizações e firewall.',
  },
  {
    q: 'Como exporto relatórios para a administração?',
    a: 'Em Relatórios escolhe o tipo, os filtros, o idioma do documento e o formato PDF, Excel ou JSON. Em Board Reports preparas o board pack, pedes a aprovação do órgão de gestão e descarregas o PDF do próprio pack.',
  },
  {
    q: 'Os meus dados estão seguros?',
    a: 'Sim. Todos os dados são armazenados em servidores na União Europeia, com encriptação em repouso e em trânsito (TLS 1.3). O iComply é conforme com o RGPD.',
  },
  {
    q: 'Posso usar o iComply para múltiplas empresas?',
    a: 'Sim. O iComply suporta multi-tenant — cada organização tem os seus dados completamente isolados.',
  },
  {
    q: 'Como funciona o mapa de riscos?',
    a: 'O mapa de riscos 5×5 cruza Probabilidade × Impacto de cada risco registado. Os riscos críticos (vermelho) requerem plano de tratamento imediato.',
  },
  {
    q: 'Posso personalizar os frameworks de conformidade?',
    a: 'Sim. O iComply suporta ISO 27001, NIS2, RGPD, SOC2 e frameworks personalizados. Contacta o suporte para configurar frameworks específicos do teu sector.',
  },
  {
    q: 'O iComply cobre a ISO 14001 (gestão ambiental)?',
    a: 'Sim, dentro do domínio ESG & Sustentabilidade. O módulo ISO 14001 (Gestão Ambiental) inclui a checklist das cláusulas 4 a 10, o registo de aspetos e impactos ambientais com avaliação de significância, os objetivos e metas ambientais e o registo de requisitos legais com avaliação do cumprimento. Os documentos (manual, procedimentos, registos) guardam-se na Gestão Documental.',
  },
  {
    q: 'Onde guardo o Manual da Qualidade e os procedimentos?',
    a: 'Na Gestão Documental (menu Gerir → Políticas & Relatórios): escolhe a norma (por exemplo, ISO 9001), a cláusula e carrega o ficheiro Word ou PDF. Cada documento tem versões e fluxo de aprovação.',
  },
  {
    q: 'Onde vejo as respostas aos formulários que partilhei?',
    a: 'Em «Formulários de Recolha», carrega em «Ver respostas» no formulário: cada resposta mostra as perguntas, o nome, o email e a data, 20 por página. Só quem gere os formulários as pode consultar (Administrador, CISO, Compliance Manager ou Jurídico).',
  },
];

// ── Knowledge Base ────────────────────────────────────────────
export const KB_CATEGORIES = [
  {
    id: 'primeiros-passos',
    label: 'Primeiros Passos',
    icon: Target,
    color: 'bg-blue-100 text-blue-700',
    articles: [
      {
        title: 'Como criar a minha conta e configurar a organização',
        body: 'Após registares a tua conta, acede a Definições → Organização e preenche o nome, setor de atividade, número de colaboradores e país. Estes dados são usados para personalizar os frameworks de conformidade sugeridos e o score no Trust Center público.',
      },
      {
        title: 'Qual é o primeiro passo depois de entrar no iComply?',
        body: 'Recomendamos começar pelo Diagnóstico Rápido (menu lateral). O questionário de maturidade demora ~15 minutos e gera automaticamente: um score de conformidade inicial, um plano de ação com tarefas prioritárias, e uma lista de lacunas por framework (ISO 27001, GDPR, NIS2).',
      },
      {
        title: 'Como convidar colaboradores e definir permissões',
        body: 'Vai a Definições → Utilizadores → Convidar utilizador. Podes atribuir os seguintes papéis:\n• Admin — acesso total, gestão de utilizadores e configurações\n• Compliance Manager — gestão de riscos, tarefas, políticas e relatórios\n• Auditor (apenas leitura) — visualiza tudo mas não edita\n\nO convite é enviado por email e expira ao fim de 7 dias.',
      },
      {
        title: 'Como funciona o score de conformidade?',
        body: 'O score é calculado com base nos controlos ISO 27001 Annex A marcados como Implementado (100%) ou Parcialmente Implementado (50%). A fórmula é: (Σ pesos dos controlos implementados) / (total de controlos aplicáveis) × 100. Controlos marcados como Não Aplicável não entram no denominador.',
      },
      {
        title: 'Posso importar dados de um sistema anterior?',
        body: 'Sim. O iComply aceita importação via Excel (.xlsx) para Tarefas, Riscos e Controlos. Vai a Definições → Importar dados e descarrega o template correspondente. Preenche com os teus dados e faz upload. O sistema processa de forma assíncrona e envia notificação quando termina.',
      },
      {
        title: 'Como navegar no menu e usar o assistente lateral',
        body: 'À esquerda tens a barra de áreas (cada governação tem a sua) e, ao lado, o painel com as páginas da área escolhida; passa o rato noutra área para a espreitar. Carrega na estrela de uma página para a guardar nos Favoritos (a estrela da barra) e usa o botão dos cursores, no fundo da barra, para esconder ou reordenar áreas. O botão de painel, no topo do painel, recolhe-o ou fixa-o, e o menu lembra a tua escolha. Para ir direto a uma página, usa a pesquisa (Ctrl+K). O assistente está à direita (Ctrl+J): sugere perguntas conforme a página e tem atalhos começados por /. Para ler melhor, arrasta a margem esquerda do assistente ou usa o botão de alargar. Só responde com texto, não altera dados.',
      },
      {
        title: 'Aceitar o DPA e ler avisos legais',
        body: 'Na primeira entrada, e quando houver uma versão nova que o peça, o administrador da organização lê o Acordo de Tratamento de Dados (DPA) e aceita-o em nome da organização. Ficam registados o nome, a função, a data e a versão. Os avisos sobre novos subcontratantes, DPA ou privacidade chegam por notificação e email, com 30 dias de antecedência, e ficam em Definições → Avisos legais, onde se pode marcar como lido ou registar oposição.',
      },
      {
        title: 'Como usar a chave de IA da tua organização',
        body: 'Um administrador abre o menu com o seu nome → Utilização IA → "Chave de IA da organização", escolhe Anthropic ou OpenAI e cola a chave de API. A chave é validada no fornecedor, guardada cifrada e nunca volta a ser mostrada; o consumo é faturado na conta do fornecedor e o add-on AI Copilot passa de 99 € para 49 €/mês. Uma assinatura do Claude ou do ChatGPT não é uma chave de API. Com a tua chave, um resumo dos dados de conformidade é enviado ao fornecedor escolhido.',
      },
      {
        title: 'Como funciona o saldo de IA e como se compra mais',
        body: 'Em Definições → Utilização de IA vês quanto do saldo pré-pago já foi gasto. Os administradores veem o valor em euros, os packs à venda (sem IVA) e até quando cada carregamento é válido, e compram com "Comprar pack": o saldo entra quando o pagamento é confirmado. Recebem aviso na aplicação e por email aos 80 %, aos 95 % e quando o saldo acaba. Sem saldo, o assistente e as ferramentas de IA param; o resto da aplicação continua. Uma organização com a sua própria chave de IA não gasta saldo. O ecrã só aparece com saldo depois de a iComply ligar a cobrança.',
      },
      {
        title: 'Quanto custa a verificação de identidade',
        body: 'O modo manual não tem custo. A verificação automática custa 15 € por mês, com 15 € de consumo incluído: dentro desse pack, pessoa (KYC) conta 1,20 €, empresa (KYB) 4,40 € e rastreio de sanções/PEP 0,40 €. O pack dá, por exemplo, para 12 pessoas, ou 3 empresas, ou 37 rastreios, ou uma mistura. Fora do pack paga 2,50 € por pessoa, 9,00 € por empresa e 0,75 € por rastreio; o que não usar não passa para o mês seguinte e o primeiro mês é cobrado por inteiro. Não há taxa de arranque, o teto mensal é ajustável (250 € por omissão) e os valores não incluem IVA. Valem as condições que lhe forem propostas e que um administrador aceitar. O pack pode ser acordado à medida do seu consumo; uma alteração à mensalidade ou aos preços só vale a partir da mensalidade seguinte (ou da próxima anuidade), mantendo-se até lá as condições em vigor.',
      },
      {
        title: 'O que mudou na lista da ISO 42001',
        body: 'Em Governação de IA → ISO 42001, a lista segue os códigos da ISO/IEC 42001:2023 (cláusulas 4 a 10 e 38 controlos do Anexo A). O que estava preenchido mantém-se. Quando um item antigo não correspondia à norma, o texto foi copiado para o controlo certo com a indicação "Trazido da lista anterior": confirma-o e define o estado. Os itens antigos ficam no fim da página, só para consulta.',
      },
      {
        title: 'Onde vejo o que mudou em cada versão',
        body: 'A versão aparece no fundo do menu. Carrega nela para abrir "Novidades", com o que cada versão trouxe. A numeração é por ano e mês (ex.: 2026.12).',
      },
      {
        title: 'Como pesquisar em todo o programa (Ctrl+K)',
        body: 'Prime Ctrl+K (Cmd+K no Mac) ou clica em "Pesquisar" no topo e escreve 2 ou mais letras. A pesquisa ignora acentos e maiúsculas, encontra qualquer palavra dentro do conteúdo (títulos, descrições, texto das políticas, nomes de ficheiros) e tolera pequenos erros de escrita.\n\nOs resultados aparecem por prioridade:\n• Correspondência exata — contêm todas as palavras\n• Correspondência parcial — contêm algumas das palavras\n• Relacionados — o mesmo assunto com outras palavras (por exemplo, "formação" sugere o Centro de Formação, vídeos e ajuda)\n\n"Ver todos os resultados" abre uma página com filtros por tipo. Só aparecem registos dos módulos a que tens acesso. Ao abrir um resultado, a página faz scroll até ao item e destaca-o.',
      },
    ],
  },
  {
    id: 'riscos',
    label: 'Gestão de Riscos',
    icon: AlertTriangle,
    color: 'bg-orange-100 text-orange-700',
    articles: [
      {
        title: 'Como criar e avaliar um risco',
        body: 'Em Riscos → Novo Risco, preenche: nome, categoria, descrição, probabilidade (Raro a Quase Certo) e impacto (Negligível a Catastrófico). O sistema calcula automaticamente o nível de risco (CRITICAL/HIGH/MEDIUM/LOW) com base na matriz P×I. Atribui um owner e define prazo de revisão.',
      },
      {
        title: 'Como funciona a matriz de riscos 5×5',
        body: 'A heatmap no Dashboard mostra todos os riscos posicionados por Probabilidade (eixo Y) e Impacto (eixo X). A cor indica o nível:\n• Vermelho (CRITICAL): score ≥ 20\n• Laranja (HIGH): score ≥ 12\n• Amarelo (MEDIUM): score ≥ 6\n• Verde (LOW): score < 6\n\nClica em qualquer risco no mapa para ver os detalhes.',
      },
      {
        title: 'O que é um plano de tratamento de risco?',
        body: 'Para cada risco, podes definir como vai ser tratado:\n• Mitigar — reduzir a probabilidade ou impacto com ações concretas\n• Aceitar — documentar a decisão de aceitar o risco residual\n• Transferir — transferir o risco para terceiros (ex: seguro, subcontratante)\n• Evitar — eliminar a atividade que gera o risco\n\nClica em "Adicionar Tratamento" na linha do risco para preencher o formulário CAPA.',
      },
      {
        title: 'Como ver riscos sem plano de tratamento',
        body: 'Na página de Riscos, usa o toggle "Sem tratamento" (ícone de ficheiro com ponto de interrogação) para filtrar apenas os riscos que ainda não têm plano de tratamento definido. Podes também ordenar por nível (clica no cabeçalho da coluna) para tratar os CRITICAL primeiro.',
      },
      {
        title: 'Posso exportar o registo de riscos?',
        body: 'Sim. Em Relatórios → Gerar Relatório, seleciona "Registo de Riscos" e o formato Excel. O ficheiro inclui todas as colunas: nome, categoria, probabilidade, impacto, nível, plano de tratamento, owner e prazo. Podes também agendar um envio automático semanal por email.',
      },
    ],
  },
  {
    id: 'tarefas',
    label: 'Tarefas & Projetos',
    icon: CheckCircle2,
    color: 'bg-green-100 text-green-700',
    articles: [
      {
        title: 'Como criar e atribuir tarefas de compliance',
        body: 'Em Tarefas → Nova Tarefa, define título, descrição, prioridade (CRITICAL/HIGH/MEDIUM/LOW), responsável, prazo e projeto associado. A tarefa aparece automaticamente no dashboard do responsável e gera uma notificação por email.',
      },
      {
        title: 'Como usar a vista Kanban vs Lista',
        body: 'Na página de Tarefas, alterna entre vista de Lista (tabela com todos os detalhes) e Kanban (colunas por estado: A Fazer / Em Progresso / Em Revisão / Concluído). O Kanban é ideal para acompanhar o progresso em reuniões de equipa. Arrasta tarefas entre colunas para atualizar o estado.',
      },
      {
        title: 'Como usar bulk actions (ações em massa)',
        body: 'Seleciona múltiplas tarefas usando as checkboxes à esquerda de cada linha. Uma barra de ações aparece na parte inferior com:\n• Alterar estado — muda o estado de todas as tarefas selecionadas\n• Reatribuir — muda o responsável\n• Limpar seleção — deseleciona tudo\n\nIsso é especialmente útil após reuniões de revisão quando precisas de atualizar vários itens de uma vez.',
      },
      {
        title: 'O que são dependências de tarefas?',
        body: 'Podes marcar que uma tarefa só pode começar depois de outra estar concluída. No detalhe da tarefa, vai a "Dependências" e adiciona as tarefas predecessoras. No Gantt, as dependências aparecem como setas entre as barras. O sistema avisa se uma tarefa dependente está em atraso.',
      },
      {
        title: 'Como registar tempo gasto numa tarefa',
        body: 'Abre o detalhe de uma tarefa e clica em "Iniciar timer". O timer corre enquanto trabalhas e para automaticamente quando clicas em "Parar". Podes também adicionar tempo manualmente em "Registar horas". Em Relatórios → Tempo, vês o resumo por tarefa, projeto e colaborador.',
      },
    ],
  },
  {
    id: 'politicas-evidencias',
    label: 'Políticas & Evidências',
    icon: FileText,
    color: 'bg-indigo-100 text-indigo-700',
    articles: [
      {
        title: 'Como criar e aprovar uma política de segurança',
        body: 'Em Políticas → Nova Política, preenche título, categoria, conteúdo e versão. Guarda como Rascunho e submete para revisão quando estiver pronta. Um utilizador com papel Admin pode então aprovar. As políticas aprovadas ficam visíveis no Trust Center público (se configurado).',
      },
      {
        title: 'Como recolher a aceitação assinada da política de IA',
        body: 'Precisas do add-on Evidência Assinada e de permissão para gerir políticas. Aprova a política, abre-a e clica em "Pedir assinaturas". Escolhe os utilizadores da plataforma e acrescenta as pessoas sem conta (uma por linha: Nome; email; função). Quem tem conta assina com a sessão iniciada; os outros recebem por email uma ligação pessoal válida 30 dias.\n\nEm Assinaturas vês quem assinou e quem falta, envias lembretes e descarregas o comprovativo em PDF de cada pessoa. Na política de IA, a contagem aparece nos controlos 5.2, 7.3, A.2.2 e A.2.4 do separador ISO 42001.\n\nO pedido guarda uma cópia fixa da versão assinada: se a política mudar, cria um pedido novo. É uma assinatura eletrónica simples, não qualificada. Para assinar o que te pediram não é preciso o add-on.',
      },
      {
        title: 'Como fazer upload de evidências',
        body: 'Em Evidências → Nova Evidência, escolhe o tipo (Documento, Screenshot, Log, Relatório, Certificado, Contrato), associa a um ou mais controlos ISO 27001 e faz upload do ficheiro. Formatos suportados: PDF, DOCX, XLSX, PNG, JPG (máx 50 MB por ficheiro).',
      },
      {
        title: 'Como descarregar ficheiros: evidências, portal do auditor e anexos de suporte',
        body: 'Evidências: cada linha com ficheiro tem o botão de descarregar no fim. O ficheiro sai com o nome com que foi carregado.\n\nPortal do auditor: quem recebe a ligação descarrega as evidências ligadas a projetos, sem conta, se a sessão incluir a permissão Evidências. A ligação deixa de servir quando a sessão expira ou é desativada.\n\nSuporte: em Ajuda → Suporte, abre o pedido e clica no nome do anexo. A equipa de suporte descarrega-o da mesma forma.\n\nOs ficheiros não têm endereço público: é preciso ter sessão iniciada ou uma ligação de auditor válida.',
      },
      {
        title: 'Como ligar evidências a controlos ISO 27001',
        body: 'Cada evidência pode ser associada a múltiplos controlos Annex A. Na criação da evidência, usa o campo "Controlos relacionados" e pesquisa pelo código (ex: A.8.5) ou descrição. Isto alimenta o Gap Analysis — em Controlos podes ver quais têm evidência suficiente e quais precisam de mais documentação.',
      },
      {
        title: 'O que é a análise de lacunas de evidências?',
        body: 'Em Evidências → Gap Analysis, o sistema mostra para cada controlo ISO 27001 se tem evidência associada (✓) ou não (⚠). Os controlos sem evidência são listados como prioridades de recolha. Este relatório é fundamental para preparar uma auditoria de certificação.',
      },
      {
        title: 'Como anexar documentos Word ou PDF a uma política',
        body: 'Abre a política (ícone de olho) e, na secção Anexos, adiciona o ficheiro (PDF, Word, Excel, PowerPoint, imagens… até 25 MB). Cada anexo guarda o seu histórico de versões (1.0, 1.1…) com nota de alteração, e podes descarregar qualquer versão.\n\nRegras de controlo: alterar os anexos de uma política Em Revisão ou Aprovada devolve-a a Rascunho para nova aprovação; quem carregou o último ficheiro não pode aprovar a política (separação de funções); políticas arquivadas ficam só de leitura.',
      },
      {
        title: 'O que é a Gestão Documental e como a uso',
        body: 'A Gestão Documental guarda os documentos controlados de cada sistema de gestão (informação documentada, cláusula 7.5): manuais, procedimentos, instruções de trabalho, formulários e registos. Encontras em Gerir → Políticas & Relatórios → Gestão Documental, ou nos menus de Qualidade e Ambiente.\n\n1. Escolhe a norma no seletor (ISO 9001, 14001, 45001, 27001, 22301, 37001, 27701, 42001, 22000, 13485, 20000-1, 27018, 27036, NIST AI RMF, ISO 23894 ou Geral)\n2. Clica em "Novo documento": indica a cláusula (4, 5.3, 7.5, 8.2…), o código, o título, o tipo e carrega o ficheiro\n3. Os documentos aparecem agrupados por cláusula, com o histórico de versões\n4. Fluxo: Rascunho → Em revisão → Aprovado → Obsoleto. Uma nova versão volta a Rascunho; quem carregou a versão não a pode aprovar\n\nCada pessoa só vê e altera os documentos das normas a que o seu perfil dá acesso.',
      },
      {
        title: 'Como partilhar o mesmo documento entre várias normas',
        body: 'Um procedimento comum a várias normas — por exemplo, o controlo de documentos (cláusula 7.5) usado na ISO 9001 e na ISO 14001 — guarda-se uma só vez. Ao criar o documento, escolhe a norma principal e, em "Aplica-se também a", as outras normas. Num documento existente usa o ícone Partilhar.\n\nO documento continua a ter um só ficheiro, um só histórico de versões e uma só aprovação, e aparece na lista de cada norma (nas outras com a etiqueta "Partilhado de…"). Quem lê qualquer uma das normas pode vê-lo e descarregá-lo; só a equipa da norma principal o pode alterar, aprovar ou eliminar. Para partilhar com uma norma precisas de permissão de escrita nela. Cada página de norma (ISO 27001, 45001, 22301, 37001, 27701, 42001…) tem um atalho para os seus documentos.',
      },
    ],
  },
  {
    id: 'ambiente-iso14001',
    label: 'ESG · ISO 14001 (Gestão Ambiental)',
    icon: Recycle,
    color: 'bg-lime-100 text-lime-700',
    articles: [
      {
        title: 'O que cobre o módulo ISO 14001 (Gestão Ambiental)',
        body: 'A ISO 14001 faz parte do domínio ESG & Sustentabilidade (menu Conformidade → ESG & Sustentabilidade). Enquanto o módulo ESG reporta métricas (CSRD, GRI), este módulo gere o Sistema de Gestão Ambiental (SGA) com quatro separadores:\n• Requisitos ISO 14001 — checklist das cláusulas 4 a 10 com estado, evidência e score\n• Aspetos e Impactos — registo dos aspetos ambientais e avaliação da significância (6.1.2)\n• Objetivos e Metas — objetivos mensuráveis com indicador, meta, prazo e progresso (6.2)\n• Requisitos Legais — leis, licenças e outros requisitos, com avaliação do cumprimento (6.1.3 e 9.1.2)\n\nA política ambiental escreve-se em Políticas e o manual, procedimentos e registos guardam-se na Gestão Documental (norma ISO 14001).',
      },
      {
        title: 'Como registar aspetos e impactos ambientais e saber quais são significativos',
        body: 'Em Ambiente → Aspetos e Impactos → Novo aspeto, indica a atividade (ex.: Produção), o aspeto ambiental (ex.: Consumo de energia elétrica), o impacto (ex.: Esgotamento de recursos), a condição (normal, anormal ou emergência) e a fase do ciclo de vida.\n\nAvalia a severidade e a probabilidade de 1 a 5. A significância é severidade × probabilidade (máx. 25): o aspeto é Significativo a partir de 12 pontos, ou numa emergência com severidade 4 ou mais. Os aspetos significativos devem ter controlos operacionais (8.1) e originar objetivos ambientais (6.2).',
      },
      {
        title: 'Como definir objetivos ambientais e acompanhar o progresso',
        body: 'Em Ambiente → Objetivos e Metas → Novo objetivo, descreve o objetivo (ex.: Reduzir o consumo de eletricidade em 10%) e indica o indicador, a unidade, o valor de partida, a meta e o prazo. Vai atualizando o valor atual: a barra de progresso mede o caminho entre o valor de partida e a meta, quer o objetivo seja aumentar ou reduzir. Objetivos fora de prazo ficam destacados no resumo.',
      },
      {
        title: 'Como ligar um objetivo ambiental a uma métrica ESG',
        body: 'Para medir uma vez e reportar duas, liga o objetivo à métrica do módulo ESG (CSRD/GRI) que o mede — por exemplo, o consumo de energia. Em Ambiente → Objetivos e Metas, abre o objetivo e escolhe a métrica em "Métrica ESG". Daí em diante o valor atual do objetivo é o valor atual da métrica, e o progresso acompanha-o.\n\nSe a lista de métricas estiver vazia, abre ESG & Sustentabilidade e usa "Inicializar métricas CSRD/GRI". Só vês as métricas se o teu perfil tiver acesso ao módulo ESG; quem não tem acesso vê o valor guardado no objetivo.',
      },
      {
        title: 'Como manter o registo de requisitos legais e avaliar o cumprimento',
        body: 'Em Ambiente → Requisitos Legais regista cada lei, licença ou outro requisito aplicável (fonte, categoria, o que é exigido e onde se aplica). Avalia o cumprimento — Cumpre, Cumpre em parte ou Não cumpre — e define a data da próxima avaliação. Ao avaliar, a data da última avaliação fica registada. Avaliações em atraso e requisitos por avaliar são sinalizados no topo da página.',
      },
    ],
  },
  {
    id: 'normas-checklists',
    label: 'Normas ISO e referenciais (checklists)',
    icon: Recycle,
    color: 'bg-blue-100 text-blue-700',
    articles: [
      {
        title: 'Que normas têm checklist própria e onde as encontro',
        body: 'Além dos módulos dedicados, há checklists completas para sete normas, cada uma no domínio onde faz sentido:\n• ISO 22000 (segurança alimentar) e ISO 13485 (dispositivos médicos) — Qualidade e Operações\n• ISO/IEC 20000-1 (gestão de serviços de TI) — Segurança\n• ISO/IEC 27018 (dados pessoais na cloud) — Privacidade\n• ISO/IEC 27036 (segurança na cadeia de fornecimento) — Terceiros\n• NIST AI RMF e ISO/IEC 23894 (risco de IA) — Governança de IA\n\nSó vês as normas dos domínios a que o teu perfil dá acesso.',
      },
      {
        title: 'Como trabalhar uma checklist de norma',
        body: 'Abre a norma no menu do domínio. Na primeira visita a lista de requisitos é criada para a tua organização. Para cada requisito indica o estado (Não implementado, Parcial, Implementado, Não aplicável), a evidência, notas, o responsável e o prazo. O score no topo mede o progresso e atualiza-se sozinho; ao marcar um requisito como implementado fica registada a data de conclusão.\n\nOs documentos da norma (manual, procedimentos, registos) guardam-se na Gestão Documental, escolhendo a mesma norma. Perfis só de leitura, como o auditor externo, veem a checklist mas não a alteram.',
      },
    ],
  },
  {
    id: 'fornecedores',
    label: 'Fornecedores (risco de terceiros)',
    icon: Globe,
    color: 'bg-indigo-100 text-indigo-700',
    articles: [
      {
        title: 'Como enviar um questionário de segurança a um fornecedor',
        body: 'Em Fornecedores, abre o fornecedor e, em "Questionários de segurança", escolhe o modelo e clica "Enviar questionário". Se o fornecedor tiver email de contacto, a ligação segue por email com o nome da tua organização; caso contrário, usa "Copiar ligação" e envia-a tu. O fornecedor responde sem precisar de conta, e a ligação vale 30 dias. Com o add-on Vendor Security, ele pode ainda anexar certificados, políticas ou relatórios (até 10 ficheiros de 10 MB).',
      },
      {
        title: 'Como ver as respostas e como é calculada a pontuação',
        body: 'No fornecedor, clica "Ver respostas". Vês cada pergunta com a resposta e a marca Favorável, Parcial, Exige atenção, Sem resposta ou Informativo, e os anexos recebidos. Podes mostrar só o que exige atenção e imprimir ou guardar em PDF.\n\nA pontuação (0 a 100) é a média das perguntas que pontuam, com o peso de cada uma, tendo em conta o sentido da resposta: por exemplo, "Sim" a "Sofreram incidentes de segurança?" conta contra. Uma pergunta que pontua e fica sem resposta conta como zero. 80 ou mais é risco baixo, 60 médio, 40 alto e abaixo disso crítico.\n\nEm questionários respondidos antes desta forma de pontuar, a pontuação guardada no fornecedor não muda sozinha: se concordares com a nova, usa "Aplicar esta pontuação ao fornecedor".',
      },
      {
        title: 'Como criar o meu próprio modelo de questionário',
        body: 'Os modelos próprios fazem parte do add-on Vendor Security (sem ele, usas o questionário padrão; em Fornecedores → Modelos podes pedir a ativação). Em Fornecedores → Modelos, clica "Novo modelo" ou duplica o questionário padrão. Define secções e perguntas (Sim/Não, escolher uma ou várias opções, texto), qual é a resposta favorável ou quantos pontos vale cada opção, e o peso. Os questionários já enviados mantêm as perguntas que tinham, mesmo que alteres ou apagues o modelo.',
      },
      {
        title: 'Como agendar a reavaliação de um fornecedor',
        body: 'A reavaliação periódica faz parte do add-on Vendor Security. Ao criar ou editar o fornecedor, escolhe "Reavaliar periodicamente" (3, 6, 12, 24 ou 36 meses). Os administradores recebem um aviso na aplicação e por email 14 dias antes e outro quando a data passa. Nada é enviado ao fornecedor: o novo questionário é enviado quando decidires. Quando ele responde, a data seguinte é calculada automaticamente.',
      },
    ],
  },
  {
    id: 'verificacao-identidade',
    label: 'Verificação de Identidade (KYC · KYB · Sanções)',
    icon: Recycle,
    color: 'bg-violet-100 text-violet-700',
    articles: [
      {
        title: 'Como funciona a Verificação de Identidade (manual e automática)',
        body: 'Em Ética → Verificação de Identidade registas pedidos para pessoas, empresas e rastreio de sanções/PEP. O módulo funciona sempre, sem depender de nenhum fornecedor:\n• Modo manual (sem custos adicionais): o pedido fica registado e uma pessoa decide — Aprovar ou Rejeitar — indicando a fundamentação (diligências feitas, listas consultadas). O nº do documento é guardado mascarado.\n• Modo automático: um fornecedor especializado faz a verificação. Só é usado quando o fornecedor está ligado à plataforma E um administrador da tua organização aceitou as condições comerciais (taxa de arranque única + preço por verificação). Até lá os pedidos seguem em modo manual, sem custos surpresa.\n\nO add-on de Verificação de Identidade tem de estar ativo na tua licença.',
      },
      {
        title: 'O resultado de uma verificação automática não chegou: o que fazer',
        body: 'Os resultados chegam sozinhos do fornecedor, mas se um aviso se perder o pedido pode ficar "A processar". Há duas redes de segurança: a plataforma pergunta ao fornecedor pelos pedidos pendentes de 20 em 20 minutos, e tu podes carregar em "Atualizar estado" no próprio pedido para saber já. Se o fornecedor ainda não tiver resultado, a mensagem diz-to; a pessoa pode não ter concluído os passos (reenvia-lhe o link). Uma decisão tomada por uma pessoa nunca é alterada por um resultado tardio do fornecedor.',
      },
      {
        title: 'Como enviar o link de verificação à pessoa',
        body: 'Quando um pedido automático gera um link (para fotografar o documento e fazer uma selfie), aparece no pedido: podes copiá-lo, abri-lo ou enviá-lo por email com "enviar por email" — o email segue em nome da tua organização e não leva o nome da pessoa. Cada pedido permite até 3 envios por email; depois copia o link e envia-o pelo teu meio habitual. O link só funciona enquanto o pedido está por concluir.',
      },
      {
        title: 'O que vejo quando preciso de decidir um pedido',
        body: 'Os pedidos "Aguarda decisão" mostram o que ajuda a decidir: os alertas do fornecedor (por exemplo, documento expirado), um aviso se o nome lido no documento não coincide com o do pedido, o que foi escrito no pedido manual (o número do documento aparece mascarado) e se o pedido ficou manual por o teto mensal ter sido atingido. Podes aprovar ou rejeitar com fundamentação. Uma rejeição automática pode ser revista uma vez por uma pessoa (por exemplo, um falso positivo numa lista de sanções); uma decisão humana é definitiva. Os screenings criados em AML acompanham o resultado: a lista de AML atualiza-se quando o pedido é decidido.',
      },
      {
        title: 'Teto mensal de consumo da verificação automática',
        body: 'As condições comerciais podem incluir um teto de consumo por mês. Enquanto o consumo estiver abaixo do teto, os pedidos seguem automáticos; quando um novo pedido o fizesse ultrapassar, fica em modo manual (sem custo) até ao mês seguinte, e o ecrã avisa. O teto é um limite de segurança e não um mínimo: nunca pagas mais do que o combinado sem o teres aceite. O consumo do mês e o teto aparecem no cartão do modo.',
      },
      {
        title: 'Que fornecedores fazem a verificação automática e quem escolhe',
        body: 'A plataforma liga-se a vários fornecedores especializados (Didit, Sumsub, Trulioo, Stripe Identity e OpenSanctions) e cada tipo de pedido — pessoas, empresas, sanções/PEP — pode ser tratado por um fornecedor diferente. Quem escolhe é a equipa da plataforma, que pode mudar de fornecedor a qualquer momento sem que tenhas de fazer nada: as condições que aceitaste e o que pagas por verificação não mudam com o fornecedor. Quando o pedido gera um link (por exemplo, para fotografar o documento e fazer uma selfie), ele aparece no pedido: copia-o e envia-o à pessoa a verificar. Se nenhum fornecedor puder tratar um pedido, ele fica em modo manual.',
      },
      {
        title: 'Como aceitar as condições comerciais da verificação automática',
        body: 'Quando a Contemporary Constellation propõe condições para a tua organização, aparecem no cartão do modo em Verificação de Identidade: taxa de arranque (única) e preço pay-as-you-go por funcionalidade (pessoas, empresas, sanções). Um administrador revê e clica em "Aceitar condições". Se as condições forem revistas, é preciso aceitar a nova versão. Cada verificação automática guarda o preço em vigor e o consumo do mês é mostrado no mesmo cartão. As verificações manuais nunca têm custo.',
      },
    ],
  },
  {
    id: 'relatorios',
    label: 'Relatórios & Board',
    icon: BarChart3,
    color: 'bg-purple-100 text-purple-700',
    articles: [
      {
        title: 'Como gerar um Board Report para a administração',
        body: 'Em Relatórios → Board Reports clica em «Novo Relatório», indica o título, o período e as secções e guarda. No separador «Board Packs», abre o pack, junta os signatários (nome, email e cargo) e clica em «Pedir aprovação»: o conteúdo fica fixado nesse momento. Os signatários com conta recebem um email, quando o ambiente tem o envio configurado; podes reenviar a quem falta ou retirar o pedido (o pack volta a rascunho e as assinaturas são retiradas). Cada signatário entra na aplicação com o seu email, abre o pack e clica em «Assinar». É uma aprovação registada na aplicação (quem e quando), não uma assinatura eletrónica qualificada. «Descarregar PDF» gera o documento no idioma escolhido.',
      },
      {
        title: 'Como agendar relatórios automáticos',
        body: 'Em Relatórios → Relatórios Automáticos clica em «Novo agendamento» e define o nome, o tipo, o formato (PDF, Excel ou JSON), o idioma, a frequência (diária, semanal, mensal ou trimestral), os destinatários e, quando se aplicam, o projeto e a norma. Cada envio retrata o dia em que é gerado. Com «Gerar agora» experimentas sem esperar. Se o ambiente não tiver o envio de email configurado, o ecrã avisa e o relatório fica só no histórico. Com o add-on Advanced Reporting o ficheiro pode seguir em anexo.',
      },
      {
        title: 'Onde vejo o histórico de relatórios gerados?',
        body: 'Em Relatórios → Histórico de Relatórios vês os relatórios gerados, com o tipo, o formato, a data e os filtros usados. Podes filtrar por tipo, descarregar e apagar. Só vês os relatórios dos módulos a que tens acesso. Os ficheiros começam pela data (AAAAMMDD).',
      },
      {
        title: 'Que relatórios existem e quem os pode gerar?',
        body: 'Resumo de Conformidade, Registo de Riscos, Estado das Tarefas, Lacunas de Evidência, Estado por Norma e SoA, Fornecedores e Risco de Terceiros, Políticas e Aceitações, Proteção de Dados (RGPD) e Incidentes; o relatório de uma auditoria gera-se na página da auditoria. Para gerar é preciso acesso de escrita a Relatórios e acesso ao módulo de que o relatório trata. O relatório de Incidentes mostra os registos (NIS2, DORA, operação de TI) a que tens acesso e diz o que ficou de fora. Os documentos saem em português, inglês, espanhol ou francês.',
      },
      {
        title: 'O que traz o add-on Advanced Reporting?',
        body: 'Painel executivo, relatório consolidado de auditorias, constatações e CAPA, separador «À medida» para montar e guardar relatórios, separador «Evolução» com a variação face ao período anterior e ficheiro em anexo nos relatórios agendados. Custa 59 €/mês (sem IVA). Sem o add-on, os relatórios guardados continuam legíveis e o painel executivo e as auditorias consolidadas geram o resumo de conformidade.',
      },
      {
        title: 'Como usar o endpoint GET /reports/kpis',
        body: 'Para integrações personalizadas, o endpoint GET /api/v1/reports/kpis retorna um snapshot unificado: {complianceScore, riskCounts: {critical, high, medium, low, total}, openTasks, evidenceCoverage}. Requer autenticação JWT. Ideal para dashboards personalizados ou integrações com PowerBI/Tableau.',
      },
    ],
  },
  {
    id: 'iguard',
    label: 'iGuard',
    icon: Laptop,
    color: 'bg-teal-100 text-teal-700',
    articles: [
      {
        title: 'O que é o iGuard e para que serve?',
        body: 'iGuard é o agente de conformidade de endpoints do iComply. Após instalação nos dispositivos da equipa, monitoriza em tempo real: encriptação de disco, screen lock, antivírus ativo, versão de sistema operativo e estado da firewall. Os resultados aparecem no dashboard de iGuard com alertas automáticos para dispositivos não conformes.',
      },
      {
        title: 'Como instalar o iGuard em macOS',
        body: '1. Vá a iGuard → Instalar o iGuard e gere o token\n2. Descarregue o ficheiro para o seu Mac (Apple Silicon ou Intel)\n3. No Terminal, na pasta do ficheiro, cole os comandos mostrados no ecrã (já trazem o token)\n4. Em «Verificar instalação» confirme o último reporte\n\nO macOS bloqueia a primeira execução porque o ficheiro ainda não é assinado: Definições do Sistema → Privacidade e segurança → «Abrir mesmo assim». Não é preciso sudo.',
      },
      {
        title: 'Como instalar o iGuard em Windows',
        body: '1. Vá a iGuard → Instalar o iGuard e gere o token\n2. Descarregue o iGuard.exe\n3. Abra o PowerShell como Administrador, na pasta do ficheiro, e cole os comandos mostrados no ecrã\n4. O agente envia um relatório e fica numa tarefa agendada diária\n\nO ficheiro ainda não é assinado: o SmartScreen pode avisar na primeira execução («Mais informações» → «Executar mesmo assim»). Se o Controlo Inteligente de Aplicações do Windows 11 estiver ativo, o ficheiro é bloqueado sem opção de executar: nesse computador o agente só poderá ser instalado quando o ficheiro for assinado. Não desligue essa proteção para o instalar.',
      },
      {
        title: 'O que significa um dispositivo "Não Conforme"?',
        body: 'Um dispositivo está não conforme quando falha um ou mais dos seguintes controlos (mapeados para ISO 27001 A.8.1 e A.8.7):\n• Sem encriptação de disco (BitLocker/FileVault)\n• Screen lock inativo ou prazo > 5 minutos\n• Antivírus não instalado ou desatualizado\n• Sistema operativo com patches em atraso há mais de 30 dias\n\nO owner do dispositivo recebe uma notificação com instruções de remediação.',
      },
      {
        title: 'Como remover um dispositivo do iGuard',
        body: 'No iGuard, no cartão do dispositivo, escolha «Revogar»: deixa de ser aceite o que o agente enviar. Para o retirar também do computador:\n• macOS e Linux: ./iguard service uninstall (com sudo, se foi instalado com sudo) e apague o ficheiro e a pasta .iguard\n• Windows: .\\iguard.exe service uninstall (PowerShell como Administrador) e apague o ficheiro e a pasta .iguard',
      },
    ],
  },
  {
    id: 'gdpr-nis2',
    label: 'GDPR & NIS2',
    icon: Globe,
    color: 'bg-rose-100 text-rose-700',
    articles: [
      {
        title: 'Como gerir atividades de tratamento de dados (ROPA)',
        body: 'Em GDPR → ROPA (Registo de Atividades de Processamento), cria uma entrada por cada tratamento de dados pessoais. Para cada atividade define: finalidade, base legal (contrato, obrigação legal, consentimento, interesse legítimo), categorias de dados, prazo de retenção, e subprocessadores. O ROPA é obrigatório pelo Art. 30 do RGPD para organizações com ≥250 colaboradores ou tratamentos de alto risco.',
      },
      {
        title: 'Como fazer uma DPIA (Avaliação de Impacto)',
        body: 'Quando um tratamento é suscetível de criar um risco elevado (por exemplo videovigilância em grande escala, definição de perfis ou dados sensíveis), o RGPD exige uma DPIA antes de o iniciar. Em GDPR → separador "DPIAs", clica "Nova DPIA" e descreve o tratamento, a necessidade, a proporcionalidade, os riscos e as medidas. Com o lápis alteras o texto e o estado (Rascunho, Em Revisão, Concluída). Com o add-on DPIA Wizard, o botão "Avaliação guiada" de cada linha leva-te passo a passo até ao documento para assinar.',
      },
      {
        title: 'Avaliação guiada de uma DPIA (add-on DPIA Wizard)',
        body: 'Em GDPR → DPIAs, cria a avaliação e clica no botão "Avaliação guiada" da linha. São quatro passos:\n1. Obrigatoriedade: assinala os critérios que se aplicam e justifica a decisão.\n2. Tratamento: liga a atividade de tratamento e descreve o tratamento, a necessidade, a proporcionalidade e a opinião dos titulares.\n3. Riscos: para cada risco, avalia a probabilidade e a gravidade antes e depois das medidas.\n4. Parecer e resultado: regista o parecer do encarregado de proteção de dados e o resultado.\n\nA aplicação sugere, mas a decisão é da organização. Se o risco continuar elevado, o artigo 36.º obriga a consultar a autoridade de controlo antes de iniciar o tratamento. Em "Documento" imprimes ou guardas em PDF para assinar. Sem o add-on, o que já foi registado continua visível.',
      },
      {
        title: 'Como responder a um pedido de exercício de direitos (DSAR)',
        body: 'Em GDPR → separador "DSAR — Pedidos" regista cada pedido (ou recebe-o pelo formulário público, cujo endereço aparece no topo para copiar). O prazo de resposta é calculado a partir da receção e a lista mostra quantos dias faltam. Pode mudar o estado e anotar a resposta dada. Com o add-on DSAR Workflows, o botão "Tratar pedido" permite ainda atribuir um responsável, registar a verificação de identidade, prorrogar o prazo, anexar ficheiros, responder ao titular e gerar o dossiê do pedido.',
      },
      {
        title: 'Prorrogar o prazo e responder ao titular (add-on DSAR Workflows)',
        body: 'Em "Tratar pedido":\n1. Escolhe o responsável: recebe avisos 7 e 3 dias antes do prazo e quando este passa (sem responsável, são avisados os administradores).\n2. Regista como foi confirmada a identidade, sem copiar dados do documento.\n3. Se precisar de mais tempo, prorroga por 1 ou 2 meses, uma só vez, com justificação; o titular tem de ser informado no prazo de um mês a contar da receção, por email ou por outro meio que fica registado.\n4. Anexa os ficheiros (até 10 MB cada) e envia a resposta por email, depois de a rever, ou regista a que seguiu por outro meio.\n5. Em "Dossiê" imprime ou guarda em PDF o pedido, as comunicações, os ficheiros e o histórico.\n\nAs respostas do titular ao email chegam a quem o enviou. Um pedido com comunicações registadas deixa de poder ser apagado, para a prova se manter.',
      },
      {
        title: 'Como mapear os controlos NIS2 no iComply',
        body: 'O iComply tem os 10 grupos de medidas do Art. 21 da Diretiva NIS2 pré-carregados:\n1. Políticas de análise de risco\n2. Gestão de incidentes\n3. Continuidade do negócio\n4. Segurança da cadeia de fornecimento\n5. Segurança na aquisição de sistemas\n6. Avaliação de eficácia\n7. Higiene cibernética e formação\n8. Criptografia\n9. Segurança de RH e controlo de acessos\n10. Autenticação multi-fator\n\nEm Conformidade → NIS2, podes marcar o estado de cada medida e adicionar evidências.',
      },
    ],
  },
  {
    id: 'governacao-ia',
    label: 'Governação de IA',
    icon: Brain,
    color: 'bg-violet-100 text-violet-700',
    articles: [
      {
        title: 'Como registar os sistemas de IA da organização',
        body: 'Em Governação de IA → separador "Inventário IA", clica "Adicionar sistema" e indica o nome, o fornecedor, a finalidade, o nível de risco do Regulamento de IA e o estado. Nos separadores "Riscos IA" e "Impact Assessment" registas os riscos e as avaliações de impacto, com ligação ao sistema. Com "Abrir" consultas a ficha de cada sistema.',
      },
      {
        title: 'Classificar um sistema de IA e manter o inventário (add-on AI Inventory)',
        body: 'Abre a ficha do sistema:\n1. Dados: completa e corrige a informação; "Retirar" tira o sistema do inventário em uso sem apagar nada, e pode ser reposto.\n2. Classificação: responde às perguntas sobre práticas proibidas (artigo 5.º), anexo I e anexo III, perfis, exceção do artigo 6.º, n.º 3 e transparência (artigo 50.º). A aplicação sugere um nível; a decisão é da organização e, se for diferente da sugestão ou usar a exceção, tem de ser justificada.\n3. Ligações: associa cláusulas e controlos da ISO/IEC 42001 e avaliações de impacto.\n\nNo topo do inventário exportas para Excel ou geras o documento para imprimir ou guardar em PDF. Sem o add-on, o que já foi registado continua visível.',
      },
    ],
  },
  {
    id: 'admin',
    label: 'Administração',
    icon: Settings,
    color: 'bg-gray-100 text-gray-700',
    articles: [
      {
        title: 'Como saber que há um novo pedido de suporte e quem lhe responde',
        body: 'Quando um utilizador abre um pedido em Ajuda → Suporte, a equipa de suporte recebe de imediato um email com o resumo (assunto, organização, autor, categoria, prioridade e o início do texto) e um botão que abre o pedido já pronto a responder. O mesmo acontece quando o cliente responde. Quem abriu o pedido recebe um email quando o suporte responde (as notas internas nunca são enviadas) e quando o pedido é resolvido, com ligação direta ao pedido.\n\nOs avisos vão para o endereço configurado em SUPPORT_NOTIFY_EMAIL (por exemplo, a caixa de suporte partilhada); se não houver, para os utilizadores com o perfil Agente de Suporte e, na falta destes, para os super-administradores da plataforma. Em Suporte · Tickets, o menu mostra quantos pedidos aguardam resposta.',
      },
      {
        title: 'O que é o perfil Agente de Suporte',
        body: 'É um perfil só para atender pedidos de suporte: vê todos os pedidos, responde, escreve notas internas e atribui/fecha pedidos, mas não tem acesso a nenhum módulo da plataforma nem aos dados dos clientes fora dos pedidos. Só um super-administrador da plataforma o pode criar (Definições → Utilizadores → Convidar → Agente de Suporte), e só funciona na organização da plataforma — um utilizador criado noutra organização com este perfil não vê pedidos de ninguém.',
      },
      {
        title: 'SSO (Single Sign-On)',
        body: 'O início de sessão com SSO ainda não está disponível. Os utilizadores entram com email e palavra-passe e podem ligar a autenticação de dois fatores em Configurações → Segurança.',
      },
      {
        title: 'Como ativar a autenticação de dois fatores (2FA)',
        body: 'Cada pessoa ativa o 2FA em Configurações → Segurança: carrega em ativar, lê o código QR com uma aplicação de autenticação (Google Authenticator, Authy, 1Password) e confirma com o código de 6 dígitos. São mostrados 10 códigos de recuperação, uma única vez: guarda-os fora do telemóvel. Cada código serve uma só vez. Quem já tinha o 2FA ativo pode gerar os códigos no mesmo ecrã.',
      },
      {
        title: 'Como personalizar o Trust Center público',
        body: 'Em Definições → Trust Center, configura o que é visível publicamente na página /trust da tua organização: score de conformidade, frameworks ativos, políticas aprovadas, última auditoria. Podes também definir o título, a mensagem, a cor e o email de contacto. A página só fica visível ao público com o add-on Trust Center (29 €/mês, incluído no plano Enterprise); depois de guardares, o link pode ser partilhado com clientes, parceiros e auditores. Configuram o Trust Center o Administrador, o CISO, o Gestor Compliance e o Consultor. Com a secção Riscos ligada, a página mostra os totais por nível e por estado, sem identificar nenhum risco.',
      },
      {
        title: 'Como ver os logs de auditoria (Audit Trail)',
        body: 'Em Definições → Logs de Auditoria, vês o histórico completo de ações: login, criação/edição/eliminação de riscos, aprovação de políticas, download de relatórios. Cada entrada inclui utilizador, timestamp, endereço IP e user-agent. Podes filtrar por utilizador, tipo de ação ou período. Os logs são imutáveis e retidos por 12 meses.',
      },
      {
        title: 'Fiquei sem acesso: como recuperar a conta',
        body: 'Esqueceste a palavra-passe: no ecrã de entrada, usa a opção de recuperar a palavra-passe. Sem o telemóvel: entra com um código de recuperação. Em alternativa, um administrador pode, em Configurações → Utilizadores, enviar-te um link para definires uma palavra-passe nova (válido 24 horas) ou repor o 2FA. Se nenhum administrador conseguir entrar, contacta o suporte. Recomendamos pelo menos dois administradores por organização.',
      },
      {
        title: 'Como criar e ativar uma automação',
        body: 'Em Ferramentas → Motor de Automações, cria uma regra com um gatilho, condições e ações, e carrega em «Guardar e ativar». As regras ativas são verificadas automaticamente. Ao ativar, os registos que já cumprem as condições ficam de fora, salvo se os quiseres incluir. Cada regra atua uma vez por registo e o histórico mostra tudo o que foi feito. As regras criadas antes aparecem como «Por ativar».',
      },
      {
        title: 'Como gerir as ligações públicas',
        body: 'Nos formulários de recolha, nos questionários de fornecedores e nos acessos de auditor, quem os gere pode copiar a ligação, gerar uma nova (a anterior deixa de funcionar), desativar, reativar e definir a validade. Quem só consulta não vê a ligação.',
      },
    ],
  },
  {
    id: 'vulnerabilidades',
    label: 'Vulnerabilidades',
    icon: Database,
    color: 'bg-red-100 text-red-700',
    articles: [
      {
        title: 'Como registar uma vulnerabilidade e acompanhar o prazo (add-on Vulnerability Tracking)',
        body: 'Em Vulnerabilidades, clica "Nova vulnerabilidade" e indica o título, o ativo afetado e a gravidade (ou só a pontuação CVSS, e a gravidade segue a escala do CVSS). O prazo é calculado a partir da data de deteção com os dias que a organização definiu em "Prazos" (de início: crítica 7, alta 30, média 90, baixa 180; as informativas não têm prazo). Podes fixar um prazo à mão. Mudar os dias não altera prazos já definidos. Todos os dias, quem é responsável (ou os administradores, quando não há responsável) recebe um resumo do que está fora de prazo ou vence em 3 dias; o email leva apenas referências e datas.',
      },
      {
        title: 'Como importar o CSV de uma ferramenta de análise',
        body: 'Em Vulnerabilidades → "Importar CSV", escolhe o ficheiro (Nessus, Qualys, OpenVAS, Defender ou feito à mão; até 5000 linhas e 5 MB). Confirma as colunas e vê o que vai acontecer antes de gravar. Uma importação seguinte reconhece o que já está registado (mesmo identificador, ativo e porta) e não duplica nem altera o que decidiste; o que estava dado como corrigido e volta a aparecer é reaberto com novo prazo. Logo a seguir a uma importação podes anulá-la: saem apenas os registos em que ninguém mexeu.',
      },
      {
        title: 'Como demonstrar o tratamento a um auditor',
        body: 'Para fechar uma vulnerabilidade, escolhe o estado "Corrigida", "Risco aceite" ou "Falso positivo" e escreve a justificação; a aceitação de risco pede uma data para voltar a ser revista. Em cada registo podes ligar um risco e evidências e juntar notas, e o histórico mostra quem mudou o quê e quando. "Relatório (PDF)" resume a situação, o cumprimento dos prazos, o que está atrasado e os riscos aceites; "Exportar CSV" leva o registo completo. Sem o add-on, o que já foi registado continua visível e exportável em CSV.',
      },
    ],
  },
  {
    id: 'fria',
    label: 'Direitos fundamentais (FRIA)',
    icon: Database,
    color: 'bg-violet-100 text-violet-700',
    articles: [
      {
        title: 'Quando é exigida a avaliação de impacto nos direitos fundamentais (artigo 27.º)',
        body: 'O artigo 27.º do Regulamento de IA pede a avaliação, antes da primeira utilização de um sistema de risco elevado do anexo III, a organismos de direito público, a entidades privadas que prestam serviços públicos e, seja quem for, a quem usa sistemas de avaliação de crédito ou de risco e preço em seguros de vida e de saúde (anexo III, ponto 5, alíneas b) e c)). Os sistemas de infraestruturas críticas (ponto 2) ficam de fora. Aplica-se a partir de 2 de dezembro de 2027. Em cada avaliação, o passo "Enquadramento" mostra o resultado conforme o que indicares; a decisão é da organização.',
      },
      {
        title: 'Como fazer uma avaliação (add-on FRIA Engine)',
        body: 'Em Governação de IA → "FRIA · Direitos fundamentais", clica "Nova avaliação" e, se existir, escolhe o sistema do inventário (a finalidade, a supervisão e o domínio são trazidos para conferires). Percorre os passos: enquadramento, utilização, pessoas afetadas, riscos, supervisão e resposta, conclusão. Podes guardar a meio. No passo "Aprovação" vês o que falta; ao aprovar fica guardada uma cópia da versão com o teu nome e a data.',
      },
      {
        title: 'Notificação, revisão e documento',
        body: 'Depois de aprovada, regista no passo "Aprovação" a data, a autoridade e a referência da notificação, ou o motivo da dispensa. A iComply não envia nada à autoridade e o PDF não substitui o modelo de questionário do Serviço para a IA. Quando algo mudar, abre uma nova revisão e escreve o que mudou: a versão aprovada continua disponível. Define a próxima revisão e quem acompanha recebe um alerta 30 dias antes e outro se a data passar. Sem o add-on, o que foi registado continua visível e pode ser descarregado em PDF.',
      },
    ],
  },
  {
    id: 'rotulagem-ia',
    label: 'Rotulagem de IA',
    icon: Database,
    color: 'bg-violet-100 text-violet-700',
    articles: [
      {
        title: 'O que o artigo 50.º pede, e a quem',
        body: 'Desde 2 de agosto de 2026, quem disponibiliza um sistema que gera conteúdos marca-os em formato legível por máquina; quem usa a IA sob a sua autoridade divulga as falsificações profundas em imagem, áudio ou vídeo, e os textos publicados para informar o público sobre matérias de interesse público. Quem fala com um assistente tem de saber que é uma IA, e quem está sujeito a reconhecimento de emoções ou categorização biométrica é informado. Não há rotulagem retroativa de imagens, áudio e vídeo anteriores; um texto publicado a partir daquela data conta, mesmo que tenha sido escrito antes.',
      },
      {
        title: 'Como registar e decidir um conteúdo (add-on AI Labelling)',
        body: 'Em Governação de IA → "Rotulagem de IA", clica "Novo conteúdo", escreve o título e escolhe o formato. No passo "Perguntas" indica o que a IA fez e o papel da organização; as perguntas seguintes aparecem conforme as respostas e o resultado é atualizado na hora. No passo "Tratamento" confirma se rotulas, escreve o aviso (ou usa o texto da política), indica onde aparece e, se fores o prestador do sistema, a marcação técnica. Carrega em "Guardar". A aplicação sugere; a decisão é da organização.',
      },
      {
        title: 'Aprovar, publicar, verificar e corrigir',
        body: 'No passo "Aprovação e publicação" vês o que falta. Ao aprovar fica guardada uma cópia da versão com o nome de quem aprovou e a data, disponível em PDF. Depois regista onde e quando publicaste. No passo "Verificações" regista as verificações por amostragem e as falhas comunicadas, com o que se encontrou, o impacto, a causa e a correção; uma falha fica em aberto até ser encerrada com a correção. Quem responde pelo conteúdo é avisado 7 dias antes da verificação seguinte e se ela passar. Para alterar um conteúdo aprovado, abre uma nova versão: a data de criação, a revisão humana e as confirmações têm de ser preenchidas de novo, e a versão publicada continua a ser verificada até publicares a nova ou a retirares. Se outra pessoa alterar o registo enquanto o tens aberto, a aplicação pede-te que o revejas antes de guardar ou aprovar.',
      },
      {
        title: 'Política de rotulagem, kit de rótulos e imagem',
        body: 'No separador "Política" indica quem tem a responsabilidade editorial, como se decide e aprova, a periodicidade das verificações e os textos aprovados em quatro línguas; descarrega-a em PDF. No separador "Guia e kit de rótulos" copias legendas, notas, código para a página web e guiões de aviso falado; aplicas o ícone oficial da UE (ou «AI» com palavras no teu idioma) num canto de uma imagem (o ficheiro não sai do computador) e vês se um ficheiro já traz indícios de marcação. A aplicação não deteta se um conteúdo foi feito por IA nem insere marcas de água.',
      },
      {
        title: 'Formação da equipa: sessão de 30 minutos',
        body: 'Para quem cria, revê ou publica conteúdos. 1) 5 min: os quatro deveres do artigo 50.º e a data de 2 de agosto de 2026. 2) 10 min: três casos reais da organização classificados em conjunto (uma imagem gerada, um texto de interesse público, um conteúdo que não precisa de rótulo). 3) 5 min: o que conta como revisão humana — verificar factos e poder alterar ou recusar; corrigir a ortografia não conta. 4) 5 min: onde colocar o aviso em imagem, vídeo, áudio e texto, e a acessibilidade. 5) 5 min: a quem comunicar uma falha. Perguntas de verificação: uma pessoa inventada com aspeto real pode ser uma falsificação profunda? (sim); um texto revisto só quanto à ortografia dispensa o aviso? (não); o aviso pode estar apenas nos metadados? (não). Regista a presença e a data na política, em "Sensibilização e formação". O curso completo, com teste, está no Centro de Formação.',
      },
      {
        title: 'Exemplos práticos',
        body: 'Imagem gerada de uma pessoa ou de um local com aspeto real: rotular. Ilustração claramente irreal: não é falsificação profunda. Fotografia do produto verdadeiro num fundo criado por IA, sem enganar sobre o produto: não é falsificação profunda. Notícia ou comunicado de interesse público escrito por IA sem revisão: indicar que foi gerado por IA; com revisão substantiva e responsabilidade editorial: dispensado. Descrição de produto sem alegações de saúde, segurança ou sustentabilidade: sem dever de rotulagem. Tradução por IA de um texto de interesse público: precisa de revisão humana ou de aviso. Conteúdo íntimo sem consentimento: proibido, com ou sem rótulo.',
      },
    ],
  },
  {
    id: 'monitorizacao-regulatoria',
    label: 'Atualizações regulatórias',
    icon: Database,
    color: 'bg-emerald-100 text-emerald-700',
    articles: [
      {
        title: 'De onde vêm as publicações (add-on Regulatory Monitoring)',
        body: 'Com o add-on, a iComply lê três vezes por dia fontes oficiais de Portugal e da União Europeia (Diário da República, CNPD, CNCS, EUR-Lex, EDPB, autoridades europeias, entre outras) e, se as escolher, de Espanha, França, Reino Unido, Itália e da OCDE. Os temas são atribuídos automaticamente por palavras do título e do resumo. O texto não é reescrito: «Ver fonte» abre o original. A cobertura não é exaustiva e há autoridades que não permitem a leitura automática.',
      },
      {
        title: 'Escolher temas, fontes e alertas',
        body: 'Em Atualizações Regulatórias, clique em «O que seguir», marque os temas e as fontes e, se quiser, o alerta diário aos administradores (email e notificação). Sem escolha guardada, segue todos os temas nas fontes de Portugal e da União Europeia. Cada fonte mostra quando foi lida e se a última leitura falhou.',
      },
      {
        title: 'Passar uma publicação a alteração ou tarefa',
        body: 'Em cada publicação, «Registar como alteração» cria uma entrada no registo de alterações regulatórias; «Criar tarefa» pede o projeto, o responsável e o prazo. Se o add-on terminar, o que registou continua visível, tal como as entradas que já existiam.',
      },
    ],
  },
  {
    id: 'api',
    label: 'API & Integrações',
    icon: Database,
    color: 'bg-yellow-100 text-yellow-700',
    articles: [
      {
        title: 'Como criar uma chave de API (add-on API Access)',
        body: 'Um administrador abre o menu com o seu nome → API (ou Definições → Chaves de API) → "Nova chave", dá-lhe um nome, escolhe só as permissões necessárias e, se quiser, uma data de validade e um limite de pedidos por minuto. A chave é mostrada uma única vez: copia-a e guarda-a em segurança. Nos pedidos, envia-a no cabeçalho X-API-Key. Cada chave só dá acesso às rotas /integration. Podes ver os últimos pedidos e revogar a chave a qualquer momento. Sem o add-on não é possível criar chaves e as existentes deixam de funcionar.',
      },
      {
        title: 'Onde está a documentação da API REST?',
        body: 'A documentação completa com todos os endpoints, parâmetros e exemplos está disponível em /docs/api dentro do iComply. Os exemplos para ligar outros sistemas (chaves de API e verificação da assinatura dos webhooks) estão no topo dessa página. A documentação Swagger interativa permite testar endpoints diretamente no browser.',
      },
      {
        title: 'Como integrar evidências automaticamente (GitHub, AWS, Azure)',
        body: 'Em Definições → Integrações → Nova Integração, seleciona o provider:\n• GitHub — importa audit logs de repositórios\n• AWS CloudTrail — importa logs de atividade AWS\n• Azure AD — importa logs de autenticação e acessos\n• GCP Audit — importa logs de atividade Google Cloud\n\nConfigura as credenciais de cada provider e define a frequência de sincronização (horária, diária). As evidências são importadas automaticamente e associadas aos controlos correspondentes.',
      },
      {
        title: 'Como configurar webhooks para notificações externas',
        body: 'Em Definições → Webhooks, regista o endereço de destino (público, http ou https) e escolhe os eventos: riscos, tarefas, ações corretivas, evidências, auditorias, fornecedores, políticas, RGPD e incidentes. O envio requer o add-on API Access. Cada pedido é um POST em JSON, assinado com o secret do webhook (botão de copiar na lista). Se o destino falhar, voltamos a tentar ao fim de 1 min, 5 min, 30 min, 2 h e 12 h; depois de 10 eventos seguidos sem entrega o webhook fica pausado. Os eventos de atraso e de evidências a expirar são enviados uma vez por dia. A importação por Excel não gera eventos. O corpo é o formato da iComply: para o Slack, Teams ou Jira é preciso um passo intermédio que o converta.',
      },
    ],
  },
];

// ── Languages ─────────────────────────────────────────────────
export interface HelpKbText {
  faq: { q: string; a: string }[];
  /** Keyed by category id; articles in the same order as the Portuguese ones. */
  categories: Record<string, { label: string; articles: { title: string; body: string }[] }>;
}

const TRANSLATIONS: Record<string, HelpKbText> = { en: helpKbEn, es: helpKbEs, fr: helpKbFr };

/** FAQ in the given language (Portuguese when a translation is missing). */
export function getFaq(locale: string): typeof FAQ {
  const text = TRANSLATIONS[locale];
  return text ? FAQ.map((item, i) => text.faq[i] ?? item) : FAQ;
}

/** Knowledge-base categories in the given language; ids, icons and colours do not change. */
export function getKbCategories(locale: string): typeof KB_CATEGORIES {
  const text = TRANSLATIONS[locale];
  if (!text) return KB_CATEGORIES;
  return KB_CATEGORIES.map(cat => {
    const translated = text.categories[cat.id];
    if (!translated) return cat;
    return {
      ...cat,
      label: translated.label,
      articles: cat.articles.map((article, i) => translated.articles[i] ?? article),
    };
  });
}
