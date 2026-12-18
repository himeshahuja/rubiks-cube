import { useEffect, useRef, useState } from 'react';
import { type CubeStatus, type Face, CubeScene, FACES } from './cube/CubeScene';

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
    <>
      <div className="stage" ref={host} />

      <div className="panel top-left">
        <h1>Rubik's Cube</h1>
        <div className="row">
          <button className="wide" onClick={() => cube.current?.scramble()}>🎲 Scramble</button>
          <button className="wide" onClick={() => cube.current?.reset()}>🔄 Reset</button>
        </div>
        <div className="stats">
          <span>{status.moves} move{status.moves === 1 ? '' : 's'}</span> ·{' '}
          <span className={status.solved && status.moves > 0 ? 'solved' : ''}>{status.solved ? 'Solved' : 'Scrambled'}</span>
        </div>
      </div>

      <div className="hint">
        <kbd>F</kbd> <kbd>R</kbd> <kbd>U</kbd> <kbd>B</kbd> <kbd>L</kbd> <kbd>D</kbd> turn a face<br />
        hold <kbd>Shift</kbd> to turn it back · drag to look around
      </div>

      <div className="panel moves">
        {PAD.map((label) => (
          <button key={label} onClick={() => cube.current?.turn(label[0] as Face, label.endsWith("'"))}>{label}</button>
        ))}
      </div>

      <div className="panel view">
        <button aria-label="Zoom in" onClick={() => cube.current?.zoom(0.88)}>+</button>
        <button aria-label="Zoom out" onClick={() => cube.current?.zoom(1 / 0.88)}>−</button>
        <button aria-label="Reset view" onClick={() => cube.current?.resetView()}>⤾</button>
      </div>
    </>
  );
}
