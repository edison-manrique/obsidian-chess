import { makeMove, turn, unmakeMove } from './board';
import {
  generatePseudoLegalMoves,
  isSideInCheck,
  legalMoveCount,
  legalMovesPtr,
  moveStackPtr,
} from './movegen';
import {
  EMPTY,
  FLAG_CASTLE_KING,
  FLAG_CASTLE_QUEEN,
  MAX_MOVES_PER_PLY,
  PIECE_BISHOP,
  PIECE_KING,
  PIECE_KNIGHT,
  PIECE_PAWN,
  PIECE_QUEEN,
  PIECE_ROOK,
  moveCaptured,
  moveFlags,
  moveFrom,
  moveMoved,
  movePromo,
  moveTo,
  pieceType,
} from './types';

function promoCharUpper(pt: u8): u8 {
  if (pt == PIECE_KNIGHT) return 78; // N
  if (pt == PIECE_BISHOP) return 66; // B
  if (pt == PIECE_ROOK) return 82;   // R
  return 81; // Q
}

function promoCharLower(pt: u8): u8 {
  if (pt == PIECE_KNIGHT) return 110; // n
  if (pt == PIECE_BISHOP) return 98;  // b
  if (pt == PIECE_ROOK) return 114;   // r
  return 113; // q
}

function pieceLetterUpper(pt: u8): u8 {
  if (pt == PIECE_KNIGHT) return 78; // N
  if (pt == PIECE_BISHOP) return 66; // B
  if (pt == PIECE_ROOK) return 82;   // R
  if (pt == PIECE_QUEEN) return 81;  // Q
  if (pt == PIECE_KING) return 75;   // K
  return 0;
}

function hasAnyLegalMoveAtPly1(): bool {
  const pseudoPtr = moveStackPtr + ((1 as usize) * (MAX_MOVES_PER_PLY as usize) * 4);
  const count = generatePseudoLegalMoves(pseudoPtr);
  const us = turn;
  for (let i: i32 = 0; i < count; i++) {
    const m = load<u32>(pseudoPtr + ((i as usize) << 2));
    makeMove(m);
    const ok = !isSideInCheck(us);
    unmakeMove();
    if (ok) return true;
  }
  return false;
}

export function writeMoveUCI(m: u32, outPtr: usize): i32 {
  const fromSq = moveFrom(m);
  const toSq = moveTo(m);
  const promo = movePromo(m);

  store<u8>(outPtr + 0, (97 + (fromSq & 7)) as u8);
  store<u8>(outPtr + 1, (49 + (fromSq >> 3)) as u8);
  store<u8>(outPtr + 2, (97 + (toSq & 7)) as u8);
  store<u8>(outPtr + 3, (49 + (toSq >> 3)) as u8);

  if (promo != 0) {
    store<u8>(outPtr + 4, promoCharLower(promo));
    return 5;
  }
  return 4;
}

