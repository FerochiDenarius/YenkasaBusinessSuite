import { describe, expect, it, vi } from 'vitest';
import { exportDocument } from './document-export';

describe('desktop document exports', () => {
  it.each(['PDF', 'Excel'])('writes %s data only to the selected destination', async format => {
    const createData = vi.fn(() => format === 'PDF' ? '%PDF-1.7' : '<Workbook/>');
    const writeData = vi.fn(async () => undefined);
    const selected = `/tmp/selected-${format}.file`;
    const result = await exportDocument(async () => ({ canceled: false, filePath: selected }), createData, writeData);
    expect(result).toBe(selected);
    expect(writeData).toHaveBeenCalledWith(selected, createData.mock.results[0].value);
  });

  it.each(['PDF', 'Excel'])('does not render or write a cancelled %s export', async () => {
    const createData = vi.fn(() => 'data');
    const writeData = vi.fn(async () => undefined);
    const result = await exportDocument(async () => ({ canceled: true }), createData, writeData);
    expect(result).toBeNull();
    expect(createData).not.toHaveBeenCalled();
    expect(writeData).not.toHaveBeenCalled();
  });
});
