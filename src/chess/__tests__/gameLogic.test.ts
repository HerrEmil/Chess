import { describe, it, expect } from 'vitest';
import type { color } from '../ai.js';
import {
  applyMove,
  checkTurnEnd,
  shouldConvertPawn,
  type GameResult,
  type GlobalChess,
} from '../main.js';
import { STARTING_BOARD, boardWithPieces } from './helpers.js';

const makeGame = (overrides: Partial<GlobalChess> = {}): GlobalChess => ({
  board: STARTING_BOARD.slice(),
  castle: {
    whiteLongCastle: true,
    whiteShortCastle: true,
    blackLongCastle: true,
    blackShortCastle: true,
  },
  enPassantTarget: null,
  halfMoveClock: 0,
  pawn: { pawnToConvert: -1 },
  positionHistory: new Map(),
  blackAI: false,
  whiteAI: false,
  boardIndex: [],
  ...overrides,
});

// --- applyMove ---

describe('applyMove', () => {
  it('resets half-move clock on pawn move', () => {
    const game = makeGame({ halfMoveClock: 5 });
    const result = applyMove(game, 52, 44); // e2-e4
    expect(result.halfMoveClock).toBe(0);
  });

  it('resets half-move clock on capture', () => {
    const game = makeGame({
      board: boardWithPieces([
        { piece: 'n', index: 40 },
        { piece: 'P', index: 33 },
      ]),
      halfMoveClock: 7,
    });
    const result = applyMove(game, 40, 33); // knight captures
    expect(result.halfMoveClock).toBe(0);
  });

  it('increments half-move clock on quiet move', () => {
    const game = makeGame({
      board: boardWithPieces([
        { piece: 'n', index: 57 },
        { piece: 'K', index: 4 },
      ]),
      halfMoveClock: 3,
    });
    const result = applyMove(game, 57, 42); // Ng1-f3
    expect(result.halfMoveClock).toBe(4);
  });

  it('returns en passant capture index', () => {
    const game = makeGame({
      board: boardWithPieces([
        { piece: 'p', index: 33 },
        { piece: 'P', index: 34 },
      ]),
      enPassantTarget: 42,
    });
    const result = applyMove(game, 33, 42);
    expect(result.enPassantCaptureIndex).toBe(34);
  });

  it('returns null en passant capture index for normal move', () => {
    const game = makeGame();
    const result = applyMove(game, 52, 44);
    expect(result.enPassantCaptureIndex).toBeNull();
  });

  it('returns castling rook move for white kingside', () => {
    const game = makeGame({
      board: boardWithPieces([
        { piece: 'k', index: 60 },
        { piece: 'r', index: 63 },
      ]),
    });
    const result = applyMove(game, 60, 62);
    expect(result.castlingRookMove).toEqual([63, 61]);
  });

  it('updates castling state when king moves', () => {
    const game = makeGame({
      board: boardWithPieces([
        { piece: 'k', index: 60 },
        { piece: 'r', index: 63 },
        { piece: 'r', index: 56 },
      ]),
    });
    const result = applyMove(game, 60, 61);
    expect(result.castle.whiteLongCastle).toBe(false);
    expect(result.castle.whiteShortCastle).toBe(false);
  });

  it('sets en passant target on double pawn push', () => {
    const game = makeGame();
    const result = applyMove(game, 52, 36); // e2-e4
    expect(result.enPassantTarget).toBe(44);
  });
});

// --- checkTurnEnd ---

