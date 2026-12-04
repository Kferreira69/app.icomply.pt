import { cookieLocale } from '@/i18n/format';
import axios from 'axios';
import { api } from '@/lib/api';
import { saveBlobResponse } from '@/lib/download';

export interface SignatureAttachment { id: string; title: string; fileName: string; fileSize: number; version: string; sha256: string }

export interface SigningDocument {
  organizationName: string; title: string; version: string; statement: string; documentText: string;
  attachments: SignatureAttachment[]; sha256: string; dueDate: string | null; open: boolean;
  person: { name: string; email: string; jobTitle: string | null };
  signed: { at: string; name: string; role: string; hash: string } | null;
}

export interface SignatureRequestSummary {
  id: string; kind: 'AI_POLICY' | 'POLICY'; title: string; version: string; status: 'OPEN' | 'CLOSED' | 'CANCELLED';
  dueDate: string | null; controlCodes: string[]; createdAt: string; createdByName: string;
  policyId: string; newerPolicyVersion: string | null; signed: number; total: number;
}

export interface SignatureRequestDetail extends SignatureRequestSummary {
  statement: string; documentText: string; attachments: SignatureAttachment[]; sha256: string;
  chain: { ok: boolean; brokenAt: number | null };
  recipients: {
    id: string; name: string; email: string; jobTitle: string | null; hasAccount: boolean;
    sentAt: string | null; revokedAt: string | null; signedAt: string | null; method: 'ACCOUNT' | 'LINK' | null; recordId: string | null;
  }[];
  earlierAcknowledgments: { name: string; version: string | null; at: string }[];
}

export interface MySignature { id: string; title: string; version: string; dueDate: string | null; policyId: string; signedAt: string | null }

export interface SignatureOptions {
  defaultStatement: string; aiControls: string[];
  policies: { id: string; title: string; version: string; attachments: number; suggestedKind: 'AI_POLICY' | 'POLICY' }[];
  users: { id: string; name: string; email: string; active: boolean }[];
}

export interface NewPeople { userIds: string[]; external: { name: string; email: string; jobTitle?: string }[] }

const blob = { responseType: 'blob' as const };

export const signaturesApi = {
  features: () => api.get<{ addon: boolean; email: boolean }>('/signatures/features').then(r => r.data),
  options: () => api.get<SignatureOptions>('/signatures/options').then(r => r.data),
  list: () => api.get<SignatureRequestSummary[]>('/signatures').then(r => r.data),
  coverage: () =>
    api.get<Record<string, { requestId: string; title: string; version: string; signed: number; total: number; newerPolicyVersion: string | null }>>(
      '/signatures/coverage').then(r => r.data),
  get: (id: string) => api.get<SignatureRequestDetail>(`/signatures/${id}`).then(r => r.data),
  create: (data: NewPeople & { policyId: string; kind: string; statement?: string; controlCodes?: string[]; dueDate?: string }) =>
    api.post<{ id: string; recipients: number }>('/signatures', data).then(r => r.data),
  addPeople: (id: string, data: NewPeople) => api.post<{ added: number }>(`/signatures/${id}/recipients`, data).then(r => r.data),
  remindAll: (id: string) => api.post<{ invited: number; email: boolean }>(`/signatures/${id}/remind`).then(r => r.data),
  remind: (id: string, recipientId: string) =>
    api.post<{ invited: number; email: boolean }>(`/signatures/${id}/recipients/${recipientId}/remind`).then(r => r.data),
  revoke: (id: string, recipientId: string) => api.delete(`/signatures/${id}/recipients/${recipientId}`),
  close: (id: string) => api.post(`/signatures/${id}/close`),
  cancel: (id: string) => api.post(`/signatures/${id}/cancel`),
  attachment: async (id: string, a: SignatureAttachment) =>
    saveBlobResponse(await api.get<Blob>(`/signatures/${id}/attachments/${a.id}`, blob), a.fileName),
  receipt: async (id: string, recordId: string) =>
    saveBlobResponse(await api.get<Blob>(`/signatures/${id}/records/${recordId}/receipt`, blob), 'comprovativo.pdf'),

  mine: () => api.get<MySignature[]>('/signatures/mine').then(r => r.data),
  myDocument: (recipientId: string) => api.get<SigningDocument>(`/signatures/mine/${recipientId}`).then(r => r.data),
  sign: (recipientId: string, jobTitle: string) =>
    api.post<SigningDocument>(`/signatures/mine/${recipientId}/sign`, { jobTitle, confirm: true }).then(r => r.data),
  myAttachment: async (recipientId: string, a: SignatureAttachment) =>
    saveBlobResponse(await api.get<Blob>(`/signatures/mine/${recipientId}/attachments/${a.id}`, blob), a.fileName),
  myReceipt: async (recipientId: string) =>
    saveBlobResponse(await api.get<Blob>(`/signatures/mine/${recipientId}/receipt`, blob), 'comprovativo.pdf'),
};

// Signing by personal link: no session, so its own client (a signed-in browser must not send its token,
// and an invalid link must not send anyone to the login page).
const link = axios.create({
  baseURL: `${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1'}/signatures/link`,
  timeout: 30000,
});
link.interceptors.request.use(config => {
  config.headers['Accept-Language'] = cookieLocale();
  return config;
});

export const signatureLinkApi = {
  view: (token: string) => link.post<SigningDocument>('/view', { token }).then(r => r.data),
  sign: (token: string, name: string, jobTitle: string) =>
    link.post<SigningDocument>('/sign', { token, name, jobTitle, confirm: true }).then(r => r.data),
  attachment: async (token: string, a: SignatureAttachment) =>
    saveBlobResponse(await link.post<Blob>('/attachment', { token, attachmentId: a.id }, blob), a.fileName),
  receipt: async (token: string) => saveBlobResponse(await link.post<Blob>('/receipt', { token }, blob), 'comprovativo.pdf'),
};
