// Move classification, win-probability / accuracy math, bitboard Static Exchange Evaluation (SEE),
// and premove target geometry implemented in zero-allocation AssemblyScript.

import { arenaAlloc } from './arena';
import {
  bbAll,
  castling,
  getPieceAt,
  getPieceBitboard,
} from './board';
import { kingAttacks, knightAttacks, pawnAttacks } from './movegen';
import {
  CASTLE_BK,
  CASTLE_BQ,
  CASTLE_WK,
  CASTLE_WQ,
  COLOR_BLACK,
  COLOR_WHITE,
  EMPTY,
  PIECE_BISHOP,
  PIECE_KING,
  PIECE_KNIGHT,
  PIECE_PAWN,
  PIECE_QUEEN,
  PIECE_ROOK,
  makePiece,
  pieceColor,
  pieceType,
} from './types';

export const QUALITY_NONE: i32 = 0;
export const QUALITY_BRILLANTE: i32 = 1;
export const QUALITY_GENIAL: i32 = 2;
export const QUALITY_MEJOR: i32 = 3;
export const QUALITY_EXCELENTE: i32 = 4;
export const QUALITY_BUENA: i32 = 5;
export const QUALITY_IMPRECISION: i32 = 6;
export const QUALITY_ERROR: i32 = 7;
export const QUALITY_GRAVE: i32 = 8;

const SEE_MAX_DEPTH: usize = 32;
let seeGainPtr: usize = 0;

export function initClassifierMemory(): void {
  seeGainPtr = arenaAlloc(SEE_MAX_DEPTH * 4, 4);
}

@inline
export function pieceValueCp(pieceTypeCode: u8): i32 {
  const pt = pieceTypeCode & 7;
  if (pt == PIECE_PAWN) return 100;
  if (pt == PIECE_KNIGHT) return 320;
  if (pt == PIECE_BISHOP) return 330;
  if (pt == PIECE_ROOK) return 500;
  if (pt == PIECE_QUEEN) return 900;
  if (pt == PIECE_KING) return 20000;
  return 0;
}

@inline
function scanRayAttacker(sq: i32, dr: i32, df: i32, occ: u64, sliders: u64): i32 {
  let r = (sq >> 3) + dr;
  let f = (sq & 7) + df;
  while (r >= 0 && r < 8 && f >= 0 && f < 8) {
    const s = (r << 3) | f;
    const bit: u64 = (1 as u64) << (s as u64);
    if ((occ & bit) != 0) {
      return (sliders & bit) != 0 ? s : -1;
    }
    r += dr;
    f += df;
  }
  return -1;
}

