import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { type Face, CubeModel, FACES, FACE_NAMES, type LayerTurn } from './model';

export { FACES, FACE_NAMES, type Face } from './model';

const FOV = 40;
const TURN_MS = 300;
const SCRAMBLE_GAP_MS = 350;
const SCRAMBLE_MOVES = 20;
const HOME = new THREE.Vector3(5.2, 4.4, 6.6);

interface Turn { face: Face; prime: boolean; count: boolean }
interface Active extends LayerTurn { t0: number; count: boolean }

export interface CubeStatus { moves: number; solved: boolean }

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

function labelTexture(letter: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = 'rgba(20, 41, 29, 0.78)';
  ctx.font = '500 64px Jost, "Helvetica Neue", Arial, sans-serif';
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
  private camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 100);
  private controls: OrbitControls;
  private cubieGeo = new RoundedBoxGeometry(0.96, 0.96, 0.96, 4, 0.08);
  // The cube's body in forest-deep, from the design tokens.
  private cubieMat = new THREE.MeshStandardMaterial({ color: 0x12261a, roughness: 0.6 });
  private stickerGeo = new THREE.PlaneGeometry(0.8, 0.8);
  private model = new CubeModel(
    () => new THREE.Mesh(this.cubieGeo, this.cubieMat),
    (face, center) => new THREE.Mesh(this.stickerGeo, new THREE.MeshStandardMaterial({
      color: FACES[face].color,
      roughness: 0.35,
      map: center ? labelTexture(face) : null,
    })),
  );
  private root = this.model.root;
  private queue: Turn[] = [];
  private active: Active | null = null;
  private moveCount = 0;
  private timers: ReturnType<typeof setTimeout>[] = [];
  private resize = () => this.fit();

  constructor(private host: HTMLElement, private onChange: (s: CubeStatus) => void) {
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    host.appendChild(this.renderer.domElement);
    this.camera.position.copy(HOME);

    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8068, 1.6));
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
    this.model.build();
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
    // On a portrait screen, widen the view so the cube keeps the framing it has on a square one.
    const half = THREE.MathUtils.degToRad(FOV / 2);
    this.camera.fov = w < h ? Math.min(75, THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(half) * (h / w)))) : FOV;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  private startNext() {
    if (this.active || !this.queue.length) return;
    const { face, prime, count } = this.queue.shift()!;
    this.active = { ...this.model.beginTurn(face, prime), t0: performance.now(), count };
  }

  private finishTurn(a: Active) {
    this.model.endTurn(a);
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

  private report() { this.onChange({ moves: this.moveCount, solved: this.model.isSolved() }); }
}
