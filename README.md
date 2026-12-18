<p align="center">
  <img src="public/favicon.svg" alt="" width="72">
</p>

<h1 align="center">Rubik's Cube</h1>

<p align="center">A 3D Rubik's Cube to turn by hand and watch solve itself, drawn with Three.js and solved with Kociemba's two-phase algorithm.</p>

<p align="center">
  <a href="https://himeshahuja.github.io/rubiks-cube/"><img src="https://img.shields.io/badge/live_demo-open-CDEB3B?style=flat-square&labelColor=1F3D2B" alt="Live demo"></a>
  <img src="https://img.shields.io/badge/React-1F3D2B?style=flat-square" alt="React">
  <img src="https://img.shields.io/badge/TypeScript-1F3D2B?style=flat-square" alt="TypeScript">
  <img src="https://img.shields.io/badge/Three.js-1F3D2B?style=flat-square" alt="Three.js">
  <img src="https://img.shields.io/badge/tests-21_passing-3A6B4A?style=flat-square" alt="21 tests passing">
</p>

<p align="center">
  <img src="docs/demo.gif" alt="Three layers are turned by dragging stickers, the cube is scrambled, and the solver lays out a 22-move solution as phase 1 and phase 2 chips, then plays it move by move until the status reads Solved" width="100%">
</p>

## Usage

| Control | Action |
| --- | --- |
| Drag a sticker | Turn its row or column the way you drag; let go past a third of a turn and it finishes, else it springs back |
| Drag beside the cube, **+** / **−**, **⤾** | Orbit, zoom, reset the view |
| `U` `D` `L` `R` `F` `B` (pad or keys) | Turn a face clockwise, as seen from that face |
| `M` `E` `S` | Turn a middle slice (M like L, E like D, S like F) |
| Shift + key, or the `'` row of the pad | Turn it counter-clockwise |
| **Undo**, `⌫`, Ctrl/⌘ + Z | Take back the last turn |
| **Scramble** / **Reset** | 20 random turns (shown in notation) / back to solved |
| **Solve** | Find a solution and play it, naming each move as it turns |
| **Pause** / **Play** / **Step** | Stop the playback, carry on, or make one move at a time |

Every turn you make lands in the history in standard notation. **Solve** works from any position you can reach, middle-slice turns included. The solution is laid out as move chips, phase 1 then phase 2: the move turning now is the spark chip, and the ones already made fade.

## Implementation

**The cube.** Each of the 27 cubies is its own mesh. A turn gathers the nine cubies in a layer under a pivot, rotates the pivot, then hands them back to the cube and snaps their positions and rotations to whole numbers, so rounding errors never build up. The cube is solved when every sticker facing the same way belongs to the same face. This lives in `src/cube/model.ts`, with no renderer, and the tests drive it headless.

**Turning by drag.** A press on the cube casts a ray to find the cubie and the face it hit. Once the pointer has moved 8 px, the drag is compared with the on-screen directions of that face's two in-plane axes: the closer one is the way the sticker is being pushed, and the layer turns about the axis at right angles to both the push and the face (n × d). The layer follows the pointer and, on release, finishes to the nearest quarter turn once it is 30% of the way there. The axis, the layer's coordinate and the angle are turned back into notation, so a drag of the middle row reads `E'` in the history. A press that misses the cube goes to the orbit camera.

**The solver** (`src/solver/`) is Kociemba's two-phase algorithm, run in a Web Worker so the cube keeps animating.

1. The 3D cube is read as 54 stickers by position. Each sticker is named by the centre that shares its colour, so slice turns need no special case. That string becomes corner and edge permutations and orientations (`cubie.ts`), and impossible cubes are rejected.
2. **Phase 1** searches all 18 face turns until every corner is twisted right, every edge is flipped right, and the four middle-layer edges are back in the middle layer. Those are three small numbers (2,187 twists × 2,048 flips × 495 slice positions).
3. **Phase 2** finishes from there with only U, D and half turns of the sides, which keep that work intact. It tracks corner order, edge order and middle-edge order (40,320 × 40,320 × 24).
4. Each phase is iterative-deepening A*. Move tables give each number after any move. Pruning tables, filled by a breadth-first search out from the solved cube, give a lower bound on the moves left, so a branch that cannot finish in time is cut off. The tables are built once per visit, in about 1.5 to 2 s, while you look at the cube.
5. Phase 1 solutions are tried in order of length, each finished by phase 2. The search keeps the shortest whole solution until it has one of 20 moves or fewer, or 0.4 s have passed.

On 40 random scrambles the solutions were 18 to 22 moves (median 20), found in a median 0.31 s.

The sticker colours (L green, R red, U yellow, D white, F blue, B cyan) are the puzzle itself, so they sit outside the page's palette. Everything around the cube, including its forest-deep body, follows `DESIGN.md`.

### Checked

`npm test` runs:

- **Cube model:** a fresh cube is solved; every turn unsolves it and its inverse solves it again; four turns of a face, and six of R U R' U', come back to solved; turns go the right way; 50 random scrambles played backwards end solved; 2,000 random turns keep every cubie on the lattice.
- **Drag notation:** every layer, M E S included, in both directions maps to the right move, and a raw rotation of a layer gives the same cube as the move it is named.
- **Solver pieces:** reading the 3D cube as stickers and back is lossless; each face turn on the 3D cube matches the solver's own move; every coordinate round-trips; cubes with one corner twisted in place, two edges swapped, or nine of one colour per face are rejected.
- **Solver:** 100 random scrambles all solve, with phase 1 ending in the phase 2 group and no solution over 24 moves; a 3D cube scrambled with slice turns solves; a single R gives R'; the superflip solves in 22 moves or fewer.

## Development

```sh
npm install
npm run dev     # local dev server
npm test        # the checks above (about 30 s; most of it is 100 solves)
npm run build   # production build in dist/
```

| Path | What it does |
| --- | --- |
| `src/cube/model.ts` | The cube without a renderer: layers, turns and the solved check |
| `src/cube/CubeScene.ts` | The Three.js scene: drag to turn, turn queue and history, camera |
| `src/solver/cubie.ts` | Pieces, coordinates and the 18 face turns; reading the stickers |
| `src/solver/twophase.ts` | Move and pruning tables, and the two-phase search |
| `src/solver/solver.worker.ts` | Runs the solver off the main thread |
| `src/App.tsx` | Title card, solver panel, move pad and view controls |
| `src/design/` | Cardstock & Forest tokens and components (see `DESIGN.md`) |
| `tests/` | Cube model, drag notation and solver tests (Vitest) |

Every push to `main` runs the tests, builds the site and publishes it to GitHub Pages.