function findLeastValuableAttacker(
  sq: i32,
  side: u8,
  occ: u64,
  pawns: u64,
  knights: u64,
  bishops: u64,
  rooks: u64,
  queens: u64,
  kings: u64
): i32 {
  // 1. Pawns
  const pHits = pawnAttacks(side ^ 1, sq) & pawns & occ;
  if (pHits != 0) {
    return ((PIECE_PAWN as i32) << 8) | (ctz(pHits) as i32);
  }

  // 2. Knights
  const nHits = knightAttacks(sq) & knights & occ;
  if (nHits != 0) {
    return ((PIECE_KNIGHT as i32) << 8) | (ctz(nHits) as i32);
  }

  // 3. Bishops (diagonal rays)
  const bSliders = bishops & occ;
  if (bSliders != 0) {
    let s = scanRayAttacker(sq, 1, 1, occ, bSliders);
    if (s >= 0) return ((PIECE_BISHOP as i32) << 8) | s;
    s = scanRayAttacker(sq, 1, -1, occ, bSliders);
    if (s >= 0) return ((PIECE_BISHOP as i32) << 8) | s;
    s = scanRayAttacker(sq, -1, 1, occ, bSliders);
    if (s >= 0) return ((PIECE_BISHOP as i32) << 8) | s;
    s = scanRayAttacker(sq, -1, -1, occ, bSliders);
    if (s >= 0) return ((PIECE_BISHOP as i32) << 8) | s;
  }

  // 4. Rooks (orthogonal rays)
  const rSliders = rooks & occ;
  if (rSliders != 0) {
    let s = scanRayAttacker(sq, 1, 0, occ, rSliders);
    if (s >= 0) return ((PIECE_ROOK as i32) << 8) | s;
    s = scanRayAttacker(sq, -1, 0, occ, rSliders);
    if (s >= 0) return ((PIECE_ROOK as i32) << 8) | s;
    s = scanRayAttacker(sq, 0, 1, occ, rSliders);
    if (s >= 0) return ((PIECE_ROOK as i32) << 8) | s;
    s = scanRayAttacker(sq, 0, -1, occ, rSliders);
    if (s >= 0) return ((PIECE_ROOK as i32) << 8) | s;
  }

  // 5. Queens (all 8 rays)
  const qSliders = queens & occ;
  if (qSliders != 0) {
    let s = scanRayAttacker(sq, 1, 0, occ, qSliders);
    if (s >= 0) return ((PIECE_QUEEN as i32) << 8) | s;
    s = scanRayAttacker(sq, -1, 0, occ, qSliders);
    if (s >= 0) return ((PIECE_QUEEN as i32) << 8) | s;
    s = scanRayAttacker(sq, 0, 1, occ, qSliders);
    if (s >= 0) return ((PIECE_QUEEN as i32) << 8) | s;
    s = scanRayAttacker(sq, 0, -1, occ, qSliders);
    if (s >= 0) return ((PIECE_QUEEN as i32) << 8) | s;
    s = scanRayAttacker(sq, 1, 1, occ, qSliders);
    if (s >= 0) return ((PIECE_QUEEN as i32) << 8) | s;
    s = scanRayAttacker(sq, 1, -1, occ, qSliders);
    if (s >= 0) return ((PIECE_QUEEN as i32) << 8) | s;
    s = scanRayAttacker(sq, -1, 1, occ, qSliders);
    if (s >= 0) return ((PIECE_QUEEN as i32) << 8) | s;
    s = scanRayAttacker(sq, -1, -1, occ, qSliders);
    if (s >= 0) return ((PIECE_QUEEN as i32) << 8) | s;
  }

  // 6. King
  const kHits = kingAttacks(sq) & kings & occ;
  if (kHits != 0) {
    return ((PIECE_KING as i32) << 8) | (ctz(kHits) as i32);
  }

  return -1;
}

/**
 * Computes Static Exchange Evaluation (SEE) on `sq` assuming `attackerSide`
 * initiates captures against the piece of type `targetPieceType` standing on `sq`.
 * Returns the best achievable material gain (>= 0) for `attackerSide` in centipawns.
 */
export function seeSquareOnCurrentBoard(
  sq: i32,
  attackerSide: u8,
  targetPieceType: u8
): i32 {
  if (sq < 0 || sq >= 64 || targetPieceType == 0) return 0;

  const wp = getPieceBitboard(makePiece(COLOR_WHITE, PIECE_PAWN));
  const wn = getPieceBitboard(makePiece(COLOR_WHITE, PIECE_KNIGHT));
  const wb = getPieceBitboard(makePiece(COLOR_WHITE, PIECE_BISHOP));
  const wr = getPieceBitboard(makePiece(COLOR_WHITE, PIECE_ROOK));
  const wq = getPieceBitboard(makePiece(COLOR_WHITE, PIECE_QUEEN));
  const wk = getPieceBitboard(makePiece(COLOR_WHITE, PIECE_KING));

  const bp = getPieceBitboard(makePiece(COLOR_BLACK, PIECE_PAWN));
  const bn = getPieceBitboard(makePiece(COLOR_BLACK, PIECE_KNIGHT));
  const bb = getPieceBitboard(makePiece(COLOR_BLACK, PIECE_BISHOP));
  const br = getPieceBitboard(makePiece(COLOR_BLACK, PIECE_ROOK));
  const bq = getPieceBitboard(makePiece(COLOR_BLACK, PIECE_QUEEN));
  const bk = getPieceBitboard(makePiece(COLOR_BLACK, PIECE_KING));

  let occ = bbAll;
  let side = attackerSide;

  let first = findLeastValuableAttacker(
    sq,
    side,
    occ,
    side == COLOR_WHITE ? wp : bp,
    side == COLOR_WHITE ? wn : bn,
    side == COLOR_WHITE ? wb : bb,
    side == COLOR_WHITE ? wr : br,
    side == COLOR_WHITE ? wq : bq,
    side == COLOR_WHITE ? wk : bk
  );
  if (first < 0) return 0;

  store<i32>(seeGainPtr, pieceValueCp(targetPieceType));
  let attackerPt = ((first >> 8) & 7) as u8;
  let attackerSq = first & 63;
  occ ^= (1 as u64) << (attackerSq as u64);
  side ^= 1;

  let d: i32 = 1;
  while (d < (SEE_MAX_DEPTH as i32)) {
    const nextRes = findLeastValuableAttacker(
      sq,
      side,
      occ,
      side == COLOR_WHITE ? wp : bp,
      side == COLOR_WHITE ? wn : bn,
      side == COLOR_WHITE ? wb : bb,
      side == COLOR_WHITE ? wr : br,
      side == COLOR_WHITE ? wq : bq,
      side == COLOR_WHITE ? wk : bk
    );
    if (nextRes < 0) break;

    const prevGain = load<i32>(seeGainPtr + (((d - 1) as usize) << 2));
    store<i32>(seeGainPtr + ((d as usize) << 2), pieceValueCp(attackerPt) - prevGain);

    attackerPt = ((nextRes >> 8) & 7) as u8;
    attackerSq = nextRes & 63;
    occ ^= (1 as u64) << (attackerSq as u64);
    side ^= 1;
    d++;
  }

  // Minimax backward pass
  while (d > 1) {
    d--;
    const gPrev = load<i32>(seeGainPtr + (((d - 1) as usize) << 2));
    const gCur = load<i32>(seeGainPtr + ((d as usize) << 2));
    const negPrev = -gPrev;
    const maxVal = negPrev > gCur ? negPrev : gCur;
    store<i32>(seeGainPtr + (((d - 1) as usize) << 2), -maxVal);
  }

  const rootGain = load<i32>(seeGainPtr);
  return rootGain > 0 ? rootGain : 0;
}

