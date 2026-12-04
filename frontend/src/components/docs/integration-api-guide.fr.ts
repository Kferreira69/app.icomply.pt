import type { IntegrationGuideContent } from './integration-api-guide.pt';

export const integrationGuideFr: IntegrationGuideContent = {
  title: 'Connecter d’autres systèmes : clés d’API et webhooks',
  introBeforeLink: 'Pour les intégrations, n’utilisez pas le jeton d’une personne : créez une',
  introLink: 'clé d’API',
  introAfterLink: 'avec uniquement les autorisations nécessaires (module complémentaire API Access). La clé est transmise dans l’en-tête',
  introAfterHeader: 'et ne donne accès qu’aux routes',
  readHeading: 'Vérifier la clé et lire les risques modifiés depuis une date',
  responseIs: 'La réponse est',
  responseNotes: ', triée par date de modification. Elle ne contient ni champs d’utilisateurs (noms, e-mails) ni fichiers ; les textes des enregistrements sont transmis tels qu’ils ont été saisis.',
  createHeading: 'Créer un risque, une tâche et un incident',
  values: 'Valeurs : likelihood RARE, UNLIKELY, POSSIBLE, LIKELY, ALMOST_CERTAIN · impact NEGLIGIBLE, MINOR, MODERATE, MAJOR, CATASTROPHIC · priority d’une tâche LOW, MEDIUM, HIGH, CRITICAL · priority d’un incident de P1 à P4.',
  errorsHeading: 'Erreurs',
  errors: '401 clé non valide, révoquée ou expirée · 403 autorisation absente ou module complémentaire inactif · 429 limite par minute de la clé · 400 données non valides.',
  signatureHeading: 'Vérifier la signature d’un webhook (Node.js)',
  bodySent: 'Corps envoyé :',
  theWord: 'Le champ',
  idRepeats: 'est répété lors des nouvelles tentatives : utilisez-le pour ignorer les doublons. Configuration dans',
  webhooksLink: 'Paramètres → Webhooks',
};
