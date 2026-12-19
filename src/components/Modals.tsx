import { For, Show, createMemo } from 'solid-js';
import { gameStore } from '../mods/gameStore';
import {
  BOARD_THEMES,
  GameStatus,
  PIECE_BISHOP,
  PIECE_KNIGHT,
  PIECE_QUEEN,
  PIECE_ROOK,
} from '../mods/types';
import styles from '../styles/Modals.modular.css';
import { ChessPieceSvg } from './ChessPieceSvg';

const PROMO_OPTIONS = [
  { type: PIECE_QUEEN, label: 'Dama' },
  { type: PIECE_ROOK, label: 'Torre' },
  { type: PIECE_BISHOP, label: 'Alfil' },
  { type: PIECE_KNIGHT, label: 'Caballo' },
];

export function PromotionModal() {
  return (
    <Show when={gameStore.pendingPromotion()}>
      {(pending) => (
        <div class={styles.modalBackdrop} role="dialog" aria-label="Elegir pieza de coronación">
          <div class={styles.modalCard}>
            <h2 class={styles.modalTitle}>Coronar peón</h2>
            <p class={styles.modalSubtitle}>Selecciona la pieza para reemplazar tu peón.</p>
            <div class={styles.promoGrid}>
              <For each={PROMO_OPTIONS} keyed={(o) => o.type}>
                {(opt) => (
                  <button
                    type="button"
                    class={styles.promoBtn}
                    onClick={() => gameStore.confirmPromotion(opt().type)}
                  >
                    <ChessPieceSvg pieceType={opt().type} color={pending().color} size={36} />
                    <span>{opt().label}</span>
                  </button>
                )}
              </For>
            </div>
            <button
              type="button"
              class={styles.secondaryBtn}
              onClick={() => gameStore.cancelPromotion()}
            >
              Cancelar
            </button>
          </div>
        </div>
      )}
    </Show>
  );
}

export function PauseModal() {
  return (
    <Show when={gameStore.appState() === 'paused'}>
      <div class={styles.modalBackdrop} role="dialog" aria-label="Partida en pausa">
        <div class={styles.modalCard}>
          <h2 class={styles.modalTitle}>Partida en pausa</h2>
          <p class={styles.modalSubtitle}>
            Personaliza el tablero, el premove o reanuda la posición actual.
          </p>

          <div>
            <div class={styles.statLabel} style={{ 'margin-bottom': '8px' }}>
              Tema del tablero
            </div>
            <div class={styles.themeList}>
              <For each={BOARD_THEMES} keyed={(t) => t.id}>
                {(theme) => (
                  <button
                    type="button"
                    class={
                      gameStore.themeId() === theme().id
                        ? `${styles.themeOption} ${styles.themeOptionActive}`
                        : styles.themeOption
                    }
                    onClick={() => gameStore.setThemeId(theme().id)}
                  >
                    <span class={styles.themeSwatchMini} aria-hidden="true">
                      <span style={{ 'background-color': theme().lightSquare }} />
                      <span style={{ 'background-color': theme().darkSquare }} />
                      <span style={{ 'background-color': theme().darkSquare }} />
                      <span style={{ 'background-color': theme().lightSquare }} />
                    </span>
                    <span class={styles.themeOptionText}>{theme().label}</span>
                  </button>
                )}
              </For>
            </div>
          </div>

          <div class={styles.settingToggleRow}>
            <span class={styles.settingToggleLabel}>Premove en turno rival</span>
            <button
              type="button"
              class={
                gameStore.premoveEnabled()
                  ? `${styles.settingToggleBtn} ${styles.settingToggleBtnActive}`
                  : styles.settingToggleBtn
              }
              onClick={() => gameStore.togglePremoveEnabled()}
            >
              {gameStore.premoveEnabled() ? 'Activado' : 'Desactivado'}
            </button>
          </div>

          <div class={styles.modalActions}>
            <button
              type="button"
              class={styles.primaryCta}
              onClick={() => gameStore.resumeSession()}
            >
              Reanudar
            </button>
            <div class={styles.modalRowActions}>
              <button
                type="button"
                class={styles.secondaryBtn}
                onClick={() =>
                  gameStore.startSession(
                    gameStore.gameMode(),
                    gameStore.playerColor(),
                    gameStore.difficulty()
                  )
                }
              >
                Reiniciar
              </button>
              <button
                type="button"
                class={styles.secondaryBtn}
                onClick={() => gameStore.returnToTitle()}
              >
                Menú principal
              </button>
            </div>
          </div>
        </div>
      </div>
    </Show>
  );
}

