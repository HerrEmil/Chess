import { describe, expect, it, vi } from 'vitest';
import { playGame, runMatch } from '../../../tools/engine-lab/selfplay.js';
import { negamax } from '../ai.js';
import { mailboxIndex } from '../main.js';
import { STARTING_BOARD } from './helpers.js';

const settings = { depth: 1 };

describe('self-play adjudication', () => {
  it('counts the starting position and the opening toward threefold repetition', () => {
    const cycle = [
      { start: 62, goal: 45 }, // Nf3
      { start: 6, goal: 21 }, // ...Nf6
      { start: 45, goal: 62 },
      { start: 21, goal: 6 },
    ];
    expect(
      playGame({ ...settings, opening: [...cycle, ...cycle], maxPlies: 0 }),
    ).toEqual({
      outcome: 'draw',
      reason: 'repetition',
      plies: 0,
    });
  });

  it('starts the searches with both promoted queens after a pawn race', () => {
    // 1.a4 h5 2.a5 h4 3.a6 h3 4.axb7 hxg2 5.bxa8=Q gxh1=Q
    const opening = [
      { start: 48, goal: 32 },
      { start: 15, goal: 31 },
      { start: 32, goal: 24 },
      { start: 31, goal: 39 },
      { start: 24, goal: 16 },
      { start: 39, goal: 47 },
      { start: 16, goal: 9 },
      { start: 47, goal: 54 },
      { start: 9, goal: 0 },
      { start: 54, goal: 63 },
    ];
    const whiteSearch = vi.fn(negamax);
    playGame({ ...settings, whiteSearch, opening, maxPlies: 1 });
    const [board] = whiteSearch.mock.calls[0];
    expect(board[mailboxIndex[0]]).toBe('q');
    expect(board[mailboxIndex[63]]).toBe('Q');
  });

  it('scores mate on the final allowed move before adjudicating material', () => {
    const opening = [
      { start: 53, goal: 45 }, // f3
      { start: 12, goal: 28 }, // ...e5
      { start: 54, goal: 38 }, // g4
    ];
    expect(playGame({ ...settings, opening, maxPlies: 1 })).toEqual({
      outcome: 'black',
      reason: 'checkmate',
      plies: 1,
    });
  });
});

describe('paired matches', () => {
  it('uses the same opening with the two engines on opposite sides', () => {
    const candidate = vi.fn(negamax);
    const baseline = vi.fn(negamax);
    const result = runMatch({
      engines: { candidate, baseline },
      games: 2,
      depth: 1,
      seed: 35,
      maxPlies: 2,
    });
    const [white, black] = candidate.mock.calls;
    expect(white[1]).toBe('white');
    expect(black[1]).toBe('black');
    expect(baseline.mock.calls[0][1]).toBe('black');
    expect(baseline.mock.calls[1][1]).toBe('white');
    expect(white[0]).toEqual(baseline.mock.calls[1][0]);
    expect(white[0]).not.toEqual(STARTING_BOARD);
    expect(white[8]).toBeUndefined(); // Use each revision's own default leaf.
    expect(baseline.mock.calls[1][8]).toBeUndefined();
    expect(result.pairCounts).toEqual([0, 0, 1, 0, 0]);
    expect(result.newScore).toBe(1);
    expect(result.oldScore).toBe(1);
  });

  it('credits a Black win to the candidate after swapping colors', () => {
    // First game 1.e4 e5 2.Nf3 Nc6, then 1.f3 e5 2.g4 Qh4#.
    const candidate = vi
      .fn(negamax)
      .mockReturnValueOnce([52, 36, 0])
      .mockReturnValueOnce([62, 45, 0])
      .mockReturnValueOnce([12, 28, 0])
      .mockReturnValueOnce([3, 39, 0]);
    const baseline = vi
      .fn(negamax)
      .mockReturnValueOnce([12, 28, 0])
      .mockReturnValueOnce([1, 18, 0])
      .mockReturnValueOnce([53, 45, 0])
      .mockReturnValueOnce([54, 38, 0]);
    expect(
      runMatch({
        engines: { candidate, baseline },
        games: 2,
        depth: 1,
        openingPlies: 0,
        maxPlies: 4,
      }),
    ).toMatchObject({
      newScore: 1.5,
      oldScore: 0.5,
      newWins: 1,
      oldWins: 0,
      draws: 1,
      reasons: { adjudicated: 1, checkmate: 1 },
      pairCounts: [0, 0, 0, 1, 0],
    });
  });

  it('rejects an unpaired final game', () => {
    expect(() => runMatch({ games: 1, depth: 1 })).toThrow(/even/u);
  });
});
