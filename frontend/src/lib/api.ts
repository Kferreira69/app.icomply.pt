import axios, { AxiosError, InternalAxiosRequestConfig } from 'axios';
import { useAuthStore, secondsUntilExpiry } from '@/store/auth-store';
import { markBrowserSession } from '@/lib/browser-session';
import { cookieLocale } from '@/i18n/format';

const BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';

/** The API of this environment, for the commands the screens show (agents and probes call it directly). */
export const API_BASE_URL = BASE_URL;

export const api = axios.create({
  baseURL: BASE_URL,
  headers: { 'Content-Type': 'application/json' },
  timeout: 30000,
  withCredentials: true, // send & receive HttpOnly cookies
});

/**
 * Minimum seconds remaining before we proactively refresh the access token.
 * 10 minutes — gives plenty of runway for in-flight requests.
 */
const PROACTIVE_REFRESH_THRESHOLD_SEC = 10 * 60;

/** The refresh under way, shared by every request that needs it. */
let refreshing: Promise<string | null> | null = null;
/** Pending while this tab changes its own password: the answer brings the next session. */
let nextSession: Promise<unknown> | null = null;

type SessionConfig = InternalAxiosRequestConfig & { _retry?: boolean; _replacesSession?: boolean };

/** The chosen language, sent with every request so the backend can answer in it. */
const languageHeader = () => ({ 'Accept-Language': cookieLocale() });

function refreshOnce(): Promise<string | null> {
  refreshing ??= doTokenRefresh().finally(() => { refreshing = null; });
  return refreshing;
}

/** Runs a request that ends the current session and answers with a new one. */
async function renewingSession(url: string, method: 'post' | 'patch', data: unknown) {
  const request = api
    .request<{ accessToken?: string; refreshToken?: string; message?: string }>({ url, method, data, _replacesSession: true } as object)
    .then((res) => {
      const { accessToken, refreshToken } = res.data;
      if (accessToken && refreshToken) useAuthStore.getState().setTokens(accessToken, refreshToken);
      return res;
    });
  nextSession = request.catch(() => undefined);
  try {
    return await request;
  } finally {
    nextSession = null;
  }
}

/**
 * Attempts to silently refresh the access token using the stored refresh token.
 * Returns the new access token on success, or null on failure.
 */
async function doTokenRefresh(): Promise<string | null> {
  const { refreshToken, setTokens, logout, rememberMe } = useAuthStore.getState();
  if (!refreshToken) return null;

  try {
    const res = await axios.post(`${BASE_URL}/auth/refresh`, { refreshToken }, { headers: languageHeader() });
    const { accessToken, refreshToken: newRefreshToken } = res.data;
    const nextRefresh = newRefreshToken || refreshToken;
    // Preserve the rememberMe flag across refreshes
    setTokens(accessToken, nextRefresh, rememberMe);
    markBrowserSession();
    return accessToken as string;
  } catch {
    // The session may be in the middle of being replaced (own password change, here or in another tab).
    await new Promise((resolve) => setTimeout(resolve, 1000));
    const current = useAuthStore.getState();
    if (current.refreshToken !== refreshToken) return current.accessToken;
    if (nextSession) return null;
    logout();
    // the sign-in screen says why the person is back there
    if (typeof window !== 'undefined') window.location.href = '/login?reason=expired';
    return null;
  }
}

// ── Request interceptor: attach JWT + proactive refresh ─────
api.interceptors.request.use(async (config: InternalAxiosRequestConfig) => {
  if (typeof window === 'undefined') return config;

  config.headers['Accept-Language'] = cookieLocale();

  const { accessToken } = useAuthStore.getState();
  if (!accessToken) return config;

  // Proactive refresh: if token expires in less than 10 minutes, refresh now
  // before attaching it to the request.
  const secsLeft = secondsUntilExpiry(accessToken);
  if (secsLeft > 0 && secsLeft < PROACTIVE_REFRESH_THRESHOLD_SEC && !(config as SessionConfig)._replacesSession) {
    const newToken = await refreshOnce();
    if (newToken) {
      config.headers.Authorization = `Bearer ${newToken}`;
      return config;
    }
  }

  config.headers.Authorization = `Bearer ${accessToken}`;
  return config;
});

// ── Response interceptor: handle 401 / reactive token refresh
api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const original = error.config as SessionConfig;

    // A refused sign-in is an answer about what was typed, not about a session.
    if (error.response?.status === 401 && !original._retry && original.url !== '/auth/login') {
      original._retry = true;

      if (nextSession && !original._replacesSession) await nextSession;

      // The session may already have been replaced since this request left.
      const current = useAuthStore.getState().accessToken;
      const replaced = current && original.headers.Authorization !== `Bearer ${current}`;
      const newToken = replaced ? current : await refreshOnce();

      if (newToken) {
        original.headers.Authorization = `Bearer ${newToken}`;
        return api(original);
      }
    }

    return Promise.reject(error);
  },
);

// ── Pages open to visitors without account ───────────────────
// No session is sent, even when the visitor happens to be signed in (a report must not travel with the reporter's
// token or cookie), and a failure never ends in the login screen.
const publicApi = axios.create({
  baseURL: BASE_URL,
  headers: { 'Content-Type': 'application/json' },
  timeout: 30000,
  withCredentials: false,
});
publicApi.interceptors.request.use((config) => {
  if (typeof window !== 'undefined') config.headers['Accept-Language'] = cookieLocale();
  return config;
});

// ── Typed API helpers ────────────────────────────────────────

export const authApi = {
  login: (email: string, password: string, totpCode?: string, rememberMe?: boolean) =>
    api.post('/auth/login', { email, password, ...(totpCode && { totpCode }), ...(rememberMe && { rememberMe }) }),
  logout: (refreshToken?: string | null) => api.post('/auth/logout', refreshToken ? { refreshToken } : {}),
  me: () => api.get('/auth/me'),
  forgotPassword: (email: string) => api.post('/auth/forgot-password', { email }),
  resetPassword: (data: { token: string; password: string }) =>
    api.post('/auth/reset-password', data),
  acceptInvite: (data: { token: string; password: string; firstName?: string; lastName?: string }) =>
    api.post('/auth/accept-invite', data),
  changePassword: (currentPassword: string, newPassword: string) =>
    renewingSession('/auth/change-password', 'patch', { currentPassword, newPassword }),
  // 2FA
  get2FAStatus:  ()              => api.get('/auth/2fa/status'),
  setup2FA:      ()              => api.post('/auth/2fa/setup', {}),
  verify2FA:     (token: string) => api.post('/auth/2fa/verify', { token }),
  disable2FA:    (token: string) => api.post('/auth/2fa/disable', { token }),
  regenerateRecoveryCodes: (token: string) => api.post('/auth/2fa/recovery-codes', { token }),
  validate2FA:   (token: string) => api.post('/auth/2fa/validate', { token }),
};

export const orgApi = {
  getCurrent: () => api.get('/organizations/my'),
  myOrg: () => api.get('/organizations/my'),
  dashboard: () => api.get('/organizations/my/dashboard'),
  update: (data: any) => api.patch('/organizations/my', data),
};

export const usersApi = {
  list: (params?: any) => api.get('/users', { params }),
  get: (id: string) => api.get(`/users/${id}`),
  invite: (data: any) => api.post('/users', data),
  update: (id: string, data: any) => api.patch(`/users/${id}`, data),
  suspend: (id: string) => api.patch(`/users/${id}/suspend`),
  reactivate: (id: string) => api.patch(`/users/${id}/reactivate`),
  setOrgRole: (id: string, orgRoleId: string | null) => api.patch(`/users/${id}/org-role`, { orgRoleId }),
  remove: (id: string) => api.delete(`/users/${id}`),
  seats: () => api.get<{ used: number; limit: number | null }>('/users/seats'),
  /** currentPassword: the administrator's own, asked when the account is another administrator's. */
  setPassword: (id: string, password: string, currentPassword?: string) => {
    const data = { password, ...(currentPassword && { currentPassword }) };
    // Setting one's own password this way also renews the session.
    return id === useAuthStore.getState().user?.id
      ? renewingSession(`/users/${id}/set-password`, 'post', data)
      : api.post(`/users/${id}/set-password`, data);
  },
  sendPasswordLink: (id: string) => api.post(`/users/${id}/password-link`),
  changePassword: (currentPassword: string, newPassword: string) =>
    renewingSession('/users/me/change-password', 'post', { currentPassword, newPassword }),
  resendInvite: (id: string) => api.post(`/users/${id}/resend-invite`),
  reset2FA: (id: string, currentPassword?: string) => api.patch(`/users/${id}/reset-2fa`, currentPassword ? { currentPassword } : {}),
  uploadAvatar: (file: File) => {
    const form = new FormData();
    form.append('file', file);
    return api.post('/users/me/avatar', form, {
      headers: { 'Content-Type': undefined },
    });
  },
};

export const frameworksApi = {
  list: () => api.get('/frameworks'),
  get: (id: string) => api.get(`/frameworks/${id}`),
  controls: (id: string) => api.get(`/frameworks/${id}/controls`),
  templates: (id: string) => api.get(`/frameworks/${id}/templates`),
};

export const diagnosticsApi = {
  questions: (params?: { category?: string; frameworks?: string }) =>
    api.get('/diagnostics/questions', { params }),
  startRun: (data?: any) => api.post('/diagnostics/runs', data || {}),
  listRuns: () => api.get('/diagnostics/runs'),
  getRun: (id: string) => api.get(`/diagnostics/runs/${id}`),
  submitAnswers: (runId: string, data: any) =>
    api.post(`/diagnostics/runs/${runId}/answers`, data),
  platformHealth: () => api.get('/diagnostics/platform-health'),
};

export const projectsApi = {
  list: (params?: any) => api.get('/projects', { params }),
  get: (id: string) => api.get(`/projects/${id}`),
  getOne: (id: string) => api.get(`/projects/${id}`),
  stats: (id: string) => api.get(`/projects/${id}/stats`),
  create: (data: any) => api.post('/projects', data),
  update: (id: string, data: any) => api.patch(`/projects/${id}`, data),
};

