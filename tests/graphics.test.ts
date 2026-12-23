import { InstancedMesh, type Object3D } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { findGraphics, GRAPHICS, loadGraphics, pixelRatioFor, saveGraphics } from '../src/config/graphics';
import { TRACKS } from '../src/config/track';
import { World } from '../src/tracks/World';

afterEach(() => vi.unstubAllGlobals());

describe('graphics presets', () => {
  it('get heavier from low to ultra', () => {
    for (let i = 1; i < GRAPHICS.length; i++) {
      const [a, b] = [GRAPHICS[i - 1], GRAPHICS[i]];
      for (const screen of [1, 1.5, 2]) expect(pixelRatioFor(b, screen)).toBeGreaterThanOrEqual(pixelRatioFor(a, screen));
      expect(b.shadowSize).toBeGreaterThanOrEqual(a.shadowSize);
      expect(b.scenery).toBeGreaterThanOrEqual(a.scenery);
      expect(b.mirrorEvery).toBeLessThanOrEqual(a.mirrorEvery);
    }
  });

  it('remembers the choice, and uses high if there is none or it is unknown', () => {
    const saved = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => saved.set(k, v) });
    expect(loadGraphics().id).toBe('high');
    saveGraphics(findGraphics('low'));
    expect(loadGraphics().id).toBe('low');
    saved.forEach((_, key) => saved.set(key, 'extreme'));
    expect(loadGraphics().id).toBe('high');
  });

  it('works when storage is blocked', () => {
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } });
    expect(() => saveGraphics(findGraphics('low'))).not.toThrow();
    expect(loadGraphics().id).toBe('high');
  });

  it('thins out the scenery and brings all of it back', () => {
    // Signs are drawn on a canvas, which does not exist here
    const pen = new Proxy({}, { get: () => () => ({ width: 0 }), set: () => true });
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => pen }) });
    const world = new World(TRACKS[0]);
    const read = () => {
      const all: Object3D[] = [];
      world.group.traverse((o) => all.push(o));
      return { trees: all.reduce((n, o) => n + (o instanceof InstancedMesh ? o.count : 0), 0), shadows: all.filter((o) => o.castShadow).length };
    };
    const full = read();
    world.setGraphics(findGraphics('low'));
    expect(read().trees).toBeLessThan(full.trees);
    expect(read().shadows).toBe(0);
    world.setGraphics(findGraphics('high'));
    expect(read()).toEqual(full);
  });
});
