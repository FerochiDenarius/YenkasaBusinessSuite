export type ReportCell = string | number;
export type ReportTable = { title: string; columns: string[]; rows: ReportCell[][]; notes?: string[]; moneyColumns?: number[]; total?: ReportCell[] };

const xml = (value: ReportCell) => String(value)
  .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '')
  .replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[character]!);

/** Excel XML stores structured, typed cells in separate worksheets. */
export function createSchoolReportWorkbook(tables: ReportTable[]): string {
  const sheets = tables.map((table, index) => {
    const rows: ReportCell[][] = [[table.title], ...(table.notes ?? []).map(note => [note]), table.columns,
      ...table.rows, ...(table.total ? [table.total] : [])];
    return `<Worksheet ss:Name="Report ${index + 1}"><Table>${rows.map(row => `<Row>${row.map(value =>
      `<Cell><Data ss:Type="${typeof value === 'number' ? 'Number' : 'String'}">${xml(value)}</Data></Cell>`).join('')}</Row>`).join('')}</Table></Worksheet>`;
  }).join('');
  return `<?xml version="1.0" encoding="UTF-8"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">${sheets}</Workbook>`;
}
