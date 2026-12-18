/// <reference lib="webworker" />
import { fromFacelets } from './cubie';
import { buildTables, solve, type Tables } from './twophase';

// The solver runs off the main thread so the cube keeps animating while the
// tables build (about a second and a half, once) and while it searches.

export type SolverRequest = { id: number; facelets?: string };
export type SolverResponse =
  | { id: number; ok: true; ready: true; buildMs: number }
  | { id: number; ok: true; moves: string[]; phase1: number; tried: number; ms: number; buildMs: number }
  | { id: number; ok: false; error: string };

let tables: Tables | null = null;
let buildMs = 0;

self.onmessage = (e: MessageEvent<SolverRequest>) => {
  const { id, facelets } = e.data;
  try {
    if (!tables) {
      const t0 = performance.now();
      tables = buildTables();
      buildMs = Math.round(performance.now() - t0);
    }
    if (facelets === undefined) {
      self.postMessage({ id, ok: true, ready: true, buildMs } satisfies SolverResponse);
      return;
    }
    const r = solve(fromFacelets(facelets), tables);
    self.postMessage({ id, ok: true, moves: r.moves, phase1: r.phase1, tried: r.tried, ms: r.ms, buildMs } satisfies SolverResponse);
  } catch (err) {
    self.postMessage({ id, ok: false, error: err instanceof Error ? err.message : String(err) } satisfies SolverResponse);
  }
};
