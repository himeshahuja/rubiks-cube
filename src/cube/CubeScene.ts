import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

type Axis = 'x' | 'y' | 'z';
export type Face = 'L' | 'R' | 'U' | 'D' | 'F' | 'B';

// Same palette as the original JavaFX app: L green, R red, U yellow, D white, F blue, B cyan.
export const FACES: Record<Face, { axis: Axis; layer: 1 | -1; color: number }> = {
  L: { axis: 'x', layer: -1, color: 0x2fbf4a },
  R: { axis: 'x', layer: 1, color: 0xe53935 },
  U: { axis: 'y', layer: 1, color: 0xfdd835 },
  D: { axis: 'y', layer: -1, color: 0xf5f5f5 },
  F: { axis: 'z', layer: 1, color: 0x1e63e9 },
  B: { axis: 'z', layer: -1, color: 0x22d3ee },
};
export const FACE_NAMES = Object.keys(FACES) as Face[];

const TURN_MS = 300;
const SCRAMBLE_GAP_MS = 350;
const SCRAMBLE_MOVES = 20;
const HOME = new THREE.Vector3(5.2, 4.4, 6.6);

const NORMALS: Record<Axis, [THREE.Vector3, THREE.Euler]> = {
  x: [new THREE.Vector3(1, 0, 0), new THREE.Euler(0, Math.PI / 2, 0)],
  y: [new THREE.Vector3(0, 1, 0), new THREE.Euler(-Math.PI / 2, 0, 0)],
  z: [new THREE.Vector3(0, 0, 1), new THREE.Euler(0, 0, 0)],
};

interface Turn { face: Face; prime: boolean; count: boolean }
interface Active { pivot: THREE.Object3D; axis: Axis; target: number; t0: number; count: boolean }

export interface CubeStatus { moves: number; solved: boolean }

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

