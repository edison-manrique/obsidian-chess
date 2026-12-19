import assert from 'node:assert/strict';
import test from 'node:test';
import { computeDetailedThreatMap, formatClockMs, pieceNameEs } from '../src/mods/threatAnalyzer';
import {
  BLACK_BIT,
  EMPTY,
  PIECE_BISHOP,
  PIECE_KING,
  PIECE_KNIGHT,
  PIECE_PAWN,
  PIECE_QUEEN,
  PIECE_ROOK,
  algebraicToSquare,
} from '../src/mods/types';

function makeBoard(pieces: Array<[string, number]>): Uint8Array {
  const board = new Uint8Array(64);
  board.fill(EMPTY);
  for (const [sqAlg, code] of pieces) {
    const sq = algebraicToSquare(sqAlg);
    assert.ok(sq >= 0, `Invalid square ${sqAlg}`);
    board[sq] = code;
  }
  return board;
}

test('computeDetailedThreatMap identifies hanging undefended piece and control zones', () => {
  const board = makeBoard([
    ['e1', PIECE_KING],
    ['e8', BLACK_BIT | PIECE_KING],
    ['e4', PIECE_ROOK], // White rook attacking e5, e6, e7...
    ['e7', BLACK_BIT | PIECE_KNIGHT], // Undefended Black knight on e7
  ]);

  const map = computeDetailedThreatMap(board);
  const e7 = map.squares[algebraicToSquare('e7')];
  assert.equal(e7.whiteAttackers, 1);
  assert.equal(e7.blackAttackers, 1); // King on e8 defends e7
  assert.equal(e7.control, 3);
  assert.equal(e7.hanging, false); // King defends, Rook=5 > Knight=3

  // Now move Black knight to e5 where nobody defends it
  const board2 = makeBoard([
    ['e1', PIECE_KING],
    ['e8', BLACK_BIT | PIECE_KING],
    ['e4', PIECE_ROOK],
    ['e5', BLACK_BIT | PIECE_KNIGHT],
  ]);
  const map2 = computeDetailedThreatMap(board2);
  const e5 = map2.squares[algebraicToSquare('e5')];
  assert.equal(e5.whiteAttackers, 1);
  assert.equal(e5.blackAttackers, 0);
  assert.equal(e5.hanging, true);
  assert.equal(map2.hangingCountBlack, 1);
  assert.equal(map2.hangingCountWhite, 0);
});

test('computeDetailedThreatMap flags piece attacked by cheaper enemy piece as hanging', () => {
  const board = makeBoard([
    ['e1', PIECE_KING],
    ['e8', BLACK_BIT | PIECE_KING],
    ['d4', PIECE_PAWN], // White pawn attacks e5
    ['e5', BLACK_BIT | PIECE_QUEEN], // Defended by Black rook on e8, yet pawn attacks queen!
    ['e7', BLACK_BIT | PIECE_ROOK],
  ]);

  const map = computeDetailedThreatMap(board);
  const e5 = map.squares[algebraicToSquare('e5')];
  assert.equal(e5.whiteAttackers, 1);
  assert.equal(e5.blackAttackers, 1);
  assert.equal(e5.hanging, true);
  assert.equal(map.hangingCountBlack, 1);
});

test('computeDetailedThreatMap flags outnumbered piece accurately', () => {
  const board = makeBoard([
    ['a1', PIECE_KING],
    ['h8', BLACK_BIT | PIECE_KING],
    ['e4', PIECE_ROOK],
    ['a5', PIECE_ROOK],
    ['e5', BLACK_BIT | PIECE_ROOK],
    ['e8', BLACK_BIT | PIECE_ROOK],
  ]);

  const map = computeDetailedThreatMap(board);
  const e5 = map.squares[algebraicToSquare('e5')];
  assert.equal(e5.whiteAttackers, 2);
  assert.equal(e5.blackAttackers, 1);
  assert.equal(e5.hanging, false);
  assert.equal(e5.outnumbered, true);
});

test('computeDetailedThreatMap reports exact source pieces for contested b5 (4-1)', () => {
  // Position matching screenshot 2: White defends b5 with Pa4, Pc4, Tb1, Cc3; Black attacks with Pa6
  const board = makeBoard([
    ['g1', PIECE_KING],
    ['e8', BLACK_BIT | PIECE_KING],
    ['d1', PIECE_QUEEN],
    ['b1', PIECE_ROOK],
    ['f1', PIECE_ROOK],
    ['e3', PIECE_BISHOP],
    ['f3', PIECE_BISHOP],
    ['c3', PIECE_KNIGHT],
    ['a4', PIECE_PAWN],
    ['b5', PIECE_PAWN],
    ['c4', PIECE_PAWN],
    ['d3', PIECE_PAWN],
    ['e4', PIECE_PAWN],
    ['f2', PIECE_PAWN],
    ['g2', PIECE_PAWN],
    ['h2', PIECE_PAWN],
    ['d8', BLACK_BIT | PIECE_QUEEN],
    ['a7', BLACK_BIT | PIECE_ROOK],
    ['h8', BLACK_BIT | PIECE_ROOK],
    ['b7', BLACK_BIT | PIECE_BISHOP],
    ['d6', BLACK_BIT | PIECE_BISHOP],
    ['a5', BLACK_BIT | PIECE_KNIGHT],
    ['a6', BLACK_BIT | PIECE_PAWN],
    ['b6', BLACK_BIT | PIECE_PAWN],
    ['c5', BLACK_BIT | PIECE_PAWN],
    ['d7', BLACK_BIT | PIECE_PAWN],
    ['e6', BLACK_BIT | PIECE_PAWN],
    ['f7', BLACK_BIT | PIECE_PAWN],
    ['g7', BLACK_BIT | PIECE_PAWN],
    ['h7', BLACK_BIT | PIECE_PAWN],
  ]);

  const map = computeDetailedThreatMap(board);
  const b5 = map.squares[algebraicToSquare('b5')];
  assert.equal(b5.whiteAttackers, 4);
  assert.equal(b5.blackAttackers, 1);
  assert.deepEqual(b5.whiteSources.sort(), ['Cc3', 'Pa4', 'Pc4', 'Tb1']);
  assert.deepEqual(b5.blackSources, ['Pa6']);
  assert.equal(pieceNameEs(board[algebraicToSquare('b5')]), 'Peón blanco');
  assert.equal(pieceNameEs(board[algebraicToSquare('a6')]), 'Peón negro');
  assert.equal(pieceNameEs(EMPTY), 'Casilla vacía');
});

test('formatClockMs formats minutes, seconds, tenths under 10s, and clamps negatives', () => {
  assert.equal(formatClockMs(180_000), '3:00');
  assert.equal(formatClockMs(65_000), '1:05');
  assert.equal(formatClockMs(10_000), '0:10');
  assert.equal(formatClockMs(9_430), '0:09.4');
  assert.equal(formatClockMs(500), '0:00.5');
  assert.equal(formatClockMs(0), '0:00.0');
  assert.equal(formatClockMs(-1200), '0:00.0');
});
