import { COLOR_WHITE, type DifficultyPreset, type EvalSnapshot, type PlayerColor, type PvLine } from './types';

export interface ParsedUciInfo {
  depth: number;
  seldepth: number;
  multipv: number;
  scoreCp: number | null;
  scoreMate: number | null;
  nodes: number;
  nps: number;
  pvUci: string[];
}

export function parseUciInfoLine(line: string): ParsedUciInfo | null {
  if (!line.startsWith('info ')) return null;
  if (!line.includes(' score ') || !line.includes(' pv ')) return null;
  const tokens = line.trim().split(/\s+/);
  let depth = 0;
  let seldepth = 0;
  let multipv = 1;
  let scoreCp: number | null = null;
  let scoreMate: number | null = null;
  let nodes = 0;
  let nps = 0;
  let pvUci: string[] = [];
  let hasScore = false;

  for (let i = 1; i < tokens.length; i++) {
    const tok = tokens[i];
    if (tok === 'depth' && i + 1 < tokens.length) {
      depth = Number.parseInt(tokens[++i], 10) || 0;
    } else if (tok === 'seldepth' && i + 1 < tokens.length) {
      seldepth = Number.parseInt(tokens[++i], 10) || 0;
    } else if (tok === 'multipv' && i + 1 < tokens.length) {
      multipv = Number.parseInt(tokens[++i], 10) || 1;
    } else if (tok === 'nodes' && i + 1 < tokens.length) {
      nodes = Number.parseInt(tokens[++i], 10) || 0;
    } else if (tok === 'nps' && i + 1 < tokens.length) {
      nps = Number.parseInt(tokens[++i], 10) || 0;
    } else if (tok === 'score' && i + 2 < tokens.length) {
      const kind = tokens[i + 1];
      const val = Number.parseInt(tokens[i + 2], 10);
      if (!Number.isNaN(val)) {
        hasScore = true;
        if (kind === 'cp') {
          scoreCp = val;
          scoreMate = null;
        } else if (kind === 'mate') {
          scoreMate = val;
          scoreCp = null;
        }
      }
      i += 2;
    } else if (tok === 'pv') {
      pvUci = tokens.slice(i + 1);
      break;
    }
  }

  if (!hasScore || pvUci.length === 0) return null;
  return { depth, seldepth, multipv, scoreCp, scoreMate, nodes, nps, pvUci };
}

export function parseBestMoveLine(line: string): { bestmove: string; ponder: string | null } | null {
  if (!line.startsWith('bestmove ')) return null;
  const tokens = line.trim().split(/\s+/);
  const bestmove = tokens[1];
  if (!bestmove || bestmove === '(none)') return null;
  const ponderIdx = tokens.indexOf('ponder');
  const ponder = ponderIdx !== -1 && ponderIdx + 1 < tokens.length ? tokens[ponderIdx + 1] : null;
  return { bestmove, ponder };
}

/** Normalizes centipawn / mate scores to White's perspective */
export function normalizeScoreToWhite(
  turn: PlayerColor,
  scoreCp: number | null,
  scoreMate: number | null
): { whiteCp: number | null; whiteMate: number | null } {
  const sign = turn === COLOR_WHITE ? 1 : -1;
  return {
    whiteCp: scoreCp !== null ? scoreCp * sign : null,
    whiteMate: scoreMate !== null ? scoreMate * sign : null,
  };
}

export interface BestMoveResult {
  bestmove: string;
  ponder: string | null;
  whiteCp: number | null;
  whiteMate: number | null;
}

export type EvalListener = (snapshot: EvalSnapshot) => void;

export class StockfishClient {
  private worker: Worker | null = null;
  private ready = false;
  private readyResolvers: Array<() => void> = [];
  private initPromise: Promise<void> | null = null;

  private taskQueue: Promise<void> = Promise.resolve();
  private latestGen = 0;

  private activeMode: 'idle' | 'analyze' | 'play' = 'idle';
  private activeGen = 0;
  private isSearching = false;
  private stopWaitResolvers: Array<() => void> = [];

  private activeFen = '';
  private activeTurn: PlayerColor = COLOR_WHITE;
  private activeLines = new Map<number, PvLine>();
  private activeDepth = 0;
  private activeNodes = 0;
  private activeNps = 0;

