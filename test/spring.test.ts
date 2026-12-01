import { expect, test } from "vitest";
import { RESPONSE, spring } from "../src/spring";

test("a spring comes to rest at its place, and never passes it", () => {
  const s = spring(0);
  s.to = 100;
  let most = 0;
  let frames = 0;
  while (!s.rest && frames < 600) {
    s.step(1 / 60);
    most = Math.max(most, s.at);
    frames++;
  }
  expect(s.at).toBe(100);
  expect(most).toBeLessThanOrEqual(100);
  // Settled in a few responses, not in a blink and not in an age.
  expect(frames / 60).toBeGreaterThan(RESPONSE / 2);
  expect(frames / 60).toBeLessThan(4 * RESPONSE);
});

test("sent somewhere new mid-run, it turns from where it is at the speed it has", () => {
  const s = spring(0);
  s.to = 100;
  for (let i = 0; i < 6; i++) s.step(1 / 60);
  const [at, v] = [s.at, s.v];
  expect(v).toBeGreaterThan(0);
  s.to = -50;
  s.step(1 / 600);
  // No jump, and it still runs on the way it was going before it turns.
  expect(Math.abs(s.at - at)).toBeLessThan(1);
  expect(s.v).toBeGreaterThan(0);
  for (let i = 0; i < 600 && !s.rest; i++) s.step(1 / 60);
  expect(s.at).toBe(-50);
});

test("a spring at its place does not move, and a long frame does not throw it", () => {
  const s = spring(40);
  expect(s.step(1)).toBe(false);
  s.to = 60;
  s.step(0.1);
  expect(s.at).toBeGreaterThan(40);
  expect(s.at).toBeLessThanOrEqual(60);
});
