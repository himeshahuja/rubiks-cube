import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { type Axis, type Face, type Layer, CubeModel, FACES, FACE_NAMES, SLICES, layerAt, type LayerTurn } from './model';

export { FACES, FACE_NAMES, SLICES, type Face, type Layer } from './model';

const FOV = 40;
const TURN_MS = 260;
const FAST_MS = 110;
const SCRAMBLE_MOVES = 20;
const HOME = new THREE.Vector3(5.2, 4.4, 6.6);
/** Pixels a pointer must travel before a press on the cube becomes a turn. */
const DRAG_START_PX = 8;
/** A drag that gets this far through a quarter turn finishes it on release. */
const COMMIT = 0.3;
const QUARTER = Math.PI / 2;
const AXES: Axis[] = ['x', 'y', 'z'];

/** Who asked for a move: the person, the solver's playback, a scramble or an undo. */
export type Source = 'user' | 'solver' | 'scramble' | 'undo';

interface Turn { layer: Layer; amount: 1 | 2 | -1; source: Source; ms: number }
interface Active extends LayerTurn { from: number; t0: number; ms: number; move: string | null; source: Source }

export interface CubeStatus {
  solved: boolean;
  /** Turns since the last scramble or reset, by the person or the solver, in notation. */
  history: string[];
  /** The last scramble in notation, empty after a reset. */
  scramble: string[];
  /** A turn is animating, being dragged or waiting. */
  busy: boolean;
}

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

/** "R" → R clockwise, "R'" → counter-clockwise, "R2" → half turn. */
export function parseMove(move: string): { layer: Layer; amount: 1 | 2 | -1 } {
  const layer = move[0] as Layer;
  if (!(layer in FACES) && !(layer in SLICES)) throw new Error(`Not a move: ${move}`);
  return { layer, amount: move.endsWith('2') ? 2 : move.endsWith("'") ? -1 : 1 };
}
const moveName = (layer: Layer, amount: number) => layer + (amount === 2 ? '2' : amount === -1 ? "'" : '');
export function inverse(move: string) {
  const { layer, amount } = parseMove(move);
  return moveName(layer, amount === 2 ? 2 : -amount);
}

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

/** A press on the cube: where it landed, and once it has moved far enough, the layer it is turning. */
interface Grab {
  pointer: number;
  x: number; y: number;
  cubie: THREE.Vector3;
  normal: THREE.Vector3;
  /** Screen direction of one lattice unit along each of the face's two in-plane axes. */
  screen: { axis: Axis; dir: THREE.Vector2 }[];
  turn?: LayerTurn & { along: THREE.Vector2; sign: number; at: number };
}

