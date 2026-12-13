import { arenaAlloc } from './arena';
import {
  BLACK_BIT,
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
  IO_IN_SIZE,
  IO_OUT_SIZE,
  MAX_GAME_PLIES,
  NO_SQUARE,
  PIECE_BISHOP,
  PIECE_KING,
  PIECE_KNIGHT,
  PIECE_PAWN,
  PIECE_QUEEN,
  PIECE_ROOK,
  makePiece,
  moveCaptured,
  moveFlags,
  moveFrom,
  moveMoved,
  movePromo,
  moveTo,
  pieceColor,
  pieceType,
} from './types';
import {
  getZobristCastleKey,
  getZobristEpKey,
  getZobristPieceKey,
  getZobristSideKey,
} from './zobrist';

// Linear memory buffer pointers allocated once at init
export let ioInPtr: usize = 0;
export let ioOutPtr: usize = 0;
export let boardPtr: usize = 0;
export let bbPiecesPtr: usize = 0;
export let castlingMaskPtr: usize = 0;
export let historyPtr: usize = 0;
export let hashHistoryPtr: usize = 0;
export let attackMapPtr: usize = 0;

// Active game state
export let turn: u8 = COLOR_WHITE;
export let castling: u8 = 0;
export let epSq: i32 = NO_SQUARE;
export let halfmoveClock: i32 = 0;
export let fullmoveNumber: i32 = 1;
export let plyCount: i32 = 0;
export let kingSqW: i32 = 4;
export let kingSqB: i32 = 60;
export let currentHash: u64 = 0;

export let bbWhite: u64 = 0;
export let bbBlack: u64 = 0;
export let bbAll: u64 = 0;

const UNDO_STRIDE: usize = 24;

export function initBoardMemory(): void {
  ioInPtr = arenaAlloc(IO_IN_SIZE, 8);
  ioOutPtr = arenaAlloc(IO_OUT_SIZE, 8);
  boardPtr = arenaAlloc(64, 8);
  bbPiecesPtr = arenaAlloc(16 * 8, 8);
  castlingMaskPtr = arenaAlloc(64, 8);
  historyPtr = arenaAlloc((MAX_GAME_PLIES as usize) * UNDO_STRIDE, 8);
  hashHistoryPtr = arenaAlloc((MAX_GAME_PLIES as usize) * 8, 8);
  attackMapPtr = arenaAlloc(64, 8);

  for (let sq: usize = 0; sq < 64; sq++) {
    store<u8>(castlingMaskPtr + sq, 0x0f);
  }
  store<u8>(castlingMaskPtr + 0, 0x0f & ~CASTLE_WQ);
  store<u8>(castlingMaskPtr + 4, 0x0f & ~(CASTLE_WK | CASTLE_WQ));
  store<u8>(castlingMaskPtr + 7, 0x0f & ~CASTLE_WK);
  store<u8>(castlingMaskPtr + 56, 0x0f & ~CASTLE_BQ);
  store<u8>(castlingMaskPtr + 60, 0x0f & ~(CASTLE_BK | CASTLE_BQ));
  store<u8>(castlingMaskPtr + 63, 0x0f & ~CASTLE_BK);
}

@inline
export function getPieceAt(sq: i32): u8 {
  return load<u8>(boardPtr + (sq as usize));
}

@inline
export function getPieceBitboard(piece: u8): u64 {
  return load<u64>(bbPiecesPtr + ((piece as usize) << 3));
}

@inline
function setPieceBitboard(piece: u8, bb: u64): void {
  store<u64>(bbPiecesPtr + ((piece as usize) << 3), bb);
}

@inline
export function putPiece(sq: i32, piece: u8): void {
  const bit: u64 = (1 as u64) << (sq as u64);
  store<u8>(boardPtr + (sq as usize), piece);
  setPieceBitboard(piece, getPieceBitboard(piece) | bit);
  bbAll |= bit;
  if ((piece & BLACK_BIT) == 0) {
    bbWhite |= bit;
  } else {
    bbBlack |= bit;
  }
  if (piece == makePiece(COLOR_WHITE, PIECE_KING)) kingSqW = sq;
  else if (piece == makePiece(COLOR_BLACK, PIECE_KING)) kingSqB = sq;
  currentHash ^= getZobristPieceKey(piece, sq);
}

