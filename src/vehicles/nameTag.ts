import { CanvasTexture, Sprite, SpriteMaterial, SRGBColorSpace } from 'three';

/** Drawn only by cameras that show this layer, so names are not back to front in the mirror. */
export const TAG_LAYER = 1;

export function createNameTag(): { sprite: Sprite; setName(name: string, color: string): void } {
  const canvas = document.createElement('canvas');
  canvas.width = 320;
  canvas.height = 56;
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  const material = new SpriteMaterial({ map: texture, transparent: true, sizeAttenuation: false, fog: false, toneMapped: false });
  const sprite = new Sprite(material);
  sprite.scale.set(0.24, 0.042, 1);
  sprite.position.y = 2.1;
  sprite.layers.set(TAG_LAYER);
  return {
    sprite,
    setName(name, color) {
      const ctx = canvas.getContext('2d')!;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.font = "bold 34px Bahnschrift, 'Arial Narrow', sans-serif";
      const width = Math.min(300, ctx.measureText(name).width + 48);
      const left = (canvas.width - width) / 2;
      ctx.fillStyle = '#22242a';
      ctx.fillRect(left, 4, width, 48);
      ctx.fillStyle = color;
      ctx.fillRect(left, 4, 10, 48);
      ctx.fillStyle = '#f6efe0';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(name, canvas.width / 2 + 5, 30, width - 30);
      texture.needsUpdate = true;
    },
  };
}
