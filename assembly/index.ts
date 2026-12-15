import { arenaCapacity, arenaInit, arenaReset, arenaUsed } from './arena';
import {
  attackMapPtr,
  boardPtr,
  castling,
  currentHash,
  epSq,
  fullmoveNumber,
  getMaterialScore as boardMaterialScore,
  halfmoveClock,
  initBoardMemory,
  ioInPtr,
  ioOutPtr,
  isInsufficientMaterial,
  isThreefoldRepetition,
  kingSqB,
  kingSqW,
  loadFENFromPtr,
  makeMove,
  plyCount,
  resetToStartPos,
  turn,
  unmakeMove,
  writeFENToPtr,
} from './board';
import {
  computeAttackMap,
  initMovegenTables,
  isSideInCheck,
  legalMoveCount,
  legalMovesPtr,
  refreshCurrentLegalMoves,
} from './movegen';
import { runPerft } from './perft';
import { findLegalMoveIndexByUCI, writeMoveSAN, writeMoveUCI } from './san';
import {
  COLOR_WHITE,
  STATUS_CHECKMATE_BLACK_WIN,
  STATUS_CHECKMATE_WHITE_WIN,
  STATUS_DRAW_FIFTY_MOVE,
  STATUS_DRAW_INSUFFICIENT,
  STATUS_DRAW_REPETITION,
  STATUS_PLAYING,
  STATUS_STALEMATE,
} from './types';
import { initZobristTables } from './zobrist';
import {
  classifyMoveWasm,
  computeHangingMask,
  computeMoveAccuracyPct,
  computePremoveMask,
  initClassifierMemory,
  isTacticalSacrificeOnCurrentBoard,
  isTacticalSacrificeWithPreMask as checkSacrificeWithPreMask,
  seeSquareOnCurrentBoard,
  winProbabilityPct,
} from './classifier';

let initialized: bool = false;

export function initEngine(): void {
  if (!initialized) {
    arenaInit();
    initZobristTables();
    initBoardMemory();
    initMovegenTables();
    initClassifierMemory();
    initialized = true;
  }
  resetToStartPos();
  refreshCurrentLegalMoves();
}

export function resetArenaAndInit(): void {
  arenaInit();
  arenaReset();
  initZobristTables();
  initBoardMemory();
  initMovegenTables();
  initClassifierMemory();
  initialized = true;
  resetToStartPos();
  refreshCurrentLegalMoves();
}

export function getArenaUsed(): u32 {
  return arenaUsed();
}

export function getArenaCapacity(): u32 {
  return arenaCapacity();
}

export function getInPtr(): usize {
  return ioInPtr;
}

export function getOutPtr(): usize {
  return ioOutPtr;
}

export function getBoardPtr(): usize {
  return boardPtr;
}

export function getLegalMovesPtr(): usize {
  return legalMovesPtr;
}

export function getAttackMapPtr(): usize {
  return attackMapPtr;
}

export function loadStartPos(): i32 {
  resetToStartPos();
  return refreshCurrentLegalMoves();
}

export function loadFEN(len: i32): i32 {
  const ok = loadFENFromPtr(ioInPtr, len);
  if (ok == 0) return -1;
  return refreshCurrentLegalMoves();
}

export function exportFEN(): i32 {
  return writeFENToPtr(ioOutPtr);
}

export function getTurn(): i32 {
  return turn as i32;
}

export function getCastling(): i32 {
  return castling as i32;
}

export function getEpSq(): i32 {
  return epSq;
}

export function getHalfmoveClock(): i32 {
  return halfmoveClock;
}

export function getFullmoveNumber(): i32 {
  return fullmoveNumber;
}

export function getPlyCount(): i32 {
  return plyCount;
}

export function getZobristHashLo(): u32 {
  return currentHash as u32;
}

export function getZobristHashHi(): u32 {
  return (currentHash >> 32) as u32;
}

export function getLegalMoveCount(): i32 {
  return legalMoveCount;
}

export function playMoveIndex(index: i32): i32 {
  if (index < 0 || index >= legalMoveCount) return 0;
  const m = load<u32>(legalMovesPtr + ((index as usize) << 2));
  makeMove(m);
  refreshCurrentLegalMoves();
  return 1;
}

export function playMoveUCI(len: i32): i32 {
  const idx = findLegalMoveIndexByUCI(ioInPtr, len);
  if (idx < 0) return 0;
  return playMoveIndex(idx);
}

export function undoMove(): i32 {
  const ok = unmakeMove();
  if (ok == 0) return 0;
  refreshCurrentLegalMoves();
  return 1;
}

