import { For, Show, createSignal } from 'solid-js';
import { gameStore } from '../mods/gameStore';
import {
  COLOR_BLACK,
  COLOR_WHITE,
  DIFFICULTY_LIST,
  type DifficultyId,
  type GameMode,
  type PlayerColor,
} from '../mods/types';
import styles from '../styles/TitleOverlay.modular.css';
import { BrandMark } from './BrandMark';

const DIFFICULTY_HINTS: Record<DifficultyId, string> = {
  casual: '850 Elo · Ritmo relajado con errores humanos',
  club: '1450 Elo · Juego sólido de club con imprecisiones',
  master: '2150 Elo · Táctica precisa y cálculo profundo',
  grandmaster: 'Máxima fuerza · Stockfish 19 Lite sin límites',
};

export function TitleOverlay() {
  const [mode, setMode] = createSignal<GameMode>('play');
  const [side, setSide] = createSignal<PlayerColor>(COLOR_WHITE);
  const [diff, setDiff] = createSignal<DifficultyId>('club');

  const handleStart = () => {
    gameStore.startSession(mode(), side(), diff());
  };

  return (
    <Show when={gameStore.appState() === 'title'}>
      <div class={styles.titleOverlay} role="dialog" aria-label="Iniciar Ajedrez Obsidiana">
        <div class={styles.titleHeroCard}>
          <div class={styles.brandLockup}>
            <BrandMark size={54} />
            <div>
              <h1 class={styles.brandTitle}>Ajedrez Obsidiana</h1>
              <div class={styles.brandSub}>Stockfish 19 Lite · Análisis en vivo</div>
            </div>
          </div>

          <p class={styles.brandLead}>
            Piezas Staunton esculpidas, niveles calibrados de verdad y detección táctica de
            jugadas brillantes, geniales y errores en tiempo real.
          </p>

          <div class={styles.setupGroup}>
            <div class={styles.setupRow}>
              <span class={styles.setupLabel}>Modo de sesión</span>
              <div class={styles.choiceGrid2}>
                <button
                  type="button"
                  class={
                    mode() === 'play'
                      ? `${styles.choiceBtn} ${styles.choiceBtnActive}`
                      : styles.choiceBtn
                  }
                  onClick={() => setMode('play')}
                >
                  Contra Stockfish
                </button>
                <button
                  type="button"
                  class={
                    mode() === 'analysis'
                      ? `${styles.choiceBtn} ${styles.choiceBtnActive}`
                      : styles.choiceBtn
                  }
                  onClick={() => setMode('analysis')}
                >
                  Estudio de análisis
                </button>
              </div>
            </div>

            <Show when={mode() === 'play'}>
              <>
                <div class={styles.setupRow}>
                  <span class={styles.setupLabel}>Tu bando</span>
                  <div class={styles.choiceGrid2}>
                    <button
                      type="button"
                      class={
                        side() === COLOR_WHITE
                          ? `${styles.choiceBtn} ${styles.choiceBtnActive}`
                          : styles.choiceBtn
                      }
                      onClick={() => setSide(COLOR_WHITE)}
                    >
                      <span class={styles.sideDotWhite} aria-hidden="true" />
                      Blancas
                    </button>
                    <button
                      type="button"
                      class={
                        side() === COLOR_BLACK
                          ? `${styles.choiceBtn} ${styles.choiceBtnActive}`
                          : styles.choiceBtn
                      }
                      onClick={() => setSide(COLOR_BLACK)}
                    >
                      <span class={styles.sideDotBlack} aria-hidden="true" />
                      Negras
                    </button>
                  </div>
                </div>

                <div class={styles.setupRow}>
                  <span class={styles.setupLabel}>Nivel de dificultad</span>
                  <div class={styles.choiceGrid4}>
                    <For each={DIFFICULTY_LIST} keyed={(p) => p.id}>
                      {(preset) => (
                        <button
                          type="button"
                          class={
                            diff() === preset().id
                              ? `${styles.choiceBtn} ${styles.choiceBtnActive}`
                              : styles.choiceBtn
                          }
                          onClick={() => setDiff(preset().id)}
                        >
                          {preset().id === 'grandmaster' ? 'G. Maestro' : preset().label}
                        </button>
                      )}
                    </For>
                  </div>
                  <div class={styles.diffHint}>{DIFFICULTY_HINTS[diff()]}</div>
                </div>
              </>
            </Show>
          </div>

          <button
            type="button"
            class={styles.startButton}
            data-start="true"
            onClick={handleStart}
          >
            {mode() === 'play' ? 'Iniciar partida' : 'Abrir tablero de análisis'}
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M5 12h14M13 6l6 6-6 6" />
            </svg>
          </button>

          <div class={styles.controlHintLine}>
            Clic o arrastra piezas · Flechas Izq/Der historial · F Girar · M Silenciar · P Pausa
          </div>
        </div>
      </div>
    </Show>
  );
}
