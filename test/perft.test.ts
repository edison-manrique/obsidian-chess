import test from 'node:test';
import assert from 'node:assert/strict';
import { ChessWasmEngine } from '../src/mods/wasmEngine';

test('Perft on initial starting position (depths 1-4)', async () => {
  const engine = await ChessWasmEngine.create();
  engine.reset();
  assert.equal(engine.perft(1), 20n);
  assert.equal(engine.perft(2), 400n);
  assert.equal(engine.perft(3), 8902n);
  assert.equal(engine.perft(4), 197281n);
});

test('Perft on Kiwipete position (depths 1-3)', async () => {
  const engine = await ChessWasmEngine.create();
  const ok = engine.loadFEN('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1');
  assert.equal(ok, true);
  assert.equal(engine.perft(1), 48n);
  assert.equal(engine.perft(2), 2039n);
  assert.equal(engine.perft(3), 97862n);
});

test('Perft on Position 3 endgame & en passant (depths 1-4)', async () => {
  const engine = await ChessWasmEngine.create();
  const ok = engine.loadFEN('8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1');
  assert.equal(ok, true);
  assert.equal(engine.perft(1), 14n);
  assert.equal(engine.perft(2), 191n);
  assert.equal(engine.perft(3), 2812n);
  assert.equal(engine.perft(4), 43238n);
});

test('Perft on Position 4 promotions & castling (depths 1-3)', async () => {
  const engine = await ChessWasmEngine.create();
  const ok = engine.loadFEN('r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1');
  assert.equal(ok, true);
  assert.equal(engine.perft(1), 6n);
  assert.equal(engine.perft(2), 264n);
  assert.equal(engine.perft(3), 9467n);
});

test('Perft on Position 5 tricky promotion & pins (depths 1-3)', async () => {
  const engine = await ChessWasmEngine.create();
  const ok = engine.loadFEN('rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8');
  assert.equal(ok, true);
  assert.equal(engine.perft(1), 44n);
  assert.equal(engine.perft(2), 1486n);
  assert.equal(engine.perft(3), 62379n);
});
