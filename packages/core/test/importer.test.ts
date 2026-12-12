import { describe, expect, it } from 'vitest';
import { guessEventMeta, parseCsvToRows, parseSheet } from '../src/importer';

const SAMPLE = `KEJUARAAN PIALA KEMENTERIAN AGAMA BKC KAB. TANGERANG 2026,,
PRA PEMULA PUTRI,,
,,
TABEKHA BKC,,
,,
NO,NAMA ATLET,KONTINGEN
,,,
PRA PEMULA KATA PERORANGAN PUTRI,,
NO,NAMA ATLET,KONTINGEN
1,AFIQA KHAIRUNNISA,ISHOKUIKI
2,YASMINE ARUMI FERDIAN,DOJO UNIS
3,RAYNATTA ALYSHA RAJABA,MIN 6 TANGERANG
4,SOFIA DEWINA NUR MARYAM,ALLAYYINAH KARATE TEAM
5,AYSHA ANINDYA INARA WANDAPUTRI,HIKARI
6,BILQIS RASENDRIYA SETIADI,MIN 5 LEGOK
7,HANA FAIQIHAH NURFAUZI,MIN 5 LEGOK
8,MAULIDA RIZQIA,MIN 5 LEGOK
9,NISA ALYA FAIHANAH,MIN 5 LEGOK
10,JIHAN TALITA HAKAMA,MIN 5 LEGOK
11,VIANNI WONOLA,SERUT
,,
KUMITE -30 KG,,
NO,NAMA ATLET,KONTINGEN
,,,
KUMITE -35 Kg,,
NO,NAMA ATLET,KONTINGEN
,,,
KUMITE +35 Kg,,
NO,NAMA ATLET,KONTINGEN
`;

describe('rekap parser', () => {
  it('reads the example sheet', () => {
    const rows = parseCsvToRows(SAMPLE);
    const preview = parseSheet(rows, 'REKAP PESERTA');
    expect(preview.format).toBe('rekap');
    expect(preview.events).toHaveLength(4);
    const kata = preview.events.find((e) => /KATA PERORANGAN/i.test(e.name));
    expect(kata?.athletes).toHaveLength(11);
    expect(kata?.athletes[0].name).toBe('AFIQA KHAIRUNNISA');
    expect(kata?.athletes[0].contingent).toBe('ISHOKUIKI');
    expect(kata?.discipline).toBe('kata');
    expect(kata?.gender).toBe('female');
    expect(kata?.ageGroup).toBe('PRA PEMULA');
    expect(preview.events.filter((e) => /KUMITE/i.test(e.name))).toHaveLength(3);
  });

  it('reads a flat sheet', () => {
    const rows = [
      ['EVENT', 'NO', 'NAMA', 'KONTINGEN'],
      ['KUMITE -30 KG PUTRA', '1', 'Budi', 'Dojo A'],
      ['KUMITE -30 KG PUTRA', '2', 'Andi', 'Dojo B'],
      ['KATA PUTRI', '1', 'Sari', 'Dojo C'],
    ];
    const preview = parseSheet(rows, 'FLAT');
    expect(preview.format).toBe('flat');
    expect(preview.events).toHaveLength(2);
    expect(preview.events[0].athletes).toHaveLength(2);
  });
});

describe('event metadata', () => {
  it('guesses discipline, gender and weight', () => {
    const meta = guessEventMeta('KUMITE -30 KG PUTRI');
    expect(meta.discipline).toBe('kumite');
    expect(meta.gender).toBe('female');
    expect(meta.weightClass).toBe('-30 kg');
  });
});

describe('ready-to-use import template', () => {
  it('reads the fixed column layout with per-event tatami and metadata', () => {
    const rows = [
      [
        'NOMOR PERTANDINGAN',
        'TATAMI',
        'DISIPLIN',
        'GENDER',
        'KELOMPOK USIA',
        'KELAS BERAT',
        'NO',
        'NAMA',
        'KONTINGEN',
      ],
      [
        'PRA PEMULA KUMITE -30 KG PUTRA',
        2,
        'Kumite',
        'Putra',
        'PRA PEMULA',
        '-30 kg',
        1,
        'RAFI AHMAD FADILLAH',
        'HIKARI',
      ],
      [
        'PRA PEMULA KUMITE -30 KG PUTRA',
        2,
        'Kumite',
        'Putra',
        'PRA PEMULA',
        '-30 kg',
        2,
        'BAGAS PRATAMA',
        'DOJO UNIS',
      ],
      [
        'PRA PEMULA KATA PERORANGAN PUTRI',
        1,
        'Kata',
        'Putri',
        'PRA PEMULA',
        '',
        1,
        'AFIQA KHAIRUNNISA',
        'ISHOKUIKI',
      ],
    ];

    const preview = parseSheet(rows, 'Peserta');
    expect(preview.format).toBe('template');
    expect(preview.events).toHaveLength(2);

    const kumite = preview.events.find((event) => /KUMITE/i.test(event.name));
    expect(kumite?.tatami).toBe(2);
    expect(kumite?.discipline).toBe('kumite');
    expect(kumite?.gender).toBe('male');
    expect(kumite?.ageGroup).toBe('PRA PEMULA');
    expect(kumite?.weightClass).toBe('-30 kg');
    expect(kumite?.athletes.map((athlete) => athlete.name)).toEqual([
      'RAFI AHMAD FADILLAH',
      'BAGAS PRATAMA',
    ]);

    const kata = preview.events.find((event) => /KATA/i.test(event.name));
    expect(kata?.tatami).toBe(1);
    expect(kata?.discipline).toBe('kata');
    expect(kata?.gender).toBe('female');
    expect(kata?.weightClass).toBeNull();
    expect(kata?.athletes[0].contingent).toBe('ISHOKUIKI');
  });
});
