import {
  BLACK_BIT,
  PIECE_BISHOP,
  PIECE_KING,
  PIECE_KNIGHT,
  PIECE_PAWN,
  PIECE_QUEEN,
  PIECE_ROOK,
} from './types';

export interface SquareThreatInfo {
  whiteAttackers: number;
  blackAttackers: number;
  /** Lowest value (in pawns: P=1, N/B=3, R=5, Q=9, K=100) among attackers of each side */
  whiteMinAttacker: number;
  blackMinAttacker: number;
  /** Piece standing on this square is attacked & undefended, or attacked by a cheaper piece */
  hanging: boolean;
  /** Occupied square where enemy attacks strictly outnumber defenders */
  outnumbered: boolean;
  /** Control classification: 0=none, 1=White only, 2=Black only, 3=Contested */
  control: 0 | 1 | 2 | 3;
}

export interface DetailedThreatMap {
  squares: SquareThreatInfo[];
  hangingCountWhite: number;
  hangingCountBlack: number;
  contestedCount: number;
}

function pieceValue(pt: number): number {
  if (pt === PIECE_PAWN) return 1;
  if (pt === PIECE_KNIGHT || pt === PIECE_BISHOP) return 3;
  if (pt === PIECE_ROOK) return 5;
  if (pt === PIECE_QUEEN) return 9;
  if (pt === PIECE_KING) return 100;
  return 0;
}

const KNIGHT_DELTAS: ReadonlyArray<readonly [number, number]> = [
  [-2, -1], [-2, 1], [-1, -2], [-1, 2],
  [1, -2], [1, 2], [2, -1], [2, 1],
];

const BISHOP_DIRS: ReadonlyArray<readonly [number, number]> = [
  [-1, -1], [-1, 1], [1, -1], [1, 1],
];

const ROOK_DIRS: ReadonlyArray<readonly [number, number]> = [
  [-1, 0], [1, 0], [0, -1], [0, 1],
];

const KING_DELTAS: ReadonlyArray<readonly [number, number]> = [
  [-1, -1], [-1, 0], [-1, 1],
  [0, -1],           [0, 1],
  [1, -1],  [1, 0],  [1, 1],
];

function recordAttack(
  squares: SquareThreatInfo[],
  targetSq: number,
  isBlack: boolean,
  attackerVal: number
): void {
  const cell = squares[targetSq];
  if (isBlack) {
    cell.blackAttackers++;
    if (attackerVal < cell.blackMinAttacker) cell.blackMinAttacker = attackerVal;
  } else {
    cell.whiteAttackers++;
    if (attackerVal < cell.whiteMinAttacker) cell.whiteMinAttacker = attackerVal;
  }
}

/**
 * Computes exact per-square attacker counts, control zones, and tactical threats
 * (hanging/undefended pieces, favorable captures, and outnumbered defenders).
 */
export function computeDetailedThreatMap(board: ArrayLike<number>): DetailedThreatMap {
  const squares: SquareThreatInfo[] = new Array(64);
  for (let sq = 0; sq < 64; sq++) {
    squares[sq] = {
      whiteAttackers: 0,
      blackAttackers: 0,
      whiteMinAttacker: 999,
      blackMinAttacker: 999,
      hanging: false,
      outnumbered: false,
      control: 0,
    };
  }

  for (let sq = 0; sq < 64; sq++) {
    const piece = board[sq];
    if (!piece) continue;
    const isBlack = (piece & BLACK_BIT) !== 0;
    const pt = piece & 7;
    const val = pieceValue(pt);
    const file = sq & 7;
    const rank = sq >> 3;

    if (pt === PIECE_PAWN) {
      const nextRank = rank + (isBlack ? -1 : 1);
      if (nextRank >= 0 && nextRank < 8) {
        if (file > 0) recordAttack(squares, (nextRank << 3) | (file - 1), isBlack, val);
        if (file < 7) recordAttack(squares, (nextRank << 3) | (file + 1), isBlack, val);
      }
      continue;
    }

    if (pt === PIECE_KNIGHT) {
      for (const [df, dr] of KNIGHT_DELTAS) {
        const nf = file + df;
        const nr = rank + dr;
        if (nf >= 0 && nf < 8 && nr >= 0 && nr < 8) {
          recordAttack(squares, (nr << 3) | nf, isBlack, val);
        }
      }
      continue;
    }

    if (pt === PIECE_KING) {
      for (const [df, dr] of KING_DELTAS) {
        const nf = file + df;
        const nr = rank + dr;
        if (nf >= 0 && nf < 8 && nr >= 0 && nr < 8) {
          recordAttack(squares, (nr << 3) | nf, isBlack, val);
        }
      }
      continue;
    }

    const dirs =
      pt === PIECE_BISHOP
        ? BISHOP_DIRS
        : pt === PIECE_ROOK
          ? ROOK_DIRS
          : [...BISHOP_DIRS, ...ROOK_DIRS];

    for (const [df, dr] of dirs) {
      let nf = file + df;
      let nr = rank + dr;
      while (nf >= 0 && nf < 8 && nr >= 0 && nr < 8) {
        const targetSq = (nr << 3) | nf;
        recordAttack(squares, targetSq, isBlack, val);
        if (board[targetSq] !== 0) break;
        nf += df;
        nr += dr;
      }
    }
  }

  let hangingCountWhite = 0;
  let hangingCountBlack = 0;
  let contestedCount = 0;

  for (let sq = 0; sq < 64; sq++) {
    const cell = squares[sq];
    const hasW = cell.whiteAttackers > 0;
    const hasB = cell.blackAttackers > 0;
    if (hasW && hasB) {
      cell.control = 3;
      contestedCount++;
    } else if (hasW) {
      cell.control = 1;
    } else if (hasB) {
      cell.control = 2;
    } else {
      cell.control = 0;
    }

    const piece = board[sq];
    if (!piece) continue;
    const pt = piece & 7;
    if (pt === PIECE_KING) continue; // King check has its own dedicated glow
    const isBlack = (piece & BLACK_BIT) !== 0;
    const myVal = pieceValue(pt);
    const enemyAtk = isBlack ? cell.whiteAttackers : cell.blackAttackers;
    const myDef = isBlack ? cell.blackAttackers : cell.whiteAttackers;
    const enemyMin = isBlack ? cell.whiteMinAttacker : cell.blackMinAttacker;

    if (enemyAtk > 0) {
      const undefended = myDef === 0;
      const attackedByCheaper = enemyMin < myVal;
      if (undefended || attackedByCheaper) {
        cell.hanging = true;
        if (isBlack) hangingCountBlack++;
        else hangingCountWhite++;
      } else if (enemyAtk > myDef) {
        cell.outnumbered = true;
      }
    }
  }

  return {
    squares,
    hangingCountWhite,
    hangingCountBlack,
    contestedCount,
  };
}

/** Formats remaining clock milliseconds as crisp mm:ss (or m:ss.d under 10s). */
export function formatClockMs(ms: number): string {
  const clamped = Math.max(0, ms);
  if (clamped < 10_000) {
    const totalTenths = Math.floor(clamped / 100);
    const secs = Math.floor(totalTenths / 10);
    const tenths = totalTenths % 10;
    return `0:${String(secs).padStart(2, '0')}.${tenths}`;
  }
  const totalSecs = Math.ceil(clamped / 1000);
  const mins = Math.floor(totalSecs / 60);
  const secs = totalSecs % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}
