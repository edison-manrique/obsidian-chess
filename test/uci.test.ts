import test from 'node:test';
import assert from 'node:assert/strict';
import {
  StockfishClient,
  normalizeScoreToWhite,
  parseBestMoveLine,
  parseUciInfoLine,
} from '../src/mods/stockfishClient';
import { COLOR_BLACK, COLOR_WHITE, START_FEN } from '../src/mods/types';

test('parseUciInfoLine parses multipv centipawn info accurately', () => {
  const line =
    'info depth 14 seldepth 21 multipv 2 score cp 48 nodes 184231 nps 1204123 time 153 pv e2e4 c7c5 g1f3';
  const parsed = parseUciInfoLine(line);
  assert.ok(parsed);
  assert.equal(parsed.depth, 14);
  assert.equal(parsed.seldepth, 21);
  assert.equal(parsed.multipv, 2);
  assert.equal(parsed.scoreCp, 48);
  assert.equal(parsed.scoreMate, null);
  assert.equal(parsed.nodes, 184231);
  assert.equal(parsed.nps, 1204123);
  assert.deepEqual(parsed.pvUci, ['e2e4', 'c7c5', 'g1f3']);
});

test('parseUciInfoLine parses mate scores and ignores non-pv lines', () => {
  const mateLine = 'info depth 12 multipv 1 score mate -3 nodes 9000 nps 500000 pv d8h4 g2g3 h4e4';
  const parsed = parseUciInfoLine(mateLine);
  assert.ok(parsed);
  assert.equal(parsed.scoreMate, -3);
  assert.equal(parsed.scoreCp, null);

  assert.equal(parseUciInfoLine('info depth 12 currmove e2e4 currmovenumber 1'), null);
  assert.equal(parseUciInfoLine('info hashfull 120 time 50 nodes 5000'), null);
});

test('parseBestMoveLine parses bestmove and optional ponder', () => {
  assert.deepEqual(parseBestMoveLine('bestmove e2e4 ponder e7e5'), {
    bestmove: 'e2e4',
    ponder: 'e7e5',
  });
  assert.deepEqual(parseBestMoveLine('bestmove g1f3'), {
    bestmove: 'g1f3',
    ponder: null,
  });
  assert.equal(parseBestMoveLine('bestmove (none)'), null);
});

test('normalizeScoreToWhite flips signs when Black is to move', () => {
  assert.deepEqual(normalizeScoreToWhite(COLOR_WHITE, 125, null), {
    whiteCp: 125,
    whiteMate: null,
  });
  assert.deepEqual(normalizeScoreToWhite(COLOR_BLACK, 125, null), {
    whiteCp: -125,
    whiteMate: null,
  });
  assert.deepEqual(normalizeScoreToWhite(COLOR_BLACK, null, 2), {
    whiteCp: null,
    whiteMate: -2,
  });
});

test('StockfishClient defers PV SAN conversion, deduplicates options, and caps analyze movetime', async () => {
  const client = new StockfishClient();
  const sent: string[] = [];
  let convertCalls = 0;
  let emittedCount = 0;
  let lastEmittedSan: string[] = [];

  const internal = client as unknown as {
    worker: { postMessage: (c: string) => void; terminate: () => void };
    ready: boolean;
    activeMode: string;
    activeFen: string;
    activeTurn: number;
    handleLine: (line: string) => void;
    emitNow: (searching: boolean) => void;
    applyEngineOptions: (opts: {
      multiPv: number;
      skillLevel: number;
      limitStrength: boolean;
      elo?: number;
    }) => void;
  };

  internal.worker = {
    postMessage: (cmd: string) => {
      sent.push(cmd);
      if (cmd === 'isready') {
        queueMicrotask(() => internal.handleLine('readyok'));
      }
    },
    terminate: () => {},
  };
  internal.ready = true;
  internal.activeMode = 'analyze';
  internal.activeFen = START_FEN;
  internal.activeTurn = COLOR_WHITE;

  client.setPvSanConverter((_fen, pvUci) => {
    convertCalls++;
    return pvUci.map((m) => `san:${m}`);
  });
  client.setEvalListener((snap) => {
    emittedCount++;
    lastEmittedSan = snap.lines[0]?.pvSan ?? [];
  });

  try {
    internal.handleLine('info depth 6 multipv 1 score cp 20 nodes 500 nps 10000 pv e2e4 e7e5');
    internal.handleLine('info depth 8 multipv 1 score cp 24 nodes 1200 nps 10000 pv e2e4 e7e5');
    internal.handleLine('info depth 9 multipv 1 score cp 25 nodes 2200 nps 10000 pv e2e4 e7e5');
    assert.equal(convertCalls, 0);

    internal.emitNow(true);
    assert.equal(emittedCount, 1);
    assert.equal(convertCalls, 1);
    assert.deepEqual(lastEmittedSan, ['san:e2e4', 'san:e7e5']);

    // Emitting again with cached PV must reuse cached SAN
    internal.handleLine('info depth 10 multipv 1 score cp 26 nodes 3200 nps 10000 pv e2e4 e7e5');
    internal.emitNow(true);
    assert.equal(convertCalls, 1);

    // Option deduplication
    internal.applyEngineOptions({ multiPv: 3, skillLevel: 20, limitStrength: false });
    internal.applyEngineOptions({ multiPv: 3, skillLevel: 20, limitStrength: false });
    assert.equal(sent.length, 3);

    // Bounded analyzePosition emits go depth ... movetime ...
    sent.length = 0;
    await client.analyzePosition(START_FEN, COLOR_WHITE, {
      multiPv: 3,
      depth: 11,
      movetimeMs: 950,
    });
    assert.ok(sent.includes('go depth 11 movetime 950'));
  } finally {
    client.dispose();
  }
});

