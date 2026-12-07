// One cell of a CSV that people open in Excel / LibreOffice. A value that starts with = + - @ (or a tab / carriage
// return) is read as a formula there, so text typed by a user ("=HYPERLINK(...)") could run when the file is opened:
// those cells get a leading apostrophe, which the spreadsheet shows as plain text.
export const csvCell = (v: unknown): string => {
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
};
