import { describe, expect, it } from 'vitest';
import { CubeModel, FACES, FACE_NAMES, SLICES, type Layer, layerAt, turnAngle } from '../src/cube/model';

// What a drag turns into: the layer at a coordinate on an axis, turned by a
// signed angle, must name the same move the notation would make.

const LAYERS: Layer[] = [...FACE_NAMES, ...(Object.keys(SLICES) as Layer[])];
const place = (l: Layer) => (l in SLICES
  ? { axis: SLICES[l as keyof typeof SLICES].axis, at: 0 }
  : { axis: FACES[l as keyof typeof FACES].axis, at: FACES[l as keyof typeof FACES].layer });

describe('drag notation', () => {
  it('names every layer and direction', () => {
    for (const l of LAYERS) {
      const { axis, at } = place(l);
      expect(layerAt(axis, at, turnAngle(l, false))).toEqual({ layer: l, prime: false });
      expect(layerAt(axis, at, turnAngle(l, true))).toEqual({ layer: l, prime: true });
    }
  });

  it('a rotation of a layer by the angle it names gives the same cube as the named move', () => {
    for (const l of LAYERS) {
      for (const sign of [1, -1]) {
        const { axis, at } = place(l);
        const dragged = new CubeModel();
        dragged.endTurn(dragged.beginLayer(axis, at, (sign * Math.PI) / 2));
        const { layer, prime } = layerAt(axis, at, (sign * Math.PI) / 2);
        const named = new CubeModel();
        named.turn(layer, prime);
        expect(dragged.facelets()).toBe(named.facelets());
      }
    }
  });

  it('M follows L, E follows D and S follows F', () => {
    for (const [s, f] of [['M', 'L'], ['E', 'D'], ['S', 'F']] as const) {
      expect(turnAngle(s, false)).toBe(turnAngle(f, false));
    }
  });
});
