import {
  BLACK_BIT,
  PIECE_BISHOP,
  PIECE_KING,
  PIECE_KNIGHT,
  PIECE_PAWN,
  PIECE_QUEEN,
  PIECE_ROOK,
} from './types';

const PIECE_FILE_MAP: Record<number, string> = {
  [PIECE_PAWN]: 'wP',
  [PIECE_KNIGHT]: 'wN',
  [PIECE_BISHOP]: 'wB',
  [PIECE_ROOK]: 'wR',
  [PIECE_QUEEN]: 'wQ',
  [PIECE_KING]: 'wK',
  [BLACK_BIT | PIECE_PAWN]: 'bP',
  [BLACK_BIT | PIECE_KNIGHT]: 'bN',
  [BLACK_BIT | PIECE_BISHOP]: 'bB',
  [BLACK_BIT | PIECE_ROOK]: 'bR',
  [BLACK_BIT | PIECE_QUEEN]: 'bQ',
  [BLACK_BIT | PIECE_KING]: 'bK',
};

const PIECE_CODES: number[] = Object.keys(PIECE_FILE_MAP).map(Number);

export function getPieceSvgUrl(pieceCode: number): string {
  const base =
    (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/';
  const name = PIECE_FILE_MAP[pieceCode] ?? 'wP';
  return `${base}pieces/${name}.svg`;
}

const imageCache = new Map<number, HTMLImageElement>();
const imageReadyCallbacks = new Set<(code: number, img: HTMLImageElement) => void>();
let preloadStarted = false;

function ensurePreloaded(): void {
  if (preloadStarted || typeof Image === 'undefined') return;
  preloadStarted = true;

  for (const code of PIECE_CODES) {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      for (const cb of imageReadyCallbacks) cb(code, img);
    };
    img.src = getPieceSvgUrl(code);
    imageCache.set(code, img);
  }
}

export class PieceSpriteAtlas {
  private sprites = new Map<number, HTMLCanvasElement>();
  private renderedPx = 0;
  private onUpdate: (() => void) | null;
  private readyHandler: (code: number, img: HTMLImageElement) => void;
  private updateQueued = false;

  constructor(onUpdate?: () => void) {
    this.onUpdate = onUpdate ?? null;
    this.readyHandler = (code, img) => {
      if (this.renderedPx <= 0 || !img.complete || img.naturalWidth === 0) return;
      this.sprites.set(code, this.rasterizePiece(img, (code & BLACK_BIT) !== 0, this.renderedPx));
      if (!this.updateQueued) {
        this.updateQueued = true;
        queueMicrotask(() => {
          this.updateQueued = false;
          this.onUpdate?.();
        });
      }
    };
    imageReadyCallbacks.add(this.readyHandler);
    ensurePreloaded();
  }

  dispose(): void {
    imageReadyCallbacks.delete(this.readyHandler);
  }

  ensureSize(squareCssPx: number, dpr: number): void {
    const targetPx = Math.max(32, Math.round(squareCssPx * dpr));
    if (Math.abs(targetPx - this.renderedPx) <= 1 && this.sprites.size === 12) {
      return;
    }
    this.renderedPx = targetPx;
    this.rebuildSprites(targetPx);
  }

  private rebuildSprites(targetPx: number): void {
    this.sprites.clear();
    for (const code of PIECE_CODES) {
      const img = imageCache.get(code);
      if (!img || !img.complete || img.naturalWidth === 0) continue;
      this.sprites.set(code, this.rasterizePiece(img, (code & BLACK_BIT) !== 0, targetPx));
    }
  }

  getSprite(pieceCode: number): HTMLCanvasElement | undefined {
    return this.sprites.get(pieceCode);
  }

  private rasterizePiece(
    img: HTMLImageElement,
    isBlack: boolean,
    px: number
  ): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.width = px;
    canvas.height = px;
    const ctx = canvas.getContext('2d');
    if (!ctx) return canvas;

    const pad = px * 0.055;
    const drawSize = px - pad * 2;

    ctx.save();
    if (isBlack) {
      // Subtle warm ivory edge separation so obsidian black pieces stay crisp on dark squares
      ctx.shadowColor = 'rgba(244, 224, 172, 0.28)';
      ctx.shadowBlur = Math.max(1.2, px * 0.024);
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 0;
    } else {
      ctx.shadowColor = 'rgba(11, 14, 17, 0.34)';
      ctx.shadowBlur = Math.max(1.5, px * 0.032);
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = px * 0.022;
    }
    ctx.drawImage(img, pad, pad, drawSize, drawSize);
    ctx.restore();

    return canvas;
  }
}
