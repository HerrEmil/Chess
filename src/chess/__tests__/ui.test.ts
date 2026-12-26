import { describe, it, expect, beforeEach } from 'vitest';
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
