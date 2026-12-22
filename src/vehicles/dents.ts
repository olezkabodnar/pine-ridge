import { Mesh, type BufferAttribute, type Object3D } from 'three';
import { smoothstep } from '../core/math';
import type { Damage } from '../physics/damage';

/** Returns a function that crumples and scuffs the bodywork to match the damage. */
export function createDents(body: Object3D): (damage: Damage) => void {
  const parts: { position: BufferAttribute; color: BufferAttribute; shape: Float32Array; paint: Float32Array }[] = [];
  body.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    const position = o.geometry.getAttribute('position') as BufferAttribute;
    const color = o.geometry.getAttribute('color') as BufferAttribute;
    parts.push({ position, color, shape: Float32Array.from(position.array), paint: Float32Array.from(color.array) });
  });

  return (damage) => {
    for (const { position, color, shape, paint } of parts) {
      for (let i = 0; i < shape.length; i += 3) {
        const [x, y, z] = [shape[i], shape[i + 1], shape[i + 2]];
        // Depends only on position, so touching panels bend together and no gaps open.
        const crumple = 0.6 + 0.4 * Math.sin(x * 7.3 + y * 9.1 + z * 5.7);
        const front = damage.front * smoothstep(0.7, 2.1, z);
        const rear = damage.rear * smoothstep(0.7, 2.1, -z);
        const left = damage.left * smoothstep(0.4, 0.95, x);
        const right = damage.right * smoothstep(0.4, 0.95, -x);
        position.array[i] = x + (right - left) * 0.15 * crumple;
        position.array[i + 1] = y - (front + rear) * 0.12 * (1 - crumple);
        position.array[i + 2] = z + (rear - front) * 0.32 * crumple;
        const scuff = 1 - 0.6 * Math.min(1, front + rear + left + right) * crumple;
        for (let k = 0; k < 3; k++) color.array[i + k] = paint[i + k] * scuff;
      }
      position.needsUpdate = color.needsUpdate = true;
    }
  };
}
