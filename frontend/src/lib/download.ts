import type { AxiosResponse } from 'axios';

/**
 * Saves a `responseType: 'blob'` response to disk, using the file name from the
 * Content-Disposition header (RFC 5987 `filename*=UTF-8''…`, exposed via CORS).
 */
export function saveBlobResponse(res: AxiosResponse<Blob>, fallbackName = 'documento') {
  const cd = String(res.headers['content-disposition'] ?? '');
  const m = /filename\*=UTF-8''([^;]+)/i.exec(cd);
  const name = m ? decodeURIComponent(m[1]) : fallbackName;
  const url = URL.createObjectURL(res.data);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/**
 * The server's explanation of a failed call, also when the answer was asked as a Blob (a download),
 * where the JSON message arrives inside the Blob. Returns null when there is none (e.g. no network).
 */
export async function errorMessage(error: unknown): Promise<string | null> {
  const response = (error as { response?: { status?: number; data?: unknown } })?.response;
  if (!response || !response.status || response.status >= 500) return null;
  let data = response.data as any;
  if (typeof Blob !== 'undefined' && data instanceof Blob) {
    try { data = JSON.parse(await data.text()); } catch { return null; }
  }
  if (Array.isArray(data?.errors)) return data.errors.join(' · ');
  return typeof data?.message === 'string' ? data.message : null;
}
