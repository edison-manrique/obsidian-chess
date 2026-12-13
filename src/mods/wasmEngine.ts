import {
  BLACK_BIT,
  COLOR_BLACK,
  COLOR_WHITE,
  EMPTY,
  GameStatus,
  PIECE_BISHOP,
  PIECE_KNIGHT,
  PIECE_PAWN,
  PIECE_QUEEN,
  PIECE_ROOK,
  squareToAlgebraic,
  type CapturedSummary,
  type LegalMove,
  type PlayerColor,
} from './types';

interface WasmChessExports {
  memory: WebAssembly.Memory;
  initEngine: () => void;
  resetArenaAndInit: () => void;
  getArenaUsed: () => number;
  getArenaCapacity: () => number;
  getInPtr: () => number;
  getOutPtr: () => number;
  getBoardPtr: () => number;
  getLegalMovesPtr: () => number;
  getAttackMapPtr: () => number;
  loadStartPos: () => number;
  loadFEN: (len: number) => number;
  exportFEN: () => number;
  getTurn: () => number;
  getCastling: () => number;
  getEpSq: () => number;
  getHalfmoveClock: () => number;
  getFullmoveNumber: () => number;
  getPlyCount: () => number;
  getZobristHashLo: () => number;
  getZobristHashHi: () => number;
  getLegalMoveCount: () => number;
  playMoveIndex: (index: number) => number;
  playMoveUCI: (len: number) => number;
  undoMove: () => number;
  isInCheck: () => number;
  getKingSquare: (color: number) => number;
  getGameStatus: () => number;
  getMaterialScore: () => number;
  getMoveSAN: (index: number) => number;
  getMoveUCI: (index: number) => number;
  refreshAttackMap: () => void;
  perft: (depth: number) => number;
  perft64: (depth: number) => bigint;
}

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

const STARTING_COUNTS: Record<number, number> = {
  [PIECE_PAWN]: 8,
  [PIECE_KNIGHT]: 2,
  [PIECE_BISHOP]: 2,
  [PIECE_ROOK]: 2,
  [PIECE_QUEEN]: 1,
};

const PIECE_ORDER = [PIECE_QUEEN, PIECE_ROOK, PIECE_BISHOP, PIECE_KNIGHT, PIECE_PAWN];

let cachedWasmModulePromise: Promise<WebAssembly.Module> | null = null;

