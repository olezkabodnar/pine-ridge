import { afterEach, describe, expect, it, vi } from 'vitest';
import { findGraphics, loadGraphics, pixelRatioFor } from '../src/config/graphics';
import { controlsFrom, steerFrom } from '../src/input/Touch';

afterEach(() => vi.unstubAllGlobals());

describe('touch controls', () => {
  it('steer more the further the thumb is from the middle, the same on both sides', () => {
    expect(steerFrom(200, 100, 200)).toBe(0);
    expect(steerFrom(204, 100, 200)).toBe(0);
    let last = 0;
    for (let x = 212; x <= 270; x += 6) {
      const steer = steerFrom(x, 100, 200);
      expect(steer).toBeGreaterThan(last);
      expect(steerFrom(400 - x, 100, 200)).toBeCloseTo(-steer);
      last = steer;
    }
    // Also off the pad
    expect(steerFrom(900, 100, 200)).toBe(1);
    expect(steerFrom(0, 100, 200)).toBe(-1);
  });

  it('keep the gas down while drifting or using nitro, but never while braking', () => {
    expect(controlsFrom(new Set(['drift']), 0.5)).toEqual({ throttle: 1, brake: 0, steer: 0.5, handbrake: true, nitro: false });
    expect(controlsFrom(new Set(['nitro']), 0)).toMatchObject({ throttle: 1, nitro: true });
    expect(controlsFrom(new Set(['gas', 'brake']), 0)).toMatchObject({ throttle: 0, brake: 1 });
    expect(controlsFrom(new Set(), 0)).toMatchObject({ throttle: 0, brake: 0 });
  });
});

describe('graphics on a phone', () => {
  it('start low, until the player chooses something else', () => {
    const saved = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => saved.get(k) ?? null });
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    expect(loadGraphics().id).toBe('low');
    saved.set('graphics', 'high');
    expect(loadGraphics().id).toBe('high');
  });

  it('are sharper than on a big screen with the same preset', () => {
    expect(pixelRatioFor(findGraphics('low'), 3, true)).toBeGreaterThan(pixelRatioFor(findGraphics('low'), 3));
  });
});