@inline
export function removePiece(sq: i32): u8 {
  const piece: u8 = load<u8>(boardPtr + (sq as usize));
  if (piece == EMPTY) return EMPTY;
  const invBit: u64 = ~((1 as u64) << (sq as u64));
  store<u8>(boardPtr + (sq as usize), EMPTY);
  setPieceBitboard(piece, getPieceBitboard(piece) & invBit);
  bbAll &= invBit;
  if ((piece & BLACK_BIT) == 0) {
    bbWhite &= invBit;
  } else {
    bbBlack &= invBit;
  }
  currentHash ^= getZobristPieceKey(piece, sq);
  return piece;
}

export function clearBoardState(): void {
  memory.fill(boardPtr, 0, 64);
  memory.fill(bbPiecesPtr, 0, 16 * 8);
  bbWhite = 0;
  bbBlack = 0;
  bbAll = 0;
  turn = COLOR_WHITE;
  castling = 0;
  epSq = NO_SQUARE;
  halfmoveClock = 0;
  fullmoveNumber = 1;
  plyCount = 0;
  kingSqW = 4;
  kingSqB = 60;
  currentHash = 0;
}

function charToPiece(ch: u8): u8 {
  if (ch == 80) return makePiece(COLOR_WHITE, PIECE_PAWN);   // P
  if (ch == 78) return makePiece(COLOR_WHITE, PIECE_KNIGHT); // N
  if (ch == 66) return makePiece(COLOR_WHITE, PIECE_BISHOP); // B
  if (ch == 82) return makePiece(COLOR_WHITE, PIECE_ROOK);   // R
  if (ch == 81) return makePiece(COLOR_WHITE, PIECE_QUEEN);  // Q
  if (ch == 75) return makePiece(COLOR_WHITE, PIECE_KING);   // K
  if (ch == 112) return makePiece(COLOR_BLACK, PIECE_PAWN);   // p
  if (ch == 110) return makePiece(COLOR_BLACK, PIECE_KNIGHT); // n
  if (ch == 98) return makePiece(COLOR_BLACK, PIECE_BISHOP);  // b
  if (ch == 114) return makePiece(COLOR_BLACK, PIECE_ROOK);   // r
  if (ch == 113) return makePiece(COLOR_BLACK, PIECE_QUEEN);  // q
  if (ch == 107) return makePiece(COLOR_BLACK, PIECE_KING);   // k
  return EMPTY;
}

function pieceToChar(piece: u8): u8 {
  const pt = pieceType(piece);
  const isBlack = (piece & BLACK_BIT) != 0;
  let ch: u8 = 32;
  if (pt == PIECE_PAWN) ch = 80;
  else if (pt == PIECE_KNIGHT) ch = 78;
  else if (pt == PIECE_BISHOP) ch = 66;
  else if (pt == PIECE_ROOK) ch = 82;
  else if (pt == PIECE_QUEEN) ch = 81;
  else if (pt == PIECE_KING) ch = 75;
  return isBlack ? ch + 32 : ch;
}

