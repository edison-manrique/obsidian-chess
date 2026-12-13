import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeScoreToWhite,
  parseBestMoveLine,
  parseUciInfoLine,
} from '../src/mods/stockfishClient';
import { COLOR_BLACK, COLOR_WHITE } from '../src/mods/types';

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
