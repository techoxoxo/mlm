/**
 * wheel.svg has 8 slices of 45 degrees, clockwise from the top:
 * 0.50, 0.60, 0.50, 0.80, 0.50, 1.00, 0.50, 0.70.
 * The server decides the rate; the wheel only lands on the nearest matching slice.
 * A normal day (the base rate) lands on one of the four 0.50 slices.
 */
const BASE_SLICES = [0, 2, 4, 6];
const BONUS_SLICES: [number, number][] = [[0.6, 1], [0.7, 7], [0.8, 3], [1.0, 5]]; // [percent, slice]

export function sliceFor(percent: number, bonus: boolean, rand: () => number = Math.random): number {
  if (!bonus) return BASE_SLICES[Math.floor(rand() * BASE_SLICES.length)];
  let best = BONUS_SLICES[0];
  for (const b of BONUS_SLICES) if (Math.abs(b[0] - percent) < Math.abs(best[0] - percent) || (Math.abs(b[0] - percent) === Math.abs(best[0] - percent) && b[0] > best[0])) best = b;
  return best[1];
}
