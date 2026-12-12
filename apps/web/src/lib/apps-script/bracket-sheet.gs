/**
 * Tatami Arena — Google Sheets bracket exporter
 * ------------------------------------------------
 * Tempel SELURUH isi file ini ke Code.gs di spreadsheet panitia, lalu deploy
 * sebagai Web App. Aplikasi Tatami Arena mengirim "plan" layout yang sudah
 * jadi; skrip ini hanya menggambar plan tersebut ke tab spreadsheet.
 *
 * Langkah singkat:
 * 1. Buka spreadsheet → Ekstensi → Apps Script.
 * 2. Hapus isi Code.gs, tempel file ini.
 * 3. Deploy → Deployment baru → Jenis: Aplikasi web.
 * 4. Jalankan sebagai: Saya. Siapa yang memiliki akses: Siapa saja.
 * 5. Salin URL yang berakhiran /exec ke pengaturan Tatami Arena.
 *
 * Token di bawah harus sama dengan token di pengaturan Tatami Arena.
 */

var TOKEN = '__TATAMI_TOKEN__';

function doGet() {
  return json({
    ok: true,
    message: 'Tatami Arena bracket exporter aktif.',
    time: new Date().toISOString()
  });
}

function doPost(e) {
  try {
    var body = {};
    if (e && e.postData && e.postData.contents) {
      body = JSON.parse(e.postData.contents);
    }
    if (TOKEN && body.token !== TOKEN) {
      return json({ ok: false, error: 'Token tidak cocok dengan skrip Apps Script.' });
    }

    if (body.action === 'ping') {
      var pingSheet = SpreadsheetApp.getActiveSpreadsheet();
      if (!pingSheet) {
        return json({
          ok: false,
          error: 'Skrip harus dibuat dari spreadsheet panitia: Ekstensi → Apps Script.'
        });
      }
      return json({
        ok: true,
        spreadsheetName: pingSheet.getName(),
        spreadsheetUrl: pingSheet.getUrl(),
        time: new Date().toISOString()
      });
    }

    if (body.action === 'export') {
      var lock = LockService.getScriptLock();
      if (!lock.tryLock(30000)) {
        return json({ ok: false, error: 'Spreadsheet sedang diproses. Coba lagi beberapa detik lagi.' });
      }
      try {
        var result = exportPlan(body.plan, body.competition || {});
        return json({
          ok: true,
          sheetName: result.sheetName,
          gid: result.gid,
          spreadsheetName: result.spreadsheetName,
          spreadsheetUrl: result.spreadsheetUrl
        });
      } finally {
        lock.releaseLock();
      }
    }

    return json({ ok: false, error: 'Aksi tidak dikenal.' });
  } catch (error) {
    var message = error && error.message ? String(error.message) : String(error);
    console.error(error);
    return json({ ok: false, error: message });
  }
}

function json(value) {
  return ContentService
    .createTextOutput(JSON.stringify(value))
    .setMimeType(ContentService.MimeType.JSON);
}