export function isInCheck(): i32 {
  return isSideInCheck(turn) ? 1 : 0;
}

export function getKingSquare(color: i32): i32 {
  return color == (COLOR_WHITE as i32) ? kingSqW : kingSqB;
}

export function getGameStatus(): i32 {
  if (legalMoveCount == 0) {
    if (isSideInCheck(turn)) {
      return turn == COLOR_WHITE
        ? STATUS_CHECKMATE_BLACK_WIN
        : STATUS_CHECKMATE_WHITE_WIN;
    }
    return STATUS_STALEMATE;
  }
  if (halfmoveClock >= 100) return STATUS_DRAW_FIFTY_MOVE;
  if (isThreefoldRepetition()) return STATUS_DRAW_REPETITION;
  if (isInsufficientMaterial()) return STATUS_DRAW_INSUFFICIENT;
  return STATUS_PLAYING;
}

export function getMaterialScore(): i32 {
  return boardMaterialScore();
}

export function getMoveSAN(index: i32): i32 {
  if (index < 0 || index >= legalMoveCount) return 0;
  const m = load<u32>(legalMovesPtr + ((index as usize) << 2));
  return writeMoveSAN(m, ioOutPtr);
}

export function getMoveUCI(index: i32): i32 {
  if (index < 0 || index >= legalMoveCount) return 0;
  const m = load<u32>(legalMovesPtr + ((index as usize) << 2));
  return writeMoveUCI(m, ioOutPtr);
}

export function refreshAttackMap(): void {
  computeAttackMap();
}

export function perft(depth: i32): u32 {
  return runPerft(depth) as u32;
}

export function perft64(depth: i32): u64 {
  return runPerft(depth);
}

export function getWinProbabilityPct(cp: i32, mate: i32, hasMate: i32): f64 {
  return winProbabilityPct(cp, mate, hasMate);
}

export function getMoveAccuracyPct(
  moverColor: i32,
  preWhiteCp: i32,
  preWhiteMate: i32,
  preHasMate: i32,
  postWhiteCp: i32,
  postWhiteMate: i32,
  postHasMate: i32
): f64 {
  return computeMoveAccuracyPct(
    moverColor,
    preWhiteCp,
    preWhiteMate,
    preHasMate,
    postWhiteCp,
    postWhiteMate,
    postHasMate
  );
}

export function seeSquare(sq: i32, attackerSide: i32, targetPieceType: i32): i32 {
  return seeSquareOnCurrentBoard(sq, attackerSide as u8, targetPieceType as u8);
}

export function getHangingMaskLo(color: i32): u32 {
  return computeHangingMask(color as u8) as u32;
}

export function getHangingMaskHi(color: i32): u32 {
  return (computeHangingMask(color as u8) >> 32) as u32;
}

export function isTacticalSacrifice(toSq: i32, movedPiece: i32, capturedPiece: i32): i32 {
  return isTacticalSacrificeOnCurrentBoard(toSq, movedPiece as u8, capturedPiece as u8);
}

export function isTacticalSacrificeWithPreMask(
  toSq: i32,
  movedPiece: i32,
  capturedPiece: i32,
  preLo: u32,
  preHi: u32
): i32 {
  const mask: u64 = ((preHi as u64) << 32) | (preLo as u64);
  return checkSacrificeWithPreMask(toSq, movedPiece as u8, capturedPiece as u8, mask);
}

export function classifyMove(
  moverColor: i32,
  isTopMove: i32,
  preWhiteCp: i32,
  preWhiteMate: i32,
  preHasMate: i32,
  secondWhiteCp: i32,
  secondWhiteMate: i32,
  secondHasMate: i32,
  hasSecond: i32,
  postWhiteCp: i32,
  postWhiteMate: i32,
  postHasMate: i32,
  isSacrifice: i32
): i32 {
  return classifyMoveWasm(
    moverColor,
    isTopMove,
    preWhiteCp,
    preWhiteMate,
    preHasMate,
    secondWhiteCp,
    secondWhiteMate,
    secondHasMate,
    hasSecond,
    postWhiteCp,
    postWhiteMate,
    postHasMate,
    isSacrifice
  );
}

export function getPremoveMaskLo(fromSq: i32, moverColor: i32): u32 {
  return computePremoveMask(fromSq, moverColor as u8) as u32;
}

export function getPremoveMaskHi(fromSq: i32, moverColor: i32): u32 {
  return (computePremoveMask(fromSq, moverColor as u8) >> 32) as u32;
}
