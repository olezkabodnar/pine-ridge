import { describe, expect, it } from 'vitest';
import { carConfig } from '../src/config/car';
import { itemConfig } from '../src/config/items';
import { pineRidge, TRACKS } from '../src/config/track';
import { drawItem, ItemField } from '../src/items/ItemField';
import { isItemEvent } from '../src/net/protocol';
import { createCarState, localVelocity, noControls, stepCar } from '../src/physics/carPhysics';
import { CarSimulation } from '../src/race/Simulation';
import { TrackPath } from '../src/tracks/TrackPath';

const path = new TrackPath(pineRidge);
const DT = 1 / 120;
const newCar = (x = 9999, z = 9999) => createCarState(x, z, 0, carConfig);
const wait = (f: ItemField, seconds: number, car = newCar(), progress = 0) => {
  const steps = [];
  for (let i = 0; i < seconds / DT; i++) steps.push(f.step(DT, car, progress, 0.5));
  return steps.filter((s) => s.hit).map((s) => s.hit!);
};

describe('item boxes', () => {
  it.each(TRACKS)('are within reach at $name', (track) => {
    const path = new TrackPath(track);
    const field = new ItemField(path, 'me');
    expect(field.boxes).toHaveLength(28);
    for (const b of field.boxes) {
      const { lateral } = path.project(b.x, b.z);
      // Blue boxes are next to the rail, but the car must still reach them
      expect(Math.abs(lateral)).toBeLessThan(b.kind === 'blue' ? track.barrierOffset - 2 : track.roadHalfWidth - 1);
    }
    const count = (kind: string) => field.boxes.filter((b) => b.kind === kind).length;
    expect([count('yellow'), count('blue'), count('red')]).toEqual([24, 2, 2]);
  });

  it('give one item, disappear for everyone, and come back', () => {
    const mine = new ItemField(path, 'me');
    const theirs = new ItemField(path, 'you');
    const { x, z } = mine.boxes[1];
    const { picked, events } = mine.step(DT, newCar(x, z), 0, 0.5);
    expect(picked).toHaveLength(1);
    expect(mine.held).toEqual([picked[0], null]);
    expect(events).toEqual([{ k: 'box', i: 1 }]);
    events.forEach((e) => theirs.receive(e, 'me'));
    expect(theirs.step(DT, newCar(x, z), 0, 0.5).picked).toEqual([]);
    wait(theirs, itemConfig.boxReturn);
    expect(theirs.step(DT, newCar(x, z), 0, 0.5).picked).toHaveLength(1);
  });

  it('fill the second slot next, and are left alone when both are full', () => {
    const field = new ItemField(path, 'me');
    field.held[0] = 'oil';
    field.step(DT, newCar(field.boxes[1].x, field.boxes[1].z), 0, 0);
    expect(field.held[0]).toBe('oil');
    expect(field.held[1]).not.toBeNull();
    expect(field.step(DT, newCar(field.boxes[0].x, field.boxes[0].z), 0, 0).events).toEqual([]);
  });

  const open = (kind: string, random: () => number, car = newCar()) => {
    const field = new ItemField(path, 'me', random);
    Object.assign(car, field.boxes.find((b) => b.kind === kind)!);
    return { field, car, ...field.step(DT, car, 0, 1) };
  };

  it('blue ones fill every empty slot', () => {
    const { field, picked } = open('blue', () => 0.5);
    expect(picked).toHaveLength(2);
    expect(field.held).toEqual(picked);
  });

  it('red ones give a strong item or blow up', () => {
    expect(['triple', 'emp', 'rocket', 'ghost']).toContain(open('red', () => 0.9).picked[0]);
    const blown = open('red', () => 0.1);
    expect(blown.picked).toEqual([]);
    expect(blown.hit).toEqual({ by: 'blast', owner: 'me', blocked: false });
    expect(blown.events).toEqual([expect.objectContaining({ k: 'box', blast: true })]);
    expect(blown.car.stun).toBeGreaterThan(0);
    const shielded = open('red', () => 0.1, Object.assign(newCar(), { shield: 5 }));
    expect(shielded.hit!.blocked).toBe(true);
    expect(shielded.car).toMatchObject({ stun: 0, shield: 0 });
  });

  it('never give the leader a rocket, and favour the last car', () => {
    const share = (rank: number, odds = itemConfig.odds) =>
      Array.from({ length: 1000 }, (_, i) => drawItem(rank, () => i / 1000, odds)).filter((k) => k === 'rocket' || k === 'triple').length / 1000;
    expect(share(0)).toBe(0);
    expect(share(0, itemConfig.redOdds)).toBe(0);
    expect(share(1)).toBeCloseTo(0.37, 1);
  });
});