async function getWasmModule(wasmUrl?: string): Promise<WebAssembly.Module> {
  if (!wasmUrl && cachedWasmModulePromise) {
    return cachedWasmModulePromise;
  }

  const loadPromise = (async () => {
    if (typeof window !== 'undefined' && typeof fetch === 'function') {
      const base = (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/';
      const url = wasmUrl ?? `${base}wasm/chess_engine.wasm`;
      if (typeof WebAssembly.compileStreaming === 'function') {
        try {
          const res = await fetch(url);
          if (!res.ok) throw new Error(`Failed to fetch WASM (${res.status}): ${url}`);
          return await WebAssembly.compileStreaming(res);
        } catch {
          const res = await fetch(url);
          if (!res.ok) throw new Error(`Failed to fetch WASM (${res.status}): ${url}`);
          const bytes = await res.arrayBuffer();
          return await WebAssembly.compile(bytes);
        }
      }
      const res = await fetch(url);
      if (!res.ok) throw new Error(`Failed to fetch WASM (${res.status}): ${url}`);
      const bytes = await res.arrayBuffer();
      return await WebAssembly.compile(bytes);
    }

    const fs = await import('node:fs/promises');
    const path = await import('node:path');
    const resolvedPath =
      wasmUrl ?? path.resolve(process.cwd(), 'public/wasm/chess_engine.wasm');
    const bytes = await fs.readFile(resolvedPath);
    return await WebAssembly.compile(bytes);
  })();

  if (!wasmUrl) {
    cachedWasmModulePromise = loadPromise.catch((err) => {
      cachedWasmModulePromise = null;
      throw err;
    });
  }

  return loadPromise;
}

export class ChessWasmEngine {
  private exports: WasmChessExports;
  private memU8: Uint8Array;
  private memU32: Uint32Array;
  private cachedBuffer: ArrayBuffer | null = null;
  private inPtr: number;
  private outPtr: number;
  private boardPtr: number;
  private legalMovesPtr: number;
  private attackMapPtr: number;

  private constructor(exports: WasmChessExports) {
    this.exports = exports;
    this.exports.initEngine();
    this.inPtr = this.exports.getInPtr();
    this.outPtr = this.exports.getOutPtr();
    this.boardPtr = this.exports.getBoardPtr();
    this.legalMovesPtr = this.exports.getLegalMovesPtr();
    this.attackMapPtr = this.exports.getAttackMapPtr();
    this.memU8 = new Uint8Array(this.exports.memory.buffer);
    this.memU32 = new Uint32Array(this.exports.memory.buffer);
    this.cachedBuffer = this.exports.memory.buffer;
  }

  private ensureViews(): void {
    const buf = this.exports.memory.buffer;
    if (buf !== this.cachedBuffer) {
      this.cachedBuffer = buf;
      this.memU8 = new Uint8Array(buf);
      this.memU32 = new Uint32Array(buf);
    }
  }

  static async create(wasmUrl?: string): Promise<ChessWasmEngine> {
    const imports: WebAssembly.Imports = {
      env: {
        abort: () => {
          throw new Error('AssemblyScript WASM engine aborted');
        },
      },
    };

    const mod = await getWasmModule(wasmUrl);
    const instance = await WebAssembly.instantiate(mod, imports);
    return new ChessWasmEngine(instance.exports as unknown as WasmChessExports);
  }

  static async createFromBytes(bytes: ArrayBuffer | Uint8Array): Promise<ChessWasmEngine> {
    const imports: WebAssembly.Imports = {
      env: {
        abort: () => {
          throw new Error('AssemblyScript WASM engine aborted');
        },
      },
    };
    const result = await WebAssembly.instantiate(bytes as BufferSource, imports);
    return new ChessWasmEngine(result.instance.exports as unknown as WasmChessExports);
  }

  reset(): number {
    return this.exports.loadStartPos();
  }

  resetArena(): void {
    this.exports.resetArenaAndInit();
    this.inPtr = this.exports.getInPtr();
    this.outPtr = this.exports.getOutPtr();
    this.boardPtr = this.exports.getBoardPtr();
    this.legalMovesPtr = this.exports.getLegalMovesPtr();
    this.attackMapPtr = this.exports.getAttackMapPtr();
  }

  getArenaStats(): { usedBytes: number; capacityBytes: number } {
    return {
      usedBytes: this.exports.getArenaUsed(),
      capacityBytes: this.exports.getArenaCapacity(),
    };
  }

  private writeInString(str: string): number {
    this.ensureViews();
    const encoded = textEncoder.encode(str);
    if (encoded.length >= 255) {
      throw new Error('Input string exceeds WASM I/O buffer capacity');
    }
    this.memU8.set(encoded, this.inPtr);
    this.memU8[this.inPtr + encoded.length] = 0;
    return encoded.length;
  }

  private readOutString(len: number): string {
    this.ensureViews();
    if (len <= 0) return '';
    return textDecoder.decode(this.memU8.subarray(this.outPtr, this.outPtr + len));
  }

  loadFEN(fen: string): boolean {
    const len = this.writeInString(fen.trim());
    return this.exports.loadFEN(len) >= 0;
  }

  exportFEN(): string {
    const len = this.exports.exportFEN();
    return this.readOutString(len);
  }

  /** Zero-copy view or copy of the 64-square mailbox board */
  copyBoard(target: Uint8Array): void {
    this.ensureViews();
    target.set(this.memU8.subarray(this.boardPtr, this.boardPtr + 64));
  }

  getPieceAt(sq: number): number {
    this.ensureViews();
    return this.memU8[this.boardPtr + sq];
  }

  getTurn(): PlayerColor {
    return (this.exports.getTurn() & 1) as PlayerColor;
  }

  getCastling(): number {
    return this.exports.getCastling();
  }

  getEpSquare(): number {
    return this.exports.getEpSq();
  }

  getHalfmoveClock(): number {
    return this.exports.getHalfmoveClock();
  }

  getFullmoveNumber(): number {
    return this.exports.getFullmoveNumber();
  }

  getPlyCount(): number {
    return this.exports.getPlyCount();
  }

  getZobristHashHex(): string {
    const hi = (this.exports.getZobristHashHi() >>> 0).toString(16).padStart(8, '0');
    const lo = (this.exports.getZobristHashLo() >>> 0).toString(16).padStart(8, '0');
    return `${hi}${lo}`;
  }

  isInCheck(): boolean {
    return this.exports.isInCheck() === 1;
  }

  getKingSquare(color: PlayerColor): number {
    return this.exports.getKingSquare(color);
  }

  getGameStatus(): GameStatus {
    return this.exports.getGameStatus() as GameStatus;
  }

  getMaterialScore(): number {
    return this.exports.getMaterialScore();
  }

  getCapturedSummary(): CapturedSummary {
    this.ensureViews();
    const whitePresent: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    const blackPresent: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };

    for (let sq = 0; sq < 64; sq++) {
      const p = this.memU8[this.boardPtr + sq];
      if (p === EMPTY) continue;
      const pt = p & 7;
      if (pt === 6) continue;
      if ((p & BLACK_BIT) === 0) {
        whitePresent[pt] = (whitePresent[pt] || 0) + 1;
      } else {
        blackPresent[pt] = (blackPresent[pt] || 0) + 1;
      }
    }

    const whiteCaptured: number[] = [];
    const blackCaptured: number[] = [];

    for (const pt of PIECE_ORDER) {
      const missingBlack = Math.max(0, STARTING_COUNTS[pt] - (blackPresent[pt] || 0));
      for (let i = 0; i < missingBlack; i++) whiteCaptured.push(pt);

      const missingWhite = Math.max(0, STARTING_COUNTS[pt] - (whitePresent[pt] || 0));
      for (let i = 0; i < missingWhite; i++) blackCaptured.push(pt);
    }

    return {
      whiteCaptured,
      blackCaptured,
      materialBalance: this.getMaterialScore(),
    };
  }

  getLegalMoves(): LegalMove[] {
    this.ensureViews();
    const count = this.exports.getLegalMoveCount();
    const baseIdx = this.legalMovesPtr >>> 2;
    const moves: LegalMove[] = new Array(count);

    for (let i = 0; i < count; i++) {
      const raw = this.memU32[baseIdx + i];
      const from = raw & 63;
      const to = (raw >>> 6) & 63;
      const movedPiece = (raw >>> 12) & 15;
      const capturedPiece = (raw >>> 16) & 15;
      const promo = (raw >>> 20) & 7;
      const flags = (raw >>> 23) & 15;
      const promoSuffix =
        promo === PIECE_QUEEN
          ? 'q'
          : promo === PIECE_ROOK
            ? 'r'
            : promo === PIECE_BISHOP
              ? 'b'
              : promo === PIECE_KNIGHT
                ? 'n'
                : '';

      moves[i] = {
        index: i,
        raw,
        from,
        to,
        movedPiece,
        capturedPiece,
        promo,
        flags,
        uci: `${squareToAlgebraic(from)}${squareToAlgebraic(to)}${promoSuffix}`,
      };
    }

    return moves;
  }

  getMoveSAN(index: number): string {
    const len = this.exports.getMoveSAN(index);
    return this.readOutString(len);
  }

  getMoveUCI(index: number): string {
    const len = this.exports.getMoveUCI(index);
    return this.readOutString(len);
  }

  playMoveIndex(index: number): { san: string; uci: string; move: LegalMove } | null {
    const moves = this.getLegalMoves();
    const move = moves[index];
    if (!move) return null;
    const san = this.getMoveSAN(index);
    const ok = this.exports.playMoveIndex(index);
    if (ok !== 1) return null;
    return { san, uci: move.uci, move };
  }

  playMove(
    from: number,
    to: number,
    promo: number = 0
  ): { san: string; uci: string; move: LegalMove } | null {
    const moves = this.getLegalMoves();
    const idx = moves.findIndex(
      (m) => m.from === from && m.to === to && m.promo === promo
    );
    if (idx < 0) return null;
    return this.playMoveIndex(idx);
  }

  playUCI(uci: string): { san: string; uci: string; move: LegalMove } | null {
    const normalized = uci.trim().toLowerCase();
    const moves = this.getLegalMoves();
    const idx = moves.findIndex((m) => m.uci === normalized);
    if (idx < 0) return null;
    return this.playMoveIndex(idx);
  }

  undo(): boolean {
    return this.exports.undoMove() === 1;
  }

  getAttackMap(target: Uint8Array): void {
    this.exports.refreshAttackMap();
    this.ensureViews();
    target.set(this.memU8.subarray(this.attackMapPtr, this.attackMapPtr + 64));
  }

  /** Converts a UCI PV line from a given FEN into algebraic SAN tokens without mutating main board state if called on a helper instance */
  convertPvToSan(fen: string, pvUci: string[], maxPlies: number = 8): string[] {
    if (!this.loadFEN(fen)) return pvUci.slice(0, maxPlies);
    const out: string[] = [];
    const limit = Math.min(pvUci.length, maxPlies);
    for (let i = 0; i < limit; i++) {
      const res = this.playUCI(pvUci[i]);
      if (!res) break;
      out.push(res.san);
    }
    return out;
  }

  perft(depth: number): bigint {
    return this.exports.perft64(depth);
  }
}

export { COLOR_BLACK, COLOR_WHITE };
