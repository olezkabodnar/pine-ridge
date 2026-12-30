import type { VillageMap } from '../village/VillageMap';

/** Drawn pixels per metre. */
const SCALE = 0.5;
/** Metres shown from edge to edge of the small map. */
const WINDOW = 620;
const SIZE = 230;
/** On phones. */
const SMALL = 112;
const isSmall = () => Math.min(window.innerWidth, window.innerHeight) < 520;

/** A round-the-car map, and a big one of the whole village. North is up. */
export class VillageMiniMap {
  readonly element = document.createElement('div');
  private readonly canvas = document.createElement('canvas');
  private readonly ctx = this.canvas.getContext('2d')!;
  private drawn: HTMLCanvasElement | null = null;
  private half = { x: 1, z: 1 };
  private big = false;

  constructor() {
    this.element.className = 'village-map';
    const credit = document.createElement('small');
    credit.textContent = '© OpenStreetMap contributors';
    this.element.append(this.canvas, credit);
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  /** Draws the whole village once. Later only a part of it is copied. */
  setMap(map: VillageMap): void {
    if (this.drawn) return;
    this.half = map.half;
    const all = (this.drawn = document.createElement('canvas'));
    all.width = map.half.x * 2 * SCALE;
    all.height = map.half.z * 2 * SCALE;
    const ctx = all.getContext('2d')!;
    // North is +Z and east is -X
    ctx.setTransform(-SCALE, 0, 0, -SCALE, all.width / 2, all.height / 2);
    const colors = { f: '#5d8050', r: '#d8c9ae', g: '#d3cf8e', o: '#a9bd74', c: '#8f9d84', i: '#c4bcae', m: '#9dbb9a', '.': '#bcc88f' };
    for (let x = -map.half.x; x < map.half.x; x += 20) {
      for (let z = -map.half.z; z < map.half.z; z += 20) {
        ctx.fillStyle = colors[map.landAt(x + 10, z + 10)];
        ctx.fillRect(x - 0.5, z - 0.5, 21, 21);
      }
    }
    const trace = (points: number[]) => {
      ctx.beginPath();
      for (let i = 0; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
    };
    ctx.fillStyle = '#4d92b8';
    for (const outline of map.water) {
      trace(outline);
      ctx.fill();
    }
    ctx.lineCap = ctx.lineJoin = 'round';
    for (const [kind, color, width] of [['track', '#8d7a55', 4], ['lane', '#f3ead6', 7], ['street', '#ffffff', 10], ['main', '#e58a2f', 14]] as const) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      for (const road of map.roads) {
        if (road.kind !== kind) continue;
        trace(road.points);
        ctx.stroke();
      }
    }
  }

  toggleBig(on = !this.big): void {
    this.big = on;
    this.element.classList.toggle('big', on);
    this.resize();
  }

  update(x: number, z: number, heading: number): void {
    const { ctx, canvas, drawn, half } = this;
    if (!drawn) return;
    const { width: w, height: h } = canvas;
    const metres = this.big ? half.z * 2 : WINDOW;
    const zoom = h / (metres * SCALE);
    const [px, py] = [(half.x - x) * SCALE, (half.z - z) * SCALE];
    // The big map stands still, the small one follows the car
    const [cx, cy] = this.big ? [drawn.width / 2, drawn.height / 2] : [px, py];
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#7f9a63';
    ctx.fillRect(0, 0, w, h);
    ctx.setTransform(zoom, 0, 0, zoom, w / 2 - cx * zoom, h / 2 - cy * zoom);
    ctx.drawImage(drawn, 0, 0);
    ctx.setTransform(1, 0, 0, 1, w / 2 + (px - cx) * zoom, h / 2 + (py - cy) * zoom);
    ctx.rotate(-heading);
    const s = h / (this.big ? 48 : 19);
    ctx.beginPath();
    ctx.moveTo(0, -s);
    ctx.lineTo(s * 0.7, s * 0.8);
    ctx.lineTo(0, s * 0.4);
    ctx.lineTo(-s * 0.7, s * 0.8);
    ctx.closePath();
    ctx.fillStyle = '#d3261c';
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = s * 0.28;
    ctx.stroke();
    ctx.fill();
  }

  private resize(): void {
    const ratio = Math.min(2, window.devicePixelRatio);
    const height = this.big ? Math.min(900, window.innerHeight - (isSmall() ? 40 : 90), ((window.innerWidth - 24) * this.half.z) / this.half.x) : isSmall() ? SMALL : SIZE;
    const width = this.big ? (height * this.half.x) / this.half.z : height;
    this.canvas.width = Math.round(width * ratio);
    this.canvas.height = Math.round(height * ratio);
    this.canvas.style.width = `${width}px`;
    this.canvas.style.height = `${height}px`;
  }
}