/**
 * Computes a 64-bit bitmask of friendly N/B/R/Q squares currently hanging (SEE >= 250cp).
 */
export function computeHangingMask(moverColor: u8): u64 {
  const oppColor = moverColor ^ 1;
  let mask: u64 = 0;
  for (let pt: u8 = PIECE_KNIGHT; pt <= PIECE_QUEEN; pt++) {
    let bb = getPieceBitboard(makePiece(moverColor, pt));
    while (bb != 0) {
      const sq = ctz(bb) as i32;
      bb &= bb - 1;
      if (seeSquareOnCurrentBoard(sq, oppColor, pt) >= 250) {
        mask |= (1 as u64) << (sq as u64);
      }
    }
  }
  return mask;
}

/**
 * Evaluates on the post-move board whether the move just played involves a real
 * tactical material sacrifice (via bitboard Static Exchange Evaluation), ignoring
 * unrelated pieces that were already hanging prior to the move.
 */
export function isTacticalSacrificeWithPreMask(
  toSq: i32,
  movedPiece: u8,
  capturedPiece: u8,
  preHangingMask: u64
): i32 {
  if (toSq < 0 || toSq >= 64 || movedPiece == EMPTY) return 0;

  const moverColor = pieceColor(movedPiece);
  const oppColor = moverColor ^ 1;
  const boardPiece = getPieceAt(toSq);
  const placedType = boardPiece != EMPTY ? pieceType(boardPiece) : pieceType(movedPiece);
  const capturedVal = pieceValueCp(pieceType(capturedPiece));

  if (placedType >= PIECE_KNIGHT && placedType <= PIECE_QUEEN) {
    const seeLoss = seeSquareOnCurrentBoard(toSq, oppColor, placedType);
    if (seeLoss - capturedVal >= 150) {
      return 1;
    }
  }

  // Detect leaving another valuable friendly piece (N/B/R/Q) newly hanging
  for (let pt: u8 = PIECE_KNIGHT; pt <= PIECE_QUEEN; pt++) {
    let bb = getPieceBitboard(makePiece(moverColor, pt));
    while (bb != 0) {
      const sq = ctz(bb) as i32;
      bb &= bb - 1;
      if (sq == toSq) continue;
      if ((preHangingMask & ((1 as u64) << (sq as u64))) != 0) continue;
      const hangingSee = seeSquareOnCurrentBoard(sq, oppColor, pt);
      if (hangingSee - capturedVal >= 250) {
        return 1;
      }
    }
  }

  return 0;
}

export function isTacticalSacrificeOnCurrentBoard(
  toSq: i32,
  movedPiece: u8,
  capturedPiece: u8
): i32 {
  return isTacticalSacrificeWithPreMask(toSq, movedPiece, capturedPiece, 0);
}

/**
 * Logistic win probability model in [0.0, 100.0] from a side's perspective.
 * Formula: 50 + 50 * (2 / (1 + exp(-0.00368208 * cp)) - 1)
 */
