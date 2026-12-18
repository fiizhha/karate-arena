import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { MatchRow } from '../lib/types';
import { BracketBoard } from './Bracket';

function entry(index: number) {
  return {
    entryId: `e${index}`,
    athleteId: `a${index}`,
    name: `Atlet ${index}`,
    contingent: `Kontingen ${index}`,
    seed: null,
  };
}

function bracket(size: number): MatchRow[] {
  const rounds = Math.log2(size);
  const rows: MatchRow[] = [];
  let matchNo = 1;
  for (let round = 0; round < rounds; round += 1) {
    const count = size / 2 ** (round + 1);
    for (let index = 0; index < count; index += 1) {
      rows.push({
        id: `m${matchNo}`,
        eventId: 'evt',
        round,
        index,
        matchNo,
        isBronze: false,
        label: `M${matchNo}`,
        a: round === 0 ? entry(index * 2) : null,
        b: round === 0 ? entry(index * 2 + 1) : null,
        winner: null,
        loser: null,
        status: 'pending',
        scoreA: null,
        scoreB: null,
        result: null,
        tatami: null,
        orderNo: null,
        startedAt: null,
        completedAt: null,
      });
      matchNo += 1;
    }
  }
  return rows;
}

describe('BracketBoard', () => {
  it('splits a 64-slot bracket into two 32-slot pools and a final', () => {
    const html = renderToStaticMarkup(<BracketBoard matches={bracket(64)} />);
    expect(html).toContain('Pool A');
    expect(html).toContain('Pool B');
    expect(html).toContain('Juara Pool A');
    expect(html).toContain('Juara Pool B');
    expect(html).toContain('Juara Pool A vs Juara Pool B');
    expect(html.match(/32 peserta • 32 slot/g)).toHaveLength(2);
    // Pool B cards use the second half of the bracket, so their global index
    // must still render inside the pool grid.
    expect(html).toContain('Atlet 32');
    expect(html).toContain('Atlet 63');
  });

  it('renders Pool B cards for a 49-entry bracket', () => {
    const matches = bracket(64);
    for (const match of matches) {
      if (match.round !== 0) continue;
      // Seven byes in pool A, eight in pool B: 25 + 24 entries.
      const bye = match.index < 7 || (match.index >= 16 && match.index < 24);
      if (bye) {
        match.b = null;
        match.status = 'walkover';
      }
    }
    const html = renderToStaticMarkup(<BracketBoard matches={matches} />);
    expect(html).toContain('25 peserta • 32 slot');
    expect(html).toContain('24 peserta • 32 slot');
    expect(html).toContain('Atlet 32');
    expect(html).toContain('Atlet 62');
  });

  it('offers pool tabs so each section is one tap away', () => {
    const html = renderToStaticMarkup(<BracketBoard matches={bracket(64)} />);
    expect(html).toContain('aria-label="Pilih bagian bagan"');
    expect(html).toContain('aria-controls="bracket-a"');
    expect(html).toContain('aria-controls="bracket-b"');
    expect(html).toContain('aria-controls="bracket-final"');
    expect(html).toContain('id="bracket-a"');
    expect(html).toContain('id="bracket-b"');
    expect(html).toContain('id="bracket-final"');
    expect(html).toContain('Geser bagan untuk melihat babak berikutnya');
    // Inactive tabs are hidden on every screen size; only the selected panel
    // is visible until the user switches tabs.
    expect(html).not.toMatch(/id="bracket-a"[^>]*hidden/);
    expect(html).toMatch(/id="bracket-b"[^>]*hidden/);
    expect(html).toMatch(/id="bracket-final"[^>]*hidden/);
  });

  it('keeps a 32-slot bracket as a single drawing', () => {
    const html = renderToStaticMarkup(<BracketBoard matches={bracket(32)} />);
    expect(html).not.toContain('Pool A');
    expect(html).not.toContain('Pilih bagian bagan');
    expect(html).toContain('Juara');
  });

  it('shows byes and empty slots as Menunggu without bye labels', () => {
    const matches = bracket(8);
    matches[0].b = null;
    matches[0].status = 'walkover';
    matches[1].a = null;
    matches[1].b = null;
    matches[1].status = 'empty';
    const html = renderToStaticMarkup(<BracketBoard matches={matches} />);
    expect(html).toContain('Menunggu');
    // The athlete in the bye slot is still shown; the empty slot has no name.
    expect(html).toContain('Atlet 0');
    expect(html).not.toContain('Atlet 2');
    expect(html).not.toMatch(
      /Lolos otomatis|Tanpa peserta|Tidak ada peserta|>Bye<|>Kosong<|>Maju<|>BYE</,
    );
  });
});