describe('checkTurnEnd', () => {
  it('returns opposite color', () => {
    const result = checkTurnEnd(makeGame(), 'white');
    expect(result.newTurn).toBe('black');
  });

  it('detects checkmate', () => {
    // Back-rank mate: rook on a8 checks king on h8, pawns on g7/h7 block escape
    const board = boardWithPieces([
      { piece: 'K', index: 7 },
      { piece: 'P', index: 14 },
      { piece: 'P', index: 15 },
      { piece: 'r', index: 0 },
      { piece: 'k', index: 60 },
    ]);
    const game = makeGame({ board });
    const result = checkTurnEnd(game, 'white');
    expect(result.gameEnd).toBe('checkmate');
  });

  it('detects stalemate', () => {
    // Black king on a8, white queen on b6, white king on c8 — black to move, stalemate
    const board = boardWithPieces([
      { piece: 'K', index: 0 },
      { piece: 'q', index: 17 },
      { piece: 'k', index: 2 },
    ]);
    const game = makeGame({ board });
    const result = checkTurnEnd(game, 'white');
    expect(result.gameEnd).toBe('stalemate');
  });

  it('detects threefold repetition', () => {
    const game = makeGame();

    // Simulate caller applying positionEntry between calls
    let result = checkTurnEnd(game, 'white');
    game.positionHistory.set(
      result.positionEntry.key,
      result.positionEntry.count,
    );

    result = checkTurnEnd(game, 'white');
    game.positionHistory.set(
      result.positionEntry.key,
      result.positionEntry.count,
    );

    // Third call triggers repetition
    result = checkTurnEnd(game, 'white');
    expect(result.gameEnd).toBe('repetition');
  });

  // Plays the moves the way makeMove and switchTurn do, White first, and
  // returns how each turn ended.
  const playMoves = (
    game: GlobalChess,
    moves: [number, number][],
  ): (GameResult | null)[] => {
    let turn: color = 'white';
    return moves.map(([origin, destination]) => {
      const moved = applyMove(game, origin, destination);
      game.board = moved.board;
      game.castle = moved.castle;
      game.enPassantTarget = moved.enPassantTarget;
      game.halfMoveClock = moved.halfMoveClock;
      const result = checkTurnEnd(game, turn);
      game.positionHistory.set(
        result.positionEntry.key,
        result.positionEntry.count,
      );
      turn = result.newTurn;
      return result.gameEnd;
    });
  };

  // ...Nf6, Nf3, ...Ng8, Ng1: back to the same position, Black to move.
  const knightsOutAndBack: [number, number][] = [
    [6, 21],
    [62, 45],
    [21, 6],
    [45, 62],
  ];

  it('counts a position first reached by a double pawn push that no pawn can capture en passant', () => {
    // After 1. e4 the en passant square is e3, but Black has no pawn next to
    // e4. The position returns after each knight round trip: three occurrences.
    const ends = playMoves(makeGame(), [
      [52, 36],
      ...knightsOutAndBack,
      ...knightsOutAndBack,
    ]);
    expect(ends).toEqual([...Array<null>(8).fill(null), 'repetition']);
  });

  it('does not count that first occurrence when a pawn could capture en passant', () => {
    // The black pawn on d4 can take 1. e4 en passant, so the position right
    // after 1. e4 differs from the one the knights return to twice.
    const board = boardWithPieces([
      { piece: 'K', index: 4 },
      { piece: 'N', index: 6 },
      { piece: 'P', index: 35 },
      { piece: 'p', index: 52 },
      { piece: 'k', index: 60 },
      { piece: 'n', index: 62 },
    ]);
    const ends = playMoves(makeGame({ board }), [
      [52, 36],
      ...knightsOutAndBack,
      ...knightsOutAndBack,
    ]);
    expect(ends).toEqual(Array<null>(9).fill(null));
  });

  it('detects fifty-move rule', () => {
    const game = makeGame({ halfMoveClock: 100 });
    const result = checkTurnEnd(game, 'white');
    expect(result.gameEnd).toBe('fifty-move');
  });

  it('reports checkmate, not a fifty-move draw, when the 100th half-move mates', () => {
    const board = boardWithPieces([
      { piece: 'K', index: 7 },
      { piece: 'P', index: 14 },
      { piece: 'P', index: 15 },
      { piece: 'r', index: 0 },
      { piece: 'k', index: 60 },
    ]);
    const game = makeGame({ board, halfMoveClock: 100 });
    const result = checkTurnEnd(game, 'white');
    expect(result.gameEnd).toBe('checkmate');
  });

  // Kings on e1 and e8, plus the given pieces.
  const kingsWith = (
    pieces: { piece: string; index: number }[] = [],
  ): string[] =>
    boardWithPieces([
      { piece: 'k', index: 60 },
      { piece: 'K', index: 4 },
      ...pieces,
    ]);

  it('draws king against king', () => {
    const game = makeGame({ board: kingsWith() });
    const result = checkTurnEnd(game, 'white');
    expect(result.gameEnd).toBe('insufficient-material');
    expect(result.shouldTriggerAI).toBe(false);
  });

  it('draws a lone bishop against a bare king', () => {
    const game = makeGame({ board: kingsWith([{ piece: 'b', index: 58 }]) });
    expect(checkTurnEnd(game, 'white').gameEnd).toBe('insufficient-material');
  });

  it('draws a lone knight against a bare king', () => {
    const game = makeGame({ board: kingsWith([{ piece: 'N', index: 1 }]) });
    expect(checkTurnEnd(game, 'white').gameEnd).toBe('insufficient-material');
  });

  it('draws one bishop each when both stand on the same color', () => {
    // White bishop c1 and black bishop f8 are both on dark squares.
    const game = makeGame({
      board: kingsWith([
        { piece: 'b', index: 58 },
        { piece: 'B', index: 5 },
      ]),
    });
    expect(checkTurnEnd(game, 'white').gameEnd).toBe('insufficient-material');
  });

  it('draws even with promoted bishops if every bishop is on the same color', () => {
    const bishops = [
      { piece: 'b', index: 58 },
      { piece: 'b', index: 1 },
    ];
    const game = makeGame({ board: kingsWith(bishops) });
    expect(checkTurnEnd(game, 'white').gameEnd).toBe('insufficient-material');

    const third = makeGame({
      board: kingsWith([...bishops, { piece: 'B', index: 5 }]),
    });
    expect(checkTurnEnd(third, 'white').gameEnd).toBe('insufficient-material');
  });

  it('plays on with one bishop each on opposite colors', () => {
    // White bishop c1 is on a dark square, black bishop c8 on a light one.
    const game = makeGame({
      board: kingsWith([
        { piece: 'b', index: 58 },
        { piece: 'B', index: 2 },
      ]),
    });
    expect(checkTurnEnd(game, 'white').gameEnd).toBeNull();
  });

  it('plays on while a mate can still be reached', () => {
    const stillAlive = [
      [{ piece: 'p', index: 52 }], // a pawn can promote
      [{ piece: 'r', index: 56 }],
      [
        { piece: 'n', index: 57 },
        { piece: 'N', index: 1 },
      ], // a knight each
      [
        { piece: 'n', index: 57 },
        { piece: 'n', index: 62 },
      ], // two knights against a bare king
      [
        { piece: 'b', index: 58 },
        { piece: 'N', index: 1 },
      ], // bishop against knight
    ];
    for (const pieces of stillAlive) {
      const game = makeGame({ board: kingsWith(pieces) });
      expect(checkTurnEnd(game, 'white').gameEnd).toBeNull();
    }
  });

  it('sets shouldTriggerAI when next player is AI', () => {
    const game = makeGame({ blackAI: true });
    const result = checkTurnEnd(game, 'white');
    expect(result.shouldTriggerAI).toBe(true);
  });

  it('does not trigger AI for human player', () => {
    const game = makeGame({ blackAI: false });
    const result = checkTurnEnd(game, 'white');
    expect(result.shouldTriggerAI).toBe(false);
  });
});

// --- shouldConvertPawn ---

describe('shouldConvertPawn', () => {
  it('returns convert_ai for AI pawn reaching promotion rank', () => {
    const game = makeGame({
      board: boardWithPieces([{ piece: 'p', index: 3 }]),
      whiteAI: true,
    });
    expect(shouldConvertPawn(game, 'white', 3)).toBe('convert_ai');
  });

  it('returns convert_human for human pawn reaching promotion rank', () => {
    const game = makeGame({
      board: boardWithPieces([{ piece: 'P', index: 56 }]),
      blackAI: false,
    });
    expect(shouldConvertPawn(game, 'black', 56)).toBe('convert_human');
  });

  it('returns switch_turn for pawn not on promotion rank', () => {
    const game = makeGame({
      board: boardWithPieces([{ piece: 'p', index: 20 }]),
    });
    expect(shouldConvertPawn(game, 'white', 20)).toBe('switch_turn');
  });

  it('returns switch_turn for non-pawn piece', () => {
    const game = makeGame({
      board: boardWithPieces([{ piece: 'q', index: 3 }]),
    });
    expect(shouldConvertPawn(game, 'white', 3)).toBe('switch_turn');
  });
});
