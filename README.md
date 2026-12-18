<p align="center">
  <img src="public/favicon.svg" alt="" width="72">
</p>

<h1 align="center">Rubik's Cube</h1>

<p align="center">A 3D Rubik's Cube to turn, scramble and solve in the browser, drawn with Three.js.</p>

<p align="center">
  <a href="https://himeshahuja.github.io/rubiks-cube/"><img src="https://img.shields.io/badge/live_demo-open-CDEB3B?style=flat-square&labelColor=1F3D2B" alt="Live demo"></a>
  <img src="https://img.shields.io/badge/React-1F3D2B?style=flat-square" alt="React">
  <img src="https://img.shields.io/badge/TypeScript-1F3D2B?style=flat-square" alt="TypeScript">
  <img src="https://img.shields.io/badge/Three.js-1F3D2B?style=flat-square" alt="Three.js">
  <img src="https://img.shields.io/badge/tests-9_passing-3A6B4A?style=flat-square" alt="9 tests passing">
</p>

<p align="center">
  <img src="docs/demo.gif" alt="Four faces are turned, the view is dragged around the cube, and the same four turns are undone in reverse; the move counter reads 8 and the status changes to Solved" width="100%">
</p>

## Usage

| Control | Action |
| --- | --- |
| **Scramble** | 20 random turns, animated |
| **Reset** | Back to solved |
| `F` `R` `U` `B` `L` `D` (pad or keys) | Turn a face clockwise, as seen from that face |
| `F'` `R'` `U'` … (pad, or Shift + key) | Turn it counter-clockwise |
| Drag, **+** / **−**, **⤾** | Orbit, zoom, reset the view |

The move counter tracks your turns after a scramble, and the cube knows when it's solved again: the status turns into a spark **Solved** tag.

## Implementation

Each of the 27 cubies is its own mesh. A turn gathers the nine cubies in that layer under a pivot, rotates the pivot 90° over 300 ms, then hands them back to the cube and snaps their positions and rotations to whole numbers, so rounding errors never build up. The cube is solved when every sticker facing the same way belongs to the same face.

The cube itself lives in `src/cube/model.ts`, with no renderer: building it, gathering a layer, finishing a turn and checking whether it is solved. `CubeScene` animates the turns between those steps and draws the result, and the tests drive the same model headless.

The sticker colours (L green, R red, U yellow, D white, F blue, B cyan) are the puzzle itself, so they sit outside the page's palette. Everything around the cube, including its forest-deep body, follows `DESIGN.md`.

### Checked

`npm test` runs:

- A fresh cube is solved, with 27 cubies and 54 stickers, and a rebuild after a scramble is solved again.
- Every single turn unsolves the cube, and its inverse solves it again.
- Four turns of any face bring the cube back to solved, and R U R' U' takes exactly six repeats.
- Turns go the right way: after U, the front face's top row shows the right face's colour.
- 50 random 25-turn scrambles, played backwards, end solved.
- After 2,000 random turns every cubie still sits on its own lattice point and each face still shows nine stickers.
- A turn moves exactly the eight non-centre cubies of its layer.

## Development

```sh
npm install
npm run dev     # local dev server
npm test        # the checks above
npm run build   # production build in dist/
```

| Path | What it does |
| --- | --- |
| `src/cube/model.ts` | The cube without a renderer: layers, turns and the solved check |
| `src/cube/CubeScene.ts` | The Three.js scene, turn animation, queue and camera |
| `src/App.tsx` | The title card, move pad and view controls |
| `src/design/` | Cardstock & Forest tokens and components (see `DESIGN.md`) |
| `tests/` | Cube model tests (Vitest) |

Every push to `main` runs the tests, builds the site and publishes it to GitHub Pages.
