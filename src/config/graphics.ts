import { isTouchDevice } from '../input/device';

export interface GraphicsPreset {
  id: 'low' | 'medium' | 'high' | 'ultra';
  name: string;
  about: string;
  /** Drawn pixels per screen pixel, in each direction. */
  resolution: number;
  /** Highest number of drawn pixels per CSS pixel. Keeps very sharp screens fast. */
  maxPixelRatio: number;
  /** Width of the shadow image in pixels. */
  shadowSize: number;
  /** Trees and buildings throw shadows too, not only cars and loose things. */
  sceneryShadows: boolean;
  /** Share of the trees and rocks that is drawn. */
  scenery: number;
  /** The rear-view mirror is redrawn once in this many frames. */
  mirrorEvery: number;
  /** Sharpness of the mirror compared with the rest of the screen. */
  mirrorScale: number;
}

export const GRAPHICS: readonly GraphicsPreset[] = [
  { id: 'low', name: 'Low', about: 'Fastest. Softer picture, fewer trees, and only cars have shadows.', resolution: 0.75, maxPixelRatio: 1, shadowSize: 1024, sceneryShadows: false, scenery: 0.45, mirrorEvery: 4, mirrorScale: 0.7 },
  { id: 'medium', name: 'Medium', about: 'Faster. Softer shadows and some fewer trees.', resolution: 1, maxPixelRatio: 1, shadowSize: 1024, sceneryShadows: true, scenery: 0.75, mirrorEvery: 3, mirrorScale: 1 },
  { id: 'high', name: 'High', about: 'The normal look.', resolution: 1, maxPixelRatio: 2, shadowSize: 2048, sceneryShadows: true, scenery: 1, mirrorEvery: 2, mirrorScale: 1 },
  { id: 'ultra', name: 'Ultra', about: 'Sharpest picture and shadows, and a smooth mirror. For fast graphics cards.', resolution: 1.5, maxPixelRatio: 2.5, shadowSize: 4096, sceneryShadows: true, scenery: 1, mirrorEvery: 1, mirrorScale: 1 },
];

const DEFAULT = GRAPHICS.find((g) => g.id === 'high')!;
const KEY = 'graphics';

export const findGraphics = (id: unknown): GraphicsPreset => GRAPHICS.find((g) => g.id === id) ?? DEFAULT;

/** Phones are small and very sharp, so one drawn pixel per CSS pixel would look like a mosaic there. */
export const pixelRatioFor = (preset: GraphicsPreset, screen: number, phone = false): number =>
  Math.min(screen * preset.resolution, preset.maxPixelRatio * (phone ? 1.5 : 1));

/** Phones start with the lightest look. */
const standard = (): GraphicsPreset => (isTouchDevice() ? GRAPHICS[0] : DEFAULT);

export function loadGraphics(): GraphicsPreset {
  try {
    const saved = localStorage.getItem(KEY);
    return GRAPHICS.find((g) => g.id === saved) ?? standard();
  } catch {
    return standard();
  }
}

export function saveGraphics({ id }: GraphicsPreset): void {
  try {
    localStorage.setItem(KEY, id);
  } catch {
    // Private browsing: the choice lasts until the page is closed
  }
}
