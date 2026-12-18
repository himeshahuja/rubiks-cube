import * as THREE from 'three';

// The cube as a tree of three.js objects, with no renderer: building it, turning
// a layer and checking whether it is solved. CubeScene animates the turns and
// draws it; the tests run it headless.

export type Axis = 'x' | 'y' | 'z';
export type Face = 'L' | 'R' | 'U' | 'D' | 'F' | 'B';

// Same palette as the original JavaFX app: L green, R red, U yellow, D white, F blue, B cyan.
// The sticker colours are the puzzle's content, so they stay outside the design palette.
export const FACES: Record<Face, { axis: Axis; layer: 1 | -1; color: number }> = {
  L: { axis: 'x', layer: -1, color: 0x2fbf4a },
  R: { axis: 'x', layer: 1, color: 0xe53935 },
  U: { axis: 'y', layer: 1, color: 0xfdd835 },
  D: { axis: 'y', layer: -1, color: 0xf5f5f5 },
  F: { axis: 'z', layer: 1, color: 0x1e63e9 },
  B: { axis: 'z', layer: -1, color: 0x22d3ee },
};
export const FACE_NAMES = Object.keys(FACES) as Face[];

/** The middle slices: M turns like L, E like D, S like F. */
export type Slice = 'M' | 'E' | 'S';
export const SLICES: Record<Slice, { axis: Axis; follows: Face }> = {
  M: { axis: 'x', follows: 'L' },
  E: { axis: 'y', follows: 'D' },
  S: { axis: 'z', follows: 'F' },
};
export type Layer = Face | Slice;

/** The angle a quarter turn of a layer ends at: clockwise as seen from its face (or, for a slice, the face it follows). */
export function turnAngle(layer: Layer, prime: boolean) {
  const f = FACES[layer in SLICES ? SLICES[layer as Slice].follows : (layer as Face)];
  // Clockwise as seen from outside the face is a negative rotation about its outward normal.
  return ((prime ? 1 : -1) * f.layer * Math.PI) / 2;
}

/** The layer that turns about `axis` at coordinate `at` (-1, 0 or 1), and whether a turn by `angle` is its prime. */
export function layerAt(axis: Axis, at: number, angle: number): { layer: Layer; prime: boolean } {
  const layer = (at === 0
    ? (Object.keys(SLICES) as Slice[]).find((k) => SLICES[k].axis === axis)
    : FACE_NAMES.find((k) => FACES[k].axis === axis && FACES[k].layer === at))!;
  return { layer, prime: Math.sign(angle) !== Math.sign(turnAngle(layer, false)) };
}

// Where each sticker of the solver's facelet string sits: for every face, the
// cubie in each of the nine places (read row by row as in the standard net) and
// the face's outward normal.
type V = [number, number, number];
const NET: Record<Face, { normal: V; at: (r: number, c: number) => V }> = {
  U: { normal: [0, 1, 0], at: (r, c) => [c - 1, 1, r - 1] },
  R: { normal: [1, 0, 0], at: (r, c) => [1, 1 - r, 1 - c] },
  F: { normal: [0, 0, 1], at: (r, c) => [c - 1, 1 - r, 1] },
  D: { normal: [0, -1, 0], at: (r, c) => [c - 1, -1, 1 - r] },
  L: { normal: [-1, 0, 0], at: (r, c) => [-1, 1 - r, c - 1] },
  B: { normal: [0, 0, -1], at: (r, c) => [1 - c, 1 - r, -1] },
};
const NET_ORDER: Face[] = ['U', 'R', 'F', 'D', 'L', 'B'];

const NORMALS: Record<Axis, [THREE.Vector3, THREE.Euler]> = {
  x: [new THREE.Vector3(1, 0, 0), new THREE.Euler(0, Math.PI / 2, 0)],
  y: [new THREE.Vector3(0, 1, 0), new THREE.Euler(-Math.PI / 2, 0, 0)],
  z: [new THREE.Vector3(0, 0, 1), new THREE.Euler(0, 0, 0)],
};

/** A layer gathered under a pivot, and the angle its turn ends at. */
export interface LayerTurn { pivot: THREE.Object3D; axis: Axis; target: number }

export class CubeModel {
  readonly root = new THREE.Group();
  private stickers: THREE.Object3D[] = [];

  /** The factories make the meshes; by default they are bare objects, which is all the logic needs. */
  constructor(
    private makeCubie: () => THREE.Object3D = () => new THREE.Object3D(),
    private makeSticker: (face: Face, center: boolean) => THREE.Object3D = () => new THREE.Object3D(),
  ) {
    this.build();
  }