export function loadFENFromPtr(ptr: usize, len: i32): i32 {
  if (len <= 0 || len >= (IO_IN_SIZE as i32)) return 0;
  clearBoardState();

  let i: i32 = 0;
  let rank: i32 = 7;
  let file: i32 = 0;

  // 1. Piece placement
  while (i < len) {
    const ch = load<u8>(ptr + (i as usize));
    i++;
    if (ch == 32) break; // space
    if (ch == 47) {
      // '/'
      if (file != 8 || rank <= 0) return 0;
      rank--;
      file = 0;
      continue;
    }
    if (ch >= 49 && ch <= 56) {
      // '1'..'8'
      file += (ch - 48) as i32;
      if (file > 8) return 0;
    } else {
      const p = charToPiece(ch);
      if (p == EMPTY || file >= 8) return 0;
      putPiece((rank << 3) | file, p);
      file++;
    }
  }
  if (rank != 0 || file != 8) return 0;

  // 2. Active color
  if (i >= len) return 0;
  const sideCh = load<u8>(ptr + (i as usize));
  i++;
  if (sideCh == 119) {
    turn = COLOR_WHITE;
  } else if (sideCh == 98) {
    turn = COLOR_BLACK;
    currentHash ^= getZobristSideKey();
  } else {
    return 0;
  }

  if (i < len && load<u8>(ptr + (i as usize)) == 32) i++;
  else return 0;

  // 3. Castling availability
  if (i >= len) return 0;
  if (load<u8>(ptr + (i as usize)) == 45) {
    i++;
  } else {
    while (i < len) {
      const ch = load<u8>(ptr + (i as usize));
      if (ch == 32) break;
      if (ch == 75) castling |= CASTLE_WK;
      else if (ch == 81) castling |= CASTLE_WQ;
      else if (ch == 107) castling |= CASTLE_BK;
      else if (ch == 113) castling |= CASTLE_BQ;
      else return 0;
      i++;
    }
  }
  currentHash ^= getZobristCastleKey(castling);

  if (i < len && load<u8>(ptr + (i as usize)) == 32) i++;
  else return 0;

  // 4. En passant target square
  if (i >= len) return 0;
  if (load<u8>(ptr + (i as usize)) == 45) {
    epSq = NO_SQUARE;
    i++;
  } else {
    if (i + 1 >= len) return 0;
    const fCh = load<u8>(ptr + (i as usize));
    const rCh = load<u8>(ptr + ((i + 1) as usize));
    if (fCh < 97 || fCh > 104 || rCh < 49 || rCh > 56) return 0;
    epSq = (((rCh - 49) as i32) << 3) | ((fCh - 97) as i32);
    currentHash ^= getZobristEpKey(epSq & 7);
    i += 2;
  }

  // 5. Halfmove clock (optional in relaxed FEN, default 0)
  while (i < len && load<u8>(ptr + (i as usize)) == 32) i++;
  if (i < len) {
    let hm: i32 = 0;
    while (i < len) {
      const ch = load<u8>(ptr + (i as usize));
      if (ch == 32) break;
      if (ch < 48 || ch > 57) return 0;
      hm = hm * 10 + ((ch - 48) as i32);
      i++;
    }
    halfmoveClock = hm;
  }

  // 6. Fullmove number (optional, default 1)
  while (i < len && load<u8>(ptr + (i as usize)) == 32) i++;
  if (i < len) {
    let fm: i32 = 0;
    while (i < len) {
      const ch = load<u8>(ptr + (i as usize));
      if (ch == 32) break;
      if (ch < 48 || ch > 57) return 0;
      fm = fm * 10 + ((ch - 48) as i32);
      i++;
    }
    fullmoveNumber = fm > 0 ? fm : 1;
  }

  // Verify kings exist
  if (
    getPieceBitboard(makePiece(COLOR_WHITE, PIECE_KING)) == 0 ||
    getPieceBitboard(makePiece(COLOR_BLACK, PIECE_KING)) == 0
  ) {
    return 0;
  }

  store<u64>(hashHistoryPtr, currentHash);
  return 1;
}

export function resetToStartPos(): void {
  clearBoardState();
  // White back rank
  putPiece(0, makePiece(COLOR_WHITE, PIECE_ROOK));
  putPiece(1, makePiece(COLOR_WHITE, PIECE_KNIGHT));
  putPiece(2, makePiece(COLOR_WHITE, PIECE_BISHOP));
  putPiece(3, makePiece(COLOR_WHITE, PIECE_QUEEN));
  putPiece(4, makePiece(COLOR_WHITE, PIECE_KING));
  putPiece(5, makePiece(COLOR_WHITE, PIECE_BISHOP));
  putPiece(6, makePiece(COLOR_WHITE, PIECE_KNIGHT));
  putPiece(7, makePiece(COLOR_WHITE, PIECE_ROOK));
  for (let f: i32 = 0; f < 8; f++) {
    putPiece(8 + f, makePiece(COLOR_WHITE, PIECE_PAWN));
    putPiece(48 + f, makePiece(COLOR_BLACK, PIECE_PAWN));
  }
  // Black back rank
  putPiece(56, makePiece(COLOR_BLACK, PIECE_ROOK));
  putPiece(57, makePiece(COLOR_BLACK, PIECE_KNIGHT));
  putPiece(58, makePiece(COLOR_BLACK, PIECE_BISHOP));
  putPiece(59, makePiece(COLOR_BLACK, PIECE_QUEEN));
  putPiece(60, makePiece(COLOR_BLACK, PIECE_KING));
  putPiece(61, makePiece(COLOR_BLACK, PIECE_BISHOP));
  putPiece(62, makePiece(COLOR_BLACK, PIECE_KNIGHT));
  putPiece(63, makePiece(COLOR_BLACK, PIECE_ROOK));

  turn = COLOR_WHITE;
  castling = CASTLE_WK | CASTLE_WQ | CASTLE_BK | CASTLE_BQ;
  epSq = NO_SQUARE;
  halfmoveClock = 0;
  fullmoveNumber = 1;
  plyCount = 0;
  currentHash ^= getZobristCastleKey(castling);
  store<u64>(hashHistoryPtr, currentHash);
}