export const tasksApi = {
  list: (params?: any) => api.get('/tasks', { params }),
  get: (id: string) => api.get(`/tasks/${id}`),
  create: (data: any) => api.post('/tasks', data),
  update: (id: string, data: any) => api.patch(`/tasks/${id}`, data),
  addComment: (id: string, content: string) =>
    api.post(`/tasks/${id}/comments`, { content }),
  bulkUpdateStatus: (ids: string[], status: string) =>
    api.patch('/tasks/bulk/status', { ids, status }),
  assignees: () => api.get('/tasks/assignees'),
  bulkAssign: (ids: string[], assigneeId: string | null) =>
    api.patch('/tasks/bulk/assignee', { ids, assigneeId }),
  addDependency: (id: string, blockingTaskId: string) =>
    api.post(`/tasks/${id}/dependencies`, { blockingTaskId }),
  removeDependency: (id: string, blockingTaskId: string) =>
    api.delete(`/tasks/${id}/dependencies/${blockingTaskId}`),
};

export const risksApi = {
  list:            (params?: any)             => api.get('/risks', { params }),
  get:             (id: string)               => api.get(`/risks/${id}`),
  heatmap:         ()                         => api.get('/risks/heatmap'),
  create:          (data: any)                => api.post('/risks', data),
  update:          (id: string, data: any)    => api.patch(`/risks/${id}`, data),
  updateTreatment: (id: string, data: any)    => api.patch(`/risks/${id}/treatment`, data),
  acceptRisk:      (id: string, data: any)    => api.post(`/risks/${id}/accept`, data),
  history:         (id: string)               => api.get(`/risks/${id}/history`),
};

/** A file instead of JSON; files take longer than the default timeout allows. */
const fileResponse = { responseType: 'blob' as const, timeout: 120000 };

export const evidenceApi = {
  list: (params?: any) => api.get('/evidence', { params }),
  get: (id: string) => api.get(`/evidence/${id}`),
  gapAnalysis: (frameworkId: string) =>
    api.get('/evidence/gap-analysis', { params: { frameworkId } }),
  upload: (formData: FormData) =>
    api.post('/evidence/upload', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }),
  updateStatus:  (id: string, status: string)         => api.patch(`/evidence/${id}/status`, { status }),
  bulkStatus:    (ids: string[], status: string)       => api.patch('/evidence/bulk/status', { ids, status }),
  download:      (id: string)                          => api.get<Blob>(`/evidence/${id}/download`, fileResponse),
};

export const supportAttachmentsApi = {
  download: (id: string) => api.get<Blob>(`/support-tickets/attachments/${id}/download`, fileResponse),
};

export const auditsApi = {
  list: (params?: any) => api.get('/audits', { params }),
  get: (id: string) => api.get(`/audits/${id}`),
  getOne: (id: string) => api.get(`/audits/${id}`),
  create: (data: any) => api.post('/audits', data),
  update: (id: string, data: any) => api.patch(`/audits/${id}`, data),
  updateStatus: (id: string, data: any) => api.patch(`/audits/${id}/status`, data),
  listFindings: (params?: { auditId?: string; status?: string }) =>
    api.get('/audits/findings', { params }),
  createFinding: (auditId: string, data: any) =>
    api.post(`/audits/${auditId}/findings`, data),
  updateFinding: (id: string, data: any) =>
    api.patch(`/audits/findings/${id}`, data),
  documentRequests: (id: string) => api.get(`/audits/${id}/document-requests`),
  requestDocuments: (id: string, data: { recipient: string; documents: string; language?: string; deadline?: string }) =>
    api.post(`/audits/${id}/document-requests`, data),
};

export const capaApi = {
  list: (params?: any) => api.get('/capa', { params }),
  get: (id: string) => api.get(`/capa/${id}`),
  options: () => api.get('/capa/options'),
  create: (data: any) => api.post('/capa', data),
  update: (id: string, data: any) => api.patch(`/capa/${id}`, data),
};

export const reportsApi = {
  list:            ()                           => api.get('/reports'),
  get:             (id: string)                 => api.get(`/reports/${id}`),
  summary:         (filters?: { projectId?: string; frameworkId?: string; from?: string; to?: string }) =>
    api.get('/reports/summary', { params: filters }),
  options:         ()                           => api.get('/reports/options'),
  generate:        (data: any)                  => api.post('/reports/generate', data),
  download:        (id: string)                 => api.get(`/reports/${id}/download`, { responseType: 'blob' }),
  remove:          (id: string)                 => api.delete(`/reports/${id}`),
  listSchedules:   ()                           => api.get('/reports/schedules/list'),
  createSchedule:  (data: any)                  => api.post('/reports/schedules', data),
  updateSchedule:  (id: string, data: any)      => api.put(`/reports/schedules/${id}`, data),
  removeSchedule:  (id: string)                 => api.delete(`/reports/schedules/${id}`),
  runSchedule:     (id: string)                 => api.post(`/reports/schedules/${id}/run`),
  // Advanced Reporting add-on: saved reports and comparison between periods.
  features:         ()                          => api.get('/reports/advanced/features'),
  advancedOverview: (compare: string)           => api.get('/reports/advanced/overview', { params: { compare } }),
  definitions:      ()                          => api.get('/reports/advanced/definitions'),
  createDefinition: (data: any)                 => api.post('/reports/advanced/definitions', data),
  updateDefinition: (id: string, data: any)     => api.patch(`/reports/advanced/definitions/${id}`, data),
  removeDefinition: (id: string)                => api.delete(`/reports/advanced/definitions/${id}`),
  previewDefinition: (config: any)              => api.post('/reports/advanced/preview', { config }),
  generateDefinition: (id: string, format: string, language?: string) =>
    api.post(`/reports/advanced/definitions/${id}/generate`, { format, language }),
};

export const excelImportApi = {
  upload: (file: File, type: string, projectId?: string) => {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('type', type);
    if (projectId) formData.append('projectId', projectId);
    return api.post('/excel-import/upload', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
  },
  uploadForm: (formData: FormData) =>
    api.post('/excel-import/upload', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }),
  list: (params?: any) => api.get('/excel-import/history', { params }),
  history: () => api.get('/excel-import/history'),
  status: (id: string) => api.get(`/excel-import/${id}`),
  downloadTemplate: (type: string) =>
    api.get('/excel-import/template', { params: { type }, responseType: 'blob' }),
  template: (type: string) =>
    api.get('/excel-import/template', { params: { type }, responseType: 'blob' }),
};

export const auditLogsApi = {
  list: (params?: any) => api.get('/audit-logs', { params }),
};

export const notificationsApi = {
  list:              (params?: { page?: number; limit?: number; unreadOnly?: boolean; category?: 'tasks' | 'risks' | 'evidence' | 'capa' }) => api.get('/notifications', { params }),
  unreadCount:       ()              => api.get('/notifications/unread-count'),
  markAsRead:        (id: string)    => api.patch(`/notifications/${id}/read`),
  markAllAsRead:     ()              => api.patch('/notifications/read-all'),
  remove:            (id: string)    => api.delete(`/notifications/${id}`),
  getPreferences:    ()              => api.get('/notifications/preferences'),
  updatePreferences: (preferences: Array<{ type: string; inApp: boolean; email: boolean }>) =>
    api.patch('/notifications/preferences', { preferences }),
  getSettings:       ()              => api.get('/notifications/settings'),
  updateSettings:    (settings: { emailEnabled: boolean; frequency: string; days: string[]; time: string }) =>
    api.patch('/notifications/settings', settings),
};

// ── Vendor Questionnaires ─────────────────────────────────────

export const vendorQuestionnaireApi = {
  create:       (vendorId: string, data: any) => api.post(`/vendor-questionnaires/vendors/${vendorId}`, data),
  list:         (vendorId: string)            => api.get(`/vendor-questionnaires/vendors/${vendorId}`),
  rotateLink:   (id: string)                  => api.post(`/vendor-questionnaires/${id}/link/rotate`),
  setLink:      (id: string, data: { enabled?: boolean; expiresAt?: string | null }) => api.patch(`/vendor-questionnaires/${id}/link`, data),
  getPublic:    (token: string)               => fetch(`${BASE_URL}/vendor-questionnaires/public/${token}`, { headers: languageHeader() }).then(r => r.json()),
  submitPublic: (token: string, data: any)    => fetch(`${BASE_URL}/vendor-questionnaires/public/${token}/submit`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...languageHeader() },
    body: JSON.stringify(data),
  }).then(r => r.json()),
  uploadPublic: (token: string, file: File) => {
    const body = new FormData();
    body.append('file', file);
    return fetch(`${BASE_URL}/vendor-questionnaires/public/${token}/attachments`, { method: 'POST', headers: languageHeader(), body }).then(r => r.json());
  },
  removePublic: (token: string, attachmentId: string) =>
    fetch(`${BASE_URL}/vendor-questionnaires/public/${token}/attachments/${attachmentId}`, { method: 'DELETE', headers: languageHeader() }).then(r => r.json()),
  applyScore:     (id: string) => api.post(`/vendor-questionnaires/${id}/apply-score`),
  download:       (id: string, attachmentId: string) =>
    api.get<Blob>(`/vendor-questionnaires/${id}/attachments/${attachmentId}`, { responseType: 'blob' }),
  features:       ()                          => api.get('/vendor-questionnaires/features'),
  templates:      ()                          => api.get('/vendor-questionnaires/templates'),
  createTemplate: (data: any)                 => api.post('/vendor-questionnaires/templates', data),
  updateTemplate: (id: string, data: any)     => api.patch(`/vendor-questionnaires/templates/${id}`, data),
  removeTemplate: (id: string)                => api.delete(`/vendor-questionnaires/templates/${id}`),
};

export const policiesApi = {
  list: (params?: { status?: string; category?: string }) => api.get('/policies', { params }),
  get: (id: string) => api.get(`/policies/${id}`),
  stats: () => api.get('/policies/stats'),
  create: (data: any) => api.post('/policies', data),
  update: (id: string, data: any) => api.patch(`/policies/${id}`, data),
  remove: (id: string) => api.delete(`/policies/${id}`),
  submitForReview: (id: string) => api.post(`/policies/${id}/submit`),
  approve: (id: string) => api.post(`/policies/${id}/approve`),
  archive: (id: string) => api.post(`/policies/${id}/archive`),
  revertToDraft: (id: string) => api.post(`/policies/${id}/revert`),
  acknowledge: (id: string) => api.post(`/policies/${id}/acknowledge`),
  acknowledgmentStatus: (id: string) => api.get(`/policies/${id}/acknowledgment-status`),
  // Attachments — multipart; `Content-Type: undefined` lets the browser set the boundary.
  addAttachment: (id: string, form: FormData) =>
    api.post(`/policies/${id}/attachments`, form, { headers: { 'Content-Type': undefined } }),
  addAttachmentVersion: (id: string, attId: string, form: FormData) =>
    api.post(`/policies/${id}/attachments/${attId}/versions`, form, { headers: { 'Content-Type': undefined } }),
  attachmentFile: (id: string, attId: string, versionId?: string) =>
    api.get<Blob>(`/policies/${id}/attachments/${attId}/file`, { params: { versionId }, responseType: 'blob' }),
  removeAttachment: (id: string, attId: string) => api.delete(`/policies/${id}/attachments/${attId}`),
};

