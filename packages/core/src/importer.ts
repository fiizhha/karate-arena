import type {
  Discipline,
  Gender,
  ImportedAthlete,
  ImportedEvent,
  ImportPreview,
} from './types';

export type Cell = unknown;

function cleanCell(value: Cell): string {
  if (value == null) return '';
  if (typeof value === 'string') return value.replace(/\s+/g, ' ').trim();
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '';
  if (typeof value === 'boolean') return value ? 'TRUE' : '';
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === 'object') {
    const obj = value as { text?: string; richText?: { text: string }[]; result?: unknown };
    if (typeof obj.text === 'string') return obj.text.replace(/\s+/g, ' ').trim();
    if (Array.isArray(obj.richText)) return obj.richText.map((part) => part.text).join('').replace(/\s+/g, ' ').trim();
    if (obj.result != null) return cleanCell(obj.result);
  }
  return String(value).replace(/\s+/g, ' ').trim();
}

function normalizeRow(row: Cell[]): string[] {
  return row.map(cleanCell);
}

function nonEmptyCount(row: string[]): number {
  return row.filter(Boolean).length;
}

function looksLikeTitle(row: string[]): boolean {
  const nonEmpty = row.map((cell) => cell.trim()).filter(Boolean);
  if (nonEmpty.length !== 1) return false;
  const text = nonEmpty[0];
  if (!text || text.length < 3) return false;
  if (/^\d+([.,]\d+)?$/.test(text)) return false;
  if (/^(no|nama|kontingen|dojo|club|klub|keterangan)$/i.test(text)) return false;
  return true;
}

interface HeaderInfo {
  nameIndex: number;
  clubIndex: number;
  noIndex: number;
  eventIndex: number;
  tatamiIndex: number;
  disciplineIndex: number;
  genderIndex: number;
  ageGroupIndex: number;
  weightClassIndex: number;
  structured: boolean;
}

function headerIndex(upper: string[], matcher: (cell: string) => boolean): number {
  return upper.findIndex(matcher);
}

function findHeader(row: string[]): HeaderInfo | null {
  const upper = row.map((cell) => cell.toUpperCase());
  const nameIndex = upper.findIndex((cell) => cell.includes('NAMA'));
  const clubIndex = upper.findIndex(
    (cell) => cell.includes('KONTINGEN') || cell.includes('DOJO') || cell.includes('CLUB') || cell.includes('KLUB'),
  );
  if (nameIndex < 0 || clubIndex < 0) return null;
  const noIndex = upper.findIndex((cell) => cell === 'NO' || cell === 'NO.' || cell === 'NOMOR');
  // "KELAS BERAT" is a weight-class column, not the event name column.
  const eventIndex = upper.findIndex(
    (cell) =>
      cell.includes('NOMOR PERTANDINGAN') ||
      cell.includes('EVENT') ||
      cell.includes('KATEGORI') ||
      cell === 'KELAS',
  );
  const tatamiIndex = headerIndex(upper, (cell) => cell === 'TATAMI' || cell.startsWith('TATAMI '));
  const disciplineIndex = headerIndex(upper, (cell) => cell.includes('DISIPLIN'));
  const genderIndex = headerIndex(
    upper,
    (cell) => cell === 'GENDER' || cell.includes('JENIS KELAMIN') || cell === 'JK',
  );
  const ageGroupIndex = headerIndex(
    upper,
    (cell) => cell.includes('KELOMPOK USIA') || cell.includes('KATEGORI USIA') || cell === 'USIA',
  );
  const weightClassIndex = headerIndex(
    upper,
    (cell) => cell.includes('KELAS BERAT') || cell === 'BERAT BADAN' || cell === 'BERAT',
  );
  return {
    nameIndex,
    clubIndex,
    noIndex,
    eventIndex,
    tatamiIndex,
    disciplineIndex,
    genderIndex,
    ageGroupIndex,
    weightClassIndex,
    structured:
      eventIndex >= 0 &&
      (tatamiIndex >= 0 ||
        disciplineIndex >= 0 ||
        genderIndex >= 0 ||
        ageGroupIndex >= 0 ||
        weightClassIndex >= 0 ||
        upper[eventIndex].includes('NOMOR PERTANDINGAN')),
  };
}

