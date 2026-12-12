import ExcelJS from 'exceljs';
import { parse as parseCsv } from 'csv-parse/sync';
import type { Cell } from '@karate/core';
import { parseSheet } from '@karate/core';

export interface SheetData {
  name: string;
  rows: Cell[][];
}

export function parseCsvRows(text: string): Cell[][] {
  const rows = parseCsv(text, {
    skip_empty_lines: false,
    relax_column_count: true,
    bom: true,
    trim: true,
  }) as string[][];
  return rows.map((row) => row.map((cell) => (cell == null ? '' : String(cell))));
}

function cellText(cell: ExcelJS.Cell): string {
  const value = cell.value;
  if (value == null) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === 'object') {
    if ('richText' in value && Array.isArray(value.richText)) {
      return value.richText.map((part) => part.text).join('');
    }
    if ('text' in value && value.text != null) return String(value.text);
    if ('result' in value && value.result != null) return String(value.result);
    if ('formula' in value) {
      const result = (value as { result?: unknown }).result;
      return result == null ? '' : String(result);
    }
  }
  return String(value);
}

export async function parseXlsx(buffer: Buffer): Promise<SheetData[]> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer as unknown as ExcelJS.Buffer);
  const sheets: SheetData[] = [];
  workbook.eachSheet((worksheet) => {
    const rows: Cell[][] = [];
    const rowCount = worksheet.rowCount;
    const colCount = worksheet.columnCount;
    for (let r = 1; r <= rowCount; r += 1) {
      const row = worksheet.getRow(r);
      const cells: Cell[] = [];
      for (let c = 1; c <= colCount; c += 1) {
        cells.push(cellText(row.getCell(c)));
      }
      rows.push(cells);
    }
    sheets.push({ name: worksheet.name, rows });
  });
  return sheets;
}

export function extractGoogleSheetId(url: string): string | null {
  const match = url.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
  return match?.[1] ?? null;
}

export function extractGoogleGid(url: string): string | null {
  const match = url.match(/[#&?]gid=([0-9]+)/);
  return match?.[1] ?? null;
}

export async function fetchGoogleSheets(url: string): Promise<SheetData[]> {
  const id = extractGoogleSheetId(url);
  if (!id) throw new Error('Link Google Sheets tidak valid.');
  const gid = extractGoogleGid(url);

  // Prefer the XLSX export so every tab can be previewed. Public sheets allow
  // this without an API key.
  const xlsxUrl = `https://docs.google.com/spreadsheets/d/${id}/export?format=xlsx`;
  const response = await fetch(xlsxUrl, { redirect: 'follow' });
  if (!response.ok) {
    throw new Error(
      'Gagal mengunduh Google Sheets. Pastikan spreadsheet dapat diakses publik (Anyone with the link).',
    );
  }
  const contentType = response.headers.get('content-type') ?? '';
  if (contentType.includes('text/html')) {
    throw new Error(
      'Spreadsheet tidak publik. Ubah akses menjadi "Anyone with the link" lalu coba lagi.',
    );
  }
  const buffer = Buffer.from(await response.arrayBuffer());
  const sheets = await parseXlsx(buffer);
  if (sheets.length === 0) throw new Error('Spreadsheet tidak berisi data.');
  if (gid) {
    // We cannot map gid to a tab name reliably without the Sheets API; keep
    // all tabs but prefer the tab named in the link if it matches.
    const preferred = sheets.find((sheet) => sheet.rows.length > 0);
    if (preferred) return [preferred, ...sheets.filter((sheet) => sheet !== preferred)];
  }
  return sheets;
}

export interface SheetPreview {
  name: string;
  eventCount: number;
  athleteCount: number;
  preview: ReturnType<typeof parseSheet>;
}

export function previewSheets(sheets: SheetData[]): SheetPreview[] {
  return sheets.map((sheet) => {
    const preview = parseSheet(sheet.rows, sheet.name);
    return {
      name: sheet.name,
      eventCount: preview.events.length,
      athleteCount: preview.events.reduce((total, event) => total + event.athletes.length, 0),
      preview,
    };
  });
}