// ── Quality documents (controlled documents, ISO 9001 §7.5) ────
export const qualityDocumentsApi = {
  standards: () => api.get('/quality-documents/standards'),
  list: (params?: { standard?: string; clause?: string; status?: string; docType?: string }) =>
    api.get('/quality-documents', { params }),
  get: (id: string) => api.get(`/quality-documents/${id}`),
  // `Content-Type: undefined` lets the browser set the multipart boundary.
  create: (form: FormData) =>
    api.post('/quality-documents', form, { headers: { 'Content-Type': undefined } }),
  addVersion: (id: string, form: FormData) =>
    api.post(`/quality-documents/${id}/versions`, form, { headers: { 'Content-Type': undefined } }),
  update: (id: string, data: any) => api.patch(`/quality-documents/${id}`, data),
  submit: (id: string) => api.post(`/quality-documents/${id}/submit`),
  approve: (id: string) => api.post(`/quality-documents/${id}/approve`),
  obsolete: (id: string) => api.post(`/quality-documents/${id}/obsolete`),
  revert: (id: string) => api.post(`/quality-documents/${id}/revert`),
  file: (id: string, versionId?: string) =>
    api.get<Blob>(`/quality-documents/${id}/file`, { params: { versionId }, responseType: 'blob' }),
  remove: (id: string) => api.delete(`/quality-documents/${id}`),
};

export const gdprApi = {
  dashboard: () => api.get('/gdpr/dashboard'),
  // ROPA / Processing Activities
  activities: {
    list: (params?: { status?: string }) => api.get('/gdpr/activities', { params }),
    get: (id: string) => api.get(`/gdpr/activities/${id}`),
    create: (data: any) => api.post('/gdpr/activities', data),
    update: (id: string, data: any) => api.patch(`/gdpr/activities/${id}`, data),
    remove: (id: string) => api.delete(`/gdpr/activities/${id}`),
    ropaReport: () => api.get('/gdpr/activities/ropa-report'),
  },
  // DPIAs
  dpias: {
    list: (params?: { status?: string }) => api.get('/gdpr/dpias', { params }),
    get: (id: string) => api.get(`/gdpr/dpias/${id}`),
    create: (data: any) => api.post('/gdpr/dpias', data),
    update: (id: string, data: any) => api.patch(`/gdpr/dpias/${id}`, data),
    remove: (id: string) => api.delete(`/gdpr/dpias/${id}`),
    features: () => api.get('/gdpr/dpias/features'),
  },
  // Breach Notifications
  breaches: {
    list: () => api.get('/gdpr/breaches'),
    get: (id: string) => api.get(`/gdpr/breaches/${id}`),
    create: (data: any) => api.post('/gdpr/breaches', data),
    update: (id: string, data: any) => api.patch(`/gdpr/breaches/${id}`, data),
    remove: (id: string) => api.delete(`/gdpr/breaches/${id}`),
  },
  // DSAR — Data Subject Access Requests
  dsar: {
    stats:        ()                        => api.get('/gdpr/dsar/stats'),
    list:         (params?: { status?: string }) => api.get('/gdpr/dsar', { params }),
    get:          (id: string)              => api.get(`/gdpr/dsar/${id}`),
    create:       (data: any)               => api.post('/gdpr/dsar', data),
    update:       (id: string, data: any)   => api.patch(`/gdpr/dsar/${id}`, data),
    remove:       (id: string)              => api.delete(`/gdpr/dsar/${id}`),
    features:     ()                        => api.get('/gdpr/dsar/features'),
    handlers:     ()                        => api.get('/gdpr/dsar/handlers'),
    verifications: ()                       => api.get('/gdpr/dsar/verifications'),
    file:         (id: string)              => api.get(`/gdpr/dsar/${id}/file`),
    identity:     (id: string, data: any)   => api.post(`/gdpr/dsar/${id}/identity`, data),
    extend:       (id: string, data: any)   => api.post(`/gdpr/dsar/${id}/extend`, data),
    respond:      (id: string, data: any)   => api.post(`/gdpr/dsar/${id}/response`, data),
    upload:       (id: string, file: File)  => {
      const form = new FormData();
      form.append('file', file);
      return api.post(`/gdpr/dsar/${id}/attachments`, form, { headers: { 'Content-Type': 'multipart/form-data' } });
    },
    download:     (id: string, fileId: string) => api.get(`/gdpr/dsar/${id}/attachments/${fileId}`, { responseType: 'blob' }),
    removeFile:   (id: string, fileId: string) => api.delete(`/gdpr/dsar/${id}/attachments/${fileId}`),
    publicInfo:   (orgSlug: string)         => fetch(`${BASE_URL}/gdpr/dsar/public/${orgSlug}`, { headers: languageHeader() }).then(r => r.json()),
    submitPublic: (orgSlug: string, data: any) => fetch(`${BASE_URL}/gdpr/dsar/public/${orgSlug}/submit`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...languageHeader() }, body: JSON.stringify(data) }).then(r => r.json()),
  },
  // Consent Records
  consent: {
    list: (params?: { status?: string }) => api.get('/gdpr/consent', { params }),
    get: (id: string) => api.get(`/gdpr/consent/${id}`),
    create: (data: any) => api.post('/gdpr/consent', data),
    update: (id: string, data: any) => api.patch(`/gdpr/consent/${id}`, data),
    withdraw: (id: string) => api.post(`/gdpr/consent/${id}/withdraw`, {}),
    remove: (id: string) => api.delete(`/gdpr/consent/${id}`),
  },
};

export const nis2Api = {
  dashboard: () => api.get('/nis2/dashboard'),
  updateMeasure: (measureCode: string, data: any) => api.patch(`/nis2/measures/${measureCode}`, data),
  bulkUpdate: (updates: Array<{ measureCode: string; status: string }>) =>
    api.patch('/nis2/measures', { updates }),
};


export const vendorsApi = {
  dashboard: () => api.get('/vendors/dashboard'),
  list: (params?: {
    status?: string; riskLevel?: string; category?: string;
    dataProcessor?: string; unassessed?: string;
    page?: number; limit?: number;
  }) => api.get('/vendors', { params }),
  get: (id: string) => api.get(`/vendors/${id}`),
  create: (data: any) => api.post('/vendors', data),
  update: (id: string, data: any) => api.patch(`/vendors/${id}`, data),
  remove: (id: string) => api.delete(`/vendors/${id}`),
  addAssessment: (id: string, data: { score: number; findings?: string }) =>
    api.post(`/vendors/${id}/assessments`, data),
  exportCsv: () => api.get('/vendors/export/csv', { responseType: 'blob' }),
  listAssessments: () => api.get('/vendors/assessments'),
  createAssessment: (data: { vendorId: string; score: number; riskLevel?: string; findings?: string }) =>
    api.post('/vendors/assessments', data),
  updateAssessment: (id: string, data: { score?: number; riskLevel?: string; findings?: string }) =>
    api.patch(`/vendors/assessments/${id}`, data),
};

export const soaApi = {
  dashboard: () => api.get('/soa/dashboard'),
  list: (theme?: string) => api.get('/soa', { params: theme ? { theme } : {} }),
  update: (controlCode: string, data: any) => api.patch(`/soa/${encodeURIComponent(controlCode)}`, data),
  bulkUpdate: (updates: any[]) => api.patch('/soa/bulk', { updates }),
  exportCsv: () => api.get('/soa/export/csv', { responseType: 'blob' }),
};

export const doraApi = {
  dashboard: () => api.get('/dora/dashboard'),
  // Incidents
  listIncidents: (params?: { severity?: string; status?: string; category?: string }) =>
    api.get('/dora/incidents', { params }),
  getIncident: (id: string) => api.get(`/dora/incidents/${id}`),
  createIncident: (data: any) => api.post('/dora/incidents', data),
  updateIncident: (id: string, data: any) => api.patch(`/dora/incidents/${id}`, data),
  deleteIncident: (id: string) => api.delete(`/dora/incidents/${id}`),
  // Tests
  listTests: (params?: { testType?: string; status?: string }) =>
    api.get('/dora/tests', { params }),
  createTest: (data: any) => api.post('/dora/tests', data),
  updateTest: (id: string, data: any) => api.patch(`/dora/tests/${id}`, data),
  deleteTest: (id: string) => api.delete(`/dora/tests/${id}`),
};

export const whistleblowApi = {
  // Public (no auth)
  submit: (orgSlug: string, data: any) =>
    publicApi.post(`/whistleblow/submit/${encodeURIComponent(orgSlug)}`, data),
  checkStatus: (token: string) => publicApi.post('/whistleblow/status/check', { token }),
  conversation: (token: string) => publicApi.post('/whistleblow/status/conversation', { token }),
  // `Content-Type: undefined` lets the browser set the multipart boundary.
  sendMessage: (form: FormData) =>
    publicApi.post('/whistleblow/status/messages', form, { headers: { 'Content-Type': undefined }, timeout: 120000 }),
  reporterFile: (token: string, fileId: string) =>
    publicApi.post<Blob>('/whistleblow/status/file', { token, fileId }, fileResponse),

  // Protected
  dashboard: () => api.get('/whistleblow/dashboard'),
  listReports: (params?: any) => api.get('/whistleblow/reports', { params }),
  getReport: (id: string) => api.get(`/whistleblow/reports/${id}`),
  updateReport: (id: string, data: any) =>
    api.patch(`/whistleblow/reports/${id}`, data),
  addNote: (id: string, note: string) =>
    api.post(`/whistleblow/reports/${id}/notes`, { note }),
  channel: () => api.get('/whistleblow/channel'),
  saveChannel: (data: { officerId: string; deputyId: string | null; handlerIds: string[] }) =>
    api.put('/whistleblow/channel', data),
  setCaseTeam: (id: string, data: { handlerId: string | null; supportIds: string[]; reason?: string }) =>
    api.put(`/whistleblow/reports/${id}/team`, data),
  declareConflict: (id: string, data: { userId?: string; reason: string }) =>
    api.post(`/whistleblow/reports/${id}/conflict`, data),
  caseTrail: (id: string) => api.get(`/whistleblow/reports/${id}/trail`),
  messages: (id: string) => api.get(`/whistleblow/reports/${id}/messages`),
  addMessage: (id: string, form: FormData) =>
    api.post(`/whistleblow/reports/${id}/messages`, form, { headers: { 'Content-Type': undefined }, timeout: 120000 }),
  messageFile: (id: string, fileId: string) =>
    api.get<Blob>(`/whistleblow/reports/${id}/files/${fileId}`, fileResponse),
  menacReport: (year?: number) =>
    api.get('/whistleblow/menac', { params: year ? { year } : {} }),

  // Code of Conduct
  listConduct: () => api.get('/whistleblow/conduct'),
  getConduct: (id: string) => api.get(`/whistleblow/conduct/${id}`),
  createConduct: (data: any) => api.post('/whistleblow/conduct', data),
  updateConduct: (id: string, data: any) =>
    api.patch(`/whistleblow/conduct/${id}`, data),
  acknowledgeConduct: (id: string) =>
    api.post(`/whistleblow/conduct/${id}/acknowledge`),

  // Training
  listTrainings: () => api.get('/whistleblow/trainings'),
  createTraining: (data: any) => api.post('/whistleblow/trainings', data),
  updateTraining: (id: string, data: any) =>
    api.patch(`/whistleblow/trainings/${id}`, data),
  markAttendance: (
    trainingId: string,
    userId: string,
    data: { attended: boolean; score?: number; certificateUrl?: string },
  ) => api.patch(`/whistleblow/trainings/${trainingId}/attendance/${userId}`, data),
};