  private evalListener: EvalListener | null = null;
  private pvSanConverter: ((fen: string, pvUci: string[]) => string[]) | null = null;
  private emitTimer: ReturnType<typeof setTimeout> | null = null;

  private pendingPlayResolve: ((res: BestMoveResult | null) => void) | null = null;
  private pendingPlayTimer: ReturnType<typeof setTimeout> | null = null;
  private currentMultiPv = -1;
  private lastSkillLevel = -1;
  private lastLimitStrength: boolean | null = null;
  private lastElo = -1;
  private pvSanCache = new Map<string, string[]>();

  setEvalListener(listener: EvalListener | null): void {
    this.evalListener = listener;
  }

  setPvSanConverter(fn: ((fen: string, pvUci: string[]) => string[]) | null): void {
    this.pvSanConverter = fn;
    this.pvSanCache.clear();
  }

  private applyEngineOptions(options: {
    multiPv: number;
    skillLevel: number;
    limitStrength: boolean;
    elo?: number;
  }): void {
    if (this.currentMultiPv !== options.multiPv) {
      this.currentMultiPv = options.multiPv;
      this.send(`setoption name MultiPV value ${options.multiPv}`);
    }
    if (this.lastSkillLevel !== options.skillLevel) {
      this.lastSkillLevel = options.skillLevel;
      this.send(`setoption name Skill Level value ${options.skillLevel}`);
    }
    if (this.lastLimitStrength !== options.limitStrength) {
      this.lastLimitStrength = options.limitStrength;
      this.send(`setoption name UCI_LimitStrength value ${options.limitStrength ? 'true' : 'false'}`);
    }
    if (options.limitStrength && options.elo !== undefined && this.lastElo !== options.elo) {
      this.lastElo = options.elo;
      this.send(`setoption name UCI_Elo value ${options.elo}`);
    }
  }

  private resolvePvSan(fen: string, pvUci: string[]): string[] {
    const trimmed = pvUci.slice(0, 8);
    if (!this.pvSanConverter || trimmed.length === 0) return trimmed;
    const key = `${fen}|${trimmed.join(' ')}`;
    const cached = this.pvSanCache.get(key);
    if (cached) return cached;

    let converted: string[];
    try {
      converted = this.pvSanConverter(fen, trimmed);
    } catch {
      converted = trimmed;
    }

    if (this.pvSanCache.size >= 96) {
      const oldest = this.pvSanCache.keys().next().value;
      if (oldest !== undefined) this.pvSanCache.delete(oldest);
    }
    this.pvSanCache.set(key, converted);
    return converted;
  }

  async init(): Promise<void> {
    if (this.ready && this.worker) return;
    if (this.initPromise) return this.initPromise;

    this.initPromise = new Promise<void>((resolve, reject) => {
      try {
        const base = (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/';
        const workerUrl = `${base}stockfish/stockfish-19-lite-single.js`;
        this.worker = new Worker(workerUrl);

        this.worker.onmessage = (ev: MessageEvent<string>) => {
          if (typeof ev.data === 'string') {
            this.handleLine(ev.data);
          }
        };
        this.worker.onerror = (err) => {
          this.initPromise = null;
          this.ready = false;
          reject(new Error(`Stockfish worker failed: ${err.message}`));
        };

        this.readyResolvers.push(resolve);
        this.send('uci');
      } catch (err) {
        this.initPromise = null;
        reject(err);
      }
    });

    return this.initPromise;
  }

  private send(cmd: string): void {
    this.worker?.postMessage(cmd);
  }

  private enqueue<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.taskQueue.then(fn, fn);
    this.taskQueue = next.then(
      () => undefined,
      () => undefined
    );
    return next;
  }

  private waitForReady(): Promise<void> {
    if (!this.worker) return Promise.resolve();
    return new Promise<void>((resolve) => {
      this.readyResolvers.push(resolve);
      this.send('isready');
    });
  }

  private waitForSearchStop(): Promise<void> {
    if (!this.worker || !this.isSearching) return Promise.resolve();
    return new Promise<void>((resolve) => {
      const timer = globalThis.setTimeout(() => {
        const idx = this.stopWaitResolvers.indexOf(done);
        if (idx !== -1) this.stopWaitResolvers.splice(idx, 1);
        this.isSearching = false;
        resolve();
      }, 700);
      const done = () => {
        globalThis.clearTimeout(timer);
        resolve();
      };
      this.stopWaitResolvers.push(done);
      this.send('stop');
    });
  }

