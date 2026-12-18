import { useEffect, useRef, useState } from 'react';
import { type CubeStatus, type Face, CubeScene, FACES } from './cube/CubeScene';
import { Button, Paper, Tag } from './design';

const PAD: string[] = ['F', 'R', 'U', 'B', 'L', 'D', "F'", "R'", "U'", "B'", "L'", "D'"];

export default function App() {
  const host = useRef<HTMLDivElement>(null);
  const cube = useRef<CubeScene | null>(null);
  const [status, setStatus] = useState<CubeStatus>({ moves: 0, solved: true });

  useEffect(() => {
    const scene = new CubeScene(host.current!, setStatus);
    cube.current = scene;
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const face = e.key.toUpperCase();
      if (face in FACES) scene.turn(face as Face, e.shiftKey);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      scene.dispose();
      cube.current = null;
    };
  }, []);

  return (
    <Paper>
      <div className="stage" ref={host} />

      <div className="panel top-left">
        <p className="label"><span className="label__mark" />Three.js</p>
        <h1>Rubik's Cube</h1>
        <div className="row">
          <Button type="button" onClick={() => cube.current?.scramble()}>Scramble</Button>
          <Button type="button" variant="secondary" onClick={() => cube.current?.reset()}>Reset</Button>
        </div>
        <div className="stats" aria-live="polite">
          <span>{status.moves} move{status.moves === 1 ? '' : 's'}</span>
          {status.solved && status.moves > 0
            ? <Tag variant="new">Solved</Tag>
            : <Tag variant={status.solved ? 'outline' : 'archive'}>{status.solved ? 'Solved' : 'Scrambled'}</Tag>}
        </div>
      </div>

      <div className="hint">
        <kbd>F</kbd> <kbd>R</kbd> <kbd>U</kbd> <kbd>B</kbd> <kbd>L</kbd> <kbd>D</kbd> turn a face<br />
        hold <kbd>Shift</kbd> to turn it back · drag to look around
      </div>

      <div className="panel moves">
        {PAD.map((label) => (
          <button key={label} type="button" onClick={() => cube.current?.turn(label[0] as Face, label.endsWith("'"))}>{label}</button>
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
