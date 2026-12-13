import { For, Show, createEffect, createMemo, createSignal } from 'solid-js';
import { gameStore } from '../mods/gameStore';
import { getQualityMeta } from '../mods/moveClassifier';
import {
  COLOR_BLACK,
  COLOR_WHITE,
  DIFFICULTY_PRESETS,
  type DifficultyId,
  type MoveQuality,
  type MoveRecord,
} from '../mods/types';
import styles from '../styles/Panels.modular.css';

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
  let scrollEl: HTMLDivElement | undefined;

  const displayedFen = () => {
    const draft = fenEdit();
    const current = gameStore.fen();
    return draft && draft.baseFen === current ? draft.value : current;
  };

  createEffect(
    () => gameStore.history().length,
    () => {
      if (scrollEl) {
        scrollEl.scrollTop = scrollEl.scrollHeight;
      }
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

  const handleCopyFen = () => {
    const val = gameStore.fen();
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(val).catch(() => {});
    }
    setCopiedFen(true);
    window.setTimeout(() => setCopiedFen(false), 1400);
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
        <h2 class={styles.dockTitle}>Ajedrez Obsidiana</h2>
        <div class={styles.dockHeaderActions}>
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
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <path d="M5 19L19 5M19 5H9M19 5V15" stroke-linecap="round" stroke-linejoin="round" />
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
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <rect x="4" y="4" width="7" height="7" />
              <rect x="13" y="13" width="7" height="7" />
              <path d="M13 4h7v7h-7zM4 13h7v7H4z" opacity="0.45" />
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
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                  <path d="M11 5L6 9H2v6h4l5 4V5zM22 9l-6 6M16 9l6 6" stroke-linecap="round" stroke-linejoin="round" />
                </svg>
              }
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                <path d="M11 5L6 9H2v6h4l5 4V5zM15.54 8.46a5 5 0 0 1 0 7.07M19.07 4.93a10 10 0 0 1 0 14.14" stroke-linecap="round" stroke-linejoin="round" />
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
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <path d="M4 7h16M4 12h16M4 17h16" stroke-linecap="round" />
            </svg>
          </button>
        </div>
      </div>

      {/* Modo y nivel de Stockfish */}
      <div class={styles.sectionBlock}>
        <div class={styles.segmentedRow}>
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
            Contra Stockfish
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
            Estudio de análisis
          </button>
        </div>

        <div class={styles.difficultyRow}>
          <Show when={gameStore.gameMode() === 'play'}>
            <select
              class={styles.selectInput}
              aria-label="Nivel de Stockfish"
              value={gameStore.difficulty()}
              onChange={(e) =>
                gameStore.setDifficulty(e.currentTarget.value as DifficultyId)
              }
            >
              <For each={Object.values(DIFFICULTY_PRESETS)}>
                {(preset) => (
                  <option value={preset.id}>
                    {preset.label} · {preset.eloLabel}
                  </option>
                )}
              </For>
            </select>
          </Show>

          <button
            type="button"
            class={
              gameStore.analysisEnabled()
                ? `${styles.toggleSwitchBtn} ${styles.toggleSwitchBtnActive}`
                : styles.toggleSwitchBtn
            }
            onClick={() => gameStore.toggleAnalysis()}
          >
            {gameStore.analysisEnabled() ? 'Análisis Activo' : 'Análisis Pausado'}
          </button>
        </div>
      </div>

      {/* Líneas en vivo MultiPV */}
      <div class={styles.sectionBlock}>
        <div class={styles.sectionHeader}>
          <span class={styles.sectionLabel}>Líneas en vivo Stockfish 19</span>
          <span class={styles.engineMeta} data-testid="engine-telemetry">
            {gameStore.evalSnapshot().depth > 0
              ? `Prof. ${gameStore.evalSnapshot().depth} · ${Math.round(
                  gameStore.evalSnapshot().nps / 1000
                )}k n/s`
              : gameStore.analysisEnabled()
                ? 'Evaluando…'
                : 'Pausado'}
          </span>
        </div>

        <Show
          when={gameStore.analysisEnabled() && gameStore.evalSnapshot().lines.length > 0}
          fallback={
            <div class={styles.pvEmpty}>
              {gameStore.analysisEnabled()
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
          <span class={styles.engineMeta}>
            {gameStore.history().length} medias jug. · WASM{' '}
            {Math.round(gameStore.arenaBytes().used / 1024)} KB
          </span>
        </div>

        <Show when={activeViewedMove()}>
          {(mv) => {
            const meta = () => getQualityMeta(mv().quality);
            return (
              <div class={styles.activeQualitySummary} data-testid="move-quality-summary">
                <span>
                  {mv().moveNumber}
                  {mv().color === COLOR_WHITE ? '. ' : '... '}
                  {mv().san}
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
          >
            |&lt;
          </button>
          <button
            type="button"
            class={styles.navBtn}
            onClick={() => gameStore.jumpToPly(gameStore.viewPly() - 1)}
            disabled={gameStore.viewPly() === 0}
            aria-label="Jugada anterior"
          >
            &lt;
          </button>
          <button
            type="button"
            class={styles.navBtn}
            onClick={() => gameStore.jumpToPly(gameStore.viewPly() + 1)}
            disabled={gameStore.viewPly() >= gameStore.history().length}
            aria-label="Jugada siguiente"
          >
            &gt;
          </button>
          <button
            type="button"
            class={styles.navBtn}
            onClick={() => gameStore.jumpToPly(gameStore.history().length)}
            disabled={gameStore.viewPly() >= gameStore.history().length}
            aria-label="Última jugada"
          >
            &gt;|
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
