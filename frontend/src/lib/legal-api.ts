import { api } from '@/lib/api';

export interface LegalStatus {
  dpa: {
    required: boolean;
    version: string | null;
    accepted: { version: string; method: 'IN_APP' | 'SIGNED_PDF'; signerName: string; signerRole: string; signedAt: string } | null;
    organizationName: string;
  };
  unreadNotices: number;
}

export interface LegalNotice {
  id: string; kind: 'SUBPROCESSOR' | 'DPA' | 'PRIVACY' | 'OTHER';
  titlePt: string; bodyPt: string; titleEn: string | null; bodyEn: string | null;
  publishedAt: string; effectiveAt: string;
  readAt: string | null; objectedAt: string | null; objection: string | null;
}

export const KIND_LABEL: Record<LegalNotice['kind'], string> = {
  SUBPROCESSOR: 'Novo subcontratante',
  DPA: 'Alteração ao DPA',
  PRIVACY: 'Política de privacidade',
  OTHER: 'Informação',
};

export const legalApi = {
  status: () => api.get<LegalStatus>('/legal/status').then(r => r.data),
  notices: () => api.get<LegalNotice[]>('/legal/notices').then(r => r.data),
  read: (id: string) => api.post(`/legal/notices/${id}/read`),
  object: (id: string, reason: string) => api.post(`/legal/notices/${id}/object`, { reason }),
  accept: (data: { version: string; signerName: string; signerRole: string; confirm: true }) => api.post('/legal/dpa/accept', data),
  // the PDF needs the session, so it is fetched and opened from memory
  openDpa: async () => {
    const tab = window.open('', '_blank');
    const { data } = await api.get('/legal/dpa/pdf', { responseType: 'blob' });
    const url = URL.createObjectURL(new Blob([data], { type: 'application/pdf' }));
    if (tab) tab.location.href = url; else window.location.assign(url);
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  },
  overview: () => api.get('/legal/admin/overview').then(r => r.data),
  publishNotice: (data: Record<string, unknown>) => api.post('/legal/admin/notices', data).then(r => r.data),
  publishDpa: (form: FormData) => api.post('/legal/admin/dpa', form, { headers: { 'Content-Type': 'multipart/form-data' } }).then(r => r.data),
  recordSigned: (data: Record<string, unknown>) => api.post('/legal/admin/dpa/signed', data).then(r => r.data),
};

export const errorText = (error: unknown) => {
  const message = (error as any)?.response?.data?.message;
  return Array.isArray(message) ? message.join(' ') : message || 'Não foi possível concluir. Tente outra vez.';
};

export const ptDate = (iso: string) => new Date(iso).toLocaleDateString('pt-PT');
