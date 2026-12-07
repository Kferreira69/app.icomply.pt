import { timingSafeEqual } from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import passport = require('passport');

/** Local work and tests keep the API documentation and the metrics open; on a server they ask for something. */
export const onServer = (nodeEnv: string | undefined) => !!nodeEnv && nodeEnv !== 'development' && nodeEnv !== 'test';

/** On a server the metrics are for whoever holds METRICS_TOKEN; without one they are not served. */
export function mayReadMetrics(authorization: string | undefined, env: NodeJS.ProcessEnv = process.env): boolean {
  if (!onServer(env.NODE_ENV)) return true;
  if (!env.METRICS_TOKEN) return false;
  const given = Buffer.from(authorization ?? '');
  const wanted = Buffer.from(`Bearer ${env.METRICS_TOKEN}`);
  return given.length === wanted.length && timingSafeEqual(given, wanted);
}

/** The API documentation, for whoever is signed in to the application (same cookie or token as the API). */
export function docsNeedSession(req: Request, res: Response, next: NextFunction) {
  passport.authenticate('jwt', { session: false }, (_error: unknown, user: unknown) => {
    if (user) return next();
    res.status(401).type('text/plain; charset=utf-8').send(
      'Inicie sessão na aplicação para ver a documentação da API. / Sign in to the application to see the API documentation.',
    );
  })(req, res, next);
}
