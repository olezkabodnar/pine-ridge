import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Rooms, type Client } from '../server/rooms';
import { ArenaCar, noArenaControls } from '../src/arena/ArenaCar';
import { createBall, hitBall, stepBall } from '../src/arena/ball';
import { Bot } from '../src/arena/bot';
import { createPads, kickoffPlace, scoringTeam } from '../src/arena/geometry';
import { Match } from '../src/arena/Match';
import { Replay } from '../src/arena/Replay';
import { arena, ARENA_ID, ballConfig, matchConfig, replayConfig, padConfig } from '../src/config/arena';
import { createRandom } from '../src/core/math';
import { isBallEvent, type RoomInfo, type ServerMessage } from '../src/net/protocol';

const DT = 1 / 120;
const inside = (p: { x: number; z: number }, margin: number) =>
  Math.abs(p.x) <= arena.halfWidth - margin + 0.01 && Math.abs(p.z) <= arena.halfLength + arena.goalDepth - margin + 0.01;

describe('ball', () => {
  it('stays inside however hard it is hit, and comes to rest', () => {
    const random = createRandom(4);
    for (let n = 0; n < 40; n++) {
      const speed = () => (random() - 0.5) * 120;
      const ball = { ...createBall(), vx: speed(), vy: speed(), vz: speed() };
      // One check per ball: thousands of them would be slow
      let escaped: typeof ball | null = null;
      for (let i = 0; i < 1200 && !escaped; i++) {
        stepBall(ball, DT);
        const fine = inside(ball, ballConfig.radius) && ball.y >= ballConfig.radius - 0.01 && ball.y < arena.ceiling;
        if (!fine) escaped = { ...ball };
      }
      expect(escaped).toBeNull();
    }
    const ball = { ...createBall(), vx: 6 };
    for (let i = 0; i < 1200; i++) stepBall(ball, DT);
    expect(Math.hypot(ball.vx, ball.vy, ball.vz)).toBeLessThan(0.2);
  });

  it('goes in between the posts, and bounces off the wall beside them', () => {
    const shoot = (x: number, y: number) => {
      const ball = { ...createBall(), x, y, z: 55, vz: 40 };
      for (let i = 0; i < 60; i++) {
        stepBall(ball, DT);
        if (scoringTeam(ball, ballConfig.radius) !== null) break;
      }
      return scoringTeam(ball, ballConfig.radius);
    };
    expect(shoot(0, 3)).toBe(0);
    expect(shoot(20, 3)).toBeNull();
    expect(shoot(0, 12)).toBeNull();
  });

  it('is knocked forward and up by a car, faster than the car', () => {
    const car = new ArenaCar(0, 0).state;
    Object.assign(car, { x: 0, z: -4, vz: 30 });
    const ball = createBall();
    expect(hitBall(ball, car)).toBeGreaterThan(20);
    expect(ball.vz).toBeGreaterThan(30);
    expect(ball.vy).toBeGreaterThan(3);
    expect(hitBall({ ...createBall(), y: 9 }, car)).toBeNull();
  });
});

describe('arena car', () => {
  const run = (car: ArenaCar, seconds: number, controls = {}) => {
    let top = 0;
    for (let i = 0; i < seconds / DT; i++) {
      car.step({ ...noArenaControls(), ...controls }, [], DT);
      top = Math.max(top, car.state.y);
    }
    return top;
  };
  const press = (car: ArenaCar, controls = {}) => {
    car.step({ ...noArenaControls(), ...controls, jump: true }, [], DT);
    car.step({ ...noArenaControls(), ...controls }, [], DT);
  };

  it('jumps, jumps higher with a second press, and lands', () => {
    const once = new ArenaCar(0, 0);
    press(once);
    const single = run(once, 2);
    expect(single).toBeGreaterThan(1.5);
    expect(once.state.y).toBe(0);
    const twice = new ArenaCar(0, 0);
    press(twice);
    run(twice, 0.3);
    press(twice);
    expect(run(twice, 2)).toBeGreaterThan(single + 1);
  });

  it('flips forward for extra speed', () => {
    const car = new ArenaCar(0, 0);
    press(car);
    run(car, 0.1);
    press(car, { throttle: 1 });
    expect(car.state.flip).toBeGreaterThan(0);
    expect(car.state.vz).toBeGreaterThan(9);
  });

  it('flies on nitro until the tank is empty', () => {
    const car = new ArenaCar(0, 0);
    car.state.nitro = 1;
    press(car);
    expect(run(car, 1.5, { nitro: true })).toBeGreaterThan(5);
    run(car, 4, { nitro: true });
    expect(car.state).toMatchObject({ y: 0, nitro: 0 });
  });

  it('stays inside the walls', () => {
    const random = createRandom(9);
    const car = new ArenaCar(0, 0);
    for (let n = 0; n < 60; n++) {
      Object.assign(car.state, { nitro: 1, heading: random() * 6.3 });
      const steer = random() - 0.5;
      for (let i = 0; i < 180; i++) {
        car.step({ ...noArenaControls(), throttle: 1, nitro: true, steer, jump: i % 50 === 0 }, [], DT);
        expect(inside(car.state, 0.9)).toBe(true);
      }
    }
  });
});