describe('items', () => {
  it('oil spins another car once, and is safe for its owner at first', () => {
    const mine = new ItemField(path, 'me');
    const theirs = new ItemField(path, 'you');
    const car = newCar(0, 0);
    mine.held[0] = 'oil';
    mine.held[1] = 'nitro';
    const event = mine.use(0, car, 0, 0, null)!;
    expect(mine.held).toEqual([null, 'nitro']);
    theirs.receive(event, 'me');
    if (event.k !== 'oil') throw new Error('expected oil');
    expect(mine.step(DT, newCar(event.x, event.z), 0, 0).hit).toBeNull();

    const victim = newCar(event.x, event.z);
    const { hit, events } = theirs.step(DT, victim, 0, 1);
    expect(hit).toEqual({ by: 'oil', owner: 'me', blocked: false });
    expect(victim.stun).toBeGreaterThan(0);
    events.forEach((e) => mine.receive(e, 'you'));
    expect(mine.traps.size + theirs.traps.size).toBe(0);
  });

  it('a rocket catches only its target', () => {
    const fire = { k: 'rocket', id: 'r', target: 'you', from: 0, side: 0 } as const;
    const target = new ItemField(path, 'you');
    const bystander = new ItemField(path, 'other');
    target.receive(fire, 'me');
    bystander.receive(fire, 'me');
    expect(target.threatened).toBe(true);
    expect(wait(bystander, 2, newCar(), 50)).toEqual([]);
    expect(wait(target, 0.3, newCar(), 100)).toEqual([]);
    expect(wait(target, 1.5, newCar(), 100)).toEqual([{ by: 'rocket', owner: 'me', blocked: false }]);
  });

  it('a rocket gives up if the target is too far ahead', () => {
    const field = new ItemField(path, 'you');
    field.receive({ k: 'rocket', id: 'r', target: 'you', from: 0, side: 0 }, 'me');
    expect(wait(field, 7, newCar(), 5000)).toEqual([]);
    expect(field.rockets.size).toBe(0);
  });

  it('a shield blocks one hit', () => {
    const field = new ItemField(path, 'you');
    const car = newCar(0, 0);
    field.held[1] = 'shield';
    field.use(1, car, 0, 0, null);
    for (const id of ['a', 'b']) {
      field.receive({ k: 'oil', id, x: 0, z: 0 }, 'me');
      const { hit } = field.step(DT, car, 0, 0);
      expect(hit!.blocked).toBe(id === 'a');
    }
  });

  it('nobody is hit twice in a row', () => {
    const field = new ItemField(path, 'you');
    const car = newCar(0, 0);
    field.receive({ k: 'oil', id: 'a', x: 0, z: 0 }, 'me');
    field.step(DT, car, 0, 0);
    field.receive({ k: 'oil', id: 'b', x: 0, z: 0 }, 'me');
    expect(field.step(DT, car, 0, 0).hit!.blocked).toBe(true);
  });

  it('a triple fires three rockets, one at a time', () => {
    const field = new ItemField(path, 'me');
    field.held[0] = 'triple';
    const left = [1, 2, 3].map(() => {
      expect(field.use(0, newCar(), 0, 0, 'you')).toMatchObject({ k: 'rocket', target: 'you' });
      return field.held[0];
    });
    expect(left).toEqual(['rocket2', 'rocket', null]);
    expect(field.rockets.size).toBe(3);
  });

  it('a mine spins the car for longer than oil', () => {
    const field = new ItemField(path, 'you');
    const car = newCar(0, 0);
    field.receive({ k: 'mine', id: 'm', x: 0, z: 0 }, 'me');
    expect(field.step(DT, car, 0, 0).hit).toEqual({ by: 'mine', owner: 'me', blocked: false });
    expect(car.stun).toBeGreaterThan(itemConfig.stun.oil);
  });

  it('an EMP weakens every car nearby once, but not its owner', () => {
    const pulse = { k: 'emp', id: 'p', x: 0, z: 0 } as const;
    const hit = (me: string, x: number, state = {}) => {
      const field = new ItemField(path, me);
      const car = Object.assign(newCar(x, 0), state);
      field.receive(pulse, 'me');
      // Another car reports its hit first
      field.receive({ k: 'gone', id: 'p', hit: true }, 'third');
      return { first: field.step(DT, car, 0, 0).hit, second: field.step(DT, car, 0, 0).hit, car };
    };
    const near = hit('you', 20);
    expect(near.first).toEqual({ by: 'emp', owner: 'me', blocked: false });
    expect(near.second).toBeNull();
    expect(near.car).toMatchObject({ nitro: 0, emp: itemConfig.empTime, stun: 0 });
    expect(hit('you', itemConfig.empRadius + 5).first).toBeNull();
    expect(hit('me', 0).first).toBeNull();
    expect(hit('you', 20, { shield: 5 }).car).toMatchObject({ emp: 0, shield: 0 });
  });

  it('nothing hits a ghost, and it keeps its shield', () => {
    const field = new ItemField(path, 'you');
    const car = Object.assign(newCar(0, 0), { shield: 5 });
    field.held[0] = 'ghost';
    field.use(0, car, 0, 0, null);
    field.receive({ k: 'mine', id: 'm', x: 0, z: 0 }, 'me');
    field.receive({ k: 'emp', id: 'p', x: 0, z: 0 }, 'me');
    field.receive({ k: 'rocket', id: 'r', target: 'you', from: 0, side: 0 }, 'me');
    for (let i = 0; i < 10; i++) field.step(DT, car, 0, 0);
    expect(car).toMatchObject({ stun: 0, emp: 0, shield: 5 });
    expect(field.traps.size).toBe(1);
  });

  it('nitro refills the tank', () => {
    const field = new ItemField(path, 'me');
    const car = Object.assign(newCar(), { nitro: 0 });
    field.held[0] = 'nitro';
    expect(field.use(0, car, 0, 0, null)).toBeNull();
    expect(car.nitro).toBe(1);
  });
});

