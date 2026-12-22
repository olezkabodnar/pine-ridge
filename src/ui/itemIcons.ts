import type { HeldItem } from '../config/items';

export const ITEM_NAMES: Record<HeldItem, string> = {
  nitro: 'Nitro', shield: 'Shield', oil: 'Oil slick', rocket: 'Rocket', rocket2: 'Rocket x2', triple: 'Rocket x3',
  mine: 'Mine', emp: 'EMP', repair: 'Repair kit', ghost: 'Ghost',
};

const svg = (content: string) => `<svg viewBox="0 0 48 48" aria-hidden="true">${content}</svg>`;

/** One rocket pointing up, centred on 0,0. */
const ROCKET = '<path fill="#c7392f" d="M0 -22C6 -16 7 -11 7 -7H-7C-7 -11 -6 -16 0 -22Z"/><path fill="#efe6d3" stroke="#22242a" d="M-7 -7H7V11H-7Z"/><path fill="#2f6f8f" d="M-7 2L-14 13H-7ZM7 2L14 13H7Z"/><path fill="#e8933a" d="M-5 12H5L0 23Z"/>';
const rockets = (...places: [x: number, y: number][]) => svg(places.map(([x, y]) => `<g transform="translate(${x} ${y}) scale(.72)">${ROCKET}</g>`).join(''));

export const ITEM_ICONS: Record<HeldItem, string> = {
  nitro: svg('<path fill="#e0662b" d="M25 3C27 14 39 19 39 31A15 15 0 0 1 9 31C9 23 14 20 16 13C19 16 20 18 20 21C24 17 26 11 25 3Z"/><path fill="#f3c75a" d="M25 22C26 27 31 29 31 35A7 7 0 0 1 17 35C17 30 23 28 25 22Z"/>'),
  shield: svg('<path fill="#2f7f9f" d="M24 3L41 9V23C41 34 33 41 24 45C15 41 7 34 7 23V9Z"/><path fill="#9fd0e0" d="M24 9V39C17 35 12 30 12 23V13Z"/>'),
  oil: svg('<path fill="#22242a" d="M24 4C30 14 38 21 38 30A14 14 0 0 1 10 30C10 21 18 14 24 4Z"/><path fill="#8a8fa0" d="M16 29C16 35 19 38 24 39C20 41 14 37 16 29Z"/>'),
  rocket: svg('<g transform="rotate(45 24 24)"><path fill="#c7392f" d="M24 2C30 8 31 13 31 17H17C17 13 18 8 24 2Z"/><path fill="#efe6d3" stroke="#22242a" d="M17 17H31V35H17Z"/><path fill="#2f6f8f" d="M17 26L10 37H17ZM31 26L38 37H31Z"/><path fill="#e8933a" d="M19 36H29L24 47Z"/></g>'),
  rocket2: rockets([14, 25], [34, 25]),
  triple: rockets([10, 29], [38, 29], [24, 19]),
  mine: svg('<path stroke="#22242a" stroke-width="5" stroke-linecap="round" d="M24 5V43M5 24H43M11 11L37 37M37 11L11 37"/><circle cx="24" cy="24" r="13" fill="#22242a"/><circle cx="24" cy="24" r="5.5" fill="#e23b2e"/>'),
  emp: svg('<circle cx="24" cy="24" r="20" fill="none" stroke="#2f7f9f" stroke-width="4" stroke-dasharray="9 6"/><path fill="#ecb73c" stroke="#22242a" stroke-width="1.5" stroke-linejoin="round" d="M28 7L13 27H22L19 41L35 20H25Z"/>'),
  repair: svg('<path fill="#2f7d4f" d="M17 9H31V17H41A3 3 0 0 1 44 20V39A3 3 0 0 1 41 42H7A3 3 0 0 1 4 39V20A3 3 0 0 1 7 17H17ZM21 13V17H27V13Z"/><path fill="#fffaf0" d="M20.500 21H27.500V26H32.500V33H27.500V38H20.500V33H15.500V26H20.500Z"/>'),
  ghost: svg('<path fill="#fffaf0" stroke="#22242a" stroke-width="2.500" stroke-linejoin="round" d="M8 43V22A16 16 0 0 1 40 22V43L34.500 37L29 43L24 37L19 43L13.500 37Z"/><circle cx="18" cy="21" r="3.500" fill="#22242a"/><circle cx="30" cy="21" r="3.500" fill="#22242a"/>'),
};
