/**
 * Starting points of the assistant. Choosing one only fills the message box: the person reads, adjusts and sends.
 * The keys of PAGE_SUGGESTIONS are the first segment of the page's path. Only ids here: the label and the prompt
 * of each are in the messages, under `aiAssistant.suggestion` and `aiAssistant.command`.
 */
export const DEFAULT_SUGGESTIONS = ['attention', 'mgmtSummary', 'nextAudit'];

export const PAGE_SUGGESTIONS: Record<string, string[]> = {
  risks: ['topRisks', 'untreatedRisks', 'riskSummary'],
  audits: ['auditPrep', 'auditorQuestions', 'missingEvidence'],
  'ai-governance': ['aiPolicyDraft', 'aiActObligations', 'aiImpact'],
  gdpr: ['needDpia', 'breachSteps', 'ropaReview'],
  policies: ['policyDraft', 'missingPolicies', 'reviewPlan'],
  nis2: ['nis2Gaps', 'nis2Notify', 'nis2Management'],
};

export const COMMANDS = ['policy', 'gaps', 'audit', 'summary'];
