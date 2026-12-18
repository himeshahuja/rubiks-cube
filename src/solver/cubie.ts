// The cube at the level of pieces, as Kociemba describes it: where each of the
// 8 corners and 12 edges sits, and how it is twisted or flipped there.
//
// Corners: URF UFL ULB UBR DFR DLF DBL DRB (0..7)
// Edges:   UR UF UL UB DR DF DL DB FR FL BL BR (0..11)
//
// a.multiply(b) means "do a, then b", so a scramble is built by multiplying
// the solved cube by one move after another.

export class CubieCube {
  constructor(
    public cp = [0, 1, 2, 3, 4, 5, 6, 7],
    public co = [0, 0, 0, 0, 0, 0, 0, 0],
    public ep = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
    public eo = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  ) {}

  clone() { return new CubieCube([...this.cp], [...this.co], [...this.ep], [...this.eo]); }

  multiply(b: CubieCube): this {
    const cp = this.cp.map((_, i) => this.cp[b.cp[i]]);
    const co = this.co.map((_, i) => (this.co[b.cp[i]] + b.co[i]) % 3);
    const ep = this.ep.map((_, i) => this.ep[b.ep[i]]);
    const eo = this.eo.map((_, i) => (this.eo[b.ep[i]] + b.eo[i]) % 2);
    this.cp = cp; this.co = co; this.ep = ep; this.eo = eo;
    return this;
  }

  equals(b: CubieCube) {
    return [this.cp, this.co, this.ep, this.eo].every((a, k) => a.every((v, i) => v === [b.cp, b.co, b.ep, b.eo][k][i]));
  }

  // ---- Coordinates ---------------------------------------------------------

  /** Corner orientation, 0..2186. The last corner's twist follows from the others. */
  get twist() { let t = 0; for (let i = 0; i < 7; i++) t = 3 * t + this.co[i]; return t; }
  set twist(t: number) {
    let sum = 0;
    for (let i = 6; i >= 0; i--) { this.co[i] = t % 3; sum += this.co[i]; t = Math.floor(t / 3); }
    this.co[7] = (3 - (sum % 3)) % 3;
  }

  /** Edge orientation, 0..2047. */
  get flip() { let f = 0; for (let i = 0; i < 11; i++) f = 2 * f + this.eo[i]; return f; }
  set flip(f: number) {
    let sum = 0;
    for (let i = 10; i >= 0; i--) { this.eo[i] = f % 2; sum += this.eo[i]; f = Math.floor(f / 2); }
    this.eo[11] = sum % 2;
  }

  /** Which four positions hold the middle-layer edges (FR FL BL BR), 0..494; 0 when they are home. */
  get slice() {
    let a = 0, x = 0;
    for (let j = 11; j >= 0; j--) if (this.ep[j] >= 8) { a += choose(11 - j, x + 1); x++; }
    return a;
  }
  set slice(a: number) {
    const slice = [8, 9, 10, 11], other = [0, 1, 2, 3, 4, 5, 6, 7];
    this.ep.fill(-1);
    let x = 4;
    for (let j = 0; j < 12; j++) {
      if (x > 0 && a - choose(11 - j, x) >= 0) { this.ep[j] = slice[4 - x]; a -= choose(11 - j, x); x--; }
    }
    let k = 0;
    for (let j = 0; j < 12; j++) if (this.ep[j] === -1) this.ep[j] = other[k++];
  }

  /** Corner permutation, 0..40319. */
  get corners() { return permIndex(this.cp); }
  set corners(i: number) { this.cp = permFromIndex(i, 8); }

  /** Permutation of the eight U and D edges, 0..40319. Only meaningful once the middle-layer edges are in the middle layer. */
  get udEdges() { return permIndex(this.ep.slice(0, 8)); }
  set udEdges(i: number) { this.ep = [...permFromIndex(i, 8), 8, 9, 10, 11]; }

