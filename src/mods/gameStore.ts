import { createSignal } from 'solid-js';
import { classifyMove, isTacticalSacrifice } from './moveClassifier';
import { soundFx } from './soundFx';
import { StockfishClient } from './stockfishClient';
import {
  COLOR_BLACK,
  COLOR_WHITE,
  DIFFICULTY_PRESETS,
  FLAG_CASTLE_KING,
  FLAG_CASTLE_QUEEN,
  GameStatus,
  START_FEN,
  algebraicToSquare,
  type AppState,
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
} from './types';
import { ChessWasmEngine } from './wasmEngine';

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

function createGameStore() {
  let engine: ChessWasmEngine | null = null;
  let sanHelper: ChessWasmEngine | null = null;
  let previewEngine: ChessWasmEngine | null = null;
  const stockfish = new StockfishClient();

  const evalCache = new Map<string, EvalSnapshot>();

  const liveBoardBuf = new Uint8Array(64);
  const previewBoardBuf = new Uint8Array(64);
  const attackMapBuf = new Uint8Array(64);

  const [appState, setAppState] = createSignal<AppState>('title');
  const [gameMode, setGameMode] = createSignal<GameMode>('play');
  const [playerColor, setPlayerColor] = createSignal<PlayerColor>(COLOR_WHITE);
  const [difficulty, setDifficulty] = createSignal<DifficultyId>('club');
  const [themeId, setThemeId] = createSignal<string>('obsidian-gold');
  const [flipped, setFlipped] = createSignal<boolean>(false);
  const [muted, setMuted] = createSignal<boolean>(false);
  const [showArrows, setShowArrows] = createSignal<boolean>(false);
  const [showThreatMap, setShowThreatMap] = createSignal<boolean>(false);
  const [analysisEnabled, setAnalysisEnabled] = createSignal<boolean>(true);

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

  const [history, setHistory] = createSignal<MoveRecord[]>([]);
  const [viewPly, setViewPly] = createSignal<number>(0);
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

  let botMoveToken = 0;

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
    stockfish
      .analyzePosition(targetFen, activeTurn, { multiPv: 3, depth: 15 })
      .catch(() => {});
  }

  function recomputeQualities(): void {
    const h = history();
    if (h.length === 0) return;

    let changed = false;
    const next = h.map((rec, idx) => {
      const preSnap = evalCache.get(rec.fenBefore);
      const postSnap = evalCache.get(rec.fen);

      const preWhiteCp =
        preSnap?.whiteCp ?? (idx > 0 ? h[idx - 1].evalCp : 20);
      const preWhiteMate =
        preSnap?.whiteMate ?? (idx > 0 ? h[idx - 1].evalMate : null);

      const postWhiteCp = postSnap?.whiteCp ?? rec.evalCp;
      const postWhiteMate = postSnap?.whiteMate ?? rec.evalMate;

      const bestUci = preSnap?.lines[0]?.pvUci[0] ?? null;
      const secondLine = preSnap?.lines[1] ?? null;

      let quality = rec.quality;
      if (
        (postWhiteCp !== null || postWhiteMate !== null) &&
        (preWhiteCp !== null || preWhiteMate !== null)
      ) {
        quality = classifyMove({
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
        });
      }

      if (
        quality !== rec.quality ||
        postWhiteCp !== rec.evalCp ||
        postWhiteMate !== rec.evalMate
      ) {
        changed = true;
        return {
          ...rec,
          evalCp: postWhiteCp,
          evalMate: postWhiteMate,
          quality,
        };
      }
      return rec;
    });

    if (changed) {
      setHistory(next);
      setBoardVersion((v) => v + 1);
    }
  }

  function recordAndAdvance(
    moverColor: PlayerColor,
    san: string,
    uci: string,
    move: LegalMove,
    fenBefore: string,
    materialBefore: number
  ): void {
    if (!engine) return;

    const newFen = engine.exportFEN();
    const isCheckNow = engine.isInCheck();
    const statusNow = engine.getGameStatus();
    const materialAfter = engine.getMaterialScore();
    const isCastle = (move.flags & (FLAG_CASTLE_KING | FLAG_CASTLE_QUEEN)) !== 0;
    const isCapture = move.capturedPiece !== 0;

    engine.getAttackMap(attackMapBuf);
    const sacrifice = isTacticalSacrifice(
      move.movedPiece,
      move.capturedPiece,
      move.to,
      attackMapBuf,
      moverColor
    );

    const prevHistory = history();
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
      evalCp: null,
      evalMate: null,
      quality: null,
    };

    setHistory([...prevHistory, record]);
    setViewPly(ply);
    setSelectedSq(null);
    setHintMove(null);
    setLastMove({ from: move.from, to: move.to });

    syncFromEngine(true, isCapture);

    if (statusNow !== GameStatus.Playing) {
      const playerWon =
        (statusNow === GameStatus.CheckmateWhiteWin && playerColor() === COLOR_WHITE) ||
        (statusNow === GameStatus.CheckmateBlackWin && playerColor() === COLOR_BLACK);
      soundFx.playGameOver(playerWon);
      stockfish.stop();
      window.setTimeout(() => {
        if (appState() === 'playing') {
          syncBodyState('gameover');
        }
      }, 450);
    } else if (isCheckNow) {
      soundFx.playCheck();
    } else if (isCastle) {
      soundFx.playCastle();
    } else if (isCapture) {
      soundFx.playCapture();
    } else {
      soundFx.playMove();
    }
  }

  async function triggerBotMove(presetOverride?: DifficultyPreset): Promise<void> {
    if (!engine || engine.getGameStatus() !== GameStatus.Playing) return;
    const token = ++botMoveToken;
    const currentFen = engine.exportFEN();
    const botTurn = engine.getTurn();
    const preset = presetOverride ?? DIFFICULTY_PRESETS[difficulty()];

    setStockfishThinking(true);
    try {
      const result = await stockfish.searchBestMove(currentFen, botTurn, preset);
      if (token !== botMoveToken || !result || appState() !== 'playing') {
        return;
      }

      // Store preliminary eval for the human move position so it gets classified immediately
      if (!evalCache.has(currentFen) && (result.whiteCp !== null || result.whiteMate !== null)) {
        evalCache.set(currentFen, {
          fen: currentFen,
          turn: botTurn,
          depth: 8,
          nodes: 0,
          nps: 0,
          whiteCp: result.whiteCp,
          whiteMate: result.whiteMate,
          lines: [
            {
              multipv: 1,
              depth: 8,
              seldepth: 8,
              scoreCp: result.whiteCp,
              scoreMate: result.whiteMate,
              nodes: 0,
              nps: 0,
              pvUci: [result.bestmove],
              pvSan: [result.bestmove],
            },
          ],
          searching: false,
        });
        recomputeQualities();
      }

      await new Promise((r) => window.setTimeout(r, 150));
      if (token !== botMoveToken || appState() !== 'playing') {
        return;
      }

      const fenBefore = engine.exportFEN();
      const matBefore = engine.getMaterialScore();
      const played = engine.playUCI(result.bestmove);
      if (played) {
        recordAndAdvance(botTurn, played.san, played.uci, played.move, fenBefore, matBefore);
        recomputeQualities();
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
    return viewPly() >= history().length;
  }

  function canInteractWithBoard(): boolean {
    if (appState() !== 'playing') return false;
    if (!isViewingLatest()) return false;
    if (gameStatus() !== GameStatus.Playing) return false;
    if (pendingPromotion() !== null) return false;
    if (gameMode() === 'play' && turn() !== playerColor()) return false;
    return true;
  }

  function commitHumanMove(from: number, to: number, promo: number): void {
    if (!engine) return;
    soundFx.warmup();
    const moverColor = engine.getTurn();
    const fenBefore = engine.exportFEN();
    const matBefore = engine.getMaterialScore();
    const res = engine.playMove(from, to, promo);
    if (!res) return;

    recordAndAdvance(moverColor, res.san, res.uci, res.move, fenBefore, matBefore);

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

  return {
    appState,
    gameMode,
    playerColor,
    difficulty,
    themeId,
    flipped,
    muted,
    showArrows,
    showThreatMap,
    analysisEnabled,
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
    setThemeId,
    setDifficulty,
    setPlayerColor,
    setGameMode,
    setFenError,
    isViewingLatest,
    canInteractWithBoard,
    getActiveLastMoveQuality,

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
          if (!existing || snap.depth >= existing.depth) {
            evalCache.set(snap.fen, snap);
            recomputeQualities();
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

    startSession(mode: GameMode, color: PlayerColor, diff: DifficultyId): void {
      soundFx.warmup();
      botMoveToken++;
      stockfish.newGame();
      evalCache.clear();

      setGameMode(mode);
      setPlayerColor(color);
      setDifficulty(diff);
      setFlipped(mode === 'play' && color === COLOR_BLACK);
      setShowArrows(mode === 'analysis');
      setAnalysisEnabled(true);

      if (engine) {
        engine.reset();
      }
      setHistory([]);
      setViewPly(0);
      setSelectedSq(null);
      setLastMove(null);
      setHintMove(null);
      setPendingPromotion(null);
      setStockfishThinking(false);
      setFenError('');
      setEvalSnapshot(createInitialEval());
      syncFromEngine(false, false);
      syncBodyState('playing');

      if (mode === 'play' && color === COLOR_BLACK) {
        void triggerBotMove(DIFFICULTY_PRESETS[diff]);
      } else {
        runAnalysisForPosition(START_FEN, COLOR_WHITE);
      }
    },

    pauseSession(): void {
      if (appState() === 'playing') {
        stockfish.stop();
        setStockfishThinking(false);
        syncBodyState('paused');
      }
    },

    resumeSession(): void {
      if (appState() === 'paused') {
        syncBodyState('playing');
        if (
          engine &&
          gameMode() === 'play' &&
          engine.getTurn() !== playerColor() &&
          engine.getGameStatus() === GameStatus.Playing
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
      stockfish.stop();
      setStockfishThinking(false);
      syncBodyState('title');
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
      setBoardVersion((v) => v + 1);
    },

    toggleAnalysis(): void {
      const next = !analysisEnabled();
      setAnalysisEnabled(next);
      if (next) {
        if (appState() === 'playing') {
          runAnalysisForPosition(fen(), turn());
        }
      } else {
        stockfish.stop();
        setEvalSnapshot((prev) => ({ ...prev, searching: false }));
      }
    },

    selectSquare(sq: number | null): void {
      setSelectedSq(sq);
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
      const existing = evalSnapshot().lines[0]?.pvUci[0];
      if (existing && existing.length >= 4 && evalSnapshot().fen === fen()) {
        const from = algebraicToSquare(existing.slice(0, 2));
        const to = algebraicToSquare(existing.slice(2, 4));
        if (from >= 0 && to >= 0) {
          setHintMove({ from, to });
          return;
        }
      }

      const res = await stockfish.searchBestMove(fen(), turn(), DIFFICULTY_PRESETS.master);
      if (res && res.bestmove.length >= 4) {
        const from = algebraicToSquare(res.bestmove.slice(0, 2));
        const to = algebraicToSquare(res.bestmove.slice(2, 4));
        if (from >= 0 && to >= 0) {
          setHintMove({ from, to });
        }
      }
    },

    undoLastMove(): void {
      if (!engine || history().length === 0) return;
      if (appState() === 'gameover') {
        syncBodyState('playing');
      }

      botMoveToken++;
      stockfish.stop();
      setStockfishThinking(false);
      setPendingPromotion(null);
      setHintMove(null);

      const stepsToUndo =
        gameMode() === 'play' && turn() === playerColor() && history().length >= 2
          ? 2
          : 1;

      let popped = 0;
      for (let i = 0; i < stepsToUndo; i++) {
        if (engine.undo()) popped++;
      }
      if (popped === 0) return;

      const nextHistory = history().slice(0, history().length - popped);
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
      const h = history();
      const clamped = Math.max(0, Math.min(ply, h.length));
      setViewPly(clamped);
      setSelectedSq(null);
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
        setBoardVersion((v) => v + 1);
      }

      if (analysisEnabled() && appState() === 'playing') {
        runAnalysisForPosition(targetFen, targetTurn);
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
      stockfish.stop();
      evalCache.clear();
      setStockfishThinking(false);
      setFenError('');
      setGameMode('analysis');
      setShowArrows(true);
      setAnalysisEnabled(true);
      setHistory([]);
      setViewPly(0);
      setLastMove(null);
      setSelectedSq(null);
      setHintMove(null);
      setPendingPromotion(null);
      syncFromEngine(false, false);
      syncBodyState('playing');
      runAnalysisForPosition(engine.exportFEN(), engine.getTurn());
      return true;
    },

    dispose(): void {
      stockfish.dispose();
    },
  };
}

export const gameStore = createGameStore();
