import { For, Show, createSignal } from 'solid-js';
import { gameStore } from '../mods/gameStore';
import {
  COLOR_BLACK,
  COLOR_WHITE,
  DIFFICULTY_PRESETS,
  type DifficultyId,
  type GameMode,
  type PlayerColor,
} from '../mods/types';
import styles from '../styles/TitleOverlay.modular.css';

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
            <svg width="44" height="44" viewBox="0 0 64 64" fill="none" aria-hidden="true">
              <rect width="64" height="64" rx="14" fill="#14181F" stroke="#F0B90B" stroke-opacity="0.55" stroke-width="2" />
              <path
                d="M21 48H43V52H21V48ZM23 44L25 36C22.2 34.4 20.5 31.8 20.5 28.5C20.5 24 23.4 20.2 27.6 18.6L26.5 13L32 16L37.5 13L36.4 18.6C40.2 20.4 42.5 24.4 42.5 29.2C42.5 34.5 39.2 38.6 39 44H23Z"
                fill="#F0B90B"
                stroke="#EAECEF"
                stroke-width="1.5"
                stroke-linejoin="round"
              />
              <circle cx="29" cy="24" r="1.75" fill="#0B0E11" />
            </svg>
            <h1 class={styles.brandTitle}>Ajedrez Obsidiana</h1>
          </div>

          <p class={styles.brandLead}>
            Juega contra Stockfish 19 y analiza cada jugada en tiempo real con un motor
            WebAssembly en AssemblyScript, tablero de alta definición y detector táctico de jugadas.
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
                      Jugar con Blancas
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
                      Jugar con Negras
                    </button>
                  </div>
                </div>

                <div class={styles.setupRow}>
                  <span class={styles.setupLabel}>Nivel de Stockfish</span>
                  <div class={styles.choiceGrid4}>
                    <For each={Object.values(DIFFICULTY_PRESETS)}>
                      {(preset) => (
                        <button
                          type="button"
                          class={
                            diff() === preset.id
                              ? `${styles.choiceBtn} ${styles.choiceBtnActive}`
                              : styles.choiceBtn
                          }
                          onClick={() => setDiff(preset.id)}
                        >
                          {preset.label}
                        </button>
                      )}
                    </For>
                  </div>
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
          </button>

          <div class={styles.controlHintLine}>
            Clic o arrastra piezas · Flechas Izq/Der historial · F Girar · M Silenciar · P Pausa
          </div>
        </div>
      </div>
    </Show>
  );
}
