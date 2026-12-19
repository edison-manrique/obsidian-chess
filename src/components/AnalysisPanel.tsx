import { For, Show, createEffect, createMemo, createSignal, onCleanup } from 'solid-js';
import { gameStore } from '../mods/gameStore';
import { getQualityMeta } from '../mods/moveClassifier';
import { pieceNameEs } from '../mods/threatAnalyzer';
import {
  BOARD_THEMES,
  BOT_PACE_PRESETS,
  COLOR_BLACK,
  COLOR_WHITE,
  DIFFICULTY_LIST,
  TIME_CONTROLS,
  squareToAlgebraic,
  type BotPaceId,
  type DifficultyId,
  type MoveQuality,
  type MoveRecord,
  type TimeControlId,
} from '../mods/types';
import styles from '../styles/Panels.modular.css';
import { BrandMark } from './BrandMark';

function copyToClipboard(text: string): void {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(text).catch(() => {
      fallbackCopy(text);
    });
    return;
  }
  fallbackCopy(text);
}

function fallbackCopy(text: string): void {
  if (typeof document === 'undefined') return;
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.left = '-9999px';
  document.body.appendChild(textarea);
  textarea.select();
  try {
    document.execCommand('copy');
  } catch {
    // Ignore restricted clipboard errors
  }
  document.body.removeChild(textarea);
}

interface MovePair {
  moveNumber: number;
  white: MoveRecord;
  black?: MoveRecord;
}

function formatLineScore(cp: number | null, mate: number | null): string {
  if (mate !== null) {
    return mate > 0 ? `+M${mate}` : `-M${Math.abs(mate)}`;
  }
  if (cp === null) return '0.00';
  const pawns = cp / 100;
  return `${pawns >= 0 ? '+' : ''}${pawns.toFixed(2)}`;
}

function qualityCssClass(q: MoveQuality): string {
  if (q === 'brillante') return styles.qualityBrillante;
  if (q === 'genial') return styles.qualityGenial;
  if (q === 'mejor') return styles.qualityMejor;
  if (q === 'excelente') return styles.qualityExcelente;
  if (q === 'buena') return styles.qualityBuena;
  if (q === 'imprecision') return styles.qualityImprecision;
  if (q === 'error') return styles.qualityError;
  if (q === 'grave') return styles.qualityGrave;
  return '';
}

function shouldShowTableBadge(q: MoveQuality): boolean {
  return q !== null && q !== 'buena';
}

