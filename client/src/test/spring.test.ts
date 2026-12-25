import { expect, it } from 'vitest';
import { rubberBand, shouldClose, springAt, unRubberBand } from '@/lib/spring';

it.each([[310, 0, true], [290, 0, false], [40, 600, true], [400, -400, false], [0, 0, false]])(
  'shouldClose(%d, %d) in a 600px sheet is %s', (y, v, close) => expect(shouldClose(y, v, 600)).toBe(close));

it('starts at the finger position and speed', () => expect(springAt(120, 0, 800, 0)).toEqual({ value: 120, velocity: 800 }));

it('arrives without passing the target', () => {
  for (let t = 0; t < 1; t += 0.016) expect(springAt(600, 0, 0, t).value).toBeGreaterThanOrEqual(0);
  expect(springAt(600, 0, 0, 0.6).value).toBeLessThan(1);
});

it('pulling up resists', () => {
  expect(rubberBand(100, 600)).toBeGreaterThan(0);
  expect(rubberBand(100, 600)).toBeLessThan(60);
});

it('the way back from a shown pull gives the finger distance again', () => {
  expect(unRubberBand(rubberBand(100, 600), 600)).toBeCloseTo(100);
});
