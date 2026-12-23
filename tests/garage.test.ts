import { Box3, Mesh, Scene } from 'three';
import { describe, expect, it } from 'vitest';
import { Rooms, type Client } from '../server/rooms';
import { BODIES, botLook, cleanLook, DEFAULT_LOOK, LEGACY_BODIES, PAINTS, paintOf, sameLook, SPOILERS, WHEELS, type CarLook } from '../src/config/garage';
import { PLAYER_COLORS } from '../src/config/players';
import type { RoomInfo, ServerMessage } from '../src/net/protocol';
import { createCarModel } from '../src/vehicles/carModel';
import { CarRig } from '../src/vehicles/CarRig';

describe('car looks', () => {
  it('turns anything into a valid look', () => {
    for (const bad of [undefined, null, 5, 'x', [], {}, { body: '<b>', wheels: 3, spoiler: null, color: 123 }]) expect(cleanLook(bad)).toEqual(DEFAULT_LOOK);
    for (const body of ['pickup', 'old-pickup'] as const) {
      const look: CarLook = { body, wheels: 'mesh', spoiler: 'gt', color: PAINTS[9] };
      expect(cleanLook({ ...look, extra: 1 })).toEqual(look);
    }
  });

  it('uses the colour of the seat unless one was picked', () => {
    expect(paintOf({ slot: 3, look: DEFAULT_LOOK })).toBe(PLAYER_COLORS[3]);
    expect(paintOf({ slot: 3, look: { ...DEFAULT_LOOK, color: PAINTS[10] } })).toBe(PAINTS[10]);
  });

  it.each([...BODIES, ...LEGACY_BODIES])('the $id works with all parts and keeps the size of a car', ({ id }) => {
    for (const { id: wheels } of WHEELS) {
      for (const { id: spoiler } of SPOILERS) {
        const model = createCarModel(0xff0000, { body: id, wheels, spoiler });
        model.root.traverse((o) => {
          if (o instanceof Mesh) for (const v of o.geometry.getAttribute('position').array) if (!Number.isFinite(v)) throw new Error('broken shape');
        });
        // Without the nitro flames, which are hidden most of the time
        const { min, max } = new Box3().setFromObject(model.body);
        for (const { steer } of model.wheels) {
          const wheel = new Box3().setFromObject(steer);
          min.min(wheel.min);
          max.max(wheel.max);
        }
        // The dark wheel wells reach a little into the road
        expect(min.y).toBeGreaterThan(-0.08);
        expect(max.y).toBeLessThan(2.05);
        expect(max.x - min.x).toBeLessThan(2.35);
        expect(max.z - min.z).toBeLessThan(5.6);
        expect(model.parts.some((p) => p.name === 'wing')).toBe(spoiler !== 'none');
        expect(model.parts.filter((p) => p.name !== 'wing').map((p) => `${p.name} ${p.zone}`).sort()).toEqual(['bumper front', 'mirror left', 'mirror right']);
        expect(model.wheels).toHaveLength(4);
      }
    }
  });
});

interface FakeContext { document?: unknown }

it('swapping the look leaves one car in the scene, and keeps it hidden or visible', () => {
  const context = new Proxy({}, { get: (_, key) => (key === 'measureText' ? () => ({ width: 10 }) : () => {}), set: () => true });
  (globalThis as FakeContext).document = { createElement: () => ({ getContext: () => context }) };
  const scene = new Scene();
  const rig = new CarRig(scene, { project: () => ({ height: 0, grade: 0, tx: 0, tz: 1 }) }, false, 0xff0000);
  const count = scene.children.length;
  rig.hide();
  rig.setLook({ ...DEFAULT_LOOK, body: 'hatch', spoiler: 'none' }, 0x00ff00);
  expect(rig.root.visible).toBe(false);
  rig.show();
  rig.setLook({ ...DEFAULT_LOOK, body: 'muscle' }, 0x00ff00);
  expect(rig.root.visible).toBe(true);
  expect(scene.children).toHaveLength(count);
  expect(scene.children).toContain(rig.root);
  const before = rig.root;
  rig.setLook({ ...DEFAULT_LOOK, body: 'muscle' }, 0x00ff00);
  expect(rig.root).toBe(before);
  delete (globalThis as FakeContext).document;
});

describe('looks in a room', () => {
  class FakeClient implements Client {
    room!: RoomInfo;
    send(m: ServerMessage) {
      if (m.t === 'room') this.room = structuredClone(m.room);
    }
  }
  const look: CarLook = { body: 'muscle', wheels: 'disc', spoiler: 'lip', color: PAINTS[8] };

  it('are shared, checked, and cannot change during a race', () => {
    const rooms = new Rooms();
    const [host, friend] = [new FakeClient(), new FakeClient()];
    rooms.handle(host, { t: 'join', name: 'A', look });
    rooms.handle(friend, { t: 'join', name: 'B', code: host.room.code, look: { body: 'tank' } });
    expect(friend.room.players.map((p) => p.look)).toEqual([look, DEFAULT_LOOK]);
    rooms.handle(friend, { t: 'look', look });
    expect(host.room.players[1].look).toEqual(look);
    rooms.handle(host, { t: 'bots', count: 3, level: 'easy' });
    expect(host.room.players.slice(2).some((p) => !sameLook(p.look, DEFAULT_LOOK))).toBe(true);
    rooms.handle(host, { t: 'start' });
    rooms.handle(friend, { t: 'look', look: DEFAULT_LOOK });
    expect(host.room.players[1].look).toEqual(look);
    rooms.leave(host);
    rooms.leave(friend);
  });

  it('bots use every body', () => {
    expect(new Set([0, 1, 2, 3].map((n) => botLook(n).body)).size).toBe(4);
  });
});
