import { CubieCube, MOVES, MOVE_NAMES } from './cubie';

// Kociemba's two-phase algorithm.
//
// Phase 1 searches all 18 moves until every corner and edge is oriented and
// the four middle-layer edges are back in the middle layer. From there, the
// cube can be finished with only U, D and half turns of the sides, which never
// undo that work. Phase 2 searches those 10 moves to the solved cube.
//
// Each phase works on small numbers ("coordinates") instead of whole cubes.
// Move tables give a coordinate after any move; pruning tables, filled by a
// breadth-first search out from the solved cube, give a lower bound on the
// moves still needed, so IDA* can cut off any branch that cannot finish in time.

const N_TWIST = 2187, N_FLIP = 2048, N_SLICE = 495, N_PERM = 40320, N_SLICE_SORTED = 24;
/** The moves of phase 2: U and D turns, and half turns of the four sides. */
const PHASE2 = [0, 1, 2, 4, 7, 9, 10, 11, 13, 16];

export interface Tables {
  twist: Uint16Array; flip: Uint16Array; slice: Uint16Array;
  corners: Uint16Array; udEdges: Uint16Array; sliceSorted: Uint8Array;
  pruneTwist: Int8Array; pruneFlip: Int8Array; pruneCorners: Int8Array; pruneEdges: Int8Array;
}

type Coord = 'twist' | 'flip' | 'slice' | 'corners' | 'udEdges' | 'sliceSorted';

function moveTable(coord: Coord, n: number, moves: number[], Out: typeof Uint16Array | typeof Uint8Array) {
  const t = new Out(n * 18);
  const c = new CubieCube();
  for (let i = 0; i < n; i++) {
    for (const m of moves) {
      const a = new CubieCube();
      a[coord] = i;
      c.cp = a.cp; c.co = a.co; c.ep = a.ep; c.eo = a.eo;
      t[i * 18 + m] = c.multiply(MOVES[m])[coord];
    }
  }
  return t;
}

/** Breadth-first search over the pair (a, b), from (0, 0): the fewest moves to reach each pair. */
function pruneTable(tA: ArrayLike<number>, nA: number, tB: ArrayLike<number>, nB: number, moves: number[]) {
  const dist = new Int8Array(nA * nB).fill(-1);
  const queue = new Int32Array(nA * nB);
  let head = 0, tail = 0;
  dist[0] = 0;
  queue[tail++] = 0;
  while (head < tail) {
    const s = queue[head++], a = Math.floor(s / nB), b = s % nB, d = dist[s] + 1;
    for (const m of moves) {
      const t = tA[a * 18 + m] * nB + tB[b * 18 + m];
      if (dist[t] < 0) { dist[t] = d; queue[tail++] = t; }
    }
  }
  return dist;
}

const ALL = Array.from({ length: 18 }, (_, i) => i);

/** Builds every table. Takes about a second, so the page does it in a worker. */
export function buildTables(): Tables {
  const twist = moveTable('twist', N_TWIST, ALL, Uint16Array) as Uint16Array;
  const flip = moveTable('flip', N_FLIP, ALL, Uint16Array) as Uint16Array;
  const slice = moveTable('slice', N_SLICE, ALL, Uint16Array) as Uint16Array;
  const corners = moveTable('corners', N_PERM, PHASE2, Uint16Array) as Uint16Array;
  const udEdges = moveTable('udEdges', N_PERM, PHASE2, Uint16Array) as Uint16Array;
  const sliceSorted = moveTable('sliceSorted', N_SLICE_SORTED, PHASE2, Uint8Array) as Uint8Array;
  return {
    twist, flip, slice, corners, udEdges, sliceSorted,
    pruneTwist: pruneTable(slice, N_SLICE, twist, N_TWIST, ALL),
    pruneFlip: pruneTable(slice, N_SLICE, flip, N_FLIP, ALL),
    pruneCorners: pruneTable(sliceSorted, N_SLICE_SORTED, corners, N_PERM, PHASE2),
    pruneEdges: pruneTable(sliceSorted, N_SLICE_SORTED, udEdges, N_PERM, PHASE2),
  };
}

