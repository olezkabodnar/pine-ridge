/** A phone or tablet, with fingers and no mouse. */
export const isTouchDevice = (): boolean => typeof matchMedia === 'function' && matchMedia('(hover: none) and (pointer: coarse)').matches;
