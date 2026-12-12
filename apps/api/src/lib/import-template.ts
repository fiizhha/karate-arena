import ExcelJS from 'exceljs';

export interface ImportTemplateOptions {
  competitionName?: string | null;
}

const HEADERS = [
  { header: 'NOMOR PERTANDINGAN', key: 'event', width: 46 },
  { header: 'TATAMI', key: 'tatami', width: 10 },
  { header: 'DISIPLIN', key: 'discipline', width: 14 },
  { header: 'GENDER', key: 'gender', width: 14 },
  { header: 'KELOMPOK USIA', key: 'ageGroup', width: 20 },
  { header: 'KELAS BERAT', key: 'weightClass', width: 16 },
  { header: 'NO', key: 'no', width: 8 },
  { header: 'NAMA', key: 'name', width: 34 },
  { header: 'KONTINGEN', key: 'contingent', width: 30 },
];

const EXAMPLE_ROWS = [
  ['PRA PEMULA KATA PERORANGAN PUTRI', 1, 'Kata', 'Putri', 'PRA PEMULA', '', 1, 'AFIQA KHAIRUNNISA', 'ISHOKUIKI'],
  ['PRA PEMULA KATA PERORANGAN PUTRI', 1, 'Kata', 'Putri', 'PRA PEMULA', '', 2, 'YASMINE ARUMI FERDIAN', 'DOJO UNIS'],
  ['PRA PEMULA KUMITE -30 KG PUTRA', 2, 'Kumite', 'Putra', 'PRA PEMULA', '-30 kg', 1, 'RAFI AHMAD FADILLAH', 'HIKARI'],
  ['PRA PEMULA KUMITE -30 KG PUTRA', 2, 'Kumite', 'Putra', 'PRA PEMULA', '-30 kg', 2, 'BAGAS PRATAMA', 'DOJO UNIS'],
];

const MAX_DATA_ROWS = 500;

export async function buildImportTemplate(options: ImportTemplateOptions = {}): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Tatami Arena';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet('Peserta', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  sheet.columns = HEADERS.map((column) => ({ header: column.header, key: column.key, width: column.width }));
  sheet.autoFilter = { from: 'A1', to: `I${MAX_DATA_ROWS + 1}` };
  sheet.getRow(1).height = 26;

  const headerRow = sheet.getRow(1);
  headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
  headerRow.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
  headerRow.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF1E293B' },
  };
  sheet.getCell('A1').alignment = { vertical: 'middle', horizontal: 'left' };

  for (let row = 2; row <= MAX_DATA_ROWS + 1; row += 1) {
    sheet.getCell(`B${row}`).dataValidation = {
      type: 'whole',
      operator: 'between',
      allowBlank: true,
      showErrorMessage: true,
      errorTitle: 'Tatami tidak valid',
      error: 'Isi nomor tatami 1 sampai 20, atau kosongkan untuk diatur menyusul.',
      formulae: [1, 20],
    };
    sheet.getCell(`C${row}`).dataValidation = {
      type: 'list',
      allowBlank: true,
      showErrorMessage: true,
      errorTitle: 'Disiplin tidak valid',
      error: 'Pilih Kata atau Kumite.',
      formulae: ['"Kata,Kumite"'],
    };
    sheet.getCell(`D${row}`).dataValidation = {
      type: 'list',
      allowBlank: true,
      showErrorMessage: true,
      errorTitle: 'Gender tidak valid',
      error: 'Pilih Putra, Putri, atau Campuran.',
      formulae: ['"Putra,Putri,Campuran"'],
    };
    sheet.getCell(`G${row}`).dataValidation = {
      type: 'whole',
      operator: 'greaterThanOrEqual',
      allowBlank: true,
      showErrorMessage: true,
      errorTitle: 'Nomor tidak valid',
      error: 'Nomor urut peserta harus berupa angka.',
      formulae: [0],
    };
  }

  const guide = workbook.addWorksheet('Petunjuk');
  guide.columns = [
    { key: 'title', width: 26 },
    { key: 'text', width: 88 },
  ];
  guide.getCell('A1').value = 'TEMPLATE IMPOR TATAMI ARENA';
  guide.getCell('A1').font = { bold: true, size: 16, color: { argb: 'FF0F172A' } };
  guide.mergeCells('A1:B1');
  guide.getCell('A2').value =
    options.competitionName
      ? `Kompetisi: ${options.competitionName}. Isi sheet "Peserta" tanpa mengubah susunan kolom.`
      : 'Isi sheet "Peserta" tanpa mengubah susunan kolom.';
  guide.getCell('A2').font = { color: { argb: 'FF475569' }, size: 11 };
  guide.mergeCells('A2:B2');

  const rows: Array<[string, string]> = [
    ['Cara pakai', 'Buka sheet "Peserta", lalu isi satu baris untuk setiap atlet mulai baris 2.'],
    ['NOMOR PERTANDINGAN', 'Nama nomor. Baris dengan nama nomor yang sama otomatis digabung menjadi satu nomor.'],
    ['TATAMI', 'Nomor tatami 1-20. Boleh dikosongkan dan diatur menyusul dari halaman Jadwal.'],
    ['DISIPLIN', 'Kata atau Kumite. Boleh dikosongkan agar sistem menebak dari nama nomor.'],
    ['GENDER', 'Putra, Putri, atau Campuran.'],
    ['KELOMPOK USIA', 'Contoh: PRA PEMULA, CADET, JUNIOR, SENIOR.'],
    ['KELAS BERAT', 'Khusus Kumite, contoh: -30 kg atau +35 kg.'],
    ['NO', 'Nomor urut peserta di dalam nomor pertandingan.'],
    ['NAMA', 'Nama lengkap atlet.'],
    ['KONTINGEN', 'Nama kontingen/dojo/klub. Nama yang sama otomatis digabung.'],
    ['Catatan', 'Jangan menghapus atau mengganti nama kolom. Baris contoh di bawah hanya ilustrasi.'],
  ];
  let rowCursor = 4;
  for (const [title, text] of rows) {
    guide.getCell(`A${rowCursor}`).value = title;
    guide.getCell(`A${rowCursor}`).font = { bold: true, color: { argb: 'FF0F172A' }, size: 11 };
    guide.getCell(`B${rowCursor}`).value = text;
    guide.getCell(`B${rowCursor}`).font = { color: { argb: 'FF334155' }, size: 11 };
    guide.getCell(`B${rowCursor}`).alignment = { wrapText: true, vertical: 'top' };
    rowCursor += 1;
  }

  rowCursor += 1;
  guide.getCell(`A${rowCursor}`).value = 'CONTOH PENGISIAN';
  guide.getCell(`A${rowCursor}`).font = { bold: true, size: 12, color: { argb: 'FF0F172A' } };
  rowCursor += 1;
  const exampleStart = rowCursor;
  HEADERS.forEach((column, index) => {
    const cell = guide.getCell(exampleStart, index + 1);
    cell.value = column.header;
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10 };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
  });
  guide.getRow(exampleStart).height = 28;
  EXAMPLE_ROWS.forEach((example, exampleIndex) => {
    example.forEach((value, index) => {
      const cell = guide.getCell(exampleStart + 1 + exampleIndex, index + 1);
      cell.value = value;
      cell.font = { size: 10, color: { argb: 'FF334155' } };
      cell.border = {
        bottom: { style: 'hair', color: { argb: 'FFE2E8F0' } },
      };
      cell.alignment = { vertical: 'top', wrapText: true };
    });
  });

  guide.eachRow((row) => {
    row.alignment = { ...row.alignment, vertical: 'top' };
  });

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}
