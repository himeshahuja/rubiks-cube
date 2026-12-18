import { useCallback, useEffect, useRef, useState } from 'react';
import { type CubeStatus, CubeScene, FACES, SLICES } from './cube/CubeScene';
import type { SolverResponse } from './solver/solver.worker';
import { Button, Paper, Tag } from './design';

const LAYERS = ['U', 'D', 'L', 'R', 'F', 'B', 'M', 'E', 'S'];
const PLAY_MS = 330;

interface Solution { moves: string[]; phase1: number; ms: number; tried: number }
type SolverState = 'building' | 'ready' | 'solving' | 'error';

export default function App() {
  const host = useRef<HTMLDivElement>(null);
  const cube = useRef<CubeScene | null>(null);
  const worker = useRef<Worker | null>(null);
  const [status, setStatus] = useState<CubeStatus>({ solved: true, history: [], scramble: [], busy: false });
  const [solver, setSolver] = useState<SolverState>('building');
  const [buildMs, setBuildMs] = useState(0);
  const [error, setError] = useState('');
  const [solution, setSolution] = useState<Solution | null>(null);
  // How many of the solution's moves the cube has made, and whether the rest are queued.
  const [done, setDone] = useState(0);
  const [playing, setPlaying] = useState(false);
  const sol = useRef<{ s: Solution | null; done: number }>({ s: null, done: 0 });

  const forget = useCallback(() => {
    sol.current = { s: null, done: 0 };
    setSolution(null);
    setDone(0);
    setPlaying(false);
  }, []);

  useEffect(() => {
    const scene = new CubeScene(host.current!, setStatus);
    cube.current = scene;
    scene.onMove = (_move, source) => {
      if (source === 'solver') {
        const d = ++sol.current.done;
        setDone(d);
        if (sol.current.s && d >= sol.current.s.moves.length) setPlaying(false);
      } else if (sol.current.s) {
        // Any other turn makes the solution stale.
        scene.clearQueue();
        forget();
      }
    };

    const w = new Worker(new URL('./solver/solver.worker.ts', import.meta.url), { type: 'module' });
    worker.current = w;
    w.onmessage = (e: MessageEvent<SolverResponse>) => {
      const r = e.data;
      if (!r.ok) { setSolver('error'); setError(r.error); return; }
      setBuildMs(r.buildMs);
      setSolver('ready');
      if ('moves' in r) {
        const s = { moves: r.moves, phase1: r.phase1, ms: r.ms, tried: r.tried };
        sol.current = { s, done: 0 };
        setSolution(s);
        setDone(0);
        setPlaying(true);
        for (const m of r.moves) scene.turn(m, 'solver', PLAY_MS);
      }
    };
    // Build the tables now, while the person looks at the cube.
    w.postMessage({ id: 0 });

    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) {
        if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); scene.undo(); }
        return;
      }
      if (e.key === 'Backspace') { scene.undo(); return; }
      const layer = e.key.toUpperCase();
      if (layer in FACES || layer in SLICES) scene.turn(layer + (e.shiftKey ? "'" : ''));
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      w.terminate();
      scene.dispose();
      cube.current = null;
    };
  }, [forget]);

  const solve = () => {
    const scene = cube.current;
    if (!scene || scene.busy || status.solved) return;
    forget();
    setSolver('solving');
    worker.current?.postMessage({ id: 1, facelets: scene.facelets() });
  };

  const play = () => {
    const s = sol.current.s;
    if (!s || !cube.current) return;
    setPlaying(true);
    for (const m of s.moves.slice(sol.current.done)) cube.current.turn(m, 'solver', PLAY_MS);
  };
  const pause = () => { cube.current?.clearQueue(); setPlaying(false); };
  const step = () => {
    const s = sol.current.s;
    if (!s || !cube.current || cube.current.busy || sol.current.done >= s.moves.length) return;
    cube.current.turn(s.moves[sol.current.done], 'solver', PLAY_MS);
  };

  const finished = !!solution && done >= solution.moves.length;
  const solveLabel = solver === 'building' ? 'Building tables…' : solver === 'solving' ? 'Searching…' : 'Solve';

  return (
    <Paper>
      <div className="stage" ref={host} />

      <div className="panel top-left">
        <p className="label"><span className="label__mark" />Three.js</p>
        <h1>Rubik's Cube</h1>
        <div className="row">
          <Button type="button" onClick={() => { forget(); cube.current?.scramble(); }}>Scramble</Button>
          <Button type="button" variant="secondary" onClick={() => { forget(); cube.current?.reset(); }}>Reset</Button>
        </div>
        {status.scramble.length > 0 && (
          <p className="notation"><span className="notation__label">Scramble</span>{status.scramble.join(' ')}</p>
        )}
        <div className="stats" aria-live="polite">
          <span>{status.history.length} move{status.history.length === 1 ? '' : 's'}</span>
          {status.solved && status.history.length > 0
            ? <Tag variant="new">Solved</Tag>
            : <Tag variant={status.solved ? 'outline' : 'archive'}>{status.solved ? 'Solved' : 'Scrambled'}</Tag>}
        </div>
        <div className="history">
          <p className="notation">
            <span className="notation__label">History</span>
            {status.history.length ? (status.history.length > 24 ? '… ' : '') + status.history.slice(-24).join(' ') : '—'}
          </p>
          <button type="button" className="text-btn" onClick={() => cube.current?.undo()} disabled={!status.history.length || status.busy}>Undo</button>
        </div>
      </div>

      <div className="panel solver">
        <p className="label"><span className="label__mark" />Kociemba two-phase</p>
        <h2>Solver</h2>
        <Button type="button" onClick={solve} disabled={solver !== 'ready' || status.solved || status.busy}>{solveLabel}</Button>
        {solver === 'error' && <p className="solver__note">The solver could not read this cube: {error}</p>}
        {solution ? (
          <>
            <ol className="chips" aria-label="Solution">
              {solution.moves.map((m, i) => (
                <li key={i}
                  className={['chip', i < done && 'chip--done', i === done && 'chip--now', i === solution.phase1 && 'chip--phase2'].filter(Boolean).join(' ')}
                  title={i < solution.phase1 ? 'Phase 1' : 'Phase 2'}>{m}</li>
              ))}
            </ol>
            <p className="solver__phases">
              <span>Phase 1 · {solution.phase1}</span>
              <span>Phase 2 · {solution.moves.length - solution.phase1}</span>
            </p>
            <div className="row">
              {playing
                ? <Button type="button" variant="secondary" onClick={pause}>Pause</Button>
                : <Button type="button" variant="secondary" onClick={play} disabled={finished}>Play</Button>}
              <Button type="button" variant="secondary" onClick={step} disabled={playing || finished}>Step</Button>
            </div>
            <p className="solver__note">
              {solution.moves.length} moves, found in {(solution.ms / 1000).toFixed(2)} s
              after {solution.tried.toLocaleString()} phase-1 solution{solution.tried === 1 ? '' : 's'}.
            </p>
          </>
        ) : (
          <p className="solver__note">
            {solver === 'building'
              ? 'Filling the move and pruning tables, once per visit.'
              : <>Phase 1 orients every piece and sends the four middle edges home; phase 2 finishes with U, D and half turns only.
                {buildMs > 0 && <> Tables built in {(buildMs / 1000).toFixed(1)} s.</>}</>}
          </p>
        )}
      </div>

      <div className="hint">
        drag a face to turn it<br />
        drag beside the cube to look around<br />
        <kbd>U</kbd> <kbd>D</kbd> <kbd>L</kbd> <kbd>R</kbd> <kbd>F</kbd> <kbd>B</kbd> <kbd>M</kbd> <kbd>E</kbd> <kbd>S</kbd> turn<br />
        <kbd>Shift</kbd> back · <kbd>⌫</kbd> undo
      </div>

      <div className="panel moves">
        {LAYERS.map((l) => (
          <button key={l} type="button" onClick={() => cube.current?.turn(l)}>{l}</button>
        ))}
        {LAYERS.map((l) => (
          <button key={`${l}'`} type="button" onClick={() => cube.current?.turn(`${l}'`)}>{l}'</button>
        ))}
      </div>

      <div className="panel view">
        <button type="button" aria-label="Zoom in" onClick={() => cube.current?.zoom(0.88)}>+</button>
        <button type="button" aria-label="Zoom out" onClick={() => cube.current?.zoom(1 / 0.88)}>−</button>
        <button type="button" aria-label="Reset view" onClick={() => cube.current?.resetView()}>⤾</button>
      </div>
    </Paper>
  );
}
