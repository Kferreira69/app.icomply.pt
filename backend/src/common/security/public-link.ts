// Links that open a page to somebody without an account (forms, vendor questionnaires, auditor accesses).
import { randomBytes } from 'crypto';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { date } from '../utils/input';

export const LINK_UNAVAILABLE = 'Esta ligação não está disponível. Peça uma nova a quem a enviou.';

/** The one answer to a visitor, whatever the reason the link does not open. */
export const linkUnavailable = () => new NotFoundException(LINK_UNAVAILABLE);

export const newLinkToken = (): string => randomBytes(32).toString('base64url');

export const isPast = (end?: Date | string | null): boolean => !!end && new Date(end).getTime() <= Date.now();

/** An end of validity chosen by a manager: null or '' means no end, anything else has to be a future moment. */
export function linkEnd(value: unknown): Date | null {
  const end = date(value, 'Data de validade');
  if (end && end.getTime() <= Date.now()) throw new BadRequestException('A data de validade tem de ser futura');
  return end;
}

export type LinkAction = 'LINK_ROTATED' | 'LINK_DISABLED' | 'LINK_ENABLED' | 'LINK_EXPIRY_CHANGED';

/** The row of the audit trail for something done to a link. It never carries the token. */
export const linkAudit = (
  organizationId: string,
  userId: string | undefined,
  entity: string,
  entityId: string,
  action: LinkAction,
  metadata: Record<string, string | null> = {},
) => ({ data: { organizationId, userId: userId ?? null, action, entity, entityId, metadata } });