function parseDiscipline(value: string): Discipline | null {
  const text = value.trim().toUpperCase();
  if (!text) return null;
  if (text.includes('KATA')) return 'kata';
  if (text.includes('KUMITE')) return 'kumite';
  return null;
}

function parseGender(value: string): Gender | null {
  const text = value.trim().toUpperCase();
  if (!text) return null;
  if (text.includes('PUTRI') || text.includes('WANITA') || text.includes('PEREMPUAN') || text === 'FEMALE') {
    return 'female';
  }
  if (text.includes('PUTRA') || text.includes('PRIA') || text.includes('LAKI') || text === 'MALE') {
    return 'male';
  }
  if (text.includes('CAMPUR') || text.includes('MIXED')) return 'mixed';
  return null;
}

function parseTatami(value: string): number | null {
  const match = value.match(/\d+/);
  if (!match) return null;
  const tatami = Number.parseInt(match[0], 10);
  return Number.isFinite(tatami) && tatami >= 1 && tatami <= 20 ? tatami : null;
}


export function guessEventMeta(name: string): {
  discipline: Discipline | null;
  gender: Gender | null;
  ageGroup: string | null;
  weightClass: string | null;
} {
  const discipline = /kata/i.test(name) ? 'kata' : /kumite/i.test(name) ? 'kumite' : null;
  const gender = /putri|wanita|female|perempuan/i.test(name)
    ? 'female'
    : /putra|pria|male|laki/i.test(name)
      ? 'male'
      : null;
  const weight = name.match(/([+-]?\d+(?:[.,]\d+)?)\s*kg/i);
  const weightClass = weight ? `${weight[1].replace(',', '.')} kg` : null;
  const age = name.match(
    /(PRA\s*PEMULA|PEMULA|USIA\s*DINI|ANAK|CADET|KADET|JUNIOR|SENIOR|VETERAN|U-?\s*\d+)/i,
  );
  const ageGroup = age ? age[0].replace(/\s+/g, ' ').toUpperCase() : null;
  return { discipline, gender, ageGroup, weightClass };
}

const EVENT_HINT = /(KATA|KUMITE|KG\b)/i;

export function parseRekapRows(input: Cell[][]): ImportedEvent[] {
  const rows = input.map(normalizeRow);
  const events: ImportedEvent[] = [];
  let currentTitle = '';
  let i = 0;

  while (i < rows.length) {
    const row = rows[i];
    if (nonEmptyCount(row) === 0) {
      i += 1;
      continue;
    }

    const header = findHeader(row);
    if (header) {
      if (header.eventIndex >= 0) {
        // Flat sheet with an EVENT/KATEGORI column: handled by parseFlatRows.
        i += 1;
        continue;
      }
      const athletes: ImportedAthlete[] = [];
      i += 1;
      let blankStreak = 0;

      while (i < rows.length) {
        const current = rows[i];
        if (nonEmptyCount(current) === 0) {
          blankStreak += 1;
          i += 1;
          if (blankStreak >= 2) break;
          continue;
        }
        blankStreak = 0;

        const name = current[header.nameIndex] ?? '';
        if (!name) {
          if (looksLikeTitle(current) || findHeader(current)) break;
          i += 1;
          continue;
        }

        // A new header means a new table; stop here.
        if (findHeader(current)) break;

        const club = current[header.clubIndex]?.trim() || 'Tanpa kontingen';
        const noRaw = header.noIndex >= 0 ? current[header.noIndex] ?? '' : '';
        const no = Number.parseInt(noRaw.replace(/[^\d]/g, ''), 10);
        athletes.push({ no: Number.isFinite(no) ? no : null, name, contingent: club });
        i += 1;
      }

      if (currentTitle) {
        const title = currentTitle;
        const hasHint = EVENT_HINT.test(title);
        if (hasHint || athletes.length > 0) {
          events.push({
            name: title,
            ...guessEventMeta(title),
            athletes,
          });
        }
      } else if (athletes.length > 0) {
        events.push({
          name: `Event ${events.length + 1}`,
          ...guessEventMeta(`Event ${events.length + 1}`),
          athletes,
        });
      }
      continue;
    }

    if (looksLikeTitle(row)) {
      currentTitle = row.map((cell) => cell.trim()).filter(Boolean).join(' ');
    }
    i += 1;
  }

  return mergeDuplicateEvents(events);
}

