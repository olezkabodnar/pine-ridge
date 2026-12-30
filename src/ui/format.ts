export function formatTime(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined) return '–:––.–––';
  const ms = Math.round(seconds * 1000);
  const pad = (v: number, n: number) => String(v).padStart(n, '0');
  return `${Math.floor(ms / 60000)}:${pad(Math.floor(ms / 1000) % 60, 2)}.${pad(ms % 1000, 3)}`;
}

export const formatPoints = (points: number) => points.toLocaleString('en');

export const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export const formatDelta = (s: number) => `${s < 0 ? '−' : '+'}${Math.abs(s).toFixed(3)}`;