export interface Solution {
  /** Every move, in order. */
  moves: string[];
  /** How many of them are phase 1; the rest are phase 2. */
  phase1: number;
  /** Phase 1 solutions tried, and the time spent searching. */
  tried: number;
  ms: number;
}

// A move may not follow a turn of the same face, and of two opposite faces
// (three apart in U R F D L B) only the order with the lower one first is kept.
const allowed = (m: number, last: number) => last < 0 || (((m / 3) | 0) !== ((last / 3) | 0) && ((m / 3) | 0) !== ((last / 3) | 0) - 3);

/**
 * Solves a cube. Keeps looking for shorter solutions until one is at most
 * `target` moves long or `budgetMs` has passed, and always returns the shortest found.
 */
export function solve(cube: CubieCube, tables: Tables, { target = 20, budgetMs = 400, maxLength = 30 } = {}): Solution {
  const T = tables;
  const start = performance.now();
  if (cube.equals(new CubieCube())) return { moves: [], phase1: 0, tried: 0, ms: 0 };

  let best: number[] | null = null, bestPhase1 = 0, limit = maxLength, tried = 0;
  const path1: number[] = [], path2: number[] = [];
  const out = () => performance.now() - start > budgetMs && best !== null;

  const search2 = (corners: number, edges: number, ss: number, togo: number, last: number): boolean => {
    if (togo === 0) return corners === 0 && edges === 0 && ss === 0;
    const base = ss * N_PERM;
    if (Math.max(T.pruneCorners[base + corners], T.pruneEdges[base + edges]) > togo) return false;
    for (const m of PHASE2) {
      if (!allowed(m, last)) continue;
      path2.push(m);
      if (search2(T.corners[corners * 18 + m], T.udEdges[edges * 18 + m], T.sliceSorted[ss * 18 + m], togo - 1, m)) return true;
      path2.pop();
    }
    return false;
  };

  const phase2 = (depth1: number) => {
    tried++;
    const c = cube.clone();
    for (const m of path1) c.multiply(MOVES[m]);
    const corners = c.corners, edges = c.udEdges, ss = c.sliceSorted;
    const last = path1.length ? path1[path1.length - 1] : -1;
    for (let d2 = 0; depth1 + d2 < limit; d2++) {
      path2.length = 0;
      if (search2(corners, edges, ss, d2, last)) {
        best = [...path1, ...path2];
        bestPhase1 = depth1;
        limit = best.length;
        return;
      }
    }
  };

  const search1 = (twist: number, flip: number, slice: number, togo: number, last: number): boolean => {
    if (out()) return true;
    const h = Math.max(T.pruneTwist[slice * N_TWIST + twist], T.pruneFlip[slice * N_FLIP + flip]);
    if (h > togo) return false;
    if (togo === 0) {
      // A phase 1 solution; only those that do not end on a phase 2 move are new.
      if (last < 0 || !PHASE2.includes(last)) phase2(path1.length);
      return false;
    }
    for (let m = 0; m < 18; m++) {
      if (!allowed(m, last)) continue;
      path1.push(m);
      const stop = search1(T.twist[twist * 18 + m], T.flip[flip * 18 + m], T.slice[slice * 18 + m], togo - 1, m);
      path1.pop();
      if (stop) return true;
    }
    return false;
  };

  const twist = cube.twist, flip = cube.flip, slice = cube.slice;
  // Each phase 1 depth is searched to the end, so a short solution found later
  // at the same depth still wins; between depths, a good enough one is kept.
  for (let depth = 0; depth < limit; depth++) {
    path1.length = 0;
    if (search1(twist, flip, slice, depth, -1)) break;
    if (best && (best as number[]).length <= target) break;
  }
  if (!best) throw new Error('No solution found');
  return { moves: (best as number[]).map((m) => MOVE_NAMES[m]), phase1: bestPhase1, tried, ms: performance.now() - start };
}