export function parseFlatRows(input: Cell[][]): ImportedEvent[] {
  const rows = input.map(normalizeRow);
  let header: HeaderInfo | null = null;
  let headerRow = -1;

  for (let i = 0; i < Math.min(rows.length, 20); i += 1) {
    const found = findHeader(rows[i]);
    if (found && found.eventIndex >= 0) {
      header = found;
      headerRow = i;
      break;
    }
  }
  if (!header) return [];

  const grouped = new Map<string, ImportedEvent>();
  for (let i = headerRow + 1; i < rows.length; i += 1) {
    const row = rows[i];
    if (nonEmptyCount(row) === 0) continue;
    const eventName = row[header.eventIndex]?.trim();
    const name = row[header.nameIndex]?.trim();
    if (!eventName || !name) continue;
    const club = row[header.clubIndex]?.trim() || 'Tanpa kontingen';
    const noRaw = header.noIndex >= 0 ? row[header.noIndex] ?? '' : '';
    const no = Number.parseInt(noRaw.replace(/[^\d]/g, ''), 10);
    const explicit = {
      tatami: header.tatamiIndex >= 0 ? parseTatami(row[header.tatamiIndex] ?? '') : null,
      discipline:
        header.disciplineIndex >= 0 ? parseDiscipline(row[header.disciplineIndex] ?? '') : null,
      gender: header.genderIndex >= 0 ? parseGender(row[header.genderIndex] ?? '') : null,
      ageGroup: header.ageGroupIndex >= 0 ? row[header.ageGroupIndex]?.trim() || null : null,
      weightClass:
        header.weightClassIndex >= 0 ? row[header.weightClassIndex]?.trim() || null : null,
    };

    let event = grouped.get(eventName);
    if (!event) {
      const guessed = guessEventMeta(eventName);
      event = {
        name: eventName,
        discipline: explicit.discipline ?? guessed.discipline,
        gender: explicit.gender ?? guessed.gender,
        ageGroup: explicit.ageGroup ?? guessed.ageGroup,
        weightClass: explicit.weightClass ?? guessed.weightClass,
        tatami: explicit.tatami,
        athletes: [],
      };
      grouped.set(eventName, event);
    } else {
      const warnings = (event.warnings ??= []);
      if (explicit.tatami != null && event.tatami != null && explicit.tatami !== event.tatami) {
        warnings.push(
          `Tatami berbeda pada baris ${i + 1} (${explicit.tatami}) dan sebelumnya (${event.tatami}).`,
        );
      }
      if (explicit.discipline && event.discipline && explicit.discipline !== event.discipline) {
        warnings.push(`Disiplin berbeda pada baris ${i + 1}.`);
      }
      if (explicit.gender && event.gender && explicit.gender !== event.gender) {
        warnings.push(`Gender berbeda pada baris ${i + 1}.`);
      }
      if (explicit.ageGroup && event.ageGroup && explicit.ageGroup !== event.ageGroup) {
        warnings.push(`Kelompok usia berbeda pada baris ${i + 1}.`);
      }
      if (explicit.weightClass && event.weightClass && explicit.weightClass !== event.weightClass) {
        warnings.push(`Kelas berat berbeda pada baris ${i + 1}.`);
      }
      if (event.tatami == null && explicit.tatami != null) event.tatami = explicit.tatami;
      if (!event.discipline && explicit.discipline) event.discipline = explicit.discipline;
      if (!event.gender && explicit.gender) event.gender = explicit.gender;
      if (!event.ageGroup && explicit.ageGroup) event.ageGroup = explicit.ageGroup;
      if (!event.weightClass && explicit.weightClass) event.weightClass = explicit.weightClass;
    }
    event.athletes.push({
      no: Number.isFinite(no) ? no : null,
      name,
      contingent: club,
    });
  }

  return mergeDuplicateEvents([...grouped.values()]);
}

