import { getQualityMeta } from './moveClassifier';
import { PieceSpriteAtlas } from './pieceSprites';
import {
  algebraicToSquare,
  BLACK_BIT,
  BOARD_THEMES,
  COLOR_BLACK,
  COLOR_WHITE,
  EMPTY,
  GameStatus,
  PIECE_KING,
  type BoardTheme,
  type LegalMove,
  type MoveQuality,
  type PlayerColor,
  type PvLine,
} from './types';

import type { DetailedThreatMap } from './threatAnalyzer';

export interface BoardRenderState {
  board: Uint8Array;
  flipped: boolean;
  turn: PlayerColor;
  playerColor: PlayerColor;
  selectedSq: number | null;
  legalMovesFromSelected: LegalMove[];
  premove: { from: number; to: number } | null;
  premoveTargetsFromSelected: number[];
  lastMove: { from: number; to: number } | null;
  lastMoveQuality: MoveQuality;
  checkSq: number | null;
  gameStatus: GameStatus;
  themeId: string;
  pvLines: PvLine[];
  showArrows: boolean;
  hintMove: { from: number; to: number } | null;
  attackMap: Uint8Array | null;
  detailedThreatMap?: DetailedThreatMap | null;
  showThreatMap: boolean;
  interactive: boolean;
  canPremove: boolean;
}

export interface BoardInteractionCallbacks {
  onSelectSquare: (sq: number | null) => void;
  onAttemptMove: (from: number, to: number) => void;
  onSetPremove: (from: number, to: number) => void;
  onClearPremove: () => void;
  onHoverSquare?: (sq: number | null) => void;
  getLegalMovesFrom: (fromSq: number) => LegalMove[];
  getPremoveTargetsFrom: (fromSq: number) => number[];
}

interface SlidePiece {
  piece: number;
  fromSq: number;
  toSq: number;
}

interface ActiveSlideAnim {
  pieces: SlidePiece[];
  capturedPiece: number;
  capturedSq: number;
  startTime: number;
  durationMs: number;
}

interface ImpactRing {
  sq: number;
  startTime: number;
  durationMs: number;
}

interface DragState {
  piece: number;
  fromSq: number;
  xCss: number;
  yCss: number;
  active: boolean;
  startX: number;
  startY: number;
}

// Zero-GC pooled particle buffer: [x, y, vx, vy, life, maxLife, size, active] * 28
const MAX_SPARKS = 28;
const SPARK_STRIDE = 8;

