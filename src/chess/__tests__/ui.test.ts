import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { appState, moveHistory, pieceOnIndex } from '../main.js';
import { setBoardFromState } from '../board.js';
import { STARTING_BOARD, boardWithPieces } from './helpers.js';

// The parts of index.html the game code touches.
const bodyHtml = `
  <div id="main">
    <button id="restartBtn" class="hidden"></button>
    <button id="undoBtn" class="hidden"></button>
    <div id="captured-black"></div>
    <p id="blackTurn2"></p>
    <table id="board"></table>
    <div id="captured-white"></div>
    <p id="whiteTurn2" class="invisible"></p>
  </div>
  <div id="conversion" class="hidden">
    <input type="radio" name="convert" value="queen" checked />
    <input type="radio" name="convert" value="rook" />
    <input type="radio" name="convert" value="knight" />
    <input type="radio" name="convert" value="bishop" />
  </div>
  <div id="background">
    <div id="startMenu">
      <select id="whitePlayer">
        <option>Player</option>
        <option>AI - 1 ply</option>
      </select>
      <select id="blackPlayer">
        <option>Player</option>
        <option>AI - 1 ply</option>
      </select>
    </div>
  </div>`;

// Click a square the way a player does: press and release without dragging.
const click = (square: number): void => {
  const td = document.getElementById(`${square}`)!;
  (td.querySelector('a') ?? td).dispatchEvent(
    new MouseEvent('mousedown', { bubbles: true }),
  );
  document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
};

const startGame = (
  white: string,
  black: string,
  board: readonly string[] = STARTING_BOARD,
): void => {
  appState.game.board = board.slice();
  setBoardFromState(appState.game.board);
  (document.getElementById('whitePlayer') as HTMLSelectElement).value = white;
  (document.getElementById('blackPlayer') as HTMLSelectElement).value = black;
  window.startGame();
};

beforeEach(() => {
  localStorage.clear();
  document.body.innerHTML = bodyHtml;
  appState.game.castle = {
    blackLongCastle: true,
    blackShortCastle: true,
    whiteLongCastle: true,
    whiteShortCastle: true,
  };
  appState.game.enPassantTarget = null;
  appState.game.halfMoveClock = 0;
  appState.game.pawn.pawnToConvert = -1;
  appState.game.positionHistory = new Map();
  appState.capturedPieces = { black: [], white: [] };
  appState.lastMove = null;
  moveHistory.length = 0;
  // Builds the board and binds the handlers, leaving black "to move" so that
  // startGame's first turn switch hands the move to white.
  document.dispatchEvent(new Event('DOMContentLoaded'));
});

describe('pawn promotion dialog', () => {
  // White pawn on a7 about to promote, kings on e1 and h8.
  const promotionBoard = boardWithPieces([
    { piece: 'p', index: 8 },
    { piece: 'k', index: 60 },
    { piece: 'K', index: 7 },
  ]);

  const pushPawnToLastRank = (): void => {
    startGame('Player', 'Player', promotionBoard);
    click(8);
    click(0);
    expect(
      document.getElementById('conversion')!.classList.contains('hidden'),
    ).toBe(false);
  };

  it('ignores board clicks until a piece has been chosen', () => {
    pushPawnToLastRank();

    // Try to play Ke1-d1 while the dialog is still open.
    click(60);
    click(59);

    expect(pieceOnIndex({ board: appState.game.board, pieceIndex: 60 })).toBe(
      'k',
    );
    expect(appState.turn).toBe('white');

    window.convertPawn();

    expect(pieceOnIndex({ board: appState.game.board, pieceIndex: 0 })).toBe(
      'q',
    );
    expect(appState.turn).toBe('black');
  });

  it('ignores undo until a piece has been chosen', () => {
    pushPawnToLastRank();

    window.undoMove();

    expect(pieceOnIndex({ board: appState.game.board, pieceIndex: 0 })).toBe(
      'p',
    );
    expect(() => {
      window.convertPawn();
    }).not.toThrow();
    expect(pieceOnIndex({ board: appState.game.board, pieceIndex: 0 })).toBe(
      'q',
    );
  });
});

describe('draw by insufficient material', () => {
  it('ends the game and tells the players when a capture leaves bare kings', () => {
    // White king e1 takes the undefended black rook on d2; black king on e8.
    startGame(
      'Player',
      'Player',
      boardWithPieces([
        { piece: 'k', index: 60 },
        { piece: 'R', index: 51 },
        { piece: 'K', index: 4 },
      ]),
    );
    click(60);
    click(51);

    const menu = document.getElementById('startMenu')!;
    expect(menu.textContent).toContain('Draw — insufficient material!');
    expect(menu.textContent).toContain('Nobody won the game!');
    expect(
      document.getElementById('background')!.classList.contains('hidden'),
    ).toBe(false);
    expect(
      document.getElementById('undoBtn')!.classList.contains('hidden'),
    ).toBe(true);
  });
});

describe('undo against the AI', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('does not take back the AI opening move, which would leave the AI on move with nothing scheduled', () => {
    startGame('AI - 1 ply', 'Player');
    vi.runAllTimers(); // the AI plays White's first move
    expect(appState.turn).toBe('black');
    const boardAfterAiMove = appState.game.board.slice();

    window.undoMove();

    expect(appState.turn).toBe('black');
    expect(appState.game.board).toEqual(boardAfterAiMove);
  });

  it('does not play for the human when undo beats the pending AI reply', () => {
    startGame('Player', 'AI - 1 ply');
    click(52);
    click(36);
    window.undoMove();
    vi.runAllTimers();
    expect(appState.game.board).toEqual(STARTING_BOARD);
    expect(moveHistory).toHaveLength(0);
  });

  it('ignores board input while waiting for the computer', () => {
    startGame('AI - 1 ply', 'Player');
    click(52);
    click(36);
    expect(moveHistory).toHaveLength(0);
    vi.runAllTimers();
    expect(moveHistory).toHaveLength(1);
  });

  it('restores the previous AI move highlights with the position', () => {
    startGame('AI - 1 ply', 'Player');
    vi.runAllTimers();
    const highlighted = [...document.querySelectorAll('.lastMove')];
    expect(highlighted).toHaveLength(2);
    click(12);
    click(28);
    vi.runAllTimers();
    window.undoMove();
    expect([...document.querySelectorAll('.lastMove')]).toEqual(highlighted);
  });

  it('takes back the player move together with the AI reply', () => {
    startGame('Player', 'AI - 1 ply');
    click(52);
    click(36); // e2-e4
    vi.runAllTimers(); // the AI replies
    expect(appState.turn).toBe('white');

    window.undoMove();

    expect(appState.turn).toBe('white');
    expect(appState.game.board).toEqual(STARTING_BOARD);
  });
});

describe('undo with a piece selected', () => {
  it('drops the selection, so its highlighted squares cannot be played in the restored position', () => {
    startGame('Player', 'Player');
    click(52);
    click(36); // 1. e2-e4
    click(12); // Black picks up the e7 pawn: e6 and e5 light up

    window.undoMove(); // back to the start position, White to move

    expect(document.querySelectorAll('.valid, .origin')).toHaveLength(0);
    click(28); // e5, highlighted before the undo
    expect(appState.game.board).toEqual(STARTING_BOARD);
    expect(appState.turn).toBe('white');
  });
});