export function AnalysisPanel() {
  const [fenEdit, setFenEdit] = createSignal<{ baseFen: string; value: string } | null>(null);
  const [copiedFen, setCopiedFen] = createSignal(false);
  const [copiedPgn, setCopiedPgn] = createSignal(false);
  const [themePickerOpen, setThemePickerOpen] = createSignal(false);
  let scrollEl: HTMLDivElement | undefined;
  let themeBtnEl: HTMLButtonElement | undefined;
  let themePopoverEl: HTMLDivElement | undefined;

  const displayedFen = () => {
    const draft = fenEdit();
    const current = gameStore.fen();
    return draft && draft.baseFen === current ? draft.value : current;
  };

  if (typeof window !== 'undefined') {
    const onPointerDown = (ev: PointerEvent) => {
      if (!themePickerOpen()) return;
      const target = ev.target as Node | null;
      if (!target) return;
      if (themePopoverEl?.contains(target) || themeBtnEl?.contains(target)) {
        return;
      }
      setThemePickerOpen(false);
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (themePickerOpen() && ev.key === 'Escape') {
        ev.stopPropagation();
        setThemePickerOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown, true);
    onCleanup(() => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown, true);
    });
  }

  createEffect(
    () => [gameStore.history().length, gameStore.viewPly()] as const,
    ([len, ply]) => {
      if (!scrollEl) return;
      if (ply <= 0) {
        scrollEl.scrollTop = 0;
        return;
      }
      if (ply === len) {
        scrollEl.scrollTop = scrollEl.scrollHeight;
        return;
      }
      const activeBtn = scrollEl.querySelector<HTMLElement>('[data-active-ply="true"]');
      activeBtn?.scrollIntoView({ block: 'nearest' });
    }
  );

  const movePairs = createMemo<MovePair[]>(() => {
    const h = gameStore.history();
    const pairs: MovePair[] = [];
    for (let i = 0; i < h.length; i += 2) {
      pairs.push({
        moveNumber: Math.floor(i / 2) + 1,
        white: h[i],
        black: h[i + 1],
      });
    }
    return pairs;
  });

  const activeViewedMove = createMemo<MoveRecord | null>(() => {
    const ply = gameStore.viewPly();
    if (ply <= 0) return null;
    return gameStore.history()[ply - 1] ?? null;
  });

  const hoveredThreatDetail = createMemo(() => {
    if (!gameStore.showThreatMap()) return null;
    const sq = gameStore.hoveredSq();
    if (sq === null || sq < 0 || sq > 63) return null;
    // Track boardVersion so stepping moves refreshes the piece breakdown live
    void gameStore.boardVersion();
    const map = gameStore.getDetailedThreatMap();
    if (!map) return null;
    const board = gameStore.getActiveBoardBytes();
    const info = map.squares[sq];
    const pieceCode = board[sq];
    return {
      alg: squareToAlgebraic(sq),
      pieceLabel: pieceNameEs(pieceCode),
      whiteCount: info.whiteAttackers,
      blackCount: info.blackAttackers,
      whiteSources: info.whiteSources,
      blackSources: info.blackSources,
      hanging: info.hanging,
    };
  });

  const qualitySummaryItems = createMemo(() => {
    const counts = {
      brillante: 0,
      genial: 0,
      mejor: 0,
      excelente: 0,
      imprecision: 0,
      error: 0,
      grave: 0,
    };
    const filterToPlayer = gameStore.gameMode() === 'play';
    const myColor = gameStore.playerColor();
    for (const mv of gameStore.history()) {
      if (filterToPlayer && mv.color !== myColor) continue;
      const q = mv.quality;
      if (q && q !== 'buena') {
        counts[q]++;
      }
    }
    const items: Array<{
      id: keyof typeof counts;
      count: number;
      label: string;
      color: string;
      symbol: string;
      darkInk?: boolean;
    }> = [];
    if (counts.brillante > 0) {
      items.push({
        id: 'brillante',
        count: counts.brillante,
        label: counts.brillante === 1 ? 'brillante' : 'brillantes',
        color: '#1BA8A6',
        symbol: '!!',
      });
    }
    if (counts.genial > 0) {
      items.push({
        id: 'genial',
        count: counts.genial,
        label: counts.genial === 1 ? 'genial' : 'geniales',
        color: '#4F9CF9',
        symbol: '!',
      });
    }
    if (counts.mejor > 0) {
      items.push({
        id: 'mejor',
        count: counts.mejor,
        label: counts.mejor === 1 ? 'mejor' : 'mejores',
        color: '#81B64C',
        symbol: '★',
      });
    }
    if (counts.excelente > 0) {
      items.push({
        id: 'excelente',
        count: counts.excelente,
        label: counts.excelente === 1 ? 'excelente' : 'excelentes',
        color: '#96CA60',
        symbol: '✓',
      });
    }
    if (counts.imprecision > 0) {
      items.push({
        id: 'imprecision',
        count: counts.imprecision,
        label: counts.imprecision === 1 ? 'imprec.' : 'imprec.',
        color: '#F0B93A',
        symbol: '?!',
        darkInk: true,
      });
    }
    if (counts.error > 0) {
      items.push({
        id: 'error',
        count: counts.error,
        label: counts.error === 1 ? 'error' : 'errores',
        color: '#E58F2A',
        symbol: '?',
      });
    }
    if (counts.grave > 0) {
      items.push({
        id: 'grave',
        count: counts.grave,
        label: counts.grave === 1 ? 'grave' : 'graves',
        color: '#CA3431',
        symbol: '??',
      });
    }
    return items;
  });

  const handleCopyFen = () => {
    copyToClipboard(gameStore.fen());
    setCopiedFen(true);
    window.setTimeout(() => setCopiedFen(false), 1400);
  };

  const handleCopyPgn = () => {
    copyToClipboard(gameStore.exportPGN());
    setCopiedPgn(true);
    window.setTimeout(() => setCopiedPgn(false), 1400);
  };

  const handleLoadFen = (ev: Event) => {
    ev.preventDefault();
    if (gameStore.loadCustomFen(displayedFen())) {
      setFenEdit(null);
    }
  };

  return (
    <aside class={styles.dockColumn} aria-label="Panel de análisis y control de jugadas">
      <div class={styles.dockHeader}>
        <div class={styles.dockTitleWrap}>
          <BrandMark size={24} />
          <h2 class={styles.dockTitle}>Ajedrez</h2>
        </div>
        <div class={styles.dockHeaderActions}>
          <button
            ref={(el) => {
              themeBtnEl = el;
            }}
            type="button"
            class={
              themePickerOpen()
                ? `${styles.iconBtn} ${styles.iconBtnActive}`
                : styles.iconBtn
            }
            onClick={() => setThemePickerOpen((v) => !v)}
            aria-label="Cambiar tema del tablero"
            aria-expanded={themePickerOpen() ? 'true' : 'false'}
            title="Temas de tablero"
            data-testid="theme-picker-btn"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" aria-hidden="true">
              <rect x="3.5" y="3.5" width="17" height="17" rx="3" />
              <path d="M12 3.5h5.5a3 3 0 0 1 3 3V12H12V3.5z" fill="currentColor" stroke="none" opacity="0.88" />
              <path d="M3.5 12H12v8.5H6.5a3 3 0 0 1-3-3V12z" fill="currentColor" stroke="none" opacity="0.88" />
              <path d="M12 3.5v17M3.5 12h17" stroke-width="1.25" opacity="0.6" />
            </svg>
          </button>
          <button
            type="button"
            class={
              gameStore.showArrows()
                ? `${styles.iconBtn} ${styles.iconBtnActive}`
                : styles.iconBtn
            }
            onClick={() => gameStore.toggleArrows()}
            aria-label="Mostrar u ocultar flechas de mejores jugadas"
            title="Flechas del motor"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
              <circle cx="6.2" cy="17.8" r="2.1" fill="currentColor" stroke="none" />
              <path d="M8.1 15.9L18.2 5.8" stroke-linecap="round" />
              <path d="M12 5.5h6.5V12" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
          </button>
          <button
            type="button"
            class={
              gameStore.showThreatMap()
                ? `${styles.iconBtn} ${styles.iconBtnActive}`
                : styles.iconBtn
            }
            onClick={() => gameStore.toggleThreatMap()}
            aria-label="Mostrar u ocultar mapa de amenazas"
            title="Mapa de amenazas"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" aria-hidden="true">
              <circle cx="12" cy="12" r="6.5" />
              <circle cx="12" cy="12" r="2.1" fill="currentColor" stroke="none" />
              <path d="M12 2.8v2.8M12 18.4v2.8M2.8 12h2.8M18.4 12h2.8" stroke-linecap="round" />
            </svg>
          </button>
          <button
            type="button"
            class={styles.iconBtn}
            onClick={() => gameStore.toggleMute()}
            aria-label={gameStore.muted() ? 'Activar sonido' : 'Silenciar sonido'}
            title="Silenciar / Activar [M]"
          >
            <Show
              when={!gameStore.muted()}
              fallback={
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true">
                  <path d="M10.8 5.6L6.4 9.2H3.2v5.6h3.2l4.4 3.6V5.6z" stroke-linejoin="round" />
                  <path d="M20.5 9.6l-4.8 4.8M15.7 9.6l4.8 4.8" stroke-linecap="round" />
                </svg>
              }
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true">
                <path d="M10.8 5.6L6.4 9.2H3.2v5.6h3.2l4.4 3.6V5.6z" stroke-linejoin="round" />
                <path d="M15.2 8.8a4.6 4.6 0 0 1 0 6.4M18.2 5.9a8.8 8.8 0 0 1 0 12.2" stroke-linecap="round" />
              </svg>
            </Show>
          </button>
          <button
            type="button"
            class={styles.iconBtn}
            onClick={() => gameStore.pauseSession()}
            aria-label="Pausar partida y ajustes"
            title="Menú [P]"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" aria-hidden="true">
              <path d="M4.5 7.5h15M4.5 12h15M4.5 16.5h15" stroke-linecap="round" />
            </svg>
          </button>
        </div>
      </div>

      <Show when={themePickerOpen()}>
        <div
          ref={(el) => {
            themePopoverEl = el;
          }}
          class={styles.themePopover}
          data-testid="theme-popover"
          role="region"
          aria-label="Temas de tablero"
        >
          <div class={styles.themePopoverHeader}>
            <span class={styles.sectionLabel}>Tema del tablero</span>
            <button
              type="button"
              class={styles.themeCloseBtn}
              onClick={() => setThemePickerOpen(false)}
            >
              Cerrar
            </button>
          </div>
          <div class={styles.themeSwatchGrid}>
            <For each={BOARD_THEMES} keyed={(t) => t.id}>
              {(theme) => (
                <button
                  type="button"
                  data-theme-id={theme().id}
                  class={
                    gameStore.themeId() === theme().id
                      ? `${styles.themeSwatchBtn} ${styles.themeSwatchBtnActive}`
                      : styles.themeSwatchBtn
                  }
                  onClick={() => gameStore.setThemeId(theme().id)}
                >
                  <span class={styles.swatchMiniBoard} aria-hidden="true">
                    <span style={{ 'background-color': theme().lightSquare }} />
                    <span style={{ 'background-color': theme().darkSquare }} />
                    <span style={{ 'background-color': theme().darkSquare }} />
                    <span style={{ 'background-color': theme().lightSquare }} />
                  </span>
                  <span class={styles.swatchLabel}>{theme().label}</span>
                </button>
              )}
            </For>
          </div>
        </div>
      </Show>

      {/* Modo, nivel, velocidad y reloj */}
      <div class={styles.sectionBlock}>
        <div class={styles.segmentedGrid4}>
          <button
            type="button"
            class={
              gameStore.gameMode() === 'play'
                ? `${styles.segBtn} ${styles.segBtnActive}`
                : styles.segBtn
            }
            onClick={() =>
              gameStore.startSession('play', gameStore.playerColor(), gameStore.difficulty())
            }
          >
            vs Stockfish
          </button>
          <button
            type="button"
            class={
              gameStore.gameMode() === 'pvp'
                ? `${styles.segBtn} ${styles.segBtnActive}`
                : styles.segBtn
            }
            onClick={() =>
              gameStore.startSession('pvp', COLOR_WHITE, gameStore.difficulty())
            }
          >
            2 Jugadores
          </button>
          <button
            type="button"
            class={
              gameStore.gameMode() === 'bot_vs_bot'
                ? `${styles.segBtn} ${styles.segBtnActive}`
                : styles.segBtn
            }
            onClick={() =>
              gameStore.startSession('bot_vs_bot', COLOR_WHITE, gameStore.difficulty())
            }
          >
            SF vs SF
          </button>
          <button
            type="button"
            class={
              gameStore.gameMode() === 'analysis'
                ? `${styles.segBtn} ${styles.segBtnActive}`
                : styles.segBtn
            }
            onClick={() =>
              gameStore.startSession('analysis', gameStore.playerColor(), gameStore.difficulty())
            }
          >
            Análisis
          </button>
        </div>

        <Show when={gameStore.gameMode() === 'play'}>
          <div class={styles.difficultyRow}>
            <select
              class={styles.selectInput}
              aria-label="Nivel de Stockfish"
              value={gameStore.difficulty()}
              onChange={(e) =>
                gameStore.setDifficulty(e.currentTarget.value as DifficultyId)
              }
            >
              <For each={DIFFICULTY_LIST} keyed={(p) => p.id}>
                {(preset) => (
                  <option value={preset().id}>
                    {preset().label} · {preset().eloLabel}
                  </option>
                )}
              </For>
            </select>
            <select
              class={styles.selectClock}
              aria-label="Control de tiempo"
              value={gameStore.timeControl()}
              onChange={(e) =>
                gameStore.startSession(
                  'play',
                  gameStore.playerColor(),
                  gameStore.difficulty(),
                  { timeControl: e.currentTarget.value as TimeControlId }
                )
              }
            >
              <For each={TIME_CONTROLS} keyed={(tc) => tc.id}>
                {(tc) => <option value={tc().id}>{tc().shortLabel === '∞' ? 'Sin reloj' : tc().label}</option>}
              </For>
            </select>
          </div>
          <div class={styles.difficultyRow}>
            <button
              type="button"
              data-testid="premove-toggle"
              class={
                gameStore.premoveEnabled()
                  ? `${styles.toggleSwitchBtn} ${styles.toggleSwitchBtnActive}`
                  : styles.toggleSwitchBtn
              }
              onClick={() => gameStore.togglePremoveEnabled()}
              title="Permitir jugada anticipada (premove) durante el turno del rival"
            >
              {gameStore.premoveEnabled() ? 'Premove Sí' : 'Premove No'}
            </button>
            <button
              type="button"
              class={
                gameStore.analysisEnabled()
                  ? `${styles.toggleSwitchBtn} ${styles.toggleSwitchBtnActive}`
                  : styles.toggleSwitchBtn
              }
              onClick={() => gameStore.toggleAnalysis()}
            >
              {gameStore.analysisEnabled() ? 'Análisis Sí' : 'Análisis No'}
            </button>
          </div>
        </Show>

        <Show when={gameStore.gameMode() === 'pvp'}>
          <div class={styles.difficultyRow}>
            <select
              class={styles.selectInput}
              aria-label="Control de tiempo"
              value={gameStore.timeControl()}
              onChange={(e) =>
                gameStore.startSession('pvp', COLOR_WHITE, gameStore.difficulty(), {
                  timeControl: e.currentTarget.value as TimeControlId,
                })
              }
            >
              <For each={TIME_CONTROLS} keyed={(tc) => tc.id}>
                {(tc) => <option value={tc().id}>{tc().label}</option>}
              </For>
            </select>
            <button
              type="button"
              class={
                gameStore.autoFlipPvp()
                  ? `${styles.toggleSwitchBtn} ${styles.toggleSwitchBtnActive}`
                  : styles.toggleSwitchBtn
              }
              onClick={() => gameStore.toggleAutoFlipPvp()}
              title="Girar el tablero automáticamente después de cada jugada"
            >
              {gameStore.autoFlipPvp() ? 'Auto-girar Sí' : 'Auto-girar No'}
            </button>
            <button
              type="button"
              class={
                gameStore.analysisEnabled()
                  ? `${styles.toggleSwitchBtn} ${styles.toggleSwitchBtnActive}`
                  : styles.toggleSwitchBtn
              }
              onClick={() => gameStore.toggleAnalysis()}
            >
              {gameStore.analysisEnabled() ? 'Análisis Sí' : 'Análisis No'}
            </button>
          </div>
        </Show>

        <Show when={gameStore.gameMode() === 'bot_vs_bot'}>
          <div class={styles.botBattleControls} data-testid="bot-battle-controls">
            <div class={styles.difficultyRow}>
              <select
                class={styles.selectInput}
                aria-label="Stockfish Blancas"
                value={gameStore.whiteBotDifficulty()}
                onChange={(e) =>
                  gameStore.setWhiteBotDifficulty(e.currentTarget.value as DifficultyId)
                }
              >
                <For each={DIFFICULTY_LIST} keyed={(p) => p.id}>
                  {(preset) => (
                    <option value={preset().id}>B: {preset().label}</option>
                  )}
                </For>
              </select>
              <select
                class={styles.selectInput}
                aria-label="Stockfish Negras"
                value={gameStore.blackBotDifficulty()}
                onChange={(e) =>
                  gameStore.setBlackBotDifficulty(e.currentTarget.value as DifficultyId)
                }
              >
                <For each={DIFFICULTY_LIST} keyed={(p) => p.id}>
                  {(preset) => (
                    <option value={preset().id}>N: {preset().label}</option>
                  )}
                </For>
              </select>
            </div>
            <div class={styles.difficultyRow}>
              <select
                class={styles.selectInput}
                aria-label="Velocidad del duelo"
                value={gameStore.botPace()}
                onChange={(e) =>
                  gameStore.setBotPace(e.currentTarget.value as BotPaceId)
                }
              >
                <For each={BOT_PACE_PRESETS} keyed={(p) => p.id}>
                  {(p) => <option value={p().id}>Vel. {p().label}</option>}
                </For>
              </select>
              <select
                class={styles.selectClock}
                aria-label="Control de tiempo"
                value={gameStore.timeControl()}
                onChange={(e) =>
                  gameStore.startSession('bot_vs_bot', COLOR_WHITE, gameStore.difficulty(), {
                    timeControl: e.currentTarget.value as TimeControlId,
                  })
                }
              >
                <For each={TIME_CONTROLS} keyed={(tc) => tc.id}>
                  {(tc) => <option value={tc().id}>{tc().shortLabel === '∞' ? 'Sin reloj' : tc().shortLabel}</option>}
                </For>
              </select>
              <button
                type="button"
                class={
                  gameStore.botBattlePaused()
                    ? `${styles.toggleSwitchBtn} ${styles.toggleSwitchBtnActive}`
                    : styles.toggleSwitchBtn
                }
                data-testid="bot-pause-toggle"
                onClick={() => gameStore.toggleBotBattlePaused()}
              >
                {gameStore.botBattlePaused() ? 'Reanudar' : 'Pausar'}
              </button>
            </div>
          </div>
        </Show>

        <Show when={gameStore.gameMode() === 'analysis'}>
          <div class={styles.difficultyRow}>
            <button
              type="button"
              class={
                gameStore.analysisEnabled()
                  ? `${styles.toggleSwitchBtn} ${styles.toggleSwitchBtnActive}`
                  : styles.toggleSwitchBtn
              }
              onClick={() => gameStore.toggleAnalysis()}
            >
              {gameStore.analysisEnabled() ? 'Análisis Sí' : 'Análisis No'}
            </button>
          </div>
        </Show>
      </div>

      {/* Leyenda clara del Mapa de Amenazas */}
      <Show when={gameStore.showThreatMap()}>
        <div class={styles.threatLegendCard} data-testid="threat-legend">
          <div class={styles.threatLegendHeader}>
            <span class={styles.sectionLabel}>Mapa de amenazas</span>
            <span class={styles.engineMeta}>
              {(() => {
                const map = gameStore.getDetailedThreatMap();
                const total = map ? map.hangingCountWhite + map.hangingCountBlack : 0;
                return total === 0 ? 'Sin piezas colgadas' : `${total} en peligro`;
              })()}
            </span>
          </div>
          <div class={styles.threatLegendGrid}>
            <span class={styles.threatLegendItem}>
              <span class={styles.legendSwatchWhite} aria-hidden="true" />
              Blancas dominan
            </span>
            <span class={styles.threatLegendItem}>
              <span class={styles.legendSwatchBlack} aria-hidden="true" />
              Negras dominan
            </span>
            <span class={styles.threatLegendItem}>
              <span class={styles.legendSwatchContested} aria-hidden="true" />
              <span class={styles.legendMiniSplit} aria-hidden="true">
                <span class={styles.legendMiniBlue}>B</span>
                <span class={styles.legendMiniRed}>N</span>
              </span>
              En disputa
            </span>
            <span class={styles.threatLegendItem}>
              <span class={styles.legendDangerDot} aria-hidden="true">!</span>
              Indefensa / atacada
            </span>
          </div>
          <Show
            when={hoveredThreatDetail()}
            fallback={
              <div class={styles.threatHoverHint}>
                Pasa el cursor por una casilla para ver qué piezas atacan.
              </div>
            }
          >
            {(detail) => (
              <div class={styles.threatHoverDetail} data-testid="threat-hover-detail">
                <div class={styles.threatHoverTitleRow}>
                  <span class={styles.threatHoverSq}>
                    {detail().alg} · {detail().pieceLabel}
                  </span>
                  <Show when={detail().hanging}>
                    <span class={styles.threatHoverDanger}>En peligro</span>
                  </Show>
                </div>
                <div class={styles.threatHoverSources}>
                  <span class={styles.threatSrcWhite}>
                    B ({detail().whiteCount}):{' '}
                    {detail().whiteSources.length > 0 ? detail().whiteSources.join(', ') : 'ninguna'}
                  </span>
                  <span class={styles.threatSrcBlack}>
                    N ({detail().blackCount}):{' '}
                    {detail().blackSources.length > 0 ? detail().blackSources.join(', ') : 'ninguna'}
                  </span>
                </div>
              </div>
            )}
          </Show>
        </div>
      </Show>

      {/* Líneas en vivo MultiPV */}
      <div class={styles.sectionBlock}>
        <div class={styles.sectionHeader}>
          <span class={styles.sectionLabel}>Stockfish 19 Lite</span>
          <span class={styles.engineMeta} data-testid="engine-telemetry">
            {gameStore.gameMode() === 'bot_vs_bot'
              ? gameStore.botBattlePaused()
                ? 'Duelo en pausa'
                : gameStore.stockfishThinking()
                  ? 'Calculando jugada…'
                  : 'En vivo'
              : gameStore.evalSnapshot().depth > 0
                ? `Prof. ${gameStore.evalSnapshot().depth}`
                : gameStore.analysisEnabled()
                  ? 'Evaluando…'
                  : 'En pausa'}
          </span>
        </div>

        <Show
          when={gameStore.analysisEnabled() && gameStore.evalSnapshot().lines.length > 0}
          fallback={
            <div class={styles.pvEmpty}>
              {gameStore.gameMode() === 'bot_vs_bot'
                ? 'Stockfish 19 Lite jugando ambos bandos en vivo.'
                : gameStore.analysisEnabled()
                  ? 'Calculando las mejores variantes…'
                  : 'Activa el análisis para inspeccionar variantes en vivo.'}
            </div>
          }
        >
          <div class={styles.pvList} data-testid="pv-lines">
            <For each={gameStore.evalSnapshot().lines.slice(0, 3)} keyed={(line) => line.multipv}>
              {(line) => {
                const isWhiteFav = () =>
                  line().scoreMate !== null
                    ? line().scoreMate! > 0
                    : (line().scoreCp ?? 0) >= 0;
                return (
                  <button
                    type="button"
                    class={styles.pvRow}
                    onClick={() => {
                      const first = line().pvUci[0];
                      if (first && first.length >= 4 && gameStore.canInteractWithBoard()) {
                        const f =
                          (first.charCodeAt(1) - 49) * 8 + (first.charCodeAt(0) - 97);
                        const t =
                          (first.charCodeAt(3) - 49) * 8 + (first.charCodeAt(2) - 97);
                        gameStore.attemptMove(f, t);
                      }
                    }}
                    title="Haz clic para jugar la mejor jugada de esta variante"
                  >
                    <span
                      class={
                        isWhiteFav()
                          ? `${styles.pvScore} ${styles.pvScoreWhite}`
                          : `${styles.pvScore} ${styles.pvScoreBlack}`
                      }
                    >
                      {formatLineScore(line().scoreCp, line().scoreMate)}
                    </span>
                    <span class={styles.pvMoves}>{line().pvSan.join(' ')}</span>
                  </button>
                );
              }}
            </For>
          </div>
        </Show>
      </div>

      {/* Historial y Detector de Jugadas */}
      <div class={styles.movesContainer}>
        <div class={styles.sectionHeader}>
          <span class={styles.sectionLabel}>Jugadas</span>
          <div class={styles.sectionMetaGroup}>
            <Show when={gameStore.appState() === 'gameover' && gameStore.gameOverDismissed()}>
              <button
                type="button"
                class={styles.miniHeaderBtn}
                onClick={() => gameStore.reopenGameOverModal()}
                data-testid="reopen-summary-btn"
                title="Ver resumen de la partida"
              >
                Resumen
              </button>
            </Show>
            <Show
              when={gameStore.reviewProgress().active}
              fallback={
                <span class={styles.engineMeta}>
                  {gameStore.history().length} {gameStore.history().length === 1 ? 'jugada' : 'jugadas'}
                </span>
              }
            >
              <span class={styles.engineMeta}>
                Analizando {gameStore.reviewProgress().done}/{gameStore.reviewProgress().total}
              </span>
            </Show>
            <button
              type="button"
              class={styles.miniHeaderBtn}
              onClick={handleCopyPgn}
              disabled={gameStore.history().length === 0}
              data-testid="copy-pgn-btn"
              title="Copiar partida en formato PGN"
            >
              {copiedPgn() ? 'PGN ✓' : 'PGN'}
            </button>
          </div>
        </div>

        <Show when={qualitySummaryItems().length > 0}>
          <div
            class={styles.qualityCountersRow}
            data-testid="quality-counters"
            title={
              gameStore.gameMode() === 'play'
                ? 'Resumen de tus jugadas'
                : 'Resumen de jugadas de la partida'
            }
          >
            <Show when={gameStore.gameMode() === 'play'}>
              <span class={styles.engineMeta}>Tú:</span>
            </Show>
            <For each={qualitySummaryItems()} keyed={(item) => item.id}>
              {(item) => (
                <span class={styles.qualityCounterItem}>
                  <span
                    class={styles.qualityCounterDot}
                    style={{
                      'background-color': item().color,
                      color: item().darkInk ? '#1F1A0D' : '#FFFFFF',
                    }}
                    aria-hidden="true"
                  >
                    <Show
                      when={item().id !== 'mejor'}
                      fallback={
                        <svg width="9" height="9" viewBox="0 0 24 24" fill="currentColor">
                          <path d="M12 2.4l2.9 6.1 6.7.9-4.9 4.7 1.2 6.7-5.9-3.2-5.9 3.2 1.2-6.7-4.9-4.7 6.7-.9z" />
                        </svg>
                      }
                    >
                      <Show
                        when={item().id !== 'excelente'}
                        fallback={
                          <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round">
                            <path d="M5 12.5l4.6 4.6L19 7.5" />
                          </svg>
                        }
                      >
                        {item().symbol}
                      </Show>
                    </Show>
                  </span>
                  <span style={{ color: item().color }}>
                    {item().count} {item().label}
                  </span>
                </span>
              )}
            </For>
          </div>
        </Show>

        <Show when={gameStore.premove()}>
          {(pm) => (
            <div class={styles.premoveBanner} data-testid="premove-banner">
              <span>
                Premove listo: {squareToAlgebraic(pm().from)} → {squareToAlgebraic(pm().to)}
              </span>
              <button
                type="button"
                class={styles.premoveCancelBtn}
                onClick={() => gameStore.clearPremove()}
              >
                Cancelar
              </button>
            </div>
          )}
        </Show>

        <Show when={activeViewedMove()}>
          {(mv) => {
            const meta = () => getQualityMeta(mv().quality);
            const hasEval = () => mv().evalCp !== null || mv().evalMate !== null;
            return (
              <div class={styles.activeQualitySummary} data-testid="move-quality-summary">
                <span>
                  {mv().moveNumber}
                  {mv().color === COLOR_WHITE ? '. ' : '... '}
                  {mv().san}
                  <Show when={hasEval()}>
                    {' · '}
                    <span class={styles.engineMeta}>
                      {formatLineScore(mv().evalCp, mv().evalMate)}
                    </span>
                  </Show>
                </span>
                <Show
                  when={meta()}
                  fallback={<span class={styles.engineMeta}>Evaluando jugada…</span>}
                >
                  {(m) => (
                    <span class={`${styles.activeQualityLabel} ${qualityCssClass(mv().quality)}`}>
                      {m().label} {m().symbol}
                    </span>
                  )}
                </Show>
              </div>
            );
          }}
        </Show>

        <div
          class={styles.movesScroll}
          ref={(el) => {
            scrollEl = el;
          }}
        >
          <Show
            when={movePairs().length > 0}
            fallback={
              <div class={styles.emptyMovesHint}>
                Mueve una pieza en el tablero para iniciar la partida y detectar jugadas.
              </div>
            }
          >
            <div class={styles.movesTable} data-testid="move-history">
              <For each={movePairs()} keyed={(pair) => pair.moveNumber}>
                {(pair) => {
                  const wMeta = () => getQualityMeta(pair().white.quality);
                  return (
                    <div class={styles.movePairRow}>
                      <span class={styles.moveNumCell}>{pair().moveNumber}.</span>
                      <button
                        type="button"
                        data-active-ply={gameStore.viewPly() === pair().white.ply ? 'true' : undefined}
                        class={
                          gameStore.viewPly() === pair().white.ply
                            ? `${styles.movePlyBtn} ${styles.movePlyBtnActive}`
                            : styles.movePlyBtn
                        }
                        title={wMeta()?.label ?? pair().white.san}
                        onClick={() => gameStore.jumpToPly(pair().white.ply)}
                      >
                        <span>{pair().white.san}</span>
                        <Show when={shouldShowTableBadge(pair().white.quality) && wMeta()}>
                          {(m) => (
                            <span
                              class={`${styles.qualityTag} ${qualityCssClass(
                                pair().white.quality
                              )}`}
                            >
                              {m().symbol}
                            </span>
                          )}
                        </Show>
                      </button>
                      <Show when={pair().black} fallback={<span />}>
                        {(blackMove) => {
                          const bMeta = () => getQualityMeta(blackMove().quality);
                          return (
                            <button
                              type="button"
                              data-active-ply={
                                gameStore.viewPly() === blackMove().ply ? 'true' : undefined
                              }
                              class={
                                gameStore.viewPly() === blackMove().ply
                                  ? `${styles.movePlyBtn} ${styles.movePlyBtnActive}`
                                  : styles.movePlyBtn
                              }
                              title={bMeta()?.label ?? blackMove().san}
                              onClick={() => gameStore.jumpToPly(blackMove().ply)}
                            >
                              <span>{blackMove().san}</span>
                              <Show when={shouldShowTableBadge(blackMove().quality) && bMeta()}>
                                {(m) => (
                                  <span
                                    class={`${styles.qualityTag} ${qualityCssClass(
                                      blackMove().quality
                                    )}`}
                                  >
                                    {m().symbol}
                                  </span>
                                )}
                              </Show>
                            </button>
                          );
                        }}
                      </Show>
                    </div>
                  );
                }}
              </For>
            </div>
          </Show>
        </div>

        <div class={styles.navControls}>
          <button
            type="button"
            class={styles.navBtn}
            onClick={() => gameStore.jumpToPly(0)}
            disabled={gameStore.viewPly() === 0}
            aria-label="Posición inicial"
            title="Posición inicial [Inicio]"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M6 6v12" />
              <path d="M18 6l-7 6 7 6V6z" fill="currentColor" stroke="none" />
            </svg>
          </button>
          <button
            type="button"
            class={styles.navBtn}
            onClick={() => gameStore.jumpToPly(gameStore.viewPly() - 1)}
            disabled={gameStore.viewPly() === 0}
            aria-label="Jugada anterior"
            title="Jugada anterior [←]"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M15 6l-6 6 6 6" />
            </svg>
          </button>
          <button
            type="button"
            class={styles.navBtn}
            onClick={() => gameStore.jumpToPly(gameStore.viewPly() + 1)}
            disabled={gameStore.viewPly() >= gameStore.history().length}
            aria-label="Jugada siguiente"
            title="Jugada siguiente [→]"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M9 6l6 6-6 6" />
            </svg>
          </button>
          <button
            type="button"
            class={styles.navBtn}
            onClick={() => gameStore.jumpToPly(gameStore.history().length)}
            disabled={gameStore.viewPly() >= gameStore.history().length}
            aria-label="Última jugada"
            title="Última jugada [Fin]"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M18 6v12" />
              <path d="M6 6l7 6-7 6V6z" fill="currentColor" stroke="none" />
            </svg>
          </button>
        </div>
      </div>

      {/* Entrada y copia de FEN */}
      <form class={styles.fenBar} onSubmit={handleLoadFen}>
        <div class={styles.fenInputRow}>
          <input
            type="text"
            class={styles.fenInput}
            aria-label="Posición FEN"
            value={displayedFen()}
            onInput={(e) => {
              setFenEdit({ baseFen: gameStore.fen(), value: e.currentTarget.value });
              if (gameStore.fenError()) gameStore.setFenError('');
            }}
          />
          <button type="submit" class={styles.fenBtn}>
            Cargar
          </button>
          <button type="button" class={styles.fenBtn} onClick={handleCopyFen}>
            {copiedFen() ? 'Copiado' : 'Copiar'}
          </button>
        </div>
        <Show when={gameStore.fenError()}>
          {(err) => <div class={styles.fenError}>{err()}</div>}
        </Show>
      </form>

      {/* Acciones principales */}
      <div class={styles.actionFooter}>
        <button
          type="button"
          class={styles.actionBtn}
          onClick={() => gameStore.toggleFlip()}
          title="Girar tablero [F]"
        >
          Girar
        </button>
        <button
          type="button"
          class={styles.actionBtn}
          onClick={() => gameStore.undoLastMove()}
          disabled={gameStore.history().length === 0}
        >
          Deshacer
        </button>
        <button
          type="button"
          class={styles.actionBtn}
          onClick={() => gameStore.requestHint()}
          disabled={!gameStore.canInteractWithBoard()}
        >
          Pista
        </button>
        <button
          type="button"
          class={`${styles.actionBtn} ${styles.actionBtnPrimary}`}
          onClick={() =>
            gameStore.startSession(
              gameStore.gameMode(),
              gameStore.gameMode() === 'play'
                ? gameStore.playerColor() === COLOR_WHITE
                  ? COLOR_WHITE
                  : COLOR_BLACK
                : COLOR_WHITE,
              gameStore.difficulty()
            )
          }
        >
          Nueva
        </button>
      </div>
    </aside>
  );
}
