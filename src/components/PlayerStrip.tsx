import { For, Show, createMemo } from 'solid-js';
import { gameStore } from '../mods/gameStore';
import { formatClockMs } from '../mods/threatAnalyzer';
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
    const m = gameStore.gameMode();
    if (m === 'bot_vs_bot') return true;
    if (m === 'play') return color() !== gameStore.playerColor();
    return false;
  });

  const displayName = createMemo(() => {
    const m = gameStore.gameMode();
    if (m === 'analysis') {
      return color() === COLOR_WHITE ? 'Blancas' : 'Negras';
    }
    if (m === 'pvp') {
      return color() === COLOR_WHITE ? 'Jugador 1 (Blancas)' : 'Jugador 2 (Negras)';
    }
    if (m === 'bot_vs_bot') {
      const id =
        color() === COLOR_WHITE
          ? gameStore.whiteBotDifficulty()
          : gameStore.blackBotDifficulty();
      const preset = DIFFICULTY_PRESETS[id];
      return `Stockfish · ${preset.label} (${preset.eloLabel})`;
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

  const showClock = createMemo(
    () => gameStore.timeControl() !== 'unlimited' && gameStore.gameMode() !== 'analysis'
  );

  const clockMs = createMemo(() =>
    color() === COLOR_WHITE ? gameStore.whiteTimeMs() : gameStore.blackTimeMs()
  );

  const isLowTime = createMemo(() => showClock() && clockMs() < 20_000 && clockMs() > 0);

  const statusText = createMemo(() => {
    if (!isActiveTurn()) return '';
    if (gameStore.inCheck()) return 'En jaque';
    if (gameStore.gameMode() === 'bot_vs_bot' && gameStore.botBattlePaused()) {
      return 'En pausa';
    }
    if (isBot() && gameStore.stockfishThinking()) return 'Pensando…';
    if (gameStore.gameMode() === 'pvp') return 'Turno';
    if (gameStore.gameMode() === 'bot_vs_bot') return 'Jugando';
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

  const clockClass = createMemo(() => {
    if (isLowTime() && isActiveTurn()) {
      return `${styles.clockBadge} ${styles.clockBadgeLow}`;
    }
    if (isActiveTurn()) {
      return `${styles.clockBadge} ${styles.clockBadgeActive}`;
    }
    return styles.clockBadge;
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

      <div class={styles.stripRightCluster}>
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
        <Show when={showClock()}>
          <span
            class={clockClass()}
            data-testid={`clock-${props.side}`}
            aria-label={`Reloj ${color() === COLOR_WHITE ? 'Blancas' : 'Negras'}`}
          >
            {formatClockMs(clockMs())}
          </span>
        </Show>
      </div>
    </div>
  );
}
