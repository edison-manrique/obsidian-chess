export const EMPTY = 0 as const;

export const PIECE_PAWN = 1 as const;
export const PIECE_KNIGHT = 2 as const;
export const PIECE_BISHOP = 3 as const;
export const PIECE_ROOK = 4 as const;
export const PIECE_QUEEN = 5 as const;
export const PIECE_KING = 6 as const;

export const COLOR_WHITE = 0 as const;
export const COLOR_BLACK = 1 as const;
export const BLACK_BIT = 8 as const;

export const FLAG_DOUBLE_PUSH = 1 as const;
export const FLAG_EN_PASSANT = 2 as const;
export const FLAG_CASTLE_KING = 4 as const;
export const FLAG_CASTLE_QUEEN = 8 as const;

export enum GameStatus {
  Playing = 0,
  CheckmateWhiteWin = 1,
  CheckmateBlackWin = 2,
  Stalemate = 3,
  DrawFiftyMove = 4,
  DrawRepetition = 5,
  DrawInsufficient = 6,
  TimeoutWhiteWin = 7,
  TimeoutBlackWin = 8,
}

export type PlayerColor = 0 | 1;
export type GameMode = 'play' | 'pvp' | 'bot_vs_bot' | 'analysis';
export type AppState = 'title' | 'playing' | 'paused' | 'gameover';

export type DifficultyId = 'casual' | 'club' | 'master' | 'grandmaster';

export type TimeControlId =
  | 'unlimited'
  | '1+0'
  | '3+0'
  | '3+2'
  | '5+0'
  | '10+0'
  | '15+10';

export interface TimeControlPreset {
  id: TimeControlId;
  label: string;
  shortLabel: string;
  initialMs: number;
  incrementMs: number;
}

export const TIME_CONTROLS: TimeControlPreset[] = [
  { id: 'unlimited', label: 'Sin reloj', shortLabel: '∞', initialMs: 0, incrementMs: 0 },
  { id: '1+0', label: '1+0 Bala', shortLabel: '1+0', initialMs: 60_000, incrementMs: 0 },
  { id: '3+0', label: '3+0 Blitz', shortLabel: '3+0', initialMs: 180_000, incrementMs: 0 },
  { id: '3+2', label: '3+2 Blitz', shortLabel: '3+2', initialMs: 180_000, incrementMs: 2_000 },
  { id: '5+0', label: '5+0 Blitz', shortLabel: '5+0', initialMs: 300_000, incrementMs: 0 },
  { id: '10+0', label: '10+0 Rápida', shortLabel: '10+0', initialMs: 600_000, incrementMs: 0 },
  { id: '15+10', label: '15+10 Clásica', shortLabel: '15+10', initialMs: 900_000, incrementMs: 10_000 },
];

export const TIME_CONTROL_MAP: Record<TimeControlId, TimeControlPreset> = Object.fromEntries(
  TIME_CONTROLS.map((tc) => [tc.id, tc])
) as Record<TimeControlId, TimeControlPreset>;

export type BotPaceId = 'slow' | 'normal' | 'fast';

export interface BotPacePreset {
  id: BotPaceId;
  label: string;
  minMoveDelayMs: number;
}

export const BOT_PACE_PRESETS: BotPacePreset[] = [
  { id: 'slow', label: 'Lenta', minMoveDelayMs: 1600 },
  { id: 'normal', label: 'Normal', minMoveDelayMs: 850 },
  { id: 'fast', label: 'Rápida', minMoveDelayMs: 300 },
];

export const BOT_PACE_MAP: Record<BotPaceId, BotPacePreset> = Object.fromEntries(
  BOT_PACE_PRESETS.map((p) => [p.id, p])
) as Record<BotPaceId, BotPacePreset>;

export interface DifficultyPreset {
  id: DifficultyId;
  label: string;
  eloLabel: string;
  skillLevel: number;
  elo: number;
  limitStrength: boolean;
  depth: number;
  movetimeMs: number;
  multiPv: number;
  /** Max centipawn loss allowed for weighted suboptimal sampling (from mover's perspective) */
  maxCpSpread: number;
  /** Probability of choosing a clearly suboptimal line when multiple lines exist */
  blunderRate: number;
}

export const DIFFICULTY_PRESETS: Record<DifficultyId, DifficultyPreset> = {
  casual: {
    id: 'casual',
    label: 'Casual',
    eloLabel: '850 Elo',
    skillLevel: 0,
    elo: 850,
    limitStrength: false,
    depth: 2,
    movetimeMs: 110,
    multiPv: 5,
    maxCpSpread: 320,
    blunderRate: 0.34,
  },
  club: {
    id: 'club',
    label: 'Club',
    eloLabel: '1450 Elo',
    skillLevel: 4,
    elo: 1450,
    limitStrength: false,
    depth: 5,
    movetimeMs: 220,
    multiPv: 3,
    maxCpSpread: 115,
    blunderRate: 0.12,
  },
  master: {
    id: 'master',
    label: 'Maestro',
    eloLabel: '2150 Elo',
    skillLevel: 15,
    elo: 2150,
    limitStrength: true,
    depth: 10,
    movetimeMs: 420,
    multiPv: 1,
    maxCpSpread: 0,
    blunderRate: 0,
  },
  grandmaster: {
    id: 'grandmaster',
    label: 'Gran Maestro',
    eloLabel: 'Fuerza máx.',
    skillLevel: 20,
    elo: 3190,
    limitStrength: false,
    depth: 14,
    movetimeMs: 750,
    multiPv: 1,
    maxCpSpread: 0,
    blunderRate: 0,
  },
};

export const DIFFICULTY_LIST: DifficultyPreset[] = Object.values(DIFFICULTY_PRESETS);

