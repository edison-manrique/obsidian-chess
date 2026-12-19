import { createEffect, onCleanup } from 'solid-js';
import { AnalysisPanel } from './components/AnalysisPanel';
import { ChessBoard } from './components/ChessBoard';
import { EvalBar } from './components/EvalBar';
import { GameOverModal, PauseModal, PromotionModal } from './components/Modals';
import { PlayerStrip } from './components/PlayerStrip';
import { TitleOverlay } from './components/TitleOverlay';
import { gameStore } from './mods/gameStore';
import styles from './styles/App.modular.css';

export default function App() {
  createEffect(
    () => true,
    () => {
      gameStore.bootstrap().catch((err) => {
        console.error('Failed to bootstrap chess engine:', err);
      });
    }
  );

  if (typeof window !== 'undefined') {
    const handleKeyDown = (ev: KeyboardEvent) => {
      const target = ev.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT')
      ) {
        return;
      }

      const state = gameStore.appState();

      if (state === 'title') {
        if (ev.key === 'Enter' || ev.key === ' ') {
          ev.preventDefault();
          const startBtn = document.querySelector<HTMLButtonElement>('[data-start="true"]');
          startBtn?.click();
        }
        return;
      }

      if (ev.key === 'Escape' || ev.key === 'p' || ev.key === 'P') {
        ev.preventDefault();
        if (state === 'playing') {
          if (gameStore.pendingPromotion()) {
            gameStore.cancelPromotion();
          } else if (ev.key === 'Escape' && gameStore.premove() !== null) {
            gameStore.clearPremove();
          } else {
            gameStore.pauseSession();
          }
        } else if (state === 'paused') {
          gameStore.resumeSession();
        }
        return;
      }

      if (state !== 'playing' && !(state === 'gameover' && gameStore.gameOverDismissed())) {
        return;
      }

      if (ev.key === 'ArrowLeft') {
        ev.preventDefault();
        gameStore.jumpToPly(gameStore.viewPly() - 1);
      } else if (ev.key === 'ArrowRight') {
        ev.preventDefault();
        gameStore.jumpToPly(gameStore.viewPly() + 1);
      } else if (ev.key === 'Home') {
        ev.preventDefault();
        gameStore.jumpToPly(0);
      } else if (ev.key === 'End') {
        ev.preventDefault();
        gameStore.jumpToPly(gameStore.history().length);
      } else if (ev.key === 'f' || ev.key === 'F') {
        ev.preventDefault();
        gameStore.toggleFlip();
      } else if (ev.key === 'm' || ev.key === 'M') {
        ev.preventDefault();
        gameStore.toggleMute();
      }
    };

    const handleVisibilityChange = () => {
      if (typeof document !== 'undefined') {
        gameStore.setVisibilityPaused(document.hidden);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }
    onCleanup(() => {
      window.removeEventListener('keydown', handleKeyDown);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
      gameStore.dispose();
    });
  }

  return (
    <main class={styles.appShell} data-testid="app-shell">
      <section class={styles.arenaColumn} aria-label="Arena del tablero de ajedrez">
        <EvalBar />
        <div class={styles.boardFrameCluster}>
          <PlayerStrip side="top" />
          <ChessBoard />
          <PlayerStrip side="bottom" />
        </div>
      </section>

      <AnalysisPanel />

      <TitleOverlay />
      <PromotionModal />
      <PauseModal />
      <GameOverModal />
    </main>
  );
}
