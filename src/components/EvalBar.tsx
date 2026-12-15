import { createMemo } from 'solid-js';
import { gameStore } from '../mods/gameStore';
import styles from '../styles/Board.modular.css';

function cpToWinRatio(cp: number): number {
  // Smooth sigmoid mapping centipawns to [0.04, 0.96]
  const clamped = Math.max(-1200, Math.min(1200, cp));
  return 1 / (1 + Math.exp(-0.004 * clamped));
}

export function EvalBar() {
  const whiteRatio = createMemo(() => {
    const snap = gameStore.evalSnapshot();
    if (snap.whiteMate !== null) {
      return snap.whiteMate > 0 ? 0.98 : 0.02;
    }
    if (snap.whiteCp !== null) {
      return Math.max(0.04, Math.min(0.96, cpToWinRatio(snap.whiteCp)));
    }
    return 0.5;
  });

  const formattedScore = createMemo(() => {
    const snap = gameStore.evalSnapshot();
    if (snap.whiteMate !== null) {
      return `M${Math.abs(snap.whiteMate)}`;
    }
    const cp = snap.whiteCp ?? 0;
    const pawns = Math.abs(cp / 100);
    if (pawns >= 10) return pawns.toFixed(0);
    return pawns.toFixed(1);
  });

  const whiteAdvantage = createMemo(() => {
    const snap = gameStore.evalSnapshot();
    if (snap.whiteMate !== null) return snap.whiteMate > 0;
    return (snap.whiteCp ?? 0) >= 0;
  });

  const flipped = () => gameStore.flipped();
  const showInTop = () => (flipped() ? whiteAdvantage() : !whiteAdvantage());
  const contrastClass = () =>
    whiteAdvantage() ? styles.evalLabelOnWhite : styles.evalLabelOnBlack;

  return (
    <div
      class={styles.evalBarTrack}
      aria-label={`Evaluación del motor: ${whiteAdvantage() ? 'Blancas' : 'Negras'} ${formattedScore()}`}
      data-testid="eval-bar"
    >
      <div
        class={
          flipped()
            ? `${styles.evalFillWhite} ${styles.evalFillWhiteFlipped}`
            : styles.evalFillWhite
        }
        style={{ '--eval-ratio': whiteRatio().toFixed(4) }}
      />
      <div class={styles.evalMidline} />
      <span class={`${styles.evalLabelTop} ${contrastClass()}`} data-testid="eval-label-top">
        {showInTop() ? formattedScore() : ''}
      </span>
      <span class={`${styles.evalLabelBottom} ${contrastClass()}`} data-testid="eval-label-bottom">
        {!showInTop() ? formattedScore() : ''}
      </span>
    </div>
  );
}
