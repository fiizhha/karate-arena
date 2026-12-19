import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { buildMatches, drawSlots, settleMatches } from '@karate/core';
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
    // Atlet 32 is a first-round bye, so the bye box stays empty; the first
    // real Pool B match still renders both athletes.
    expect(html).not.toContain('Atlet 32');
    expect(html).toContain('Atlet 48');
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

  it('hides first-round byes and lists them directly in round 2 on the blue side', () => {
    const matches = bracket(8);
    const byeWinner = matches[0].a!;
    matches[0].b = null;
    matches[0].status = 'walkover';
    matches[0].winner = byeWinner;
    matches[1].a = null;
    matches[1].b = null;
    matches[1].status = 'empty';
    const round2 = matches.find((match) => match.round === 1 && match.index === 0)!;
    round2.a = null;
    round2.b = byeWinner;
    round2.status = 'pending';
    const html = renderToStaticMarkup(<BracketBoard matches={matches} />);
    // Two first-round bye boxes plus the Babak 2 bye card are labelled "Bye".
    expect(html.match(/>Bye</g)).toHaveLength(3);
    // Only genuinely unready later-round slots keep "Menunggu" / the empty note.
    expect(html.match(/>Menunggu</g)).toHaveLength(2);
    expect(html.match(/Belum ada peserta/g)).toHaveLength(2);
    // The bye athlete is not listed in Babak 1 (empty box); they appear only
    // in the Babak 2 card, once as the title attribute and once as the name.
    expect(html.split('Atlet 0').length - 1).toBe(2);
    expect(html).not.toContain('Atlet 1');
    expect(html).not.toContain('Atlet 2');
    expect(html).toContain('border-ao/40');
    expect(html).not.toContain('border-aka/40');
    expect(html).not.toMatch(/Lolos otomatis|Tanpa peserta|Tidak ada peserta|>Kosong<|>Maju</);
  });

  it('keeps Menunggu when a real-match winner is waiting for an opponent', () => {
    const matches = bracket(8);
    const realWinner = matches[0].a!;
    matches[0].status = 'completed';
    matches[0].winner = realWinner;
    const round2 = matches.find((match) => match.round === 1 && match.index === 0)!;
    round2.a = realWinner;
    round2.b = null;
    round2.status = 'pending';
    const html = renderToStaticMarkup(<BracketBoard matches={matches} />);
    expect(html).not.toContain('>Bye<');
    expect(html.match(/>Menunggu</g)).toHaveLength(3);
    expect(html.match(/Belum ada peserta/g)).toHaveLength(2);
  });

  it('renders a reference-layout 11/16 bracket with hidden opening byes and natural sides', () => {
    const draw = drawSlots(
      Array.from({ length: 11 }, (_, index) => ({
        entryId: `ref-${index + 1}`,
        athleteId: `ref-athlete-${index + 1}`,
        name: `Atlet ${String(index + 1).padStart(2, '0')}`,
        contingent: `Kontingen ${String(index + 1).padStart(2, '0')}`,
      })),
      { separateClubs: false, random: () => 0.42 },
    );
    const matches: MatchRow[] = settleMatches(buildMatches(draw.slots)).map((match) => ({
      id: `m${match.matchNo}`,
      eventId: 'evt',
      round: match.round,
      index: match.index,
      matchNo: match.matchNo,
      isBronze: Boolean(match.isBronze),
      label: `M${match.matchNo}`,
      a: match.a,
      b: match.b,
      winner: match.winner,
      loser: match.loser,
      status: match.status,
      scoreA: match.scoreA ?? null,
      scoreB: match.scoreB ?? null,
      result: null,
      tatami: null,
      orderNo: null,
      startedAt: null,
      completedAt: null,
    }));

    const html = renderToStaticMarkup(<BracketBoard matches={matches} />);
    // Five hidden first-round bye boxes + three Babak 2 waiting-bye headers.
    expect(html.match(/>Bye</g)).toHaveLength(8);

    const round1 = matches
      .filter((match) => match.round === 1 && !match.isBronze)
      .sort((left, right) => left.index - right.index);
    // Single byes meet unresolved real matches on the blue side.
    for (const index of [0, 1, 2]) {
      expect(round1[index].status).toBe('pending');
      expect(round1[index].a).toBeNull();
      expect(round1[index].b).toBeTruthy();
    }
    // The two upper-half byes meet as a normal numbered card, upper/red first.
    const bothByes = round1[3];
    expect(bothByes.status).toBe('ready');
    expect(bothByes.a).toBeTruthy();
    expect(bothByes.b).toBeTruthy();
    const aTitle = `title="${bothByes.a!.name} — ${bothByes.a!.contingent}"`;
    const bTitle = `title="${bothByes.b!.name} — ${bothByes.b!.contingent}"`;
    expect(html.indexOf(aTitle)).toBeGreaterThan(-1);
    expect(html.indexOf(bTitle)).toBeGreaterThan(html.indexOf(aTitle));
    expect(html).toContain(`>M${bothByes.matchNo}<`);

    // Opening bye athletes are hidden in Babak 1 and only listed in Babak 2.
    for (const match of matches.filter((item) => item.round === 0 && item.status === 'walkover')) {
      const athlete = match.winner ?? match.a ?? match.b;
      expect(athlete).toBeTruthy();
      expect(html.split(athlete!.name).length - 1).toBe(2);
    }
    expect(html).toContain('border-ao/40');
  });
});