/** The three.js cube: owns the renderer, the turn queue, drag-to-turn and the orbit camera. */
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
  private grab: Grab | null = null;
  private history: string[] = [];
  private scrambleMoves: string[] = [];
  private raycaster = new THREE.Raycaster();
  private resize = () => this.fit();
  /** Called as each move finishes, with the move in notation and who asked for it. */
  onMove: (move: string, source: Source) => void = () => {};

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

    // Registered before OrbitControls, so a press on the cube switches the orbit off before it sees the press.
    const el = this.renderer.domElement;
    el.addEventListener('pointerdown', this.down);
    el.addEventListener('pointermove', this.move);
    el.addEventListener('pointerup', this.up);
    el.addEventListener('pointercancel', this.up);

    this.controls = new OrbitControls(this.camera, el);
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
    window.removeEventListener('resize', this.resize);
    this.renderer.setAnimationLoop(null);
    this.controls.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  /** Queues a move in notation: R, U', M2 … */
  turn(move: string, source: Source = 'user', ms = TURN_MS) {
    this.queue.push({ ...parseMove(move), source, ms });
    this.startNext();
    this.report();
  }

  /** Drops every move still waiting; the one turning now finishes. */
  clearQueue() {
    this.queue.length = 0;
    this.report();
  }

  /** Takes back the last move of the history. */
  undo() {
    if (this.busy) return;
    const last = this.history.pop();
    if (last) this.turn(inverse(last), 'undo');
  }

  /** 20 random face turns: never one face twice running, nor three turns on one axis. */
  scramble() {
    this.reset();
    const moves: string[] = [];
    let last: Face | null = null, before: Face | null = null;
    while (moves.length < SCRAMBLE_MOVES) {
      const face = FACE_NAMES[Math.floor(Math.random() * FACE_NAMES.length)];
      if (face === last) continue;
      // R L R is just R2 L: skip a third turn in a row on the same axis.
      if (before && last && FACES[face].axis === FACES[last].axis && FACES[face].axis === FACES[before].axis) continue;
      before = last; last = face;
      moves.push(moveName(face, [1, -1, 2][Math.floor(Math.random() * 3)]));
    }
    this.scrambleMoves = moves;
    for (const m of moves) this.turn(m, 'scramble', FAST_MS);
  }

  reset() {
    this.queue.length = 0;
    this.grab = null;
    this.controls.enabled = true;
    this.active = null;
    this.model.build();
    this.history = [];
    this.scrambleMoves = [];
    this.report();
  }

  /** The cube as the solver reads it (see CubeModel.facelets). */
  facelets() { return this.model.facelets(); }

  get busy() { return !!this.active || this.queue.length > 0 || !!this.grab?.turn; }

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

  // Turning ---------------------------------------------------------------------

  private startNext() {
    if (this.active || this.grab?.turn || !this.queue.length) return;
    const { layer, amount, source, ms } = this.queue.shift()!;
    const turn = this.model.beginTurn(layer, amount === -1);
    if (amount === 2) turn.target *= 2;
    this.active = { ...turn, from: 0, t0: performance.now(), ms: amount === 2 ? ms * 1.4 : ms, move: moveName(layer, amount), source };
  }

  private tick(now: number) {
    const a = this.active;
    if (!a) return;
    const t = Math.min(1, (now - a.t0) / a.ms);
    a.pivot.rotation[a.axis] = a.from + (a.target - a.from) * ease(t);
    if (t < 1) return;
    this.model.endTurn(a);
    this.active = null;
    if (a.move) {
      if (a.source === 'user' || a.source === 'solver') this.history.push(a.move);
      this.onMove(a.move, a.source);
    }
    this.startNext();
    this.report();
  }

  // Drag to turn ----------------------------------------------------------------
  //
  // A press on the cube remembers the cubie and the face it hit. Once the
  // pointer has moved a few pixels, the drag is compared with the on-screen
  // directions of the face's two in-plane axes; the closer one is the way the
  // sticker is being pushed, and the layer turns about the axis at right
  // angles to both the push and the face. The layer follows the pointer and
  // snaps to a whole number of quarter turns on release. A press on empty
  // space is left to OrbitControls.

  private pick(e: PointerEvent) {
    const r = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const hit = this.raycaster.intersectObjects(this.root.children, true)[0];
    if (!hit?.face) return null;
    let cubie: THREE.Object3D = hit.object;
    while (cubie.parent && cubie.parent !== this.root) cubie = cubie.parent;
    const normal = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
    // Keep only the dominant axis: the rounded edges have slanted normals.
    const k = AXES.reduce((b, a) => (Math.abs(normal[a]) > Math.abs(normal[b]) ? a : b));
    const n = new THREE.Vector3();
    n[k] = Math.sign(normal[k]);
    return { cubie: cubie.position.clone().round(), normal: n, point: hit.point };
  }

  private toScreen(v: THREE.Vector3) {
    const p = v.clone().project(this.camera);
    const r = this.renderer.domElement.getBoundingClientRect();
    return new THREE.Vector2((p.x * r.width) / 2, (-p.y * r.height) / 2);
  }

  private down = (e: PointerEvent) => {
    if (this.grab || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const hit = this.pick(e);
    if (!hit) return;
    this.controls.enabled = false;
    this.renderer.domElement.setPointerCapture(e.pointerId);
    const origin = this.toScreen(hit.point);
    const screen = AXES.filter((a) => hit.normal[a] === 0).map((axis) => {
      const step = hit.point.clone();
      step[axis] += 1;
      return { axis, dir: this.toScreen(step).sub(origin) };
    });
    this.grab = { pointer: e.pointerId, x: e.clientX, y: e.clientY, cubie: hit.cubie, normal: hit.normal, screen };
  };

  private move = (e: PointerEvent) => {
    const g = this.grab;
    if (!g || e.pointerId !== g.pointer) return;
    const drag = new THREE.Vector2(e.clientX - g.x, e.clientY - g.y);
    if (!g.turn) {
      // Wait for any turn in flight; queued ones wait for this drag.
      if (drag.length() < DRAG_START_PX || this.active) return;
      const fit = (s: { dir: THREE.Vector2 }) => Math.abs(drag.dot(s.dir)) / (s.dir.length() || 1);
      const best = fit(g.screen[0]) >= fit(g.screen[1]) ? g.screen[0] : g.screen[1];
      const pushed = new THREE.Vector3();
      pushed[best.axis] = 1;
      // Pushing a point on face n along d turns it about n × d.
      const about = g.normal.clone().cross(pushed);
      const axis = AXES.find((a) => about[a] !== 0)!;
      const at = g.cubie[axis];
      g.turn = { ...this.model.beginLayer(axis, at, 0), along: best.dir, sign: about[axis], at };
    }
    const t = g.turn;
    // Dragging about one cubie's width is a quarter turn.
    const units = drag.dot(t.along) / t.along.lengthSq();
    t.pivot.rotation[t.axis] = t.sign * units * QUARTER;
  };

  private up = (e: PointerEvent) => {
    const g = this.grab;
    if (!g || e.pointerId !== g.pointer) return;
    this.grab = null;
    this.controls.enabled = true;
    if (!g.turn) return;
    const t = g.turn;
    const angle = t.pivot.rotation[t.axis];
    const q = angle / QUARTER;
    // Go on to the next quarter once the drag is COMMIT of the way there.
    const k = Math.sign(q) * Math.floor(Math.abs(q) + 1 - COMMIT);
    const n = ((k % 4) + 4) % 4;
    const quarters = n === 3 ? -1 : n;
    let move: string | null = null;
    if (quarters !== 0) {
      const { layer, prime } = layerAt(t.axis, t.at, quarters * QUARTER);
      move = moveName(layer, quarters === 2 ? 2 : prime ? -1 : 1);
    }
    this.active = { pivot: t.pivot, axis: t.axis, target: k * QUARTER, from: angle, t0: performance.now(), ms: TURN_MS * 0.6, move, source: 'user' };
  };

  private report() {
    this.onChange({
      solved: this.model.isSolved(),
      history: [...this.history],
      scramble: [...this.scrambleMoves],
      busy: this.busy,
    });
  }
}