function exportPlan(plan, competition) {
  if (!plan || !plan.sheetName) {
    throw new Error('Data bagan tidak lengkap.');
  }

  var spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  if (!spreadsheet) {
    throw new Error('Skrip harus dibuat dari spreadsheet panitia: Ekstensi → Apps Script.');
  }
  var sheetName = String(plan.sheetName).slice(0, 100);
  var sheet = prepareSheet(spreadsheet, sheetName);
  var rows = Number(plan.rows);
  var columns = Number(plan.columns);

  if (!rows || !columns) throw new Error('Ukuran bagan tidak valid.');
  growSheet(sheet, rows, columns);

  sheet.setHiddenGridlines(true);
  if (plan.tabColor) sheet.setTabColor(plan.tabColor);
  else sheet.setTabColor(null);

  for (var column = 0; column < plan.columnWidths.length; column += 1) {
    sheet.setColumnWidth(column + 1, Number(plan.columnWidths[column]));
  }
  applyRowHeights(sheet, plan.rowHeights);

  var range = sheet.getRange(1, 1, rows, columns);
  range.setValues(plan.values);
  range.setBackgrounds(plan.backgrounds);
  range.setFontFamilies(plan.fontFamilies);
  range.setFontSizes(plan.fontSizes);
  range.setFontWeights(plan.fontWeights);
  range.setFontColors(plan.fontColors);
  range.setHorizontalAlignments(plan.horizontalAlignments);
  range.setVerticalAlignments(plan.verticalAlignments);
  range.setWrapStrategies(wrapStrategies(plan.wraps));

  // Merge after values/styles so the top-left cell keeps its formatting.
  (plan.merges || []).forEach(function (a1) {
    sheet.getRange(a1).merge();
  });

  (plan.borders || []).forEach(function (border) {
    sheet.getRange(border.a1).setBorder(
      Boolean(border.top),
      Boolean(border.left),
      Boolean(border.bottom),
      Boolean(border.right),
      false,
      false,
      border.color || '#000000',
      borderStyle(border.style)
    );
  });

  (plan.images || []).forEach(function (image) {
    try {
      sheet.insertImage(
        image.url,
        Number(image.column),
        Number(image.row),
        Number(image.offsetX || 0),
        Number(image.offsetY || 0),
        Number(image.width || 120),
        Number(image.height || 120)
      );
    } catch (error) {
      // Logo is optional; never fail the whole export because of it.
      console.warn('Logo dilewati: ' + error);
    }
  });

  return {
    sheetName: sheet.getName(),
    gid: sheet.getSheetId(),
    spreadsheetName: spreadsheet.getName(),
    spreadsheetUrl: spreadsheet.getUrl()
  };
}

function prepareSheet(spreadsheet, sheetName) {
  var existing = spreadsheet.getSheetByName(sheetName);
  if (!existing) {
    return spreadsheet.insertSheet(sheetName);
  }

  // Replace the tab instead of clearing it so old borders, row heights, images,
  // and charts never leak into the new bracket.
  if (spreadsheet.getSheets().length === 1) {
    var replacement = spreadsheet.insertSheet('Tatami Arena (sementara)');
    spreadsheet.deleteSheet(existing);
    replacement.setName(sheetName);
    return replacement;
  }

  spreadsheet.deleteSheet(existing);
  return spreadsheet.insertSheet(sheetName);
}

function growSheet(sheet, rows, columns) {
  var maxRows = sheet.getMaxRows();
  var maxColumns = sheet.getMaxColumns();
  if (rows > maxRows) sheet.insertRowsAfter(maxRows, rows - maxRows);
  if (columns > maxColumns) sheet.insertColumnsAfter(maxColumns, columns - maxColumns);
}

function applyRowHeights(sheet, heights) {
  if (!heights || heights.length === 0) return;
  var start = 0;
  for (var index = 1; index <= heights.length; index += 1) {
    var atEnd = index === heights.length;
    if (!atEnd && heights[index] === heights[start]) continue;
    sheet.setRowHeights(start + 1, index - start, Number(heights[start]));
    start = index;
  }
}

function wrapStrategies(matrix) {
  return matrix.map(function (row) {
    return row.map(function (value) {
      if (value === 'CLIP') return SpreadsheetApp.WrapStrategy.CLIP;
      if (value === 'OVERFLOW') return SpreadsheetApp.WrapStrategy.OVERFLOW;
      return SpreadsheetApp.WrapStrategy.WRAP;
    });
  });
}

function borderStyle(value) {
  if (value === 'DASHED') return SpreadsheetApp.BorderStyle.DASHED;
  if (value === 'DOTTED') return SpreadsheetApp.BorderStyle.DOTTED;
  if (value === 'DOUBLE') return SpreadsheetApp.BorderStyle.DOUBLE;
  return SpreadsheetApp.BorderStyle.SOLID;
}
