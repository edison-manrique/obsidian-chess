// Shared constants and bit-packed move helpers (zero-alloc)

export const EMPTY: u8 = 0;

export const PIECE_PAWN: u8 = 1;
export const PIECE_KNIGHT: u8 = 2;
export const PIECE_BISHOP: u8 = 3;
export const PIECE_ROOK: u8 = 4;
export const PIECE_QUEEN: u8 = 5;
export const PIECE_KING: u8 = 6;

export const COLOR_WHITE: u8 = 0;
export const COLOR_BLACK: u8 = 1;
export const BLACK_BIT: u8 = 8;

// Castling flags
export const CASTLE_WK: u8 = 1;
export const CASTLE_WQ: u8 = 2;
export const CASTLE_BK: u8 = 4;
export const CASTLE_BQ: u8 = 8;

// Move flags (bits 23..26 of packed u32 move)
export const FLAG_NONE: u32 = 0;
export const FLAG_DOUBLE_PUSH: u32 = 1;
export const FLAG_EN_PASSANT: u32 = 2;
export const FLAG_CASTLE_KING: u32 = 4;
export const FLAG_CASTLE_QUEEN: u32 = 8;

// Game status codes
export const STATUS_PLAYING: i32 = 0;
export const STATUS_CHECKMATE_WHITE_WIN: i32 = 1;
export const STATUS_CHECKMATE_BLACK_WIN: i32 = 2;
export const STATUS_STALEMATE: i32 = 3;
export const STATUS_DRAW_FIFTY_MOVE: i32 = 4;
export const STATUS_DRAW_REPETITION: i32 = 5;
export const STATUS_DRAW_INSUFFICIENT: i32 = 6;

export const MAX_MOVES_PER_PLY: i32 = 256;
export const MAX_PLY_DEPTH: i32 = 64;
export const MAX_GAME_PLIES: i32 = 1024;
export const NO_SQUARE: i32 = -1;

// Memory buffer sizes
export const IO_IN_SIZE: usize = 256;
export const IO_OUT_SIZE: usize = 512;

@inline
export function makePiece(color: u8, pieceType: u8): u8 {
  return (color == COLOR_BLACK ? BLACK_BIT : 0) | pieceType;
}

@inline
export function pieceType(piece: u8): u8 {
  return piece & 7;
}

@inline
export function pieceColor(piece: u8): u8 {
  return (piece >> 3) & 1;
}

@inline
export function packMove(
  fromSq: i32,
  toSq: i32,
  movedPiece: u8,
  capturedPiece: u8,
  promoType: u8,
  flags: u32
): u32 {
  return (
    ((fromSq as u32) & 63) |
    (((toSq as u32) & 63) << 6) |
    (((movedPiece as u32) & 15) << 12) |
    (((capturedPiece as u32) & 15) << 16) |
    (((promoType as u32) & 7) << 20) |
    ((flags & 15) << 23)
  );
}

@inline
export function moveFrom(m: u32): i32 {
  return (m & 63) as i32;
}

@inline
export function moveTo(m: u32): i32 {
  return ((m >> 6) & 63) as i32;
}

@inline
export function moveMoved(m: u32): u8 {
  return ((m >> 12) & 15) as u8;
}

@inline
export function moveCaptured(m: u32): u8 {
  return ((m >> 16) & 15) as u8;
}

@inline
export function movePromo(m: u32): u8 {
  return ((m >> 20) & 7) as u8;
}

@inline
export function moveFlags(m: u32): u32 {
  return (m >> 23) & 15;
}
