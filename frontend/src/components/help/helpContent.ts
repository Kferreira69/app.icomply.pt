// Contextual help of each module (the "?" panel and the global search). This file holds the Portuguese text;
// helpContent.{en,es,fr}.ts hold the other languages. Use getHelpContent(locale).
import helpContentEn from './helpContent.en';
import helpContentEs from './helpContent.es';
import helpContentFr from './helpContent.fr';

export interface HelpSection {
  heading: string;
  text: string;
}

export interface HelpContent {
  title: string;
  description: string;
  sections: HelpSection[];
  tips: string[];
}

export const helpContent: Record<string, HelpContent> = {
  dashboard: {
    title: 'Painel Principal',
    description:
      'O painel principal fornece uma visão geral do estado de conformidade da sua organização. Aqui encontra métricas chave, alertas e atalhos para as áreas mais importantes.',
    sections: [
      {
        heading: 'Score de Conformidade',
        text: 'O anel de score de conformidade mostra a percentagem global de conformidade calculada com base nos controlos ativos, políticas aprovadas e riscos mitigados. Um score acima de 80% indica um bom nível de conformidade.',
      },
      {
        heading: 'KPIs e Alertas',
        text: 'Os cartões de KPI mostram métricas em tempo real como tarefas em atraso, riscos abertos e evidências pendentes. Os alertas de conformidade destacam situações críticas que requerem atenção imediata.',
      },
      {
        heading: 'Atividade Recente',
        text: 'O feed de atividade regista todas as ações realizadas pelos membros da equipa. Utilize-o para acompanhar alterações recentes e manter a rastreabilidade das operações.',
      },
    ],
    tips: [
      'Clique em qualquer KPI para navegar diretamente para a secção correspondente.',
      'Verifique os alertas de conformidade diariamente para não perder prazos críticos.',
      'O score de maturidade mostra a evolução do programa de conformidade por domínio.',
      'Use as ações rápidas para registar novos riscos ou políticas sem sair do painel.',
    ],
  },

  risks: {
    title: 'Gestão de Riscos',
    description:
      'O módulo de riscos permite identificar, avaliar e tratar os riscos da organização. Utilize a matriz de riscos para visualizar a distribuição por probabilidade e impacto.',
    sections: [
      {
        heading: 'Registo e Avaliação',
        text: 'Cada risco é classificado por probabilidade (de Raro a Quase Certo) e impacto (de Negligenciável a Catastrófico). O score inerente resulta da multiplicação destes dois fatores, num máximo de 25 pontos.',
      },
      {
        heading: 'Plano de Tratamento',
        text: 'Após avaliação, defina uma estratégia de tratamento: Mitigar, Aceitar, Transferir ou Evitar. O score residual deve ser registado após a implementação dos controlos, refletindo o risco remanescente.',
      },
      {
        heading: 'Mapa de Calor',
        text: 'A vista de mapa de calor organiza os riscos numa grelha 5×5 por probabilidade e impacto. As células vermelhas indicam riscos críticos que devem ser priorizados imediatamente.',
      },
    ],
    tips: [
      'Riscos com score acima de 20 são considerados Críticos e requerem plano de tratamento imediato.',
      'Utilize a aba "Histórico" para acompanhar a evolução do score de risco ao longo do tempo.',
      'Associe riscos a projetos e tarefas para garantir rastreabilidade completa.',
      'Reveja regularmente os riscos Aceites para verificar se o apetite de risco continua adequado.',
    ],
  },

  projects: {
    title: 'Projetos',
    description:
      'O módulo de projetos organiza o trabalho de conformidade em iniciativas estruturadas com prazos, responsáveis e tarefas associadas.',
    sections: [
      {
        heading: 'Criação e Gestão',
        text: 'Cada projeto define um âmbito, datas de início e fim, e um responsável principal. Os projetos agrupam tarefas relacionadas e permitem acompanhar o progresso global de uma iniciativa de conformidade.',
      },
      {
        heading: 'Acompanhamento de Progresso',
        text: 'O progresso é calculado automaticamente com base no número de tarefas concluídas face ao total. Projetos em atraso são sinalizados para garantir que os prazos são respeitados.',
      },
      {
        heading: 'Colaboração e Responsabilidade',
        text: 'Atribua membros da equipa a projetos específicos para garantir responsabilidade clara. Cada membro pode ver as suas tarefas no painel principal através do widget "O Meu Trabalho".',
      },
    ],
    tips: [
      'Divida projetos grandes em fases com tarefas específicas e prazos realistas.',
      'Associe evidências diretamente a projetos para facilitar auditorias futuras.',
      'Use o Gantt para ter uma visão temporal das iniciativas em curso.',
    ],
  },

  tasks: {
    title: 'Tarefas',
    description:
      'O módulo de tarefas centraliza o trabalho operacional de conformidade. Gerencie tarefas em vista de lista ou quadro Kanban, e acompanhe prazos e responsáveis.',
    sections: [
      {
        heading: 'Vista de Lista e Kanban',
        text: 'Alterne entre a vista de lista para filtrar e ordenar tarefas, e o quadro Kanban para uma visão visual do fluxo de trabalho por estado. O Kanban suporta drag-and-drop para mover tarefas entre colunas.',
      },
      {
        heading: 'Estados e Prioridades',
        text: 'As tarefas passam pelos estados: A Fazer, Em Curso, Em Revisão, Concluída e Cancelada. A prioridade (Baixa a Crítica) define a urgência. Tarefas em atraso são sinalizadas a vermelho automaticamente.',
      },
      {
        heading: 'Painel de Detalhe',
        text: 'Clique no título de uma tarefa para abrir o painel de detalhe, onde pode adicionar comentários, criar subtarefas e consultar o histórico de alterações. Isto facilita a colaboração da equipa.',
      },
    ],
    tips: [
      'Tarefas a vermelho estão em atraso — priorize a sua resolução.',
      'Use o filtro de estado para focar nas tarefas que precisam de atenção imediata.',
      'Adicione comentários nas tarefas para documentar decisões e progresso.',
      'Associe tarefas a projetos para manter a rastreabilidade organizacional.',
    ],
  },

  evidence: {
    title: 'Evidências',
    description:
      'O módulo de evidências centraliza o armazenamento e gestão de documentos que comprovam a conformidade da organização. Faça upload, reveja e aprove evidências para auditorias.',
    sections: [
      {
        heading: 'Upload e Organização',
        text: 'Faça upload de ficheiros PDF, Excel, imagens e outros documentos relevantes. Cada evidência deve ter um título descritivo e pode ser associada a um projeto, tarefa ou controlo específico.',
      },
      {
        heading: 'Processo de Aprovação',
        text: 'As evidências passam pelos estados: Pendente, Aprovada, Rejeitada e Expirada. A aprovação deve ser feita por um utilizador com permissões adequadas, garantindo a qualidade dos documentos.',
      },
      {
        heading: 'Ações em Massa',
        text: 'Selecione múltiplas evidências para aprovar ou rejeitar em bloco. Esta funcionalidade é útil após auditorias quando é necessário processar um grande volume de documentos.',
      },
      {
        heading: 'Descarregar ficheiros',
        text: 'Use o botão no fim de cada linha para descarregar o ficheiro, com o nome com que foi carregado. No portal do auditor a descarga está disponível quando a sessão inclui as evidências, para as que estão ligadas a um projeto.',
      },
    ],
    tips: [
      'Aprove evidências regularmente para evitar acumulação de documentos pendentes.',
      'Evidências expiradas devem ser renovadas antes de auditorias.',
      'Use títulos descritivos nos ficheiros para facilitar a pesquisa futura.',
      'Associe cada evidência ao controlo ou tarefa correspondente para rastreabilidade.',
    ],
  },

  reports: {
    title: 'Relatórios',
    description:
      'Relatórios de conformidade em PDF, Excel ou JSON, em quatro idiomas, com indicadores no ecrã, filtros, histórico e envio agendado.',
    sections: [
      {
        heading: 'Filtros e indicadores',
        text: 'Escolha o projeto, a norma e o período: aplicam-se aos indicadores, aos gráficos e aos ficheiros que gerar. Um filtro que não se aplica a um relatório é ignorado e o ficheiro di-lo.',
      },
      {
        heading: 'Gerar e descarregar',
        text: 'Escolha o idioma do documento e o formato. Há relatórios de conformidade, riscos, tarefas, evidências, normas e SoA, fornecedores, políticas, RGPD e incidentes. O relatório de uma auditoria gera-se na página da auditoria.',
      },
      {
        heading: 'Relatórios automáticos',
        text: 'Frequência diária, semanal, mensal ou trimestral, com destinatários por email. «Gerar agora» permite experimentar um agendamento sem esperar.',
      },
      {
        heading: 'Advanced Reporting (add-on)',
        text: 'Painel executivo, auditorias consolidadas, relatórios à medida, evolução face ao período anterior e ficheiro em anexo nos envios.',
      },
    ],
    tips: [
      'Agende um Resumo de Conformidade mensal para a gestão de topo.',
      'O relatório de Lacunas de Evidência mostra as tarefas sem evidência e as evidências expiradas ou a expirar.',
      'Use Excel para tratar os dados e PDF para apresentar.',
      'Cada pessoa só vê os relatórios dos módulos a que tem acesso.',
    ],
  },

  audits: {
    title: 'Auditorias',
    description:
      'O módulo de auditorias gere o ciclo completo de auditorias internas e externas, desde o planeamento até ao encerramento com as constatações documentadas.',
    sections: [
      {
        heading: 'Planeamento de Auditorias',
        text: 'Crie auditorias com âmbito definido, datas, auditores responsáveis e tipo (interna ou externa). O planeamento adequado garante que todas as áreas críticas são cobertas sistematicamente.',
      },
      {
        heading: 'Constatações e Não-Conformidades',
        text: 'Registe constatações durante a auditoria com nível de severidade (Menor, Maior, Crítica). Cada constatação pode gerar automaticamente uma ação CAPA para resolução e seguimento.',
      },
      {
        heading: 'Encerramento e Evidências',
        text: 'Após conclusão, documente o resultado da auditoria e anexe o relatório final como evidência. O histórico de auditorias demonstra maturidade do programa de conformidade.',
      },
    ],
    tips: [
      'Programe auditorias com antecedência para garantir disponibilidade dos auditores.',
      'Constatações críticas devem gerar CAPAs imediatamente após a auditoria.',
      'Use as evidências associadas à auditoria para suportar certificações externas.',
    ],
  },

  capa: {
    title: 'CAPA — Ações Corretivas e Preventivas',
    description:
      'O módulo CAPA gere ações corretivas e preventivas resultantes de auditorias, não-conformidades e riscos identificados. Garante o encerramento efetivo de problemas.',
    sections: [
      {
        heading: 'Criação de CAPAs',
        text: 'Crie CAPAs com descrição clara da não-conformidade, causa raiz identificada e ações planeadas para resolução. Defina um responsável e prazo de encerramento para garantir accountability.',
      },
      {
        heading: 'Acompanhamento e Verificação',
        text: 'Acompanhe o progresso das CAPAs pelo estado: Aberta, Em Curso, Verificação Pendente e Encerrada. A verificação de eficácia confirma que a ação corretiva resolveu efetivamente o problema.',
      },
      {
        heading: 'Análise de Causa Raiz',
        text: 'Documente a análise de causa raiz para cada CAPA usando metodologias como os 5 Porquês ou Diagrama de Ishikawa. Uma boa análise previne a recorrência do problema.',
      },
    ],
    tips: [
      'CAPAs abertas há mais de 90 dias sem progresso devem ser escaladas.',
      'Verifique a eficácia das ações 30 dias após o encerramento.',
      'Associe CAPAs às auditorias ou riscos de origem para rastreabilidade.',
    ],
  },

  policies: {
    title: 'Políticas',
    description:
      'O módulo de políticas centraliza a gestão do ciclo de vida de políticas, procedimentos e normas internas. Controle versões, aprovações e comunicação às partes interessadas.',
    sections: [
      {
        heading: 'Ciclo de Vida das Políticas',
        text: 'As políticas passam pelos estados: Rascunho, Em Revisão, Aprovada e Expirada. O fluxo de aprovação garante que apenas políticas revistas e autorizadas são comunicadas à organização.',
      },
      {
        heading: 'Versões e Revisões',
        text: 'O sistema mantém o histórico de versões de cada política. A data de revisão define quando a política deve ser reavaliada para garantir que continua adequada e atualizada com a legislação.',
      },
      {
        heading: 'Categorias e Pesquisa',
        text: 'Organize políticas por categoria (Segurança, RGPD, Operacional, etc.) para facilitar a navegação. A pesquisa global (Ctrl+K) encontra qualquer palavra do título, descrição e texto das políticas.',
      },
      {
        heading: 'Anexos (Word, PDF…) com versões e aprovação',
        text: 'Cada política pode ter vários ficheiros anexos (por exemplo, o Word da política). Cada anexo mantém o seu histórico de versões com nota de alteração. Alterar anexos de uma política em revisão ou aprovada devolve-a a Rascunho para nova aprovação, e quem carregou o último ficheiro não a pode aprovar.',
      },
      {
        heading: 'Documentos controlados',
        text: 'Manuais, procedimentos, instruções de trabalho, formulários e registos de cada norma ISO (9001, 14001, 45001, 27001…) gerem-se na Gestão Documental, organizados por cláusula.',
      },
      {
        heading: 'Assinaturas (add-on Evidência Assinada)',
        text: 'Numa política aprovada, «Pedir assinaturas» envia-a a quem tem e a quem não tem conta. Fica guardada uma cópia fixa da versão pedida, e na página Assinaturas vê-se quem assinou e quem falta. Se a política mudar, é preciso um pedido novo.',
      },
    ],
    tips: [
      'Reveja políticas pelo menos anualmente ou quando ocorram mudanças regulatórias.',
      'Políticas expiradas devem ser atualizadas antes de auditorias externas.',
      'Comunique aprovações de novas políticas a todos os colaboradores afetados.',
      'Mantenha uma política mestra de segurança da informação sempre atualizada.',
    ],
  },

  environment: {
    title: 'Gestão Ambiental (ISO 14001)',
    description:
      'A ISO 14001 faz parte do domínio ESG & Sustentabilidade e apoia a implementação e manutenção de um Sistema de Gestão Ambiental (SGA): checklist de requisitos, registo de aspetos e impactos, objetivos e metas, e requisitos legais. As métricas de reporte (CSRD, GRI) ficam em ESG.',
    sections: [
      {
        heading: 'Requisitos ISO 14001',
        text: 'A lista das cláusulas 4 a 10 é criada automaticamente para a sua organização. Marque cada requisito como Implementado, Parcial, Não implementado ou N/A e indique onde está a evidência (documento, registo, ata). O score de conformidade conta os parciais como metade e ignora os N/A.',
      },
      {
        heading: 'Aspetos e impactos ambientais (6.1.2)',
        text: 'Para cada atividade, produto ou serviço registe o aspeto ambiental (ex.: consumo de energia), o impacto (ex.: esgotamento de recursos), a condição (normal, anormal ou emergência) e avalie severidade e probabilidade de 1 a 5. É significativo quando severidade × probabilidade chega a 12, ou numa emergência com severidade 4 ou mais.',
      },
      {
        heading: 'Objetivos e metas (6.2)',
        text: 'Defina objetivos mensuráveis com indicador, unidade, valor de partida, meta e prazo. Atualize o valor atual para acompanhar o progresso; objetivos fora de prazo são destacados.',
      },
      {
        heading: 'Requisitos legais (6.1.3 e 9.1.2)',
        text: 'Registe leis, licenças e outros requisitos aplicáveis, avalie o cumprimento (Cumpre, Cumpre em parte, Não cumpre) e agende a próxima avaliação. Avaliações em atraso são sinalizadas no topo da página.',
      },
    ],
    tips: [
      'Os aspetos significativos devem ter controlos operacionais (8.1) e originar objetivos (6.2).',
      'Guarde o manual, os procedimentos e os registos na Gestão Documental, escolhendo a norma ISO 14001.',
      'Escreva a política ambiental em Políticas e associe-lhe o ficheiro Word como anexo.',
      'Use o botão "Documentos ISO 14001" no topo para abrir os documentos já filtrados.',
    ],
  },

  gdpr: {
    title: 'RGPD — Proteção de Dados',
    description:
      'Reúne o registo de atividades de tratamento, as avaliações de impacto, as violações de dados, os consentimentos e os pedidos dos titulares.',
    sections: [
      {
        heading: 'Avaliações de impacto (DPIA)',
        text: 'No separador "DPIAs" registe cada avaliação em texto livre e mude o seu estado. Com o add-on DPIA Wizard, "Avaliação guiada" acrescenta o questionário de obrigatoriedade, a matriz de risco, o parecer do encarregado de proteção de dados e o documento para assinar.',
      },
      {
        heading: 'Pedidos dos titulares (DSAR)',
        text: 'No separador "DSAR — Pedidos" registe os pedidos ou copie o endereço do formulário público para a sua política de privacidade. O prazo conta a partir da receção e a lista mostra os dias que faltam.',
      },
      {
        heading: 'Responsável, identidade e prazo',
        text: 'Com o add-on DSAR Workflows: em "Tratar pedido" atribua um responsável (avisado 7 e 3 dias antes do prazo e quando passa), registe como confirmou a identidade e, se necessário, prorrogue o prazo com justificação, informando o titular.',
      },
      {
        heading: 'Resposta e comprovativo',
        text: 'Com o add-on DSAR Workflows: anexe os ficheiros, reveja e envie a resposta por email, ou registe a que seguiu por outro meio. Em "Dossiê" imprime ou guarda em PDF tudo o que ficou registado.',
      },
    ],
    tips: [
      'Confirme a identidade antes de entregar dados pessoais.',
      'O prazo legal é de um mês; a prorrogação tem de ser comunicada dentro desse mês.',
      'Publique o endereço do formulário na sua política de privacidade.',
    ],
  },

  'ai-governance': {
    title: 'Governação de IA',
    description:
      'Inventário dos sistemas de IA, riscos, avaliações de impacto e requisitos da ISO/IEC 42001.',
    sections: [
      {
        heading: 'Inventário de sistemas',
        text: 'No separador "Inventário IA" registe cada sistema com o fornecedor, a finalidade, o nível de risco e o estado, e consulte a sua ficha com "Abrir".',
      },
      {
        heading: 'Classificação e manutenção',
        text: 'Com o add-on AI Inventory: edite ou retire sistemas, responda às perguntas do Regulamento de IA com justificação, ligue cada sistema à ISO/IEC 42001 e às avaliações de impacto e exporte o inventário em Excel ou PDF.',
      },
      {
        heading: 'Riscos e avaliações de impacto',
        text: 'Nos separadores "Riscos IA" e "Impact Assessment" crie registos e associe-os ao sistema a que dizem respeito.',
      },
    ],
    tips: [
      'Registe também os sistemas de terceiros que a organização usa.',
      'A sugestão de nível de risco apoia a decisão, não a substitui.',
      'Reveja a classificação quando a finalidade ou o uso do sistema mudar.',
    ],
  },

  vulnerabilities: {
    title: 'Vulnerabilidades',
    description: 'Registo das vulnerabilidades da organização, com prazo de correção por gravidade e histórico do que foi feito.',
    sections: [
      { heading: 'Registar', text: 'Indique o título, o ativo afetado e a gravidade ou a pontuação CVSS. O prazo é calculado a partir da data de deteção.' },
      { heading: 'Importar', text: 'Importe o CSV da sua ferramenta de análise. Vê o resultado antes de gravar e não são criados duplicados.' },
      { heading: 'Fechar', text: 'Para dar como corrigida, aceitar o risco ou marcar como falso positivo é pedida uma justificação.' },
    ],
    tips: [
      'Clique em "Fora de prazo" para ver só o que está atrasado.',
      'Ligue a evidência da correção antes de fechar: o auditor vai pedi-la.',
    ],
  },
  fria: {
    title: 'Impacto nos direitos fundamentais',
    description: 'A avaliação do artigo 27.º do Regulamento de IA, com versões aprovadas, notificação e revisão.',
    sections: [
      { heading: 'Preencher', text: 'Siga os passos; pode guardar a meio. O enquadramento indica se o artigo 27.º exige a avaliação.' },
      { heading: 'Aprovar', text: 'O último passo mostra o que falta. A versão aprovada fica guardada e não se altera.' },
      { heading: 'Rever', text: 'Quando um elemento mudar, abra uma nova revisão e indique o que mudou.' },
    ],
    tips: [
      'Registe primeiro o sistema no inventário de IA: poupa escrita.',
      'Se já tem uma DPIA, ligue-a e indique as secções para que remete.',
    ],
  },
  'ai-labelling': {
    title: 'Rotulagem de conteúdos de IA',
    description: 'O registo do artigo 50.º do Regulamento de IA: o que cada conteúdo precisa, o aviso, a aprovação e as verificações.',
    sections: [
      { heading: 'Registar', text: 'Crie o conteúdo, responda às perguntas e guarde. O resultado diz o que o artigo 50.º pede.' },
      { heading: 'Aprovar e publicar', text: 'O passo de aprovação mostra o que falta. Depois registe onde e quando publicou.' },
      { heading: 'Verificar', text: 'Registe verificações e falhas; uma falha fica em aberto até ser corrigida.' },
    ],
    tips: [
      'Preencha primeiro a política: os textos aprovados ficam prontos a usar.',
      'Rever a ortografia não é revisão humana: é preciso verificar os factos.',
    ],
  },
  'regulatory-feed': {
    title: 'Atualizações regulatórias',
    description: 'Publicações das fontes oficiais, filtradas pelos temas da organização.',
    sections: [
      { heading: 'Seguir', text: 'Em «O que seguir» escolha os temas, as fontes e se os administradores recebem um alerta diário (add-on).' },
      { heading: 'Tratar', text: 'Registe uma publicação como alteração ou crie uma tarefa com responsável e prazo (add-on).' },
      { heading: 'Ler', text: 'Marcar como lida vale para a sua organização. «Ver fonte» abre o texto original.' },
    ],
    tips: [
      'A classificação por temas é automática: confirme sempre na fonte oficial.',
      'A cobertura não é exaustiva; mantenha o acompanhamento das fontes que não constam da lista.',
    ],
  },
  vendors: {
    title: 'Fornecedores',
    description:
      'O módulo de fornecedores gere o risco de terceiros e garante que os fornecedores cumprem os requisitos de conformidade e segurança da organização.',
    sections: [
      {
        heading: 'Avaliação de Risco de Terceiros',
        text: 'Classifique fornecedores por nível de risco com base no acesso a dados, criticidade do serviço e historial de conformidade. Fornecedores de alto risco requerem avaliações mais frequentes.',
      },
      {
        heading: 'Questionários de Segurança',
        text: 'Abra o fornecedor, escolha o modelo e envie o questionário. O fornecedor responde por uma ligação, sem conta; com o add-on Vendor Security pode também anexar provas. Em "Ver respostas" vê cada resposta, o que exige atenção e os anexos, e a pontuação passa para o nível de risco do fornecedor.',
      },
      {
        heading: 'Modelos de Questionário',
        text: 'Com o add-on Vendor Security: no separador Modelos crie os seus questionários ou duplique o padrão, definindo para cada pergunta a resposta favorável, os pontos e o peso.',
      },
      {
        heading: 'Contratos e RGPD',
        text: 'Registe o início e o fim do contrato e marque os subcontratantes de dados pessoais (art. 28.º do RGPD), com os dados partilhados e os países de transferência.',
      },
      {
        heading: 'Reavaliação Periódica',
        text: 'Com o add-on Vendor Security: defina de quantos em quantos meses reavaliar cada fornecedor. Os administradores são avisados 14 dias antes e quando a data passa; nada é enviado ao fornecedor sem a sua ação.',
      },
    ],
    tips: [
      'Fornecedores críticos devem ser avaliados anualmente no mínimo.',
      'Verifique se todos os fornecedores com acesso a dados têm DPA assinado.',
      'Documente os resultados das avaliações como evidência para auditorias RGPD.',
    ],
  },

  settings: {
    title: 'Configurações',
    description:
      'As configurações permitem personalizar o iComply de acordo com as necessidades da sua organização, gerir utilizadores e configurar integrações.',
    sections: [
      {
        heading: 'Gestão de Utilizadores',
        text: 'Adicione membros da equipa, defina papéis (Administrador, Gestor, Auditor, Visualizador) e gerencie permissões de acesso a cada módulo. Os papéis garantem que cada utilizador acede apenas ao que necessita.',
      },
      {
        heading: 'Perfil da Organização',
        text: 'Configure o nome, logótipo, setor de atividade e frameworks de conformidade aplicáveis (ISO 27001, RGPD, NIS2, etc.). Estas configurações afetam os relatórios e avaliações de diagnóstico.',
      },
      {
        heading: 'Notificações e Integrações',
        text: 'Configure alertas por email para eventos importantes como tarefas em atraso, riscos críticos e políticas expiradas. As integrações permitem sincronizar com outras ferramentas da organização.',
      },
    ],
    tips: [
      'Mantenha pelo menos dois administradores para evitar bloqueios de acesso.',
      'Reveja os acessos de utilizadores quando colaboradores saem da organização.',
      'Configure notificações de prazos com antecedência suficiente para ação.',
    ],
  },

  default: {
    title: 'Ajuda — iComply',
    description:
      'Bem-vindo ao iComply, a plataforma de gestão de conformidade da sua organização. Aqui encontrará ajuda contextual para cada módulo.',
    sections: [
      {
        heading: 'Navegação',
        text: 'Use o menu lateral para navegar entre os diferentes módulos. O painel principal oferece uma visão geral do estado de conformidade. Pode colapsar o menu para ter mais espaço de trabalho.',
      },
      {
        heading: 'Paleta de Comandos',
        text: 'Prima Ctrl+K (ou Cmd+K no Mac) para abrir a pesquisa global. Encontra páginas, registos (políticas, riscos, documentos, auditorias…), artigos de ajuda e vídeos; ignora acentos e maiúsculas, tolera erros de escrita e mostra primeiro as correspondências exatas, depois as parciais e por fim os assuntos relacionados.',
      },
      {
        heading: 'Suporte',
        text: 'Se encontrar algum problema ou tiver sugestões de melhoria, contacte a nossa equipa de suporte através de suporte@icomply.pt. Respondemos em horário útil, geralmente em menos de 24 horas.',
      },
    ],
    tips: [
      'Use o botão "?" em cada página para obter ajuda específica sobre essa funcionalidade.',
      'A paleta de comandos (Ctrl+K) é a forma mais rápida de navegar na aplicação.',
      'Os relatórios automáticos poupam tempo na comunicação com a gestão.',
    ],
  },
  'ai-assistant': {
    title: 'Assistente de IA',
    description:
      'Faça perguntas sobre a conformidade da sua organização e sobre as normas. O assistente abre ao lado de qualquer página (Ctrl+J).',
    sections: [
      {
        heading: 'O que sabe',
        text: 'Recebe um resumo dos dados da organização (projetos, riscos, tarefas, auditorias e evidências) e o módulo onde está. Só responde com texto: não altera nada.',
      },
      {
        heading: 'Chave de IA própria',
        text: 'Em Definições, Utilização de IA, o administrador pode guardar a chave de API da organização (Anthropic ou OpenAI). O consumo passa a ser faturado na conta do fornecedor e o add-on AI Copilot passa de 99 € para 49 €/mês.',
      },
      {
        heading: 'Saldo de IA',
        text: 'Quando a iComply tem a cobrança de IA ligada, o assistente e as ferramentas de IA gastam de um saldo pré-pago da organização. Os administradores são avisados aos 80 % e aos 95 % e compram mais em Definições, Utilização de IA. Sem saldo, a IA para até haver um pack novo. Com a chave própria não há saldo a gastar.',
      },
    ],
    tips: ['Escreva / para ver os atalhos.', 'Confirme sempre as respostas antes de as usar num documento oficial.'],
  },
};

const TRANSLATIONS: Record<string, Record<string, HelpContent>> = {
  en: helpContentEn, es: helpContentEs, fr: helpContentFr,
};

/** Contextual help in the given language; a missing guide falls back to Portuguese. */
export function getHelpContent(locale: string): Record<string, HelpContent> {
  const translated = TRANSLATIONS[locale];
  return translated ? { ...helpContent, ...translated } : helpContent;
}
