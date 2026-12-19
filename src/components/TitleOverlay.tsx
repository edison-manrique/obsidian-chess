import { For, Show, createSignal } from 'solid-js';
import { gameStore } from '../mods/gameStore';
import {
  BOT_PACE_PRESETS,
  COLOR_BLACK,
  COLOR_WHITE,
  DIFFICULTY_LIST,
  TIME_CONTROLS,
  type BotPaceId,
  type DifficultyId,
  type GameMode,
  type PlayerColor,
  type TimeControlId,
} from '../mods/types';
import styles from '../styles/TitleOverlay.modular.css';
import { BrandMark } from './BrandMark';

const DIFFICULTY_HINTS: Record<DifficultyId, string> = {
  casual: '850 Elo · Ritmo relajado con errores humanos',
  club: '1450 Elo · Juego sólido de club con imprecisiones',
  master: '2150 Elo · Táctica precisa y cálculo profundo',
  grandmaster: 'Máxima fuerza · Stockfish 19 Lite sin límites',
};

const START_BUTTON_LABELS: Record<GameMode, string> = {
  play: 'Iniciar partida',
  pvp: 'Iniciar 2 jugadores',
  bot_vs_bot: 'Iniciar duelo de motores',
  analysis: 'Abrir tablero de análisis',
};

export function TitleOverlay() {
  const [mode, setMode] = createSignal<GameMode>('play');
  const [side, setSide] = createSignal<PlayerColor>(COLOR_WHITE);
  const [diff, setDiff] = createSignal<DifficultyId>('club');
  const [whiteDiff, setWhiteDiff] = createSignal<DifficultyId>('club');
  const [blackDiff, setBlackDiff] = createSignal<DifficultyId>('master');
  const [pace, setPace] = createSignal<BotPaceId>('normal');
  const [tc, setTc] = createSignal<TimeControlId>('unlimited');
  const [autoFlip, setAutoFlip] = createSignal<boolean>(false);

  const handleStart = () => {
    gameStore.startSession(mode(), side(), diff(), {
      timeControl: tc(),
      whiteBotDifficulty: whiteDiff(),
      blackBotDifficulty: blackDiff(),
      botPace: pace(),
      autoFlipPvp: autoFlip(),
    });
  };

  return (
    <Show when={gameStore.appState() === 'title'}>
      <div class={styles.titleOverlay} role="dialog" aria-label="Iniciar Ajedrez">
        <div class={styles.titleHeroCard}>
          <div class={styles.brandLockup}>
            <BrandMark size={54} />
            <div>
              <h1 class={styles.brandTitle}>Ajedrez</h1>
              <div class={styles.brandSub}>Stockfish 19 Lite · Piezas Neo y madera real</div>
            </div>
          </div>

          <p class={styles.brandLead}>
            Juega contra Stockfish, en Persona vs Persona, observa duelos Stockfish vs
            Stockfish por tiempo y analiza con mapa de amenazas claro.
          </p>

          <div class={styles.setupGroup}>
            <div class={styles.setupRow}>
              <span class={styles.setupLabel}>Modo de juego</span>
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
                    mode() === 'pvp'
                      ? `${styles.choiceBtn} ${styles.choiceBtnActive}`
                      : styles.choiceBtn
                  }
                  onClick={() => setMode('pvp')}
                >
                  Persona vs Persona
                </button>
                <button
                  type="button"
                  class={
                    mode() === 'bot_vs_bot'
                      ? `${styles.choiceBtn} ${styles.choiceBtnActive}`
                      : styles.choiceBtn
                  }
                  onClick={() => setMode('bot_vs_bot')}
                >
                  Stockfish vs Stockfish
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

            <Show when={mode() === 'pvp'}>
              <div class={styles.setupRow}>
                <span class={styles.setupLabel}>Opciones de tablero</span>
                <button
                  type="button"
                  class={
                    autoFlip()
                      ? `${styles.choiceBtn} ${styles.choiceBtnActive}`
                      : styles.choiceBtn
                  }
                  onClick={() => setAutoFlip((v) => !v)}
                >
                  {autoFlip()
                    ? 'Auto-girar tablero en cada turno: Sí'
                    : 'Auto-girar tablero en cada turno: No'}
                </button>
              </div>
            </Show>

            <Show when={mode() === 'bot_vs_bot'}>
              <>
                <div class={styles.choiceGrid2}>
                  <div class={styles.setupRow}>
                    <span class={styles.setupLabel}>
                      <span class={styles.inlineDotRow}>
                        <span class={styles.sideDotWhite} aria-hidden="true" />
                        Blancas
                      </span>
                    </span>
                    <select
                      class={styles.titleSelect}
                      aria-label="Nivel Stockfish Blancas"
                      value={whiteDiff()}
                      onChange={(e) => setWhiteDiff(e.currentTarget.value as DifficultyId)}
                    >
                      <For each={DIFFICULTY_LIST} keyed={(p) => p.id}>
                        {(preset) => (
                          <option value={preset().id}>
                            {preset().label} · {preset().eloLabel}
                          </option>
                        )}
                      </For>
                    </select>
                  </div>
                  <div class={styles.setupRow}>
                    <span class={styles.setupLabel}>
                      <span class={styles.inlineDotRow}>
                        <span class={styles.sideDotBlack} aria-hidden="true" />
                        Negras
                      </span>
                    </span>
                    <select
                      class={styles.titleSelect}
                      aria-label="Nivel Stockfish Negras"
                      value={blackDiff()}
                      onChange={(e) => setBlackDiff(e.currentTarget.value as DifficultyId)}
                    >
                      <For each={DIFFICULTY_LIST} keyed={(p) => p.id}>
                        {(preset) => (
                          <option value={preset().id}>
                            {preset().label} · {preset().eloLabel}
                          </option>
                        )}
                      </For>
                    </select>
                  </div>
                </div>

                <div class={styles.setupRow}>
                  <span class={styles.setupLabel}>Velocidad del duelo</span>
                  <div class={styles.choiceGrid3}>
                    <For each={BOT_PACE_PRESETS} keyed={(p) => p.id}>
                      {(p) => (
                        <button
                          type="button"
                          class={
                            pace() === p().id
                              ? `${styles.choiceBtn} ${styles.choiceBtnActive}`
                              : styles.choiceBtn
                          }
                          onClick={() => setPace(p().id)}
                        >
                          {p().label}
                        </button>
                      )}
                    </For>
                  </div>
                </div>
              </>
            </Show>

            <Show when={mode() !== 'analysis'}>
              <div class={styles.setupRow}>
                <span class={styles.setupLabel}>Control de tiempo (reloj)</span>
                <select
                  class={styles.titleSelect}
                  aria-label="Control de tiempo"
                  value={tc()}
                  onChange={(e) => setTc(e.currentTarget.value as TimeControlId)}
                >
                  <For each={TIME_CONTROLS} keyed={(item) => item.id}>
                    {(item) => <option value={item().id}>{item().label}</option>}
                  </For>
                </select>
              </div>
            </Show>
          </div>

          <button
            type="button"
            class={styles.startButton}
            data-start="true"
            onClick={handleStart}
          >
            {START_BUTTON_LABELS[mode()]}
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