  /** Permutation of the four middle-layer edges among themselves, 0..23. */
  get sliceSorted() { return permIndex(this.ep.slice(8).map((e) => e - 8)); }
  set sliceSorted(i: number) { this.ep = [0, 1, 2, 3, 4, 5, 6, 7, ...permFromIndex(i, 4).map((e) => e + 8)]; }

  /** Whether this is a cube that can be reached by turning: right pieces, twists and flips adding up, and even parity. */
  isValid() {
    const all = (p: number[], n: number) => p.length === n && [...p].sort((a, b) => a - b).every((v, i) => v === i);
    if (!all(this.cp, 8) || !all(this.ep, 12)) return false;
    if (this.co.reduce((a, b) => a + b, 0) % 3 || this.eo.reduce((a, b) => a + b, 0) % 2) return false;
    return parity(this.cp) === parity(this.ep);
  }
}

const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];

export function choose(n: number, k: number) {
  if (k < 0 || k > n) return 0;
  let r = 1;
  for (let i = 0; i < k; i++) r = (r * (n - i)) / (i + 1);
  return Math.round(r);
}

/** Lehmer code: identity is 0. */
function permIndex(p: number[]) {
  let idx = 0;
  for (let i = 0; i < p.length; i++) {
    let smaller = 0;
    for (let j = i + 1; j < p.length; j++) if (p[j] < p[i]) smaller++;
    idx += smaller * FACT[p.length - 1 - i];
  }
  return idx;
}

function permFromIndex(idx: number, n: number) {
  const left = Array.from({ length: n }, (_, i) => i), out: number[] = [];
  for (let i = 0; i < n; i++) {
    const f = FACT[n - 1 - i], d = Math.floor(idx / f);
    idx %= f;
    out.push(left.splice(d, 1)[0]);
  }
  return out;
}

function parity(p: number[]) {
  let s = 0;
  for (let i = 0; i < p.length; i++) for (let j = i + 1; j < p.length; j++) if (p[j] < p[i]) s++;
  return s % 2;
}

// ---- The six quarter turns, each clockwise as seen from outside its face ----