@inline
function writeInt(ptr: usize, pos: i32, val: i32): i32 {
  if (val == 0) {
    store<u8>(ptr + (pos as usize), 48);
    return pos + 1;
  }
  let v = val;
  let digits: i32 = 0;
  let tmp = v;
  while (tmp > 0) {
    tmp = (tmp / 10) as i32;
    digits++;
  }
  let idx = pos + digits - 1;
  while (v > 0) {
    store<u8>(ptr + (idx as usize), (48 + (v % 10)) as u8);
    v = (v / 10) as i32;
    idx--;
  }
  return pos + digits;
}

export function writeFENToPtr(ptr: usize): i32 {
  let pos: i32 = 0;
  for (let r: i32 = 7; r >= 0; r--) {
    let emptyRun: i32 = 0;
    for (let f: i32 = 0; f < 8; f++) {
      const p = getPieceAt((r << 3) | f);
      if (p == EMPTY) {
        emptyRun++;
      } else {
        if (emptyRun > 0) {
          store<u8>(ptr + (pos as usize), (48 + emptyRun) as u8);
          pos++;
          emptyRun = 0;
        }
        store<u8>(ptr + (pos as usize), pieceToChar(p));
        pos++;
      }
    }
    if (emptyRun > 0) {
      store<u8>(ptr + (pos as usize), (48 + emptyRun) as u8);
      pos++;
    }
    if (r > 0) {
      store<u8>(ptr + (pos as usize), 47); // '/'
      pos++;
    }
  }

  store<u8>(ptr + (pos as usize), 32);
  pos++;
  store<u8>(ptr + (pos as usize), turn == COLOR_WHITE ? 119 : 98);
  pos++;
  store<u8>(ptr + (pos as usize), 32);
  pos++;

  if (castling == 0) {
    store<u8>(ptr + (pos as usize), 45);
    pos++;
  } else {
    if ((castling & CASTLE_WK) != 0) {
      store<u8>(ptr + (pos as usize), 75);
      pos++;
    }
    if ((castling & CASTLE_WQ) != 0) {
      store<u8>(ptr + (pos as usize), 81);
      pos++;
    }
    if ((castling & CASTLE_BK) != 0) {
      store<u8>(ptr + (pos as usize), 107);
      pos++;
    }
    if ((castling & CASTLE_BQ) != 0) {
      store<u8>(ptr + (pos as usize), 113);
      pos++;
    }
  }

  store<u8>(ptr + (pos as usize), 32);
  pos++;

  if (epSq == NO_SQUARE) {
    store<u8>(ptr + (pos as usize), 45);
    pos++;
  } else {
    store<u8>(ptr + (pos as usize), (97 + (epSq & 7)) as u8);
    pos++;
    store<u8>(ptr + (pos as usize), (49 + (epSq >> 3)) as u8);
    pos++;
  }

  store<u8>(ptr + (pos as usize), 32);
  pos++;
  pos = writeInt(ptr, pos, halfmoveClock);
  store<u8>(ptr + (pos as usize), 32);
  pos++;
  pos = writeInt(ptr, pos, fullmoveNumber);
  return pos;
}