export const trustCenterApi = {
  getPublic: (slug: string) => publicApi.get(`/trust-center/public/${slug}`),
  getSettings: () => api.get('/trust-center/settings'),
  updateSettings: (data: any) => api.patch('/trust-center/settings', data),
};

export const permissionsApi = {
  getMyPermissions: () => api.get('/permissions/me'),
  getUserPermissions: (userId: string) => api.get(`/permissions/${userId}`),
  setUserPermissions: (userId: string, permissions: Array<{ module: string; level: number }>) =>
    api.put(`/permissions/${userId}`, { permissions }),
};

export const aiAssistantApi = {
  chat:           (messages: Array<{ role: 'user' | 'assistant'; content: string }>, currentModule?: string) =>
    api.post('/ai-assistant/chat', { messages, currentModule }),
  generatePolicy: (data: { policyType: string; framework: string; language?: string }) =>
    api.post('/ai-assistant/generate-policy', data),
  gapAnalysis:    (data: { framework: string }) =>
    api.post('/ai-assistant/gap-analysis', data),
  auditPrep:      (data: { framework: string; auditType: string }) =>
    api.post('/ai-assistant/audit-prep', data),
};

export const translationsApi = {
  listOverrides: (locale?: string) =>
    api.get('/translations', { params: locale ? { locale } : {} }),
  getOverridesMap: (locale: string) =>
    api.get('/translations/overrides', { params: { locale } }),
  upsertOverride: (locale: string, key: string, value: string) =>
    api.put(`/translations/${locale}/${encodeURIComponent(key)}`, { value }),
  deleteOverride: (locale: string, key: string) =>
    api.delete(`/translations/${locale}/${encodeURIComponent(key)}`),
  history: (locale: string, key: string) =>
    api.get(`/translations/${locale}/${encodeURIComponent(key)}/history`),
  translate: (text: string, targetLang: string) =>
    api.post('/translations/translate', { text, targetLang }),
  translateBatch: (texts: string[], targetLang: string, sourceLang = 'PT') =>
    api.post('/translations/translate/batch', { texts, targetLang, sourceLang }),
};

// ── Website leads (backoffice) ────────────────────────────────

export const leadsApi = {
  list:   (params?: { status?: string; type?: string }) => api.get('/backoffice/leads', { params }),
  update: (id: string, data: { status?: string; notes?: string }) => api.patch(`/backoffice/leads/${id}`, data),
  remove: (id: string) => api.delete(`/backoffice/leads/${id}`),
  removeByEmail: (email: string) => api.post('/backoffice/leads/erase', { email }),
};

// ── Licensing (backoffice + self-service) ─────────────────────

export const licensingApi = {
  catalogue:       ()                               => api.get('/licensing/catalogue'),
  myLicense:       ()                               => api.get('/licensing/my'),
  myAddons:        ()                               => api.get('/licensing/my/addons'),
  myEvents:        ()                               => api.get('/licensing/my/events'),
  myFlags:         ()                               => api.get('/licensing/my/feature-flags'),
  myEntitlements:  ()                               => api.get('/licensing/my/entitlements'),
  wouldBlock:      ()                               => api.get('/licensing/entitlements/would-block'),
  keptExceptions:  ()                               => api.get('/licensing/entitlements/exceptions'),
  reconciliation:  ()                               => api.get('/licensing/entitlements/reconciliation'),
  setClientFlag:   (orgId: string, key: string, data: { enabled: boolean; expiresAt?: string }) => api.patch(`/licensing/clients/${orgId}/feature-flags/${key}`, data),
  stripeCheckout:  ()                               => api.post('/licensing/stripe/checkout', {}),
  myAccess:        ()                               => api.get('/licensing/my/access'),
  myPayment:       ()                               => api.get('/licensing/my/payment'),
  stripePortal:    ()                               => api.post('/licensing/stripe/portal', {}),
  stats:           ()                               => api.get('/licensing/stats'),
  listClients:     ()                               => api.get('/licensing/clients'),
  createClient:    (data: any)                      => api.post('/licensing/clients', data),
  getClient:       (orgId: string)                  => api.get(`/licensing/clients/${orgId}`),
  listOrgUsers:    (orgId: string)                  => api.get(`/licensing/clients/${orgId}/users`),
  inviteOrgUser:   (orgId: string, data: any)       => api.post(`/licensing/clients/${orgId}/users`, data),
  upsert:          (orgId: string, data: any)       => api.put(`/licensing/clients/${orgId}`, data),
  createInvoice:   (orgId: string, data: any)       => api.post(`/licensing/clients/${orgId}/invoices`, data),
  markPaid:        (invoiceId: string, data?: any)  => api.put(`/licensing/invoices/${invoiceId}/paid`, data || {}),
  toggleAddon:     (orgId: string, addonKey: string, enabled: boolean, prices: { price?: number; annualPrice?: number | null; expiresAt?: string | null } = {}) =>
    api.patch(`/licensing/clients/${orgId}/addons/${addonKey}`, { enabled, ...prices }),
  billingData:     (orgId: string)                  => api.get(`/licensing/clients/${orgId}/billing-data`),
  billingPreview:  (orgId: string)                  => api.get(`/licensing/clients/${orgId}/billing-preview`),
  myBillingPreview: ()                              => api.get('/licensing/my/billing-preview'),
  mySubscription:  ()                               => api.get('/licensing/my/subscription'),
  clientSubscription: (orgId: string)               => api.get(`/licensing/clients/${orgId}/subscription`),
  clientToCharge:  (orgId: string)                  => api.get(`/licensing/clients/${orgId}/subscription/to-charge`),
  clientCharge:    (orgId: string, total: number)   => api.post(`/licensing/clients/${orgId}/subscription/charge`, { total }, { timeout: 120000 }),
  clientCancel:    (orgId: string, kind: string, key?: string) => api.post(`/licensing/clients/${orgId}/subscription/cancel`, { kind, key }),
  clientKeep:      (orgId: string, kind: string, key?: string) => api.post(`/licensing/clients/${orgId}/subscription/keep`, { kind, key }),
  emitMoloni:      (invoiceId: string)              => api.post(`/licensing/invoices/${invoiceId}/moloni`, {}),
  cancelInvoice:   (invoiceId: string)              => api.put(`/licensing/invoices/${invoiceId}/cancel`, {}),
  // o Moloni é consultado artigo a artigo: pode demorar mais do que o tempo normal de um pedido
  moloniArticles:  ()                               => api.get('/licensing/moloni/articles', { timeout: 180000 }),
  createMoloniArticles: ()                          => api.post('/licensing/moloni/articles', {}, { timeout: 600000 }),
  runBilling:      ()                               => api.post('/licensing/billing/run', {}, { timeout: 180000 }),
  setFeatureFlag:  (orgId: string, key: string, enabled: boolean, expiresAt?: string) => api.patch(`/licensing/clients/${orgId}/feature-flags/${key}`, { enabled, expiresAt }),
  listAddonCatalogue: () => api.get('/licensing/catalogue/addons'),
  updateAddonCatalogueItem: (key: string, data: { costPrice?: number; marginMultiplier?: number; monthlyPrice?: number; annualPrice?: number; active?: boolean }) =>
    api.put(`/licensing/catalogue/addons/${key}`, data),
};

// ── Org Profile ───────────────────────────────────────────────

export const orgProfileApi = {
  getProfile:     ()             => api.get('/org-profile'),
  updateProfile:  (data: any)    => api.patch('/org-profile', data),
  listAddresses:  ()             => api.get('/org-profile/addresses'),
  upsertAddress:  (data: any)    => api.post('/org-profile/addresses', data),
  removeAddress:  (id: string)   => api.delete(`/org-profile/addresses/${id}`),
  listContacts:   ()             => api.get('/org-profile/contacts'),
  upsertContact:  (data: any)    => api.post('/org-profile/contacts', data),
  removeContact:  (id: string)   => api.delete(`/org-profile/contacts/${id}`),
};

// ── Webhooks ──────────────────────────────────────────────────

export const webhooksApi = {
  features:   ()              => api.get('/webhooks/features'),
  listEvents: ()              => api.get('/webhooks/events'),
  list:       ()              => api.get('/webhooks'),
  create:     (data: any)     => api.post('/webhooks', data),
  update:     (id: string, data: any) => api.put(`/webhooks/${id}`, data),
  remove:     (id: string)    => api.delete(`/webhooks/${id}`),
};

// ── API keys (integration API) ────────────────────────────────

export const apiKeysApi = {
  features: ()           => api.get('/api-keys/features'),
  list:     ()           => api.get('/api-keys'),
  create:   (data: any)  => api.post('/api-keys', data),
  revoke:   (id: string) => api.delete(`/api-keys/${id}`),
  requests: (id: string) => api.get(`/api-keys/${id}/requests`),
};

// ── SSO ───────────────────────────────────────────────────────

export const ssoApi = {
  getConfig:    ()          => api.get('/sso'),
  upsertConfig: (data: any) => api.put('/sso', data),
  test:         ()          => api.post('/sso/test', {}),
  disable:      ()          => api.delete('/sso'),
};

