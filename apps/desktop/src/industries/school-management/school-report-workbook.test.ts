import { describe, expect, it } from 'vitest';
import { createSchoolReportWorkbook } from './school-report-workbook';

describe('school report Excel export', () => {
  it('writes real rows and numeric cells to a structured workbook', () => {
    const workbook = createSchoolReportWorkbook([{
      title: 'Fee collection', columns: ['Class', 'Collected (GHS)'],
      rows: [['Primary 1', 125.5], ['Primary & 2', 80]], total: ['Grand total', 205.5],
    }]);
    expect(workbook).toContain('xmlns="urn:schemas-microsoft-com:office:spreadsheet"');
    expect(workbook).toContain('Primary &amp; 2');
    expect(workbook).toContain('ss:Type="Number">125.5');
    expect(workbook).toContain('Grand total');
    expect(workbook).not.toContain('<html');
  });
});