describe('effects on the car', () => {
  it('a spin takes away control and speed, then ends', () => {
    const car = Object.assign(createCarState(0, 0, 0, carConfig), { vz: 40, stun: 1 });
    const input = { ...noControls(), throttle: 1, steer: 1 };
    for (let i = 0; i < 121; i++) stepCar(car, input, carConfig, false, DT);
    expect(car.stun).toBe(0);
    expect(car.heading).toBeCloseTo(0);
    expect(localVelocity(car).forward).toBeLessThan(32);
    for (let i = 0; i < 60; i++) stepCar(car, input, carConfig, false, DT);
    expect(car.heading).toBeLessThan(-0.05);
  });

  it('an EMP slows the car and stops nitro for a while', () => {
    const drive = (emp: number) => {
      const car = Object.assign(createCarState(0, 0, 0, carConfig), { vz: 60, emp });
      const input = { ...noControls(), throttle: 1, nitro: true };
      for (let i = 0; i < 360; i++) stepCar(car, input, carConfig, false, DT);
      return localVelocity(car).forward;
    };
    expect(drive(3)).toBeLessThan(40);
    expect(drive(0)).toBeGreaterThan(60);
  });

  it('a ghost drives through cars, and turns solid only when clear of them', () => {
    const sim = new CarSimulation(path);
    const other = { ...sim.car };
    sim.car.ghost = 0.05;
    for (let i = 0; i < 60; i++) expect(sim.step(noControls(), [other])).toBe(0);
    expect(sim.car.ghost).toBeGreaterThan(0);
    for (let i = 0; i < 60; i++) sim.step(noControls(), []);
    expect(sim.car.ghost).toBe(0);
  });

  it('a shield also protects against the rails', () => {
    const crash = (shield: number) => {
      const sim = new CarSimulation(path);
      Object.assign(sim.car, { heading: sim.car.heading - 1.2, shield });
      for (let i = 0; i < 200; i++) sim.step({ ...noControls(), throttle: 1 });
      return sim.damage.front;
    };
    expect(crash(0)).toBeGreaterThan(0);
    expect(crash(10)).toBe(0);
  });
});

it('only well-formed item messages are accepted', () => {
  expect(isItemEvent({ k: 'box', i: 3 })).toBe(true);
  expect(isItemEvent({ k: 'rocket', id: 'ab-1', target: '', from: 10, side: 0 })).toBe(true);
  expect(isItemEvent({ k: 'box', i: 3, blast: true })).toBe(true);
  expect(isItemEvent({ k: 'mine', id: 'ab-1', x: 1, z: 2 })).toBe(true);
  for (const bad of [{ k: 'box', i: 3, blast: 'x' }, { k: 'emp', id: 'a', x: 1 }, null, {}, { k: 'box', i: -1 }, { k: 'box', i: 1.5 }, { k: 'oil', id: 'a', x: NaN, z: 0 }, { k: 'oil', id: '<b>', x: 0, z: 0 },
    { k: 'rocket', id: 'a', target: 5, from: 0, side: 0 }, { k: 'gone', id: 'a' }, { k: 'bomb' }]) expect(isItemEvent(bad)).toBe(false);
});