export class ChessBoardRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private atlas: PieceSpriteAtlas;
  private state: BoardRenderState;
  private callbacks: BoardInteractionCallbacks;

  private cssSize = 560;
  private dpr = 1;
  private resizeObserver: ResizeObserver | null = null;

  private rafId: number | null = null;
  private needsDraw = true;
  private slideAnim: ActiveSlideAnim | null = null;
  private impactRing: ImpactRing | null = null;
  private drag: DragState | null = null;
  private lastDraggedMove: { from: number; to: number } | null = null;
  private hoverSq: number | null = null;
  private threatHoverSq: number | null = null;
  private sparks = new Float32Array(MAX_SPARKS * SPARK_STRIDE);
  private sparkCursor = 0;
  private boardLayer: HTMLCanvasElement | null = null;
  private boardLayerKey = '';

  constructor(
    canvas: HTMLCanvasElement,
    initialState: BoardRenderState,
    callbacks: BoardInteractionCallbacks
  ) {
    this.canvas = canvas;
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) {
      throw new Error('2D canvas context unavailable');
    }
    this.ctx = context;
    this.state = {
      ...initialState,
      board: initialState.board.slice(),
    };
    this.callbacks = callbacks;
    this.atlas = new PieceSpriteAtlas(() => this.requestFrame());

    this.attachEvents();
    this.measureAndResize();
    this.requestFrame();
  }

  private attachEvents(): void {
    const parent = this.canvas.parentElement ?? this.canvas;
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        this.measureAndResize();
      });
      this.resizeObserver.observe(parent);
    }

    this.canvas.addEventListener('pointerdown', this.handlePointerDown);
    this.canvas.addEventListener('contextmenu', this.handleContextMenu);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerCancel);
    this.canvas.addEventListener('pointerleave', this.handlePointerLeave);
  }

  dispose(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.atlas.dispose();
    this.boardLayer = null;
    this.boardLayerKey = '';
    this.resizeObserver?.disconnect();
    this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
    this.canvas.removeEventListener('contextmenu', this.handleContextMenu);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.handlePointerCancel);
    this.canvas.removeEventListener('pointerleave', this.handlePointerLeave);
  }

  measureAndResize(): void {
    const parent = this.canvas.parentElement;
    const rect = parent
      ? parent.getBoundingClientRect()
      : this.canvas.getBoundingClientRect();
    const rawSide = Math.floor(Math.min(rect.width || 560, rect.height || 560));
    const alignedSide = Math.max(240, rawSide - (rawSide % 8));
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);

    if (this.cssSize !== alignedSide || this.dpr !== dpr) {
      this.cssSize = alignedSide;
      this.dpr = dpr;
      this.canvas.style.width = `${alignedSide}px`;
      this.canvas.style.height = `${alignedSide}px`;
      this.canvas.width = Math.round(alignedSide * dpr);
      this.canvas.height = Math.round(alignedSide * dpr);
      this.atlas.ensureSize(alignedSide / 8, dpr);
      this.needsDraw = false;
      this.draw(performance.now());
    }
  }

  private static boardsEqual(a: Uint8Array, b: Uint8Array): boolean {
    for (let i = 0; i < 64; i++) {
      if (a[i] !== b[i]) return false;
    }
    return true;
  }

  private static sameSquarePair(
    a: { from: number; to: number } | null,
    b: { from: number; to: number } | null
  ): boolean {
    if (a === b) return true;
    if (!a || !b) return false;
    return a.from === b.from && a.to === b.to;
  }

  private isVisuallyUnchanged(prev: BoardRenderState, next: BoardRenderState): boolean {
    if (
      prev.flipped !== next.flipped ||
      prev.turn !== next.turn ||
      prev.selectedSq !== next.selectedSq ||
      prev.legalMovesFromSelected.length !== next.legalMovesFromSelected.length ||
      prev.premoveTargetsFromSelected.length !== next.premoveTargetsFromSelected.length ||
      prev.lastMoveQuality !== next.lastMoveQuality ||
      prev.checkSq !== next.checkSq ||
      prev.gameStatus !== next.gameStatus ||
      prev.themeId !== next.themeId ||
      prev.showArrows !== next.showArrows ||
      prev.showThreatMap !== next.showThreatMap ||
      prev.interactive !== next.interactive ||
      prev.canPremove !== next.canPremove ||
      !ChessBoardRenderer.sameSquarePair(prev.premove, next.premove) ||
      !ChessBoardRenderer.sameSquarePair(prev.lastMove, next.lastMove) ||
      !ChessBoardRenderer.sameSquarePair(prev.hintMove, next.hintMove)
    ) {
      return false;
    }
    if (next.showArrows) {
      const p0 = prev.pvLines[0]?.pvUci[0] ?? '';
      const n0 = next.pvLines[0]?.pvUci[0] ?? '';
      const p1 = prev.pvLines[1]?.pvUci[0] ?? '';
      const n1 = next.pvLines[1]?.pvUci[0] ?? '';
      if (p0 !== n0 || p1 !== n1) return false;
    }
    if (next.showThreatMap && (prev.attackMap === null) !== (next.attackMap === null)) {
      return false;
    }
    if (next.showThreatMap) {
      // Attack map buffer is mutated in place; always redraw when threat map is visible
      return false;
    }
    return ChessBoardRenderer.boardsEqual(prev.board, next.board);
  }

  updateState(
    next: BoardRenderState,
    animateSlide: boolean = false,
    capturedBurst: boolean = false
  ): void {
    const prev = this.state;
    if (!animateSlide && !capturedBurst && this.isVisuallyUnchanged(prev, next)) {
      return;
    }
    const prevBoard = prev.board;
    const prevLast = prev.lastMove;
    if (prev.showThreatMap && !next.showThreatMap && this.threatHoverSq !== null) {
      this.threatHoverSq = null;
      this.callbacks.onHoverSquare?.(null);
    }

    this.state = {
      ...next,
      board: ChessBoardRenderer.boardsEqual(prevBoard, next.board) ? prevBoard : next.board.slice(),
    };

    const isSameDragDrop =
      this.lastDraggedMove !== null &&
      next.lastMove !== null &&
      this.lastDraggedMove.from === next.lastMove.from &&
      this.lastDraggedMove.to === next.lastMove.to;
    if (isSameDragDrop) {
      this.lastDraggedMove = null;
    }

    if (!animateSlide) {
      this.slideAnim = null;
    }

    if (
      animateSlide &&
      next.lastMove &&
      (!prevLast || prevLast.from !== next.lastMove.from || prevLast.to !== next.lastMove.to)
    ) {
      const { from, to } = next.lastMove;
      const movedPiece = next.board[to];
      if (movedPiece !== EMPTY) {
        const now = performance.now();

        if (!isSameDragDrop) {
          const slides: SlidePiece[] = [{ piece: movedPiece, fromSq: from, toSq: to }];

          // Also animate Rook gliding smoothly during castling
          if ((movedPiece & 7) === PIECE_KING && Math.abs((from & 7) - (to & 7)) === 2) {
            const rank = to & 56;
            const isKingside = (to & 7) === 6;
            const rookFrom = rank | (isKingside ? 7 : 0);
            const rookTo = rank | (isKingside ? 5 : 3);
            const rookPiece = next.board[rookTo];
            if (rookPiece !== EMPTY) {
              slides.push({ piece: rookPiece, fromSq: rookFrom, toSq: rookTo });
            }
          }

          let capturedPiece = prevBoard[to];
          let capturedSq = to;
          // Detect en passant captured pawn square if destination was previously empty
          if (capturedBurst && capturedPiece === EMPTY) {
            const epPawnSq = (from & 56) | (to & 7);
            capturedPiece = prevBoard[epPawnSq];
            capturedSq = epPawnSq;
          }

          this.slideAnim = {
            pieces: slides,
            capturedPiece,
            capturedSq,
            startTime: now,
            durationMs: 185,
          };
        }

        if (capturedBurst) {
          this.impactRing = { sq: to, startTime: now, durationMs: 320 };
          this.spawnCaptureBurst(to, 14);
        }

        // Celebratory burst when checkmate lands
        if (
          next.gameStatus === GameStatus.CheckmateWhiteWin ||
          next.gameStatus === GameStatus.CheckmateBlackWin
        ) {
          this.impactRing = { sq: to, startTime: now, durationMs: 520 };
          this.spawnCaptureBurst(to, 26);
        }
      }
    }

    this.requestFrame();
  }

  private spawnCaptureBurst(sq: number, count: number = 14): void {
    const sqSize = this.cssSize / 8;
    const { x, y } = this.squareToXY(sq);
    const cx = x + sqSize * 0.5;
    const cy = y + sqSize * 0.5;

    for (let i = 0; i < count; i++) {
      const idx = this.sparkCursor * SPARK_STRIDE;
      this.sparkCursor = (this.sparkCursor + 1) % MAX_SPARKS;
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.25;
      const speed = 45 + Math.random() * 98;
      this.sparks[idx + 0] = cx;
      this.sparks[idx + 1] = cy;
      this.sparks[idx + 2] = Math.cos(angle) * speed;
      this.sparks[idx + 3] = Math.sin(angle) * speed;
      this.sparks[idx + 4] = 0;
      this.sparks[idx + 5] = 0.36 + (count > 14 ? 0.16 : 0);
      this.sparks[idx + 6] = 2 + Math.random() * 2.2;
      this.sparks[idx + 7] = 1;
    }
  }

  private requestFrame(): void {
    this.needsDraw = true;
    if (this.rafId === null) {
      this.rafId = requestAnimationFrame(this.tick);
    }
  }

  private lastFrameTime = 0;

  private tick = (now: number): void => {
    this.rafId = null;
    const dt = this.lastFrameTime ? Math.min((now - this.lastFrameTime) / 1000, 0.05) : 0.016;
    this.lastFrameTime = now;

    let keepAnimating = false;

    if (this.slideAnim) {
      if (now - this.slideAnim.startTime >= this.slideAnim.durationMs) {
        this.slideAnim = null;
      } else {
        keepAnimating = true;
      }
    }

    if (this.impactRing) {
      if (now - this.impactRing.startTime >= this.impactRing.durationMs) {
        this.impactRing = null;
      } else {
        keepAnimating = true;
      }
    }

    for (let i = 0; i < MAX_SPARKS; i++) {
      const idx = i * SPARK_STRIDE;
      if (this.sparks[idx + 7] > 0) {
        this.sparks[idx + 4] += dt;
        if (this.sparks[idx + 4] >= this.sparks[idx + 5]) {
          this.sparks[idx + 7] = 0;
        } else {
          this.sparks[idx + 0] += this.sparks[idx + 2] * dt;
          this.sparks[idx + 1] += this.sparks[idx + 3] * dt;
          this.sparks[idx + 2] *= 0.91;
          this.sparks[idx + 3] *= 0.91;
          keepAnimating = true;
        }
      }
    }

    if (this.needsDraw || keepAnimating) {
      this.needsDraw = false;
      this.draw(now);
    }

    if (keepAnimating) {
      this.rafId = requestAnimationFrame(this.tick);
    }
  };

  private getTheme(): BoardTheme {
    return BOARD_THEMES.find((t) => t.id === this.state.themeId) ?? BOARD_THEMES[0];
  }

  private squareToXY(sq: number): { x: number; y: number } {
    const file = sq & 7;
    const rank = sq >> 3;
    const col = this.state.flipped ? 7 - file : file;
    const row = this.state.flipped ? rank : 7 - rank;
    const sqSize = this.cssSize / 8;
    return { x: col * sqSize, y: row * sqSize };
  }

  private clientToSquare(
    clientX: number,
    clientY: number
  ): { sq: number; xCss: number; yCss: number } | null {
    const rect = this.canvas.getBoundingClientRect();
    const xCss = clientX - rect.left;
    const yCss = clientY - rect.top;
    if (xCss < 0 || yCss < 0 || xCss >= rect.width || yCss >= rect.height) {
      return null;
    }
    const sqCss = rect.width / 8;
    const col = Math.floor(xCss / sqCss);
    const row = Math.floor(yCss / sqCss);
    const file = this.state.flipped ? 7 - col : col;
    const rank = this.state.flipped ? row : 7 - row;
    const sq = (rank << 3) | file;
    if (sq < 0 || sq > 63) return null;
    return {
      sq,
      xCss: (xCss / rect.width) * this.cssSize,
      yCss: (yCss / rect.height) * this.cssSize,
    };
  }

  private handleContextMenu = (ev: MouseEvent): void => {
    ev.preventDefault();
    this.drag = null;
    this.state.selectedSq = null;
    this.state.legalMovesFromSelected = [];
    this.state.premoveTargetsFromSelected = [];
    this.callbacks.onSelectSquare(null);
    this.callbacks.onClearPremove();
    this.requestFrame();
  };

  private handlePointerDown = (ev: PointerEvent): void => {
    if (ev.button === 2) {
      ev.preventDefault();
      this.drag = null;
      this.state.selectedSq = null;
      this.state.legalMovesFromSelected = [];
      this.state.premoveTargetsFromSelected = [];
      this.callbacks.onSelectSquare(null);
      this.callbacks.onClearPremove();
      this.requestFrame();
      return;
    }
    if (ev.button !== 0) return;

    const canAct = this.state.interactive || this.state.canPremove;
    if (!canAct) return;

    const hit = this.clientToSquare(ev.clientX, ev.clientY);
    if (!hit) return;

    const { sq, xCss, yCss } = hit;
    const piece = this.state.board[sq];

    if (this.state.interactive) {
      const isFriendly =
        piece !== EMPTY && ((piece & BLACK_BIT) !== 0 ? 1 : 0) === this.state.turn;

      if (this.state.selectedSq !== null && this.state.selectedSq !== sq) {
        const prevFrom = this.state.selectedSq;
        const legalMoves =
          this.state.legalMovesFromSelected.length > 0
            ? this.state.legalMovesFromSelected
            : this.callbacks.getLegalMovesFrom(prevFrom);
        const legalTarget = legalMoves.some((m) => m.to === sq);
        if (legalTarget) {
          this.state.selectedSq = null;
          this.state.legalMovesFromSelected = [];
          this.callbacks.onAttemptMove(prevFrom, sq);
          return;
        }
      }

      if (isFriendly) {
        this.state.selectedSq = sq;
        this.state.legalMovesFromSelected = this.callbacks.getLegalMovesFrom(sq);
        this.callbacks.onSelectSquare(sq);
        this.drag = {
          piece,
          fromSq: sq,
          xCss,
          yCss,
          active: false,
          startX: xCss,
          startY: yCss,
        };
        try {
          this.canvas.setPointerCapture?.(ev.pointerId);
        } catch {
          // ignore synthetic pointer errors
        }
        this.requestFrame();
      } else {
        this.state.selectedSq = null;
        this.state.legalMovesFromSelected = [];
        this.callbacks.onSelectSquare(null);
        this.requestFrame();
      }
      return;
    }

    // Premove interaction while waiting for opponent
    if (this.state.canPremove) {
      const isPlayerPiece =
        piece !== EMPTY && ((piece & BLACK_BIT) !== 0 ? 1 : 0) === this.state.playerColor;

      if (this.state.selectedSq !== null && this.state.selectedSq !== sq) {
        const prevFrom = this.state.selectedSq;
        const targets =
          this.state.premoveTargetsFromSelected.length > 0
            ? this.state.premoveTargetsFromSelected
            : this.callbacks.getPremoveTargetsFrom(prevFrom);
        if (targets.includes(sq)) {
          this.state.selectedSq = null;
          this.state.premoveTargetsFromSelected = [];
          this.callbacks.onSetPremove(prevFrom, sq);
          return;
        }
      }

      if (isPlayerPiece) {
        this.state.selectedSq = sq;
        this.state.premoveTargetsFromSelected = this.callbacks.getPremoveTargetsFrom(sq);
        this.callbacks.onSelectSquare(sq);
        this.drag = {
          piece,
          fromSq: sq,
          xCss,
          yCss,
          active: false,
          startX: xCss,
          startY: yCss,
        };
        try {
          this.canvas.setPointerCapture?.(ev.pointerId);
        } catch {
          // ignore synthetic pointer errors
        }
        this.requestFrame();
      } else {
        this.state.selectedSq = null;
        this.state.premoveTargetsFromSelected = [];
        this.callbacks.onSelectSquare(null);
        this.callbacks.onClearPremove();
        this.requestFrame();
      }
    }
  };

  private handlePointerMove = (ev: PointerEvent): void => {
    if (this.drag) {
      const rect = this.canvas.getBoundingClientRect();
      const xCss = ((ev.clientX - rect.left) / (rect.width || 1)) * this.cssSize;
      const yCss = ((ev.clientY - rect.top) / (rect.height || 1)) * this.cssSize;
      const dist = Math.hypot(xCss - this.drag.startX, yCss - this.drag.startY);
      if (dist > 4) {
        this.drag.active = true;
      }
      this.drag.xCss = Math.max(0, Math.min(this.cssSize, xCss));
      this.drag.yCss = Math.max(0, Math.min(this.cssSize, yCss));

      const hit = this.clientToSquare(ev.clientX, ev.clientY);
      this.hoverSq = hit ? hit.sq : null;
      this.requestFrame();
      return;
    }

    if (this.state.showThreatMap) {
      const hit = this.clientToSquare(ev.clientX, ev.clientY);
      const nextThreatHover = hit ? hit.sq : null;
      if (nextThreatHover !== this.threatHoverSq) {
        this.threatHoverSq = nextThreatHover;
        this.callbacks.onHoverSquare?.(nextThreatHover);
        this.requestFrame();
      }
    }

    if (
      this.state.selectedSq !== null &&
      (this.state.interactive || this.state.canPremove)
    ) {
      const hit = this.clientToSquare(ev.clientX, ev.clientY);
      const nextHover = hit ? hit.sq : null;
      if (nextHover !== this.hoverSq) {
        this.hoverSq = nextHover;
        this.requestFrame();
      }
    }
  };

  private handlePointerUp = (ev: PointerEvent): void => {
    if (!this.drag) return;
    const drag = this.drag;
    this.drag = null;
    try {
      if (this.canvas.hasPointerCapture?.(ev.pointerId)) {
        this.canvas.releasePointerCapture(ev.pointerId);
      }
    } catch {
      // ignore synthetic pointer errors
    }

    if (drag.active) {
      const hit = this.clientToSquare(ev.clientX, ev.clientY);
      if (hit && hit.sq !== drag.fromSq) {
        if (this.state.interactive) {
          const isLegal = this.state.legalMovesFromSelected.some((m) => m.to === hit.sq);
          if (isLegal) {
            this.lastDraggedMove = { from: drag.fromSq, to: hit.sq };
            this.state.selectedSq = null;
            this.state.legalMovesFromSelected = [];
            this.callbacks.onAttemptMove(drag.fromSq, hit.sq);
            return;
          }
        } else if (this.state.canPremove) {
          if (this.state.premoveTargetsFromSelected.includes(hit.sq)) {
            this.state.selectedSq = null;
            this.state.premoveTargetsFromSelected = [];
            this.callbacks.onSetPremove(drag.fromSq, hit.sq);
            return;
          }
        }
      }
    }
    this.requestFrame();
  };

  private handlePointerCancel = (ev: PointerEvent): void => {
    try {
      if (this.canvas.hasPointerCapture?.(ev.pointerId)) {
        this.canvas.releasePointerCapture(ev.pointerId);
      }
    } catch {
      // ignore
    }
    if (!this.drag && this.hoverSq === null && this.threatHoverSq === null) return;
    this.drag = null;
    this.hoverSq = null;
    if (this.threatHoverSq !== null) {
      this.threatHoverSq = null;
      this.callbacks.onHoverSquare?.(null);
    }
    this.requestFrame();
  };

  private handlePointerLeave = (): void => {
    let shouldRedraw = false;
    if (this.hoverSq !== null) {
      this.hoverSq = null;
      if (this.state.selectedSq !== null || this.drag?.active) {
        shouldRedraw = true;
      }
    }
    if (this.threatHoverSq !== null) {
      this.threatHoverSq = null;
      this.callbacks.onHoverSquare?.(null);
      if (this.state.showThreatMap) {
        shouldRedraw = true;
      }
    }
    if (shouldRedraw) {
      this.requestFrame();
    }
  };

  private ensureBoardLayer(
    size: number,
    dpr: number,
    theme: BoardTheme,
    flipped: boolean
  ): HTMLCanvasElement {
    const key = `${size}|${dpr}|${theme.id}|${flipped ? 1 : 0}`;
    if (this.boardLayer && this.boardLayerKey === key) {
      return this.boardLayer;
    }

    const layer = this.boardLayer ?? document.createElement('canvas');
    layer.width = Math.round(size * dpr);
    layer.height = Math.round(size * dpr);
    const lctx = layer.getContext('2d', { alpha: false });
    if (lctx) {
      const sqSize = size / 8;
      lctx.save();
      lctx.scale(dpr, dpr);

      for (let row = 0; row < 8; row++) {
        for (let col = 0; col < 8; col++) {
          const file = flipped ? 7 - col : col;
          const rank = flipped ? row : 7 - row;
          const isLight = ((file + rank) & 1) === 1;
          lctx.fillStyle = isLight ? theme.lightSquare : theme.darkSquare;
          lctx.fillRect(col * sqSize, row * sqSize, sqSize, sqSize);
        }
      }

      const fontPx = Math.max(8, Math.round(sqSize * 0.155));
      const padX = sqSize < 52 ? 2.5 : 4;
      const padY = sqSize < 52 ? 2 : 3;
      lctx.font = `700 ${fontPx}px "Inter", "Plus Jakarta Sans", sans-serif`;
      lctx.textBaseline = 'top';
      lctx.textAlign = 'left';

      for (let row = 0; row < 8; row++) {
        const rank = flipped ? row : 7 - row;
        const file = flipped ? 7 : 0;
        const isLight = ((file + rank) & 1) === 1;
        lctx.fillStyle = isLight ? theme.coordLight : theme.coordDark;
        lctx.fillText(String(rank + 1), padX, row * sqSize + padY);
      }

      lctx.textBaseline = 'bottom';
      lctx.textAlign = 'right';
      for (let col = 0; col < 8; col++) {
        const file = flipped ? 7 - col : col;
        const rank = flipped ? 7 : 0;
        const isLight = ((file + rank) & 1) === 1;
        lctx.fillStyle = isLight ? theme.coordLight : theme.coordDark;
        lctx.fillText(String.fromCharCode(97 + file), (col + 1) * sqSize - padX, size - padY + 0.5);
      }

      lctx.restore();
    }

    this.boardLayer = layer;
    this.boardLayerKey = key;
    return layer;
  }

  private draw(now: number): void {
    const ctx = this.ctx;
    const size = this.cssSize;
    const sqSize = size / 8;
    const theme = this.getTheme();

    this.atlas.ensureSize(sqSize, this.dpr);
    const boardLayer = this.ensureBoardLayer(size, this.dpr, theme, this.state.flipped);

    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    // 1. Cached static checkerboard + coordinates
    ctx.drawImage(boardLayer, 0, 0, size, size);

    // 2. Dynamic square highlights (Last Move, Premove, Selected, Drag Hover, Threat Map)
    if (this.state.lastMove) {
      for (const sq of [this.state.lastMove.from, this.state.lastMove.to]) {
        const file = sq & 7;
        const rank = sq >> 3;
        const isLight = ((file + rank) & 1) === 1;
        const { x, y } = this.squareToXY(sq);
        ctx.fillStyle = isLight ? theme.lastMoveLight : theme.lastMoveDark;
        ctx.fillRect(x, y, sqSize, sqSize);
      }
    }

    if (this.state.premove) {
      for (const sq of [this.state.premove.from, this.state.premove.to]) {
        const { x, y } = this.squareToXY(sq);
        ctx.fillStyle = 'rgba(229, 64, 94, 0.44)';
        ctx.fillRect(x, y, sqSize, sqSize);
        ctx.strokeStyle = 'rgba(246, 70, 93, 0.9)';
        ctx.lineWidth = 2;
        ctx.strokeRect(x + 1, y + 1, sqSize - 2, sqSize - 2);
      }
    }

    if (this.state.selectedSq !== null) {
      const { x, y } = this.squareToXY(this.state.selectedSq);
      ctx.fillStyle = this.state.canPremove
        ? 'rgba(229, 64, 94, 0.44)'
        : 'rgba(245, 246, 130, 0.56)';
      ctx.fillRect(x, y, sqSize, sqSize);
      ctx.strokeStyle = this.state.canPremove
        ? 'rgba(246, 70, 93, 0.95)'
        : 'rgba(129, 182, 76, 0.92)';
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 1, y + 1, sqSize - 2, sqSize - 2);
    }

    if (this.drag?.active && this.hoverSq !== null) {
      const sq = this.hoverSq;
      const isLegalTarget =
        this.state.interactive &&
        this.state.legalMovesFromSelected.some((m) => m.to === sq);
      const isPremoveTarget =
        !this.state.interactive &&
        this.state.canPremove &&
        this.state.premoveTargetsFromSelected.includes(sq);
      if (isLegalTarget || isPremoveTarget) {
        const { x, y } = this.squareToXY(sq);
        ctx.fillStyle = isPremoveTarget
          ? 'rgba(229, 64, 94, 0.28)'
          : 'rgba(255, 255, 255, 0.16)';
        ctx.fillRect(x, y, sqSize, sqSize);
        ctx.strokeStyle = isPremoveTarget
          ? 'rgba(246, 70, 93, 0.95)'
          : 'rgba(255, 255, 255, 0.72)';
        ctx.lineWidth = 3;
        ctx.strokeRect(x + 1.5, y + 1.5, sqSize - 3, sqSize - 3);
      }
    }

    if (this.state.showThreatMap) {
      const detailed = this.state.detailedThreatMap;
      if (detailed) {
        for (let sq = 0; sq < 64; sq++) {
          const info = detailed.squares[sq];
          if (info.control === 0 && !info.hanging) continue;
          const { x, y } = this.squareToXY(sq);
          if (info.control === 1) {
            // Blancas dominan
            ctx.fillStyle = 'rgba(56, 145, 240, 0.24)';
            ctx.fillRect(x, y, sqSize, sqSize);
          } else if (info.control === 2) {
            // Negras dominan
            ctx.fillStyle = 'rgba(214, 56, 62, 0.26)';
            ctx.fillRect(x, y, sqSize, sqSize);
          } else if (info.control === 3) {
            // Casilla en disputa (diagonal subtle stripes + amber)
            ctx.fillStyle = 'rgba(242, 182, 42, 0.32)';
            ctx.fillRect(x, y, sqSize, sqSize);
            ctx.save();
            ctx.beginPath();
            ctx.rect(x, y, sqSize, sqSize);
            ctx.clip();
            ctx.strokeStyle = 'rgba(180, 120, 12, 0.22)';
            ctx.lineWidth = 2;
            const step = Math.max(8, sqSize * 0.24);
            for (let d = -sqSize; d < sqSize * 2; d += step) {
              ctx.beginPath();
              ctx.moveTo(x + d, y);
              ctx.lineTo(x + d - sqSize, y + sqSize);
              ctx.stroke();
            }
            ctx.restore();
          }

          if (info.hanging) {
            ctx.strokeStyle = '#DC2626';
            ctx.lineWidth = Math.max(2.5, sqSize * 0.055);
            ctx.strokeRect(
              x + ctx.lineWidth * 0.5,
              y + ctx.lineWidth * 0.5,
              sqSize - ctx.lineWidth,
              sqSize - ctx.lineWidth
            );
          } else if (info.outnumbered) {
            ctx.strokeStyle = '#EA580C';
            ctx.lineWidth = Math.max(2, sqSize * 0.045);
            ctx.strokeRect(
              x + ctx.lineWidth * 0.5,
              y + ctx.lineWidth * 0.5,
              sqSize - ctx.lineWidth,
              sqSize - ctx.lineWidth
            );
          }
        }
      } else if (this.state.attackMap) {
        for (let sq = 0; sq < 64; sq++) {
          const flags = this.state.attackMap[sq];
          if (flags === 0) continue;
          const { x, y } = this.squareToXY(sq);
          if (flags === 1) {
            ctx.fillStyle = 'rgba(56, 145, 240, 0.24)';
            ctx.fillRect(x, y, sqSize, sqSize);
          } else if (flags === 2) {
            ctx.fillStyle = 'rgba(214, 56, 62, 0.26)';
            ctx.fillRect(x, y, sqSize, sqSize);
          } else if (flags === 3) {
            ctx.fillStyle = 'rgba(242, 182, 42, 0.32)';
            ctx.fillRect(x, y, sqSize, sqSize);
          }
        }
      }

      if (this.threatHoverSq !== null) {
        const { x, y } = this.squareToXY(this.threatHoverSq);
        ctx.save();
        ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
        ctx.fillRect(x, y, sqSize, sqSize);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
        ctx.lineWidth = Math.max(2, sqSize * 0.042);
        ctx.strokeRect(
          x + ctx.lineWidth * 0.5,
          y + ctx.lineWidth * 0.5,
          sqSize - ctx.lineWidth,
          sqSize - ctx.lineWidth
        );
        ctx.restore();
      }
    }

    // 3. King in Check radial glow
    if (this.state.checkSq !== null && this.state.checkSq >= 0) {
      const { x, y } = this.squareToXY(this.state.checkSq);
      const cx = x + sqSize * 0.5;
      const cy = y + sqSize * 0.5;
      const grad = ctx.createRadialGradient(cx, cy, sqSize * 0.08, cx, cy, sqSize * 0.52);
      grad.addColorStop(0, 'rgba(246, 70, 93, 0.85)');
      grad.addColorStop(0.55, 'rgba(246, 70, 93, 0.42)');
      grad.addColorStop(1, 'rgba(246, 70, 93, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(x, y, sqSize, sqSize);
    }

    // 4. Legal move dots / capture rings OR Premove target dots
    if (
      this.state.interactive &&
      this.state.selectedSq !== null &&
      this.state.legalMovesFromSelected.length > 0
    ) {
      const seenTargets = new Set<number>();
      for (const m of this.state.legalMovesFromSelected) {
        if (seenTargets.has(m.to)) continue;
        seenTargets.add(m.to);
        const { x, y } = this.squareToXY(m.to);
        const cx = x + sqSize * 0.5;
        const cy = y + sqSize * 0.5;
        const isOccupied = this.state.board[m.to] !== EMPTY || m.capturedPiece !== EMPTY;
        const isHovered = this.hoverSq === m.to;

        ctx.beginPath();
        if (isOccupied) {
          ctx.arc(cx, cy, sqSize * 0.43, 0, Math.PI * 2);
          ctx.strokeStyle = isHovered
            ? 'rgba(129, 182, 76, 0.88)'
            : 'rgba(0, 0, 0, 0.16)';
          ctx.lineWidth = Math.max(3.5, sqSize * 0.085);
          ctx.stroke();
        } else {
          ctx.arc(cx, cy, isHovered ? sqSize * 0.2 : sqSize * 0.155, 0, Math.PI * 2);
          ctx.fillStyle = isHovered
            ? 'rgba(129, 182, 76, 0.72)'
            : 'rgba(0, 0, 0, 0.15)';
          ctx.fill();
        }
      }
    } else if (
      !this.state.interactive &&
      this.state.canPremove &&
      this.state.selectedSq !== null &&
      this.state.premoveTargetsFromSelected.length > 0
    ) {
      for (const targetSq of this.state.premoveTargetsFromSelected) {
        const { x, y } = this.squareToXY(targetSq);
        const cx = x + sqSize * 0.5;
        const cy = y + sqSize * 0.5;
        const isHovered = this.hoverSq === targetSq;

        ctx.beginPath();
        ctx.arc(cx, cy, isHovered ? sqSize * 0.19 : sqSize * 0.13, 0, Math.PI * 2);
        ctx.fillStyle = isHovered
          ? 'rgba(246, 70, 93, 0.78)'
          : 'rgba(246, 70, 93, 0.46)';
        ctx.fill();
      }
    }

    // 5. Slide Progress & Fading Captured Piece
    let animT = 1;
    let easedT = 1;
    const slidingDestSquares = new Set<number>();
    if (this.slideAnim) {
      animT = Math.max(0, Math.min(1, (now - this.slideAnim.startTime) / this.slideAnim.durationMs));
      // Smooth quartic settle curve
      easedT = 1 - Math.pow(1 - animT, 4);
      for (const sp of this.slideAnim.pieces) {
        slidingDestSquares.add(sp.toSq);
      }

      if (this.slideAnim.capturedPiece !== EMPTY && animT < 0.55) {
        const capSprite = this.atlas.getSprite(this.slideAnim.capturedPiece);
        if (capSprite) {
          const { x, y } = this.squareToXY(this.slideAnim.capturedSq);
          ctx.save();
          ctx.globalAlpha = Math.max(0, 1 - animT / 0.55);
          ctx.drawImage(capSprite, x, y, sqSize, sqSize);
          ctx.restore();
        }
      }
    }

    // 6. Static Pieces + Premove Ghost Preview
    for (let sq = 0; sq < 64; sq++) {
      const p = this.state.board[sq];
      if (p === EMPTY) continue;
      if (this.drag?.active && this.drag.fromSq === sq) continue;
      if (slidingDestSquares.has(sq)) continue;

      const sprite = this.atlas.getSprite(p);
      if (!sprite) continue;
      const { x, y } = this.squareToXY(sq);
      if (this.state.premove && this.state.premove.from === sq) {
        ctx.save();
        ctx.globalAlpha = 0.45;
        ctx.drawImage(sprite, x, y, sqSize, sqSize);
        ctx.restore();
      } else {
        ctx.drawImage(sprite, x, y, sqSize, sqSize);
      }
    }

    if (this.state.premove) {
      const premovePiece = this.state.board[this.state.premove.from];
      if (premovePiece !== EMPTY && (!this.drag?.active || this.drag.fromSq !== this.state.premove.from)) {
        const ghostSprite = this.atlas.getSprite(premovePiece);
        if (ghostSprite) {
          const { x, y } = this.squareToXY(this.state.premove.to);
          ctx.save();
          ctx.globalAlpha = 0.58;
          ctx.drawImage(ghostSprite, x, y, sqSize, sqSize);
          ctx.restore();
        }
      }
    }

    // 7. Sliding Pieces (with gentle physical lift & grounding shadow)
    if (this.slideAnim) {
      const liftArc = Math.sin(Math.PI * animT);
      const scale = 1 + 0.065 * liftArc;
      const drawSize = sqSize * scale;
      const offset = (drawSize - sqSize) * 0.5;

      for (const sp of this.slideAnim.pieces) {
        const sprite = this.atlas.getSprite(sp.piece);
        if (!sprite) continue;
        const fromXY = this.squareToXY(sp.fromSq);
        const toXY = this.squareToXY(sp.toSq);
        const x = fromXY.x + (toXY.x - fromXY.x) * easedT - offset;
        const y = fromXY.y + (toXY.y - fromXY.y) * easedT - offset - liftArc * (sqSize * 0.04);

        ctx.save();
        if (liftArc > 0.05) {
          ctx.shadowColor = `rgba(0, 0, 0, ${(0.32 * liftArc).toFixed(2)})`;
          ctx.shadowBlur = 10 * liftArc;
          ctx.shadowOffsetY = 5 * liftArc;
        }
        ctx.drawImage(sprite, x, y, drawSize, drawSize);
        ctx.restore();
      }
    }

    // 8. Capture Impact Ring
    if (this.impactRing) {
      const t = Math.max(0, Math.min(1, (now - this.impactRing.startTime) / this.impactRing.durationMs));
      const { x, y } = this.squareToXY(this.impactRing.sq);
      const cx = x + sqSize * 0.5;
      const cy = y + sqSize * 0.5;
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, sqSize * (0.2 + 0.32 * t), 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(129, 182, 76, ${((1 - t) * 0.72).toFixed(2)})`;
      ctx.lineWidth = Math.max(2, sqSize * 0.05 * (1 - t));
      ctx.stroke();
      ctx.restore();
    }

    // 9. Stockfish MultiPV & Hint Arrows
    if (this.state.showArrows && this.state.pvLines.length > 0) {
      for (let i = Math.min(1, this.state.pvLines.length - 1); i >= 0; i--) {
        const line = this.state.pvLines[i];
        const firstUci = line.pvUci[0];
        if (!firstUci || firstUci.length < 4) continue;
        const fromSq = algebraicToSquare(firstUci.slice(0, 2));
        const toSq = algebraicToSquare(firstUci.slice(2, 4));
        if (fromSq < 0 || toSq < 0) continue;

        const color =
          i === 0
            ? 'rgba(129, 182, 76, 0.78)'
            : 'rgba(79, 156, 249, 0.48)';
        this.drawArrow(fromSq, toSq, sqSize, color, i === 0 ? 0.9 : 0.74);
      }
    }

    if (this.state.hintMove) {
      this.drawArrow(
        this.state.hintMove.from,
        this.state.hintMove.to,
        sqSize,
        'rgba(240, 185, 58, 0.92)',
        1.0
      );
    }

    // 10. Destination-square Vector Move Quality Medal
    if (!this.slideAnim && this.state.lastMove && this.state.lastMoveQuality) {
      const meta = getQualityMeta(this.state.lastMoveQuality);
      if (meta && meta.id !== 'buena') {
        const { x, y } = this.squareToXY(this.state.lastMove.to);
        const r = Math.max(9.5, sqSize * 0.175);
        const bx = Math.min(this.cssSize - r - 1.5, Math.max(r + 1.5, x + sqSize - r * 0.62));
        const by = Math.min(this.cssSize - r - 1.5, Math.max(r + 1.5, y + r * 0.62));
        this.drawQualityMedal(bx, by, r, meta.id, meta.color, meta.textColor, meta.symbol);
      }
    }

    // 10b. Threat Map Occupied Piece Badges (drawn clearly above pieces)
    if (this.state.showThreatMap && this.state.detailedThreatMap) {
      const detailed = this.state.detailedThreatMap;
      const badgeR = Math.max(8, sqSize * 0.145);
      for (let sq = 0; sq < 64; sq++) {
        const piece = this.state.board[sq];
        if (piece === EMPTY) continue;
        const info = detailed.squares[sq];
        if (!info.hanging && !info.outnumbered && info.control !== 3) continue;
        const { x, y } = this.squareToXY(sq);

        if (info.hanging) {
          // Crisp crimson "!" danger alert badge on top-left corner of hanging piece
          const bx = x + badgeR + 2;
          const by = y + badgeR + 2;
          ctx.save();
          ctx.shadowColor = 'rgba(0,0,0,0.4)';
          ctx.shadowBlur = 4;
          ctx.beginPath();
          ctx.arc(bx, by, badgeR, 0, Math.PI * 2);
          ctx.fillStyle = '#DC2626';
          ctx.fill();
          ctx.shadowColor = 'transparent';
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = Math.max(1.3, badgeR * 0.14);
          ctx.stroke();
          ctx.fillStyle = '#FFFFFF';
          ctx.font = `900 ${Math.round(badgeR * 1.3)}px "Inter", sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('!', bx, by + 0.5);
          ctx.restore();
        } else {
          // Split-color pill: Blue left (Blancas) | Red right (Negras)
          const wLabel = String(info.whiteAttackers);
          const bLabel = String(info.blackAttackers);
          const fontPx = Math.max(8, Math.round(sqSize * 0.14));
          const padX = Math.max(3.5, Math.round(sqSize * 0.05));
          ctx.save();
          ctx.font = `800 ${fontPx}px "JetBrains Mono", "Inter", monospace`;
          const wText = ctx.measureText(wLabel).width;
          const bText = ctx.measureText(bLabel).width;
          const leftW = Math.ceil(wText + padX * 1.5);
          const rightW = Math.ceil(bText + padX * 1.5);
          const totalW = leftW + rightW;
          const h = fontPx + 5;
          const rx = x + 2.5;
          const ry = y + 2.5;
          const rad = 3.5;

          ctx.shadowColor = 'rgba(0, 0, 0, 0.42)';
          ctx.shadowBlur = 3;
          ctx.beginPath();
          ctx.roundRect(rx, ry, totalW, h, rad);
          ctx.fillStyle = '#1E1D1B';
          ctx.fill();
          ctx.shadowColor = 'transparent';

          ctx.save();
          ctx.beginPath();
          ctx.roundRect(rx, ry, totalW, h, rad);
          ctx.clip();
          ctx.fillStyle = '#2563EB';
          ctx.fillRect(rx, ry, leftW, h);
          ctx.fillStyle = '#DC2626';
          ctx.fillRect(rx + leftW, ry, rightW, h);
          ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
          ctx.fillRect(rx + leftW - 0.5, ry, 1, h);
          ctx.restore();

          ctx.beginPath();
          ctx.roundRect(rx, ry, totalW, h, rad);
          ctx.strokeStyle = info.outnumbered ? '#FBBF24' : 'rgba(255, 255, 255, 0.85)';
          ctx.lineWidth = info.outnumbered ? 1.5 : 1;
          ctx.stroke();

          ctx.fillStyle = '#FFFFFF';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(wLabel, rx + leftW * 0.5, ry + h * 0.5 + 0.5);
          ctx.fillText(bLabel, rx + leftW + rightW * 0.5, ry + h * 0.5 + 0.5);
          ctx.restore();
        }
      }
    }

    // 10c. Checkmate Winner Crown & Loser Fallen-King Badges (iconic modern finish)
    if (
      this.state.gameStatus === GameStatus.CheckmateWhiteWin ||
      this.state.gameStatus === GameStatus.CheckmateBlackWin ||
      this.state.gameStatus === GameStatus.TimeoutWhiteWin ||
      this.state.gameStatus === GameStatus.TimeoutBlackWin
    ) {
      const winnerColor =
        this.state.gameStatus === GameStatus.CheckmateWhiteWin ||
        this.state.gameStatus === GameStatus.TimeoutWhiteWin
          ? COLOR_WHITE
          : COLOR_BLACK;
      const loserColor = winnerColor === COLOR_WHITE ? COLOR_BLACK : COLOR_WHITE;
      const winnerKingSq = this.findKingSquareOnBoard(winnerColor);
      const loserKingSq = this.findKingSquareOnBoard(loserColor);
      const badgeR = Math.max(11, sqSize * 0.195);

      if (winnerKingSq >= 0) {
        const { x, y } = this.squareToXY(winnerKingSq);
        const bx = Math.min(this.cssSize - badgeR - 1.5, Math.max(badgeR + 1.5, x + sqSize - badgeR * 0.62));
        const by = Math.min(this.cssSize - badgeR - 1.5, Math.max(badgeR + 1.5, y + badgeR * 0.62));
        this.drawOutcomeBadge(bx, by, badgeR, true);
      }
      if (loserKingSq >= 0) {
        const { x, y } = this.squareToXY(loserKingSq);
        const bx = Math.min(this.cssSize - badgeR - 1.5, Math.max(badgeR + 1.5, x + sqSize - badgeR * 0.62));
        const by = Math.min(this.cssSize - badgeR - 1.5, Math.max(badgeR + 1.5, y + badgeR * 0.62));
        this.drawOutcomeBadge(bx, by, badgeR, false);
      }
    }

    // 11. Modern Capture & Mate Burst Sparks
    for (let i = 0; i < MAX_SPARKS; i++) {
      const idx = i * SPARK_STRIDE;
      if (this.sparks[idx + 7] <= 0) continue;
      const lifeRatio = 1 - this.sparks[idx + 4] / this.sparks[idx + 5];
      const palette = ['#81B64C', '#F5F682', '#FFFFFF', '#26C2A3'];
      ctx.fillStyle = palette[i % palette.length];
      ctx.globalAlpha = Math.max(0, lifeRatio * 0.92);
      ctx.beginPath();
      ctx.arc(
        this.sparks[idx + 0],
        this.sparks[idx + 1],
        this.sparks[idx + 6] * lifeRatio,
        0,
        Math.PI * 2
      );
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // 12. Actively Dragged Piece (topmost)
    if (this.drag?.active) {
      const sprite = this.atlas.getSprite(this.drag.piece);
      if (sprite) {
        const liftSize = sqSize * 1.09;
        ctx.save();
        ctx.shadowColor = 'rgba(0, 0, 0, 0.48)';
        ctx.shadowBlur = 14;
        ctx.shadowOffsetY = 7;
        ctx.drawImage(
          sprite,
          this.drag.xCss - liftSize * 0.5,
          this.drag.yCss - liftSize * 0.5,
          liftSize,
          liftSize
        );
        ctx.restore();
      }
    }

    ctx.restore();
  }

  private findKingSquareOnBoard(color: PlayerColor): number {
    const target = color === COLOR_BLACK ? BLACK_BIT | PIECE_KING : PIECE_KING;
    for (let sq = 0; sq < 64; sq++) {
      if (this.state.board[sq] === target) return sq;
    }
    return -1;
  }

  private drawOutcomeBadge(bx: number, by: number, r: number, isWinner: boolean): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.36)';
    ctx.shadowBlur = 6;
    ctx.shadowOffsetY = 2;

    ctx.beginPath();
    ctx.arc(bx, by, r, 0, Math.PI * 2);
    ctx.fillStyle = isWinner ? '#81B64C' : '#CA3431';
    ctx.fill();

    ctx.shadowColor = 'transparent';
    ctx.lineWidth = Math.max(1.8, r * 0.14);
    ctx.strokeStyle = '#FFFFFF';
    ctx.stroke();

    ctx.fillStyle = '#FFFFFF';
    if (isWinner) {
      // Crisp 3-point victory crown
      ctx.beginPath();
      ctx.moveTo(bx - r * 0.44, by + r * 0.34);
      ctx.lineTo(bx - r * 0.48, by - r * 0.14);
      ctx.lineTo(bx - r * 0.18, by + r * 0.06);
      ctx.lineTo(bx, by - r * 0.38);
      ctx.lineTo(bx + r * 0.18, by + r * 0.06);
      ctx.lineTo(bx + r * 0.48, by - r * 0.14);
      ctx.lineTo(bx + r * 0.44, by + r * 0.34);
      ctx.closePath();
      ctx.fill();
    } else {
      // Crisp tilted checkmate / fallen-king cross-out emblem
      ctx.translate(bx, by);
      ctx.rotate(-0.35);
      ctx.beginPath();
      ctx.roundRect(-r * 0.42, -r * 0.14, r * 0.84, r * 0.28, r * 0.12);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(-r * 0.48, 0, r * 0.16, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.roundRect(-r * 0.02, -r * 0.38, r * 0.2, r * 0.76, r * 0.08);
      ctx.fill();
    }

    ctx.restore();
  }

  private drawQualityMedal(
    bx: number,
    by: number,
    r: number,
    quality: Exclude<MoveQuality, null>,
    fill: string,
    fg: string,
    fallbackSymbol: string
  ): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.38)';
    ctx.shadowBlur = 5;
    ctx.shadowOffsetY = 1.5;

    ctx.beginPath();
    ctx.arc(bx, by, r, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();

    ctx.shadowColor = 'transparent';
    ctx.lineWidth = Math.max(1.5, r * 0.13);
    ctx.strokeStyle = '#FFFFFF';
    ctx.stroke();

    if (quality === 'mejor') {
      // Crisp 5-point tournament star
      ctx.fillStyle = fg;
      const outer = r * 0.56;
      const inner = r * 0.24;
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const ang = (i * Math.PI) / 5 - Math.PI / 2;
        const rad = i % 2 === 0 ? outer : inner;
        const px = bx + Math.cos(ang) * rad;
        const py = by + Math.sin(ang) * rad;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
    } else if (quality === 'excelente') {
      // Crisp thumbs-up / checkmark symbol
      ctx.strokeStyle = fg;
      ctx.lineWidth = Math.max(2, r * 0.22);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(bx - r * 0.36, by + r * 0.02);
      ctx.lineTo(bx - r * 0.08, by + r * 0.3);
      ctx.lineTo(bx + r * 0.38, by - r * 0.26);
      ctx.stroke();
    } else if (quality === 'brillante') {
      ctx.fillStyle = fg;
      const bw = Math.max(1.8, r * 0.2);
      const bh = r * 0.56;
      for (const ox of [-r * 0.24, r * 0.24]) {
        ctx.beginPath();
        ctx.roundRect(bx + ox - bw / 2, by - r * 0.48, bw, bh, bw / 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(bx + ox, by + r * 0.34, bw * 0.58, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (quality === 'genial') {
      ctx.fillStyle = fg;
      const bw = Math.max(2, r * 0.24);
      ctx.beginPath();
      ctx.roundRect(bx - bw / 2, by - r * 0.48, bw, r * 0.58, bw / 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(bx, by + r * 0.34, bw * 0.58, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = fg;
      const fontScale = fallbackSymbol.length >= 2 ? 0.94 : 1.12;
      ctx.font = `900 ${Math.round(r * fontScale)}px "Inter", "Plus Jakarta Sans", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(fallbackSymbol, bx, by + 0.5);
    }

    ctx.restore();
  }

  private drawArrow(
    fromSq: number,
    toSq: number,
    sqSize: number,
    color: string,
    weightScale: number
  ): void {
    const ctx = this.ctx;
    const fromXY = this.squareToXY(fromSq);
    const toXY = this.squareToXY(toSq);
    const x1 = fromXY.x + sqSize * 0.5;
    const y1 = fromXY.y + sqSize * 0.5;
    const x2 = toXY.x + sqSize * 0.5;
    const y2 = toXY.y + sqSize * 0.5;

    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    if (len < 1) return;

    const ux = dx / len;
    const uy = dy / len;
    const headLen = sqSize * 0.34 * weightScale;
    const headWidth = sqSize * 0.25 * weightScale;
    const shaftWidth = sqSize * 0.145 * weightScale;

    const startX = x1 + ux * (sqSize * 0.22);
    const startY = y1 + uy * (sqSize * 0.22);
    const tipX = x2 - ux * (sqSize * 0.06);
    const tipY = y2 - uy * (sqSize * 0.06);
    const baseX = tipX - ux * headLen;
    const baseY = tipY - uy * headLen;
    const halfShaft = shaftWidth * 0.5;
    const px = -uy;
    const py = ux;

    // Clean flat single-polygon broadcast arrow with zero overlap seam
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(startX + px * halfShaft, startY + py * halfShaft);
    ctx.lineTo(baseX + px * halfShaft, baseY + py * halfShaft);
    ctx.lineTo(baseX + px * headWidth, baseY + py * headWidth);
    ctx.lineTo(tipX, tipY);
    ctx.lineTo(baseX - px * headWidth, baseY - py * headWidth);
    ctx.lineTo(baseX - px * halfShaft, baseY - py * halfShaft);
    ctx.lineTo(startX - px * halfShaft, startY - py * halfShaft);
    ctx.closePath();

    ctx.fillStyle = color;
    ctx.fill();
    ctx.restore();
  }
}
