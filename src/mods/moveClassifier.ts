import {
  BLACK_BIT,
  COLOR_WHITE,
  PIECE_BISHOP,
  PIECE_KING,
  PIECE_KNIGHT,
  PIECE_PAWN,
  PIECE_QUEEN,
  PIECE_ROOK,
  type MoveQuality,
  type PlayerColor,
} from './types';

import type { ChessWasmEngine } from './wasmEngine';

export interface QualityMeta {
  id: Exclude<MoveQuality, null>;
  symbol: string;
  label: string;
  color: string;
  textColor: string;
}

export const QUALITY_META: Record<Exclude<MoveQuality, null>, QualityMeta> = {
  brillante: {
    id: 'brillante',
    symbol: '!!',
    label: 'Brillante',
    color: '#1BA8A6',
    textColor: '#FFFFFF',
  },
  genial: {
    id: 'genial',
    symbol: '!',
    label: 'Genial',
    color: '#4F9CF9',
    textColor: '#FFFFFF',
  },
  mejor: {
    id: 'mejor',
    symbol: '★',
    label: 'Mejor',
    color: '#81B64C',
    textColor: '#FFFFFF',
  },
  excelente: {
    id: 'excelente',
    symbol: '✓',
    label: 'Excelente',
    color: '#96CA60',
    textColor: '#FFFFFF',
  },
  buena: {
    id: 'buena',
    symbol: '○',
    label: 'Buena',
    color: '#9E9A93',
    textColor: '#FFFFFF',
  },
  imprecision: {
    id: 'imprecision',
    symbol: '?!',
    label: 'Imprecisión',
    color: '#F0B93A',
    textColor: '#1F1A0D',
  },
  error: {
    id: 'error',
    symbol: '?',
    label: 'Error',
    color: '#E58F2A',
    textColor: '#FFFFFF',
  },
  grave: {
    id: 'grave',
    symbol: '??',
    label: 'Error grave',
    color: '#CA3431',
    textColor: '#FFFFFF',
  },
};

export function getQualityMeta(quality: MoveQuality): QualityMeta | null {
  return quality ? QUALITY_META[quality] : null;
}

export function pieceCentipawnValue(pieceCode: number): number {
  const pt = pieceCode & 7;
  if (pt === PIECE_PAWN) return 100;
  if (pt === PIECE_KNIGHT) return 320;
  if (pt === PIECE_BISHOP) return 330;
  if (pt === PIECE_ROOK) return 500;
  if (pt === PIECE_QUEEN) return 900;
  if (pt === PIECE_KING) return 20000;
  return 0;
}

/** Standard logistic expected score / win probability in [0, 1] from a side's centipawn/mate perspective */
export function computeWinProbability(cp: number | null, mate: number | null): number {
  if (mate !== null) {
    return mate > 0 ? 1 : 0;
  }
  if (cp === null) return 0.5;
  const clamped = Math.max(-1500, Math.min(1500, cp));
  return 1 / (1 + Math.exp(-0.00368208 * clamped));
}

export function computeMoveAccuracy(
  moverColor: PlayerColor,
  preWhiteCp: number | null,
  preWhiteMate: number | null,
  postWhiteCp: number | null,
  postWhiteMate: number | null,
  wasmEngine?: ChessWasmEngine | null
): number | null {
  if (
    (preWhiteCp === null && preWhiteMate === null) ||
    (postWhiteCp === null && postWhiteMate === null)
  ) {
    return null;
  }
  if (wasmEngine) {
    return wasmEngine.getMoveAccuracyPct(
      moverColor,
      preWhiteCp,
      preWhiteMate,
      postWhiteCp,
      postWhiteMate
    );
  }
  const sign = moverColor === COLOR_WHITE ? 1 : -1;
  const preCp = preWhiteCp !== null ? preWhiteCp * sign : null;
  const postCp = postWhiteCp !== null ? postWhiteCp * sign : null;
  const preMate = preWhiteMate !== null ? preWhiteMate * sign : null;
  const postMate = postWhiteMate !== null ? postWhiteMate * sign : null;

  const winBefore = computeWinProbability(preCp, preMate) * 100;
  const winAfter = computeWinProbability(postCp, postMate) * 100;
  const wpLoss = Math.max(0, winBefore - winAfter);

  const effPreCp = Math.max(-1500, Math.min(1500, preMate !== null ? (preMate > 0 ? 1500 : -1500) : (preCp ?? 0)));
  const effPostCp = Math.max(-1500, Math.min(1500, postMate !== null ? (postMate > 0 ? 1500 : -1500) : (postCp ?? 0)));
  const cpLoss = Math.max(0, effPreCp - effPostCp);
  const effLoss = wpLoss + Math.max(0, (cpLoss - 40) * 0.018);

  return Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.048 * effLoss) - 3.1669));
}

/**
 * Aggregates per-move accuracies into a realistic game accuracy percentage.
 * Blends harmonic mean (55%) with arithmetic mean (45%) so serious blunders
 * meaningfully lower the final score instead of being masked by quiet moves.
 */
