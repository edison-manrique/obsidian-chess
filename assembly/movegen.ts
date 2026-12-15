import { arenaAlloc } from './arena';
import {
  attackMapPtr,
  bbAll,
  bbBlack,
  bbWhite,
  castling,
  epSq,
  getPieceAt,
  getPieceBitboard,
  kingSqB,
  kingSqW,
  makeMove,
  turn,
  unmakeMove,
} from './board';
import {
  CASTLE_BK,
  CASTLE_BQ,
  CASTLE_WK,
  CASTLE_WQ,
  COLOR_BLACK,
  COLOR_WHITE,
  EMPTY,
  FLAG_CASTLE_KING,
  FLAG_CASTLE_QUEEN,
  FLAG_DOUBLE_PUSH,
  FLAG_EN_PASSANT,
  FLAG_NONE,
  MAX_MOVES_PER_PLY,
  MAX_PLY_DEPTH,
  NO_SQUARE,
  PIECE_BISHOP,
  PIECE_KING,
  PIECE_KNIGHT,
  PIECE_PAWN,
  PIECE_QUEEN,
  PIECE_ROOK,
  makePiece,
  packMove,
  pieceColor,
  pieceType,
} from './types';

// Precomputed attack bitboard tables in arena memory
let knightAttacksPtr: usize = 0;
let kingAttacksPtr: usize = 0;
let pawnAttacksPtr: usize = 0; // 2 * 64 * 8 bytes

// Fixed move stacks in arena memory
export let moveStackPtr: usize = 0;
export let legalMovesPtr: usize = 0;
export let legalMoveCount: i32 = 0;

const NOT_FILE_A: u64 = 0xfefefefefefefefe;
const NOT_FILE_H: u64 = 0x7f7f7f7f7f7f7f7f;
const NOT_FILE_AB: u64 = 0xfcfcfcfcfcfcfcfc;
const NOT_FILE_GH: u64 = 0x3f3f3f3f3f3f3f3f;

export function initMovegenTables(): void {
  knightAttacksPtr = arenaAlloc(64 * 8, 8);
  kingAttacksPtr = arenaAlloc(64 * 8, 8);
  pawnAttacksPtr = arenaAlloc(2 * 64 * 8, 8);
  moveStackPtr = arenaAlloc((MAX_PLY_DEPTH as usize) * (MAX_MOVES_PER_PLY as usize) * 4, 8);
  legalMovesPtr = arenaAlloc((MAX_MOVES_PER_PLY as usize) * 4, 8);

  for (let sq: i32 = 0; sq < 64; sq++) {
    const b: u64 = (1 as u64) << (sq as u64);

    // Knight attacks
    const nAtk: u64 =
      ((b & NOT_FILE_H) << 17) |
      ((b & NOT_FILE_A) << 15) |
      ((b & NOT_FILE_GH) << 10) |
      ((b & NOT_FILE_AB) << 6) |
      ((b & NOT_FILE_A) >> 17) |
      ((b & NOT_FILE_H) >> 15) |
      ((b & NOT_FILE_AB) >> 10) |
      ((b & NOT_FILE_GH) >> 6);
    store<u64>(knightAttacksPtr + ((sq as usize) << 3), nAtk);

    // King attacks
    const kAtk: u64 =
      (b << 8) |
      (b >> 8) |
      ((b & NOT_FILE_H) << 1) |
      ((b & NOT_FILE_A) >> 1) |
      ((b & NOT_FILE_H) << 9) |
      ((b & NOT_FILE_A) << 7) |
      ((b & NOT_FILE_A) >> 9) |
      ((b & NOT_FILE_H) >> 7);
    store<u64>(kingAttacksPtr + ((sq as usize) << 3), kAtk);

    // Pawn attacks (by White at [0..63], by Black at [64..127])
    const wpAtk: u64 = ((b & NOT_FILE_H) << 9) | ((b & NOT_FILE_A) << 7);
    const bpAtk: u64 = ((b & NOT_FILE_A) >> 9) | ((b & NOT_FILE_H) >> 7);
    store<u64>(pawnAttacksPtr + ((sq as usize) << 3), wpAtk);
    store<u64>(pawnAttacksPtr + (((64 + sq) as usize) << 3), bpAtk);
  }
}

@inline
export function knightAttacks(sq: i32): u64 {
  return load<u64>(knightAttacksPtr + ((sq as usize) << 3));
}

@inline
export function kingAttacks(sq: i32): u64 {
  return load<u64>(kingAttacksPtr + ((sq as usize) << 3));
}