  private cancelActivePlay(): void {
    if (this.emitTimer !== null) {
      clearTimeout(this.emitTimer);
      this.emitTimer = null;
    }
    if (this.pendingPlayTimer !== null) {
      clearTimeout(this.pendingPlayTimer);
      this.pendingPlayTimer = null;
    }
    if (this.pendingPlayResolve) {
      const resolve = this.pendingPlayResolve;
      this.pendingPlayResolve = null;
      resolve(null);
    }
  }

  private async stopInternal(): Promise<void> {
    this.cancelActivePlay();
    this.activeMode = 'idle';
    if (!this.worker) return;
    if (!this.ready) {
      await this.init();
      return;
    }
    if (this.isSearching) {
      await this.waitForSearchStop();
    }
    await this.waitForReady();
  }

  private handleLine(rawLine: string): void {
    const line = rawLine.trim();
    if (!line) return;

    if (line === 'uciok') {
      this.send('setoption name MultiPV value 3');
      this.currentMultiPv = 3;
      this.send('isready');
      return;
    }

    if (line === 'readyok') {
      this.ready = true;
      const waiters = this.readyResolvers.splice(0, this.readyResolvers.length);
      for (const w of waiters) w();
      return;
    }

    if (line.startsWith('info ')) {
      const info = parseUciInfoLine(line);
      if (!info) return;
      if (this.activeMode === 'idle' || this.activeGen !== this.latestGen) return;

      const { whiteCp, whiteMate } = normalizeScoreToWhite(
        this.activeTurn,
        info.scoreCp,
        info.scoreMate
      );

      this.activeLines.set(info.multipv, {
        multipv: info.multipv,
        depth: info.depth,
        seldepth: info.seldepth,
        scoreCp: whiteCp,
        scoreMate: whiteMate,
        nodes: info.nodes,
        nps: info.nps,
        pvUci: info.pvUci,
        pvSan: [],
      });

      this.activeDepth = Math.max(this.activeDepth, info.depth);
      this.activeNodes = Math.max(this.activeNodes, info.nodes);
      if (info.nps > 0) this.activeNps = info.nps;

      if (this.activeMode === 'analyze') {
        this.scheduleEmit(true);
      }
      return;
    }

    if (line.startsWith('bestmove ')) {
      this.isSearching = false;
      const stopWaiters = this.stopWaitResolvers.splice(0, this.stopWaitResolvers.length);
      for (const w of stopWaiters) w();

      const parsed = parseBestMoveLine(line);
      if (this.activeMode === 'play' && this.pendingPlayResolve) {
        const resolve = this.pendingPlayResolve;
        this.pendingPlayResolve = null;
        if (this.pendingPlayTimer !== null) {
          clearTimeout(this.pendingPlayTimer);
          this.pendingPlayTimer = null;
        }
        this.activeMode = 'idle';
        const topLine = this.activeLines.get(1);
        if (!parsed) {
          resolve(null);
        } else {
          resolve({
            bestmove: parsed.bestmove,
            ponder: parsed.ponder,
            whiteCp: topLine?.scoreCp ?? null,
            whiteMate: topLine?.scoreMate ?? null,
          });
        }
      } else if (this.activeMode === 'analyze') {
        this.activeMode = 'idle';
        this.emitNow(false);
      }
    }
  }

  private scheduleEmit(searching: boolean): void {
    if (this.emitTimer !== null) return;
    this.emitTimer = globalThis.setTimeout(() => {
      this.emitTimer = null;
      this.emitNow(searching);
    }, 120);
  }

  private emitNow(searching: boolean): void {
    if (!this.evalListener) return;
    const sortedLines = Array.from(this.activeLines.values())
      .sort((a, b) => a.multipv - b.multipv)
      .map((line, index) => {
        if (index >= 3) return line;
        const pvSan =
          line.pvSan.length > 0
            ? line.pvSan
            : this.resolvePvSan(this.activeFen, line.pvUci);
        return pvSan === line.pvSan ? line : { ...line, pvSan };
      });
    const primary = sortedLines[0];
    this.evalListener({
      fen: this.activeFen,
      turn: this.activeTurn,
      depth: this.activeDepth,
      nodes: this.activeNodes,
      nps: this.activeNps,
      whiteCp: primary ? primary.scoreCp : null,
      whiteMate: primary ? primary.scoreMate : null,
      lines: sortedLines,
      searching,
    });
  }

