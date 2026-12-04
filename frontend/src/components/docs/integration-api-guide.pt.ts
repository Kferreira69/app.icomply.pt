// Prose of IntegrationApiGuide. Code samples, headers and field names stay in the component.
export const integrationGuidePt = {
  title: 'Ligar outros sistemas: chaves de API e webhooks',
  introBeforeLink: 'Para integrações não use o token de uma pessoa: crie uma',
  introLink: 'chave de API',
  introAfterLink: 'com apenas as permissões necessárias (add-on API Access). A chave vai no cabeçalho',
  introAfterHeader: 'e só dá acesso às rotas',
  readHeading: 'Confirmar a chave e ler riscos alterados desde uma data',
  responseIs: 'A resposta é',
  responseNotes: ', ordenada por data de alteração. Não inclui campos de utilizadores (nomes, emails) nem ficheiros; os textos dos registos vão como foram escritos.',
  createHeading: 'Criar um risco, uma tarefa e um incidente',
  values: 'Valores: likelihood RARE, UNLIKELY, POSSIBLE, LIKELY, ALMOST_CERTAIN · impact NEGLIGIBLE, MINOR, MODERATE, MAJOR, CATASTROPHIC · priority de tarefa LOW, MEDIUM, HIGH, CRITICAL · priority de incidente P1 a P4.',
  errorsHeading: 'Erros',
  errors: '401 chave inválida, revogada ou expirada · 403 sem a permissão ou add-on inativo · 429 limite por minuto da chave · 400 dados inválidos.',
  signatureHeading: 'Verificar a assinatura de um webhook (Node.js)',
  bodySent: 'Corpo enviado:',
  theWord: 'O',
  idRepeats: 'repete-se nas novas tentativas: use-o para ignorar repetidos. Configuração em',
  webhooksLink: 'Definições → Webhooks',
};

export type IntegrationGuideContent = typeof integrationGuidePt;
