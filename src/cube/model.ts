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

  /** Gathers the nine cubies of a face's layer under a new pivot, ready to rotate. */
  beginTurn(face: Face, prime: boolean): LayerTurn {
    const f = FACES[face];
    const pivot = new THREE.Object3D();
    this.root.add(pivot);
    for (const cubie of [...this.root.children]) {
      if (cubie === pivot) continue;
      if (Math.round(cubie.position[f.axis]) === f.layer) pivot.attach(cubie);
    }
    // Clockwise as seen from outside the face is a negative rotation about its outward normal.
    const target = ((prime ? 1 : -1) * f.layer * Math.PI) / 2;
    return { pivot, axis: f.axis, target };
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
  turn(face: Face, prime = false) {
    this.endTurn(this.beginTurn(face, prime));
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
