import { describe, it, expect } from 'vitest';
import { AI, negamax } from '../ai.js';
import { boardWithPieces } from './helpers.js';
import { boardAfterMove, mailboxIndex, positionKey } from '../main.js';
import type { CastleState } from '../main.js';
import { isInCheck } from '../moveGen.js';
import { getAllValidMoves, getPiecesOfColor } from '../util.js';

const NO_CASTLE: CastleState = {
  whiteShortCastle: false,
  whiteLongCastle: false,
  blackShortCastle: false,
  blackLongCastle: false,
};

describe('AI piece-square tables', () => {
  it('pawnTable has 64 entries', () => {
    expect(AI.pawnTable).toHaveLength(64);
  });

  it('knightTable has 64 entries', () => {
    expect(AI.knightTable).toHaveLength(64);
  });

  it('bishopTable has 64 entries', () => {
    expect(AI.bishopTable).toHaveLength(64);
  });

  it('kingTable has 64 entries', () => {
    expect(AI.kingTable).toHaveLength(64);
  });

  it('kingTableEndGame has 64 entries', () => {
    expect(AI.kingTableEndGame).toHaveLength(64);
  });

  it('queenTable has 64 entries', () => {
    expect(AI.queenTable).toHaveLength(64);
  });

  it('pawn promotion row has high values', () => {
    for (let i = 0; i < 8; i++) {
      expect(AI.pawnTable[i]).toBeGreaterThan(800);
    }
  });

  it('knight table penalizes edges', () => {
    expect(AI.knightTable[0]).toBeLessThan(0);
    expect(AI.knightTable[7]).toBeLessThan(0);
    expect(AI.knightTable[56]).toBeLessThan(0);
    expect(AI.knightTable[63]).toBeLessThan(0);
    expect(AI.knightTable[27]).toBeGreaterThan(0);
    expect(AI.knightTable[28]).toBeGreaterThan(0);
  });

  it('bishop table penalizes corners', () => {
    expect(AI.bishopTable[0]).toBeLessThan(0);
    expect(AI.bishopTable[7]).toBeLessThan(0);
  });

  it('king table encourages castled position in middlegame', () => {
    expect(AI.kingTable[62]).toBeGreaterThan(0);
    expect(AI.kingTable[63]).toBeGreaterThan(0);
    expect(AI.kingTable[56]).toBeGreaterThan(0);
  });

  it('king endgame table encourages center', () => {
    expect(AI.kingTableEndGame[27]).toBeGreaterThan(AI.kingTableEndGame[0]);
    expect(AI.kingTableEndGame[28]).toBeGreaterThan(AI.kingTableEndGame[7]);
  });

  it('queen table penalizes corners and rewards center', () => {
    expect(AI.queenTable[0]).toBeLessThan(0);
    expect(AI.queenTable[7]).toBeLessThan(0);
    expect(AI.queenTable[56]).toBeLessThan(0);
    expect(AI.queenTable[63]).toBeLessThan(0);
    expect(AI.queenTable[27]).toBeGreaterThan(0);
    expect(AI.queenTable[28]).toBeGreaterThan(0);
  });
});

describe('AI difficulty settings', () => {
  it('default ply values are -1 (unset)', () => {
    expect(AI.whitePly).toBe(-1);
    expect(AI.blackPly).toBe(-1);
  });

  it('ply can be set to valid depth levels', () => {
    const original = AI.whitePly;
    AI.whitePly = 3;
    expect(AI.whitePly).toBe(3);
    AI.whitePly = original;
  });
});