@inline
export function pawnAttacks(color: u8, sq: i32): u64 {
  const idx = color == COLOR_WHITE ? sq : 64 + sq;
  return load<u64>(pawnAttacksPtr + ((idx as usize) << 3));
}

export function isSquareAttacked(sq: i32, byColor: u8): bool {
  // Pawns: squares from which an enemy pawn attacks sq == our pawn attacks from sq
  const enemyPawns = getPieceBitboard(makePiece(byColor, PIECE_PAWN));
  if ((pawnAttacks(byColor ^ 1, sq) & enemyPawns) != 0) return true;

  // Knights
  const enemyKnights = getPieceBitboard(makePiece(byColor, PIECE_KNIGHT));
  if ((knightAttacks(sq) & enemyKnights) != 0) return true;

  // Kings
  const enemyKings = getPieceBitboard(makePiece(byColor, PIECE_KING));
  if ((kingAttacks(sq) & enemyKings) != 0) return true;

  // Orthogonal sliders (Rook + Queen)
  const enemyRQ =
    getPieceBitboard(makePiece(byColor, PIECE_ROOK)) |
    getPieceBitboard(makePiece(byColor, PIECE_QUEEN));
  const sqRank = sq >> 3;
  const sqFile = sq & 7;

  // North (+8)
  for (let r = sqRank + 1; r < 8; r++) {
    const bit: u64 = (1 as u64) << (((r << 3) | sqFile) as u64);
    if ((bbAll & bit) != 0) {
      if ((enemyRQ & bit) != 0) return true;
      break;
    }
  }
  // South (-8)
  for (let r = sqRank - 1; r >= 0; r--) {
    const bit: u64 = (1 as u64) << (((r << 3) | sqFile) as u64);
    if ((bbAll & bit) != 0) {
      if ((enemyRQ & bit) != 0) return true;
      break;
    }
  }
  // East (+1)
  for (let f = sqFile + 1; f < 8; f++) {
    const bit: u64 = (1 as u64) << (((sqRank << 3) | f) as u64);
    if ((bbAll & bit) != 0) {
      if ((enemyRQ & bit) != 0) return true;
      break;
    }
  }
  // West (-1)
  for (let f = sqFile - 1; f >= 0; f--) {
    const bit: u64 = (1 as u64) << (((sqRank << 3) | f) as u64);
    if ((bbAll & bit) != 0) {
      if ((enemyRQ & bit) != 0) return true;
      break;
    }
  }

  // Diagonal sliders (Bishop + Queen)
  const enemyBQ =
    getPieceBitboard(makePiece(byColor, PIECE_BISHOP)) |
    getPieceBitboard(makePiece(byColor, PIECE_QUEEN));

  // NE (+1, +1)
  for (let r = sqRank + 1, f = sqFile + 1; r < 8 && f < 8; r++, f++) {
    const bit: u64 = (1 as u64) << (((r << 3) | f) as u64);
    if ((bbAll & bit) != 0) {
      if ((enemyBQ & bit) != 0) return true;
      break;
    }
  }
  // NW (+1, -1)
  for (let r = sqRank + 1, f = sqFile - 1; r < 8 && f >= 0; r++, f--) {
    const bit: u64 = (1 as u64) << (((r << 3) | f) as u64);
    if ((bbAll & bit) != 0) {
      if ((enemyBQ & bit) != 0) return true;
      break;
    }
  }
  // SE (-1, +1)
  for (let r = sqRank - 1, f = sqFile + 1; r >= 0 && f < 8; r--, f++) {
    const bit: u64 = (1 as u64) << (((r << 3) | f) as u64);
    if ((bbAll & bit) != 0) {
      if ((enemyBQ & bit) != 0) return true;
      break;
    }
  }
  // SW (-1, -1)
  for (let r = sqRank - 1, f = sqFile - 1; r >= 0 && f >= 0; r--, f--) {
    const bit: u64 = (1 as u64) << (((r << 3) | f) as u64);
    if ((bbAll & bit) != 0) {
      if ((enemyBQ & bit) != 0) return true;
      break;
    }
  }

  return false;
}

export function isSideInCheck(color: u8): bool {
  const kSq = color == COLOR_WHITE ? kingSqW : kingSqB;
  return isSquareAttacked(kSq, color ^ 1);
}

@inline
function pushMove(basePtr: usize, count: i32, move: u32): i32 {
  if (count >= MAX_MOVES_PER_PLY) return count;
  store<u32>(basePtr + ((count as usize) << 2), move);
  return count + 1;
}

