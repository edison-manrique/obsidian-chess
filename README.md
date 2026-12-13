# Obsidian Chess

High-performance chess studio powered by a **zero-allocation AssemblyScript WebAssembly engine**, a **high-DPI Canvas 2D board renderer**, **SolidJS 2.0**, and **Stockfish 19** for both competitive play and real-time MultiPV analysis.

## Architecture

### 1. Zero-Allocation AssemblyScript Engine (`/assembly`)
Built completely from scratch without external chess libraries, compiled with `--runtime stub` and bounded linear memory (`initialMemory: 4` pages, `maximumMemory: 8` pages):
- `arena.ts`: Deterministic bump allocator over linear WASM memory (`__heap_base`), eliminating garbage collection and dynamic heap leaks.
- `board.ts`: 64-byte mailbox + 16 bitboards (`u64`), incremental Zobrist hashing, FEN parser/serializer, make/unmake stack, threefold repetition, 50-move rule, and insufficient material detection.
- `movegen.ts`: Precomputed bitboard attack tables (knights, kings, pawns), sliding ray generation, legal move filtering, castling, en passant, promotions, and square attack-control maps.
- `san.ts` & `perft.ts`: Algebraic SAN disambiguation (`+`, `#`, `O-O`, `=Q`), UCI move parsing, and recursive Perft verification.

### 2. High-Performance Canvas2D Renderer (`/src/mods`)
- `wasmEngine.ts`: Zero-copy `Uint8Array` / `Uint32Array` linear-memory TypeScript wrapper.
- `pieceSprites.ts`: Offscreen DPR-scaled Staunton piece sprite atlas (`Path2D` cached).
- `boardRenderer.ts`: On-demand `requestAnimationFrame` renderer with cubic-out piece sliding, pointer drag-and-drop, MultiPV evaluation arrows, threat-map overlay, and a pre-allocated zero-GC capture spark pool.
- `stockfishClient.ts`: UCI Web Worker bridge to single-threaded Stockfish 19 NNUE Lite (`MultiPV 3`, Elo/Skill presets).

### 3. SolidJS 2.0 Interface (`/src/components`, `/src/styles`)
- Full `100vw × 100vh` studio layout with CSS Modules (`*.modular.css`) exclusively in `/src/styles/`.
- Play vs Stockfish (Casual, Club, Master, Grandmaster) or open Analysis Studio with live evaluation bar, MultiPV lines, move quality badges, FEN import/export, and full ply history navigation.

## Folder Structure

```text
/assembly          AssemblyScript WASM chess engine (stub runtime, arena.ts)
/public            Static assets, favicon.svg, compiled WASM & Stockfish worker
/src/components    SolidJS 2.0 .tsx UI components & modals
/src/mods          Pure TypeScript modules (WASM wrapper, Stockfish, Canvas, Store)
/src/styles        Global & *.modular.css stylesheets
/test              Node test runner unit & Perft suites
```

## Scripts

```bash
npm run build:wasm   # Compile AssemblyScript engine to public/wasm/chess_engine.wasm
npm run dev          # Start Vite dev server on port 3000
npm run lint         # TypeScript typecheck (tsc --noEmit)
npm test             # Run Perft, rules, arena, and UCI unit tests
npm run build        # Compile WASM + production Vite bundle
```

## Author & License

- **Author**: Edison Manrique Chocce
- **License**: [Apache License 2.0](./LICENSE)