// ── DORA Register of Information ─────────────────────────────

export const doraRegisterApi = {
  dashboard: ()                          => api.get('/dora-register/dashboard'),
  list:      (params?: any)              => api.get('/dora-register', { params }),
  create:    (data: any)                 => api.post('/dora-register', data),
  update:    (id: string, data: any)     => api.put(`/dora-register/${id}`, data),
  remove:    (id: string)                => api.delete(`/dora-register/${id}`),
  exportCsv: ()                          => api.get('/dora-register/export/csv', { responseType: 'blob' }),
};

// ── NIS2 Incident Notifications ──────────────────────────────

export const nis2IncidentsApi = {
  list:           ()                              => api.get('/nis2-incidents'),
  get:            (id: string)                    => api.get(`/nis2-incidents/${id}`),
  getNca:         ()                              => api.get('/nis2-incidents/nca'),
  regime:         ()                              => api.get('/nis2-incidents/regime'),
  create:         (data: any)                     => api.post('/nis2-incidents', data),
  update:         (id: string, data: any)         => api.put(`/nis2-incidents/${id}`, data),
  submit:         (id: string, type: string)      => api.post(`/nis2-incidents/${id}/submit/${type}`, {}),
  generateReport: (id: string, type: string)      => api.get(`/nis2-incidents/${id}/report/${type}`),
};

// ── Auditor Portal ────────────────────────────────────────────

export const auditorPortalApi = {
  listSessions:   ()                              => api.get('/auditor-portal/sessions'),
  createSession:  (data: any)                     => api.post('/auditor-portal/sessions', data),
  deactivate:     (id: string)                    => api.delete(`/auditor-portal/sessions/${id}`),
  resendInvite:   (id: string)                    => api.post(`/auditor-portal/sessions/${id}/resend`),
  rotateLink:     (id: string)                    => api.post(`/auditor-portal/sessions/${id}/link/rotate`),
  setLink:        (id: string, data: { enabled?: boolean; expiresAt?: string | null }) => api.patch(`/auditor-portal/sessions/${id}/link`, data),
  respond:        (id: string, response: string)  => api.put(`/auditor-portal/requests/${id}/respond`, { response }),
  getPortal:      (token: string)                 => fetch(`${BASE_URL}/auditor-portal/public/${token}`, { headers: languageHeader() }).then(r => r.json()),
  createRequest:  (token: string, data: any)      => fetch(`${BASE_URL}/auditor-portal/public/${token}/request`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...languageHeader() }, body: JSON.stringify(data) }).then(r => r.json()),
  // plain axios: the auditor has no account, only the token in the link
  downloadEvidence: (token: string, id: string)   => axios.get<Blob>(`${BASE_URL}/auditor-portal/public/${token}/evidence/${id}/download`, { responseType: 'blob', headers: languageHeader() }),
};

// ── Management Body Liability ─────────────────────────────────

export const managementBodyApi = {
  getMembers:  ()                              => api.get('/management-body'),
  getSummary:  ()                              => api.get('/management-body/summary'),
  addMember:   (data: any)                     => api.post('/management-body', data),
  updateMember:(id: string, data: any)         => api.put(`/management-body/${id}`, data),
  removeMember:(id: string)                    => api.delete(`/management-body/${id}`),
  addAction:   (memberId: string, data: any)   => api.post(`/management-body/${memberId}/actions`, data),
  acknowledge: (actionId: string)              => api.put(`/management-body/actions/${actionId}/acknowledge`, {}),

  listMeetings:  ()                            => api.get('/management-body/meetings'),
  createMeeting: (data: any)                   => api.post('/management-body/meetings', data),
  updateMeeting: (id: string, data: any)       => api.patch(`/management-body/meetings/${id}`, data),
  deleteMeeting: (id: string)                  => api.delete(`/management-body/meetings/${id}`),
  saveMinutes:   (id: string, minutes: string, baseSavedAt: string | null) =>
    api.patch(`/management-body/meetings/${id}/minutes`, { minutes, baseSavedAt }),
  setAttendance: (meetingId: string, attendeeId: string, status: string) =>
    api.patch(`/management-body/meetings/${meetingId}/attendees/${attendeeId}`, { status }),
  addDecision:    (meetingId: string, data: any) => api.post(`/management-body/meetings/${meetingId}/decisions`, data),
  updateDecision: (id: string, data: any)        => api.patch(`/management-body/decisions/${id}`, data),
  deleteDecision: (id: string)                   => api.delete(`/management-body/decisions/${id}`),
  importBrowserMeeting: (meeting: object)        => api.post('/management-body/meetings/import', meeting),
};

// ── Board Reports ─────────────────────────────────────────────

export const boardReportsApi = {
  list:           ()                              => api.get('/board-reports'),
  get:            (id: string)                    => api.get(`/board-reports/${id}`),
  packData:       (id: string)                    => api.get(`/board-reports/${id}/pack-data`),
  create:         (data: any)                     => api.post('/board-reports', data),
  update:         (id: string, data: any)         => api.put(`/board-reports/${id}`, data),
  requestSignoff: (id: string, signers: any[])    => api.post(`/board-reports/${id}/request-signoff`, { signers }),
  sign:           (id: string)                    => api.post(`/board-reports/${id}/sign`),
  resend:         (id: string)                    => api.post(`/board-reports/${id}/resend`),
  withdraw:       (id: string)                    => api.post(`/board-reports/${id}/withdraw`),
  pdf:            (id: string)                    => api.get(`/board-reports/${id}/pdf`, { responseType: 'blob' }),
};

// ── Regulatory Intelligence Feed ──────────────────────────────

export const regulatoryFeedApi = {
  list:        (params?: any)   => api.get('/regulatory-feed', { params }),
  unreadCount: ()               => api.get('/regulatory-feed/unread-count'),
  markRead:    (id: string)     => api.put(`/regulatory-feed/${id}/read`, {}),
  markAllRead: ()               => api.put('/regulatory-feed/read-all', {}),
  archive:     (id: string, archived: boolean) => api.put(`/regulatory-feed/${id}/archive`, { archived }),
  features:    ()               => api.get('/regulatory-feed/features'),
  saveWatch:   (data: any)      => api.put('/regulatory-feed/watch', data),
  refresh:     ()               => api.post('/regulatory-feed/refresh', {}),
  taskOptions: ()               => api.get('/regulatory-feed/task-options'),
  registerChange: (id: string)  => api.post(`/regulatory-feed/${id}/change`, {}),
  createTask:  (id: string, data: any) => api.post(`/regulatory-feed/${id}/task`, data),
};

// ── Client Hub ────────────────────────────────────────────────

export const clientHubApi = {
  getDashboard: ()              => api.get('/client-hub'),
  addClient:    (data: any)     => api.post('/client-hub', data),
  removeClient: (id: string)    => api.delete(`/client-hub/${id}`),
};

// ── Audit Templates ───────────────────────────────────────────

export const auditTemplatesApi = {
  list:   (framework?: string) => api.get('/audit-templates', { params: { framework } }),
  create: (data: any)          => api.post('/audit-templates', data),
  update: (id: string, data: any) => api.patch(`/audit-templates/${id}`, data),
  remove: (id: string)         => api.delete(`/audit-templates/${id}`),
};

// ── RACI Matrix ───────────────────────────────────────────────

export type RaciRole = 'R' | 'A' | 'C' | 'I';
export type RaciEntityType =
  | 'CONTROL' | 'RISK' | 'POLICY' | 'AUDIT' | 'CAPA'
  | 'PROCESS' | 'VENDOR' | 'INCIDENT' | 'BOARD_REPORT' | 'PROJECT' | 'TASK';

export const raciApi = {
  people: () => api.get('/raci/people'),
  getForEntity: (entityType: RaciEntityType, entityId: string) =>
    api.get(`/raci/entity/${entityType}/${entityId}`),
  assign: (data: { entityType: RaciEntityType; entityId: string; userId: string; role: RaciRole; notes?: string }) =>
    api.post('/raci/assign', data),
  bulkSet: (entityType: RaciEntityType, entityId: string, assignments: Array<{ userId: string; role: RaciRole; notes?: string }>) =>
    api.post('/raci/bulk', { entityType, entityId, assignments }),
  remove: (id: string) => api.delete(`/raci/${id}`),
  getMyRoles: (entityType?: RaciEntityType) =>
    api.get('/raci/me', { params: entityType ? { entityType } : {} }),
  getForUser: (userId: string, entityType?: RaciEntityType) =>
    api.get(`/raci/user/${userId}`, { params: entityType ? { entityType } : {} }),
  getMatrix: (entityType: RaciEntityType) => api.get(`/raci/matrix/${entityType}`),
  getSummary: () => api.get('/raci/summary'),
};

// ── Approvals ────────────────────────────────────────────────

export type ApprovalEntityType =
  | 'POLICY' | 'CAPA' | 'AUDIT' | 'RISK' | 'BOARD_REPORT'
  | 'SOA_STATEMENT' | 'EVIDENCE' | 'PROJECT' | 'DOCUMENT';

export const approvalsApi = {
  people: () => api.get('/approvals/people'),
  create: (data: {
    entityType: ApprovalEntityType; entityId: string; title: string;
    description?: string; approverIds: string[]; threshold?: number; dueDate?: string;
  }) => api.post('/approvals', data),
  getForEntity: (entityType: ApprovalEntityType, entityId: string) =>
    api.get(`/approvals/entity/${entityType}/${entityId}`),
  getMyPending: () => api.get('/approvals/me'),
  getAll: (status?: string) => api.get('/approvals', { params: status ? { status } : {} }),
  getSummary: () => api.get('/approvals/summary'),
  vote: (id: string, decision: 'APPROVED' | 'REJECTED' | 'ABSTAIN', comment?: string) =>
    api.patch(`/approvals/${id}/vote`, { decision, comment }),
  cancel: (id: string) => api.patch(`/approvals/${id}/cancel`),
};

// ── Custom Roles ──────────────────────────────────────────────

export const orgRolesApi = {
  list:   ()              => api.get('/org-roles'),
  create: (data: any)     => api.post('/org-roles', data),
  update: (id: string, data: any) => api.put(`/org-roles/${id}`, data),
  remove: (id: string)    => api.delete(`/org-roles/${id}`),
};

// ── HR Compliance ─────────────────────────────────────────────

