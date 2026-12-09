/** Columns of a user that no response may carry. */
const SECRET_COLUMNS = [
  'passwordHash', 'totpSecret', 'inviteToken', 'inviteExpiresAt', 'passwordResetToken', 'passwordResetExpiresAt',
  'sessionsValidFrom',
] as const;

/** The user record without them (and without the organization, loaded only to write the email). */
export function withoutUserSecrets<T extends object>(user: T): Omit<T, (typeof SECRET_COLUMNS)[number] | 'organization'> {
  const safe = { ...user } as Record<string, unknown>;
  for (const column of [...SECRET_COLUMNS, 'organization']) delete safe[column];
  return safe as Omit<T, (typeof SECRET_COLUMNS)[number] | 'organization'>;
}