function mergeDuplicateEvents(events: ImportedEvent[]): ImportedEvent[] {
  const map = new Map<string, ImportedEvent>();
  for (const event of events) {
    const key = event.name.trim().toUpperCase();
    const existing = map.get(key);
    if (!existing) {
      map.set(key, { ...event, athletes: [...event.athletes], warnings: [...(event.warnings ?? [])] });
    } else {
      existing.athletes.push(...event.athletes);
      existing.warnings?.push(...(event.warnings ?? []));
      if (existing.tatami == null && event.tatami != null) existing.tatami = event.tatami;
    }
  }
  return [...map.values()];
}

interface FormHeaderInfo {
  nameIndex: number;
  clubIndex: number;
  classIndex: number;
  noIndex: number;
  genderIndex: number;
}

function findFormHeader(row: string[]): FormHeaderInfo | null {
  const upper = row.map((cell) => cell.toUpperCase());
  const nameIndex = upper.findIndex((cell) => cell.includes('NAMA'));
  const classIndex = upper.findIndex(
    (cell) =>
      cell === 'KELAS' ||
      cell.includes('KELAS YANG DIIKUTI') ||
      cell.includes('KELAS PERTANDINGAN') ||
      cell.includes('ISI KELAS'),
  );
  if (nameIndex < 0 || classIndex < 0) return null;
  const clubIndex = upper.findIndex(
    (cell) => cell.includes('KONTINGEN') || cell.includes('DOJO') || cell.includes('CLUB') || cell.includes('KLUB'),
  );
  if (clubIndex < 0) return null;
  const noIndex = upper.findIndex((cell) => cell === 'NO' || cell === 'NO.' || cell === 'NOMOR');
  const genderIndex = upper.findIndex(
    (cell) => cell === 'GENDER' || cell.includes('JENIS KELAMIN') || cell === 'JK',
  );
  return { nameIndex, clubIndex, classIndex, noIndex, genderIndex };
}

const FORM_FOOTER = /^(PETUNJUK|JUMLAH PENDAFTAR|UNTUK PENGISIAN|CATATAN)/i;

/**
 * Per-contingent registration forms ("FORMULIR PENDAFTARAN") put the class
 * in one column and repeat the athlete for every class they enter. Header
 * rows are usually preceded by a title/manager block and followed by empty
 * template rows plus an instruction block, so this parser stops at the first
 * pair of blank names or at the instruction footer.
 */
export function parseFormulirRows(input: Cell[][]): ImportedEvent[] {
  const rows = input.map(normalizeRow);
  let header: FormHeaderInfo | null = null;
  let headerRow = -1;
  for (let i = 0; i < Math.min(rows.length, 30); i += 1) {
    const found = findFormHeader(rows[i]);
    if (found) {
      header = found;
      headerRow = i;
      break;
    }
  }
  if (!header) return [];

  const grouped = new Map<string, ImportedEvent>();
  let blankNames = 0;
  // Per-contingent forms often merge the club/gender cells vertically, so only
  // the first row of a block carries a value. Carry the last value forward.
  let lastClub = '';
  let lastGender: Gender | null = null;

  for (let i = headerRow + 1; i < rows.length; i += 1) {
    const row = rows[i];
    const name = row[header.nameIndex]?.trim() ?? '';
    if (!name) {
      blankNames += 1;
      if (blankNames >= 2) break;
      continue;
    }
    blankNames = 0;
    if (FORM_FOOTER.test(name)) break;

    const eventName = row[header.classIndex]?.trim() ?? '';
    if (!eventName || /^\d+([.,]\d+)?$/.test(eventName)) continue;
    if (FORM_FOOTER.test(eventName)) break;

    const clubRaw = row[header.clubIndex]?.trim() ?? '';
    if (clubRaw) lastClub = clubRaw;
    const contingent = clubRaw || lastClub || 'Tanpa kontingen';
    const noRaw = header.noIndex >= 0 ? row[header.noIndex] ?? '' : '';
    const no = Number.parseInt(noRaw.replace(/[^\d]/g, ''), 10);
    const guessed = guessEventMeta(eventName);
    const rowGender =
      header.genderIndex >= 0 ? parseGender(row[header.genderIndex] ?? '') : null;
    if (rowGender) lastGender = rowGender;
    const effectiveGender = rowGender ?? lastGender;

    let event = grouped.get(eventName);
    if (!event) {
      event = {
        name: eventName,
        ...guessed,
        gender: guessed.gender ?? effectiveGender,
        athletes: [],
      };
      grouped.set(eventName, event);
    } else if (!event.gender && effectiveGender) {
      event.gender = effectiveGender;
    }
    event.athletes.push({ no: Number.isFinite(no) ? no : null, name, contingent });
  }

  return [...grouped.values()];
}

