import { createEffect, onCleanup } from 'solid-js';
import { ChessBoardRenderer, type BoardRenderState } from '../mods/boardRenderer';
import { gameStore } from '../mods/gameStore';
import { GameStatus } from '../mods/types';
import styles from '../styles/Board.modular.css';

export function ChessBoard() {
  let canvasEl: HTMLCanvasElement | undefined;
  let renderer: ChessBoardRenderer | null = null;

  function buildRenderState(): BoardRenderState {
    const sel = gameStore.selectedSq();
    const moves = gameStore.legalMoves();
    const interactive = gameStore.canInteractWithBoard();
    const canPremove = gameStore.canPremoveNow();
    const filtered = interactive && sel !== null ? moves.filter((m) => m.from === sel) : [];
    const premoveTargets =
      !interactive && canPremove && sel !== null ? gameStore.getPremoveTargets(sel) : [];
    const arrowsDesired = gameStore.showArrows() && gameStore.analysisEnabled();
    const evalSnap = arrowsDesired ? gameStore.evalSnapshot() : null;
    const showArrows =
      arrowsDesired &&
      evalSnap !== null &&
      evalSnap.fen === gameStore.fen() &&
      (evalSnap.depth >= 7 || !evalSnap.searching);

    return {
      board: gameStore.getActiveBoardBytes(),
      flipped: gameStore.flipped(),
      turn: gameStore.turn(),
      playerColor: gameStore.playerColor(),
      selectedSq: sel,
      legalMovesFromSelected: filtered,
      premove: gameStore.premove(),
      premoveTargetsFromSelected: premoveTargets,
      lastMove: gameStore.lastMove(),
      lastMoveQuality: gameStore.getActiveLastMoveQuality(),
      checkSq: gameStore.kingCheckSq(),
      gameStatus: gameStore.isViewingLatest() ? gameStore.gameStatus() : GameStatus.Playing,
      themeId: gameStore.themeId(),
      pvLines: showArrows && evalSnap ? evalSnap.lines : [],
      showArrows,
      hintMove: gameStore.hintMove(),
      attackMap: gameStore.getAttackMapBytes(),
      detailedThreatMap: gameStore.getDetailedThreatMap(),
      showThreatMap: gameStore.showThreatMap(),
      interactive,
      canPremove,
    };
  }

  createEffect(
    () => {
      // Touch version + state dependencies inside the tracked compute function
      gameStore.boardVersion();
      gameStore.appState();
      gameStore.premove();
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
          onSetPremove: (from, to) => gameStore.setPremoveMove(from, to),
          onClearPremove: () => gameStore.clearPremove(),
          getLegalMovesFrom: (fromSq) =>
            gameStore.legalMoves().filter((m) => m.from === fromSq),
          getPremoveTargetsFrom: (fromSq) => gameStore.getPremoveTargets(fromSq),
          onHoverSquare: (sq) => gameStore.setHoveredSq(sq),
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
        onPointerLeave={() => gameStore.setHoveredSq(null)}
      />
    </div>
  );
}
