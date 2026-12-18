# Rubik's Cube

A 3D Rubik's Cube to turn, scramble and solve in the browser, drawn with Three.js.

**Try it:** https://himeshahuja.github.io/rubiks-cube/

## What you can do

| Control | Action |
|---|---|
| 🎲 Scramble | 20 random turns, animated |
| 🔄 Reset | back to solved |
| F R U B L D (buttons or keys) | turn a face clockwise |
| F' R' U' … (or Shift + key) | turn it counter-clockwise |
| Drag, + / −, ⤾ | orbit, zoom, reset the view |

The move counter tracks your turns after a scramble, and the cube knows when it's solved again.

## How it works

Each of the 27 cubies is its own mesh. A turn gathers the nine cubies in that layer under a pivot, rotates the pivot 90° over 300 ms, then hands them back to the cube and snaps their positions and rotations to whole numbers so rounding errors never build up. The cube is solved when every sticker facing the same way shows the same colour.

## Development

```sh
npm install
npm run dev     # local dev server
npm run build   # production build in dist/
```

- `src/cube/CubeScene.ts`: the Three.js scene, turn queue and camera
- `src/App.tsx`: the buttons and status around it

Every push to `master` builds the site and publishes it to GitHub Pages.