export function makeMove(m: u32): void {
  if (plyCount >= MAX_GAME_PLIES - 1) return;

  // Save undo state
  const uPtr: usize = historyPtr + ((plyCount as usize) * UNDO_STRIDE);
  store<u64>(uPtr, currentHash);
  store<u32>(uPtr + 8, m);
  store<u16>(uPtr + 12, halfmoveClock as u16);
  store<u16>(uPtr + 14, fullmoveNumber as u16);
  store<u8>(uPtr + 16, castling);
  store<i8>(uPtr + 17, epSq as i8);

  const fromSq = moveFrom(m);
  const toSq = moveTo(m);
  const moved = moveMoved(m);
  const captured = moveCaptured(m);
  const promo = movePromo(m);
  const flags = moveFlags(m);
  const us = turn;

  // Remove old ep and castling from hash
  if (epSq != NO_SQUARE) {
    currentHash ^= getZobristEpKey(epSq & 7);
  }
  currentHash ^= getZobristCastleKey(castling);

  // Move piece
  removePiece(fromSq);
  if ((flags & FLAG_EN_PASSANT) != 0) {
    const capSq = us == COLOR_WHITE ? toSq - 8 : toSq + 8;
    removePiece(capSq);
  } else if (captured != EMPTY) {
    removePiece(toSq);
  }

  const placedPiece = promo != 0 ? makePiece(us, promo) : moved;
  putPiece(toSq, placedPiece);

  // Handle castling rook movement
  if ((flags & FLAG_CASTLE_KING) != 0) {
    const rFrom = us == COLOR_WHITE ? 7 : 63;
    const rTo = us == COLOR_WHITE ? 5 : 61;
    const rook = removePiece(rFrom);
    putPiece(rTo, rook);
  } else if ((flags & FLAG_CASTLE_QUEEN) != 0) {
    const rFrom = us == COLOR_WHITE ? 0 : 56;
    const rTo = us == COLOR_WHITE ? 3 : 59;
    const rook = removePiece(rFrom);
    putPiece(rTo, rook);
  }

  // Update castling rights
  castling &= load<u8>(castlingMaskPtr + (fromSq as usize));
  castling &= load<u8>(castlingMaskPtr + (toSq as usize));
  currentHash ^= getZobristCastleKey(castling);

  // Update ep square
  if ((flags & FLAG_DOUBLE_PUSH) != 0) {
    epSq = us == COLOR_WHITE ? fromSq + 8 : fromSq - 8;
    currentHash ^= getZobristEpKey(epSq & 7);
  } else {
    epSq = NO_SQUARE;
  }

  // Update halfmove & fullmove
  if (pieceType(moved) == PIECE_PAWN || captured != EMPTY || (flags & FLAG_EN_PASSANT) != 0) {
    halfmoveClock = 0;
  } else {
    halfmoveClock++;
  }
  if (us == COLOR_BLACK) {
    fullmoveNumber++;
  }

  turn = us ^ 1;
  currentHash ^= getZobristSideKey();
  plyCount++;
  store<u64>(hashHistoryPtr + ((plyCount as usize) << 3), currentHash);
}

export function unmakeMove(): i32 {
  if (plyCount <= 0) return 0;
  plyCount--;
  const uPtr: usize = historyPtr + ((plyCount as usize) * UNDO_STRIDE);

  const prevHash = load<u64>(uPtr);
  const m = load<u32>(uPtr + 8);
  halfmoveClock = load<u16>(uPtr + 12) as i32;
  fullmoveNumber = load<u16>(uPtr + 14) as i32;
  castling = load<u8>(uPtr + 16);
  epSq = load<i8>(uPtr + 17) as i32;

  turn ^= 1;
  const us = turn;
  const fromSq = moveFrom(m);
  const toSq = moveTo(m);
  const moved = moveMoved(m);
  const captured = moveCaptured(m);
  const flags = moveFlags(m);

  // Undo castling rook movement
  if ((flags & FLAG_CASTLE_KING) != 0) {
    const rFrom = us == COLOR_WHITE ? 7 : 63;
    const rTo = us == COLOR_WHITE ? 5 : 61;
    const rook = removePiece(rTo);
    putPiece(rFrom, rook);
  } else if ((flags & FLAG_CASTLE_QUEEN) != 0) {
    const rFrom = us == COLOR_WHITE ? 0 : 56;
    const rTo = us == COLOR_WHITE ? 3 : 59;
    const rook = removePiece(rTo);
    putPiece(rFrom, rook);
  }

  removePiece(toSq);
  putPiece(fromSq, moved);

  if ((flags & FLAG_EN_PASSANT) != 0) {
    const capSq = us == COLOR_WHITE ? toSq - 8 : toSq + 8;
    putPiece(capSq, captured);
  } else if (captured != EMPTY) {
    putPiece(toSq, captured);
  }

  currentHash = prevHash;
  return 1;
}

