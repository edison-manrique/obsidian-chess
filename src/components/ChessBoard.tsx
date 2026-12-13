import { createEffect, onCleanup } from 'solid-js';
import { ChessBoardRenderer, type BoardRenderState } from '../mods/boardRenderer';
import { gameStore } from '../mods/gameStore';
import styles from '../styles/Board.modular.css';

export function ChessBoard() {
  let canvasEl: HTMLCanvasElement | undefined;
  let renderer: ChessBoardRenderer | null = null;

  function buildRenderState(): BoardRenderState {
    const sel = gameStore.selectedSq();
    const moves = gameStore.legalMoves();
    const filtered = sel !== null ? moves.filter((m) => m.from === sel) : [];
    const evalSnap = gameStore.evalSnapshot();
    const showArrows =
      gameStore.showArrows() &&
      gameStore.analysisEnabled() &&
      evalSnap.fen === gameStore.fen() &&
      (evalSnap.depth >= 7 || !evalSnap.searching);

    return {
      board: gameStore.getActiveBoardBytes(),
      flipped: gameStore.flipped(),
      turn: gameStore.turn(),
      selectedSq: sel,
      legalMovesFromSelected: filtered,
      lastMove: gameStore.lastMove(),
      lastMoveQuality: gameStore.getActiveLastMoveQuality(),
      checkSq: gameStore.kingCheckSq(),
      themeId: gameStore.themeId(),
      pvLines: showArrows ? evalSnap.lines : [],
      showArrows,
      hintMove: gameStore.hintMove(),
      attackMap: gameStore.getAttackMapBytes(),
      showThreatMap: gameStore.showThreatMap(),
      interactive: gameStore.canInteractWithBoard(),
    };
  }

  createEffect(
    () => {
      // Touch version + state dependencies inside the tracked compute function
      gameStore.boardVersion();
      gameStore.appState();
      return {
        state: buildRenderState(),
        flags: gameStore.lastMoveFlags(),
      };
    },
    ({ state, flags }) => {
      if (!canvasEl) return;
      if (!renderer) {
        renderer = new ChessBoardRenderer(canvasEl, state, {
          onSelectSquare: (sq) => gameStore.selectSquare(sq),
          onAttemptMove: (from, to) => gameStore.attemptMove(from, to),
        });
      } else {
        renderer.updateState(state, flags.animate, flags.capture);
      }
    }
  );

  onCleanup(() => {
    renderer?.dispose();
    renderer = null;
  });

  return (
    <div class={styles.canvasStage}>
      <canvas
        ref={(el) => {
          canvasEl = el;
        }}
        class={styles.boardCanvas}
        data-testid="chess-canvas"
        aria-label="Tablero de ajedrez interactivo"
      />
    </div>
  );
}
