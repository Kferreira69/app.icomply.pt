import { IntegrationHubService } from '../../integration-hub/integration-hub.service';
import { open } from '../crypto/secret-box';

const key = Buffer.alloc(32, 7);

describe('integration hub credentials', () => {
  const build = (env?: string) => {
    const upsert = jest.fn().mockResolvedValue({});
    const service = new IntegrationHubService(
      { platformIntegration: { upsert } } as any,
      { get: () => env } as any,
    );
    return { service, upsert };
  };

  it('writes them encrypted for the organisation', async () => {
    const { service, upsert } = build(key.toString('base64'));

    await service.saveTrutoKey('o1', 'chave-de-exemplo');
    await service.upsert('o1', { key: 'k', displayName: 'K', category: 'c', credentials: { token: 'chave-de-exemplo' } } as any);

    for (const [call] of upsert.mock.calls) {
      expect(JSON.stringify(call)).not.toContain('chave-de-exemplo');
    }
    expect(JSON.parse(open(key, upsert.mock.calls[0][0].update.credentials.sealed, 'o1'))).toEqual({ apiKey: 'chave-de-exemplo' });
  });

  it('keeps what is stored when none are sent', async () => {
    const { service, upsert } = build(undefined);
    await service.upsert('o1', { key: 'k', displayName: 'K', category: 'c' } as any);
    expect(upsert.mock.calls[0][0].update.credentials).toBeUndefined();
  });

  it('refuses to store them without the server key', async () => {
    const { service, upsert } = build(undefined);
    await expect(service.saveTrutoKey('o1', 'x')).rejects.toThrow('APP_ENCRYPTION_KEY em falta');
    expect(upsert).not.toHaveBeenCalled();
  });
});
