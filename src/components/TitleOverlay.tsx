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
            <BrandMark size={48} />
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
                          {preset().label}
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