export const hrComplianceApi = {
  dashboard:       ()                               => api.get('/hr-compliance/dashboard'),
  // Salary bands
  listBands:       ()                               => api.get('/hr-compliance/salary-bands'),
  createBand:      (data: any)                      => api.post('/hr-compliance/salary-bands', data),
  updateBand:      (id: string, data: any)          => api.put(`/hr-compliance/salary-bands/${id}`, data),
  deleteBand:      (id: string)                     => api.delete(`/hr-compliance/salary-bands/${id}`),
  upsertPayGap:    (id: string, data: any)          => api.put(`/hr-compliance/salary-bands/${id}/pay-gap`, data),
  // SHST
  listShst:        (params?: any)                   => api.get('/hr-compliance/shst-incidents', { params }),
  createShst:      (data: any)                      => api.post('/hr-compliance/shst-incidents', data),
  updateShst:      (id: string, data: any)          => api.put(`/hr-compliance/shst-incidents/${id}`, data),
  // Training
  listTrainings:   (params?: any)                   => api.get('/hr-compliance/trainings', { params }),
  createTraining:  (data: any)                      => api.post('/hr-compliance/trainings', data),
  updateTraining:  (id: string, data: any)          => api.put(`/hr-compliance/trainings/${id}`, data),
  listEnrollable:  ()                               => api.get('/hr-compliance/enrollable-users'),
  enroll:          (trainingId: string, userId: string) => api.post(`/hr-compliance/trainings/${trainingId}/enroll/${userId}`, {}),
  complete:        (enrollmentId: string, data: any) => api.put(`/hr-compliance/enrollments/${enrollmentId}/complete`, data),
  // Contracts
  listContracts:   (params?: any)                   => api.get('/hr-compliance/contracts', { params }),
  createContract:  (data: any)                      => api.post('/hr-compliance/contracts', data),
  updateContract:  (id: string, data: any)          => api.put(`/hr-compliance/contracts/${id}`, data),
  // Remote workers
  listRemote:      ()                               => api.get('/hr-compliance/remote-workers'),
  createRemote:    (data: any)                      => api.post('/hr-compliance/remote-workers', data),
  updateRemote:    (id: string, data: any)          => api.put(`/hr-compliance/remote-workers/${id}`, data),
};

// ── AI Governance ─────────────────────────────────────────────

export const aiGovernanceApi = {
  dashboard:        ()                      => api.get('/ai-governance/dashboard'),
  // AI Systems
  listSystems:      (params?: any)          => api.get('/ai-governance/systems', { params }),
  createSystem:     (data: any)             => api.post('/ai-governance/systems', data),
  updateSystem:     (id: string, data: any) => api.put(`/ai-governance/systems/${id}`, data),
  deleteSystem:     (id: string)            => api.delete(`/ai-governance/systems/${id}`),
  getSystem:        (id: string)            => api.get(`/ai-governance/systems/${id}`),
  inventoryFeatures: ()                     => api.get('/ai-governance/systems/features'),
  setRetirement:    (id: string, data: { retired: boolean; reason?: string }) => api.put(`/ai-governance/systems/${id}/retirement`, data),
  classifySystem:   (id: string, data: any) => api.put(`/ai-governance/systems/${id}/classification`, data),
  linkSystem:       (id: string, data: { controlCodes?: string[]; assessmentIds?: string[] }) => api.put(`/ai-governance/systems/${id}/links`, data),
  exportSystems:    ()                      => api.get<Blob>('/ai-governance/systems/export.xlsx', { responseType: 'blob' }),
  // AI Risks
  listRisks:        (params?: any)          => api.get('/ai-governance/risks', { params }),
  createRisk:       (data: any)             => api.post('/ai-governance/risks', data),
  updateRisk:       (id: string, data: any) => api.put(`/ai-governance/risks/${id}`, data),
  // Impact Assessments
  listAssessments:  ()                      => api.get('/ai-governance/assessments'),
  createAssessment: (data: any)             => api.post('/ai-governance/assessments', data),
  updateAssessment: (id: string, data: any) => api.put(`/ai-governance/assessments/${id}`, data),
  // ISO 42001
  getControls:      ()                      => api.get('/ai-governance/iso42001'),
  updateControl:    (id: string, data: any) => api.put(`/ai-governance/iso42001/${id}`, data),
  bulkUpdateControls: (updates: any[])      => api.put('/ai-governance/iso42001/bulk', { updates }),
};

// ── Unified Controls (Cross-Framework Engine) ─────────────────

/** The API pages these lists; screens that count and search over them need every page. */
async function allPages(url: string, params: Record<string, unknown> = {}) {
  const limit = 500;
  const rows: any[] = [];
  for (let page = 1; ; page++) {
    const { data } = await api.get(url, { params: { ...params, page, limit } });
    rows.push(...data);
    if (data.length < limit) return rows;
  }
}

export const unifiedControlsApi = {
  // Analytics
  dashboard:       ()                      => api.get('/unified-controls/dashboard'),
  coverageMatrix:  ()                      => api.get('/unified-controls/coverage-matrix'),
  gapImpact:       ()                      => api.get('/unified-controls/gap-impact'),
  // Controls
  list:            (params?: any)          => api.get('/unified-controls', { params }),
  listAll:         (params?: any)          => allPages('/unified-controls', params),
  create:          (data: any)             => api.post('/unified-controls', data),
  update:          (id: string, data: any) => api.put(`/unified-controls/${id}`, data),
  bulkUpdateStatus:(updates: any[])        => api.put('/unified-controls/bulk/status', { updates }),
  // Seed from catalogue
  seed:            (domains: string[])     => api.post('/unified-controls/seed', { domains }),
  // Evidence linking
  linkEvidence:    (id: string, evidenceId: string, notes?: string) =>
    api.post(`/unified-controls/${id}/evidence/${evidenceId}`, { notes }),
  unlinkEvidence:  (id: string, evidenceId: string) =>
    api.delete(`/unified-controls/${id}/evidence/${evidenceId}`),
  // Regulatory obligations
  listObligations:   (params?: any)          => api.get('/unified-controls/obligations', { params }),
  listAllObligations: ()                     => allPages('/unified-controls/obligations'),
  createObligation:  (data: any)             => api.post('/unified-controls/obligations', data),
  updateObligation:  (id: string, data: any) => api.put(`/unified-controls/obligations/${id}`, data),
};

// ── ESG / Sustainability ──────────────────────────────────────

export const esgApi = {
  dashboard:    (year?: number)            => api.get('/esg/dashboard', { params: year ? { year } : {} }),
  listReports:  ()                         => api.get('/esg/reports'),
  createReport: (data: any)               => api.post('/esg/reports', data),
  updateReport: (id: string, data: any)   => api.patch(`/esg/reports/${id}`, data),
  listMetrics:  (params?: { year?: number; pillar?: string; framework?: string }) =>
    api.get('/esg/metrics', { params }),
  upsertMetric: (data: any)               => api.post('/esg/metrics', data),
  updateMetric: (id: string, data: any)   => api.patch(`/esg/metrics/${id}`, data),
  seed:         (year?: number)           => api.post('/esg/seed', { year }),
};

// ── Business Continuity (ISO 22301) ──────────────────────────

export const bcpApi = {
  dashboard:   ()                          => api.get('/business-continuity/dashboard'),
  listPlans:   ()                          => api.get('/business-continuity/plans'),
  getPlan:     (id: string)                => api.get(`/business-continuity/plans/${id}`),
  createPlan:  (data: any)                => api.post('/business-continuity/plans', data),
  updatePlan:  (id: string, data: any)    => api.patch(`/business-continuity/plans/${id}`, data),
  addAsset:    (planId: string, data: any) => api.post(`/business-continuity/plans/${planId}/assets`, data),
  updateAsset: (planId: string, assetId: string, data: any) =>
    api.patch(`/business-continuity/plans/${planId}/assets/${assetId}`, data),
  removeAsset: (planId: string, assetId: string) =>
    api.delete(`/business-continuity/plans/${planId}/assets/${assetId}`),
  listTests:   ()                          => api.get('/business-continuity/tests'),
  addTest:     (planId: string, data: any) => api.post(`/business-continuity/plans/${planId}/tests`, data),
  updateTest:  (planId: string, testId: string, data: any) =>
    api.patch(`/business-continuity/plans/${planId}/tests/${testId}`, data),
  removeTest:  (planId: string, testId: string) =>
    api.delete(`/business-continuity/plans/${planId}/tests/${testId}`),
};

// ── IT Service Management (ITSM / ITIL) ──────────────────────

export const itsmApi = {
  dashboard:       ()                              => api.get('/itsm/dashboard'),
  // Change Management
  listChanges:     (params?: { status?: string; changeType?: string }) =>
    api.get('/itsm/changes', { params }),
  createChange:    (data: any)                    => api.post('/itsm/changes', data),
  updateChange:    (id: string, data: any)        => api.patch(`/itsm/changes/${id}`, data),
  // Incident Management
  listIncidents:   (params?: { status?: string; priority?: string }) =>
    api.get('/itsm/incidents', { params }),
  createIncident:  (data: any)                    => api.post('/itsm/incidents', data),
  updateIncident:  (id: string, data: any)        => api.patch(`/itsm/incidents/${id}`, data),
  escalateToDora:  (id: string)                   => api.post(`/itsm/incidents/${id}/escalate-dora`),
  // Problem Management
  listProblems:    (params?: { status?: string }) => api.get('/itsm/problems', { params }),
  createProblem:   (data: any)                    => api.post('/itsm/problems', data),
  updateProblem:   (id: string, data: any)        => api.patch(`/itsm/problems/${id}`, data),
};

// ── AML / KYC / Financial Compliance ─────────────────────────

export const identityVerificationApi = {
  list:        (status?: string) => api.get('/identity-verification', { params: { status } }),
  settings:    () => api.get('/identity-verification/providers'),
  acceptTerms: (version: number) => api.post('/identity-verification/terms/accept', { version }),
  individual:  (data: any) => api.post('/identity-verification/individual', data),
  business:    (data: any) => api.post('/identity-verification/business', data),
  sanctions:   (data: any) => api.post('/identity-verification/sanctions-screening', data),
  decide:      (id: string, data: { decision: 'APPROVED' | 'REJECTED'; note?: string; riskScore?: number }) =>
    api.patch(`/identity-verification/${id}/decision`, data),
  // platform operator (backoffice)
  adminSettings: (orgId: string) => api.get(`/identity-verification/admin/${orgId}`),
  proposeTerms:  (orgId: string, data: any) => api.put(`/identity-verification/admin/${orgId}/terms`, data),
  refresh:       (id: string) => api.post(`/identity-verification/${id}/refresh`),
  sendLink:      (id: string, email: string) => api.post(`/identity-verification/${id}/send-link`, { email }),
  adminUsage:    (month?: string) => api.get('/identity-verification/admin/usage', { params: { month } }),
  adminCheck:    (providerId: string) => api.post(`/identity-verification/admin/providers/${providerId}/check`),
  setupInvoiced: (orgId: string, invoiced: boolean) => api.put(`/identity-verification/admin/${orgId}/setup-invoiced`, { invoiced }),
  setRouting:    (orgId: string, data: Record<string, string | null>) => api.put(`/identity-verification/admin/${orgId}/routing`, data),
  setRoutingAll: (data: Record<string, string | null>) => api.put('/identity-verification/admin/routing/all', data),
};

