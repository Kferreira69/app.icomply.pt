// Audit interceptor — RGPD Art. 30 + ISO 27001
// Log de todas as operações com sanitização de PII
import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
  Logger,
} from '@nestjs/common';
import { Observable, throwError } from 'rxjs';
import { tap, catchError } from 'rxjs/operators';
import { Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';

// Endpoints cujo body NÃO deve ser logado (contêm passwords ou dados sensíveis)
const SKIP_BODY_LOG = [
  '/auth/login',
  '/auth/register',
  '/auth/forgot-password',
  '/auth/reset-password',
  '/auth/change-password',
  '/auth/accept-invite',
  '/ai-assistant/key', // the customer's AI API key
  '/evidence-integrations', // the connection settings carry the customer's credentials
  '/integration-hub', // the credentials of each integration
  '/public/intake/', // answers typed by people outside the platform
  '/iguard/probe-report', // the customer's internal network: addresses, ports, firmware
  '/iguard/report', // the security state of an employee's device
  '/whistleblow/', // what is written about a case stays in the case
];

// Public side of the whistleblowing channel: not logged at all. The line would tie an address and a time to a report,
// and the status URL carries the reporter's secret token.
const NEVER_LOG = /\/whistleblow\/(submit|status)\//i;

// Campos a redactar no body antes de logar (em qualquer nível do body)
const SENSITIVE_FIELDS = new Set([
  'password', 'passwordhash', 'currentpassword', 'newpassword',
  'token', 'secret', 'accesstoken', 'refreshtoken',
  'creditcard', 'nif', 'iban', 'invitetoken', 'apikey',
  'credentials', 'clientsecret', 'privatekey', 'secretkey', 'secretaccesskey', 'authorization',
]);

/** The link of a public page is the credential of whoever has it: the log keeps the route, not the token. */
export const maskTokenInUrl = (url: string) =>
  url.replace(/(\/(?:auditor-portal\/public|vendor-questionnaires?\/public|public\/intake)\/)[^/?#]+/i, '$1:token');

/** A copy of the body that is safe to write to the log: the sensitive fields are hidden at any depth. */
export function redactBody(body: unknown, depth = 0): unknown {
  if (!body || typeof body !== 'object') return body;
  if (depth > 5) return '[TRUNCATED]';
  if (Array.isArray(body)) return body.slice(0, 50).map((item) => redactBody(item, depth + 1));
  return Object.fromEntries(
    Object.entries(body as Record<string, unknown>).map(([key, value]) => [
      key,
      SENSITIVE_FIELDS.has(key.toLowerCase()) ? '[REDACTED]' : redactBody(value, depth + 1),
    ]),
  );
}

@Injectable()
export class AuditLogInterceptor implements NestInterceptor {
  private readonly logger = new Logger('AUDIT');

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const request = context.switchToHttp().getRequest<Request>();
    const response = context.switchToHttp().getResponse<Response>();
    const { method, ip } = request;
    const url = maskTokenInUrl(request.url);
    const userId = (request as any).user?.id || 'anonymous';
    const requestId = uuidv4();
    const startTime = Date.now();

    // X-Request-Id no header — útil para correlacionar logs com o cliente
    response.setHeader('X-Request-Id', requestId);

    if (NEVER_LOG.test(request.url)) return next.handle();

    const shouldLogBody = !SKIP_BODY_LOG.some(path => url.includes(path));
    const sanitizedBody = shouldLogBody
      ? this.sanitizeBody(request.body)
      : '[REDACTED]';

    return next.handle().pipe(
      tap(() => {
        const duration = Date.now() - startTime;
        this.logger.log(
          JSON.stringify({
            requestId,
            type: 'REQUEST',
            method,
            url,
            userId,
            ip: this.maskIp(ip ?? ''),
            duration: `${duration}ms`,
            status: response.statusCode,
            timestamp: new Date().toISOString(),
            ...(shouldLogBody && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)
              ? { body: sanitizedBody }
              : {}),
          }),
        );
      }),
      catchError((err) => {
        const duration = Date.now() - startTime;
        this.logger.error(
          JSON.stringify({
            requestId,
            type: 'ERROR',
            method,
            url,
            userId,
            ip: this.maskIp(ip ?? ''),
            duration: `${duration}ms`,
            error: err?.message ?? String(err),
            timestamp: new Date().toISOString(),
          }),
        );
        return throwError(() => err);
      }),
    );
  }

  /** Remove campos sensíveis antes de logar o body */
  private sanitizeBody(body: any): any {
    return redactBody(body);
  }

  /**
   * Mascara o último octeto do IP — conformidade RGPD
   * 192.168.1.100 → 192.168.1.xxx
   */
  private maskIp(ip: string): string {
    if (!ip) return 'unknown';
    const parts = ip.split('.');
    if (parts.length === 4) return `${parts[0]}.${parts[1]}.${parts[2]}.xxx`;
    // IPv6: mascarar após o último ':'
    const colonIdx = ip.lastIndexOf(':');
    return colonIdx >= 0 ? ip.substring(0, colonIdx + 1) + 'xxxx' : ip;
  }
}
