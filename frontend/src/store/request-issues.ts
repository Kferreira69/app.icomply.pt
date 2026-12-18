import { create } from 'zustand';
import type { AccessIssueKind } from '@/lib/access-errors';

/**
 * The requests of the page that were refused (or not found), collected in one place by the request cache
 * (providers.tsx), so that the page can say why a block is empty instead of leaving it blank.
 * Each entry belongs to the address it happened on and to its query, and leaves when the query answers.
 */
export interface RequestIssue { kind: AccessIssueKind; pathname: string; request: string }

interface RequestIssuesState {
  issues: Record<string, RequestIssue>;
  report: (queryHash: string, issue: RequestIssue) => void;
  resolve: (queryHash: string) => void;
  dismiss: (pathname: string) => void;
}

export const useRequestIssues = create<RequestIssuesState>((set) => ({
  issues: {},
  report: (queryHash, issue) => set((s) => ({ issues: { ...s.issues, [queryHash]: issue } })),
  resolve: (queryHash) => set((s) => {
    if (!(queryHash in s.issues)) return s;
    const { [queryHash]: _gone, ...rest } = s.issues;
    return { issues: rest };
  }),
  dismiss: (pathname) => set((s) => ({
    issues: Object.fromEntries(Object.entries(s.issues).filter(([, i]) => i.pathname !== pathname)),
  })),
}));