export function winProbabilityPct(cp: i32, mate: i32, hasMate: i32): f64 {
  if (hasMate != 0) {
    return mate > 0 ? 100.0 : 0.0;
  }
  let clamped = cp;
  if (clamped > 1500) clamped = 1500;
  else if (clamped < -1500) clamped = -1500;

  const expVal = Math.exp(-0.00368208 * (clamped as f64));
  const raw = 50.0 + 50.0 * (2.0 / (1.0 + expVal) - 1.0);
  if (raw < 0.0) return 0.0;
  if (raw > 100.0) return 100.0;
  return raw;
}

/**
 * Single-move accuracy percentage in [0.0, 100.0].
 * Combines logistic win-probability loss with a modest raw centipawn-loss term
 * so large blunders remain properly penalized even in already decided positions.
 */
export function computeMoveAccuracyPct(
  moverColor: i32,
  preWhiteCp: i32,
  preWhiteMate: i32,
  preHasMate: i32,
  postWhiteCp: i32,
  postWhiteMate: i32,
  postHasMate: i32
): f64 {
  const sign: i32 = moverColor == (COLOR_WHITE as i32) ? 1 : -1;
  const preCp = preWhiteCp * sign;
  const postCp = postWhiteCp * sign;
  const preMate = preWhiteMate * sign;
  const postMate = postWhiteMate * sign;

  const winBefore = winProbabilityPct(preCp, preMate, preHasMate);
  const winAfter = winProbabilityPct(postCp, postMate, postHasMate);
  const wpLoss = winBefore > winAfter ? winBefore - winAfter : 0.0;

  let effPreCp: f64 = preHasMate != 0 ? (preMate > 0 ? 1500.0 : -1500.0) : (preCp as f64);
  if (effPreCp > 1500.0) effPreCp = 1500.0;
  else if (effPreCp < -1500.0) effPreCp = -1500.0;

  let effPostCp: f64 = postHasMate != 0 ? (postMate > 0 ? 1500.0 : -1500.0) : (postCp as f64);
  if (effPostCp > 1500.0) effPostCp = 1500.0;
  else if (effPostCp < -1500.0) effPostCp = -1500.0;

  const cpLoss = effPreCp > effPostCp ? effPreCp - effPostCp : 0.0;
  const cpPenalty = cpLoss > 40.0 ? (cpLoss - 40.0) * 0.018 : 0.0;
  const effLoss = wpLoss + cpPenalty;

  const acc = 103.1668 * Math.exp(-0.048 * effLoss) - 3.1669;
  if (acc < 0.0) return 0.0;
  if (acc > 100.0) return 100.0;
  return acc;
}

/**
 * Classifies a move using win-probability loss thresholds,
 * MultiPV 2nd-best move gap detection ("Genial"), and bitboard SEE sacrifice detection ("Brillante").
 */
export function classifyMoveWasm(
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
  const sign: i32 = moverColor == (COLOR_WHITE as i32) ? 1 : -1;

  const preCp = preWhiteCp * sign;
  const preMate = preWhiteMate * sign;
  const postCp = postWhiteCp * sign;
  const postMate = postWhiteMate * sign;

  const winBefore = winProbabilityPct(preCp, preMate, preHasMate) / 100.0;
  const winAfter = winProbabilityPct(postCp, postMate, postHasMate) / 100.0;
  const winLoss = winBefore > winAfter ? winBefore - winAfter : 0.0;

  // Walked into forced mate or threw a forced mate into a non-winning position
  if (postHasMate != 0 && postMate < 0 && (preHasMate == 0 || preMate > 0)) {
    return QUALITY_GRAVE;
  }
  if (preHasMate != 0 && preMate > 0 && postHasMate == 0 && winAfter < 0.72) {
    return QUALITY_GRAVE;
  }

  // Brilliant: true tactical sacrifice that preserves or improves winning/equal chances
  if (
    isSacrifice != 0 &&
    winLoss <= 0.025 &&
    winAfter >= 0.44 &&
    (winBefore <= 0.96 || (postHasMate != 0 && postMate > 0 && preHasMate == 0))
  ) {
    return QUALITY_BRILLANTE;
  }

  let secondGap: f64 = 0.0;
  if (hasSecond != 0) {
    const winSecond =
      winProbabilityPct(secondWhiteCp * sign, secondWhiteMate * sign, secondHasMate) / 100.0;
    secondGap = winBefore - winSecond;
  }

  // Great (!): only move preserving advantage / drawing or critical turning point
  if (
    winLoss <= 0.015 &&
    winAfter >= 0.4 &&
    ((hasSecond != 0 &&
      secondGap >= 0.14 &&
      (isTopMove != 0 || winAfter >= winBefore - 0.01)) ||
      (winBefore < 0.54 && winAfter >= 0.68))
  ) {
    return QUALITY_GENIAL;
  }

  if (isTopMove != 0 || winLoss <= 0.02) {
    return QUALITY_MEJOR;
  }
  if (winLoss <= 0.05) {
    return QUALITY_EXCELENTE;
  }
  if (winLoss <= 0.09) {
    return QUALITY_BUENA;
  }
  if (winLoss <= 0.16) {
    return QUALITY_IMPRECISION;
  }
  if (winLoss <= 0.28) {
    return QUALITY_ERROR;
  }
  return QUALITY_GRAVE;
}