  /** Back to solved: 27 cubies, stickers on every outward face. */
  build() {
    while (this.root.children.length) this.root.remove(this.root.children[0]);
    this.stickers.length = 0;
    for (let x = -1; x <= 1; x++) {
      for (let y = -1; y <= 1; y++) {
        for (let z = -1; z <= 1; z++) {
          const cubie = this.makeCubie();
          cubie.position.set(x, y, z);
          const pos: Record<Axis, number> = { x, y, z };
          const isCenter = (['x', 'y', 'z'] as Axis[]).filter((a) => pos[a] === 0).length === 2;
          for (const name of FACE_NAMES) {
            const f = FACES[name];
            if (pos[f.axis] !== f.layer) continue;
            const s = this.makeSticker(name, isCenter);
            const [n, rot] = NORMALS[f.axis];
            s.position.copy(n).multiplyScalar(0.485 * f.layer);
            s.rotation.copy(rot);
            if (f.layer < 0) s.rotateY(Math.PI);
            s.userData.face = name;
            cubie.add(s);
            this.stickers.push(s);
          }
          this.root.add(cubie);
        }
      }
    }
  }

  /** Gathers the nine cubies of a layer under a new pivot, ready to rotate. */
  beginTurn(layer: Layer, prime: boolean): LayerTurn {
    const axis = layer in SLICES ? SLICES[layer as Slice].axis : FACES[layer as Face].axis;
    const at = layer in SLICES ? 0 : FACES[layer as Face].layer;
    return this.beginLayer(axis, at, turnAngle(layer, prime));
  }

  /** Gathers the cubies whose `axis` coordinate is `at` under a new pivot. */
  beginLayer(axis: Axis, at: number, target: number): LayerTurn {
    const pivot = new THREE.Object3D();
    this.root.add(pivot);
    for (const cubie of [...this.root.children]) {
      if (cubie === pivot) continue;
      if (Math.round(cubie.position[axis]) === at) pivot.attach(cubie);
    }
    return { pivot, axis, target };
  }

  /** Finishes a turn at its target, hands the cubies back and snaps them to the lattice. */
  endTurn({ pivot, axis, target }: LayerTurn) {
    pivot.rotation[axis] = target;
    pivot.updateMatrixWorld();
    for (const cubie of [...pivot.children]) {
      this.root.attach(cubie);
      // Snap to the lattice so floating-point drift never accumulates.
      cubie.position.set(Math.round(cubie.position.x), Math.round(cubie.position.y), Math.round(cubie.position.z));
      // Orientations are always 90° multiples, so every matrix entry is -1, 0 or 1.
      const m = new THREE.Matrix4().makeRotationFromQuaternion(cubie.quaternion);
      m.elements.forEach((v, i) => { if (i % 4 < 3 && i < 12) m.elements[i] = Math.round(v); });
      cubie.quaternion.setFromRotationMatrix(m);
    }
    this.root.remove(pivot);
  }

  /** A whole turn at once, with no animation. */
  turn(layer: Layer, prime = false) {
    this.endTurn(this.beginTurn(layer, prime));
  }

  /**
   * The cube as the solver reads it: 54 letters in the order U R F D L B, each
   * naming the face position whose centre has that sticker's colour. Reading by
   * the centres means a turned middle slice is just a turned cube.
   */
  facelets(): string {
    const read = (face: Face, r: number, c: number) =>
      this.stickerAt(new THREE.Vector3(...NET[face].at(r, c)), new THREE.Vector3(...NET[face].normal))!;
    const byColour = {} as Record<Face, Face>;
    for (const face of NET_ORDER) byColour[read(face, 1, 1)] = face;
    let s = '';
    for (const face of NET_ORDER) for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) s += byColour[read(face, r, c)];
    return s;
  }

  /** Solved when every sticker facing the same way belongs to the same face. */
  isSolved(): boolean {
    const seen: Record<string, string> = {};
    for (const s of this.stickers) {
      const k = this.key(s.getWorldDirection(new THREE.Vector3()));
      if (seen[k] && seen[k] !== s.userData.face) return false;
      seen[k] = s.userData.face;
    }
    return true;
  }

  /** Which face's sticker sits on the cubie at `at`, facing `normal` (both in lattice units). */
  stickerAt(at: THREE.Vector3, normal: THREE.Vector3): Face | undefined {
    const want = this.key(normal);
    for (const s of this.stickers) {
      const p = s.parent!.getWorldPosition(new THREE.Vector3()).round();
      if (p.equals(at) && this.key(s.getWorldDirection(new THREE.Vector3())) === want) return s.userData.face;
    }
    return undefined;
  }

  /** Where every cubie sits, rounded to the lattice. */
  positions(): THREE.Vector3[] {
    return this.root.children.map((c) => c.position.clone());
  }

  private key(v: THREE.Vector3) {
    return `${Math.round(v.x)},${Math.round(v.y)},${Math.round(v.z)}`;
  }
}