function labelTexture(letter: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = 'rgba(0,0,0,0.75)';
  ctx.font = 'bold 64px Inter, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(letter, 64, 70);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** The three.js cube: owns the renderer, the turn queue and the orbit camera. */
export class CubeScene {
  private renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
  private controls: OrbitControls;
  private root = new THREE.Group();
  private cubieGeo = new RoundedBoxGeometry(0.96, 0.96, 0.96, 4, 0.08);
  private cubieMat = new THREE.MeshStandardMaterial({ color: 0x14161c, roughness: 0.6 });
  private stickerGeo = new THREE.PlaneGeometry(0.8, 0.8);
  private stickers: THREE.Mesh[] = [];
  private queue: Turn[] = [];
  private active: Active | null = null;
  private moveCount = 0;
  private timers: ReturnType<typeof setTimeout>[] = [];
  private resize = () => this.fit();

  constructor(private host: HTMLElement, private onChange: (s: CubeStatus) => void) {
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    host.appendChild(this.renderer.domElement);
    this.camera.position.copy(HOME);

    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x334155, 1.6));
    const key = new THREE.DirectionalLight(0xffffff, 1.6);
    key.position.set(5, 8, 6);
    this.scene.add(key);
    const rim = new THREE.DirectionalLight(0xbcd7ff, 0.6);
    rim.position.set(-6, -3, -5);
    this.scene.add(rim);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.enablePan = false;
    this.controls.minDistance = 5;
    this.controls.maxDistance = 18;
    this.controls.saveState();

    this.scene.add(this.root);
    this.build();
    this.fit();
    window.addEventListener('resize', this.resize);
    this.renderer.setAnimationLoop((now) => {
      this.tick(now);
      this.controls.update();
      this.renderer.render(this.scene, this.camera);
    });
    this.report();
  }

  dispose() {
    this.timers.forEach(clearTimeout);
    window.removeEventListener('resize', this.resize);
    this.renderer.setAnimationLoop(null);
    this.controls.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  turn(face: Face, prime: boolean, count = true) {
    this.queue.push({ face, prime, count });
    this.startNext();
  }

  scramble() {
    let last: Face | null = null;
    for (let i = 0; i < SCRAMBLE_MOVES; i++) {
      let face: Face;
      do { face = FACE_NAMES[Math.floor(Math.random() * FACE_NAMES.length)]; } while (face === last);
      last = face;
      const prime = Math.random() < 0.5;
      this.timers.push(setTimeout(() => this.turn(face, prime, false), i * SCRAMBLE_GAP_MS));
    }
    this.moveCount = 0;
  }

  reset() {
    this.timers.forEach(clearTimeout);
    this.timers = [];
    this.queue.length = 0;
    if (this.active) { this.root.remove(this.active.pivot); this.active = null; }
    this.build();
    this.moveCount = 0;
    this.report();
  }

  zoom(factor: number) {
    const d = this.camera.position.length() * factor;
    this.camera.position.setLength(THREE.MathUtils.clamp(d, this.controls.minDistance, this.controls.maxDistance));
  }

  resetView() { this.controls.reset(); }

  private fit() {
    const w = this.host.clientWidth || window.innerWidth;
    const h = this.host.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  private build() {
    while (this.root.children.length) this.root.remove(this.root.children[0]);
    this.stickers.length = 0;
    for (let x = -1; x <= 1; x++) {
      for (let y = -1; y <= 1; y++) {
        for (let z = -1; z <= 1; z++) {
          const cubie = new THREE.Mesh(this.cubieGeo, this.cubieMat);
          cubie.position.set(x, y, z);
          const pos: Record<Axis, number> = { x, y, z };
          for (const name of FACE_NAMES) {
            const f = FACES[name];
            if (pos[f.axis] !== f.layer) continue;
            const isCenter = (['x', 'y', 'z'] as Axis[]).filter((a) => pos[a] === 0).length === 2;
            const mat = new THREE.MeshStandardMaterial({
              color: f.color,
              roughness: 0.35,
              map: isCenter ? labelTexture(name) : null,
            });
            const s = new THREE.Mesh(this.stickerGeo, mat);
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

  private startNext() {
    if (this.active || !this.queue.length) return;
    const { face, prime, count } = this.queue.shift()!;
    const f = FACES[face];
    const pivot = new THREE.Object3D();
    this.root.add(pivot);
    for (const cubie of [...this.root.children]) {
      if (cubie === pivot) continue;
      if (Math.round(cubie.position[f.axis]) === f.layer) pivot.attach(cubie);
    }
    // Clockwise as seen from outside the face is a negative rotation about its outward normal.
    const target = ((prime ? 1 : -1) * f.layer * Math.PI) / 2;
    this.active = { pivot, axis: f.axis, target, t0: performance.now(), count };
  }

  private finishTurn(a: Active) {
    a.pivot.rotation[a.axis] = a.target;
    a.pivot.updateMatrixWorld();
    for (const cubie of [...a.pivot.children]) {
      this.root.attach(cubie);
      // Snap to the lattice so floating-point drift never accumulates.
      cubie.position.set(Math.round(cubie.position.x), Math.round(cubie.position.y), Math.round(cubie.position.z));
      // Orientations are always 90° multiples, so every matrix entry is -1, 0 or 1.
      const m = new THREE.Matrix4().makeRotationFromQuaternion(cubie.quaternion);
      m.elements.forEach((v, i) => { if (i % 4 < 3 && i < 12) m.elements[i] = Math.round(v); });
      cubie.quaternion.setFromRotationMatrix(m);
    }
    this.root.remove(a.pivot);
    this.active = null;
    if (a.count) this.moveCount++;
    this.report();
  }

  private tick(now: number) {
    const a = this.active;
    if (!a) return;
    const t = Math.min(1, (now - a.t0) / TURN_MS);
    a.pivot.rotation[a.axis] = a.target * ease(t);
    if (t >= 1) {
      this.finishTurn(a);
      this.startNext();
    }
  }

  private isSolved(): boolean {
    const tmp = new THREE.Vector3();
    const seen: Record<string, string> = {};
    for (const s of this.stickers) {
      s.getWorldDirection(tmp);
      const k = `${Math.round(tmp.x)},${Math.round(tmp.y)},${Math.round(tmp.z)}`;
      if (seen[k] && seen[k] !== s.userData.face) return false;
      seen[k] = s.userData.face;
    }
    return true;
  }

  private report() { this.onChange({ moves: this.moveCount, solved: this.isSolved() }); }
}