export function writeMoveSAN(m: u32, outPtr: usize): i32 {
  const flags = moveFlags(m);
  let pos: i32 = 0;

  if ((flags & FLAG_CASTLE_KING) != 0) {
    store<u8>(outPtr + 0, 79); // O
    store<u8>(outPtr + 1, 45); // -
    store<u8>(outPtr + 2, 79); // O
    pos = 3;
  } else if ((flags & FLAG_CASTLE_QUEEN) != 0) {
    store<u8>(outPtr + 0, 79);
    store<u8>(outPtr + 1, 45);
    store<u8>(outPtr + 2, 79);
    store<u8>(outPtr + 3, 45);
    store<u8>(outPtr + 4, 79);
    pos = 5;
  } else {
    const fromSq = moveFrom(m);
    const toSq = moveTo(m);
    const fromFile = fromSq & 7;
    const fromRank = fromSq >> 3;
    const moved = moveMoved(m);
    const pt = pieceType(moved);
    const captured = moveCaptured(m);
    const promo = movePromo(m);

    if (pt == PIECE_PAWN) {
      if (captured != EMPTY) {
        store<u8>(outPtr + (pos as usize), (97 + fromFile) as u8);
        pos++;
        store<u8>(outPtr + (pos as usize), 120); // x
        pos++;
      }
    } else {
      store<u8>(outPtr + (pos as usize), pieceLetterUpper(pt));
      pos++;

      // Disambiguation against other legal moves of the same piece type to the same square
      let sameTarget: bool = false;
      let sameFile: bool = false;
      let sameRank: bool = false;
      for (let i: i32 = 0; i < legalMoveCount; i++) {
        const other = load<u32>(legalMovesPtr + ((i as usize) << 2));
        if (other == m) continue;
        if (moveTo(other) == toSq && moveMoved(other) == moved) {
          const oFrom = moveFrom(other);
          if (oFrom != fromSq) {
            sameTarget = true;
            if ((oFrom & 7) == fromFile) sameFile = true;
            if ((oFrom >> 3) == fromRank) sameRank = true;
          }
        }
      }

      if (sameTarget) {
        if (!sameFile) {
          store<u8>(outPtr + (pos as usize), (97 + fromFile) as u8);
          pos++;
        } else if (!sameRank) {
          store<u8>(outPtr + (pos as usize), (49 + fromRank) as u8);
          pos++;
        } else {
          store<u8>(outPtr + (pos as usize), (97 + fromFile) as u8);
          pos++;
          store<u8>(outPtr + (pos as usize), (49 + fromRank) as u8);
          pos++;
        }
      }

      if (captured != EMPTY) {
        store<u8>(outPtr + (pos as usize), 120); // x
        pos++;
      }
    }

    // Destination square
    store<u8>(outPtr + (pos as usize), (97 + (toSq & 7)) as u8);
    pos++;
    store<u8>(outPtr + (pos as usize), (49 + (toSq >> 3)) as u8);
    pos++;

    // Promotion
    if (promo != 0) {
      store<u8>(outPtr + (pos as usize), 61); // =
      pos++;
      store<u8>(outPtr + (pos as usize), promoCharUpper(promo));
      pos++;
    }
  }

  // Check / Checkmate suffix
  makeMove(m);
  const inCheck = isSideInCheck(turn);
  if (inCheck) {
    const hasReply = hasAnyLegalMoveAtPly1();
    store<u8>(outPtr + (pos as usize), hasReply ? 43 : 35); // '+' or '#'
    pos++;
  }
  unmakeMove();

  return pos;
}

export function findLegalMoveIndexByUCI(inPtr: usize, len: i32): i32 {
  if (len < 4) return -1;
  const f1 = load<u8>(inPtr + 0);
  const r1 = load<u8>(inPtr + 1);
  const f2 = load<u8>(inPtr + 2);
  const r2 = load<u8>(inPtr + 3);
  if (f1 < 97 || f1 > 104 || f2 < 97 || f2 > 104) return -1;
  if (r1 < 49 || r1 > 56 || r2 < 49 || r2 > 56) return -1;

  const fromSq = (((r1 - 49) as i32) << 3) | ((f1 - 97) as i32);
  const toSq = (((r2 - 49) as i32) << 3) | ((f2 - 97) as i32);

  let reqPromo: u8 = 0;
  if (len >= 5) {
    const pCh = load<u8>(inPtr + 4);
    if (pCh == 113 || pCh == 81) reqPromo = PIECE_QUEEN;
    else if (pCh == 114 || pCh == 82) reqPromo = PIECE_ROOK;
    else if (pCh == 98 || pCh == 66) reqPromo = PIECE_BISHOP;
    else if (pCh == 110 || pCh == 78) reqPromo = PIECE_KNIGHT;
  }

  for (let i: i32 = 0; i < legalMoveCount; i++) {
    const m = load<u32>(legalMovesPtr + ((i as usize) << 2));
    if (moveFrom(m) == fromSq && moveTo(m) == toSq && movePromo(m) == reqPromo) {
      return i;
    }
  }
  return -1;
}