export interface LegalMove {
  index: number;
  raw: number;
  from: number;
  to: number;
  movedPiece: number;
  capturedPiece: number;
  promo: number;
  flags: number;
  uci: string;
}

export type MoveQuality =
  | 'brillante'
  | 'genial'
  | 'mejor'
  | 'excelente'
  | 'buena'
  | 'imprecision'
  | 'error'
  | 'grave'
  | null;

export interface MoveRecord {
  ply: number;
  moveNumber: number;
  color: PlayerColor;
  uci: string;
  san: string;
  fenBefore: string;
  fen: string;
  from: number;
  to: number;
  movedPiece: number;
  captured: boolean;
  castle: boolean;
  check: boolean;
  isSacrifice: boolean;
  materialBefore: number;
  materialAfter: number;
  evalCp: number | null;
  evalMate: number | null;
  quality: MoveQuality;
  accuracy: number | null;
}

export interface PvLine {
  multipv: number;
  depth: number;
  seldepth: number;
  scoreCp: number | null;
  scoreMate: number | null;
  nodes: number;
  nps: number;
  pvUci: string[];
  pvSan: string[];
}

export interface EvalSnapshot {
  fen: string;
  turn: PlayerColor;
  depth: number;
  nodes: number;
  nps: number;
  /** Always normalized from White's perspective in centipawns (+ = White better) */
  whiteCp: number | null;
  /** Always normalized from White's perspective (+ = White mates in N, - = Black mates) */
  whiteMate: number | null;
  lines: PvLine[];
  searching: boolean;
}

export interface PendingPromotion {
  from: number;
  to: number;
  color: PlayerColor;
}

export interface CapturedSummary {
  whiteCaptured: number[]; // black piece types captured by White
  blackCaptured: number[]; // white piece types captured by Black
  materialBalance: number; // + favors White
}

export interface BoardTheme {
  id: string;
  label: string;
  lightSquare: string;
  darkSquare: string;
  coordLight: string;
  coordDark: string;
  lastMoveLight: string;
  lastMoveDark: string;
}

export const DEFAULT_THEME_ID = 'esmeralda';

export const BOARD_THEMES: BoardTheme[] = [
  {
    id: 'esmeralda',
    label: 'Verde Torneo',
    lightSquare: '#EBECD0',
    darkSquare: '#739552',
    coordLight: '#739552',
    coordDark: '#EBECD0',
    lastMoveLight: 'rgba(245, 246, 130, 0.82)',
    lastMoveDark: 'rgba(185, 202, 67, 0.86)',
  },
  {
    id: 'nogal',
    label: 'Madera Nogal',
    lightSquare: '#F0D9B5',
    darkSquare: '#B58863',
    coordLight: '#8B6547',
    coordDark: '#F0D9B5',
    lastMoveLight: 'rgba(245, 224, 108, 0.62)',
    lastMoveDark: 'rgba(205, 182, 66, 0.6)',
  },
  {
    id: 'oceano',
    label: 'Azul Torneo',
    lightSquare: '#DEE3E6',
    darkSquare: '#8CA2AD',
    coordLight: '#5C737E',
    coordDark: '#DEE3E6',
    lastMoveLight: 'rgba(130, 204, 240, 0.56)',
    lastMoveDark: 'rgba(92, 174, 222, 0.56)',
  },
  {
    id: 'grafito',
    label: 'Pizarra Grafito',
    lightSquare: '#D8DCE2',
    darkSquare: '#535D6B',
    coordLight: '#3B4452',
    coordDark: '#D8DCE2',
    lastMoveLight: 'rgba(245, 222, 112, 0.52)',
    lastMoveDark: 'rgba(215, 188, 72, 0.44)',
  },
  {
    id: 'caoba',
    label: 'Caoba Real',
    lightSquare: '#EFE0CA',
    darkSquare: '#884737',
    coordLight: '#6B3426',
    coordDark: '#EFE0CA',
    lastMoveLight: 'rgba(245, 212, 104, 0.56)',
    lastMoveDark: 'rgba(218, 178, 66, 0.5)',
  },
  {
    id: 'amatista',
    label: 'Amatista',
    lightSquare: '#E6E0EE',
    darkSquare: '#6A5888',
    coordLight: '#504269',
    coordDark: '#E6E0EE',
    lastMoveLight: 'rgba(196, 172, 246, 0.52)',
    lastMoveDark: 'rgba(164, 134, 232, 0.46)',
  },
  {
    id: 'zafiro',
    label: 'Zafiro',
    lightSquare: '#E1E7F0',
    darkSquare: '#3D5F8A',
    coordLight: '#2E496B',
    coordDark: '#E1E7F0',
    lastMoveLight: 'rgba(130, 198, 248, 0.5)',
    lastMoveDark: 'rgba(92, 162, 226, 0.46)',
  },
  {
    id: 'nocturno',
    label: 'Carbón Mate',
    lightSquare: '#CBC8C2',
    darkSquare: '#474542',
    coordLight: '#33312F',
    coordDark: '#CBC8C2',
    lastMoveLight: 'rgba(129, 182, 76, 0.52)',
    lastMoveDark: 'rgba(129, 182, 76, 0.44)',
  },
];

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export function squareToAlgebraic(sq: number): string {
  const file = String.fromCharCode(97 + (sq & 7));
  const rank = String.fromCharCode(49 + (sq >> 3));
  return file + rank;
}

export function algebraicToSquare(alg: string): number {
  if (alg.length < 2) return -1;
  const f = alg.charCodeAt(0) - 97;
  const r = alg.charCodeAt(1) - 49;
  if (f < 0 || f > 7 || r < 0 || r > 7) return -1;
  return (r << 3) | f;
}
