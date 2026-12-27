import { AI } from './ai.js';
import {
  appState,
  clearSavedGame,
  mailboxIndex,
  switchTurn,
  type GameResult,
} from './main.js';

const pieceChar = new Map(
  Object.entries({
    bishop: 'b',
    knight: 'n',
    queen: 'q',
    rook: 'r',
  }),
);

const pieceHTML = new Map(
  Object.entries({
    bishop: '&#9821;',
    knight: '&#9822;',
    queen: '&#9819;',
    rook: '&#9820;',
  }),
);

export const convertPawn = (): void => {
  const piece = (
    document.querySelector('input[name=convert]:checked') as HTMLInputElement
  ).value;

  // Update DOM board
  const pieceEl = document
    .getElementById(`${appState.game.pawn.pawnToConvert}`)!
    .querySelector('a')!;
  pieceEl.classList.remove('pawn');
  pieceEl.classList.add(piece);
  pieceEl.innerHTML = pieceHTML.get(piece) as string;

  // Update JS board
  appState.game.board[mailboxIndex[appState.game.pawn.pawnToConvert]] =
    appState.turn === 'white'
      ? (pieceChar.get(piece) as string)
      : (pieceChar.get(piece) as string).toUpperCase();

  document.getElementById('conversion')!.classList.add('hidden');
  (document.querySelector('input[name=convert]') as HTMLInputElement).checked =
    true;
  appState.game.pawn.pawnToConvert = -1;
  switchTurn();
};

export const startGame = (): void => {
  // Grab player selections
  const blackPlayer = (
    document.getElementById('blackPlayer') as HTMLSelectElement
  ).value;

  const whitePlayer = (
    document.getElementById('whitePlayer') as HTMLSelectElement
  ).value;

  // Set variables used for switching turns
  appState.game.blackAI = blackPlayer !== 'Player';
  appState.game.whiteAI = whitePlayer !== 'Player';

  // Parse ply depth from dropdown selection
  const plyMatch = whitePlayer.match(/(?<depth>\d+) ply/u);
  if (plyMatch?.groups) AI.whitePly = Number(plyMatch.groups.depth);

  const plyMatchBlack = blackPlayer.match(/(?<depth>\d+) ply/u);
  if (plyMatchBlack?.groups) AI.blackPly = Number(plyMatchBlack.groups.depth);

  // Remove start menu, show game buttons
  document.getElementById('background')!.classList.add('hidden');
  document.getElementById('restartBtn')!.classList.remove('hidden');
  document.getElementById('undoBtn')!.classList.remove('hidden');

  // Go!
  switchTurn();
};

export const endGame = (result: GameResult): void => {
  clearSavedGame();
  document.getElementById('restartBtn')!.classList.add('hidden');
  document.getElementById('undoBtn')!.classList.add('hidden');
  const titles: Record<GameResult, string> = {
    checkmate: 'Checkmate!',
    'fifty-move': 'Draw — 50-move rule!',
    'insufficient-material': 'Draw — insufficient material!',
    repetition: 'Draw — threefold repetition!',
    stalemate: 'Stalemate!',
  };
  const theMenu = document.getElementById('startMenu')!;
  const playerWhoWon = appState.turn === 'black' ? 'White' : 'Black';
  const winner =
    result === 'checkmate'
      ? `<h3>${playerWhoWon} won the game!</h3>`
      : '<h3>Nobody won the game!</h3>';
  theMenu.innerHTML =
    `<br/><br/><h2>${titles[result]}</h2>` +
    `${winner}<br/><br/>` +
    '<input type="button" value="Restart Chess!" onclick="window.location.reload()">';
  document.getElementById('background')!.classList.remove('hidden');
};
