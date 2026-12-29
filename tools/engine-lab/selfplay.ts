/*
 * DOM-free self-play harness for the chess engine.
 *
 * Plays the engine against itself so that a candidate evaluation/search change
 * can be measured against the previous engine over many seeded, reproducible
 * games. Uses the same move and end-of-turn rules as the UI. A match can
 * compare two revisions of negamax or two evaluators on the same search.
 *
 * Everything here is deterministic: `negamax` has no randomness, and opening
 * variety comes from a seeded PRNG, so a given seed always yields the same
 * games.
 */
import {
  color,
  negamax,
  quiescentEvalMobility,
  quiescentEvalPassedPawns,
} from '../../src/chess/ai.js';
import {
  applyMove,
  mailboxIndex,
  positionKey,
  checkTurnEnd,
  type GameResult as TerminalReason,
  type GlobalChess,
} from '../../src/chess/main.js';
import { getAllValidMoves, getPiecesOfColor } from '../../src/chess/util.js';
import {
  ALL_CASTLE,
  STARTING_BOARD,
} from '../../src/chess/__tests__/helpers.js';

export type EngineEval = (b: readonly string[], c: color) => number;

// The default match isolates experiment #12 (passed pawns). When given two
// complete engines instead, use each revision's own default search settings.
export const newEval: EngineEval = quiescentEvalPassedPawns;
export const legacyEval: EngineEval = quiescentEvalMobility;

export type Move = { start: number; goal: number };
export type GameOutcome = 'white' | 'black' | 'draw';
export type GameReason = TerminalReason | 'adjudicated';

export type GameResult = {
  outcome: GameOutcome;
  reason: GameReason;
  plies: number;
};

const newGame = (): GlobalChess => ({
  board: STARTING_BOARD.slice(),
  boardIndex: mailboxIndex,
  pawn: { pawnToConvert: -1 },
  castle: ALL_CASTLE,
  whiteAI: true,
  blackAI: true,
  halfMoveClock: 0,
  enPassantTarget: null,
  positionHistory: new Map([
    [positionKey(STARTING_BOARD, 'white', ALL_CASTLE, null), 1],
  ]),
});

const opposite = (c: color): color => (c === 'white' ? 'black' : 'white');