  async stop(): Promise<void> {
    this.latestGen++;
    this.cancelActivePlay();
    this.activeMode = 'idle';
    if (this.worker && this.isSearching) {
      this.send('stop');
    }
    return this.enqueue(async () => {
      await this.stopInternal();
    });
  }

  async analyzePosition(
    fen: string,
    turn: PlayerColor,
    options: { multiPv?: number; depth?: number; movetimeMs?: number } = {}
  ): Promise<void> {
    const gen = ++this.latestGen;
    this.cancelActivePlay();
    if (this.worker && this.isSearching) {
      this.send('stop');
    }

    return this.enqueue(async () => {
      await this.init();
      if (gen !== this.latestGen) return;
      await this.stopInternal();
      if (gen !== this.latestGen) return;

      const multiPv = options.multiPv ?? 3;
      const depth = options.depth ?? 13;
      const movetimeMs = options.movetimeMs;

      this.activeMode = 'analyze';
      this.activeGen = gen;
      this.activeFen = fen;
      this.activeTurn = turn;
      this.activeLines.clear();
      this.activeDepth = 0;
      this.activeNodes = 0;
      this.activeNps = 0;

      this.applyEngineOptions({
        multiPv,
        skillLevel: 20,
        limitStrength: false,
      });
      this.send(`position fen ${fen}`);
      this.isSearching = true;
      this.send(
        movetimeMs !== undefined && movetimeMs > 0
          ? `go depth ${depth} movetime ${movetimeMs}`
          : `go depth ${depth}`
      );
      this.emitNow(true);
    });
  }

  async searchBestMove(
    fen: string,
    turn: PlayerColor,
    preset: DifficultyPreset
  ): Promise<BestMoveResult | null> {
    const gen = ++this.latestGen;
    this.cancelActivePlay();
    if (this.worker && this.isSearching) {
      this.send('stop');
    }

    return this.enqueue(async () => {
      await this.init();
      if (gen !== this.latestGen) return null;
      await this.stopInternal();
      if (gen !== this.latestGen) return null;

      this.activeMode = 'play';
      this.activeGen = gen;
      this.activeFen = fen;
      this.activeTurn = turn;
      this.activeLines.clear();
      this.activeDepth = 0;
      this.activeNodes = 0;
      this.activeNps = 0;

      this.applyEngineOptions({
        multiPv: 1,
        skillLevel: preset.skillLevel,
        limitStrength: preset.limitStrength,
        elo: preset.elo,
      });

      this.send(`position fen ${fen}`);

      return new Promise<BestMoveResult | null>((resolve) => {
        if (gen !== this.latestGen) {
          resolve(null);
          return;
        }
        this.pendingPlayResolve = resolve;
        this.pendingPlayTimer = globalThis.setTimeout(() => {
          if (this.pendingPlayResolve === resolve) {
            this.send('stop');
          }
        }, preset.movetimeMs + 3000);
        this.isSearching = true;
        this.send(`go movetime ${preset.movetimeMs}`);
      });
    });
  }

  newGame(): void {
    this.pvSanCache.clear();
    if (!this.worker) return;
    this.latestGen++;
    this.cancelActivePlay();
    if (this.isSearching) {
      this.send('stop');
    }
    void this.enqueue(async () => {
      if (!this.worker) return;
      await this.stopInternal();
      this.send('ucinewgame');
      await this.waitForReady();
    });
  }

  dispose(): void {
    this.latestGen++;
    this.cancelActivePlay();
    const stopWaiters = this.stopWaitResolvers.splice(0, this.stopWaitResolvers.length);
    for (const w of stopWaiters) w();
    this.worker?.terminate();
    this.worker = null;
    this.ready = false;
    this.initPromise = null;
    this.readyResolvers = [];
    this.isSearching = false;
    this.activeMode = 'idle';
    this.currentMultiPv = -1;
    this.lastSkillLevel = -1;
    this.lastLimitStrength = null;
    this.lastElo = -1;
    this.pvSanCache.clear();
  }
}
