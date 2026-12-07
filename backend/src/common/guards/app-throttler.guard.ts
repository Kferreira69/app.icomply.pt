import { ExecutionContext, Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';

/** The rate limit guard, noting on the request which counters it added to, so that a handler can give one back. */
@Injectable()
export class AppThrottlerGuard extends ThrottlerGuard {
  protected generateKey(context: ExecutionContext, suffix: string, name: string): string {
    const key = super.generateKey(context, suffix, name);
    const req = context.switchToHttp().getRequest();
    (req.rateLimitKeys ??= {})[name] = key;
    return key;
  }
}