export function parseSheet(rows: Cell[][], sheetName?: string | null): ImportPreview {
  const warnings: string[] = [];
  let format: ImportPreview['format'] = 'unknown';
  let structuredHeaderPresent = false;
  let flatHeaderPresent = false;
  let formHeaderPresent = false;

  for (let i = 0; i < Math.min(rows.length, 30); i += 1) {
    const normalized = normalizeRow(rows[i]);
    if (findFormHeader(normalized)) {
      formHeaderPresent = true;
      break;
    }
  }

  for (const row of rows) {
    const header = findHeader(normalizeRow(row));
    if (!header || header.eventIndex < 0) continue;
    flatHeaderPresent = true;
    if (header.structured) {
      structuredHeaderPresent = true;
      break;
    }
  }

  let events: ImportedEvent[] = [];
  if (formHeaderPresent) {
    events = parseFormulirRows(rows);
    format = 'formulir';
  } else if (structuredHeaderPresent || flatHeaderPresent) {
    events = parseFlatRows(rows);
    format = structuredHeaderPresent ? 'template' : 'flat';
  } else {
    events = parseRekapRows(rows);
    format = events.length > 0 ? 'rekap' : 'unknown';
  }

  if (events.length === 0 && !formHeaderPresent) {
    events = flatHeaderPresent ? parseRekapRows(rows) : parseFlatRows(rows);
    if (events.length > 0) {
      format = flatHeaderPresent ? 'rekap' : 'flat';
    } else if (structuredHeaderPresent) {
      format = 'template';
    } else if (flatHeaderPresent) {
      format = 'flat';
    } else {
      format = 'unknown';
    }
  }

  if (events.length === 0) {
    warnings.push(
      formHeaderPresent
        ? 'Formulir pendaftaran sudah dikenali, tetapi belum ada baris peserta yang diisi.'
        : structuredHeaderPresent
          ? 'Template sudah dikenali, tetapi belum ada baris peserta yang diisi.'
          : flatHeaderPresent
            ? 'Header peserta sudah dikenali, tetapi belum ada baris peserta yang diisi.'
            : 'Tidak ada tabel peserta yang dikenali. Pastikan ada baris header NO / NAMA / KONTINGEN.',
    );
  }

  for (const event of events) {
    for (const warning of event.warnings ?? []) {
      warnings.push(`${event.name}: ${warning}`);
    }
  }

  const empty = events.filter((event) => event.athletes.length === 0);
  if (empty.length > 0) {
    warnings.push(`${empty.length} event belum memiliki peserta: ${empty.map((event) => event.name).join(', ')}.`);
  }

  const missingClub = events.flatMap((event) =>
    event.athletes.filter((athlete) => !athlete.contingent || athlete.contingent === 'Tanpa kontingen'),
  );
  if (missingClub.length > 0) {
    warnings.push(`${missingClub.length} atlet belum memiliki kontingen.`);
  }

  const seen = new Set<string>();
  const duplicates: string[] = [];
  for (const event of events) {
    for (const athlete of event.athletes) {
      const key = `${event.name}::${athlete.name.toUpperCase()}`;
      if (seen.has(key)) duplicates.push(`${athlete.name} (${event.name})`);
      seen.add(key);
    }
  }
  if (duplicates.length > 0) {
    warnings.push(`Duplikat terdeteksi: ${[...new Set(duplicates)].join(', ')}.`);
  }

  return { events, warnings, sheetName: sheetName ?? null, format };
}

export function parseCsvToRows(csv: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < csv.length; i += 1) {
    const char = csv[i];
    if (inQuotes) {
      if (char === '"') {
        if (csv[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }
      continue;
    }
    if (char === '"') {
      inQuotes = true;
    } else if (char === ',') {
      row.push(field);
      field = '';
    } else if (char === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (char !== '\r') {
      field += char;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}
