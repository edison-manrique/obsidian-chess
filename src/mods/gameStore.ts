import { createSignal } from 'solid-js';
import { classifyMove, computeGameAccuracy, computeMoveAccuracy } from './moveClassifier';
import { soundFx } from './soundFx';
import { StockfishClient } from './stockfishClient';
import { computeDetailedThreatMap, type DetailedThreatMap } from './threatAnalyzer';
import {
  BOARD_THEMES,
  BOT_PACE_MAP,
  COLOR_BLACK,
  COLOR_WHITE,
  DEFAULT_THEME_ID,
  DIFFICULTY_PRESETS,
  FLAG_CASTLE_KING,
  FLAG_CASTLE_QUEEN,
  GameStatus,
  PIECE_QUEEN,
  START_FEN,
  TIME_CONTROL_MAP,
  algebraicToSquare,
  type AppState,
  type BotPaceId,
  type CapturedSummary,
  type DifficultyId,
  type DifficultyPreset,
  type EvalSnapshot,
  type GameMode,
  type LegalMove,
  type MoveQuality,
  type MoveRecord,
  type PendingPromotion,
  type PlayerColor,
  type TimeControlId,
} from './types';
import { ChessWasmEngine } from './wasmEngine';

const THEME_STORAGE_KEY = 'ajedrez_chess_theme';
const PREMOVE_STORAGE_KEY = 'ajedrez_chess_premove';

const REVIEW_PRESET: DifficultyPreset = {
  id: 'master',
  label: 'Revisión',
  eloLabel: 'Análisis',
  skillLevel: 20,
  elo: 3190,
  limitStrength: false,
  depth: 9,
  movetimeMs: 220,
  multiPv: 2,
  maxCpSpread: 0,
  blunderRate: 0,
};

function loadSavedThemeId(): string {
  if (typeof window === 'undefined') return DEFAULT_THEME_ID;
  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (raw && BOARD_THEMES.some((t) => t.id === raw)) {
      return raw;
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_THEME_ID;
}

function loadSavedPremoveEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const raw = window.localStorage.getItem(PREMOVE_STORAGE_KEY);
    if (raw === '0' || raw === 'false') return false;
  } catch {
    // ignore storage errors
  }
  return true;
}

function createInitialEval(): EvalSnapshot {
  return {
    fen: START_FEN,
    turn: COLOR_WHITE,
    depth: 0,
    nodes: 0,
    nps: 0,
    whiteCp: 20,
    whiteMate: null,
    lines: [],
    searching: false,
  };
}

function createSeededStartEval(): EvalSnapshot {
  return {
    fen: START_FEN,
    turn: COLOR_WHITE,
    depth: 12,
    nodes: 0,
    nps: 0,
    whiteCp: 25,
    whiteMate: null,
    lines: [
      {
        multipv: 1,
        depth: 12,
        seldepth: 14,
        scoreCp: 25,
        scoreMate: null,
        nodes: 0,
        nps: 0,
        pvUci: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5'],
        pvSan: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5'],
      },
      {
        multipv: 2,
        depth: 12,
        seldepth: 14,
        scoreCp: 22,
        scoreMate: null,
        nodes: 0,
        nps: 0,
        pvUci: ['d2d4', 'd7d5', 'c2c4', 'e7e6', 'b1c3'],
        pvSan: ['d4', 'd5', 'c4', 'e6', 'Nc3'],
      },
      {
        multipv: 3,
        depth: 12,
        seldepth: 14,
        scoreCp: 18,
        scoreMate: null,
        nodes: 0,
        nps: 0,
        pvUci: ['g1f3', 'd7d5', 'd2d4', 'g8f6', 'c2c4'],
        pvSan: ['Nf3', 'd5', 'd4', 'Nf6', 'c4'],
      },
    ],
    searching: false,
  };
}

