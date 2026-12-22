import type { ItemKind } from '../config/items';

export const ITEM_NAMES: Record<ItemKind, string> = { nitro: 'Nitro', shield: 'Shield', oil: 'Oil slick', rocket: 'Rocket' };

const svg = (content: string) => `<svg viewBox="0 0 48 48" aria-hidden="true">${content}</svg>`;

export const ITEM_ICONS: Record<ItemKind, string> = {
  nitro: svg('<path fill="#e0662b" d="M25 3C27 14 39 19 39 31A15 15 0 0 1 9 31C9 23 14 20 16 13C19 16 20 18 20 21C24 17 26 11 25 3Z"/><path fill="#f3c75a" d="M25 22C26 27 31 29 31 35A7 7 0 0 1 17 35C17 30 23 28 25 22Z"/>'),
  shield: svg('<path fill="#2f7f9f" d="M24 3L41 9V23C41 34 33 41 24 45C15 41 7 34 7 23V9Z"/><path fill="#9fd0e0" d="M24 9V39C17 35 12 30 12 23V13Z"/>'),
  oil: svg('<path fill="#22242a" d="M24 4C30 14 38 21 38 30A14 14 0 0 1 10 30C10 21 18 14 24 4Z"/><path fill="#8a8fa0" d="M16 29C16 35 19 38 24 39C20 41 14 37 16 29Z"/>'),
  rocket: svg('<g transform="rotate(45 24 24)"><path fill="#c7392f" d="M24 2C30 8 31 13 31 17H17C17 13 18 8 24 2Z"/><path fill="#efe6d3" stroke="#22242a" d="M17 17H31V35H17Z"/><path fill="#2f6f8f" d="M17 26L10 37H17ZM31 26L38 37H31Z"/><path fill="#e8933a" d="M19 36H29L24 47Z"/></g>'),
};
