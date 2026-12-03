import { createHash, randomBytes } from 'crypto';
import { SetMetadata } from '@nestjs/common';

export const API_SCOPES = [
  'risks:read', 'risks:write',
  'tasks:read', 'tasks:write',
  'evidence:read',
  'incidents:read', 'incidents:write',
] as const;
export type ApiScope = (typeof API_SCOPES)[number];

export const KEY_START = 'icp_';
export const MAX_ACTIVE_KEYS = 20;
export const DEFAULT_RATE_PER_MINUTE = 60;
export const MAX_RATE_PER_MINUTE = 600;
export const REQUEST_LOG_DAYS = 90;

export const newKey = () => `${KEY_START}${randomBytes(32).toString('base64url')}`;
// The key is long and random, so a plain digest is enough to look it up without keeping it.
export const hashKey = (key: string) => createHash('sha256').update(key).digest('hex');

export const SCOPE_METADATA = 'apiScope';
export const RequireScope = (scope: ApiScope) => SetMetadata(SCOPE_METADATA, scope);
