// How a bottom sheet moves. Pixels, pixels per second, seconds; 0 = open, the sheet's height = closed.
// The owner tuned these on an iPhone.
const RESPONSE = 0.35; // lower is faster
const PROJECTION = 0.499; // how far a flick carries, in seconds of its speed
const RUBBER = 0.55; // resistance above fully open

// Critically damped: takes over the finger's speed and never bounces
export function springAt(from: number, to: number, velocity: number, t: number): { value: number; velocity: number } {
  const w = (2 * Math.PI) / RESPONSE;
  const a = from - to;
  const b = velocity + w * a;
  const e = Math.exp(-w * t);
  return { value: to + (a + b * t) * e, velocity: (b - w * (a + b * t)) * e };
}

// How far the sheet moves when pulled this far above fully open, and the reverse
export const rubberBand = (overshoot: number, height: number): number => (1 - 1 / ((overshoot * RUBBER) / height + 1)) * height;
export const unRubberBand = (shown: number, height: number): number => ((1 / (1 - shown / height) - 1) * height) / RUBBER;

export const shouldClose = (y: number, velocity: number, height: number): boolean => y + velocity * PROJECTION > height / 2;
