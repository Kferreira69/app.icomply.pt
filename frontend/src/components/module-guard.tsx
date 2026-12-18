'use client';

import { usePermissions, AccessLevel } from '@/hooks/use-permissions';
import { Loader2 } from 'lucide-react';
import { AccessDenied } from '@/components/layout/access-denied';

interface ModuleGuardProps {
  moduleKey: string;
  minLevel?: AccessLevel;
  children: React.ReactNode;
}

export function ModuleGuard({ moduleKey, minLevel = 1, children }: ModuleGuardProps) {
  const { isLoading, can } = usePermissions();

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="w-6 h-6 animate-spin text-gray-400" />
      </div>
    );
  }

  if (!can(moduleKey, minLevel)) {
    // The same screen as an address the profile cannot open (RoleGate): what, why and who to ask.
    return <AccessDenied need={{ modules: [moduleKey], ...(minLevel === 2 ? { level: 2 as const } : {}) }} />;
  }

  return <>{children}</>;
}
