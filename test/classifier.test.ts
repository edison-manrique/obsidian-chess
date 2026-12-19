import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyMove,
  computeGameAccuracy,
  computeMoveAccuracy,
  computeWinProbability,
  isTacticalSacrifice,
} from '../src/mods/moveClassifier';
import { ChessWasmEngine } from '../src/mods/wasmEngine';
import {
  algebraicToSquare,
  BLACK_BIT,
  COLOR_BLACK,
  COLOR_WHITE,
  PIECE_BISHOP,
  PIECE_KING,
  PIECE_PAWN,
  PIECE_QUEEN,
  PIECE_ROOK,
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

test('WASM classifier, accuracy, bitboard SEE sacrifice, and premove targets work accurately', async () => {
  const engine = await ChessWasmEngine.create();

  // Win probability & logistic accuracy curve inside WASM
  assert.ok(Math.abs(engine.getWinProbabilityPct(0, null) - 50) < 0.05);
  assert.ok(engine.getWinProbabilityPct(300, null) > 74);
  assert.equal(engine.getWinProbabilityPct(null, 2), 100);
  assert.equal(engine.getWinProbabilityPct(null, -2), 0);

  const perfectAcc = engine.getMoveAccuracyPct(COLOR_WHITE, 25, null, 25, null);
  assert.ok(perfectAcc >= 99.9);
  const jsPerfect = computeMoveAccuracy(COLOR_WHITE, 25, null, 25, null);
  assert.ok(Math.abs(perfectAcc - (jsPerfect ?? 0)) < 0.2);

  const blunderAcc = engine.getMoveAccuracyPct(COLOR_WHITE, 120, null, -500, null);
  assert.ok(blunderAcc < 30);
  const jsBlunder = computeMoveAccuracy(COLOR_WHITE, 120, null, -500, null);
  assert.ok(Math.abs(blunderAcc - (jsBlunder ?? 0)) < 0.2);

  // Hanging a rook while already down -600 should still be heavily penalized (not ~70%+)
  const garbageTimeBlunder = engine.getMoveAccuracyPct(COLOR_WHITE, -600, null, -1100, null);
  assert.ok(garbageTimeBlunder < 55, `Expected < 55%, got ${garbageTimeBlunder}`);

  // Game accuracy blends harmonic & arithmetic means so bad games cannot score 85%+
  assert.equal(computeGameAccuracy([]), null);
  const gmGame = computeGameAccuracy([99, 98, 100, 97, 99, 96, 100, 98]);
  assert.ok(gmGame !== null && gmGame >= 96, `Expected GM >= 96%, got ${gmGame}`);

  const terribleGameMoves = [
    [0, 0],
    [0, -100],
    [0, -300],
    [-200, -800],
    [-400, -1000],
    [100, -500],
    [0, -120],
  ].map(([pre, post]) => engine.getMoveAccuracyPct(COLOR_WHITE, pre, null, post, null));
  const terribleScore = computeGameAccuracy(terribleGameMoves);
  assert.ok(terribleScore !== null && terribleScore < 50, `Expected terrible < 50%, got ${terribleScore}`);

  // Even 10 quiet moves mixed with 3 bad blunders stays realistically below 75%
  const mixedBadMoves = [
    ...Array.from({ length: 10 }, () => 96),
    20,
    25,
    18,
  ];
  const mixedScore = computeGameAccuracy(mixedBadMoves);
  assert.ok(mixedScore !== null && mixedScore < 72, `Expected mixed bad < 72%, got ${mixedScore}`);

  // Move quality classification inside WASM
  assert.equal(
    classifyMove(
      {
        moverColor: COLOR_WHITE,
        playedUci: 'd3h7',
        bestUci: 'd3h7',
        preWhiteCp: 140,
        preWhiteMate: null,
        secondWhiteCp: 90,
        secondWhiteMate: null,
        postWhiteCp: 170,
        postWhiteMate: null,
        materialDeltaWhiteCp: 100,
        isSacrificeMove: true,
      },
      engine
    ),
    'brillante'
  );
  assert.equal(
    classifyMove(
      {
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
      },
      engine
    ),
    'genial'
  );
  assert.equal(
    classifyMove(
      {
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
      },
      engine
    ),
    'error'
  );

  // Greek Gift (Bxh7+): Bishop on h7 only defended by Black King on g8 -> true SEE sacrifice
  assert.equal(
    engine.loadFEN('r1bq1rk1/ppp2ppp/2n1pn2/3p4/3P4/2NBPN2/PPP2PPP/R1BQK2R w KQ - 0 8'),
    true
  );
  const greekMove = engine.playUCI('d3h7');
  assert.ok(greekMove);
  assert.equal(
    engine.isTacticalSacrifice(
      greekMove.move.to,
      greekMove.move.movedPiece,
      greekMove.move.capturedPiece
    ),
    true
  );

  // With Nf6 attacking h7, Black wins the Queen outright via Nxh7 (900cp)
  assert.equal(
    engine.loadFEN('r1bq1rk1/ppp2ppp/2n1pn2/3p3Q/3P4/2NBPN2/PPP2PPP/R1B1K2R w KQ - 0 8'),
    true
  );
  const qxh7Sac = engine.playUCI('h5h7');
  assert.ok(qxh7Sac);
  assert.equal(engine.seeSquare(qxh7Sac.move.to, COLOR_BLACK, PIECE_QUEEN), 900);
  assert.equal(
    engine.isTacticalSacrifice(
      qxh7Sac.move.to,
      qxh7Sac.move.movedPiece,
      qxh7Sac.move.capturedPiece
    ),
    true
  );

  // Without Nf6, only Black King on g8 attacks h7 while Bd3 defends it -> 0cp SEE loss, not a sacrifice
  assert.equal(
    engine.loadFEN('r1bq1rk1/pppn1ppp/2n1p3/3p3Q/3P4/2NBPN2/PPP2PPP/R1B1K2R w KQ - 0 8'),
    true
  );
  const qxh7Safe = engine.playUCI('h5h7');
  assert.ok(qxh7Safe);
  assert.equal(engine.seeSquare(qxh7Safe.move.to, COLOR_BLACK, PIECE_QUEEN), 0);
  assert.equal(
    engine.isTacticalSacrifice(
      qxh7Safe.move.to,
      qxh7Safe.move.movedPiece,
      qxh7Safe.move.capturedPiece
    ),
    false
  );

  // Premove geometry from startpos
  engine.reset();
  const e2 = algebraicToSquare('e2');
  const e2Targets = engine.getPremoveTargets(e2, COLOR_WHITE);
  assert.ok(e2Targets.includes(algebraicToSquare('e3')));
  assert.ok(e2Targets.includes(algebraicToSquare('e4')));
  assert.ok(e2Targets.includes(algebraicToSquare('d3')));
  assert.ok(e2Targets.includes(algebraicToSquare('f3')));
  assert.equal(e2Targets.length, 4);

  const a1 = algebraicToSquare('a1');
  const a1Targets = engine.getPremoveTargets(a1, COLOR_WHITE);
  assert.equal(a1Targets.length, 14);
  assert.ok(a1Targets.includes(algebraicToSquare('a8')));
  assert.ok(a1Targets.includes(algebraicToSquare('h1')));

  const e1 = algebraicToSquare('e1');
  const e1Targets = engine.getPremoveTargets(e1, COLOR_WHITE);
  assert.ok(e1Targets.includes(algebraicToSquare('g1')));
  assert.ok(e1Targets.includes(algebraicToSquare('c1')));
  assert.ok(e1Targets.includes(algebraicToSquare('e2')));

  // Pre-existing hanging piece (e.g. Knight on d4 attacked by Pawn on e5) should NOT make quiet a2-a3 a sacrifice
  assert.equal(
    engine.loadFEN('4k3/8/8/4p3/3N4/8/P7/4K3 w - - 0 1'),
    true
  );
  const preMask = engine.getHangingMask(COLOR_WHITE);
  assert.ok(preMask.lo !== 0 || preMask.hi !== 0);
  const quietMove = engine.playUCI('a2a3');
  assert.ok(quietMove);
  assert.equal(
    engine.isTacticalSacrifice(
      quietMove.move.to,
      quietMove.move.movedPiece,
      quietMove.move.capturedPiece,
      preMask
    ),
    false
  );
});