const U = new CubieCube([3, 0, 1, 2, 4, 5, 6, 7], [0, 0, 0, 0, 0, 0, 0, 0], [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11], [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
const R = new CubieCube([4, 1, 2, 0, 7, 5, 6, 3], [2, 0, 0, 1, 1, 0, 0, 2], [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0], [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
const F = new CubieCube([1, 5, 2, 3, 0, 4, 6, 7], [1, 2, 0, 0, 2, 1, 0, 0], [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11], [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0]);
const D = new CubieCube([0, 1, 2, 3, 5, 6, 7, 4], [0, 0, 0, 0, 0, 0, 0, 0], [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11], [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
const L = new CubieCube([0, 2, 6, 3, 4, 1, 5, 7], [0, 1, 2, 0, 0, 2, 1, 0], [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11], [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
const B = new CubieCube([0, 1, 3, 7, 4, 5, 2, 6], [0, 0, 1, 2, 0, 0, 2, 1], [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7], [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1]);

/** The six faces in Kociemba's order; opposite faces are three apart. */
export const FACE_ORDER = ['U', 'R', 'F', 'D', 'L', 'B'] as const;
export type SolverFace = (typeof FACE_ORDER)[number];

/** All 18 moves, numbered face * 3 + (quarter turns - 1): U U2 U' R R2 R' ... */
export const MOVES: CubieCube[] = [U, R, F, D, L, B].flatMap((q) => {
  const twice = q.clone().multiply(q), thrice = twice.clone().multiply(q);
  return [q, twice, thrice];
});

export const MOVE_NAMES = FACE_ORDER.flatMap((f) => [f, `${f}2`, `${f}'`]);

/** Applies a move sequence such as "R U R' U'" to a cube. */
export function applyMoves(cube: CubieCube, moves: string) {
  for (const m of moves.trim().split(/\s+/).filter(Boolean)) {
    const i = MOVE_NAMES.indexOf(m);
    if (i < 0) throw new Error(`Unknown move ${m}`);
    cube.multiply(MOVES[i]);
  }
  return cube;
}

// ---- Facelets ----------------------------------------------------------------
// 54 stickers in the order U1..U9 R1..R9 F1..F9 D1..D9 L1..L9 B1..B9, each face
// read row by row as it appears in the standard net (U with B at the top, D
// with F at the top, the side faces with U at the top).

const f = (face: SolverFace, n: number) => FACE_ORDER.indexOf(face) * 9 + n - 1;
const CORNER_FACELETS = [
  [f('U', 9), f('R', 1), f('F', 3)], [f('U', 7), f('F', 1), f('L', 3)], [f('U', 1), f('L', 1), f('B', 3)], [f('U', 3), f('B', 1), f('R', 3)],
  [f('D', 3), f('F', 9), f('R', 7)], [f('D', 1), f('L', 9), f('F', 7)], [f('D', 7), f('B', 9), f('L', 7)], [f('D', 9), f('R', 9), f('B', 7)],
];
const EDGE_FACELETS = [
  [f('U', 6), f('R', 2)], [f('U', 8), f('F', 2)], [f('U', 4), f('L', 2)], [f('U', 2), f('B', 2)],
  [f('D', 6), f('R', 8)], [f('D', 2), f('F', 8)], [f('D', 4), f('L', 8)], [f('D', 8), f('B', 8)],
  [f('F', 6), f('R', 4)], [f('F', 4), f('L', 6)], [f('B', 6), f('L', 4)], [f('B', 4), f('R', 6)],
];
const CORNER_COLOURS = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_COLOURS = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

/** Reads a 54-letter facelet string (each letter names the face whose colour is there) into pieces. Throws if it is not a real cube. */
export function fromFacelets(s: string): CubieCube {
  if (!/^[URFDLB]{54}$/.test(s)) throw new Error('A cube is 54 stickers of U R F D L B');
  const c = new CubieCube();
  for (let i = 0; i < 8; i++) {
    const at = CORNER_FACELETS[i];
    const ori = at.findIndex((k) => s[k] === 'U' || s[k] === 'D');
    const c1 = s[at[(ori + 1) % 3]], c2 = s[at[(ori + 2) % 3]];
    const j = CORNER_COLOURS.findIndex((n) => n[1] === c1 && n[2] === c2);
    if (ori < 0 || j < 0) throw new Error('These stickers do not make a real corner');
    c.cp[i] = j; c.co[i] = ori;
  }
  for (let i = 0; i < 12; i++) {
    const [a, b] = EDGE_FACELETS[i].map((k) => s[k]);
    let j = EDGE_COLOURS.indexOf(a + b);
    if (j >= 0) { c.ep[i] = j; c.eo[i] = 0; continue; }
    j = EDGE_COLOURS.indexOf(b + a);
    if (j < 0) throw new Error('These stickers do not make a real edge');
    c.ep[i] = j; c.eo[i] = 1;
  }
  if (!c.isValid()) throw new Error('This cube cannot be reached by turning');
  return c;
}

/** The facelet string of a cube of pieces. */
export function toFacelets(c: CubieCube): string {
  const s: string[] = FACE_ORDER.flatMap((face) => Array(9).fill(face));
  for (let i = 0; i < 8; i++) for (let k = 0; k < 3; k++) s[CORNER_FACELETS[i][(k + c.co[i]) % 3]] = CORNER_COLOURS[c.cp[i]][k];
  for (let i = 0; i < 12; i++) for (let k = 0; k < 2; k++) s[EDGE_FACELETS[i][(k + c.eo[i]) % 2]] = EDGE_COLOURS[c.ep[i]][k];
  return s.join('');
}
