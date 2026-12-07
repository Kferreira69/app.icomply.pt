import { fetchGitHubAuditLog } from '../providers/github.provider';
import { fetchAzureAdAuditLogs } from '../providers/azure-ad.provider';

const reply = (status: number, body: unknown = {}) =>
  Promise.resolve({ ok: status >= 200 && status < 300, status, json: async () => body } as Response);

describe('A collection that fails is reported as a failure, not as "nothing found"', () => {
  afterEach(() => jest.restoreAllMocks());

  it('GitHub: a refused token', async () => {
    jest.spyOn(global, 'fetch').mockImplementation(() => reply(401, { message: 'Bad credentials ghp_secret' }));
    const failure = fetchGitHubAuditLog({ token: 'ghp_secret', org: 'acme' });
    await expect(failure).rejects.toThrow('GitHub recusou o pedido (401)');
    await expect(failure).rejects.not.toThrow(/ghp_secret/);
  });

  it('GitHub: no connection', async () => {
    jest.spyOn(global, 'fetch').mockRejectedValue(new Error('getaddrinfo'));
    await expect(fetchGitHubAuditLog({ token: 't', org: 'acme' })).rejects.toThrow('não foi possível contactar');
  });

  it('GitHub: collects the events, and only a number from 1 to 100 goes into the address', async () => {
    const spy = jest.spyOn(global, 'fetch').mockImplementation(() => reply(200, [{ action: 'repo.create', actor: 'ana' }]));
    const items = await fetchGitHubAuditLog({ token: 't', org: 'acme', limit: '5&page=9' as any });
    expect(items).toHaveLength(1);
    expect(String(spy.mock.calls[0][0])).toBe('https://api.github.com/orgs/acme/audit-log?per_page=100');
    await fetchGitHubAuditLog({ token: 't', org: 'acme', limit: 500 });
    expect(String(spy.mock.calls[1][0])).toContain('per_page=100');
    await fetchGitHubAuditLog({ token: 't', org: 'acme', limit: 20 });
    expect(String(spy.mock.calls[2][0])).toContain('per_page=20');
  });

  it('Azure AD: refused credentials', async () => {
    jest.spyOn(global, 'fetch').mockImplementation(() => reply(401));
    await expect(fetchAzureAdAuditLogs({ tenantId: 't', clientId: 'c', clientSecret: 's' })).rejects.toThrow('recusou as credenciais');
  });

  it('Azure AD: a token that works but no permission to read the log', async () => {
    jest.spyOn(global, 'fetch')
      .mockImplementationOnce(() => reply(200, { access_token: 'x' }))
      .mockImplementationOnce(() => reply(403));
    await expect(fetchAzureAdAuditLogs({ tenantId: 't', clientId: 'c', clientSecret: 's' })).rejects.toThrow('(403)');
  });
});