export function computeGameAccuracy(moveAccuracies: ReadonlyArray<number | null>): number | null {
  let count = 0;
  let sum = 0;
  let invSum = 0;
  for (let i = 0; i < moveAccuracies.length; i++) {
    const val = moveAccuracies[i];
    if (val === null || !Number.isFinite(val)) continue;
    const clamped = Math.max(0, Math.min(100, val));
    sum += clamped;
    invSum += 1 / Math.max(8, clamped);
    count++;
  }
  if (count === 0) return null;
  const arith = sum / count;
  const harm = count / invSum;
  const blended = Math.max(0, Math.min(100, 0.55 * harm + 0.45 * arith));
  return Math.round(blended * 10) / 10;
}

/** Detects whether a played move places a higher-value piece onto an opponent-attacked square without equal material compensation */
export function isTacticalSacrifice(
  movedPiece: number,
  capturedPiece: number,
  toSq: number,
  attackMapAfter: Uint8Array | null,
  moverColor: PlayerColor
): boolean {
  const movedType = movedPiece & 7;
  if (movedType === PIECE_KING || movedType === PIECE_PAWN) return false;
  if (!attackMapAfter || toSq < 0 || toSq >= 64) return false;

  const oppAttackBit = moverColor === COLOR_WHITE ? 2 : 1;
  const isAttackedByOpponent = (attackMapAfter[toSq] & oppAttackBit) !== 0;
  if (!isAttackedByOpponent) return false;

  const movedVal = pieceCentipawnValue(movedPiece);
  const capturedVal = pieceCentipawnValue(capturedPiece);
  return movedVal - capturedVal >= 180;
}

export interface ClassifyMoveInput {
  moverColor: PlayerColor;
  playedUci: string;
  bestUci: string | null;
  preWhiteCp: number | null;
  preWhiteMate: number | null;
  secondWhiteCp: number | null;
  secondWhiteMate: number | null;
  postWhiteCp: number | null;
  postWhiteMate: number | null;
  materialDeltaWhiteCp: number;
  isSacrificeMove: boolean;
}

function toMoverPerspective(
  moverColor: PlayerColor,
  whiteCp: number | null,
  whiteMate: number | null
): { cp: number | null; mate: number | null } {
  const sign = moverColor === COLOR_WHITE ? 1 : -1;
  return {
    cp: whiteCp !== null ? whiteCp * sign : null,
    mate: whiteMate !== null ? whiteMate * sign : null,
  };
}

export function classifyMove(
  input: ClassifyMoveInput,
  wasmEngine?: ChessWasmEngine | null
): MoveQuality {
  if (input.postWhiteCp === null && input.postWhiteMate === null) {
    return null;
  }
  if (input.preWhiteCp === null && input.preWhiteMate === null) {
    return null;
  }

  const isTopMove =
    input.bestUci !== null &&
    input.playedUci.trim().toLowerCase() === input.bestUci.trim().toLowerCase();
  const moverSign = input.moverColor === COLOR_WHITE ? 1 : -1;
  const materialDeltaMover = input.materialDeltaWhiteCp * moverSign;
  const sacrifice = input.isSacrificeMove || materialDeltaMover <= -150;

  if (wasmEngine) {
    return wasmEngine.classifyMove({
      moverColor: input.moverColor,
      isTopMove,
      preWhiteCp: input.preWhiteCp,
      preWhiteMate: input.preWhiteMate,
      secondWhiteCp: input.secondWhiteCp,
      secondWhiteMate: input.secondWhiteMate,
      postWhiteCp: input.postWhiteCp,
      postWhiteMate: input.postWhiteMate,
      isSacrifice: sacrifice,
    });
  }

  const pre = toMoverPerspective(input.moverColor, input.preWhiteCp, input.preWhiteMate);
  const post = toMoverPerspective(input.moverColor, input.postWhiteCp, input.postWhiteMate);

  const winBefore = computeWinProbability(pre.cp, pre.mate);
  const winAfter = computeWinProbability(post.cp, post.mate);
  const winLoss = Math.max(0, winBefore - winAfter);

  if (post.mate !== null && post.mate < 0 && (pre.mate === null || pre.mate > 0)) {
    return 'grave';
  }
  if (pre.mate !== null && pre.mate > 0 && post.mate === null && winAfter < 0.72) {
    return 'grave';
  }

  if (sacrifice && winLoss <= 0.025 && winAfter >= 0.44 && winBefore <= 0.96) {
    return 'brillante';
  }

  let secondGap = 0;
  if (input.secondWhiteCp !== null || input.secondWhiteMate !== null) {
    const second = toMoverPerspective(
      input.moverColor,
      input.secondWhiteCp,
      input.secondWhiteMate
    );
    const winSecond = computeWinProbability(second.cp, second.mate);
    secondGap = winBefore - winSecond;
  }

  if (
    winLoss <= 0.015 &&
    winAfter >= 0.4 &&
    ((secondGap >= 0.14 && (isTopMove || winAfter >= winBefore - 0.01)) ||
      (winBefore < 0.54 && winAfter >= 0.68))
  ) {
    return 'genial';
  }

  if (isTopMove || winLoss <= 0.02) {
    return 'mejor';
  }
  if (winLoss <= 0.05) {
    return 'excelente';
  }
  if (winLoss <= 0.09) {
    return 'buena';
  }
  if (winLoss <= 0.16) {
    return 'imprecision';
  }
  if (winLoss <= 0.28) {
    return 'error';
  }
  return 'grave';
}

export function isWhitePiece(pieceCode: number): boolean {
  return pieceCode !== 0 && (pieceCode & BLACK_BIT) === 0;
}
