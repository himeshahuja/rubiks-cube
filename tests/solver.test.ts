import { beforeAll, describe, expect, it } from 'vitest';
import { CubeModel, type Layer } from '../src/cube/model';
import { CubieCube, MOVES, MOVE_NAMES, applyMoves, fromFacelets, toFacelets } from '../src/solver/cubie';
import { buildTables, solve, type Tables } from '../src/solver/twophase';

function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}

const SOLVED = 'UUUUUUUUURRRRRRRRRFFFFFFFFFDDDDDDDDDLLLLLLLLLBBBBBBBBB';

/** Plays a move list such as "R U2 M'" on the 3D model. */
function play(cube: CubeModel, moves: string[]) {
  for (const m of moves) {
    const layer = m[0] as Layer;
    if (m.endsWith('2')) { cube.turn(layer); cube.turn(layer); } else cube.turn(layer, m.endsWith("'"));
  }
}

function scramble(n: number, rand: () => number, layers = 'URFDLB') {
  return Array.from({ length: n }, () => layers[Math.floor(rand() * layers.length)] + ['', "'", '2'][Math.floor(rand() * 3)]);
}

let tables: Tables;
beforeAll(() => { tables = buildTables(); }, 60_000);

describe('pieces and stickers', () => {
  it('reads a solved cube as solved, and back again', () => {
    expect(fromFacelets(SOLVED).equals(new CubieCube())).toBe(true);
    expect(toFacelets(new CubieCube())).toBe(SOLVED);
  });

  it('agrees with the 3D model on every quarter turn', () => {
    for (const face of ['U', 'R', 'F', 'D', 'L', 'B'] as const) {
      const model = new CubeModel();
      model.turn(face);
      expect(fromFacelets(model.facelets()).equals(MOVES[MOVE_NAMES.indexOf(face)]), face).toBe(true);
    }
  });

  it('round-trips random cubes through stickers', () => {
    const rand = rng(5);
    for (let i = 0; i < 50; i++) {
      const c = applyMoves(new CubieCube(), scramble(25, rand).join(' '));
      expect(fromFacelets(toFacelets(c)).equals(c)).toBe(true);
    }
  });

  it('round-trips every coordinate', () => {
    const c = new CubieCube();
    for (const [coord, n] of [['twist', 2187], ['flip', 2048], ['slice', 495], ['corners', 40320], ['udEdges', 40320], ['sliceSorted', 24]] as const) {
      for (let i = 0; i < n; i += Math.max(1, Math.floor(n / 500))) {
        c[coord] = i;
        expect(c[coord]).toBe(i);
      }
    }
  });

  it('rejects cubes that cannot be reached by turning', () => {
    const twisted = SOLVED.slice(0, 8) + 'R' + SOLVED.slice(9, 9) + 'F' + SOLVED.slice(10, 20) + 'U' + SOLVED.slice(21);
    expect(() => fromFacelets(twisted)).toThrow();
    const swapped = toFacelets(Object.assign(new CubieCube(), { ep: [1, 0, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] }));
    expect(() => fromFacelets(swapped)).toThrow();
    expect(() => fromFacelets('U'.repeat(54))).toThrow();
  });
});

describe('two-phase solver', () => {
  it('solves the solved cube with no moves', () => {
    expect(solve(new CubieCube(), tables).moves).toEqual([]);
  });

  it('solves 100 random scrambles, every one in at most 24 moves', () => {
    const rand = rng(2026);
    const lengths: number[] = [];
    for (let i = 0; i < 100; i++) {
      const cube = applyMoves(new CubieCube(), scramble(30, rand).join(' '));
      const sol = solve(cube, tables);
      expect(applyMoves(cube.clone(), sol.moves.join(' ')).equals(new CubieCube())).toBe(true);
      // Phase 1 really ends with every piece oriented and the middle edges home.
      const mid = applyMoves(cube.clone(), sol.moves.slice(0, sol.phase1).join(' '));
      expect([mid.twist, mid.flip, mid.slice]).toEqual([0, 0, 0]);
      lengths.push(sol.moves.length);
    }
    expect(Math.max(...lengths)).toBeLessThanOrEqual(24);
  }, 120_000);

  it('solves the 3D model after a scramble with middle-slice turns', () => {
    const rand = rng(7);
    for (let i = 0; i < 10; i++) {
      const model = new CubeModel();
      play(model, scramble(25, rand, 'URFDLBMES'));
      const sol = solve(fromFacelets(model.facelets()), tables);
      play(model, sol.moves);
      expect(model.isSolved()).toBe(true);
    }
  });

  it('finds the known short cases', () => {
    // A single quarter turn is undone by its inverse.
    expect(solve(applyMoves(new CubieCube(), 'R'), tables).moves).toEqual(["R'"]);
    // The superflip, every edge flipped in place, is one of the hardest positions (20 moves at best).
    const superflip = applyMoves(new CubieCube(), "U R2 F B R B2 R U2 L B2 R U' D' R2 F R' L B2 U2 F2");
    expect(superflip.flip).toBe(2047);
    const sol = solve(superflip, tables, { budgetMs: 3000 });
    expect(applyMoves(superflip.clone(), sol.moves.join(' ')).equals(new CubieCube())).toBe(true);
    expect(sol.moves.length).toBeLessThanOrEqual(22);
  }, 60_000);
});
