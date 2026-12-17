/**
 * Versions of iComply and what each one brought: the single source for the "Novidades" page (GET /health/releases),
 * the version the app shows and what the assistant answers about it. Newest first.
 *
 * Numbering by calendar: YYYY.MM (a second release in the same month is YYYY.MM.1, .2…).
 * Writing rules: say what the customer can now do, in plain words. Security fixes are mentioned without detail.
 * On every release: add an entry here AND set the same number in frontend/src/lib/releases.ts (a test checks it),
 * AND translate it in release-notes/en.ts, es.ts and fr.ts (release-notes.spec.ts checks it).
 */
export type ChangeKind = 'novo' | 'melhorado' | 'corrigido' | 'seguranca';

export interface Release {
  version: string;
  date: string; // YYYY-MM-DD
  title: string;
  changes: { kind: ChangeKind; items: string[] }[];
}

export const RELEASES: Release[] = [
  {
    version: '2026.12.87',
    date: '2026-12-17',
    title: 'Débito direto recusado: revisão de cobranças',
    changes: [
      {
        kind: 'corrigido',
        items: [
          'Se chegar uma cobrança ligada a uma compra por débito direto que o banco recusou, fica assinalada à nossa equipa para ser revista, mesmo que entretanto tenha feito uma compra nova.',
        ],
      },
    ],
  },
  {
    version: '2026.12.86',
    date: '2026-12-17',
    title: 'Débito direto no fim do mês',
    changes: [
      {
        kind: 'corrigido',
        items: [
          'Ao comprar por débito direto perto do fim do mês, a renovação do dia 1 só é cobrada depois de o banco confirmar o primeiro pagamento. Se o primeiro pagamento for recusado, a renovação não é cobrada.',
        ],
      },
    ],
  },
  {
    version: '2026.12.85',
    date: '2026-12-16',
    title: 'Página de pagamento atualizada',
    changes: [
      {
        kind: 'corrigido',
        items: [
          'Adaptámos a página de pagamento às regras atuais do fornecedor de pagamentos, incluindo a compra a meio do mês com renovação no dia 1.',
        ],
      },
    ],
  },
  {
    version: '2026.12.84',
    date: '2026-12-16',
    title: 'Pedidos de titulares nas quatro línguas',
    changes: [
      {
        kind: 'corrigido',
        items: [
          'No formulário público de pedidos de titulares de dados, os tipos de pedido e as suas descrições passam a aparecer em português, inglês, espanhol ou francês. O email de confirmação é enviado na língua do formulário.',
        ],
      },
    ],
  },
  {
    version: '2026.12.83',
    date: '2026-12-16',
    title: 'IVA certo ao cêntimo',
    changes: [
      {
        kind: 'corrigido',
        items: [
          'O IVA passa a ser calculado linha a linha, como no documento de faturação. O valor mostrado antes de pagar, o valor cobrado e o da fatura são o mesmo, ao cêntimo.',
        ],
      },
    ],
  },
  {
    version: '2026.12.82',
    date: '2026-12-16',
    title: 'Confirmação ao desligar um add-on expirado',
    changes: [
      {
        kind: 'melhorado',
        items: [
          'Na gestão de licenças, desligar um add-on que já expirou passa a explicar o que acontece e a pedir confirmação.',
        ],
      },
    ],
  },
  {
    version: '2026.12.81',
    date: '2026-12-16',
    title: 'Preparação da renovação ao dia 1',
    changes: [
      {
        kind: 'novo',
        items: [
          'Preparámos uma forma mais simples de pagar a subscrição mensal: renovação sempre no dia 1, pagamento só dos dias que faltam ao comprar ou ao juntar um add-on, e cancelamento com uso até ao fim do período pago. Ainda não está ativo e nada muda no que paga hoje.',
        ],
      },
    ],
  },
  {
    version: '2026.12.80',
    date: '2026-12-16',
    title: 'Preparação do saldo pré-pago de IA',
    changes: [
      {
        kind: 'novo',
        items: [
          'Preparámos o saldo pré-pago de IA: quando for ativado, o administrador poderá comprar packs, acompanhar o consumo e ser avisado antes de o saldo acabar. Ainda não está ativo e nada muda no que paga.',
        ],
      },
    ],
  },
  {
    version: '2026.12.79',
    date: '2026-12-16',
    title: 'Validade dos add-ons: avisos e reativação',
    changes: [
      {
        kind: 'melhorado',
        items: [
          'A Faturação mostra a data em que um add-on expirou.',
          'Para voltar a ligar um add-on cuja validade terminou, é preciso escolher uma data nova ou confirmar que fica sem prazo.',
        ],
      },
    ],
  },
  {
    version: '2026.12.78',
    date: '2026-12-16',
    title: 'Validade dos add-ons',
    changes: [
      {
        kind: 'corrigido',
        items: [
          'Um add-on contratado com prazo deixa de estar ativo quando chega o fim da validade. O que já foi criado não se apaga.',
        ],
      },
    ],
  },
  {
    version: '2026.12.77',
    date: '2026-12-16',
    title: 'Mensagens de acesso mais claras',
    changes: [
      {
        kind: 'corrigido',
        items: [
          'Um endereço público escrito com um erro mostra «Esta página não existe», em vez de pedir para iniciar sessão.',
          'Quando o acesso da organização está suspenso, a mensagem diz isso mesmo. As recusas por limite de utilizadores já não são apresentadas como um problema de licença.',
          'Ao designar a equipa do canal de denúncias, o ecrã explica quando falta ativar a autenticação de dois fatores e onde se ativa.',
        ],
      },
    ],
  },
  {
    version: '2026.12.76',
    date: '2026-12-16',
    title: 'Rotulagem de conteúdos de IA',
    changes: [
      {
        kind: 'novo',
        items: [
          'Novo add-on Rotulagem de IA: ajuda a decidir se um conteúdo feito com IA tem de ser assinalado ao abrigo do artigo 50.º do Regulamento de IA, a escolher o rótulo, a aprová-lo e a guardar a evidência.',
          'Inclui uma política de rotulagem, os ícones oficiais da União Europeia e um curso curto para a equipa.',
        ],
      },
    ],
  },
  {
    version: '2026.12.75',
    date: '2026-12-16',
    title: 'Mensagens claras quando uma página não está disponível',
    changes: [
      {
        kind: 'melhorado',
        items: [
          'Quando o seu perfil não pode abrir uma página, a aplicação explica porquê e a quem pedir acesso. Se só uma parte da página não estiver disponível, um aviso no topo diz o motivo.',
          'Um endereço que não existe mostra ligações para o Painel, a Pesquisa e a Ajuda, e quando a sessão expira o ecrã de entrada diz que expirou.',
        ],
      },
    ],
  },
  {
    version: '2026.12.74',
    date: '2026-12-15',
    title: 'Canal de Denúncias: conversa, anexos e verificação de ficheiros',
    changes: [
      {
        kind: 'novo',
        items: [
          'No Canal de Denúncias, quem denuncia e a equipa responsável podem trocar mensagens e anexos no próprio caso, com lembretes dos prazos. Os anexos seguem sem os dados de quem os criou.',
          'Os ficheiros carregados passam por uma verificação antivírus antes de serem guardados.',
        ],
      },
      {
        kind: 'melhorado',
        items: [
          'O conteúdo do Canal de Denúncias fica protegido com cifra, e os administradores da organização veem apenas os números do canal; o caso fica com a equipa nomeada para ele.',
        ],
      },
    ],
  },
  {
    version: '2026.12.73',
    date: '2026-12-15',
    title: 'Menu e painel por perfil',
    changes: [
      {
        kind: 'melhorado',
        items: [
          'O menu mostra agora apenas as páginas que o seu perfil pode abrir, e o painel principal deixa de mostrar zeros onde não há acesso.',
          'O botão «Criar novo» oferece só o que o perfil pode criar, e quem só consulta deixa de o ver. As páginas que o plano da organização não inclui continuam no menu, com cadeado.',
        ],
      },
    ],
  },
  {
    version: '2026.12.72',
    date: '2026-12-14',
    title: 'Formulários em ecrãs baixos e datas do DORA',
    changes: [
      {
        kind: 'corrigido',
        items: [
          'Em ecrãs mais baixos, os formulários em janela deslocam-se por dentro e o botão de gravar fica ao alcance.',
          'Num incidente DORA, a data de resolução já não pode ser anterior à data de deteção, nem ao registar nem ao editar.',
        ],
      },
    ],
  },
  {
    version: '2026.12.71',
    date: '2026-12-14',
    title: 'Registar Risco em portáteis, instalação do iGuard e acertos',
    changes: [
      {
        kind: 'melhorado',
        items: [
          'iGuard: as instruções de instalação do agente e da sonda de rede estão corrigidas, e uma verificação que não foi possível fazer deixa de contar como feita.',
          'Componentes de base da plataforma atualizados, como parte da manutenção de segurança.',
        ],
      },
      {
        kind: 'corrigido',
        items: [
          'Em ecrãs de portátil, as janelas de registar e editar um risco cabem no ecrã e o botão de guardar fica acessível.',
          'O Centro de Formação e a Ajuda passam a indicar «Em breve» nos vídeos que ainda estão a ser preparados, sem botão de reprodução nem duração.',
          'Um pedido de titular ou uma denúncia acabados de chegar abrem logo o respetivo ecrã.',
          'No início de sessão, um email inválido mostra o aviso da aplicação, e o painel deixa de repetir o «+» nas ações rápidas.',
        ],
      },
    ],
  },
  {
    version: '2026.12.70',
    date: '2026-12-14',
    title: 'Órgão de Gestão, prazos NIS2, relatórios por módulo e acertos',
    changes: [
      {
        kind: 'novo',
        items: [
          'As reuniões e decisões do Órgão de Gestão passam a ficar guardadas na plataforma e visíveis aos colegas com acesso. As que estavam só no seu browser podem ser importadas no próprio ecrã.',
        ],
      },
      {
        kind: 'melhorado',
        items: [
          'NIS2: as organizações em Portugal passam a ter os prazos de notificação do Decreto-Lei 125/2025, incluindo a notificação do fim de impacto e o relatório final em dias úteis.',
          'Cada relatório segue os módulos e o plano da organização: o ecrã explica o que não está disponível e os relatórios já gerados mantêm-se.',
          'Em DORA, quem pode escrever corrige a data de deteção de um incidente já registado, e a alteração fica registada.',
        ],
      },
      {
        kind: 'corrigido',
        items: [
          'No RGPD, o aviso das 72 horas de uma violação de dados só desaparece quando a data de notificação fica preenchida.',
          'Nas Aprovações, votar atualiza de imediato as listas e os contadores, e nas Políticas quem só tem leitura deixa de ver as ações de alteração.',
          'Acertos em ecrãs de ITSM, RACI, CAPA, RGPD, Monitorização de Conformidade e Biblioteca de Controlos.',
        ],
      },
    ],
  },
  {
    version: '2026.12.69',
    date: '2026-12-14',
    title: 'Pedidos de titulares, Canal de Denúncias, Trust Center e acesso por plano',
    changes: [
      {
        kind: 'melhorado',
        items: [
          'Os administradores passam a receber um aviso, na aplicação e por email, quando chega um pedido pelo formulário público do RGPD, sem dados de quem o fez.',
        ],
      },
      {
        kind: 'corrigido',
        items: [
          'Quando alguém sai da equipa do Canal de Denúncias ou fica com a conta desativada, os casos dessa pessoa podem passar a outra e a equipa pode ser guardada.',
          'Um pedido de um titular de dados já recebido pode sempre ser lido e tratado, mesmo sem o plano que inclui o RGPD.',
          'A importação Excel respeita o plano: cada tipo precisa do mesmo plano que o ecrã onde esse conteúdo é criado.',
          'O menu mostra um cadeado no que o plano não inclui, e um acesso que tinha expirado volta a abrir quando é dado de novo.',
          'No Trust Center, um acesso dado pela equipa iComply permite publicar a página, e o resumo público mostra o número de auditorias e de fornecedores quando essas secções estão ligadas.',
        ],
      },
    ],
  },
  {
    version: '2026.12.68',
    date: '2026-12-14',
    title: 'Canal de Denúncias: equipa do canal e acesso por caso',
    changes: [
      {
        kind: 'novo',
        items: [
          'O administrador pode designar o responsável pelo cumprimento normativo, o suplente e quem trata as denúncias. A partir daí cada caso é visto só por quem o tem, e o administrador e os restantes ficam com os totais. A primeira designação não se desfaz.',
          'Só pode ser designado quem tem acesso de edição ao Canal de Denúncias e a verificação em dois passos ativa.',
          'Cada caso passa a ter um responsável e até três pessoas de apoio, com motivo na troca, declaração de conflito de interesses e registo de quem o abriu e alterou. Quem é indicado como visado numa denúncia deixa de a ver.',
          'Quem tem o caso vê o nome e os contactos de quem se identificou.',
          'Uma denúncia nova gera aviso na aplicação e por email, só com a referência e o prazo. Sem equipa designada, o aviso vai para os administradores.',
        ],
      },
      {
        kind: 'corrigido',
        items: [
          'O prazo para confirmar a receção aparece agora como 7 dias seguidos, que é o que sempre se contou, e não como 7 dias úteis.',
        ],
      },
    ],
  },
  {
    version: '2026.12.67',
    date: '2026-12-09',
    title: 'Trust Center: add-on, resumo dos riscos e mais perfis a configurar',
    changes: [
      {
        kind: 'melhorado',
        items: [
          'O Trust Center passa a ser o add-on de 29 €/mês ou 290 €/ano (sem IVA), incluído no plano Enterprise. Sem o add-on, ou com a licença suspensa ou cancelada, a página pública não fica visível; as definições mantêm-se.',
          'CISO, Gestor Compliance e Consultor passam a poder abrir e alterar as definições do Trust Center.',
          'As duas apresentações da página pública mostram «Controlos implementados»; a secção Riscos, quando ligada, mostra os totais por nível e por estado, sem identificar nenhum risco.',
          'Se a página pública não carregar, diz o que se passa e tem o botão «Tentar novamente».',
        ],
      },
      {
        kind: 'corrigido',
        items: [
          'Ao guardar as definições aparece a confirmação ou o erro.',
          'O endereço público só aparece depois de a página estar publicada, e o texto de página oculta diz que ninguém a consegue ver.',
          'Na página pública, o setor da organização aparece por extenso, no idioma de quem a consulta, em vez do código interno.',
        ],
      },
    ],
  },
  {
    version: '2026.12.66',
    date: '2026-12-09',
    title: 'O plano e os módulos contratados valem em todo o lado',
    changes: [
      {
        kind: 'novo',
        items: [
          'O menu, os ecrãs e o servidor passam a seguir a mesma regra: o que o plano, os módulos extra e os add-ons incluem abre; o resto aparece com cadeado e indica o plano necessário.',
        ],
      },
      {
        kind: 'melhorado',
        items: [
          'Políticas e RGPD passam a fazer parte do plano Professional, e o Canal de Denúncias e o Trust Center do plano Enterprise (ou do respetivo módulo). Quem já usava Políticas, RGPD ou o Canal de Denúncias mantém o acesso.',
          'Uma denúncia recebida pode sempre ser lida e tratada, mesmo sem o plano que inclui o Canal de Denúncias.',
          'A equipa iComply pode abrir uma funcionalidade a uma organização por exceção, com ou sem data de fim.',
          'A faturação fica reservada a quem administra a organização: os restantes utilizadores deixam de a ver na pesquisa e nos avisos, que passam a indicar que falem com o administrador.',
        ],
      },
      {
        kind: 'corrigido',
        items: [
          'O menu deixa de bloquear módulos e add-ons comprados à parte.',
          'O Assistente de IA abre a quem tem o módulo ou o add-on AI Copilot.',
        ],
      },
    ],
  },
  {
    version: '2026.12.65',
    date: '2026-12-07',
    title: 'Melhorias no início e no fim de sessão',
    changes: [
      {
        kind: 'melhorado',
        items: [
          'Ao terminar a sessão ou entrar com outra conta, a aplicação volta a carregar os dados de raiz.',
        ],
      },
    ],
  },
  {
    version: '2026.12.64',
    date: '2026-12-07',
    title: 'Automações que correm sozinhas, contas mais protegidas e um menu único',
    changes: [
      {
        kind: 'novo',
        items: [
          'As automações passam a correr sozinhas: escolha quando atuam e o que fazem, ative a regra e acompanhe no histórico tudo o que foi feito. As regras que já tinha ficam à espera da sua ativação.',
          'Há códigos de recuperação para a autenticação de dois fatores e um link para definir uma palavra-passe nova, para ser mais difícil ficar sem acesso.',
          'Pode gerar uma ligação nova, desativar e dar validade às ligações públicas de formulários, questionários de fornecedores e acessos de auditor.',
          'Nos controlos unificados pode indicar a data da próxima revisão, e as políticas ganham a categoria Finanças.',
        ],
      },
      {
        kind: 'melhorado',
        items: [
          'Fica um único menu, o das áreas, com as páginas, os favoritos, as recentes e a ordem à sua escolha.',
          'Os ícones das áreas de governação são os mesmos na aplicação e no site.',
          'O número de utilizadores incluído no plano passa a estar à vista e é respeitado nos convites e nas reativações.',
          'O assistente (Ctrl+J) fica disponível para todos os utilizadores da organização.',
        ],
      },
      {
        kind: 'corrigido',
        items: [
          'Alterar o título ou o texto de uma política aprovada volta a exigir aprovação, e o ecrã avisa antes de gravar.',
          'Um risco só pode ser fechado depois de concluído o tratamento, e aceitar um risco exige uma justificação.',
          'No SOC 2, um critério parcial conta meio e os não aplicáveis ficam fora da pontuação.',
          'Quando não é possível gravar, os ecrãs explicam o motivo e mantêm o que escreveu, e deixam de poder surgir referências ou números de versão repetidos.',
        ],
      },
      {
        kind: 'seguranca',
        items: [
          'Reforçámos a proteção das contas e dos dados: quando os dados de acesso mudam, as outras sessões terminam de imediato.',
          'Só quem gere as ligações públicas as consegue ver.',
        ],
      },
    ],
  },
  {
    version: '2026.12.63',
    date: '2026-12-07',
    title: 'Pedidos de documentação, DORA, painel, iGuard e definições',
    changes: [
      {
        kind: 'novo',
        items: [
          'Nas Auditorias, “Solicitar documentação adicional” e “Solicitar evidência” enviam um email à pessoa indicada e o pedido fica registado na auditoria, com o resultado do envio.',
          'Quem tem o perfil de técnico de TI passa a escalar incidentes para o DORA. No DORA continua só a consultar.',
        ],
      },
      {
        kind: 'melhorado',
        items: [
          'O painel principal e o Compliance Monitor mostram a pontuação DORA, igual à do ecrã DORA, e a DORA passa a contar para a maturidade global. Sem testes de resiliência continua “Sem dados”.',
          'As ações rápidas do painel abrem logo o formulário de novo risco, auditoria, CAPA ou evidência, e quem só consulta um módulo deixa de ver o respetivo atalho de criação.',
          'O menu com o seu nome e os separadores das Definições mostram apenas as definições a que tem acesso.',
        ],
      },
      {
        kind: 'corrigido',
        items: [
          'No painel, o número de riscos críticos conta apenas os riscos em aberto.',
          'Em DORA, o cartão “Testes Planeados” conta todos os testes; antes mostrava no máximo 5.',
          'No iGuard, a lista indica o utilizador de cada dispositivo e a data do último reporte, e os dispositivos revogados ou que nunca reportaram deixam de contar na distribuição por pontuação.',
          'Nos pedidos de titulares (RGPD), um prazo prorrogado mantém-se mesmo que o campo seja apagado.',
        ],
      },
    ],
  },
  {
    version: '2026.12.62',
    date: '2026-12-07',
    title: 'Notificações, DORA, Governação, add-ons e reforços de acesso',
    changes: [
      {
        kind: 'novo',
        items: [
          'O envio de notificações passa a respeitar as preferências de cada pessoa: canal, tipos e frequência (imediata, resumo diário ou semanal).',
          'Na Monitorização Regulatória, o arquivo de uma entrada fica guardado para toda a organização.',
        ],
      },
      {
        kind: 'melhorado',
        items: [
          'A pontuação DORA passa a descontar apenas os incidentes major ainda abertos ou em investigação; os resolvidos e fechados deixam de a baixar.',
          'Em telemóvel e tablet, as páginas de Evidências, Portal de Auditoria, Definições e Faturação deixam de ficar cortadas.',
          'Eliminar um prestador do registo DORA ou um webhook passa a pedir confirmação.',
          'Entrar com verificação em dois passos conta como uma só tentativa, e o ecrã de Segurança explica porque recusou um código.',
        ],
      },
      {
        kind: 'corrigido',
        items: [
          'Em DORA, os perfis só de leitura abrem incidentes, testes e prestadores com Ver, sem botões que o sistema recusaria.',
          'Na Biblioteca e na Matriz de controlos, uma falha de carregamento deixa de parecer uma lista sem controlos e pode repetir o pedido.',
          'O convite ao auditor, o pedido público de direitos RGPD e o questionário a fornecedores só indicam que o email foi enviado quando saiu.',
          'Quem não tem permissão de auditorias passa a ver o ecrã de acesso restrito no Portal de Auditoria, em vez de uma lista vazia.',
          'Nos pedidos RGPD e nos fornecedores, os campos e as datas que apagar ficam guardados, e o contador de pedidos RGPD volta a aparecer.',
          'Os avisos de vulnerabilidades e de monitorização abrem a respetiva lista, e os filtros ISO 27001 e SOC 2 da monitorização, que nunca encontravam nada, foram retirados.',
          'Só um rascunho de política pode ser enviado para revisão, e um rascunho fica sem aprovador.',
          'O ecrã e a ajuda passam a indicar que o início de sessão único (SSO) ainda não está disponível.',
          'A página de resumo do Trust Center reflete as alterações de imediato, incluindo quando é retirado de público.',
        ],
      },
      {
        kind: 'seguranca',
        items: [
          'Cada código de verificação em dois passos serve uma única vez.',
          'A documentação técnica da API passa a pedir sessão iniciada, e cada perfil recebe apenas os dados de licença e de projetos de que precisa.',
          'Reforços de privacidade no Canal de Denúncias.',
        ],
      },
    ],
  },
  {
    version: '2026.12.61',
    date: '2026-12-05',
    title: 'ISO 27701: registos guardados na plataforma',
    changes: [
      {
        kind: 'novo',
        items: [
          'Na ISO 27701, as transferências internacionais e os sub-processadores passam a ficar guardados na plataforma, visíveis a quem tem acesso na organização.',
          'Os registos antigos guardados apenas num browser podem ser importados, depois de confirmar a organização, sem os apagar e sem os duplicar.',
        ],
      },
      {
        kind: 'melhorado',
        items: [
          'Nestes registos, eliminar pede confirmação, as falhas ao guardar ou carregar mostram uma mensagem e quem só tem leitura não vê os botões de alteração.',
        ],
      },
    ],
  },
  {
    version: '2026.12.60',
    date: '2026-12-05',
    title: 'Fornecedores para quem só tem leitura',
    changes: [
      {
        kind: 'corrigido',
        items: [
          'Em Fornecedores, quem só tem leitura deixa também de ver o envio de questionários, a alteração de modelos, a aplicação da pontuação e a criação da primeira avaliação.',
        ],
      },
    ],
  },
  {
    version: '2026.12.59',
    date: '2026-12-05',
    title: 'Acertos para quem só tem leitura, contadores e RACI',
    changes: [
      {
        kind: 'corrigido',
        items: [
          'Quem só tem leitura deixa de ver botões que não pode usar em Evidências, Gestão de Serviços de TI e Fornecedores.',
          'Os contadores das Evidências mostram o total por estado, mesmo com a lista filtrada, e o resumo da matriz RACI conta todos os tipos de registo.',
          'Em DORA, a data de deteção de um incidente já registado aparece apenas para consulta, e as reuniões do Órgão de Gestão mantêm a hora ao voltar a guardar.',
          'No menu, a lista Recente segue o idioma escolhido, e um pedido do auditor sem assunto é recusado com uma mensagem clara.',
        ],
      },
    ],
  },
  {
    version: '2026.12.58',
    date: '2026-12-05',
    title: 'Horas dos incidentes e nomes na matriz RACI',
    changes: [
      {
        kind: 'corrigido',
        items: [
          'Em DORA, NIS2 e nas formações do Canal de Denúncias, a hora escrita no formulário é a que fica registada, também no horário de verão.',
          'Na matriz RACI e em O meu papel, cada registo aparece pelo nome em vez de um código.',
        ],
      },
    ],
  },
  {
    version: '2026.12.57',
    date: '2026-12-05',
    title: 'Aprovações, matriz RACI, perfis e denúncias',
    changes: [
      {
        kind: 'melhorado',
        items: [
          'Já é possível pedir aprovações e atribuir papéis RACI a partir dos próprios registos, como riscos, políticas, projetos, auditorias e ações corretivas, e o separador O meu papel mostra as atribuições.',
        ],
      },
      {
        kind: 'corrigido',
        items: [
          'No Canal de Denúncias, a evolução dos últimos meses mostra também os meses do ano anterior.',
          'Criar um perfil próprio com um nome já usado explica o motivo, e um perfil com um nível de permissão inválido deixa de impedir o ecrã de abrir.',
        ],
      },
    ],
  },
  {
    version: '2026.12.56',
    date: '2026-12-05',
    title: 'Perfis, NIS2, DORA, políticas e RGPD',
    changes: [
      {
        kind: 'corrigido',
        items: [
          'Já é possível alterar um perfil próprio, e as preferências de notificação ficam guardadas na sua conta.',
          'Em DORA, registar um incidente ou um teste guarda todos os campos do formulário, e um campo opcional pode ser limpo.',
          'Em NIS2, as notificações registam-se por ordem, uma vez cada e com confirmação, e os atrasos contam só o que falta enviar.',
          'Alterar o texto de uma política aprovada ou em revisão devolve-a a rascunho, com aviso, e quem só tem leitura pode confirmar que a leu.',
          'No RGPD, a violação de dados tem as datas de notificação e a referência da autoridade, o pedido de um titular tem data de receção, e as horas deixam de se deslocar ao voltar a guardar.',
          'Reabrir uma auditoria ou uma ação corretiva retira a data de conclusão.',
        ],
      },
    ],
  },
  {
    version: '2026.12.55',
    date: '2026-12-05',
    title: 'Utilização de IA, tarefas, Governação e módulos',
    changes: [
      {
        kind: 'corrigido',
        items: [
          'A página Utilização de IA passa a mostrar os pedidos feitos e os tokens consumidos, por funcionalidade, a contar desta versão.',
          'Uma funcionalidade que esteja desligada deixa de aparecer no menu, e a sua página indica que está indisponível.',
          'Nas Tarefas é possível escolher o responsável e reatribuir várias de uma vez, e o cronómetro, as entradas de tempo e os totais voltam a aparecer.',
          'O responsável em CIS é gravado, os requisitos TISAX mostram o título, os tempos dos testes de continuidade são gravados corretamente e os cartões de Integrações abrem uma integração nova.',
          'A análise de lacunas deixa de indicar que não há lacunas quando ainda não há controlos ou os dados não carregam.',
          'O Horizonte Regulatório mostra todas as obrigações, com as de impacto crítico primeiro, e avisa quando uma alteração de estado não é gravada.',
        ],
      },
      {
        kind: 'melhorado',
        items: [
          'Na Biblioteca de Controlos já é possível selecionar controlos um a um.',
        ],
      },
    ],
  },
  {
    version: '2026.12.54',
    date: '2026-12-05',
    title: 'Auditorias, Recursos Humanos, Notificações, importação Excel e sessões',
    changes: [
      {
        kind: 'corrigido',
        items: [
          'Em Auditorias, a checklist exportada passa a dizer o mesmo que o ecrã e o PDF exportado tem a data do dia.',
          'Nas ações corretivas (CAPA) é possível escolher o responsável e a constatação, e quem só tem leitura consulta sem alterar.',
          'No Portal de Auditoria, os pedidos de documentação passam a preparar um email no seu programa de correio, em vez de indicarem um envio que não acontecia, e os pedidos do auditor podem ser lidos e respondidos.',
          'Em Recursos Humanos, o botão de novo contrato abre o formulário e a formação guarda colaborador, estado, conclusão, validade e certificado.',
          'A página de Notificações volta a mostrar as notificações, com separadores por assunto e «Carregar mais».',
          'No Canal de Denúncias, o relatório anual e a tendência mensal voltam a carregar.',
          'Na importação Excel, os modelos descarregam, e o histórico mostra cada importação com o estado e o número de linhas.',
          'Abrir pelo endereço uma página de um plano superior passa a mostrar o aviso do plano, como já acontecia no menu.',
        ],
      },
      {
        kind: 'seguranca',
        items: [
          'Com «Lembrar-me», a sessão dura os 30 dias indicados no ecrã. Sair e mudar a palavra-passe encerram a renovação das sessões.',
          'Reforçada a proteção das credenciais das integrações, dos emails e das áreas reservadas a quem gere a plataforma.',
        ],
      },
    ],
  },
  {
    version: '2026.12.53',
    date: '2026-12-05',
    title: 'Acessos de auditores, chaves de integrações e código de dois fatores',
    changes: [
      {
        kind: 'seguranca',
        items: [
          'No Portal de Auditoria, as ligações de acesso dos auditores passam a estar disponíveis apenas a quem pode gerir Auditorias.',
          'Reforçada a proteção das chaves das integrações de evidências.',
          'O código de dois fatores passa a aceitar uma pequena diferença de relógio entre o telemóvel e o servidor.',
        ],
      },
    ],
  },
  {
    version: '2026.12.52',
    date: '2026-12-05',
    title: 'Repor e alterar a palavra-passe',
    changes: [
      {
        kind: 'corrigido',
        items: [
          'A reposição da palavra-passe pela ligação recebida por email volta a funcionar, e a página indica o que falta quando um campo está vazio, é curto ou não coincide.',
          'Alterar a própria palavra-passe volta a funcionar em todas as contas.',
          'A página Definições > Segurança passa a estar disponível a todos os utilizadores, para mudarem a palavra-passe e a autenticação de dois fatores.',
        ],
      },
    ],
  },
  {
    version: '2026.12.51',
    date: '2026-12-05',
    title: 'Contagem por referencial corrigida',
    changes: [
      {
        kind: 'corrigido',
        items: [
          'A matriz de cobertura e a análise de lacunas passam a contar controlos: um controlo com várias cláusulas do mesmo referencial conta uma só vez.',
          'Em cada lacuna, o número de exposição regulatória indica agora quantos referenciais são afetados.',
          'A matriz por categoria dos Controlos Unificados usa a mesma contagem.',
        ],
      },
    ],
  },
  {
    version: '2026.12.50',
    date: '2026-12-05',
    title: 'Código de dois fatores ao iniciar sessão',
    changes: [
      {
        kind: 'seguranca',
        items: [
          'Com a autenticação de dois fatores ativa, ao iniciar sessão passa a ser pedido o código da aplicação de autenticação.',
          'Quem perder a aplicação de autenticação pode pedir ao Administrador que reponha a autenticação de dois fatores em Utilizadores.',
        ],
      },
    ],
  },
  {
    version: '2026.12.49',
    date: '2026-12-05',
    title: 'Reforço de segurança nos acessos',
    changes: [
      {
        kind: 'seguranca',
        items: [
          'Reforçámos a separação entre organizações e o controlo de acessos em várias áreas.',
          'Integrações de evidências: os segredos guardados deixam de ser mostrados; ao editar, deixar o campo como está mantém o valor.',
          'Suspender um utilizador anula os convites e as ligações de redefinição de palavra-passe pendentes.',
        ],
      },
    ],
  },
  {
    version: '2026.12.48',
    date: '2026-12-05',
    title: 'Reforço de segurança',
    changes: [
      {
        kind: 'seguranca',
        items: [
          'Reforçámos a verificação dos dados enviados ao guardar registos.',
        ],
      },
    ],
  },
  {
    version: '2026.12.47',
    date: '2026-12-05',
    title: 'Evidências em lote, ajuda e pesquisa',
    changes: [
      {
        kind: 'corrigido',
        items: [
          'Evidências: aprovar ou rejeitar várias de uma vez volta a funcionar, e o ecrã avisa quando não for possível.',
          'Ajuda: o cartão «Convida a tua equipa» abre a página de utilizadores.',
          'Pesquisa: «cobertura de controlos» abre o mapa de frameworks.',
        ],
      },
    ],
  },
  {
    version: '2026.12.46',
    date: '2026-12-05',
    title: 'DORA: sem registos, sem pontuação',
    changes: [
      {
        kind: 'corrigido',
        items: [
          'Sem testes de resiliência registados, o ecrã DORA deixa de mostrar uma pontuação e um nível: passa a indicar «Sem dados».',
          'Sem incidentes nem testes registados, o risco TIC indica «Sem dados» em vez de «Baixo».',
          'Os cinco pilares DORA deixam de aparecer com marcas de concluído, que eram iguais para todas as organizações.',
        ],
      },
    ],
  },
  {
    version: '2026.12.45',
    date: '2026-12-04',
    title: 'Regulamento de IA sem entradas repetidas',
    changes: [
      {
        kind: 'corrigido',
        items: [
          'A análise de lacunas deixa de mostrar o Regulamento de IA duas vezes: os controlos ficam todos sob a mesma designação, também os que já tinham sido importados do catálogo.',
          'A matriz de cobertura passa a incluir o controlo de avaliação de impacto sobre a proteção de dados no Regulamento de IA.',
          'Na biblioteca de controlos, a etiqueta do Regulamento de IA volta a ter a sua cor.',
        ],
      },
    ],
  },
  {
    version: '2026.12.44',
    date: '2026-12-04',
    title: 'Evidências e pedidos do auditor',
    changes: [
      {
        kind: 'corrigido',
        items: ['Portal do auditor: um acesso fora da validade já não aceita novos pedidos.'],
      },
      {
        kind: 'seguranca',
        items: ['Reforço das verificações ao carregar evidências.'],
      },
    ],
  },
  {
    version: '2026.12.42',
    date: '2026-12-04',
    title: 'Contagem de incidentes críticos corrigida',
    changes: [
      {
        kind: 'corrigido',
        items: [
          'O painel principal passa a contar os incidentes de TI em aberto com prioridade P1 (crítica).',
          'Um incidente NIS2 com o relatório final enviado deixa de contar como em aberto.',
          'O cartão «Incidentes Críticos» abre agora a lista de incidentes, também no RGPD e na NIS2.',
        ],
      },
    ],
  },
  {
    version: '2026.12.41',
    date: '2026-12-04',
    title: 'Ficheiros com acentos no nome',
    changes: [
      {
        kind: 'corrigido',
        items: [
          'Carregar um ficheiro com acentos no nome deixa de dar erro: evidências, anexos de suporte e anexos de políticas.',
          'Os relatórios «Lacunas de Evidência» e «Relatório de Auditoria» voltam a ser gerados.',
        ],
      },
    ],
  },
  {
    version: '2026.12.40',
    date: '2026-12-04',
    title: 'Atualizações regulatórias das fontes oficiais',
    changes: [
      {
        kind: 'novo',
        items: [
          'Com o add-on Regulatory Monitoring, a iComply recolhe três vezes por dia as publicações de fontes oficiais de Portugal e da União Europeia e, se as escolher, de Espanha, França, Reino Unido, Itália e da OCDE.',
          'Escolha os temas e as fontes que a organização segue e receba, se quiser, um alerta diário por email e na aplicação.',
          'Transforme uma publicação numa alteração registada ou numa tarefa com responsável e prazo.',
        ],
      },
      {
        kind: 'melhorado',
        items: [
          'A marcação de lido passa a ser de cada organização.',
          'O botão que carregava exemplos foi retirado. Os exemplos já carregados continuam visíveis a quem não tem o add-on, identificados como «Exemplo».',
        ],
      },
    ],
  },
  {
    version: '2026.12.38',
    date: '2026-12-04',
    title: 'Descarga de evidências e anexos',
    changes: [
      {
        kind: 'novo',
        items: ['No ecrã Evidências, cada ficheiro pode ser descarregado.'],
      },
      {
        kind: 'corrigido',
        items: [
          'Portal do auditor: a descarga das evidências passa a funcionar.',
          'Os anexos dos pedidos de suporte voltam a poder ser descarregados.',
          'Os nomes de ficheiros com acentos ficam como foram carregados.',
        ],
      },
      {
        kind: 'seguranca',
        items: ['Reforço da proteção no acesso aos ficheiros guardados.'],
      },
    ],
  },
  {
    version: '2026.12.37',
    date: '2026-12-04',
    title: 'Escalar incidentes de TI para o DORA',
    changes: [
      {
        kind: 'novo',
        items: [
          'ITSM: cada incidente tem o botão «Escalar para DORA», para quem pode escrever nos módulos ITSM e DORA.',
          'O incidente DORA recebe a severidade pela prioridade (P1 e P2: Major; P3: Significativo; P4: Menor), uma categoria inicial e o sistema afetado. Confirme-os no módulo DORA.',
          'A lista mostra os incidentes já escalados e o mesmo incidente não é escalado duas vezes.',
        ],
      },
      {
        kind: 'corrigido',
        items: ['API: a escalada de um incidente de TI para o registo de incidentes DORA deixa de falhar.'],
      },
    ],
  },
  {
    version: '2026.12.36',
    date: '2026-12-04',
    title: 'As auditorias voltam a aparecer',
    changes: [
      {
        kind: 'corrigido',
        items: [
          'A página de Auditorias mostrava zero registos: voltam a aparecer a lista, os contadores e o filtro por estado.',
          'O separador Findings volta a listar as constatações registadas.',
          'As próximas auditorias mostram apenas as planeadas ou em curso nos 90 dias seguintes, começando pela mais próxima.',
          'Já é possível registar uma constatação sem preencher a descrição.',
        ],
      },
    ],
  },
  {
    version: '2026.12.35',
    date: '2026-12-04',
    title: 'Novos relatórios, quatro idiomas e Board Pack em PDF',
    changes: [
      {
        kind: 'novo',
        items: [
          'Novos relatórios: estado por norma e declaração de aplicabilidade, fornecedores, políticas e aceitações, RGPD e incidentes (NIS2, DORA e operação de TI).',
          'Os ficheiros PDF, Excel e JSON saem em português, inglês, espanhol ou francês, à sua escolha.',
          'O Board Pack tem PDF próprio. Ao pedir a aprovação o conteúdo fica fixado e os signatários com conta são avisados por email, quando o envio está configurado; pode reenviar ou retirar o pedido.',
          'Add-on Advanced Reporting (59 €/mês): painel executivo, auditorias, constatações e CAPA consolidados, relatórios à medida, evolução face ao período anterior e ficheiro em anexo nos envios agendados.',
        ],
      },
      {
        kind: 'melhorado',
        items: [
          'Atrasos, datas de fecho e ações corretivas contam-se da mesma forma em todos os relatórios.',
          'O relatório de uma auditoria mostra a evidência, os prazos em atraso e o que foi feito em cada ação.',
          'Cada pessoa gera e vê os relatórios dos módulos a que tem acesso.',
        ],
      },
      {
        kind: 'corrigido',
        items: [
          'O prazo do relatório final NIS2 passa a ser de um mês após a notificação.',
          'Os filtros que não se aplicam a um relatório são ignorados, com essa indicação no ficheiro.',
        ],
      },
    ],
  },
  {
    version: '2026.12.34',
    date: '2026-12-04',
    title: 'Correção de textos sem esperar por uma nova versão',
    changes: [
      {
        kind: 'melhorado',
        items: [
          'A equipa do iComply passa a poder corrigir um texto da aplicação, em qualquer idioma, sem publicar uma versão nova.',
          'O ecrã «Traduções» deixa de aparecer no menu das organizações clientes, onde as alterações não tinham efeito.',
        ],
      },
      {
        kind: 'seguranca',
        items: ['Reforçado o controlo de quem pode alterar os textos da aplicação.'],
      },
    ],
  },
  {
    version: '2026.12.33',
    date: '2026-12-04',
    title: 'Receção de dados no iGuard',
    changes: [
      {
        kind: 'corrigido',
        items: [
          'Os dados enviados ao iGuard com o token de uma sonda de rede ou de um dispositivo passam a ser aceites; antes eram sempre recusados.',
          'iGuard, Estatísticas: as percentagens das verificações deixam de poder aparecer acima dos 100%.',
        ],
      },
      {
        kind: 'seguranca',
        items: ['O token de uma sonda de rede passa a ser mostrado só a quem pode gerir o iGuard, e os dados recebidos são verificados com mais rigor.'],
      },
    ],
  },
  {
    version: '2026.12.32',
    date: '2026-12-04',
    title: 'Respostas dos formulários consultáveis na aplicação',
    changes: [
      {
        kind: 'novo',
        items: [
          'Em «Formulários de Recolha», «Ver respostas» mostra cada resposta com as perguntas, o nome, o email e a data, 20 por página.',
        ],
      },
      {
        kind: 'corrigido',
        items: [
          'Foi retirado o tipo de campo «ficheiro», que registava o nome sem enviar o ficheiro. Os formulários que o tinham deixam de fazer essa pergunta.',
          'Nas perguntas de escolha (lista, escolha única e caixas de seleção) já é possível escrever várias opções.',
        ],
      },
      {
        kind: 'seguranca',
        items: ['Só quem gere os formulários pode consultar as respostas.'],
      },
    ],
  },
  {
    version: '2026.12.31',
    date: '2026-12-04',
    title: 'Canal de denúncias e formulários abertos a quem não tem conta',
    changes: [
      {
        kind: 'corrigido',
        items: [
          'Quem não tem conta volta a poder submeter uma denúncia, consultar o estado dela e responder a um formulário partilhado por ligação.',
          '«Copiar link público» passa a copiar a ligação do canal da sua organização. Se divulgou uma ligação copiada antes, substitua-a.',
          'Uma denúncia que não fique registada deixa de ser dada como recebida.',
          'As respostas aos formulários são verificadas: campos obrigatórios e opções previstas.',
        ],
      },
      {
        kind: 'seguranca',
        items: ['Reforço da privacidade de quem denuncia, também nos novos códigos de referência, que deixam de ser sequenciais.'],
      },
    ],
  },
  {
    version: '2026.12.30',
    date: '2026-12-04',
    title: 'Centro de Confiança público: só os dados da sua organização',
    changes: [
      {
        kind: 'corrigido',
        items: [
          'A página pública abre para quem não tem sessão iniciada e mostra os dados da sua organização, em vez de um exemplo ou de um aviso de indisponibilidade. Se o tem ativado, confirme nas definições o que está visível',
          'Os controlos implementados passam a ser os que estão registados. Sem controlos registados, o número não é mostrado',
          'Uma auditoria concluída deixa de ser apresentada como «aprovada»',
          'As auditorias realizadas contam só as concluídas e os fornecedores avaliados só os que têm avaliação',
          'Se os dados não puderem ser carregados, a página diz isso mesmo, em vez de mostrar uma organização de exemplo',
        ],
      },
      {
        kind: 'seguranca',
        items: ['O que a organização escolhe não mostrar deixa de ser enviado à página pública'],
      },
    ],
  },
  {
    version: '2026.12.29',
    date: '2026-12-04',
    title: 'O painel principal mostra apenas dados da sua organização',
    changes: [
      {
        kind: 'corrigido',
        items: [
          'Sem histórico registado, a evolução da conformidade indica isso mesmo, em vez de desenhar uma curva de exemplo.',
          'Auditorias, ações corretivas, riscos críticos, prazos e cobertura por norma passam a refletir o que está registado.',
          'Os incidentes críticos em aberto passam a ser contados (RGPD, NIS2, DORA e ITSM).',
        ],
      },
    ],
  },
  {
    version: '2026.12.28',
    date: '2026-12-04',
    title: 'Relatórios mais completos e descarga corrigida',
    changes: [
      {
        kind: 'novo',
        items: [
          'Em Relatórios, filtre por projeto, norma e período: vale para os indicadores no ecrã e para os ficheiros que gerar.',
          'Mapa de calor dos riscos em aberto, gráficos de riscos, tarefas e evidências e progresso dos projetos.',
          'Nos relatórios agendados pode gerar na hora e escolher projeto e norma; no histórico pode filtrar por tipo e apagar.',
        ],
      },
      {
        kind: 'melhorado',
        items: [
          'Os ficheiros trazem resumo executivo, pontos que pedem atenção e detalhe, com o nome a começar pela data. Os documentos são escritos em português.',
          'Em Board Reports, cada signatário assina o board pack na própria aplicação.',
        ],
      },
      {
        kind: 'corrigido',
        items: [
          'Descarregar um relatório deixa de dar erro de rede, também a partir da página de uma auditoria.',
          'Os agendamentos diários passam a correr todos os dias.',
          'Board Reports deixa de mostrar valores de exemplo; o separador de evolução da pontuação saiu, por não haver histórico real.',
        ],
      },
    ],
  },
  {
    version: '2026.12.27',
    date: '2026-12-04',
    title: 'Leitura dos ecrãs de Governação',
    changes: [
      {
        kind: 'corrigido',
        items: ['Governação: a análise de lacunas, a matriz de cobertura e o horizonte regulatório voltam a ler-se bem'],
      },
    ],
  },
  {
    version: '2026.12.26',
    date: '2026-12-04',
    title: 'Ecrãs em português, inglês, espanhol e francês',
    changes: [
      {
        kind: 'melhorado',
        items: [
          'Menus, ecrãs, ajuda, documentação, pesquisa e páginas públicas seguem o idioma escolhido.',
          'As Novidades e as mensagens de erro chegam no mesmo idioma, e as datas seguem o formato de cada um.',
        ],
      },
      {
        kind: 'corrigido',
        items: ['Títulos do menu que apareciam em inglês na versão portuguesa.'],
      },
    ],
  },
  {
    version: '2026.12.25',
    date: '2026-12-03',
    title: 'Impacto nos direitos fundamentais (artigo 27.º do Regulamento de IA)',
    changes: [
      {
        kind: 'novo',
        items: [
          'Add-on FRIA Engine: questionário guiado pelos seis elementos do artigo 27.º, com a indicação de quando a avaliação é exigida.',
          'Ligação ao sistema do inventário de IA e à DPIA, direitos fundamentais afetados, riscos antes e depois das medidas, supervisão humana e mecanismo de queixas.',
          'Aprovação com cada versão guardada, revisão com o motivo da alteração, registo da notificação à autoridade e alerta antes da data de revisão.',
          'Documento em PDF de cada versão. O registado continua visível e pode ser descarregado sem o add-on.',
        ],
      },
    ],
  },
  {
    version: '2026.12.24',
    date: '2026-12-03',
    title: 'Lacunas, SoA completo e leitura da biblioteca de controlos',
    changes: [
      {
        kind: 'corrigido',
        items: [
          'Controlos unificados: os controlos marcados como «Lacuna» passam a aparecer na análise de lacunas, e em primeiro lugar',
          'Declaração de Aplicabilidade: quando só existiam alguns controlos do catálogo, os restantes passam a ser acrescentados, sem alterar os que lá estavam',
          'Governação: a biblioteca de controlos volta a ler-se bem',
          'Governação: na matriz de cobertura, um controlo «Verificado» deixa de aparecer como lacuna',
        ],
      },
    ],
  },
  {
    version: '2026.12.23',
    date: '2026-12-03',
    title: 'A sessão passa a valer em todos os separadores',
    changes: [
      {
        kind: 'corrigido',
        items: [
          'Sem «Lembrar-me», abrir a aplicação noutro separador do mesmo navegador já não pede novo início de sessão. A sessão dura enquanto o navegador estiver aberto; se o navegador restaurar a sessão anterior ao reabrir, pode manter-se',
          'Terminar sessão num separador termina-a também nos outros',
        ],
      },
    ],
  },
  {
    version: '2026.12.22',
    date: '2026-12-03',
    title: 'Vulnerabilidades: registo, prazos e prova do tratamento',
    changes: [
      {
        kind: 'novo',
        items: [
          'Add-on Vulnerability Tracking: registe vulnerabilidades com gravidade (CVSS), ativo afetado, responsável e estado, e veja o que está fora de prazo.',
          'Prazos de correção por gravidade, que a organização define, com um resumo diário de alertas a quem é responsável.',
          'Importação do CSV de ferramentas de análise, com pré-visualização; uma importação seguinte não duplica e reabre o que voltou a aparecer.',
          'Ligação a riscos e a evidências, histórico do tratamento, exportação em CSV e relatório em PDF para o auditor.',
        ],
      },
    ],
  },
  {
    version: '2026.12.21',
    date: '2026-12-03',
    title: 'Preço do add-on Evidência Assinada',
    changes: [
      { kind: 'melhorado', items: ['Add-on Evidência Assinada: 49 € por mês ou 490 € por ano, sem IVA.'] },
    ],
  },
  {
    version: '2026.12.20',
    date: '2026-12-03',
    title: 'Aceitação assinada da política de IA e de outras políticas',
    changes: [
      {
        kind: 'novo',
        items: [
          'Add-on Evidência Assinada: a partir de uma política aprovada, pede-se a assinatura a quem tem conta e a quem não tem (por ligação pessoal enviada por email), com prazo opcional.',
          'Cada pedido guarda uma cópia fixa do texto e dos anexos. Cada assinatura tem comprovativo em PDF, e a organização vê quem assinou, quem falta e se algum registo foi alterado.',
          'Na política de IA, as assinaturas aparecem como evidência nos controlos 5.2, 7.3, A.2.2 e A.2.4 da ISO/IEC 42001.',
          'Nova página Assinaturas, onde cada pessoa lê e assina o que lhe foi pedido. Assinar e consultar o que já foi recolhido não depende do add-on. É uma assinatura eletrónica simples.',
        ],
      },
    ],
  },
  {
    version: '2026.12.19',
    date: '2026-12-03',
    title: 'Datas de TI e estados dos controlos',
    changes: [
      {
        kind: 'corrigido',
        items: [
          'TI: os indicadores de alterações, incidentes e problemas em aberto deixam de mostrar sempre zero',
          'TI: é possível registar uma alteração com risco crítico',
          'TI: voltar a guardar uma alteração, um incidente ou um problema já não muda as datas de aprovação, implementação, resolução e fecho',
          'Controlos unificados: um controlo «Verificado» passa a contar como implementado nas percentagens e na cobertura por norma',
          'Controlos unificados: o estado «Lacuna» passa a ter rótulo e filtro, e o formulário assinala as normas mapeadas até à cláusula',
          'Dados de demonstração: a Declaração de Aplicabilidade usa os códigos do catálogo (A.5.1…) e deixa de poder duplicar controlos',
        ],
      },
    ],
  },
  {
    version: '2026.12.18',
    date: '2026-12-03',
    title: 'Motivo do pedido na verificação de identidade',
    changes: [
      {
        kind: 'melhorado',
        items: [
          'Onde a informação sobre dados pessoais está ativa, quem pede uma verificação escolhe o motivo (lei, contrato, norma ou interesse legítimo) e a pessoa verificada recebe o aviso já preenchido com o nome da organização, o fundamento e os prazos de conservação.',
          'A pessoa cujo nome é apenas consultado em listas de sanções também tem o seu aviso, pronto a copiar e enviar.',
        ],
      },
    ],
  },
  {
    version: '2026.12.17',
    date: '2026-12-03',
    title: 'Recarregar uma página mantém a sessão',
    changes: [
      {
        kind: 'corrigido',
        items: ['Recarregar uma página com a sessão iniciada já não volta ao ecrã de início de sessão'],
      },
    ],
  },
  {
    version: '2026.12.16',
    date: '2026-12-03',
    title: 'Acertos em listas, estados e campos opcionais',
    changes: [
      {
        kind: 'corrigido',
        items: [
          'Políticas: ao editar, o botão passa a dizer «Guardar», e as datas de revisão e de entrada em vigor podem ser apagadas',
          'Controlos unificados: o filtro ISO 27001 volta a mostrar os controlos',
          'Governação: a biblioteca de controlos e as obrigações regulatórias mostram o estado certo de cada registo e permitem escolher todos os estados',
          'Em controlos ISO 9001, alterações e incidentes de TI, apagar um campo opcional passa a limpá-lo, e zero utilizadores afetados fica guardado',
          'Dados de demonstração: os controlos da Declaração de Aplicabilidade voltam a aparecer nas listas por tema',
        ],
      },
    ],
  },
  {
    version: '2026.12.15',
    date: '2026-12-03',
    title: 'Correções em formulários e listas',
    changes: [
      {
        kind: 'corrigido',
        items: [
          'Políticas: todas as categorias apresentadas podem ser guardadas',
          'Início de sessão único (SSO): o formulário mostra a configuração guardada e voltar a guardar já não a apaga',
          'Auditorias: é possível registar uma constatação sem prazo, e as constatações maiores e críticas criam a ação corretiva automática',
          'SOC 2: os critérios marcados como conformes passam a contar para a pontuação',
          'Controlos unificados e obrigações regulatórias: criar um registo e atribuir um controlo em falta voltam a funcionar',
          'Alterações regulatórias: as listas de alterações e de calendário voltam a aparecer',
          'Passam a ser guardados o responsável e o nível residual esperado do tratamento de riscos, as notas da CAPA de qualidade, a mediana e o gap de género das bandas salariais e a categoria dos problemas de TI',
          'Em AML, SoA, NIS2, CAPA de qualidade e problemas de TI, apagar um campo opcional passa a limpá-lo',
        ],
      },
    ],
  },
  {
    version: '2026.12.14',
    date: '2026-12-03',
    title: 'Chaves de API e webhooks',
    changes: [
      {
        kind: 'novo',
        items: [
          'Com o add-on API Access: chaves de API da organização com permissões, validade, limite de pedidos, revogação e registo de utilização',
          'Com o add-on API Access: outros sistemas podem ler riscos, tarefas, projetos, evidências e incidentes, e criar riscos, tarefas e incidentes',
          'Com o add-on API Access: os webhooks passam a ser enviados quando as coisas acontecem, assinados e com novas tentativas',
          'Novos eventos de incidentes e exemplos na documentação da API',
        ],
      },
      {
        kind: 'melhorado',
        items: ['A página de webhooks mostra o motivo das entregas falhadas e permite copiar o secret'],
      },
    ],
  },
  {
    version: '2026.12.13',
    date: '2026-12-03',
    title: 'Validação dos dados e mensagens de erro',
    changes: [
      {
        kind: 'seguranca',
        items: ['Reforço da validação dos dados introduzidos em toda a aplicação'],
      },
      {
        kind: 'melhorado',
        items: [
          'Quando uma alteração é recusada, a aplicação passa a mostrar o motivo',
          'Um texto demasiado longo é recusado com aviso, em vez de ser encurtado',
          'Um endereço escrito sem "https://" é completado automaticamente nos campos de ligação',
        ],
      },
    ],
  },
  {
    version: '2026.12.12',
    date: '2026-12-03',
    title: 'Informação à pessoa que verifica a identidade',
    changes: [
      {
        kind: 'melhorado',
        items: [
          'Preparámos a informação sobre dados pessoais para quem vai verificar a identidade: no email com o link, numa página própria em português e inglês e num texto para copiar. Fica ativa depois da revisão jurídica',
        ],
      },
    ],
  },
  {
    version: '2026.12.11',
    date: '2026-12-03',
    title: 'Inventário de IA completo',
    changes: [
      {
        kind: 'novo',
        items: [
          'Com o add-on AI Inventory: ficha completa de cada sistema, com edição e retirada do inventário sem apagar o histórico',
          'Com o add-on AI Inventory: perguntas guiadas do Regulamento de IA, com sugestão de nível de risco e justificação da decisão',
          'Com o add-on AI Inventory: ligação de cada sistema à ISO/IEC 42001 e às avaliações de impacto',
          'Com o add-on AI Inventory: exportação do inventário em Excel e em documento para imprimir ou guardar em PDF',
        ],
      },
      {
        kind: 'corrigido',
        items: [
          'Os botões "Nova avaliação" e "Novo risco" da Governação de IA passam a funcionar',
          'O inventário deixa de mostrar apenas os 20 sistemas mais recentes',
        ],
      },
      {
        kind: 'seguranca',
        items: ['Reforço da validação dos registos de governação de IA'],
      },
    ],
  },
  {
    version: '2026.12.10',
    date: '2026-12-03',
    title: 'Avaliações de impacto (DPIA) guiadas',
    changes: [
      {
        kind: 'novo',
        items: [
          'Com o add-on DPIA Wizard: questionário para decidir se a avaliação é obrigatória (artigo 35.º do RGPD, lista da CNPD e critérios europeus)',
          'Com o add-on DPIA Wizard: matriz de risco, antes e depois das medidas, com sugestão de resultado',
          'Com o add-on DPIA Wizard: ligação à atividade de tratamento, opinião dos titulares e parecer do encarregado de proteção de dados',
          'Com o add-on DPIA Wizard: documento completo da avaliação para imprimir ou guardar em PDF e assinar',
        ],
      },
      {
        kind: 'corrigido',
        items: [
          'Mudar o estado de uma DPIA deixa de falhar: os estados são Rascunho, Em Revisão e Concluída',
          'Mudar uma violação de dados para o estado de notificação, agora "A Notificar", deixa de falhar',
        ],
      },
      {
        kind: 'seguranca',
        items: ['Reforço da validação dos registos de privacidade'],
      },
    ],
  },
  {
    version: '2026.12.9',
    date: '2026-12-02',
    title: 'Pedidos dos titulares do princípio ao fim',
    changes: [
      {
        kind: 'novo',
        items: [
          'Em GDPR, no separador DSAR, tem o endereço do formulário público para copiar para a sua política de privacidade',
          'Com o add-on DSAR Workflows: um responsável por cada pedido, com avisos 7 e 3 dias antes do prazo e quando este passa',
          'Com o add-on DSAR Workflows: registo de como foi confirmada a identidade de quem pede',
          'Com o add-on DSAR Workflows: prorrogação do prazo com justificação, informando o titular',
          'Com o add-on DSAR Workflows: resposta ao titular com anexos, enviada por email ou registada quando segue por outro meio, com comprovativo e histórico',
          'Com o add-on DSAR Workflows: dossiê de cada pedido para imprimir ou guardar em PDF, para auditorias',
        ],
      },
      {
        kind: 'seguranca',
        items: ['Reforço da validação dos pedidos dos titulares, incluindo os recebidos pelo formulário público'],
      },
    ],
  },
  {
    version: '2026.12.8',
    date: '2026-12-02',
    title: 'Avaliação de fornecedores completa',
    changes: [
      {
        kind: 'novo',
        items: [
          'Em Fornecedores vê todas as respostas de cada questionário, com o que exige atenção, e pode imprimi-las',
          'Com o add-on Vendor Security: modelos de questionário próprios, com as suas perguntas e pesos',
          'Com o add-on Vendor Security: reavaliação periódica de cada fornecedor, com aviso aos administradores 14 dias antes e na data',
          'Com o add-on Vendor Security: o fornecedor anexa certificados, políticas e relatórios como prova',
        ],
      },
      {
        kind: 'corrigido',
        items: [
          'A pontuação considera o sentido de cada resposta (um «Sim» a «sofreram incidentes?» deixa de contar a favor) e o que fica sem resposta não conta a favor. Nos questionários antigos, a pontuação guardada só muda se escolher aplicar a nova',
          'O formulário do fornecedor passa a mostrar a última secção, Conformidade e Auditoria',
        ],
      },
      {
        kind: 'seguranca',
        items: ['Reforço da validação dos dados de fornecedores e dos questionários'],
      },
    ],
  },
  {
    version: '2026.12.7',
    date: '2026-12-02',
    title: 'Pagamento da subscrição',
    changes: [
      {
        kind: 'novo',
        items: [
          'Quando o pagamento online é a forma acordada, paga a subscrição em Faturação, por cartão ou débito direto, com renovação automática',
          'Se uma renovação falhar, a aplicação avisa: mantém-se tudo durante 14 dias, depois fica só de leitura e é suspensa aos 30 dias; os dados são mantidos',
        ],
      },
      {
        kind: 'melhorado',
        items: ['A mudança de plano passa a ser tratada connosco, para a proposta e as condições ficarem acordadas antes de qualquer cobrança'],
      },
      {
        kind: 'seguranca',
        items: ['Reforçada a validação das notificações recebidas de serviços externos'],
      },
    ],
  },
  {
    version: '2026.12.6',
    date: '2026-12-02',
    title: 'Subscrição e faturas mais claras',
    changes: [
      {
        kind: 'melhorado',
        items: [
          'Em Faturação vê a subscrição linha a linha (plano, módulos extra e add-ons), o IVA e a data da próxima fatura',
          'A fatura passa a ter o preço do plano e uma linha por cada extra',
        ],
      },
    ],
  },
  {
    version: '2026.12.5',
    date: '2026-12-02',
    title: 'Alteração de pack sem interrupções',
    changes: [
      {
        kind: 'melhorado',
        items: [
          'O pack da verificação de identidade é o acordado consigo; uma alteração à mensalidade ou aos preços só vale a partir da mensalidade seguinte (ou da próxima anuidade)',
          'Enquanto uma proposta nova espera aceitação, ou ainda não começou, a verificação automática continua com as condições em vigor',
        ],
      },
    ],
  },
  {
    version: '2026.12.4',
    date: '2026-12-02',
    title: 'Avisos legais e DPA na plataforma',
    changes: [
      {
        kind: 'novo',
        items: [
          'O administrador lê e aceita o Acordo de Tratamento de Dados na própria plataforma',
          'Alterações ao DPA, aos subcontratantes e à privacidade são avisadas aqui e por email, com 30 dias de antecedência e possibilidade de oposição',
        ],
      },
    ],
  },
  {
    version: '2026.12.3',
    date: '2026-12-02',
    title: 'Preços da verificação de identidade',
    changes: [
      {
        kind: 'novo',
        items: [
          'Verificação de identidade automática com mensalidade de 15 € e 15 € de consumo incluído; fora desse pack há um preço próprio por verificação',
          'O preçário e o que está incluído aparecem no ecrã de Verificação de Identidade, com o valor do mês até agora',
        ],
      },
      {
        kind: 'corrigido',
        items: [
          'O catálogo de add-ons mostra sempre todos os add-ons, e os valores em euros deixam de aparecer vazios ou como "NaN"',
        ],
      },
      { kind: 'seguranca', items: ['Reforço das permissões na ligação entre organizações e na assinatura de relatórios'] },
    ],
  },
  {
    version: '2026.12.2',
    date: '2026-12-02',
    title: 'Lista da ISO/IEC 42001 corrigida',
    changes: [
      {
        kind: 'corrigido',
        items: [
          'A lista da ISO/IEC 42001 segue agora os códigos da norma, com os 38 controlos do Anexo A; o que já tinha preenchido é mantido e os itens antigos ficam disponíveis para consulta',
          'Confirme os controlos assinalados como trazidos da lista anterior',
        ],
      },
      { kind: 'seguranca', items: ['Reforço das permissões na Governação de IA'] },
    ],
  },
  {
    version: '2026.12.1',
    date: '2026-12-02',
    title: 'AI Copilot mais barato com a sua chave de IA',
    changes: [
      {
        kind: 'melhorado',
        items: [
          'AI Copilot: 99 €/mês; com a chave de IA da sua organização passa para 49 €/mês (valores sem IVA)',
          'A IA da plataforma passa a usar a OpenAI por omissão',
        ],
      },
      { kind: 'seguranca', items: ['Cópia de segurança antes de cada atualização da plataforma', 'Atualização de componentes e correção de falhas de segurança'] },
    ],
  },
  {
    version: '2026.12',
    date: '2026-12-02',
    title: 'Navegação mais simples, assistente lateral e a sua própria IA',
    changes: [
      {
        kind: 'novo',
        items: [
          'Menu em duas colunas, com uma área para cada governação (opcional: pode voltar ao menu clássico)',
          'Assistente ao lado de qualquer página, com sugestões e atalhos (Ctrl+J); pode alargá-lo para conversas longas',
          'O assistente sabe dizer em que versão está e o que há de novo',
          'Use a sua própria chave de IA (Anthropic ou OpenAI): o consumo é faturado na sua conta',
          'Verificação de identidade automática com a Didit para pessoas, empresas e listas de sanções',
        ],
      },
      { kind: 'corrigido', items: ['Verificação de identidade de pessoas: o país do documento é agora aceite pelo fornecedor'] },
      { kind: 'seguranca', items: ['Atualização de componentes e correção de falhas de segurança'] },
    ],
  },
  {
    version: '2026.11',
    date: '2026-11-12',
    title: 'Verificação de identidade completa',
    changes: [
      {
        kind: 'novo',
        items: [
          'Atualização do estado das verificações, a pedido e automática',
          'Envio do link de verificação por email à pessoa',
          'Teto mensal de consumo e relatório para faturação',
        ],
      },
      { kind: 'seguranca', items: ['Reforço de segurança em toda a plataforma'] },
    ],
  },
  {
    version: '2026.10',
    date: '2026-10-01',
    title: 'Sete novas normas, ISO 14001, gestão documental e pesquisa global',
    changes: [
      {
        kind: 'novo',
        items: [
          'Sete normas com checklist, evidência por requisito e pontuação: ISO 22000, ISO 13485, ISO 20000-1, ISO 27018, ISO 27036, NIST AI RMF e ISO 23894',
          'Gestão ambiental ISO 14001, com objetivos ligados às métricas ESG',
          'Gestão documental por norma, com versões, aprovação e documentos partilhados entre normas',
          'Pesquisa global em todo o conteúdo (Ctrl+K)',
          'Anexos nas políticas, com histórico de versões',
          'Verificação de identidade independente de fornecedor, com modo manual desde o primeiro dia',
          'Avisos por email nos pedidos de suporte',
        ],
      },
      { kind: 'corrigido', items: ['Listas das páginas Anti-Bribery e TISAX', 'Inicialização das métricas CSRD/GRI'] },
      { kind: 'seguranca', items: ['Reforço de segurança e atualização de componentes'] },
    ],
  },
  {
    version: '1.0',
    date: '2026-06-13',
    title: 'Lançamento',
    changes: [
      {
        kind: 'novo',
        items: [
          'Painel executivo, riscos, projetos, tarefas e evidências',
          'Relatórios em PDF e Excel e centro de confiança público',
          'Módulos GDPR, NIS2, ISO 27701, DORA, ESG, fornecedores e continuidade de negócio',
          'Aprovações, matriz RACI, formulários de entrada, automações e portal de auditores',
          'Assistente de IA',
        ],
      },
    ],
  },
];

export const APP_VERSION = RELEASES[0].version;
