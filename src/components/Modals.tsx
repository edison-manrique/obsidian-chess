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
    let brillantes = 0;
    let geniales = 0;
    let errores = 0;
    for (const m of h) {
      if (m.quality === 'brillante') brillantes++;
      else if (m.quality === 'genial') geniales++;
      else if (m.quality === 'error' || m.quality === 'grave') errores++;
    }
    return { brillantes, geniales, errores };
  });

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
            Finalizada por {summary().reason} · {fullMoves()} jugadas.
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
              <span class={styles.statLabel}>Resultado</span>
              <span class={styles.statValue}>{summary().winner}</span>
            </div>
            <div class={styles.statTile}>
              <span class={styles.statLabel}>Prec. Blancas</span>
              <span class={styles.statValue} data-testid="white-accuracy">
                {accuracySummary().white !== null ? `${accuracySummary().white}%` : '—'}
              </span>
            </div>
            <div class={styles.statTile}>
              <span class={styles.statLabel}>Prec. Negras</span>
              <span class={styles.statValue} data-testid="black-accuracy">
                {accuracySummary().black !== null ? `${accuracySummary().black}%` : '—'}
              </span>
            </div>
          </div>

          <div class={styles.qualitySummaryRow}>
            <div class={styles.statTile}>
              <span class={styles.statLabel}>Brillantes</span>
              <span class={`${styles.statValue} ${styles.statValueBrillante}`}>
                {qualityCounts().brillantes}
              </span>
            </div>
            <div class={styles.statTile}>
              <span class={styles.statLabel}>Geniales</span>
              <span class={`${styles.statValue} ${styles.statValueGenial}`}>
                {qualityCounts().geniales}
              </span>
            </div>
            <div class={styles.statTile}>
              <span class={styles.statLabel}>Errores</span>
              <span class={`${styles.statValue} ${styles.statValueError}`}>
                {qualityCounts().errores}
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
