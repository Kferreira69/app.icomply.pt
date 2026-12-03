import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { LicenceAccessService } from './licence-access.service';

/**
 * An interceptor, not a guard: interceptors run after every guard, so `req.user` is known whatever the order in
 * which the global guards were registered. Requests without a user (public routes, webhooks) are not touched.
 */
@Injectable()
export class LicenceAccessInterceptor implements NestInterceptor {
  constructor(private readonly access: LicenceAccessService) {}

  async intercept(context: ExecutionContext, next: CallHandler) {
    if (context.getType() === 'http') {
      const req = context.switchToHttp().getRequest();
      if (req.user?.organizationId) {
        await this.access.assertAllowed(req.user.organizationId, req.method, req.originalUrl ?? req.url);
      }
    }
    return next.handle();
  }
}
