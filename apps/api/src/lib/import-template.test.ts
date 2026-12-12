import { describe, expect, it } from 'vitest';
import { parseSheet } from '@karate/core';
import { buildImportTemplate } from './import-template';
import { parseXlsx } from './sheet-io';

describe('import template generator', () => {
  it('produces the fixed Peserta columns and a guide sheet', async () => {
    const buffer = await buildImportTemplate({ competitionName: 'Kejuaraan Uji' });
    const sheets = await parseXlsx(buffer);

    expect(sheets.map((sheet) => sheet.name)).toEqual(['Peserta', 'Petunjuk']);
    expect(sheets[0].rows[0]).toEqual([
      'NOMOR PERTANDINGAN',
      'TATAMI',
      'DISIPLIN',
      'GENDER',
      'KELOMPOK USIA',
      'KELAS BERAT',
      'NO',
      'NAMA',
      'KONTINGEN',
    ]);
    expect(sheets[1].rows[0]?.[0]).toBe('TEMPLATE IMPOR TATAMI ARENA');

    const preview = parseSheet(sheets[0].rows, 'Peserta');
    expect(preview.format).toBe('template');
    expect(preview.events).toHaveLength(0);
  });
});