export const amlApi = {
  dashboard:       ()                              => api.get('/aml/dashboard'),
  listCases:       (params?: { status?: string; caseType?: string; riskLevel?: string }) =>
    api.get('/aml/cases', { params }),
  createCase:      (data: any)                    => api.post('/aml/cases', data),
  updateCase:      (id: string, data: any)        => api.patch(`/aml/cases/${id}`, data),
  listScreenings:  (params?: { screeningType?: string }) =>
    api.get('/aml/screenings', { params }),
  createScreening: (data: any)                    => api.post('/aml/screenings', data),
  listPolicies:    ()                             => api.get('/aml/policies'),
  createPolicy:    (data: any)                    => api.post('/aml/policies', data),
  updatePolicy:    (id: string, data: any)        => api.patch(`/aml/policies/${id}`, data),
  // Risk Assessments
  listRiskAssessments: (params?: { entityType?: string }) =>
    api.get('/aml/risk-assessments', { params }),
  createRiskAssessment: (data: any)              => api.post('/aml/risk-assessments', data),
  updateRiskAssessment: (id: string, data: any)  => api.patch(`/aml/risk-assessments/${id}`, data),
  // Training Records
  listTraining:    (params?: { status?: string }) => api.get('/aml/training', { params }),
  createTraining:  (data: any)                   => api.post('/aml/training', data),
  updateTraining:  (id: string, data: any)       => api.patch(`/aml/training/${id}`, data),
  // Regulatory Updates
  listRegulatoryUpdates: (params?: { status?: string }) =>
    api.get('/aml/regulatory-updates', { params }),
  createRegulatoryUpdate: (data: any)            => api.post('/aml/regulatory-updates', data),
  updateRegulatoryUpdate: (id: string, data: any) => api.patch(`/aml/regulatory-updates/${id}`, data),
  // Audit Items
  listAuditItems:  (params?: { category?: string }) => api.get('/aml/audit-items', { params }),
  createAuditItem: (data: any)                   => api.post('/aml/audit-items', data),
  updateAuditItem: (id: string, data: any)       => api.patch(`/aml/audit-items/${id}`, data),
};

// ── ISO 27701 — Privacy Information Management ───────────────

export const iso27701Api = {
  dashboard:      ()                              => api.get('/iso27701/dashboard'),
  updateControl:  (controlCode: string, data: any) =>
    api.patch(`/iso27701/controls/${encodeURIComponent(controlCode)}`, data),
  bulkUpdate:     (updates: any[])               => api.patch('/iso27701/controls', { updates }),
  list:           (register: Iso27701Register)                        => api.get(`/iso27701/${register}`),
  create:         (register: Iso27701Register, data: any)             => api.post(`/iso27701/${register}`, data),
  update:         (register: Iso27701Register, id: string, data: any) => api.patch(`/iso27701/${register}/${id}`, data),
  remove:         (register: Iso27701Register, id: string)            => api.delete(`/iso27701/${register}/${id}`),
};
export type Iso27701Register = 'transfers' | 'sub-processors';

// ── SOC 2 Trust Service Criteria ─────────────────────────────

export const soc2Api = {
  dashboard:       ()                             => api.get('/soc2/dashboard'),
  updateCriterion: (criterionCode: string, data: any) =>
    api.patch(`/soc2/criteria/${encodeURIComponent(criterionCode)}`, data),
  bulkUpdate:      (updates: any[])              => api.patch('/soc2/criteria', { updates }),
};

// ── CIS Controls v8 ──────────────────────────────────────────

export const cisApi = {
  dashboard:     ()                          => api.get('/cis/dashboard'),
  assignees:     ()                          => api.get('/cis/assignees'),
  updateControl: (id: string, data: any)     => api.patch(`/cis/${id}`, data),
  bulkUpdate:    (updates: any[])            => api.patch('/cis/bulk/update', { updates }),
};

// ── TISAX (VDA ISA) ──────────────────────────────────────────

export const tisaxApi = {
  dashboard:         ()                          => api.get('/tisax/dashboard'),
  createAssessment:  (data: any)                 => api.post('/tisax/assessments', data),
  updateAssessment:  (id: string, data: any)     => api.patch(`/tisax/assessments/${id}`, data),
  updateControl:     (id: string, data: any)     => api.patch(`/tisax/controls/${id}`, data),
  bulkUpdate:        (updates: any[])            => api.patch('/tisax/controls/bulk/update', { updates }),
};

// ── ISO 37001 / 37301 Anti-Bribery ───────────────────────────

export const antiBriberyApi = {
  dashboard:     ()                          => api.get('/anti-bribery/dashboard'),
  updateControl: (id: string, data: any)     => api.patch(`/anti-bribery/${id}`, data),
  bulkUpdate:    (updates: any[])            => api.patch('/anti-bribery/bulk/update', { updates }),
};

// ── ISO 45001 / Workforce Governance ─────────────────────────

export const workforceApi = {
  dashboard:     ()                          => api.get('/workforce/dashboard'),
  updateControl: (id: string, data: any)     => api.patch(`/workforce/${id}`, data),
  bulkUpdate:    (updates: any[])            => api.patch('/workforce/bulk/update', { updates }),
};

// ── ISO 9001 / CAPA ───────────────────────────────────────────

export const qualityApi = {
  dashboard:     ()                                              => api.get('/quality/dashboard'),
  listCapas:     (params?: { type?: string; status?: string })  => api.get('/quality/capa', { params }),
  createCapa:    (data: any)                                     => api.post('/quality/capa', data),
  updateCapa:    (id: string, data: any)                         => api.patch(`/quality/capa/${id}`, data),
  removeCapa:    (id: string)                                    => api.delete(`/quality/capa/${id}`),
  updateControl: (id: string, data: any)                         => api.patch(`/quality/controls/${id}`, data),
  listNCs:       (params?: { status?: string })                  => api.get('/quality/nonconformances', { params }),
  createNC:      (data: any)                                     => api.post('/quality/nonconformances', data),
  updateNC:      (id: string, data: any)                         => api.patch(`/quality/nonconformances/${id}`, data),
};

// ── Regulatory Change Governance ──────────────────────────────

export const regulatoryChangeApi = {
  dashboard:          ()                                                  => api.get('/regulatory-change/dashboard'),
  listChanges:        (params?: { status?: string; impact?: string })     => api.get('/regulatory-change/changes', { params }),
  createChange:       (data: any)                                          => api.post('/regulatory-change/changes', data),
  updateChange:       (id: string, data: any)                              => api.patch(`/regulatory-change/changes/${id}`, data),
  removeChange:       (id: string)                                         => api.delete(`/regulatory-change/changes/${id}`),
  listCalendar:       (params?: { from?: string; to?: string })            => api.get('/regulatory-change/calendar', { params }),
  createCalendarItem: (data: any)                                          => api.post('/regulatory-change/calendar', data),
  updateCalendarItem: (id: string, data: any)                              => api.patch(`/regulatory-change/calendar/${id}`, data),
  removeCalendarItem: (id: string)                                         => api.delete(`/regulatory-change/calendar/${id}`),
};

// ── Intake Forms ──────────────────────────────────────────────

export type IntakeFieldType = 'text' | 'textarea' | 'email' | 'phone' | 'number' | 'select' | 'radio' | 'checkbox' | 'date';

export interface IntakeField {
  id: string;
  type: IntakeFieldType | 'file'; // 'file' is retired: only in forms saved before, never asked
  label: string;
  required: boolean;
  placeholder?: string;
  options?: string[];
}

export interface IntakeSubmission {
  id: string;
  answers: Record<string, unknown> | null; // { fieldId: value }
  submitterName: string | null;
  submitterEmail: string | null;
  createdAt: string;
}

