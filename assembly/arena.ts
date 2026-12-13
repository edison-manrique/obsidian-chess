// Zero-allocation deterministic arena allocator over linear WASM memory.
// All engine buffers are carved once from __heap_base with strict bounds checks.

export const PAGE_BYTES: usize = 65536;
export const MAX_PAGES: usize = 8;
export const MAX_MEMORY_BYTES: usize = MAX_PAGES * PAGE_BYTES;

let arenaBase: usize = 0;
let arenaOffset: usize = 0;
let arenaLimit: usize = 0;

export function arenaInit(): void {
  const heapStart: usize = (__heap_base + 15) & ~15;
  arenaBase = heapStart;
  arenaOffset = heapStart;
  arenaLimit = (memory.size() as usize) * PAGE_BYTES;
}

export function arenaAlloc(bytes: usize, align: usize = 8): usize {
  const mask: usize = align - 1;
  const aligned: usize = (arenaOffset + mask) & ~mask;
  const next: usize = aligned + bytes;

  if (next > arenaLimit) {
    const neededBytes: usize = next - arenaLimit;
    const neededPages: i32 = ((neededBytes + PAGE_BYTES - 1) / PAGE_BYTES) as i32;
    const curPages: i32 = memory.size();
    if (curPages + neededPages > (MAX_PAGES as i32)) {
      unreachable();
    }
    const prev: i32 = memory.grow(neededPages);
    if (prev < 0) {
      unreachable();
    }
    arenaLimit = (memory.size() as usize) * PAGE_BYTES;
  }

  arenaOffset = next;
  memory.fill(aligned, 0, bytes);
  return aligned;
}

export function arenaReset(): void {
  arenaOffset = arenaBase;
}

export function arenaUsed(): u32 {
  return (arenaOffset - arenaBase) as u32;
}

export function arenaCapacity(): u32 {
  return (MAX_MEMORY_BYTES - arenaBase) as u32;
}
