import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { CubeModel, type Face, FACE_NAMES } from '../src/cube/model';

// A seeded generator so failures can be replayed.
function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}

type Move = [Face, boolean];
const run = (cube: CubeModel, moves: Move[]) => moves.forEach(([f, p]) => cube.turn(f, p));
const inverse = (moves: Move[]): Move[] => [...moves].reverse().map(([f, p]) => [f, !p]);

function scramble(n: number, rand: () => number): Move[] {
  return Array.from({ length: n }, () => [FACE_NAMES[Math.floor(rand() * 6)], rand() < 0.5] as Move);
}

describe('cube model', () => {
  it('starts solved, with 27 cubies and 54 stickers', () => {
    const cube = new CubeModel();
    expect(cube.isSolved()).toBe(true);
    expect(cube.root.children).toHaveLength(27);
    expect(cube.root.children.reduce((n, c) => n + c.children.length, 0)).toBe(54);
  });

  it('is unsolved after any single turn, and solved again after its inverse', () => {
    for (const face of FACE_NAMES) {
      for (const prime of [false, true]) {
        const cube = new CubeModel();
        cube.turn(face, prime);
        expect(cube.isSolved()).toBe(false);
        cube.turn(face, !prime);
        expect(cube.isSolved()).toBe(true);
      }
    }
  });

  it('comes back to solved after four turns of the same face', () => {
    for (const face of FACE_NAMES) {
      const cube = new CubeModel();
      for (let i = 0; i < 3; i++) {
        cube.turn(face);
        expect(cube.isSolved()).toBe(false);
      }
      cube.turn(face);
      expect(cube.isSolved()).toBe(true);
    }
  });

  it("turns clockwise as seen from the face: after U, the front's top row comes from R", () => {
    const cube = new CubeModel();
    cube.turn('U');
    const front = new Vector3(0, 0, 1);
    for (const x of [-1, 0, 1]) expect(cube.stickerAt(new Vector3(x, 1, 1), front)).toBe('R');
    // The rest of the front face is untouched.
    for (const x of [-1, 0, 1]) for (const y of [-1, 0]) expect(cube.stickerAt(new Vector3(x, y, 1), front)).toBe('F');
  });

  it("has order 6 for R U R' U'", () => {
    const cube = new CubeModel();
    const sexy: Move[] = [['R', false], ['U', false], ['R', true], ['U', true]];
    for (let i = 1; i <= 6; i++) {
      run(cube, sexy);
      expect(cube.isSolved()).toBe(i === 6);
    }
  });

  it('undoes random scrambles by playing them backwards', () => {
    const rand = rng(7);
    for (let i = 0; i < 50; i++) {
      const cube = new CubeModel();
      const moves = scramble(25, rand);
      run(cube, moves);
      run(cube, inverse(moves));
      expect(cube.isSolved()).toBe(true);
    }
  });

  it('keeps every cubie on its own lattice point, with no drift, over 2,000 turns', () => {
    const cube = new CubeModel();
    run(cube, scramble(2000, rng(11)));
    const keys = cube.positions().map((p) => {
      for (const v of [p.x, p.y, p.z]) {
        expect(Number.isInteger(v)).toBe(true);
        expect(Math.abs(v)).toBeLessThanOrEqual(1);
      }
      return `${p.x},${p.y},${p.z}`;
    });
    expect(new Set(keys).size).toBe(27);
    // Each face still shows nine stickers.
    const dirs = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].map(([x, y, z]) => new Vector3(x, y, z));
    for (const n of dirs) {
      let count = 0;
      for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) for (const z of [-1, 0, 1]) {
        if (cube.stickerAt(new Vector3(x, y, z), n)) count++;
      }
      expect(count).toBe(9);
    }
  });

  it('turns exactly the nine cubies of its layer', () => {
    const cube = new CubeModel();
    const before = new Map(cube.root.children.map((c) => [c, c.position.clone()]));
    cube.turn('F');
    const moved = cube.root.children.filter((c) => !c.position.equals(before.get(c)!)).length;
    // The centre of the face stays put; the other eight move.
    expect(moved).toBe(8);
    const front = cube.root.children.filter((c) => c.position.z === 1);
    expect(front).toHaveLength(9);
  });

  it('builds back to solved', () => {
    const cube = new CubeModel();
    run(cube, scramble(30, rng(3)));
    expect(cube.isSolved()).toBe(false);
    cube.build();
    expect(cube.isSolved()).toBe(true);
  });
});