export function GameOverModal() {
  const summary = createMemo(() => {
    const status = gameStore.gameStatus();
    if (status === GameStatus.CheckmateWhiteWin) {
      return { title: 'Ganan las Blancas', reason: 'Jaque mate', winner: '1 - 0' };
    }
    if (status === GameStatus.CheckmateBlackWin) {
      return { title: 'Ganan las Negras', reason: 'Jaque mate', winner: '0 - 1' };
    }
    if (status === GameStatus.TimeoutWhiteWin) {
      return { title: 'Ganan las Blancas', reason: 'Por tiempo', winner: '1 - 0' };
    }
    if (status === GameStatus.TimeoutBlackWin) {
      return { title: 'Ganan las Negras', reason: 'Por tiempo', winner: '0 - 1' };
    }
    if (status === GameStatus.Stalemate) {
      return { title: 'Tablas', reason: 'Ahogado', winner: '½ - ½' };
    }
    if (status === GameStatus.DrawRepetition) {
      return { title: 'Tablas', reason: 'Triple repetición', winner: '½ - ½' };
    }
    if (status === GameStatus.DrawFiftyMove) {
      return { title: 'Tablas', reason: 'Regla de 50 jugadas', winner: '½ - ½' };
    }
    if (status === GameStatus.DrawInsufficient) {
      return { title: 'Tablas', reason: 'Material insuficiente', winner: '½ - ½' };
    }
    return { title: 'Fin de la partida', reason: 'Finalizada', winner: '-' };
  });

  const fullMoves = createMemo(() => Math.ceil(gameStore.history().length / 2));

  const accuracySummary = createMemo(() => gameStore.getAccuracySummary());

  const qualityCounts = createMemo(() => {
    const h = gameStore.history();
    const filterToPlayer = gameStore.gameMode() === 'play';
    const myColor = gameStore.playerColor();
    let brillantes = 0;
    let geniales = 0;
    let errorsOnly = 0;
    let blunders = 0;
    for (const m of h) {
      if (filterToPlayer && m.color !== myColor) continue;
      if (m.quality === 'brillante') brillantes++;
      else if (m.quality === 'genial') geniales++;
      else if (m.quality === 'error') errorsOnly++;
      else if (m.quality === 'grave') blunders++;
    }
    return { brillantes, geniales, errores: errorsOnly + blunders, errorsOnly, blunders };
  });

  const accBarColor = (val: number | null): string => {
    if (val === null) return 'rgba(255,255,255,0.16)';
    if (val >= 85) return '#81B64C';
    if (val >= 70) return '#A3CC68';
    if (val >= 50) return '#F0B93A';
    return '#CA3431';
  };

  const reviewPct = createMemo(() => {
    const p = gameStore.reviewProgress();
    if (p.total <= 0) return 0;
    return Math.min(100, Math.round((p.done / p.total) * 100));
  });

  return (
    <Show when={gameStore.appState() === 'gameover' && !gameStore.gameOverDismissed()}>
      <div class={styles.modalBackdrop} role="dialog" aria-label="Fin de la partida">
        <div class={styles.modalCard}>
          <h2 class={styles.modalTitle}>{summary().title}</h2>
          <p class={styles.modalSubtitle}>
            Finalizada por {summary().reason} · {fullMoves()} jugadas
            {gameStore.gameMode() === 'play' ? ' · Resumen de tus jugadas.' : '.'}
          </p>

          <Show when={gameStore.reviewProgress().active}>
            <div class={styles.reviewProgressBox} data-testid="review-progress">
              <div class={styles.reviewProgressHeader}>
                <span>Analizando partida con Stockfish…</span>
                <span class={styles.reviewProgressCount}>
                  {gameStore.reviewProgress().done}/{gameStore.reviewProgress().total}
                </span>
              </div>
              <div class={styles.reviewProgressTrack}>
                <div
                  class={styles.reviewProgressFill}
                  style={{ width: `${reviewPct()}%` }}
                />
              </div>
            </div>
          </Show>

          <div class={styles.statGrid}>
            <div class={styles.statTile}>
              <span class={styles.statLabelRow}>
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" class={styles.resultIcon}>
                  <path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4z" />
                  <path d="M7 6H4v2a3 3 0 0 0 3 3M17 6h3v2a3 3 0 0 1-3 3" />
                </svg>
                <span class={styles.statLabel}>Resultado</span>
              </span>
              <span class={styles.statValue}>{summary().winner}</span>
            </div>
            <div class={styles.statTile}>
              <span class={styles.statLabelRow}>
                <span class={styles.sideSwatchWhite} aria-hidden="true" />
                <span class={styles.statLabel}>Blancas</span>
              </span>
              <span class={styles.statValue} data-testid="white-accuracy">
                {accuracySummary().white !== null ? `${accuracySummary().white}%` : '—'}
              </span>
              <span class={styles.accBarTrack} aria-hidden="true">
                <span
                  class={styles.accBarFill}
                  style={{
                    width: `${accuracySummary().white ?? 0}%`,
                    'background-color': accBarColor(accuracySummary().white),
                  }}
                />
              </span>
            </div>
            <div class={styles.statTile}>
              <span class={styles.statLabelRow}>
                <span class={styles.sideSwatchBlack} aria-hidden="true" />
                <span class={styles.statLabel}>Negras</span>
              </span>
              <span class={styles.statValue} data-testid="black-accuracy">
                {accuracySummary().black !== null ? `${accuracySummary().black}%` : '—'}
              </span>
              <span class={styles.accBarTrack} aria-hidden="true">
                <span
                  class={styles.accBarFill}
                  style={{
                    width: `${accuracySummary().black ?? 0}%`,
                    'background-color': accBarColor(accuracySummary().black),
                  }}
                />
              </span>
            </div>
          </div>

          <div class={styles.qualitySummaryRow} data-testid="quality-medal-cards">
            <div
              class={
                qualityCounts().brillantes > 0
                  ? `${styles.medalCard} ${styles.medalCardBrillante}`
                  : `${styles.medalCard} ${styles.medalCardMuted}`
              }
            >
              <span class={`${styles.medalIconCircle} ${styles.medalCircleBrillante}`} aria-hidden="true">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                  <rect x="6.2" y="4" width="4.1" height="10.4" rx="2.05" />
                  <circle cx="8.25" cy="18.2" r="2.25" />
                  <rect x="13.7" y="4" width="4.1" height="10.4" rx="2.05" />
                  <circle cx="15.75" cy="18.2" r="2.25" />
                </svg>
              </span>
              <span class={styles.medalMeta}>
                <span class={styles.medalCount} data-testid="count-brillantes">
                  {qualityCounts().brillantes}
                </span>
                <span class={styles.medalLabel}>Brillantes</span>
              </span>
            </div>

            <div
              class={
                qualityCounts().geniales > 0
                  ? `${styles.medalCard} ${styles.medalCardGenial}`
                  : `${styles.medalCard} ${styles.medalCardMuted}`
              }
            >
              <span class={`${styles.medalIconCircle} ${styles.medalCircleGenial}`} aria-hidden="true">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                  <rect x="9.7" y="3.8" width="4.6" height="10.8" rx="2.3" />
                  <circle cx="12" cy="18.3" r="2.45" />
                </svg>
              </span>
              <span class={styles.medalMeta}>
                <span class={styles.medalCount} data-testid="count-geniales">
                  {qualityCounts().geniales}
                </span>
                <span class={styles.medalLabel}>Geniales</span>
              </span>
            </div>

            <div
              class={
                qualityCounts().errores > 0
                  ? `${styles.medalCard} ${styles.medalCardError}`
                  : `${styles.medalCard} ${styles.medalCardMuted}`
              }
              title={`${qualityCounts().errorsOnly} errores · ${qualityCounts().blunders} graves`}
            >
              <span class={`${styles.medalIconCircle} ${styles.medalCircleError}`} aria-hidden="true">
                <span class={styles.medalGlyphText}>??</span>
              </span>
              <span class={styles.medalMeta}>
                <span class={styles.medalCount} data-testid="count-errores">
                  {qualityCounts().errores}
                </span>
                <span class={styles.medalLabel}>Errores</span>
              </span>
            </div>
          </div>

          <div class={styles.modalActions}>
            <button
              type="button"
              class={styles.primaryCta}
              data-start="true"
              onClick={() =>
                gameStore.startSession(
                  gameStore.gameMode(),
                  gameStore.playerColor(),
                  gameStore.difficulty()
                )
              }
            >
              Jugar de nuevo
            </button>
            <button
              type="button"
              class={styles.secondaryBtn}
              data-testid="review-game-btn"
              onClick={() => gameStore.dismissGameOverModal()}
            >
              Revisar partida
            </button>
            <div class={styles.modalRowActions}>
              <button
                type="button"
                class={styles.secondaryBtn}
                onClick={() => gameStore.undoLastMove()}
              >
                Deshacer jugada
              </button>
              <button
                type="button"
                class={styles.secondaryBtn}
                onClick={() => gameStore.returnToTitle()}
              >
                Menú principal
              </button>
            </div>
          </div>
        </div>
      </div>
    </Show>
  );
}
