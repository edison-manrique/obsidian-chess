import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyMove,
  computeWinProbability,
  isTacticalSacrifice,
} from '../src/mods/moveClassifier';
import {
  BLACK_BIT,
  COLOR_BLACK,
  COLOR_WHITE,
  PIECE_BISHOP,
  PIECE_KING,
  PIECE_PAWN,
  PIECE_QUEEN,
} from '../src/mods/types';

test('computeWinProbability maps equal, winning, losing, and mate scores smoothly', () => {
  assert.ok(Math.abs(computeWinProbability(0, null) - 0.5) < 0.001);
  assert.ok(computeWinProbability(300, null) > 0.72);
  assert.ok(computeWinProbability(-300, null) < 0.28);
  assert.equal(computeWinProbability(null, 3), 1);
  assert.equal(computeWinProbability(null, -2), 0);
});

test('classifyMove detects brillante on a sound tactical sacrifice', () => {
  const q = classifyMove({
    moverColor: COLOR_WHITE,
    playedUci: 'd3h7',
    bestUci: 'd3h7',
    preWhiteCp: 140,
    preWhiteMate: null,
    secondWhiteCp: 100,
    secondWhiteMate: null,
    postWhiteCp: 165,
    postWhiteMate: null,
    materialDeltaWhiteCp: 100,
    isSacrificeMove: true,
  });
  assert.equal(q, 'brillante');
});

test('classifyMove rejects a losing sacrifice and labels it grave', () => {
  const q = classifyMove({
    moverColor: COLOR_WHITE,
    playedUci: 'd1h5',
    bestUci: 'g1f3',
    preWhiteCp: 35,
    preWhiteMate: null,
    secondWhiteCp: 20,
    secondWhiteMate: null,
    postWhiteCp: -850,
    postWhiteMate: null,
    materialDeltaWhiteCp: -800,
    isSacrificeMove: true,
  });
  assert.equal(q, 'grave');
});

test('classifyMove detects genial when only move preserves decisive advantage over 2nd best', () => {
  const q = classifyMove({
    moverColor: COLOR_WHITE,
    playedUci: 'e4e5',
    bestUci: 'e4e5',
    preWhiteCp: 240,
    preWhiteMate: null,
    secondWhiteCp: -40,
    secondWhiteMate: null,
    postWhiteCp: 245,
    postWhiteMate: null,
    materialDeltaWhiteCp: 0,
    isSacrificeMove: false,
  });
  assert.equal(q, 'genial');
});

test('classifyMove detects mejor, excelente, buena, imprecision, error, and grave thresholds', () => {
  assert.equal(
    classifyMove({
      moverColor: COLOR_WHITE,
      playedUci: 'e2e4',
      bestUci: 'e2e4',
      preWhiteCp: 25,
      preWhiteMate: null,
      secondWhiteCp: 20,
      secondWhiteMate: null,
      postWhiteCp: 24,
      postWhiteMate: null,
      materialDeltaWhiteCp: 0,
      isSacrificeMove: false,
    }),
    'mejor'
  );

  assert.equal(
    classifyMove({
      moverColor: COLOR_BLACK,
      playedUci: 'c7c6',
      bestUci: 'e7e5',
      preWhiteCp: 25,
      preWhiteMate: null,
      secondWhiteCp: 30,
      secondWhiteMate: null,
      postWhiteCp: 62,
      postWhiteMate: null,
      materialDeltaWhiteCp: 0,
      isSacrificeMove: false,
    }),
    'excelente'
  );

  assert.equal(
    classifyMove({
      moverColor: COLOR_WHITE,
      playedUci: 'h2h3',
      bestUci: 'g1f3',
      preWhiteCp: 25,
      preWhiteMate: null,
      secondWhiteCp: 20,
      secondWhiteMate: null,
      postWhiteCp: -55,
      postWhiteMate: null,
      materialDeltaWhiteCp: 0,
      isSacrificeMove: false,
    }),
    'buena'
  );

  assert.equal(
    classifyMove({
      moverColor: COLOR_WHITE,
      playedUci: 'g2g4',
      bestUci: 'd2d4',
      preWhiteCp: 30,
      preWhiteMate: null,
      secondWhiteCp: 20,
      secondWhiteMate: null,
      postWhiteCp: -105,
      postWhiteMate: null,
      materialDeltaWhiteCp: 0,
      isSacrificeMove: false,
    }),
    'imprecision'
  );

  assert.equal(
    classifyMove({
      moverColor: COLOR_WHITE,
      playedUci: 'f2f3',
      bestUci: 'g1f3',
      preWhiteCp: 30,
      preWhiteMate: null,
      secondWhiteCp: 20,
      secondWhiteMate: null,
      postWhiteCp: -230,
      postWhiteMate: null,
      materialDeltaWhiteCp: 0,
      isSacrificeMove: false,
    }),
    'error'
  );

  assert.equal(
    classifyMove({
      moverColor: COLOR_WHITE,
      playedUci: 'e1e2',
      bestUci: 'g1f3',
      preWhiteCp: 120,
      preWhiteMate: null,
      secondWhiteCp: 40,
      secondWhiteMate: null,
      postWhiteCp: -520,
      postWhiteMate: null,
      materialDeltaWhiteCp: 0,
      isSacrificeMove: false,
    }),
    'grave'
  );
});

test('isTacticalSacrifice identifies minor/major pieces placed on enemy-attacked squares', () => {
  const attackMap = new Uint8Array(64);
  const h7Sq = 6 * 8 + 7;
  attackMap[h7Sq] = 2; // attacked by Black

  assert.equal(
    isTacticalSacrifice(PIECE_BISHOP, BLACK_BIT | PIECE_PAWN, h7Sq, attackMap, COLOR_WHITE),
    true
  );
  assert.equal(
    isTacticalSacrifice(PIECE_KING, BLACK_BIT | PIECE_PAWN, h7Sq, attackMap, COLOR_WHITE),
    false
  );
  assert.equal(
    isTacticalSacrifice(PIECE_QUEEN, BLACK_BIT | PIECE_QUEEN, h7Sq, attackMap, COLOR_WHITE),
    false
  );
});
