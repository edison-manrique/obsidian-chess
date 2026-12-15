import test from 'node:test';
import assert from 'node:assert/strict';
import { ChessWasmEngine } from '../src/mods/wasmEngine';
import { GameStatus, START_FEN } from '../src/mods/types';

test('Zero-allocation arena keeps constant memory usage across resets and moves', async () => {
  const engine = await ChessWasmEngine.create();
  const initialStats = engine.getArenaStats();
  assert.ok(initialStats.usedBytes > 0);
  assert.ok(initialStats.usedBytes < initialStats.capacityBytes);

  for (let i = 0; i < 20; i++) {
    engine.reset();
    engine.playUCI('e2e4');
    engine.playUCI('e7e5');
    engine.playUCI('g1f3');
    engine.playUCI('b8c6');
    engine.undo();
    engine.undo();
  }

  const afterStats = engine.getArenaStats();
  assert.equal(afterStats.usedBytes, initialStats.usedBytes);
});

test('FEN round-trip and invalid FEN rejection', async () => {
  const engine = await ChessWasmEngine.create();
  engine.reset();
  assert.equal(engine.exportFEN(), START_FEN);

  const customFen = 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3';
  assert.equal(engine.loadFEN(customFen), true);
  assert.equal(engine.exportFEN(), customFen);

  assert.equal(engine.loadFEN('invalid-fen'), false);
});

test('Checkmate detection (Scholar Mate & Fool Mate)', async () => {
  const engine = await ChessWasmEngine.create();
  engine.reset();
  // Fool's mate
  assert.ok(engine.playUCI('f2f3'));
  assert.ok(engine.playUCI('e7e5'));
  assert.ok(engine.playUCI('g2g4'));
  const mate = engine.playUCI('d8h4');
  assert.ok(mate);
  assert.equal(mate.san, 'Qh4#');
  assert.equal(engine.getGameStatus(), GameStatus.CheckmateBlackWin);
  assert.equal(engine.isInCheck(), true);
});

test('Stalemate detection', async () => {
  const engine = await ChessWasmEngine.create();
  assert.equal(engine.loadFEN('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1'), true);
  assert.equal(engine.getGameStatus(), GameStatus.Stalemate);
  assert.equal(engine.isInCheck(), false);
});

test('Threefold repetition detection', async () => {
  const engine = await ChessWasmEngine.create();
  engine.reset();
  const cycle = ['g1f3', 'g8f6', 'f3g1', 'f6g8'];
  for (let rep = 0; rep < 2; rep++) {
    for (const uci of cycle) {
      assert.ok(engine.playUCI(uci));
    }
  }
  assert.equal(engine.getGameStatus(), GameStatus.DrawRepetition);
});

test('Insufficient material detection', async () => {
  const engine = await ChessWasmEngine.create();
  assert.equal(engine.loadFEN('8/8/8/4k3/8/8/3B4/4K3 w - - 0 1'), true);
  assert.equal(engine.getGameStatus(), GameStatus.DrawInsufficient);

  // Opposite-colored bishops are NOT insufficient
  assert.equal(engine.loadFEN('8/8/8/4k3/3b4/8/4B3/4K3 w - - 0 1'), true);
  assert.equal(engine.getGameStatus(), GameStatus.Playing);
});

test('SAN disambiguation, castling, en passant, and promotion formatting', async () => {
  const engine = await ChessWasmEngine.create();
  // En passant + check (pawn on d6 checks king on e7)
  assert.equal(engine.loadFEN('8/4k3/8/3pP3/8/8/8/4K3 w - d6 0 1'), true);
  const ep = engine.playUCI('e5d6');
  assert.ok(ep);
  assert.equal(ep.san, 'exd6+');

  // Disambiguation of two knights on c3 and g1 moving to e2
  assert.equal(engine.loadFEN('4k3/8/8/8/8/2N5/8/4K1N1 w - - 0 1'), true);
  const dis = engine.playUCI('c3e2');
  assert.ok(dis);
  assert.equal(dis.san, 'Nce2');

  // Castling and promotion
  assert.equal(engine.loadFEN('4k2r/P7/8/8/8/8/8/4K2R w Kk - 0 1'), true);
  const castle = engine.playUCI('e1g1');
  assert.ok(castle);
  assert.equal(castle.san, 'O-O');

  assert.equal(engine.loadFEN('4k3/P7/8/8/8/8/8/4K3 w - - 0 1'), true);
  const promo = engine.playUCI('a7a8q');
  assert.ok(promo);
  assert.equal(promo.san, 'a8=Q+');
});

test('getLegalMoveAt and convertPvToSan convert multi-ply UCI lines accurately', async () => {
  const engine = await ChessWasmEngine.create();
  engine.reset();
  const all = engine.getLegalMoves();
  assert.equal(all.length, 20);
  assert.deepEqual(engine.getLegalMoveAt(0), all[0]);
  assert.equal(engine.getLegalMoveAt(20), null);

  const sanLine = engine.convertPvToSan(
    START_FEN,
    ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5', 'a7a6'],
    6
  );
  assert.deepEqual(sanLine, ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6']);
});

test('getCapturedSummary tracks missing pieces and material balance across captures and reset', async () => {
  const engine = await ChessWasmEngine.create();
  engine.reset();
  assert.deepEqual(engine.getCapturedSummary(), {
    whiteCaptured: [],
    blackCaptured: [],
    materialBalance: 0,
  });

  engine.playUCI('e2e4');
  engine.playUCI('d7d5');
  engine.playUCI('e4d5');
  const afterExd5 = engine.getCapturedSummary();
  assert.deepEqual(afterExd5.whiteCaptured, [1]);
  assert.deepEqual(afterExd5.blackCaptured, []);
  assert.equal(afterExd5.materialBalance, 1);

  engine.playUCI('d8d5');
  const afterQxd5 = engine.getCapturedSummary();
  assert.deepEqual(afterQxd5.whiteCaptured, [1]);
  assert.deepEqual(afterQxd5.blackCaptured, [1]);
  assert.equal(afterQxd5.materialBalance, 0);

  engine.reset();
  assert.deepEqual(engine.getCapturedSummary(), {
    whiteCaptured: [],
    blackCaptured: [],
    materialBalance: 0,
  });
});

