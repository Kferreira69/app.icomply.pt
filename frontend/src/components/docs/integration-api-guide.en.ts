import type { IntegrationGuideContent } from './integration-api-guide.pt';

export const integrationGuideEn: IntegrationGuideContent = {
  title: 'Connecting other systems: API keys and webhooks',
  introBeforeLink: 'For integrations, do not use a person’s token: create an',
  introLink: 'API key',
  introAfterLink: 'with only the permissions needed (API Access add-on). The key goes in the',
  introAfterHeader: 'header and only gives access to the routes',
  readHeading: 'Check the key and read risks changed since a given date',
  responseIs: 'The response is',
  responseNotes: ', ordered by modification date. It includes no user fields (names, emails) and no files; the text of the records is returned as it was written.',
  createHeading: 'Create a risk, a task and an incident',
  values: 'Values: likelihood RARE, UNLIKELY, POSSIBLE, LIKELY, ALMOST_CERTAIN · impact NEGLIGIBLE, MINOR, MODERATE, MAJOR, CATASTROPHIC · task priority LOW, MEDIUM, HIGH, CRITICAL · incident priority P1 to P4.',
  errorsHeading: 'Errors',
  errors: '401 invalid, revoked or expired key · 403 permission missing or add-on inactive · 429 per-minute limit of the key · 400 invalid data.',
  signatureHeading: 'Verify the signature of a webhook (Node.js)',
  bodySent: 'Body sent:',
  theWord: 'The',
  idRepeats: 'is repeated on retries: use it to ignore duplicates. Set up in',
  webhooksLink: 'Settings → Webhooks',
};
