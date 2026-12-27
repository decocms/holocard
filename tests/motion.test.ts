// The tilt the phone gives the card: relative to a neutral that follows how it is held.
import { expect, test } from "bun:test";
import { MOTION_JS } from "../src/core/card";

type Tilt = (m: object, beta: number, gamma: number, turn: number, now: number) => [number, number];
const motionTilt = new Function(`${MOTION_JS}\nreturn motionTilt;`)() as Tilt;

/** Holds the phone at (beta, gamma) for `seconds`, at 60 events a second. */
function hold(m: object, beta: number, gamma: number, from: number, seconds: number, turn = 0) {
  let tilt: [number, number] = [0, 0];
  for (let t = 0; t <= seconds * 1000; t += 1000 / 60) tilt = motionTilt(m, beta, gamma, turn, from + t);
  return tilt;
}

test("the first reading is neutral, and a tilt from it turns the card", () => {
  const m = {};
  expect(motionTilt(m, 40, 0, 0, 0)).toEqual([-0, 0]);
  const [rx, ry] = motionTilt(m, 50, 10, 0, 16);
  expect(rx).toBeCloseTo(-4.5, 0);
  expect(ry).toBeCloseTo(4.5, 0);
});

test("held still in a new position, the card comes back to flat in a few seconds", () => {
  const m = {};
  hold(m, 40, 0, 0, 2);
  const [soon] = hold(m, 60, 0, 2000, 0.1);
  const [later] = hold(m, 60, 0, 2100, 9);
  expect(Math.abs(soon)).toBeGreaterThan(8);
  expect(Math.abs(later)).toBeLessThan(0.5);
});

test("the neutral follows time, not how many events the phone sends", () => {
  const fast = {};
  const slow = {};
  motionTilt(fast, 40, 0, 0, 0);
  motionTilt(slow, 40, 0, 0, 0);
  for (let t = 10; t <= 3000; t += 10) motionTilt(fast, 60, 0, 0, t);
  for (let t = 50; t <= 3000; t += 50) motionTilt(slow, 60, 0, 0, t);
  expect(motionTilt(fast, 60, 0, 0, 3000)[0]).toBeCloseTo(motionTilt(slow, 60, 0, 0, 3000)[0], 1);
});

test("beta crossing ±180 and a sudden flip do not throw the card", () => {
  const m = {};
  hold(m, 178, 0, 0, 1);
  const [rx] = motionTilt(m, -178, 0, 0, 1016);
  expect(rx).toBeCloseTo(-1.8, 0);
  // Past upright, iOS flips beta and gamma by 180: start over rather than slam to the edge.
  expect(motionTilt(m, -2, 0, 0, 1032)).toEqual([-0, 0]);
});

test("turned sideways, the neutral starts over and the axes follow the screen", () => {
  const m = {};
  hold(m, 40, 0, 0, 1);
  expect(motionTilt(m, 40, 30, 90, 1016)).toEqual([-0, 0]);
  const [rx, ry] = motionTilt(m, 40, 40, 90, 1032);
  expect(rx).toBeCloseTo(4.5, 0);
  expect(ry).toBeCloseTo(0, 0);
});