function pushPawnMoves(
  basePtr: usize,
  count: i32,
  fromSq: i32,
  toSq: i32,
  moved: u8,
  captured: u8,
  flags: u32
): i32 {
  const toRank = toSq >> 3;
  if (toRank == 7 || toRank == 0) {
    count = pushMove(basePtr, count, packMove(fromSq, toSq, moved, captured, PIECE_QUEEN, flags));
    count = pushMove(basePtr, count, packMove(fromSq, toSq, moved, captured, PIECE_ROOK, flags));
    count = pushMove(basePtr, count, packMove(fromSq, toSq, moved, captured, PIECE_BISHOP, flags));
    count = pushMove(basePtr, count, packMove(fromSq, toSq, moved, captured, PIECE_KNIGHT, flags));
    return count;
  }
  return pushMove(basePtr, count, packMove(fromSq, toSq, moved, captured, 0, flags));
}

export function generatePseudoLegalMoves(outPtr: usize): i32 {
  let count: i32 = 0;
  const us = turn;
  const them = us ^ 1;
  const friendlyBB = us == COLOR_WHITE ? bbWhite : bbBlack;
  const enemyBB = us == COLOR_WHITE ? bbBlack : bbWhite;

  // 1. Pawns
  const pawnPiece = makePiece(us, PIECE_PAWN);
  let pawnsBB = getPieceBitboard(pawnPiece);
  const pushDir: i32 = us == COLOR_WHITE ? 8 : -8;
  const startRank: i32 = us == COLOR_WHITE ? 1 : 6;

  while (pawnsBB != 0) {
    const sq = ctz(pawnsBB) as i32;
    pawnsBB &= pawnsBB - 1;
    const rank = sq >> 3;

    // Single push
    const oneAhead = sq + pushDir;
    if (oneAhead >= 0 && oneAhead < 64 && getPieceAt(oneAhead) == EMPTY) {
      count = pushPawnMoves(outPtr, count, sq, oneAhead, pawnPiece, EMPTY, FLAG_NONE);
      // Double push
      if (rank == startRank) {
        const twoAhead = oneAhead + pushDir;
        if (getPieceAt(twoAhead) == EMPTY) {
          count = pushMove(
            outPtr,
            count,
            packMove(sq, twoAhead, pawnPiece, EMPTY, 0, FLAG_DOUBLE_PUSH)
          );
        }
      }
    }

    // Diagonal captures + En Passant
    let atkBB = pawnAttacks(us, sq);
    let capTargets = atkBB & enemyBB;
    while (capTargets != 0) {
      const toSq = ctz(capTargets) as i32;
      capTargets &= capTargets - 1;
      count = pushPawnMoves(
        outPtr,
        count,
        sq,
        toSq,
        pawnPiece,
        getPieceAt(toSq),
        FLAG_NONE
      );
    }

    if (epSq != NO_SQUARE) {
      const epBit: u64 = (1 as u64) << (epSq as u64);
      if ((atkBB & epBit) != 0) {
        const capPawn = makePiece(them, PIECE_PAWN);
        count = pushMove(
          outPtr,
          count,
          packMove(sq, epSq, pawnPiece, capPawn, 0, FLAG_EN_PASSANT)
        );
      }
    }
  }

  // 2. Knights
  const knightPiece = makePiece(us, PIECE_KNIGHT);
  let knightsBB = getPieceBitboard(knightPiece);
  while (knightsBB != 0) {
    const sq = ctz(knightsBB) as i32;
    knightsBB &= knightsBB - 1;
    let targets = knightAttacks(sq) & ~friendlyBB;
    while (targets != 0) {
      const toSq = ctz(targets) as i32;
      targets &= targets - 1;
      count = pushMove(
        outPtr,
        count,
        packMove(sq, toSq, knightPiece, getPieceAt(toSq), 0, FLAG_NONE)
      );
    }
  }

  // 3. Bishops
  const bishopPiece = makePiece(us, PIECE_BISHOP);
  let bishopsBB = getPieceBitboard(bishopPiece);
  while (bishopsBB != 0) {
    const sq = ctz(bishopsBB) as i32;
    bishopsBB &= bishopsBB - 1;
    count = generateSliderRays(outPtr, count, sq, bishopPiece, us, true, false);
  }

  // 4. Rooks
  const rookPiece = makePiece(us, PIECE_ROOK);
  let rooksBB = getPieceBitboard(rookPiece);
  while (rooksBB != 0) {
    const sq = ctz(rooksBB) as i32;
    rooksBB &= rooksBB - 1;
    count = generateSliderRays(outPtr, count, sq, rookPiece, us, false, true);
  }

  // 5. Queens
  const queenPiece = makePiece(us, PIECE_QUEEN);
  let queensBB = getPieceBitboard(queenPiece);
  while (queensBB != 0) {
    const sq = ctz(queensBB) as i32;
    queensBB &= queensBB - 1;
    count = generateSliderRays(outPtr, count, sq, queenPiece, us, true, true);
  }

  // 6. King + Castling
  const kingPiece = makePiece(us, PIECE_KING);
  const kSq = us == COLOR_WHITE ? kingSqW : kingSqB;
  let kTargets = kingAttacks(kSq) & ~friendlyBB;
  while (kTargets != 0) {
    const toSq = ctz(kTargets) as i32;
    kTargets &= kTargets - 1;
    count = pushMove(
      outPtr,
      count,
      packMove(kSq, toSq, kingPiece, getPieceAt(toSq), 0, FLAG_NONE)
    );
  }

  // Castling
  if (us == COLOR_WHITE && kSq == 4) {
    if ((castling & CASTLE_WK) != 0) {
      if (
        getPieceAt(5) == EMPTY &&
        getPieceAt(6) == EMPTY &&
        getPieceAt(7) == makePiece(COLOR_WHITE, PIECE_ROOK) &&
        !isSquareAttacked(4, COLOR_BLACK) &&
        !isSquareAttacked(5, COLOR_BLACK) &&
        !isSquareAttacked(6, COLOR_BLACK)
      ) {
        count = pushMove(
          outPtr,
          count,
          packMove(4, 6, kingPiece, EMPTY, 0, FLAG_CASTLE_KING)
        );
      }
    }
    if ((castling & CASTLE_WQ) != 0) {
      if (
        getPieceAt(3) == EMPTY &&
        getPieceAt(2) == EMPTY &&
        getPieceAt(1) == EMPTY &&
        getPieceAt(0) == makePiece(COLOR_WHITE, PIECE_ROOK) &&
        !isSquareAttacked(4, COLOR_BLACK) &&
        !isSquareAttacked(3, COLOR_BLACK) &&
        !isSquareAttacked(2, COLOR_BLACK)
      ) {
        count = pushMove(
          outPtr,
          count,
          packMove(4, 2, kingPiece, EMPTY, 0, FLAG_CASTLE_QUEEN)
        );
      }
    }
  } else if (us == COLOR_BLACK && kSq == 60) {
    if ((castling & CASTLE_BK) != 0) {
      if (
        getPieceAt(61) == EMPTY &&
        getPieceAt(62) == EMPTY &&
        getPieceAt(63) == makePiece(COLOR_BLACK, PIECE_ROOK) &&
        !isSquareAttacked(60, COLOR_WHITE) &&
        !isSquareAttacked(61, COLOR_WHITE) &&
        !isSquareAttacked(62, COLOR_WHITE)
      ) {
        count = pushMove(
          outPtr,
          count,
          packMove(60, 62, kingPiece, EMPTY, 0, FLAG_CASTLE_KING)
        );
      }
    }
    if ((castling & CASTLE_BQ) != 0) {
      if (
        getPieceAt(59) == EMPTY &&
        getPieceAt(58) == EMPTY &&
        getPieceAt(57) == EMPTY &&
        getPieceAt(56) == makePiece(COLOR_BLACK, PIECE_ROOK) &&
        !isSquareAttacked(60, COLOR_WHITE) &&
        !isSquareAttacked(59, COLOR_WHITE) &&
        !isSquareAttacked(58, COLOR_WHITE)
      ) {
        count = pushMove(
          outPtr,
          count,
          packMove(60, 58, kingPiece, EMPTY, 0, FLAG_CASTLE_QUEEN)
        );
      }
    }
  }

  return count;
}