export interface IntakeSubmissionPage {
  data: IntakeSubmission[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export const intakeApi = {
  getSummary:        ()                                     => api.get('/intake/summary'),
  list:              ()                                     => api.get('/intake'),
  get:               (id: string)                           => api.get(`/intake/${id}`),
  create:            (data: { title: string; description?: string; fields: IntakeField[] }) => api.post('/intake', data),
  update:            (id: string, data: any)                => api.patch(`/intake/${id}`, data),
  remove:            (id: string)                           => api.delete(`/intake/${id}`),
  rotateLink:        (id: string)                           => api.post(`/intake/${id}/link/rotate`),
  setLink:           (id: string, data: { enabled?: boolean; expiresAt?: string | null }) => api.patch(`/intake/${id}/link`, data),
  getSubmissions:    (id: string, page = 1, limit = 20)     => api.get(`/intake/${id}/submissions`, { params: { page, limit } }),
  getPublicForm:     (token: string)                        => publicApi.get(`/public/intake/${encodeURIComponent(token)}`),
  submitPublic:      (token: string, data: { answers: Record<string, any>; submitterName?: string; submitterEmail?: string }) =>
                       publicApi.post(`/public/intake/${encodeURIComponent(token)}/submit`, data),
};

// ── Action Plans ──────────────────────────────────────────────

export const actionPlansApi = {
  getSummary:  ()                              => api.get('/action-plans/summary'),
  list:        (status?: string)               => api.get('/action-plans', { params: status ? { status } : {} }),
  get:         (id: string)                    => api.get(`/action-plans/${id}`),
  create:      (data: any)                     => api.post('/action-plans', data),
  update:      (id: string, data: any)         => api.patch(`/action-plans/${id}`, data),
  remove:      (id: string)                    => api.delete(`/action-plans/${id}`),
  createTask:  (planId: string, data: any)     => api.post(`/action-plans/${planId}/tasks`, data),
  updateTask:  (planId: string, taskId: string, data: any) => api.patch(`/action-plans/${planId}/tasks/${taskId}`, data),
  removeTask:  (planId: string, taskId: string) => api.delete(`/action-plans/${planId}/tasks/${taskId}`),
};

// ── Program Templates ─────────────────────────────────────────

export const programTemplatesApi = {
  list:           ()                                         => api.get('/program-templates'),
  getActivations: ()                                         => api.get('/program-templates/activations'),
  activate:       (id: string, data: { startDate: string }) => api.post(`/program-templates/${id}/activate`, data),
};

// ── Automation ────────────────────────────────────────────────

export const automationApi = {
  getSummary: ()                         => api.get('/automation/summary'),
  list:       ()                         => api.get('/automation'),
  create:     (data: any)                => api.post('/automation', data),
  update:     (id: string, data: any)    => api.patch(`/automation/${id}`, data),
  remove:     (id: string)               => api.delete(`/automation/${id}`),
  getLogs:    (id: string)               => api.get(`/automation/${id}/logs`),
  trigger:    (id: string)               => api.post(`/automation/${id}/trigger`),
  getOptions: ()                         => api.get('/automation/options'),
  preview:    (data: any)                => api.post('/automation/preview', data),
};

// ── iGuard — Endpoint Compliance Agent ───────────────────────

export const iGuardApi = {
  getStats:        ()                                             => api.get('/iguard/stats'),
  listDevices:     ()                                             => api.get('/iguard/devices'),
  getDevice:       (id: string)                                   => api.get(`/iguard/devices/${id}`),
  revokeDevice:    (id: string)                                   => api.delete(`/iguard/devices/${id}`),
  getMyDevice:     ()                                             => api.get('/iguard/devices/mine'),
  registerDevice:  (data: any)                                    => api.post('/iguard/devices/register', data),
  listProbes:      ()                                             => api.get('/iguard/probes'),
  createProbe:     (data: { name: string; subnetCIDR: string })   => api.post('/iguard/probes', data),
  deleteProbe:     (id: string)                                   => api.delete(`/iguard/probes/${id}`),
  getProbeDevices: (id: string)                                   => api.get(`/iguard/probes/${id}/devices`),
};

// ── Evidence Integrations ─────────────────────────────────────

export const evidenceIntegrationsApi = {
  list:    ()                           => api.get('/evidence-integrations'),
  create:  (dto: any)                   => api.post('/evidence-integrations', dto),
  update:  (id: string, dto: any)       => api.patch(`/evidence-integrations/${id}`, dto),
  remove:  (id: string)                 => api.delete(`/evidence-integrations/${id}`),
  toggle:  (id: string)                 => api.patch(`/evidence-integrations/${id}/toggle`),
  sync:    (id: string)                 => api.post(`/evidence-integrations/${id}/sync`),
  syncAll: ()                           => api.post('/evidence-integrations/sync-all'),
  logs:    (id: string)                 => api.get(`/evidence-integrations/${id}/logs`),
};

// ── Integration Hub ───────────────────────────────────────────

export const integrationHubApi = {
  list:         ()                          => api.get('/integration-hub'),
  upsert:       (dto: any)                  => api.post('/integration-hub', dto),
  connect:      (key: string)               => api.post(`/integration-hub/${key}/connect`),
  disconnect:   (key: string)               => api.post(`/integration-hub/${key}/disconnect`),
  remove:       (key: string)               => api.delete(`/integration-hub/${key}`),
  getTrutoKey:  ()                          => api.get('/integration-hub/truto/key'),
  saveTrutoKey: (apiKey: string)            => api.post('/integration-hub/truto/key', { apiKey }),
};

// ── Feature Flags ─────────────────────────────────────────────

export const featureFlagsApi = {
  listAll:     ()                                                    => api.get('/feature-flags'),
  getPublic:   ()                                                    => api.get('/feature-flags/public'),
  update:      (key: string, data: any)                             => api.patch(`/feature-flags/${key}`, data),
  bulkUpdate:  (updates: { key: string; requiredPlan: string }[])   => api.patch('/feature-flags', { updates }),
};

// Global search across every module the caller can read (accent/typo tolerant, tiered).
export const searchApi = {
  search: (q: string, limit = 30, signal?: AbortSignal) =>
    api.get('/search', { params: { q, limit }, signal }),
};

// ── Generic standards checklists (ISO 22000, 13485, 20000-1, 27018, 27036, NIST AI RMF, ISO 23894) ──
export const standardsApi = {
  list:   () => api.get('/standards'),
  get:    (key: string) => api.get(`/standards/${key}`),
  update: (key: string, id: string, data: any) => api.patch(`/standards/${key}/requirements/${id}`, data),
};

// ── ISO 14001 — Environmental management ─────────────────────
export const environmentApi = {
  dashboard:        () => api.get('/environment/dashboard'),
  esgMetrics:       () => api.get('/environment/esg-metrics'),
  updateRequirement: (id: string, data: any) => api.patch(`/environment/requirements/${id}`, data),
  aspects: {
    list:   () => api.get('/environment/aspects'),
    create: (data: any) => api.post('/environment/aspects', data),
    update: (id: string, data: any) => api.patch(`/environment/aspects/${id}`, data),
    remove: (id: string) => api.delete(`/environment/aspects/${id}`),
  },
  objectives: {
    list:   () => api.get('/environment/objectives'),
    create: (data: any) => api.post('/environment/objectives', data),
    update: (id: string, data: any) => api.patch(`/environment/objectives/${id}`, data),
    remove: (id: string) => api.delete(`/environment/objectives/${id}`),
  },
  obligations: {
    list:   () => api.get('/environment/obligations'),
    create: (data: any) => api.post('/environment/obligations', data),
    update: (id: string, data: any) => api.patch(`/environment/obligations/${id}`, data),
    remove: (id: string) => api.delete(`/environment/obligations/${id}`),
  },
};

// ── Vulnerability Tracking ───────────────────────────────────
const csvForm = (file: File, options: { mapping?: Record<string, string> | null; includeInfo?: boolean; sourceName?: string }) => {
  const form = new FormData();
  form.append('file', file);
  if (options.mapping) form.append('mapping', JSON.stringify(options.mapping));
  if (options.includeInfo) form.append('includeInfo', 'true');
  if (options.sourceName) form.append('sourceName', options.sourceName);
  return form;
};
const multipart = { headers: { 'Content-Type': 'multipart/form-data' }, timeout: 120000 };

export const friaApi = {
  features: () => api.get('/fria/features'),
  options:  () => api.get('/fria/options'),
  list:     () => api.get('/fria'),
  get:      (id: string) => api.get(`/fria/${id}`),
  create:   (data: { title: string; aiSystemId?: string }) => api.post('/fria', data),
  update:   (id: string, data: Record<string, unknown>) => api.patch(`/fria/${id}`, data),
  remove:   (id: string) => api.delete(`/fria/${id}`),
  approve:  (id: string) => api.post(`/fria/${id}/approve`, {}),
  revise:   (id: string, reason: string) => api.post(`/fria/${id}/revise`, { reason }),
  notification: (id: string, data: Record<string, string>) => api.put(`/fria/${id}/notification`, data),
  report:   (id: string, version: number) => api.get(`/fria/${id}/report.pdf`, { params: { version }, responseType: 'blob' }),
};

export const aiLabellingApi = {
  features: () => api.get('/ai-labelling/features'),
  options:  () => api.get('/ai-labelling/options'),
  systems:  () => api.get('/ai-labelling/systems'),
  list:     () => api.get('/ai-labelling'),
  get:      (id: string) => api.get(`/ai-labelling/${id}`),
  create:   (data: { title: string; formats: string[] }) => api.post('/ai-labelling', data),
  update:   (id: string, data: Record<string, unknown>) => api.patch(`/ai-labelling/${id}`, data),
  remove:   (id: string) => api.delete(`/ai-labelling/${id}`),
  assess:   (data: Record<string, unknown>) => api.post('/ai-labelling/assess', data),
  approve:  (id: string, revision?: number) => api.post(`/ai-labelling/${id}/approve`, { revision }),
  publish:  (id: string, data: { publishedAt: string; publishedUrl: string }) => api.post(`/ai-labelling/${id}/publish`, data),
  withdraw: (id: string) => api.post(`/ai-labelling/${id}/withdraw`, {}),
  revise:   (id: string) => api.post(`/ai-labelling/${id}/revise`, {}),
  addCheck:    (id: string, data: Record<string, string>) => api.post(`/ai-labelling/${id}/checks`, data),
  updateCheck: (id: string, checkId: string, data: Record<string, unknown>) => api.patch(`/ai-labelling/${id}/checks/${checkId}`, data),
  report:   (id: string, version: number) => api.get(`/ai-labelling/${id}/report.pdf`, { params: { version }, responseType: 'blob' }),
  policy:     () => api.get('/ai-labelling/policy'),
  savePolicy: (data: object) => api.put('/ai-labelling/policy', data),
  policyReport: () => api.get('/ai-labelling/policy.pdf', { responseType: 'blob' }),
  export:     () => api.get('/ai-labelling/export.xlsx', { responseType: 'blob' }),
};

export const vulnerabilitiesApi = {
  features: () => api.get('/vulnerabilities/features'),
  summary:  () => api.get('/vulnerabilities/summary'),
  options:  () => api.get('/vulnerabilities/options'),
  list:     (params?: Record<string, string | number>) => api.get('/vulnerabilities', { params }),
  get:      (id: string) => api.get(`/vulnerabilities/${id}`),
  create:   (data: Record<string, string>) => api.post('/vulnerabilities', data),
  update:   (id: string, data: Record<string, string>) => api.patch(`/vulnerabilities/${id}`, data),
  remove:   (id: string) => api.delete(`/vulnerabilities/${id}`),
  addNote:  (id: string, text: string) => api.post(`/vulnerabilities/${id}/notes`, { text }),
  linkEvidence:   (id: string, evidenceId: string) => api.post(`/vulnerabilities/${id}/evidences`, { evidenceId }),
  unlinkEvidence: (id: string, evidenceId: string) => api.delete(`/vulnerabilities/${id}/evidences/${evidenceId}`),
  setPolicy: (data: Record<string, string>) => api.put('/vulnerabilities/policy', data),
  previewImport: (file: File, options: Parameters<typeof csvForm>[1]) => api.post('/vulnerabilities/import/preview', csvForm(file, options), multipart),
  runImport:     (file: File, options: Parameters<typeof csvForm>[1]) => api.post('/vulnerabilities/import', csvForm(file, options), multipart),
  undoImport:    (importId: string) => api.delete(`/vulnerabilities/imports/${importId}`),
  exportCsv: () => api.get('/vulnerabilities/export.csv', { responseType: 'blob' }),
  report:    () => api.get('/vulnerabilities/report.pdf', { responseType: 'blob' }),
};
