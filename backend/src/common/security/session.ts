/*
 * When the credentials of an account change (password, second factor, suspension), `User.sessionsValidFrom` is set to
 * that moment. Every token carries the value it was issued under (`sv`); a token with another value is no longer a
 * session. Tokens issued before the claim existed are judged by the moment they were issued (`iat`).
 */

export const sessionMark = (validFrom?: Date | null): number => (validFrom ? validFrom.getTime() : 0);

export function sessionEnded(claims: { sv?: unknown; iat?: unknown }, validFrom?: Date | null): boolean {
  if (!validFrom) return false;
  if (claims.sv !== undefined) return claims.sv !== validFrom.getTime();
  return typeof claims.iat !== 'number' || claims.iat * 1000 < validFrom.getTime();
}

/** To be written together with the change of credentials. */
export const endSessions = () => ({ sessionsValidFrom: new Date() });
