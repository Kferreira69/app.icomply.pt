export interface EvidenceItem {
  title: string;
  description: string;
  source: string;
  collectedAt: Date;
  metadata: any;
}

export interface GitHubConfig {
  token: string;
  org: string;
  limit?: number;
}

/**
 * A failed collection must be seen as one: the caller records it as FAILED. Only the status is reported, never the
 * answer of the provider (it may echo the credentials).
 */
export async function fetchGitHubAuditLog(config: GitHubConfig): Promise<EvidenceItem[]> {
  const { token, org } = config;
  // the limit is typed by a person and goes into the address: only a number from 1 to 100 does
  const perPage = Math.min(100, Math.max(1, Math.floor(Number(config.limit)) || 100));

  let response: Response;
  try {
    response = await fetch(
      `https://api.github.com/orgs/${encodeURIComponent(org)}/audit-log?per_page=${perPage}`,
      {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/vnd.github+json',
          'X-GitHub-Api-Version': '2022-11-28',
        },
      },
    );
  } catch {
    throw new Error('GitHub: não foi possível contactar o serviço');
  }

  if (!response.ok) {
    throw new Error(`GitHub recusou o pedido (${response.status}). Verifique o token, a organização e a permissão de leitura do registo de auditoria.`);
  }

  let events: any[];
  try {
    events = await response.json();
  } catch {
    throw new Error('GitHub: resposta inválida');
  }

  if (!Array.isArray(events)) {
    throw new Error('GitHub: resposta inesperada');
  }

  return events.map((event): EvidenceItem => ({
    title: `GitHub Audit: ${event.action ?? 'unknown'}`,
    description: `Actor: ${event.actor ?? 'unknown'} | Action: ${event.action ?? 'unknown'}${event.repo ? ` | Repo: ${event.repo}` : ''}`,
    source: `github:${org}`,
    collectedAt: event.created_at ? new Date(event.created_at) : new Date(),
    metadata: event,
  }));
}
