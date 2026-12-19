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
}

export type PlayerColor = 0 | 1;
export type GameMode = 'play' | 'analysis';
export type AppState = 'title' | 'playing' | 'paused' | 'gameover';

export type DifficultyId = 'casual' | 'club' | 'master' | 'grandmaster';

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

export const DEFAULT_THEME_ID = 'obsidiana-champan';

export const BOARD_THEMES: BoardTheme[] = [
  {
    id: 'obsidiana-champan',
    label: 'Obsidiana y Oro',
    lightSquare: '#E7DAC0',
    darkSquare: '#2F3643',
    coordLight: '#495264',
    coordDark: '#E7DAC0',
    lastMoveLight: 'rgba(229, 184, 75, 0.44)',
    lastMoveDark: 'rgba(229, 184, 75, 0.34)',
  },
  {
    id: 'esmeralda',
    label: 'Esmeralda Torneo',
    lightSquare: '#EDEED4',
    darkSquare: '#5E8554',
    coordLight: '#47663F',
    coordDark: '#EDEED4',
    lastMoveLight: 'rgba(232, 224, 96, 0.48)',
    lastMoveDark: 'rgba(186, 206, 56, 0.48)',
  },
  {
    id: 'nogal',
    label: 'Nogal Clásico',
    lightSquare: '#EEDABA',
    darkSquare: '#9E734E',
    coordLight: '#7A5638',
    coordDark: '#EEDABA',
    lastMoveLight: 'rgba(222, 198, 92, 0.48)',
    lastMoveDark: 'rgba(202, 174, 62, 0.44)',
  },
  {
    id: 'oceano',
    label: 'Océano Nórdico',
    lightSquare: '#DFE6EC',
    darkSquare: '#4D6B88',
    coordLight: '#3C556D',
    coordDark: '#DFE6EC',
    lastMoveLight: 'rgba(104, 184, 232, 0.42)',
    lastMoveDark: 'rgba(104, 184, 232, 0.34)',
  },
  {
    id: 'grafito',
    label: 'Pizarra Grafito',
    lightSquare: '#D6DBE2',
    darkSquare: '#3F4858',
    coordLight: '#313946',
    coordDark: '#D6DBE2',
    lastMoveLight: 'rgba(229, 184, 75, 0.4)',
    lastMoveDark: 'rgba(229, 184, 75, 0.3)',
  },
  {
    id: 'caoba',
    label: 'Caoba Real',
    lightSquare: '#EFE0CA',
    darkSquare: '#804134',
    coordLight: '#663126',
    coordDark: '#EFE0CA',
    lastMoveLight: 'rgba(235, 196, 94, 0.44)',
    lastMoveDark: 'rgba(235, 196, 94, 0.36)',
  },
  {
    id: 'amatista',
    label: 'Amatista Nocturna',
    lightSquare: '#E6E0EE',
    darkSquare: '#5C4D75',
    coordLight: '#473B5C',
    coordDark: '#E6E0EE',
    lastMoveLight: 'rgba(182, 152, 240, 0.42)',
    lastMoveDark: 'rgba(182, 152, 240, 0.34)',
  },
  {
    id: 'zafiro',
    label: 'Zafiro Imperial',
    lightSquare: '#E1E7F0',
    darkSquare: '#2F4D73',
    coordLight: '#243C5A',
    coordDark: '#E1E7F0',
    lastMoveLight: 'rgba(235, 198, 102, 0.42)',
    lastMoveDark: 'rgba(235, 198, 102, 0.32)',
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
