// Downloads: never rendered inline, never cached.
const headers = (type: string, fileName: string) => ({
  'Content-Type': type,
  'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(fileName)}`,
  'X-Content-Type-Options': 'nosniff',
  'Cache-Control': 'private, no-store',
});

export function sendFile(res: any, file: { buffer: Buffer; fileName: string }) {
  res.set(headers('application/octet-stream', file.fileName));
  res.status(200).send(file.buffer);
}

export function sendPdf(res: any, file: { pdf: Buffer; fileName: string }) {
  res.set(headers('application/pdf', file.fileName));
  res.status(200).send(file.pdf);
}
