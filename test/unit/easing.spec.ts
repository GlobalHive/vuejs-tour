import { describe, expect, it } from 'vitest';
import { easingFunctions } from '../../src/easing';

describe('scroll easing', () => {
  it.each(Object.entries(easingFunctions))(
    '%s moves monotonically between the requested positions',
    (_name, ease) => {
      for (const distance of [64, -64]) {
        const start = 20;
        const duration = 200;
        const positions = [0, 50, 100, 150, 200].map((time) =>
          ease(time, start, distance, duration)
        );
        expect(positions[0]).toBeCloseTo(start);
        expect(positions[4]).toBeCloseTo(start + distance);
        for (let index = 1; index < positions.length; index++) {
          const movement = positions[index] - positions[index - 1];
          expect(movement * Math.sign(distance)).toBeGreaterThan(0);
        }
      }
    }
  );

  it.each(['Quad', 'Cubic', 'Quart', 'Quint'])(
    '%s in/out easing is symmetric around the midpoint',
    (degree) => {
      const ease = easingFunctions[`easeInOut${degree}`];
      expect(ease(50, 0, 100, 100)).toBeCloseTo(50);
      expect(ease(25, 0, 100, 100)).toBeLessThan(25);
      expect(ease(25, 0, 100, 100) + ease(75, 0, 100, 100)).toBeCloseTo(100);
    }
  );
});