export function isThreefoldRepetition(): bool {
  if (halfmoveClock < 4) return false;
  let count: i32 = 1;
  const start = plyCount - halfmoveClock;
  const minIdx = start > 0 ? start : 0;
  for (let i: i32 = plyCount - 2; i >= minIdx; i -= 2) {
    if (load<u64>(hashHistoryPtr + ((i as usize) << 3)) == currentHash) {
      count++;
      if (count >= 3) return true;
    }
  }
  return false;
}

export function isInsufficientMaterial(): bool {
  const wp = getPieceBitboard(makePiece(COLOR_WHITE, PIECE_PAWN));
  const bp = getPieceBitboard(makePiece(COLOR_BLACK, PIECE_PAWN));
  if ((wp | bp) != 0) return false;

  const wr = getPieceBitboard(makePiece(COLOR_WHITE, PIECE_ROOK));
  const br = getPieceBitboard(makePiece(COLOR_BLACK, PIECE_ROOK));
  const wq = getPieceBitboard(makePiece(COLOR_WHITE, PIECE_QUEEN));
  const bq = getPieceBitboard(makePiece(COLOR_BLACK, PIECE_QUEEN));
  if ((wr | br | wq | bq) != 0) return false;

  const wn = getPieceBitboard(makePiece(COLOR_WHITE, PIECE_KNIGHT));
  const bn = getPieceBitboard(makePiece(COLOR_BLACK, PIECE_KNIGHT));
  const wb = getPieceBitboard(makePiece(COLOR_WHITE, PIECE_BISHOP));
  const bb = getPieceBitboard(makePiece(COLOR_BLACK, PIECE_BISHOP));

  const minorCount = popcnt(wn | bn | wb | bb);
  if (minorCount <= 1) return true;

  // K+B vs K+B with same-colored bishops
  if ((wn | bn) == 0 && popcnt(wb) == 1 && popcnt(bb) == 1) {
    const LIGHT_SQUARES: u64 = 0x55AA55AA55AA55AA;
    const wbLight = (wb & LIGHT_SQUARES) != 0;
    const bbLight = (bb & LIGHT_SQUARES) != 0;
    return wbLight == bbLight;
  }

  return false;
}

export function getMaterialScore(): i32 {
  const wp = popcnt(getPieceBitboard(makePiece(COLOR_WHITE, PIECE_PAWN))) as i32;
  const wn = popcnt(getPieceBitboard(makePiece(COLOR_WHITE, PIECE_KNIGHT))) as i32;
  const wb = popcnt(getPieceBitboard(makePiece(COLOR_WHITE, PIECE_BISHOP))) as i32;
  const wr = popcnt(getPieceBitboard(makePiece(COLOR_WHITE, PIECE_ROOK))) as i32;
  const wq = popcnt(getPieceBitboard(makePiece(COLOR_WHITE, PIECE_QUEEN))) as i32;

  const bp = popcnt(getPieceBitboard(makePiece(COLOR_BLACK, PIECE_PAWN))) as i32;
  const bn = popcnt(getPieceBitboard(makePiece(COLOR_BLACK, PIECE_KNIGHT))) as i32;
  const bb = popcnt(getPieceBitboard(makePiece(COLOR_BLACK, PIECE_BISHOP))) as i32;
  const br = popcnt(getPieceBitboard(makePiece(COLOR_BLACK, PIECE_ROOK))) as i32;
  const bq = popcnt(getPieceBitboard(makePiece(COLOR_BLACK, PIECE_QUEEN))) as i32;

  return (
    (wp - bp) * 1 +
    (wn - bn) * 3 +
    (wb - bb) * 3 +
    (wr - br) * 5 +
    (wq - bq) * 9
  );
}