it('pads and kick-off places are the same for both teams', () => {
  const pads = createPads();
  for (const p of pads) expect(pads.some((q) => q.big === p.big && q.x === 0 - p.x + 0 && q.z === 0 - p.z + 0)).toBe(true);
  const [a, b] = [kickoffPlace(0, 1), kickoffPlace(1, 1)];
  expect([b.x, b.z]).toEqual([-a.x, -a.z]);
});

it('two bots play a match with goals', () => {
  const cars = [new ArenaCar(0, 0), new ArenaCar(1, 0)];
  const bots = [new Bot(0), new Bot(1)];
  let ball = createBall();
  ball.x = 1;
  const score = [0, 0];
  let touches = 0;
  for (let i = 0; i < 180 / DT; i++) {
    cars.forEach((car, k) => car.step(bots[k].think(car.state, ball, [], DT), [cars[1 - k].state], DT));
    stepBall(ball, DT);
    for (const car of cars) if (hitBall(ball, car.state) !== null) touches++;
    const team = scoringTeam(ball, ballConfig.radius);
    if (team === null) continue;
    score[team]++;
    ball = { ...createBall(), x: score[0] % 2 ? 2 : -2 };
  }
  expect(touches).toBeGreaterThan(20);
  expect(score[0] + score[1]).toBeGreaterThan(1);
});

describe('match', () => {
  const pass = (m: Match, seconds: number) => {
    for (let i = 0; i < seconds * 20; i++) m.step(0.05);
  };

  it('counts each goal once and stops the clock until the next kick-off', () => {
    const m = new Match();
    expect(m.goal(1, 0, null)).toBe(false);
    pass(m, matchConfig.countdown + 10);
    const { timeLeft } = m.info;
    expect(m.goal(1, 0, 'a')).toBe(true);
    expect(m.goal(1, 0, 'a')).toBe(false);
    pass(m, matchConfig.celebration + 0.1);
    expect(m.info).toMatchObject({ phase: 'countdown', round: 2, score: [1, 0], timeLeft });
  });

  it('ends when time is up, or with the next goal after a draw', () => {
    const won = new Match();
    pass(won, matchConfig.countdown + 1);
    won.goal(1, 1, null);
    pass(won, matchConfig.length + 30);
    expect(won.finished).toBe(true);
    expect(won.leader).toBe(1);

    const draw = new Match();
    pass(draw, matchConfig.length + 60);
    expect(draw.info).toMatchObject({ overtime: true, phase: 'play', round: 2 });
    draw.goal(2, 0, null);
    pass(draw, 20);
    expect(draw.finished).toBe(true);
  });

  it('a late message from the server does not go back a phase', () => {
    const [server, client] = [new Match(), new Match()];
    client.follow(matchConfig.countdown);
    client.sync(server.info);
    expect(client.info.phase).toBe('play');
    server.info.round = 2;
    client.sync(server.info);
    expect(client.info).toMatchObject({ phase: 'countdown', round: 2 });
  });
});

describe('replay', () => {
  const frame = (time: number) => ({ time, ball: { ...createBall(), x: time * 10 }, cars: {} });

  it('finds the moment between two frames, and stays within what was recorded', () => {
    const replay = new Replay();
    expect(replay.at(1)).toBeNull();
    for (const time of [1, 2, 3]) replay.record(frame(time));
    expect(replay.at(2.25)).toMatchObject({ from: { time: 2 }, to: { time: 3 }, blend: 0.25 });
    expect(replay.at(0)).toMatchObject({ from: { time: 1 }, blend: 0 });
    expect(replay.at(9)).toMatchObject({ to: { time: 3 }, blend: 0 });
  });

  it('keeps enough for a goal that is confirmed late, but not everything', () => {
    const replay = new Replay();
    for (let i = 0; i <= 3000; i++) replay.record(frame(i / 60));
    expect(replay.at(50 - 1 - replayConfig.before)!.from.time).toBeCloseTo(50 - 1 - replayConfig.before, 1);
    expect(replay.at(0)!.from.time).toBeGreaterThan(40);
  });
});

