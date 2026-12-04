// Texts of the quick diagnostic, one module per language. Keys are the ids used in page.tsx
// (framework, category and question ids; recommendations by `<questionId>-<answer>`).
export interface DiagnosticContent {
  frameworkCategories: Record<string, string>;
  /** Only the frameworks whose name changes with the language. */
  frameworkNames: Record<string, string>;
  frameworks: Record<string, { subtitle: string; description: string }>;
  categories: Record<string, { label: string; short: string }>;
  questions: Record<string, string>;
  recommendations: Record<string, { title: string; effort: string }>;
}
