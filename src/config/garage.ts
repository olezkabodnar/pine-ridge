import { PLAYER_COLORS } from './players';

/** Everything here only changes how a car looks. All cars drive the same. */
export const BODIES = [
  { id: 'coupe', name: 'Coupe' },
  { id: 'hatch', name: 'Hatchback' },
  { id: 'muscle', name: 'Muscle' },
  { id: 'pickup', name: 'Pickup' },
] as const;
/** The first cars of the game, which were made in code. */
export const LEGACY_BODIES = [
  { id: 'old-coupe', name: 'Coupe' },
  { id: 'old-hatch', name: 'Hatchback' },
  { id: 'old-muscle', name: 'Muscle' },
  { id: 'old-pickup', name: 'Pickup' },
] as const;
export const WHEELS = [
  { id: 'spoke', name: 'Five-spoke' },
  { id: 'mesh', name: 'Gold mesh' },
  { id: 'disc', name: 'Disc' },
  { id: 'offroad', name: 'Off-road' },
] as const;
export const SPOILERS = [
  { id: 'wing', name: 'Wing' },
  { id: 'none', name: 'None' },
  { id: 'lip', name: 'Lip' },
  { id: 'gt', name: 'Big GT' },
] as const;
export const PAINTS = [...PLAYER_COLORS, 0x27b0ad, 0x9ac23c, 0xa81f2e, 0x1f3468];

export type ModelId = (typeof BODIES)[number]['id'];
export type LegacyId = (typeof LEGACY_BODIES)[number]['id'];
export type BodyId = ModelId | LegacyId;

export const isLegacy = (id: BodyId): id is LegacyId => LEGACY_BODIES.some((b) => b.id === id);
export type WheelId = (typeof WHEELS)[number]['id'];
export type SpoilerId = (typeof SPOILERS)[number]['id'];

export interface CarLook {
  body: BodyId;
  wheels: WheelId;
  spoiler: SpoilerId;
  /** Null takes the colour of the seat in the room. */
  color: number | null;
}

export const DEFAULT_LOOK: CarLook = { body: 'coupe', wheels: 'spoke', spoiler: 'wing', color: null };

/** Makes a valid look out of anything, for saved or received data. */
export function cleanLook(value: unknown): CarLook {
  const v = (typeof value === 'object' && value !== null ? value : {}) as Record<string, unknown>;
  const pick = <T extends { id: string }>(list: readonly T[], id: unknown): T['id'] => (list.find((o) => o.id === id) ?? list[0]).id;
  return {
    body: pick([...BODIES, ...LEGACY_BODIES], v.body), wheels: pick(WHEELS, v.wheels), spoiler: pick(SPOILERS, v.spoiler),
    color: PAINTS.includes(v.color as number) ? (v.color as number) : null,
  };
}

export const sameLook = (a: CarLook, b: CarLook) => a.body === b.body && a.wheels === b.wheels && a.spoiler === b.spoiler && a.color === b.color;

/** Paint of a player's car in races. */
export const paintOf = (player: { slot: number; look: CarLook }) => player.look.color ?? PLAYER_COLORS[player.slot];

/** Bots all look different, but always the same. */
export const botLook = (n: number): CarLook => ({
  body: BODIES[(n + 1) % BODIES.length].id, wheels: WHEELS[(n * 3 + 1) % WHEELS.length].id, spoiler: SPOILERS[(n + (n >> 2)) % SPOILERS.length].id, color: null,
});

const KEY = 'car-look';

export function loadLook(): CarLook {
  try {
    return cleanLook(JSON.parse(localStorage.getItem(KEY) ?? 'null'));
  } catch {
    return DEFAULT_LOOK;
  }
}

export function saveLook(look: CarLook): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(look));
  } catch {
    // Private browsing: the look lasts until the page is closed
  }
}