describe('online', () => {
  class Player implements Client {
    readonly inbox: ServerMessage[] = [];
    send(m: ServerMessage) {
      this.inbox.push(structuredClone(m));
    }
    get room(): RoomInfo {
      return (this.inbox.filter((m) => m.t === 'room').at(-1) as { room: RoomInfo }).room;
    }
  }
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  const setup = () => {
    const rooms = new Rooms();
    const [a, b] = [new Player(), new Player()];
    rooms.handle(a, { t: 'join', name: 'A' });
    rooms.handle(b, { t: 'join', name: 'B', code: a.room.code });
    rooms.handle(a, { t: 'track', id: ARENA_ID });
    return { rooms, a, b };
  };

  it('puts players in opposite teams, also if they all chose the same one', () => {
    const { rooms, a, b } = setup();
    expect(a.room.players.map((p) => p.team)).toEqual([0, 1]);
    rooms.handle(b, { t: 'team' });
    expect(a.room.players.map((p) => p.team)).toEqual([0, 0]);
    rooms.handle(a, { t: 'start' });
    expect(new Set(a.room.players.map((p) => p.team)).size).toBe(2);
  });

  it('runs a match: goals, own goals and the end', () => {
    const { rooms, a, b } = setup();
    rooms.handle(a, { t: 'start' });
    vi.advanceTimersByTime(4000);
    const [first, second] = a.room.players;
    const goal = { t: 'goal', round: 1, team: 0, by: first.id };
    rooms.handle(a, goal);
    rooms.handle(b, goal);
    expect(b.room.match).toMatchObject({ score: [1, 0], phase: 'goal', lastGoal: { team: 0, by: first.id } });
    expect(b.room.players[0].goals).toBe(1);
    vi.advanceTimersByTime((matchConfig.celebration + matchConfig.countdown + 1) * 1000);
    rooms.handle(a, { t: 'goal', round: 2, team: 1, by: first.id });
    expect(b.room.match).toMatchObject({ score: [1, 1], lastGoal: { team: 1, by: null } });
    vi.advanceTimersByTime((matchConfig.celebration + matchConfig.countdown + 1) * 1000);
    rooms.handle(b, { t: 'goal', round: 3, team: 1, by: second.id });
    vi.advanceTimersByTime(200_000);
    expect(a.room).toMatchObject({ phase: 'results', match: { score: [1, 2] } });
    rooms.handle(a, { t: 'start' });
    expect(a.room.match).toMatchObject({ score: [0, 0], round: 1 });
    rooms.leave(a);
    rooms.leave(b);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('passes on only well-formed ball messages', () => {
    const { rooms, a, b } = setup();
    const e = { k: 'ball', round: 1, seq: 3, s: [0, 0, 0, 0, 0, 0] };
    rooms.handle(a, { t: 'ball', e });
    rooms.handle(a, { t: 'start' });
    rooms.handle(a, { t: 'ball', e });
    rooms.handle(a, { t: 'ball', e: { ...e, s: [1] } });
    expect(b.inbox.filter((m) => m.t === 'ball')).toHaveLength(1);
    expect(isBallEvent({ k: 'pad', round: 1, i: 4 })).toBe(true);
    for (const bad of [null, { k: 'pad', round: 1, i: -1 }, { ...e, round: 'x' }, { ...e, s: [0, 0, 0, 0, 0, NaN] }]) expect(isBallEvent(bad)).toBe(false);
  });
});

it.each([['hard', 'normal'], ['normal', 'easy']] as const)('%s bots beat %s bots', { timeout: 30_000 }, (better, worse) => {
  let seed = 1;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5;
  const score = { [better]: 0, [worse]: 0 };
  // Both take each side
  for (const levels of [[better, worse], [worse, better]] as const) {
    const teams = [0, 0, 1, 1] as const;
    let cars: ArenaCar[] = [];
    let ball = createBall();
    const pads = createPads();
    const bots = teams.map((t) => new Bot(t, levels[t]));
    const kickOff = () => {
      cars = teams.map((t, i) => new ArenaCar(t, i % 2));
      for (const { state } of cars) state.x += random() * 2;
      ball = { ...createBall(), x: random(), z: random() };
    };
    kickOff();
    for (let i = 0; i < 600 / DT; i++) {
      cars.forEach((car, n) => {
        const others = cars.filter((c) => c !== car).map((c) => c.state);
        const mates = cars.filter((c, k) => c !== car && teams[k] === teams[n]).map((c) => c.state);
        car.step(bots[n].think(car.state, ball, pads, DT, mates), others, DT);
        for (const pad of pads) {
          if (pad.returnsIn > 0 || Math.hypot(pad.x - car.state.x, pad.z - car.state.z) > padConfig.smallRadius) continue;
          pad.returnsIn = pad.big ? padConfig.bigReturn : padConfig.smallReturn;
          car.state.nitro = Math.min(1, car.state.nitro + (pad.big ? padConfig.bigAmount : padConfig.smallAmount));
        }
      });
      for (const pad of pads) pad.returnsIn = Math.max(0, pad.returnsIn - DT);
      stepBall(ball, DT);
      for (const car of cars) hitBall(ball, car.state);
      const team = scoringTeam(ball, ballConfig.radius);
      if (team === null) continue;
      score[levels[team]]++;
      kickOff();
    }
  }
  expect(score[better]).toBeGreaterThan(score[worse] * 1.2);
});
