'use client';

import type { ReactNode } from 'react';
import { usePermissions, type AccessLevel } from '@/hooks/use-permissions';

/**
 * Shows its content only to whoever can change data in the module. The server refuses writes from read-only
 * profiles; this keeps the buttons that would only end in an error out of their sight.
 */
export function WriteOnly({ module, level = 2, children }: { module: string; level?: AccessLevel; children: ReactNode }) {
  const { can } = usePermissions();
  return can(module, level) ? <>{children}</> : null;
}
