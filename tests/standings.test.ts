import { expect, it } from 'vitest';
import { ordinal, rank } from '../src/race/standings';

it('ranks finished cars by time, then the others by distance', () => {
  const cars = [
    { id: 'a', finish: null, progress: 900 }, { id: 'b', finish: 151, progress: 5100 },
    { id: 'c', finish: null, progress: 4000 }, { id: 'd', finish: 149, progress: 5100 },
  ];
  expect(rank(cars).map((c) => c.id)).toEqual(['d', 'b', 'c', 'a']);
});

it('names positions', () => {
  expect([1, 2, 3, 4, 11, 22].map(ordinal)).toEqual(['1st', '2nd', '3rd', '4th', '11th', '22nd']);
});