describe('negamax legality', () => {
  it('does not move a pinned piece exposing own king', () => {
    // White knight on d2 (51) is pinned by black bishop on a5 (32)
    // along the a5-e1 diagonal: a5(32)→b4(41)→c3(50)→d2(51)→e1(60)
    // Moving the knight exposes the white king on e1 to the bishop.
    // White rook on h1 (63) provides alternative legal moves.
    const board = boardWithPieces([
      { piece: 'K', index: 7 }, // black king h8
      { piece: 'B', index: 32 }, // black bishop a5 (pins knight)
      { piece: 'k', index: 60 }, // white king e1
      { piece: 'n', index: 51 }, // white knight d2 (pinned)
      { piece: 'r', index: 63 }, // white rook h1
    ]);

    const [bestStart, bestGoal] = negamax(
      board,
      'white',
      1,
      -100000,
      100000,
      null,
      NO_CASTLE,
    );

    // The chosen move must not leave white king in check
    const resultBoard = boardAfterMove(board, bestStart, bestGoal);
    expect(isInCheck(resultBoard, 'white')).toBe(false);

    // The pinned knight must not be the piece that moves
    expect(bestStart).not.toBe(51);
  });

  it('never produces a move that leaves own king in check at depth 2', () => {
    // A more complex position tested at depth 2 to verify check-filtering
    // propagates through recursive calls.
    // White: king g1 (62), rook a1 (56), pawn f2 (53), pawn g2 (54), pawn h2 (55)
    // Black: king e8 (4), queen d8 (3), rook a8 (0)
    const board = boardWithPieces([
      { piece: 'K', index: 4 }, // black king e8
      { piece: 'Q', index: 3 }, // black queen d8
      { piece: 'R', index: 0 }, // black rook a8
      { piece: 'k', index: 62 }, // white king g1
      { piece: 'r', index: 56 }, // white rook a1
      { piece: 'p', index: 53 }, // white pawn f2
      { piece: 'p', index: 54 }, // white pawn g2
      { piece: 'p', index: 55 }, // white pawn h2
    ]);

    const [bestStart, bestGoal] = negamax(
      board,
      'white',
      2,
      -100000,
      100000,
      null,
      NO_CASTLE,
    );

    expect(bestStart).toBeGreaterThanOrEqual(0);
    expect(bestGoal).toBeGreaterThanOrEqual(0);

    // Verify the move is legal: white king must not be in check after the move
    const resultBoard = boardAfterMove(board, bestStart, bestGoal);
    expect(isInCheck(resultBoard, 'white')).toBe(false);
  });
});

describe('promotion in the search', () => {
  it.each([
    ['white', 22, 7, 8, 0],
    ['black', 46, 63, 48, 56],
    ['white', 22, 7, 9, 0],
    ['black', 46, 63, 49, 56],
  ] as const)(
    'sees mate when %s promotes with the king on %i and enemy king on %i from %i to %i',
    (side, king, enemyKing, from, to) => {
      // The king on the g-file covers the cornered king's escape squares.
      // From the b-file the pawn must capture a rook to deliver mate.
      const white = side === 'white';
      const pieces: { piece: string; index: number }[] = [
        { piece: white ? 'k' : 'K', index: king },
        { piece: white ? 'K' : 'k', index: enemyKing },
        { piece: white ? 'p' : 'P', index: from },
      ];
      if (from % 8 === 1) {
        pieces.push({ piece: white ? 'R' : 'r', index: to });
      }

      const [start, goal, score] = negamax(
        boardWithPieces(pieces),
        side,
        4,
        -100000,
        100000,
        null,
        NO_CASTLE,
      );
      expect([start, goal]).toEqual([from, to]);
      expect(score).toBeGreaterThanOrEqual(50000);
    },
  );
});

describe('castling in the search', () => {
  it('finds a mate that only castling delivers', () => {
    // O-O is the only mate in one: the rook lands on f1 and checks the black
    // king on f3 down the f-file, and the white king on g1 covers f2 and g2.
    // The knight covers e2/e4 and the pawns e3, g3 and g4. Rh1-f1+ is not mate
    // (the king escapes to g2), so the search has to move the rook when it
    // castles to see it.
    const board = boardWithPieces([
      { piece: 'K', index: 45 }, // black king f3
      { piece: 'k', index: 60 }, // white king e1
      { piece: 'r', index: 63 }, // white rook h1
      { piece: 'n', index: 42 }, // white knight c3
      { piece: 'p', index: 51 }, // white pawn d2
      { piece: 'p', index: 55 }, // white pawn h2
      { piece: 'p', index: 47 }, // white pawn h3
    ]);

    const [bestStart, bestGoal, score] = negamax(
      board,
      'white',
      2,
      -100000,
      100000,
      null,
      { ...NO_CASTLE, whiteShortCastle: true },
    );

    expect([bestStart, bestGoal]).toEqual([60, 62]);
    expect(score).toBeGreaterThanOrEqual(50000);
  });

  it.each([
    ['white', 'short', 60, 62, 63, 61],
    ['white', 'long', 60, 58, 56, 59],
    ['black', 'short', 4, 6, 7, 5],
    ['black', 'long', 4, 2, 0, 3],
  ] as const)(
    'moves the rook when %s castles %s',
    (side, _wing, kingFrom, kingTo, rookFrom, rookTo) => {
      const board = boardWithPieces([
        { piece: 'K', index: 4 }, // black king e8
        { piece: 'R', index: 0 }, // black rook a8
        { piece: 'R', index: 7 }, // black rook h8
        { piece: 'k', index: 60 }, // white king e1
        { piece: 'r', index: 56 }, // white rook a1
        { piece: 'r', index: 63 }, // white rook h1
      ]);
      const king = board[mailboxIndex[kingFrom]];
      const rook = board[mailboxIndex[rookFrom]];

      // Record every position the depth-1 search hands to its leaf evaluator.
      const leaves: (readonly string[])[] = [];
      negamax(
        board,
        side,
        1,
        -100000,
        100000,
        null,
        {
          whiteShortCastle: true,
          whiteLongCastle: true,
          blackShortCastle: true,
          blackLongCastle: true,
        },
        new Map(),
        (leaf) => {
          leaves.push(leaf);
          return 0;
        },
      );

      // Only castling takes the king two squares, so exactly one leaf has it there.
      const castled = leaves.filter(
        (leaf) => leaf[mailboxIndex[kingTo]] === king,
      );
      expect(castled).toHaveLength(1);
      expect(castled[0][mailboxIndex[rookTo]]).toBe(rook);
      expect(castled[0][mailboxIndex[rookFrom]]).toBe('-');
    },
  );
});

