/** Things on a toy track. Distances are in metres from the start line, `side` in metres right of the centre. */
export interface Stunts {
  boosts: { at: number; side: number }[];
  /** `at` is where the road ends. */
  jumps: { at: number; over: 'sharks' | 'lava' }[];
  loop: { at: number };
  /** Lava bombs land here every so many seconds, the first time after `first` seconds. */
  bombs: { at: number; side: number; every: number; first: number }[];
  volcano: { x: number; z: number; radius: number; height: number; crater: number };
}

export const stuntConfig = {
  boost: { halfWidth: 2.3, length: 10, accel: 60, topSpeed: 72, effectTime: 0.6 },
  jump: {
    ramp: 30,
    /** Height of the road where it ends. */
    lip: 3.6,
    gap: 30,
    landing: 2.4,
    landingRamp: 30,
    gravity: 26,
    /** Seconds under water, and the speed after coming back. */
    sunk: 1.7,
    restart: 16,
  },
  loop: {
    /** Metres of the lap that the loop takes. The way round it is longer. */
    length: 64,
    /** The two ways move apart over this distance, before the circle starts. */
    spread: 17,
    radius: 14,
    /** The way up and the way down pass each other this far from the middle. */
    apart: 5,
    /** Distance from the middle to the walls, before the road is squeezed to fit. */
    wall: 7.6,
    squeeze: 0.6,
    /** The walls come closer over this distance. */
    taper: 22,
  },
  bomb: { radius: 3.2, danger: 0.5, warning: 1.8, stun: 1.1, impact: 9 },
  /** Height of the sea and the lava. */
  liquid: -2.6,
};