/**
 * Computes a 64-bit bitmask of valid premove destination squares for the piece at `fromSq`.
 * Follows standard chess premove geometry (sliding rays ignore current blockers because
 * opponent pieces or friendly pieces may move before the premove executes).
 */
export function computePremoveMask(fromSq: i32, moverColor: u8): u64 {
  if (fromSq < 0 || fromSq >= 64) return 0;
  const piece = getPieceAt(fromSq);
  if (piece == EMPTY || pieceColor(piece) != moverColor) return 0;

  const pt = pieceType(piece);
  const rank = fromSq >> 3;
  const file = fromSq & 7;
  let mask: u64 = 0;

  if (pt == PIECE_PAWN) {
    const pushDir: i32 = moverColor == COLOR_WHITE ? 8 : -8;
    const startRank: i32 = moverColor == COLOR_WHITE ? 1 : 6;
    const oneAhead = fromSq + pushDir;
    if (oneAhead >= 0 && oneAhead < 64) {
      mask |= (1 as u64) << (oneAhead as u64);
      if (rank == startRank) {
        const twoAhead = oneAhead + pushDir;
        if (twoAhead >= 0 && twoAhead < 64) {
          mask |= (1 as u64) << (twoAhead as u64);
        }
      }
    }
    mask |= pawnAttacks(moverColor, fromSq);
  } else if (pt == PIECE_KNIGHT) {
    mask = knightAttacks(fromSq);
  } else if (pt == PIECE_BISHOP || pt == PIECE_ROOK || pt == PIECE_QUEEN) {
    const ortho = pt == PIECE_ROOK || pt == PIECE_QUEEN;
    const diag = pt == PIECE_BISHOP || pt == PIECE_QUEEN;
    if (ortho) {
      for (let r = 0; r < 8; r++) {
        if (r != rank) mask |= (1 as u64) << (((r << 3) | file) as u64);
      }
      for (let f = 0; f < 8; f++) {
        if (f != file) mask |= (1 as u64) << (((rank << 3) | f) as u64);
      }
    }
    if (diag) {
      for (let r = rank + 1, f = file + 1; r < 8 && f < 8; r++, f++) {
        mask |= (1 as u64) << (((r << 3) | f) as u64);
      }
      for (let r = rank + 1, f = file - 1; r < 8 && f >= 0; r++, f--) {
        mask |= (1 as u64) << (((r << 3) | f) as u64);
      }
      for (let r = rank - 1, f = file + 1; r >= 0 && f < 8; r--, f++) {
        mask |= (1 as u64) << (((r << 3) | f) as u64);
      }
      for (let r = rank - 1, f = file - 1; r >= 0 && f >= 0; r--, f--) {
        mask |= (1 as u64) << (((r << 3) | f) as u64);
      }
    }
  } else if (pt == PIECE_KING) {
    mask = kingAttacks(fromSq);
    if (moverColor == COLOR_WHITE && fromSq == 4) {
      if ((castling & CASTLE_WK) != 0) mask |= (1 as u64) << 6;
      if ((castling & CASTLE_WQ) != 0) mask |= (1 as u64) << 2;
    } else if (moverColor == COLOR_BLACK && fromSq == 60) {
      if ((castling & CASTLE_BK) != 0) mask |= (1 as u64) << 62;
      if ((castling & CASTLE_BQ) != 0) mask |= (1 as u64) << 58;
    }
  }

  return mask & ~((1 as u64) << (fromSq as u64));
}