describe('checkmate and stalemate detection', () => {
  it('finds mate-in-1 with rook', () => {
    // Black king a8 (0), white king b6 (17), white rook c1 (58)
    // Rc8# (58->2) is checkmate: rook checks along rank 8,
    // king can't go to a7 (white king), b8 (rook), or b7 (white king).
    const board = boardWithPieces([
      { piece: 'K', index: 0 }, // black king a8
      { piece: 'k', index: 17 }, // white king b6
      { piece: 'r', index: 58 }, // white rook c1
    ]);

    const [bestStart, bestGoal] = negamax(
      board,
      'white',
      2,
      -100000,
      100000,
      null,
      NO_CASTLE,
    );

    // Rook should move to c8 (index 2) for checkmate
    expect(bestStart).toBe(58);
    expect(bestGoal).toBe(2);

    const resultBoard = boardAfterMove(board, bestStart, bestGoal);
    expect(isInCheck(resultBoard, 'black')).toBe(true);
  });

  it('avoids stalemate when winning', () => {
    // Black king a8 (0), white king b6 (17), white queen c6 (18)
    // Qa6 (index 16) would be stalemate. Other queen moves should be preferred.
    const board = boardWithPieces([
      { piece: 'K', index: 0 }, // black king a8
      { piece: 'k', index: 17 }, // white king b6
      { piece: 'q', index: 18 }, // white queen c6
    ]);

    const [bestStart, bestGoal] = negamax(
      board,
      'white',
      2,
      -100000,
      100000,
      null,
      NO_CASTLE,
    );

    // The AI should not stalemate - verify the opponent still has legal moves
    // or it's checkmate (not stalemate)
    const resultBoard = boardAfterMove(board, bestStart, bestGoal);
    const inCheck = isInCheck(resultBoard, 'black');
    // If it's not check, the opponent must still have moves (not stalemate)
    // Qa6 (16) would be stalemate - queen should NOT go there
    if (bestStart === 18) {
      expect(bestGoal).not.toBe(16);
    }
    // If it delivers check, that's fine (could be checkmate)
    if (!inCheck) {
      // Not stalemate: opponent should have legal moves
      const opponentPieces = getPiecesOfColor(resultBoard, 'black');
      const opponentMoves = getAllValidMoves(
        resultBoard,
        opponentPieces,
        null,
        NO_CASTLE,
      ).flat();
      expect(opponentMoves.length).toBeGreaterThan(0);
    }
  });
});

describe('repetition awareness', () => {
  it('avoids move that causes threefold repetition when winning', () => {
    // White is materially ahead (has a rook). Set up position history
    // so that one particular move would cause threefold repetition.
    const board = boardWithPieces([
      { piece: 'K', index: 4 }, // black king e8
      { piece: 'k', index: 60 }, // white king e1
      { piece: 'r', index: 56 }, // white rook a1
    ]);

    // If rook moves to a2 (48) and that position was seen twice, AI should avoid it
    const posHistory = new Map<string, number>();
    const boardAfterRa2 = boardAfterMove(board, 56, 48);
    const ra2Key = positionKey(boardAfterRa2, 'black', NO_CASTLE, null);
    posHistory.set(ra2Key, 2);

    const [bestStart, bestGoal] = negamax(
      board,
      'white',
      2,
      -100000,
      100000,
      null,
      NO_CASTLE,
      posHistory,
    );

    // AI should find a move (not give up)
    expect(bestStart).toBeGreaterThanOrEqual(0);
    expect(bestGoal).toBeGreaterThanOrEqual(0);
    // AI should avoid the repeated position (Ra2 = 56->48)
    if (bestStart === 56) {
      expect(bestGoal).not.toBe(48);
    }
  });
});
