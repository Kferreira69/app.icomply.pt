// The inventory as an Excel file: one sheet of systems, in use first.
const FONT = 'Montserrat';

const LEVEL: Record<string, string> = {
  MINIMAL: 'Risco mínimo', LIMITED: 'Risco limitado', HIGH: 'Risco elevado', UNACCEPTABLE: 'Proibido',
};
const STATUS: Record<string, string> = {
  PLANNED: 'Planeado', IN_DEVELOPMENT: 'Em desenvolvimento', DEPLOYED: 'Em utilização',
  DEPRECATED: 'Em fim de vida', PROHIBITED: 'Proibido',
};
const ASSESSMENT_STATUS: Record<string, string> = { DRAFT: 'Rascunho', IN_REVIEW: 'Em revisão', COMPLETED: 'Concluída' };

const day = (v: unknown) => (v ? new Date(v as string).toLocaleDateString('pt-PT', { timeZone: 'Europe/Lisbon' }) : '');
const yesNo = (v: unknown) => (v ? 'Sim' : 'Não');

const COLUMNS: Array<[string, number, (s: any) => string | number]> = [
  ['Nome', 30, (s) => s.name],
  ['Fornecedor', 22, (s) => s.vendor ?? ''],
  ['Versão', 12, (s) => s.version ?? ''],
  ['Finalidade', 45, (s) => s.purpose ?? ''],
  ['Descrição', 45, (s) => s.description ?? ''],
  ['Departamento', 18, (s) => s.department ?? ''],
  ['Responsável', 20, (s) => s.owner ?? ''],
  ['Estado', 18, (s) => STATUS[s.status] ?? s.status],
  ['Nível (Regulamento de IA)', 22, (s) => LEVEL[s.aiActRiskLevel] ?? s.aiActRiskLevel],
  ['Nível sugerido pelo questionário', 22, (s) => LEVEL[s.classification?.suggested] ?? ''],
  ['Justificação', 45, (s) => s.classification?.rationale ?? ''],
  ['Classificado em', 15, (s) => day(s.classification?.assessedAt)],
  ['De terceiros', 12, (s) => yesNo(s.isThirdParty)],
  ['Supervisão humana', 18, (s) => yesNo(s.humanOversight)],
  ['Controlos ISO/IEC 42001', 28, (s) => (s.iso42001Controls ?? []).join(', ')],
  ['Avaliações de impacto', 40, (s) => (s.impactAssessments ?? []).map((a: any) => `${a.title} (${ASSESSMENT_STATUS[a.status] ?? a.status})`).join('; ')],
  ['Riscos registados', 12, (s) => s.risks?.length ?? 0],
  ['Próxima revisão', 15, (s) => day(s.nextReviewAt)],
  ['Retirado em', 15, (s) => day(s.retiredAt)],
  ['Motivo da retirada', 35, (s) => s.retiredReason ?? ''],
];

export async function buildInventoryWorkbook(organization: string, systems: any[]): Promise<Buffer> {
  const exceljs = await import('exceljs');
  const ExcelJS = (exceljs as any).default ?? exceljs;
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Inventário de IA', { views: [{ state: 'frozen', ySplit: 4, xSplit: 1 }] });

  sheet.addRow(['iComply — Inventário de sistemas de IA']).font = { name: FONT, bold: true, size: 14 };
  sheet.addRow([`Organização: ${organization}`]).font = { name: FONT };
  sheet.addRow([`Gerado em: ${day(new Date())}`]).font = { name: FONT };

  const header = sheet.addRow(COLUMNS.map(([title]) => title));
  header.eachCell((cell: any) => {
    cell.font = { name: FONT, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E40AF' } };
    cell.alignment = { vertical: 'middle', wrapText: true };
  });
  COLUMNS.forEach(([, width], i) => { sheet.getColumn(i + 1).width = width; });

  const ordered = [...systems.filter((s) => !s.retiredAt), ...systems.filter((s) => s.retiredAt)];
  for (const system of ordered) {
    const row = sheet.addRow(COLUMNS.map(([, , value]) => value(system)));
    row.font = { name: FONT, color: { argb: system.retiredAt ? 'FF6B7280' : 'FF111827' } };
    row.alignment = { vertical: 'top', wrapText: true };
  }
  sheet.autoFilter = { from: { row: 4, column: 1 }, to: { row: 4, column: COLUMNS.length } };

  return Buffer.from(await workbook.xlsx.writeBuffer());
}