// Deterministic PRNG (mulberry32). Seeded, so games are fully reproducible.
const mulberry32 = (seed: number): (() => number) => {
  let a = seed >>> 0;
  return (): number => {
    a += 0x6d2b79f5;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const listMoves = (state: GlobalChess, turn: color): Move[] => {
  const pieces = getPiecesOfColor(state.board, turn);
  const perPiece = getAllValidMoves(
    state.board,
    pieces,
    state.enPassantTarget,
    state.castle,
  );
  const moves: Move[] = [];
  for (let i = 0; i < pieces.length; i += 1) {
    for (const goal of perPiece[i]) moves.push({ start: pieces[i], goal });
  }
  return moves;
};

// Apply a move via the production `applyMove`, then auto-queen any pawn that
// reached the last rank (the DOM layer promotes to queen by default).
const advance = (
  game: GlobalChess,
  turn: color,
  move: Move,
): TerminalReason | null => {
  const { board, castle, enPassantTarget, halfMoveClock } = applyMove(
    game,
    move.start,
    move.goal,
  );
  const target = mailboxIndex[move.goal];
  if (board[target] === 'p' && move.goal < 8) board[target] = 'q';
  if (board[target] === 'P' && move.goal > 55) board[target] = 'Q';
  Object.assign(game, { board, castle, enPassantTarget, halfMoveClock });
  const { gameEnd, positionEntry } = checkTurnEnd(game, turn);
  game.positionHistory.set(positionEntry.key, positionEntry.count);
  return gameEnd;
};

// Base material only (no positional term), for neutral adjudication of games
// that hit the ply cap.
const materialValue = (ch: string): number => {
  switch (ch.toLowerCase()) {
    case 'p':
      return 100;
    case 'n':
    case 'b':
      return 320;
    case 'r':
      return 500;
    case 'q':
      return 900;
    default:
      return 0;
  }
};

const materialDiff = (board: readonly string[]): number => {
  let white = 0;
  let black = 0;
  for (const idx of mailboxIndex) {
    const ch = board[idx];
    if (ch === '-' || ch === '*') continue;
    const v = materialValue(ch);
    if (ch === ch.toLowerCase()) white += v;
    else black += v;
  }
  return white - black;
};

export type PlayGameOptions = {
  whiteEval?: EngineEval;
  blackEval?: EngineEval;
  whiteSearch?: typeof negamax;
  blackSearch?: typeof negamax;
  depth: number;
  opening?: Move[];
  maxPlies?: number;
  whiteCheckExtend?: boolean;
  blackCheckExtend?: boolean;
};

const chooseMove = (
  game: GlobalChess,
  turn: color,
  opts: PlayGameOptions,
): Move => {
  const white = turn === 'white';
  const search = (white ? opts.whiteSearch : opts.blackSearch) ?? negamax;
  const [start, goal] = search(
    game.board,
    turn,
    opts.depth,
    -100000,
    100000,
    game.enPassantTarget,
    game.castle,
    game.positionHistory,
    white ? opts.whiteEval : opts.blackEval,
    white ? opts.whiteCheckExtend : opts.blackCheckExtend,
  );
  if (start < 0 || goal < 0)
    throw new Error('Engine returned no move in a live position');
  return { start, goal };
};

export const playGame = (opts: PlayGameOptions): GameResult => {
  const maxPlies = opts.maxPlies ?? 200;
  const state = newGame();
  let turn: color = 'white';
  const opening = opts.opening ?? [];

  // Opening moves count toward draws but not the search budget or reported plies.
  for (let i = 0; i < opening.length + maxPlies; i += 1) {
    const move = opening[i] ?? chooseMove(state, turn, opts);
    const reason = advance(state, turn, move);
    if (reason) {
      return {
        outcome: reason === 'checkmate' ? turn : 'draw',
        reason,
        plies: Math.max(0, i + 1 - opening.length),
      };
    }
    turn = opposite(turn);
  }

  // Hit the ply cap: adjudicate by material (a rook-or-more lead wins).
  const diff = materialDiff(state.board);
  if (diff >= 500)
    return { outcome: 'white', reason: 'adjudicated', plies: maxPlies };
  if (diff <= -500)
    return { outcome: 'black', reason: 'adjudicated', plies: maxPlies };
  return { outcome: 'draw', reason: 'adjudicated', plies: maxPlies };
};

// Build a reproducible opening by playing `plies` seeded-random legal moves
// from the starting position. Stops early if a terminal position is reached.
export const randomOpening = (seed: number, plies: number): Move[] => {
  const rng = mulberry32(seed);
  const opening: Move[] = [];
  const state = newGame();
  let turn: color = 'white';

  for (let i = 0; i < plies; i += 1) {
    const moves = listMoves(state, turn);
    if (moves.length === 0) break;
    const move = moves[Math.floor(rng() * moves.length)];
    opening.push(move);
    if (advance(state, turn, move)) break;
    turn = opposite(turn);
  }
  return opening;
};

export type MatchResult = {
  games: number;
  newScore: number;
  oldScore: number;
  newWins: number;
  oldWins: number;
  draws: number;
  reasons: Record<string, number>;
  // Number of openings worth 0, 0.5, 1, 1.5 or 2 points for the candidate.
  pairCounts: number[];
};

/*
 * Run a match of the new engine vs the old engine. Each opening is played
 * twice with colors swapped (new-as-white then old-as-white) so first-move
 * advantage cancels. Score: win = 1, draw = 0.5, loss = 0, summed for the new
 * engine.
 */
export const runMatch = (opts: {
  games: number;
  depth: number;
  engines?: { candidate: typeof negamax; baseline: typeof negamax };
  seed?: number;
  openingPlies?: number;
  maxPlies?: number;
}): MatchResult => {
  const seed = opts.seed ?? 1;
  const openingPlies = opts.openingPlies ?? 6;
  if (
    !Number.isSafeInteger(opts.games) ||
    opts.games <= 0 ||
    opts.games % 2 !== 0
  ) {
    throw new Error(
      'Choose a positive, even game count for color-swapped pairs',
    );
  }
  const openings = opts.games / 2;

  let newScore = 0;
  let oldScore = 0;
  let newWins = 0;
  let oldWins = 0;
  let draws = 0;
  const reasons: Record<string, number> = {};
  const pairCounts = [0, 0, 0, 0, 0];

  const record = (newIsWhite: boolean, result: GameResult): void => {
    reasons[result.reason] = (reasons[result.reason] ?? 0) + 1;
    const newColor: GameOutcome = newIsWhite ? 'white' : 'black';
    if (result.outcome === 'draw') {
      newScore += 0.5;
      oldScore += 0.5;
      draws += 1;
    } else if (result.outcome === newColor) {
      newScore += 1;
      newWins += 1;
    } else {
      oldScore += 1;
      oldWins += 1;
    }
  };

  for (let o = 0; o < openings; o += 1) {
    const opening = randomOpening(seed + o, openingPlies);
    const before = newScore;
    for (const candidateWhite of [true, false]) {
      const players = opts.engines
        ? {
            whiteSearch: candidateWhite
              ? opts.engines.candidate
              : opts.engines.baseline,
            blackSearch: candidateWhite
              ? opts.engines.baseline
              : opts.engines.candidate,
          }
        : {
            whiteEval: candidateWhite ? newEval : legacyEval,
            blackEval: candidateWhite ? legacyEval : newEval,
          };
      record(
        candidateWhite,
        playGame({
          ...players,
          depth: opts.depth,
          opening,
          maxPlies: opts.maxPlies,
        }),
      );
    }
    pairCounts[2 * (newScore - before)] += 1;
  }

  return {
    pairCounts,
    games: opts.games,
    newScore,
    oldScore,
    newWins,
    oldWins,
    draws,
    reasons,
  };
};