function generateSliderRays(
  outPtr: usize,
  count: i32,
  sq: i32,
  piece: u8,
  us: u8,
  diag: bool,
  ortho: bool
): i32 {
  const rank = sq >> 3;
  const file = sq & 7;

  if (ortho) {
    // N
    for (let r = rank + 1; r < 8; r++) {
      const toSq = (r << 3) | file;
      const target = getPieceAt(toSq);
      if (target == EMPTY) {
        count = pushMove(outPtr, count, packMove(sq, toSq, piece, EMPTY, 0, FLAG_NONE));
      } else {
        if (pieceColor(target) != us) {
          count = pushMove(outPtr, count, packMove(sq, toSq, piece, target, 0, FLAG_NONE));
        }
        break;
      }
    }
    // S
    for (let r = rank - 1; r >= 0; r--) {
      const toSq = (r << 3) | file;
      const target = getPieceAt(toSq);
      if (target == EMPTY) {
        count = pushMove(outPtr, count, packMove(sq, toSq, piece, EMPTY, 0, FLAG_NONE));
      } else {
        if (pieceColor(target) != us) {
          count = pushMove(outPtr, count, packMove(sq, toSq, piece, target, 0, FLAG_NONE));
        }
        break;
      }
    }
    // E
    for (let f = file + 1; f < 8; f++) {
      const toSq = (rank << 3) | f;
      const target = getPieceAt(toSq);
      if (target == EMPTY) {
        count = pushMove(outPtr, count, packMove(sq, toSq, piece, EMPTY, 0, FLAG_NONE));
      } else {
        if (pieceColor(target) != us) {
          count = pushMove(outPtr, count, packMove(sq, toSq, piece, target, 0, FLAG_NONE));
        }
        break;
      }
    }
    // W
    for (let f = file - 1; f >= 0; f--) {
      const toSq = (rank << 3) | f;
      const target = getPieceAt(toSq);
      if (target == EMPTY) {
        count = pushMove(outPtr, count, packMove(sq, toSq, piece, EMPTY, 0, FLAG_NONE));
      } else {
        if (pieceColor(target) != us) {
          count = pushMove(outPtr, count, packMove(sq, toSq, piece, target, 0, FLAG_NONE));
        }
        break;
      }
    }
  }

  if (diag) {
    // NE
    for (let r = rank + 1, f = file + 1; r < 8 && f < 8; r++, f++) {
      const toSq = (r << 3) | f;
      const target = getPieceAt(toSq);
      if (target == EMPTY) {
        count = pushMove(outPtr, count, packMove(sq, toSq, piece, EMPTY, 0, FLAG_NONE));
      } else {
        if (pieceColor(target) != us) {
          count = pushMove(outPtr, count, packMove(sq, toSq, piece, target, 0, FLAG_NONE));
        }
        break;
      }
    }
    // NW
    for (let r = rank + 1, f = file - 1; r < 8 && f >= 0; r++, f--) {
      const toSq = (r << 3) | f;
      const target = getPieceAt(toSq);
      if (target == EMPTY) {
        count = pushMove(outPtr, count, packMove(sq, toSq, piece, EMPTY, 0, FLAG_NONE));
      } else {
        if (pieceColor(target) != us) {
          count = pushMove(outPtr, count, packMove(sq, toSq, piece, target, 0, FLAG_NONE));
        }
        break;
      }
    }
    // SE
    for (let r = rank - 1, f = file + 1; r >= 0 && f < 8; r--, f++) {
      const toSq = (r << 3) | f;
      const target = getPieceAt(toSq);
      if (target == EMPTY) {
        count = pushMove(outPtr, count, packMove(sq, toSq, piece, EMPTY, 0, FLAG_NONE));
      } else {
        if (pieceColor(target) != us) {
          count = pushMove(outPtr, count, packMove(sq, toSq, piece, target, 0, FLAG_NONE));
        }
        break;
      }
    }
    // SW
    for (let r = rank - 1, f = file - 1; r >= 0 && f >= 0; r--, f--) {
      const toSq = (r << 3) | f;
      const target = getPieceAt(toSq);
      if (target == EMPTY) {
        count = pushMove(outPtr, count, packMove(sq, toSq, piece, EMPTY, 0, FLAG_NONE));
      } else {
        if (pieceColor(target) != us) {
          count = pushMove(outPtr, count, packMove(sq, toSq, piece, target, 0, FLAG_NONE));
        }
        break;
      }
    }
  }

  return count;
}

export function generateLegalMovesAt(ply: i32, outPtr: usize): i32 {
  const pseudoPtr = moveStackPtr + ((ply as usize) * (MAX_MOVES_PER_PLY as usize) * 4);
  const pseudoCount = generatePseudoLegalMoves(pseudoPtr);
  const us = turn;
  let legal: i32 = 0;

  for (let i: i32 = 0; i < pseudoCount; i++) {
    const m = load<u32>(pseudoPtr + ((i as usize) << 2));
    makeMove(m);
    if (!isSideInCheck(us)) {
      store<u32>(outPtr + ((legal as usize) << 2), m);
      legal++;
    }
    unmakeMove();
  }

  return legal;
}

export function refreshCurrentLegalMoves(): i32 {
  legalMoveCount = generateLegalMovesAt(0, legalMovesPtr);
  return legalMoveCount;
}

export function computeAttackMap(): void {
  for (let sq: i32 = 0; sq < 64; sq++) {
    let flags: u8 = 0;
    if (isSquareAttacked(sq, COLOR_WHITE)) flags |= 1;
    if (isSquareAttacked(sq, COLOR_BLACK)) flags |= 2;
    store<u8>(attackMapPtr + (sq as usize), flags);
  }
}
