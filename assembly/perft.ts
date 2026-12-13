import { makeMove, turn, unmakeMove } from './board';
import { generatePseudoLegalMoves, isSideInCheck, moveStackPtr } from './movegen';
import { MAX_MOVES_PER_PLY } from './types';

function perftRec(depth: i32, ply: i32): u64 {
  if (depth <= 0) return 1;

  const pseudoPtr = moveStackPtr + ((ply as usize) * (MAX_MOVES_PER_PLY as usize) * 4);
  const count = generatePseudoLegalMoves(pseudoPtr);
  const us = turn;
  let nodes: u64 = 0;

  for (let i: i32 = 0; i < count; i++) {
    const m = load<u32>(pseudoPtr + ((i as usize) << 2));
    makeMove(m);
    if (!isSideInCheck(us)) {
      if (depth == 1) {
        nodes += 1;
      } else {
        nodes += perftRec(depth - 1, ply + 1);
      }
    }
    unmakeMove();
  }

  return nodes;
}

export function runPerft(depth: i32): u64 {
  if (depth <= 0) return 1;
  return perftRec(depth, 0);
}
