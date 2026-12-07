import { CallHandler, ExecutionContext, ForbiddenException, Injectable, NestInterceptor } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { EntitlementsService } from './entitlements.service';
import { REQUIRE_FEATURE_KEY } from './require-feature.decorator';
import { refuses } from './entitlements';

/**
 * Applies the plan rule to the controllers marked with @RequireFeature. An interceptor, like the licence one: it runs
 * after every guard, so `req.user` is known. Requests without a user (public routes, webhooks, devices) pass.
 */
@Injectable()
export class FeatureAccessInterceptor implements NestInterceptor {
  constructor(private readonly reflector: Reflector, private readonly entitlements: EntitlementsService) {}

  async intercept(context: ExecutionContext, next: CallHandler) {
    if (context.getType() !== 'http') return next.handle();
    const features = this.reflector.getAllAndOverride<string[] | undefined>(REQUIRE_FEATURE_KEY, [context.getHandler(), context.getClass()]);
    if (!features?.length) return next.handle();

    const req = context.switchToHttp().getRequest();
    const organizationId: string | undefined = req.user?.organizationId;
    if (!organizationId) return next.handle();

    const decision = await this.entitlements.decide(organizationId, features);
    if (decision.allowed) return next.handle();

    const facts = await this.entitlements.factsFor(organizationId);
    this.entitlements.record(organizationId, features, facts.plan, req.method);
    if (refuses(this.entitlements.mode(), req.method)) {
      throw new ForbiddenException(decision.disabled
        ? 'Esta funcionalidade está desativada.'
        : 'Esta funcionalidade não está incluída no plano da organização. Fale com a iComply para a ativar.');
    }
    return next.handle();
  }
}
