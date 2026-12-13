import { arenaAlloc } from './arena';

// Zobrist tables stored in arena memory:
// - Piece keys: 16 * 64 * 8 bytes = 8192 bytes
// - Castling keys: 16 * 8 bytes = 128 bytes
// - EP file keys: 8 * 8 bytes = 64 bytes
// - Side to move key: 1 * 8 bytes

let zobristPiecePtr: usize = 0;
let zobristCastlePtr: usize = 0;
let zobristEpPtr: usize = 0;
let zobristSideKey: u64 = 0;

let prngState: u64 = 0x9E3779B97F4A7C15;

@inline
function nextRand64(): u64 {
  let z: u64 = (prngState += 0x9E3779B97F4A7C15);
  z = (z ^ (z >> 30)) * 0xBF58476D1CE4E5B9;
  z = (z ^ (z >> 27)) * 0x94D049BB133111EB;
  return z ^ (z >> 31);
}

export function initZobristTables(): void {
  prngState = 0x9E3779B97F4A7C15;
  zobristPiecePtr = arenaAlloc(16 * 64 * 8, 8);
  zobristCastlePtr = arenaAlloc(16 * 8, 8);
  zobristEpPtr = arenaAlloc(8 * 8, 8);

  for (let i: usize = 0; i < 16 * 64; i++) {
    store<u64>(zobristPiecePtr + (i << 3), nextRand64());
  }
  for (let i: usize = 0; i < 16; i++) {
    store<u64>(zobristCastlePtr + (i << 3), nextRand64());
  }
  for (let i: usize = 0; i < 8; i++) {
    store<u64>(zobristEpPtr + (i << 3), nextRand64());
  }
  zobristSideKey = nextRand64();
}

@inline
export function getZobristPieceKey(piece: u8, sq: i32): u64 {
  const idx: usize = ((piece as usize) << 6) | (sq as usize);
  return load<u64>(zobristPiecePtr + (idx << 3));
}

@inline
export function getZobristCastleKey(castling: u8): u64 {
  return load<u64>(zobristCastlePtr + ((castling as usize) << 3));
}

@inline
export function getZobristEpKey(file: i32): u64 {
  return load<u64>(zobristEpPtr + ((file as usize) << 3));
}

@inline
export function getZobristSideKey(): u64 {
  return zobristSideKey;
}
