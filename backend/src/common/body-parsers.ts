import { NestExpressApplication } from '@nestjs/platform-express';

/**
 * Body size limit — prevent DoS via huge payloads.
 *
 * It has to go through `useBodyParser`: registering `express.json()` with `app.use` made Nest skip its own parser,
 * and with it `rawBody: true`, so no webhook signature computed over the exact bytes could ever match.
 */
export function useBodyParsers(app: NestExpressApplication) {
  app.useBodyParser('json', { limit: '1mb' });
  app.useBodyParser('urlencoded', { extended: true, limit: '1mb' });
}