function createGameStore() {
  let engine: ChessWasmEngine | null = null;
  let sanHelper: ChessWasmEngine | null = null;
  let previewEngine: ChessWasmEngine | null = null;
  const stockfish = new StockfishClient();

  const evalCache = new Map<string, EvalSnapshot>([[START_FEN, createSeededStartEval()]]);
  const verifiedFens = new Set<string>([START_FEN]);
  const MAX_EVAL_CACHE = 512;

  function cacheEval(key: string, snap: EvalSnapshot, verified = false): void {
    if (evalCache.has(key)) {
      evalCache.delete(key);
    } else if (evalCache.size >= MAX_EVAL_CACHE) {
      const oldestKey = evalCache.keys().next().value;
      if (oldestKey !== undefined) {
        evalCache.delete(oldestKey);
        verifiedFens.delete(oldestKey);
      }
    }
    evalCache.set(key, snap);
    if (verified) {
      verifiedFens.add(key);
    }
  }

  const liveBoardBuf = new Uint8Array(64);
  const previewBoardBuf = new Uint8Array(64);
  const attackMapBuf = new Uint8Array(64);

  const [appState, setAppState] = createSignal<AppState>('title');
  const [gameMode, setGameMode] = createSignal<GameMode>('play');
  const [playerColor, setPlayerColor] = createSignal<PlayerColor>(COLOR_WHITE);
  const [difficulty, setDifficulty] = createSignal<DifficultyId>('club');
  const [whiteBotDifficulty, setWhiteBotDifficulty] = createSignal<DifficultyId>('club');
  const [blackBotDifficulty, setBlackBotDifficulty] = createSignal<DifficultyId>('master');
  const [botPace, setBotPace] = createSignal<BotPaceId>('normal');
  const [botBattlePaused, setBotBattlePaused] = createSignal<boolean>(false);
  const [autoFlipPvp, setAutoFlipPvp] = createSignal<boolean>(false);

  const [timeControl, setTimeControl] = createSignal<TimeControlId>('unlimited');
  const [whiteTimeMs, setWhiteTimeMs] = createSignal<number>(0);
  const [blackTimeMs, setBlackTimeMs] = createSignal<number>(0);
  let liveWhiteTimeMs = 0;
  let liveBlackTimeMs = 0;
  let clockInterval: number | null = null;
  let lastClockTickAt = 0;

  const [themeId, setThemeIdSignal] = createSignal<string>(loadSavedThemeId());
  const [flipped, setFlipped] = createSignal<boolean>(false);
  const [muted, setMuted] = createSignal<boolean>(false);
  const [showArrows, setShowArrows] = createSignal<boolean>(false);
  const [showThreatMap, setShowThreatMap] = createSignal<boolean>(false);
  const [analysisEnabled, setAnalysisEnabled] = createSignal<boolean>(true);
  const [premoveEnabled, setPremoveEnabled] = createSignal<boolean>(loadSavedPremoveEnabled());
  const [premove, setPremoveSignal] = createSignal<{ from: number; to: number; promo?: number } | null>(
    null
  );
  let livePremove: { from: number; to: number; promo?: number } | null = null;
  function setPremove(next: { from: number; to: number; promo?: number } | null): void {
    livePremove = next;
    setPremoveSignal(next);
  }

  const [boardVersion, setBoardVersion] = createSignal<number>(0);
  const [turn, setTurn] = createSignal<PlayerColor>(COLOR_WHITE);
  const [inCheck, setInCheck] = createSignal<boolean>(false);
  const [kingCheckSq, setKingCheckSq] = createSignal<number | null>(null);
  const [gameStatus, setGameStatus] = createSignal<GameStatus>(GameStatus.Playing);
  const [fen, setFen] = createSignal<string>(START_FEN);
  const [captured, setCaptured] = createSignal<CapturedSummary>({
    whiteCaptured: [],
    blackCaptured: [],
    materialBalance: 0,
  });

  const [legalMoves, setLegalMoves] = createSignal<LegalMove[]>([]);
  const [selectedSq, setSelectedSq] = createSignal<number | null>(null);
  const [lastMove, setLastMove] = createSignal<{ from: number; to: number } | null>(null);
  const [lastMoveFlags, setLastMoveFlags] = createSignal<{
    animate: boolean;
    capture: boolean;
  }>({ animate: false, capture: false });

  const [history, setHistorySignal] = createSignal<MoveRecord[]>([]);
  let liveHistory: MoveRecord[] = [];
  function setHistory(next: MoveRecord[]): void {
    liveHistory = next;
    setHistorySignal(next);
  }
  const [viewPly, setViewPlySignal] = createSignal<number>(0);
  let liveViewPly = 0;
  function setViewPly(next: number): void {
    liveViewPly = next;
    setViewPlySignal(next);
  }
  const [pendingPromotion, setPendingPromotion] = createSignal<PendingPromotion | null>(null);
  const [evalSnapshot, setEvalSnapshot] = createSignal<EvalSnapshot>(createInitialEval());
  const [hintMove, setHintMove] = createSignal<{ from: number; to: number } | null>(null);
  const [stockfishThinking, setStockfishThinking] = createSignal<boolean>(false);
  const [engineReady, setEngineReady] = createSignal<boolean>(false);
  const [arenaBytes, setArenaBytes] = createSignal<{ used: number; capacity: number }>({
    used: 0,
    capacity: 0,
  });
  const [fenError, setFenError] = createSignal<string>('');
  const [hoveredSq, setHoveredSq] = createSignal<number | null>(null);
  const [gameOverDismissed, setGameOverDismissed] = createSignal<boolean>(false);
  const [reviewProgress, setReviewProgress] = createSignal<{
    active: boolean;
    done: number;
    total: number;
  }>({ active: false, done: 0, total: 0 });

  let botMoveToken = 0;
  let hintToken = 0;
  let reviewToken = 0;
  let cachedThreatVersion = -1;
  let cachedThreatMap: DetailedThreatMap | null = null;

  function cancelPostGameReview(): void {
    reviewToken++;
    setReviewProgress({ active: false, done: 0, total: 0 });
  }

  async function runPostGameReview(): Promise<void> {
    const h = liveHistory;
    if (h.length === 0) return;

    const token = ++reviewToken;
    // Collect unique non-terminal positions that still lack a decent cached evaluation
    const pendingTasks: Array<{ fen: string; turn: PlayerColor }> = [];
    const seen = new Set<string>();
    const lastIdx = h.length - 1;
    const statusNow = gameStatus();
    const isTerminalLast = statusNow !== GameStatus.Playing;

    for (let i = 0; i < h.length; i++) {
      const rec = h[i];
      if (!seen.has(rec.fenBefore)) {
        seen.add(rec.fenBefore);
        const existing = evalCache.get(rec.fenBefore);
        if (!existing || !verifiedFens.has(rec.fenBefore) || existing.lines.length === 0) {
          pendingTasks.push({ fen: rec.fenBefore, turn: rec.color });
        }
      }
      const afterIsTerminal = isTerminalLast && i === lastIdx;
      if (!afterIsTerminal && !seen.has(rec.fen)) {
        seen.add(rec.fen);
        const existing = evalCache.get(rec.fen);
        if (!existing || !verifiedFens.has(rec.fen)) {
          const nextTurn: PlayerColor = rec.color === COLOR_WHITE ? COLOR_BLACK : COLOR_WHITE;
          pendingTasks.push({ fen: rec.fen, turn: nextTurn });
        }
      }
    }

    if (pendingTasks.length === 0) {
      recomputeQualities();
      setReviewProgress({ active: false, done: 0, total: 0 });
      return;
    }

    setReviewProgress({ active: true, done: 0, total: pendingTasks.length });
    for (let i = 0; i < pendingTasks.length; i++) {
      if (token !== reviewToken) return;
      const task = pendingTasks[i];
      try {
        const res = await stockfish.searchBestMove(task.fen, task.turn, REVIEW_PRESET);
        if (token !== reviewToken) return;
        if (res && (res.whiteCp !== null || res.whiteMate !== null)) {
          const lines =
            res.lines && res.lines.length > 0
              ? res.lines
              : [
                  {
                    multipv: 1,
                    depth: res.searchDepth,
                    seldepth: res.searchDepth,
                    scoreCp: res.whiteCp,
                    scoreMate: res.whiteMate,
                    nodes: 0,
                    nps: 0,
                    pvUci: [res.engineBestMove],
                    pvSan: [res.engineBestMove],
                  },
                ];
          cacheEval(
            task.fen,
            {
              fen: task.fen,
              turn: task.turn,
              depth: res.searchDepth,
              nodes: 0,
              nps: 0,
              whiteCp: res.whiteCp,
              whiteMate: res.whiteMate,
              lines,
              searching: false,
            },
            true
          );
          recomputeQualities(task.fen);
        }
      } catch (err) {
        console.warn('Post-game review position failed:', task.fen, err);
      }
      if (token !== reviewToken) return;
      setReviewProgress({ active: true, done: i + 1, total: pendingTasks.length });
    }

    if (token === reviewToken) {
      recomputeQualities();
      setReviewProgress({ active: false, done: pendingTasks.length, total: pendingTasks.length });
    }
  }

  function setClockValues(w: number, b: number): void {
    liveWhiteTimeMs = w;
    liveBlackTimeMs = b;
    setWhiteTimeMs(w);
    setBlackTimeMs(b);
  }

  function stopClockLoop(): void {
    if (clockInterval !== null && typeof window !== 'undefined') {
      window.clearInterval(clockInterval);
      clockInterval = null;
    }
  }

  function handleFlagFall(loser: PlayerColor): void {
    stopClockLoop();
    botMoveToken++;
    hintToken++;
    stockfish.stop();
    setStockfishThinking(false);
    setPremove(null);
    setPendingPromotion(null);
    setGameOverDismissed(false);
    setGameStatus(
      loser === COLOR_WHITE ? GameStatus.TimeoutBlackWin : GameStatus.TimeoutWhiteWin
    );
    const isPlayerWin =
      gameMode() === 'play' ? loser !== playerColor() : loser === COLOR_BLACK;
    soundFx.playGameOver(isPlayerWin, false);
    window.setTimeout(() => {
      if (appState() === 'playing') {
        syncBodyState('gameover');
        void runPostGameReview();
      }
    }, 350);
  }

  function ensureClockLoop(): void {
    if (typeof window === 'undefined') return;
    if (timeControl() === 'unlimited') {
      stopClockLoop();
      return;
    }
    if (clockInterval !== null) return;
    lastClockTickAt = performance.now();
    clockInterval = window.setInterval(() => {
      const now = performance.now();
      const dt = Math.min(250, Math.max(0, now - lastClockTickAt));
      lastClockTickAt = now;

      if (appState() !== 'playing') return;
      if (typeof document !== 'undefined' && document.hidden) return;
      if (gameMode() === 'analysis') return;
      if (gameMode() === 'bot_vs_bot' && botBattlePaused()) return;
      if (gameStatus() !== GameStatus.Playing) {
        stopClockLoop();
        return;
      }
      // In human games, start ticking after White's first move (or immediately in bot vs bot)
      if (gameMode() !== 'bot_vs_bot' && liveHistory.length === 0) return;

      const activeTurn = engine ? engine.getTurn() : turn();
      if (activeTurn === COLOR_WHITE) {
        const next = Math.max(0, liveWhiteTimeMs - dt);
        liveWhiteTimeMs = next;
        setWhiteTimeMs(next);
        if (next <= 0) handleFlagFall(COLOR_WHITE);
      } else {
        const next = Math.max(0, liveBlackTimeMs - dt);
        liveBlackTimeMs = next;
        setBlackTimeMs(next);
        if (next <= 0) handleFlagFall(COLOR_BLACK);
      }
    }, 100);
  }

  function applyIncrement(mover: PlayerColor): void {
    const tc = TIME_CONTROL_MAP[timeControl()];
    if (tc.id === 'unlimited' || tc.incrementMs <= 0) return;
    if (mover === COLOR_WHITE) {
      const next = liveWhiteTimeMs + tc.incrementMs;
      liveWhiteTimeMs = next;
      setWhiteTimeMs(next);
    } else {
      const next = liveBlackTimeMs + tc.incrementMs;
      liveBlackTimeMs = next;
      setBlackTimeMs(next);
    }
  }

  function setThemeId(id: string): void {
    const valid = BOARD_THEMES.some((t) => t.id === id) ? id : DEFAULT_THEME_ID;
    setThemeIdSignal(valid);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(THEME_STORAGE_KEY, valid);
      } catch {
        // ignore storage errors
      }
    }
    setLastMoveFlags({ animate: false, capture: false });
    setBoardVersion((v) => v + 1);
  }

  function syncBodyState(state: AppState): void {
    setAppState(state);
    if (typeof document !== 'undefined') {
      document.body.dataset.state = state;
    }
  }

  function syncFromEngine(animate: boolean, capture: boolean): void {
    if (!engine) return;
    engine.copyBoard(liveBoardBuf);
    const currentTurn = engine.getTurn();
    const check = engine.isInCheck();

    setTurn(currentTurn);
    setInCheck(check);
    setKingCheckSq(check ? engine.getKingSquare(currentTurn) : null);
    setGameStatus(engine.getGameStatus());
    setFen(engine.exportFEN());
    setCaptured(engine.getCapturedSummary());
    setLegalMoves(engine.getLegalMoves());
    setLastMoveFlags({ animate, capture });
    setBoardVersion((v) => v + 1);
  }

  function runAnalysisForPosition(targetFen: string, activeTurn: PlayerColor): void {
    if (typeof document !== 'undefined' && document.hidden) {
      return;
    }
    const isAnalysisMode = gameMode() === 'analysis';
    const minCachedDepth = isAnalysisMode ? 12 : 10;
    const cached = evalCache.get(targetFen);
    if (cached && cached.depth >= minCachedDepth) {
      cacheEval(targetFen, cached);
      stockfish.stop().catch(() => {});
      setEvalSnapshot({ ...cached, searching: false });
      recomputeQualities(targetFen);
      return;
    }

    stockfish
      .analyzePosition(targetFen, activeTurn, {
        multiPv: 3,
        depth: isAnalysisMode ? 13 : 10,
        movetimeMs: isAnalysisMode ? 1600 : 750,
      })
      .catch(() => {});
  }

  function recomputeQualities(changedFen?: string): void {
    const h = liveHistory;
    if (h.length === 0) return;

    let changed = false;
    let qualityChanged = false;
    let next: MoveRecord[] | null = null;

    for (let idx = 0; idx < h.length; idx++) {
      const rec = h[idx];
      if (
        changedFen &&
        rec.fen !== changedFen &&
        rec.fenBefore !== changedFen &&
        rec.quality !== null
      ) {
        continue;
      }

      const preSnap = evalCache.get(rec.fenBefore);
      const postSnap = evalCache.get(rec.fen);

      const preWhiteCp =
        preSnap?.whiteCp ?? (idx > 0 ? (next ? next[idx - 1] : h[idx - 1]).evalCp : 20);
      const preWhiteMate =
        preSnap?.whiteMate ?? (idx > 0 ? (next ? next[idx - 1] : h[idx - 1]).evalMate : null);

      const postWhiteCp = postSnap?.whiteCp ?? rec.evalCp;
      const postWhiteMate = postSnap?.whiteMate ?? rec.evalMate;

      const bestUci = preSnap?.lines[0]?.pvUci[0] ?? null;
      const secondLine = preSnap?.lines[1] ?? null;

      let quality = rec.quality;
      let accuracy = rec.accuracy;
      if (
        (postWhiteCp !== null || postWhiteMate !== null) &&
        (preWhiteCp !== null || preWhiteMate !== null)
      ) {
        quality = classifyMove(
          {
            moverColor: rec.color,
            playedUci: rec.uci,
            bestUci,
            preWhiteCp,
            preWhiteMate,
            secondWhiteCp: secondLine?.scoreCp ?? null,
            secondWhiteMate: secondLine?.scoreMate ?? null,
            postWhiteCp,
            postWhiteMate,
            materialDeltaWhiteCp: (rec.materialAfter - rec.materialBefore) * 100,
            isSacrificeMove: rec.isSacrifice,
          },
          engine
        );
        accuracy = computeMoveAccuracy(
          rec.color,
          preWhiteCp,
          preWhiteMate,
          postWhiteCp,
          postWhiteMate,
          engine
        );
      }

      if (
        quality !== rec.quality ||
        accuracy !== rec.accuracy ||
        postWhiteCp !== rec.evalCp ||
        postWhiteMate !== rec.evalMate
      ) {
        if (quality !== rec.quality) {
          qualityChanged = true;
          if (idx === h.length - 1 && rec.quality === null && quality === 'brillante') {
            soundFx.playBrilliant();
          }
        }
        if (!next) next = h.slice();
        next[idx] = {
          ...rec,
          evalCp: postWhiteCp,
          evalMate: postWhiteMate,
          quality,
          accuracy,
        };
        changed = true;
      }
    }

    if (changed && next) {
      setHistory(next);
      if (qualityChanged) {
        setBoardVersion((v) => v + 1);
      }
    }
  }

  function recordAndAdvance(
    moverColor: PlayerColor,
    san: string,
    uci: string,
    move: LegalMove,
    fenBefore: string,
    materialBefore: number,
    preHangingMask?: { lo: number; hi: number }
  ): void {
    if (!engine) return;

    const newFen = engine.exportFEN();
    const isCheckNow = engine.isInCheck();
    const statusNow = engine.getGameStatus();
    const materialAfter = engine.getMaterialScore();
    const isCastle = (move.flags & (FLAG_CASTLE_KING | FLAG_CASTLE_QUEEN)) !== 0;
    const isCapture = move.capturedPiece !== 0;

    // Bitboard Static Exchange Evaluation (SEE) inside AssemblyScript WASM
    const sacrifice = engine.isTacticalSacrifice(
      move.to,
      move.movedPiece,
      move.capturedPiece,
      preHangingMask
    );

    const prevHistory = liveHistory;
    const ply = prevHistory.length + 1;

    const record: MoveRecord = {
      ply,
      moveNumber: Math.ceil(ply / 2),
      color: moverColor,
      uci,
      san,
      fenBefore,
      fen: newFen,
      from: move.from,
      to: move.to,
      movedPiece: move.movedPiece,
      captured: isCapture,
      castle: isCastle,
      check: isCheckNow,
      isSacrifice: sacrifice,
      materialBefore,
      materialAfter,
      evalCp:
        statusNow === GameStatus.CheckmateWhiteWin
          ? 1500
          : statusNow === GameStatus.CheckmateBlackWin
            ? -1500
            : statusNow !== GameStatus.Playing
              ? 0
              : null,
      evalMate: null,
      quality: null,
      accuracy: null,
    };

    if (statusNow !== GameStatus.Playing) {
      const terminalWhiteCp =
        statusNow === GameStatus.CheckmateWhiteWin
          ? 1500
          : statusNow === GameStatus.CheckmateBlackWin
            ? -1500
            : 0;
      cacheEval(
        newFen,
        {
          fen: newFen,
          turn: engine.getTurn(),
          depth: 12,
          nodes: 0,
          nps: 0,
          whiteCp: terminalWhiteCp,
          whiteMate: null,
          lines: [],
          searching: false,
        },
        true
      );
    }

    setHistory([...prevHistory, record]);
    setViewPly(ply);
    setSelectedSq(null);
    setHintMove(null);
    setLastMove({ from: move.from, to: move.to });

    if (gameMode() !== 'analysis' && ply > 1) {
      applyIncrement(moverColor);
    } else if (gameMode() === 'bot_vs_bot') {
      applyIncrement(moverColor);
    }

    if (gameMode() === 'pvp' && autoFlipPvp() && statusNow === GameStatus.Playing) {
      setFlipped(engine.getTurn() === COLOR_BLACK);
    }

    syncFromEngine(true, isCapture);

    const targetFile = move.to & 7;
    const isPromotion = move.promo !== 0;
    if (statusNow !== GameStatus.Playing) {
      stopClockLoop();
      setGameOverDismissed(false);
      recomputeQualities(newFen);
      const isDraw =
        statusNow === GameStatus.Stalemate ||
        statusNow === GameStatus.DrawFiftyMove ||
        statusNow === GameStatus.DrawRepetition ||
        statusNow === GameStatus.DrawInsufficient;
      const playerWon =
        gameMode() === 'play'
          ? (statusNow === GameStatus.CheckmateWhiteWin && playerColor() === COLOR_WHITE) ||
            (statusNow === GameStatus.CheckmateBlackWin && playerColor() === COLOR_BLACK)
          : statusNow === GameStatus.CheckmateWhiteWin ||
            statusNow === GameStatus.CheckmateBlackWin;
      soundFx.playGameOver(playerWon, isDraw);
      stockfish.stop();
      window.setTimeout(() => {
        if (appState() === 'playing') {
          syncBodyState('gameover');
          void runPostGameReview();
        }
      }, 650);
    } else if (isCheckNow) {
      soundFx.playCheck(targetFile);
    } else if (isPromotion) {
      soundFx.playPromote(targetFile);
    } else if (isCastle) {
      soundFx.playCastle(targetFile);
    } else if (isCapture) {
      soundFx.playCapture(targetFile);
    } else {
      soundFx.playMove(targetFile);
    }
  }

  function getActiveBotPresetForTurn(botTurn: PlayerColor): DifficultyPreset {
    if (gameMode() === 'bot_vs_bot') {
      const id = botTurn === COLOR_WHITE ? whiteBotDifficulty() : blackBotDifficulty();
      return DIFFICULTY_PRESETS[id];
    }
    return DIFFICULTY_PRESETS[difficulty()];
  }

  async function triggerBotMove(presetOverride?: DifficultyPreset): Promise<void> {
    if (!engine || engine.getGameStatus() !== GameStatus.Playing) return;
    if (gameMode() === 'bot_vs_bot' && botBattlePaused()) return;
    const token = ++botMoveToken;
    const currentFen = engine.exportFEN();
    const botTurn = engine.getTurn();
    const basePreset = presetOverride ?? getActiveBotPresetForTurn(botTurn);

    // Clamp bot movetime safely when playing with a real clock
    let preset = basePreset;
    if (timeControl() !== 'unlimited') {
      const remaining = botTurn === COLOR_WHITE ? liveWhiteTimeMs : liveBlackTimeMs;
      if (remaining > 0 && remaining < 12_000) {
        const cappedMoveTime = Math.max(75, Math.min(basePreset.movetimeMs, Math.floor(remaining / 14)));
        preset = { ...basePreset, movetimeMs: cappedMoveTime };
      }
    }

    setStockfishThinking(true);
    const searchStartedAt = performance.now();
    try {
      const result = await stockfish.searchBestMove(currentFen, botTurn, preset);
      if (
        token !== botMoveToken ||
        !result ||
        appState() !== 'playing' ||
        (gameMode() === 'bot_vs_bot' && botBattlePaused())
      ) {
        return;
      }

      // Seed eval when bot searches deeply enough, so live quality updates immediately during play
      const isFullStrengthBot = !preset.limitStrength && preset.skillLevel >= 20;
      if (
        !verifiedFens.has(currentFen) &&
        result.searchDepth >= 5 &&
        (result.whiteCp !== null || result.whiteMate !== null)
      ) {
        cacheEval(
          currentFen,
          {
            fen: currentFen,
            turn: botTurn,
            depth: result.searchDepth,
            nodes: 0,
            nps: 0,
            whiteCp: result.whiteCp,
            whiteMate: result.whiteMate,
            lines:
              result.lines && result.lines.length > 0 && result.searchDepth >= 7
                ? result.lines
                : result.searchDepth >= 8
                  ? [
                      {
                        multipv: 1,
                        depth: result.searchDepth,
                        seldepth: result.searchDepth,
                        scoreCp: result.whiteCp,
                        scoreMate: result.whiteMate,
                        nodes: 0,
                        nps: 0,
                        pvUci: [result.engineBestMove],
                        pvSan: [result.engineBestMove],
                      },
                    ]
                  : [],
            searching: false,
          },
          isFullStrengthBot && result.searchDepth >= 9 && (result.lines?.length ?? 0) >= 2
        );
        recomputeQualities(currentFen);
      }

      // Apply natural viewing pace for Stockfish vs Stockfish (or crisp minimum delay for Play mode)
      const minDelay =
        gameMode() === 'bot_vs_bot'
          ? BOT_PACE_MAP[botPace()].minMoveDelayMs
          : livePremove !== null
            ? 0
            : 200;
      const elapsed = performance.now() - searchStartedAt;
      if (elapsed < minDelay) {
        await new Promise((r) => window.setTimeout(r, Math.ceil(minDelay - elapsed)));
        if (
          token !== botMoveToken ||
          appState() !== 'playing' ||
          (gameMode() === 'bot_vs_bot' && botBattlePaused()) ||
          engine.getGameStatus() !== GameStatus.Playing
        ) {
          return;
        }
      }

      const fenBefore = engine.exportFEN();
      const matBefore = engine.getMaterialScore();
      const preHanging = engine.getHangingMask(botTurn);
      const played = engine.playUCI(result.bestmove);
      if (played) {
        recordAndAdvance(
          botTurn,
          played.san,
          played.uci,
          played.move,
          fenBefore,
          matBefore,
          preHanging
        );
        recomputeQualities(engine.exportFEN());

        if (gameMode() === 'bot_vs_bot') {
          if (engine.getGameStatus() === GameStatus.Playing && appState() === 'playing' && !botBattlePaused()) {
            void triggerBotMove();
          }
          return;
        }

        // Execute queued premove immediately if legal in the new position
        const queued = livePremove;
        if (queued !== null) {
          setPremove(null);
          if (
            engine.getGameStatus() === GameStatus.Playing &&
            premoveEnabled() &&
            gameMode() === 'play' &&
            engine.getTurn() === playerColor() &&
            appState() === 'playing' &&
            isViewingLatest()
          ) {
            const legals = engine.getLegalMoves();
            const match = legals.find(
              (m) =>
                m.from === queued.from &&
                m.to === queued.to &&
                (m.promo === 0 || m.promo === (queued.promo || PIECE_QUEEN))
            );
            if (match) {
              commitHumanMove(match.from, match.to, match.promo);
              return;
            }
          }
          setBoardVersion((v) => v + 1);
        }

        if (engine.getGameStatus() === GameStatus.Playing && analysisEnabled()) {
          runAnalysisForPosition(engine.exportFEN(), engine.getTurn());
        }
      } else {
        console.warn('Stockfish returned illegal move:', result.bestmove, currentFen);
      }
    } catch (err) {
      console.error('Stockfish search failed:', err);
    } finally {
      if (token === botMoveToken) {
        setStockfishThinking(false);
      }
    }
  }

  function isViewingLatest(): boolean {
    return liveViewPly >= liveHistory.length;
  }

  function canInteractWithBoard(): boolean {
    if (appState() !== 'playing') return false;
    if (!isViewingLatest()) return false;
    if (gameStatus() !== GameStatus.Playing) return false;
    if (pendingPromotion() !== null) return false;
    if (gameMode() === 'bot_vs_bot') return false;
    if (gameMode() === 'play' && turn() !== playerColor()) return false;
    return true;
  }

  function canPremoveNow(): boolean {
    if (appState() !== 'playing') return false;
    if (!isViewingLatest()) return false;
    if (gameStatus() !== GameStatus.Playing) return false;
    if (pendingPromotion() !== null) return false;
    if (!premoveEnabled() || gameMode() !== 'play') return false;
    return turn() !== playerColor();
  }

  function commitHumanMove(from: number, to: number, promo: number): void {
    if (!engine) return;
    soundFx.warmup();
    const moverColor = engine.getTurn();
    const fenBefore = engine.exportFEN();
    const matBefore = engine.getMaterialScore();
    const preHanging = engine.getHangingMask(moverColor);
    const res = engine.playMove(from, to, promo);
    if (!res) return;

    hintToken++;
    setPremove(null);
    recordAndAdvance(
      moverColor,
      res.san,
      res.uci,
      res.move,
      fenBefore,
      matBefore,
      preHanging
    );

    if (engine.getGameStatus() === GameStatus.Playing) {
      if (gameMode() === 'play' && engine.getTurn() !== playerColor()) {
        void triggerBotMove();
      } else if (analysisEnabled()) {
        runAnalysisForPosition(engine.exportFEN(), engine.getTurn());
      }
    }
  }

  function getActiveLastMoveQuality(): MoveQuality {
    const ply = viewPly();
    if (ply <= 0) return null;
    const rec = history()[ply - 1];
    return rec?.quality ?? null;
  }

  function getAccuracySummary(): { white: number | null; black: number | null } {
    const h = history();
    const wAccs: Array<number | null> = [];
    const bAccs: Array<number | null> = [];
    for (const rec of h) {
      if (rec.accuracy !== null) {
        if (rec.color === COLOR_WHITE) wAccs.push(rec.accuracy);
        else bAccs.push(rec.accuracy);
      }
    }
    return {
      white: computeGameAccuracy(wAccs),
      black: computeGameAccuracy(bAccs),
    };
  }

  return {
    appState,
    gameMode,
    playerColor,
    difficulty,
    whiteBotDifficulty,
    blackBotDifficulty,
    botPace,
    botBattlePaused,
    autoFlipPvp,
    timeControl,
    whiteTimeMs,
    blackTimeMs,
    themeId,
    flipped,
    muted,
    showArrows,
    showThreatMap,
    analysisEnabled,
    premoveEnabled,
    premove,
    boardVersion,
    turn,
    inCheck,
    kingCheckSq,
    gameStatus,
    fen,
    captured,
    legalMoves,
    selectedSq,
    lastMove,
    lastMoveFlags,
    history,
    viewPly,
    pendingPromotion,
    evalSnapshot,
    hintMove,
    stockfishThinking,
    engineReady,
    arenaBytes,
    fenError,
    hoveredSq,
    setHoveredSq,
    gameOverDismissed,
    reviewProgress,
    runPostGameReview,
    dismissGameOverModal(): void {
      setGameOverDismissed(true);
    },
    reopenGameOverModal(): void {
      setGameOverDismissed(false);
    },
    setThemeId,
    setDifficulty,
    setWhiteBotDifficulty,
    setBlackBotDifficulty,
    setBotPace,
    setAutoFlipPvp,
    setTimeControl,
    setPlayerColor,
    setGameMode,
    setFenError,
    isViewingLatest,
    canInteractWithBoard,
    canPremoveNow,
    getActiveLastMoveQuality,
    getAccuracySummary,

    async bootstrap(): Promise<void> {
      const [mainEngine, sanEngine, prevEngine] = await Promise.all([
        ChessWasmEngine.create(),
        ChessWasmEngine.create(),
        ChessWasmEngine.create(),
      ]);
      engine = mainEngine;
      sanHelper = sanEngine;
      previewEngine = prevEngine;

      const stats = mainEngine.getArenaStats();
      setArenaBytes({ used: stats.usedBytes, capacity: stats.capacityBytes });

      stockfish.setPvSanConverter((posFen, pvUci) =>
        sanHelper ? sanHelper.convertPvToSan(posFen, pvUci, 8) : pvUci.slice(0, 8)
      );

      stockfish.setEvalListener((snap) => {
        setEvalSnapshot(snap);
        if (snap.depth >= 6 && (snap.whiteCp !== null || snap.whiteMate !== null)) {
          const existing = evalCache.get(snap.fen);
          const isDeepVerified = !snap.searching && snap.depth >= 9 && snap.lines.length >= 2;
          if (!existing || snap.depth >= existing.depth || isDeepVerified || !snap.searching) {
            cacheEval(snap.fen, snap, isDeepVerified);
            if (!snap.searching || snap.depth === 8 || !existing) {
              recomputeQualities(snap.fen);
            }
          }
        }
      });

      syncFromEngine(false, false);
      setEngineReady(true);

      stockfish.init().catch((err) => {
        console.error('Stockfish worker failed to initialize:', err);
      });

      if (typeof window !== 'undefined') {
        const params = new URLSearchParams(window.location.search);
        if (params.get('autostart') === '1') {
          this.startSession('play', COLOR_WHITE, 'club');
        } else {
          syncBodyState('title');
        }
      }
    },

    getActiveBoardBytes(): Uint8Array {
      if (viewPly() < history().length && previewEngine) {
        return previewBoardBuf;
      }
      return liveBoardBuf;
    },

    getAttackMapBytes(): Uint8Array | null {
      if (!showThreatMap() || !engine) return null;
      if (viewPly() < history().length && previewEngine) {
        previewEngine.getAttackMap(attackMapBuf);
        return attackMapBuf;
      }
      engine.getAttackMap(attackMapBuf);
      return attackMapBuf;
    },

    getDetailedThreatMap(): DetailedThreatMap | null {
      if (!showThreatMap()) return null;
      const ver = boardVersion();
      if (cachedThreatMap && cachedThreatVersion === ver) {
        return cachedThreatMap;
      }
      const boardBytes =
        viewPly() < history().length && previewEngine ? previewBoardBuf : liveBoardBuf;
      cachedThreatMap = computeDetailedThreatMap(boardBytes);
      cachedThreatVersion = ver;
      return cachedThreatMap;
    },

    toggleBotBattlePaused(): void {
      if (gameMode() !== 'bot_vs_bot' || gameStatus() !== GameStatus.Playing) return;
      const next = !botBattlePaused();
      setBotBattlePaused(next);
      if (next) {
        botMoveToken++;
        stockfish.stop();
        setStockfishThinking(false);
      } else if (appState() === 'playing') {
        lastClockTickAt = performance.now();
        void triggerBotMove();
      }
    },

    toggleAutoFlipPvp(): void {
      setAutoFlipPvp((v) => !v);
    },

    startSession(
      mode: GameMode,
      color: PlayerColor,
      diff: DifficultyId,
      opts?: {
        timeControl?: TimeControlId;
        whiteBotDifficulty?: DifficultyId;
        blackBotDifficulty?: DifficultyId;
        botPace?: BotPaceId;
        autoFlipPvp?: boolean;
      }
    ): void {
      soundFx.warmup();
      botMoveToken++;
      hintToken++;
      cancelPostGameReview();
      setGameOverDismissed(false);
      stopClockLoop();
      stockfish.newGame();

      const nextTc = opts?.timeControl ?? timeControl();
      if (opts?.timeControl) setTimeControl(opts.timeControl);
      if (opts?.whiteBotDifficulty) setWhiteBotDifficulty(opts.whiteBotDifficulty);
      if (opts?.blackBotDifficulty) setBlackBotDifficulty(opts.blackBotDifficulty);
      if (opts?.botPace) setBotPace(opts.botPace);
      if (opts?.autoFlipPvp !== undefined) setAutoFlipPvp(opts.autoFlipPvp);

      const tcPreset = TIME_CONTROL_MAP[nextTc];
      setClockValues(tcPreset.initialMs, tcPreset.initialMs);
      setBotBattlePaused(false);

      setGameMode(mode);
      setPlayerColor(color);
      setDifficulty(diff);
      setFlipped(mode === 'play' && color === COLOR_BLACK);
      setShowArrows(mode === 'analysis');
      setAnalysisEnabled(mode !== 'bot_vs_bot' ? true : analysisEnabled());

      if (engine) {
        engine.reset();
      }
      cachedThreatVersion = -1;
      setHistory([]);
      setViewPly(0);
      setSelectedSq(null);
      setPremove(null);
      setLastMove(null);
      setHintMove(null);
      setPendingPromotion(null);
      setStockfishThinking(false);
      setFenError('');
      setEvalSnapshot(createInitialEval());
      syncFromEngine(false, false);
      syncBodyState('playing');

      if (mode !== 'analysis' && tcPreset.initialMs > 0) {
        ensureClockLoop();
      }

      if (mode === 'bot_vs_bot') {
        void triggerBotMove();
      } else if (mode === 'play' && color === COLOR_BLACK) {
        void triggerBotMove(DIFFICULTY_PRESETS[diff]);
      } else {
        runAnalysisForPosition(START_FEN, COLOR_WHITE);
      }
    },

    pauseSession(): void {
      if (appState() === 'playing') {
        botMoveToken++;
        stockfish.stop();
        setStockfishThinking(false);
        syncBodyState('paused');
      }
    },

    resumeSession(): void {
      if (appState() === 'paused') {
        syncBodyState('playing');
        lastClockTickAt = performance.now();
        if (timeControl() !== 'unlimited' && gameMode() !== 'analysis') {
          ensureClockLoop();
        }
        if (
          engine &&
          gameStatus() === GameStatus.Playing &&
          ((gameMode() === 'play' && engine.getTurn() !== playerColor()) ||
            (gameMode() === 'bot_vs_bot' && !botBattlePaused()))
        ) {
          void triggerBotMove();
        } else if (analysisEnabled() && engine) {
          const viewingHistory = viewPly() < history().length;
          const targetFen = viewingHistory ? fen() : engine.exportFEN();
          const targetTurn = viewingHistory ? turn() : engine.getTurn();
          runAnalysisForPosition(targetFen, targetTurn);
        }
      }
    },

    returnToTitle(): void {
      botMoveToken++;
      hintToken++;
      cancelPostGameReview();
      setGameOverDismissed(false);
      stopClockLoop();
      stockfish.stop();
      setBotBattlePaused(false);
      setPremove(null);
      setStockfishThinking(false);
      syncBodyState('title');
    },

    setVisibilityPaused(hidden: boolean): void {
      if (hidden) {
        botMoveToken++;
        hintToken++;
        stockfish.stop().catch(() => {});
        setStockfishThinking(false);
        return;
      }
      if (appState() !== 'playing' || !engine) return;
      lastClockTickAt = performance.now();
      if (
        engine.getGameStatus() === GameStatus.Playing &&
        ((gameMode() === 'play' && engine.getTurn() !== playerColor()) ||
          (gameMode() === 'bot_vs_bot' && !botBattlePaused()))
      ) {
        void triggerBotMove();
      } else if (
        analysisEnabled() &&
        (gameStatus() === GameStatus.Playing || !isViewingLatest())
      ) {
        runAnalysisForPosition(fen(), turn());
      }
    },

    toggleMute(): void {
      const next = !muted();
      setMuted(next);
      soundFx.setMuted(next);
    },

    toggleFlip(): void {
      setFlipped((f) => !f);
    },

    toggleArrows(): void {
      setShowArrows((v) => !v);
    },

    toggleThreatMap(): void {
      setShowThreatMap((v) => !v);
      setLastMoveFlags({ animate: false, capture: false });
      setBoardVersion((v) => v + 1);
    },

    togglePremoveEnabled(): void {
      const next = !premoveEnabled();
      setPremoveEnabled(next);
      if (!next) {
        setPremove(null);
      }
      if (typeof window !== 'undefined') {
        try {
          window.localStorage.setItem(PREMOVE_STORAGE_KEY, next ? '1' : '0');
        } catch {
          // ignore
        }
      }
      setLastMoveFlags({ animate: false, capture: false });
      setBoardVersion((v) => v + 1);
    },

    toggleAnalysis(): void {
      const next = !analysisEnabled();
      setAnalysisEnabled(next);
      if (next) {
        if (
          appState() === 'playing' &&
          (gameStatus() === GameStatus.Playing || !isViewingLatest())
        ) {
          runAnalysisForPosition(fen(), turn());
        }
      } else {
        stockfish.stop();
        setEvalSnapshot((prev) => ({ ...prev, searching: false }));
      }
    },

    selectSquare(sq: number | null): void {
      setLastMoveFlags({ animate: false, capture: false });
      setSelectedSq(sq);
    },

    getPremoveTargets(fromSq: number | null): number[] {
      if (!engine || fromSq === null || !canPremoveNow()) return [];
      return engine.getPremoveTargets(fromSq, playerColor());
    },

    setPremoveMove(from: number, to: number): void {
      if (!engine || !canPremoveNow()) return;
      const targets = engine.getPremoveTargets(from, playerColor());
      if (!targets.includes(to)) return;
      const piece = engine.getPieceAt(from);
      const pt = piece & 7;
      const toRank = to >> 3;
      const isPromo =
        pt === 1 &&
        ((playerColor() === COLOR_WHITE && toRank === 7) ||
          (playerColor() === COLOR_BLACK && toRank === 0));
      setPremove({ from, to, promo: isPromo ? PIECE_QUEEN : 0 });
      soundFx.playPremove(to & 7);
      setLastMoveFlags({ animate: false, capture: false });
      setSelectedSq(null);
      setBoardVersion((v) => v + 1);
    },

    clearPremove(): void {
      if (premove() !== null) {
        setPremove(null);
        setLastMoveFlags({ animate: false, capture: false });
        setBoardVersion((v) => v + 1);
      }
    },

    attemptMove(from: number, to: number): void {
      if (!canInteractWithBoard() || !engine) return;
      const candidates = legalMoves().filter((m) => m.from === from && m.to === to);
      if (candidates.length === 0) return;

      if (candidates.some((m) => m.promo !== 0)) {
        setPendingPromotion({ from, to, color: turn() });
        return;
      }

      commitHumanMove(from, to, 0);
    },

    confirmPromotion(promoPieceType: number): void {
      const pending = pendingPromotion();
      if (!pending) return;
      setPendingPromotion(null);
      commitHumanMove(pending.from, pending.to, promoPieceType);
    },

    cancelPromotion(): void {
      setPendingPromotion(null);
      setSelectedSq(null);
    },

    async requestHint(): Promise<void> {
      if (!canInteractWithBoard()) return;
      const targetFen = fen();
      const targetTurn = turn();
      const existing = evalSnapshot().lines[0]?.pvUci[0];
      if (existing && existing.length >= 4 && evalSnapshot().fen === targetFen) {
        const from = algebraicToSquare(existing.slice(0, 2));
        const to = algebraicToSquare(existing.slice(2, 4));
        if (from >= 0 && to >= 0) {
          setHintMove({ from, to });
          return;
        }
      }

      const token = ++hintToken;
      const res = await stockfish.searchBestMove(targetFen, targetTurn, DIFFICULTY_PRESETS.master);
      if (token !== hintToken || !canInteractWithBoard() || fen() !== targetFen) {
        return;
      }
      if (res && res.bestmove.length >= 4) {
        const from = algebraicToSquare(res.bestmove.slice(0, 2));
        const to = algebraicToSquare(res.bestmove.slice(2, 4));
        if (from >= 0 && to >= 0) {
          setHintMove({ from, to });
        }
      }
      if (analysisEnabled()) {
        runAnalysisForPosition(targetFen, targetTurn);
      }
    },

    undoLastMove(): void {
      if (!engine || liveHistory.length === 0) return;
      cancelPostGameReview();
      setGameOverDismissed(false);
      if (appState() === 'gameover') {
        syncBodyState('playing');
      }

      botMoveToken++;
      hintToken++;
      stockfish.stop();
      setStockfishThinking(false);
      setPendingPromotion(null);
      setPremove(null);
      setHintMove(null);

      const stepsToUndo =
        gameMode() === 'play' && engine.getTurn() === playerColor() && liveHistory.length >= 2
          ? 2
          : 1;

      let popped = 0;
      for (let i = 0; i < stepsToUndo; i++) {
        if (engine.undo()) popped++;
      }
      if (popped === 0) return;

      const nextHistory = liveHistory.slice(0, liveHistory.length - popped);
      setHistory(nextHistory);
      setViewPly(nextHistory.length);
      const prev = nextHistory[nextHistory.length - 1];
      setLastMove(prev ? { from: prev.from, to: prev.to } : null);
      setSelectedSq(null);
      syncFromEngine(false, false);

      if (analysisEnabled() && engine) {
        runAnalysisForPosition(engine.exportFEN(), engine.getTurn());
      }
    },

    jumpToPly(ply: number): void {
      const h = liveHistory;
      const clamped = Math.max(0, Math.min(ply, h.length));
      hintToken++;
      setViewPly(clamped);
      setSelectedSq(null);
      if (clamped < h.length) {
        setPremove(null);
      }
      setHintMove(null);

      let targetFen = START_FEN;
      let targetTurn: PlayerColor = COLOR_WHITE;

      if (clamped === h.length) {
        const last = h[h.length - 1];
        setLastMove(last ? { from: last.from, to: last.to } : null);
        syncFromEngine(false, false);
        if (engine) {
          targetFen = engine.exportFEN();
          targetTurn = engine.getTurn();
        }
      } else if (previewEngine) {
        targetFen = clamped === 0 ? START_FEN : h[clamped - 1].fen;
        previewEngine.loadFEN(targetFen);
        previewEngine.copyBoard(previewBoardBuf);
        targetTurn = previewEngine.getTurn();
        setTurn(targetTurn);
        const check = previewEngine.isInCheck();
        setInCheck(check);
        setKingCheckSq(check ? previewEngine.getKingSquare(targetTurn) : null);
        setFen(targetFen);
        setCaptured(previewEngine.getCapturedSummary());
        const rec = clamped > 0 ? h[clamped - 1] : null;
        setLastMove(rec ? { from: rec.from, to: rec.to } : null);
        setLastMoveFlags({ animate: false, capture: false });
        setBoardVersion((v) => v + 1);
      }

      if (analysisEnabled() && appState() === 'playing') {
        runAnalysisForPosition(targetFen, targetTurn);
      } else if (appState() === 'gameover' && gameOverDismissed()) {
        const cached = evalCache.get(targetFen);
        if (cached) {
          setEvalSnapshot({ ...cached, searching: false });
        }
        if (analysisEnabled() && !reviewProgress().active && (!cached || !verifiedFens.has(targetFen))) {
          runAnalysisForPosition(targetFen, targetTurn);
        }
      }
    },

    loadCustomFen(rawFen: string): boolean {
      if (!engine) return false;
      const clean = rawFen.trim();
      if (!engine.loadFEN(clean)) {
        setFenError('Cadena FEN inválida. Revisa las piezas y el turno.');
        return false;
      }

      botMoveToken++;
      hintToken++;
      cancelPostGameReview();
      setGameOverDismissed(false);
      stockfish.stop();
      setStockfishThinking(false);
      setFenError('');
      setGameMode('analysis');
      setShowArrows(true);
      setAnalysisEnabled(true);
      setHistory([]);
      setViewPly(0);
      setLastMove(null);
      setSelectedSq(null);
      setPremove(null);
      setHintMove(null);
      setPendingPromotion(null);
      syncFromEngine(false, false);
      syncBodyState('playing');
      runAnalysisForPosition(engine.exportFEN(), engine.getTurn());
      return true;
    },

    exportPGN(): string {
      const h = liveHistory;
      const modeLabel =
        gameMode() === 'play'
          ? 'Partida contra Stockfish 19 Lite'
          : gameMode() === 'pvp'
            ? 'Persona vs Persona'
            : gameMode() === 'bot_vs_bot'
              ? `Stockfish (${DIFFICULTY_PRESETS[whiteBotDifficulty()].label}) vs Stockfish (${DIFFICULTY_PRESETS[blackBotDifficulty()].label})`
              : 'Estudio de análisis';
      const status = gameStatus();
      const result =
        status === GameStatus.CheckmateWhiteWin || status === GameStatus.TimeoutWhiteWin
          ? '1-0'
          : status === GameStatus.CheckmateBlackWin || status === GameStatus.TimeoutBlackWin
            ? '0-1'
            : status === GameStatus.Playing
              ? '*'
              : '1/2-1/2';

      const headers = [
        `[Event "${modeLabel}"]`,
        `[Site "Ajedrez"]`,
        `[Result "${result}"]`,
      ];
      if (h.length > 0 && h[0].fenBefore !== START_FEN) {
        headers.push('[SetUp "1"]');
        headers.push(`[FEN "${h[0].fenBefore}"]`);
      }

      const bodyTokens: string[] = [];
      for (let i = 0; i < h.length; i++) {
        const rec = h[i];
        if (rec.color === COLOR_WHITE) {
          bodyTokens.push(`${rec.moveNumber}. ${rec.san}`);
        } else if (i === 0) {
          bodyTokens.push(`${rec.moveNumber}... ${rec.san}`);
        } else {
          bodyTokens.push(rec.san);
        }
      }
      bodyTokens.push(result);
      return `${headers.join('\n')}\n\n${bodyTokens.join(' ')}`;
    },

    dispose(): void {
      stopClockLoop();
      stockfish.dispose();
    },
  };
}

export const gameStore = createGameStore();
