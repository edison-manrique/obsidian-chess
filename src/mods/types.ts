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
}

export const DIFFICULTY_PRESETS: Record<DifficultyId, DifficultyPreset> = {
  casual: {
    id: 'casual',
    label: 'Casual',
    eloLabel: '1000 Elo',
    skillLevel: 3,
    elo: 1000,
    limitStrength: true,
    depth: 6,
    movetimeMs: 280,
  },
  club: {
    id: 'club',
    label: 'Club',
    eloLabel: '1550 Elo',
    skillLevel: 10,
    elo: 1550,
    limitStrength: true,
    depth: 10,
    movetimeMs: 420,
  },
  master: {
    id: 'master',
    label: 'Maestro',
    eloLabel: '2200 Elo',
    skillLevel: 16,
    elo: 2200,
    limitStrength: true,
    depth: 14,
    movetimeMs: 650,
  },
  grandmaster: {
    id: 'grandmaster',
    label: 'Gran Maestro',
    eloLabel: 'Fuerza máx.',
    skillLevel: 20,
    elo: 3190,
    limitStrength: false,
    depth: 16,
    movetimeMs: 900,
  },
};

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

export const BOARD_THEMES: BoardTheme[] = [
  {
    id: 'obsidian-gold',
    label: 'Obsidiana y Oro',
    lightSquare: '#DFBF6E',
    darkSquare: '#232832',
    coordLight: '#232832',
    coordDark: '#DFBF6E',
    lastMoveLight: 'rgba(240, 185, 11, 0.44)',
    lastMoveDark: 'rgba(240, 185, 11, 0.32)',
  },
  {
    id: 'walnut',
    label: 'Nogal Clásico',
    lightSquare: '#EAE0CE',
    darkSquare: '#7C5D43',
    coordLight: '#7C5D43',
    coordDark: '#EAE0CE',
    lastMoveLight: 'rgba(240, 185, 11, 0.46)',
    lastMoveDark: 'rgba(240, 185, 11, 0.36)',
  },
  {
    id: 'slate',
    label: 'Pizarra Grafito',
    lightSquare: '#D6DBE2',
    darkSquare: '#3F4A59',
    coordLight: '#3F4A59',
    coordDark: '#D6DBE2',
    lastMoveLight: 'rgba(240, 185, 11, 0.44)',
    lastMoveDark: 'rgba(240, 185, 11, 0.34)',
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
