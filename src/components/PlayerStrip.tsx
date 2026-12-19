import { For, Show, createMemo } from 'solid-js';
import { gameStore } from '../mods/gameStore';
import {
  COLOR_BLACK,
  COLOR_WHITE,
  DIFFICULTY_PRESETS,
  type PlayerColor,
} from '../mods/types';
import styles from '../styles/Board.modular.css';
import { ChessPieceSvg } from './ChessPieceSvg';

export function PlayerStrip(props: { side: 'top' | 'bottom' }) {
  const color = createMemo<PlayerColor>(() => {
    const isFlipped = gameStore.flipped();
    if (props.side === 'top') {
      return isFlipped ? COLOR_WHITE : COLOR_BLACK;
    }
    return isFlipped ? COLOR_BLACK : COLOR_WHITE;
  });

  const isBot = createMemo(() => {
    if (gameStore.gameMode() !== 'play') return false;
    return color() !== gameStore.playerColor();
  });

  const displayName = createMemo(() => {
    if (gameStore.gameMode() === 'analysis') {
      return color() === COLOR_WHITE ? 'Blancas' : 'Negras';
    }
    if (isBot()) {
      const preset = DIFFICULTY_PRESETS[gameStore.difficulty()];
      return `Stockfish Lite · ${preset.label} (${preset.eloLabel})`;
    }
    return color() === COLOR_WHITE ? 'Tú (Blancas)' : 'Tú (Negras)';
  });

  const capturedPieces = createMemo(() => {
    const summary = gameStore.captured();
    return color() === COLOR_WHITE ? summary.whiteCaptured : summary.blackCaptured;
  });

  const materialDelta = createMemo(() => {
    const bal = gameStore.captured().materialBalance;
    if (color() === COLOR_WHITE && bal > 0) return `+${bal}`;
    if (color() === COLOR_BLACK && bal < 0) return `+${Math.abs(bal)}`;
    return '';
  });

  const isActiveTurn = createMemo(
    () => gameStore.isViewingLatest() && gameStore.turn() === color()
  );

  const statusText = createMemo(() => {
    if (!isActiveTurn()) return '';
    if (gameStore.inCheck()) return 'En jaque';
    if (isBot() && gameStore.stockfishThinking()) return 'Pensando…';
    return 'Tu turno';
  });

  const capturedColor = (): PlayerColor =>
    color() === COLOR_WHITE ? COLOR_BLACK : COLOR_WHITE;

  const stripClass = createMemo(() => {
    if (isActiveTurn() && gameStore.inCheck()) {
      return `${styles.playerStrip} ${styles.playerStripActive} ${styles.playerStripCheck}`;
    }
    if (isActiveTurn()) {
      return `${styles.playerStrip} ${styles.playerStripActive}`;
    }
    return styles.playerStrip;
  });

  return (
    <div class={stripClass()} data-testid={`player-strip-${props.side}`}>
      <div class={styles.playerIdentity}>
        <span
          class={
            color() === COLOR_WHITE
              ? `${styles.colorSwatch} ${styles.colorSwatchWhite}`
              : `${styles.colorSwatch} ${styles.colorSwatchBlack}`
          }
          aria-hidden="true"
        />
        <span class={styles.playerName}>{displayName()}</span>
        <div class={styles.capturedRow}>
          <div class={styles.capturedIcons}>
            <For each={capturedPieces()} keyed={false}>
              {(pt) => (
                <ChessPieceSvg pieceType={pt()} color={capturedColor()} size={16} />
              )}
            </For>
          </div>
          <Show when={materialDelta()}>
            {(delta) => <span class={styles.materialAdvantage}>{delta()}</span>}
          </Show>
        </div>
      </div>

      <Show when={statusText()}>
        {(text) => (
          <span
            class={
              gameStore.inCheck()
                ? `${styles.turnStatusText} ${styles.turnStatusCheck}`
                : styles.turnStatusText
            }
          >
            {text()}
          </span>
        )}
      </Show>
    </div>
  );
}
