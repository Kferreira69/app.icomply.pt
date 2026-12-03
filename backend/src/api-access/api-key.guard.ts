import { CanActivate, ExecutionContext, ForbiddenException, Injectable, Logger } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ApiKeysService } from './api-keys.service';
import { ApiScope, KEY_START, SCOPE_METADATA } from './api-access.rules';

const readKey = (headers: Record<string, any>): string | undefined => {
  const direct = headers['x-api-key'];
  if (typeof direct === 'string') return direct.trim();
  const authorization = headers.authorization;
  if (typeof authorization === 'string' && authorization.startsWith(`Bearer ${KEY_START}`)) return authorization.slice(7).trim();
  return undefined;
};

/** Authentication of the integration API: a key of the organisation, never a person's session. */
@Injectable()
export class ApiKeyGuard implements CanActivate {
  private readonly logger = new Logger(ApiKeyGuard.name);

  constructor(private keys: ApiKeysService, private reflector: Reflector) {}

  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest();
    const response = context.switchToHttp().getResponse();
    const key = await this.keys.identify(readKey(request.headers));

    const path = String(request.originalUrl ?? request.url).split('?')[0];
    response.on('finish', () => {
      this.keys.record(key.id, request.method, path, response.statusCode)
        .catch((e) => this.logger.warn(`Request not recorded: ${e.message}`));
    });

    await this.keys.assertUsable(key);

    const scope = this.reflector.getAllAndOverride<ApiScope>(SCOPE_METADATA, [context.getHandler(), context.getClass()]);
    if (scope && !key.scopes.includes(scope)) throw new ForbiddenException(`A chave não tem a permissão ${scope}`);
    if (scope?.endsWith(':write')) await this.keys.assertAuthor(key);

    request.apiKey = key;
    // Seen by the licence check and the audit log like any other request of the organisation.
    request.user = { organizationId: key.organizationId };
    return true;
  }
}
