import { describe, expect, test } from "vitest";
import { PEER_LENGTH, RETURN_Z, SIDING_Z, SLOT_PITCH, type Person } from "../src/layout";
import {
  along,
  apart,
  brake,
  curve,
  doing,
  exit,
  goods,
  GOODS_END,
  GOODS_MIN,
  GOODS_SECONDS,
  goodsSeconds,
  point,
  puff,
  PUFF_RISE,
  PUFF_SECONDS,
  PUFF_SHADE,
  PUFFS,
  smokes,
  heading,
  measure,
  pull,
  route,
  RUN_OUT,
  seconds,
  station,
  stretch,
  stride,
  STRIDE_MAX,
  turn,
  turnout,
  TWEEN_MAX,
  TWEEN_MIN,
  walk,
  WALK_MAX,
  WALK_MIN,
  WALK_SPEED,
  walkSeconds,
  type Stop,
} from "../src/motion";
import type { Point } from "../src/layout";
import { bayed, bays, curve as piecesCurve, GRID, half, join, PIECE, through } from "../src/pieces";

// A track along z = 10 that ends at x = 66, and a siding's stub above it.
const main = (x: number): Stop => ({ at: { x, z: 10 }, line: 10, end: 66 });
const stub: Stop = { at: { x: 27, z: 10 + SIDING_Z }, line: 10, end: 66, mouth: { x: 19.3, z: 10 + SIDING_Z } };
// The siding's points: the curve from its foot on the main line to its mouth.
const foot = { x: 19.3 + SIDING_Z, z: 10 };
const bend = curve(foot, stub.mouth!);

describe("a curve between two straights", () => {
  test("it is pieces.ts's, which the bays' turnouts are made with, and motion.ts has it as it had", () => {
    expect(curve).toBe(piecesCurve);
  });

  test("it leaves and joins tangentially, bending between", () => {
    expect(bend[0]).toEqual(foot);
    expect(bend.at(-1)).toEqual(stub.mouth);
    // Through the middle exactly: over the return line, halfway along.
    const middle = bend[bend.length >> 1]!;
    expect(middle.x).toBeCloseTo((foot.x + stub.mouth!.x) / 2, 12);
    expect(middle.z).toBeCloseTo(10 + SIDING_Z / 2, 12);
    // Along the straights at both ends, steepest halfway over: a straight
    // diagonal would be a quarter turn all the way.
    const legs = bend.slice(0, -1).map((p, i) => heading(p, bend[i + 1]!));
    expect(legs[0]).toBeLessThan(0.15);
    expect(legs.at(-1)).toBeLessThan(0.15);
    expect(Math.max(...legs)).toBeGreaterThan(1);
  });
});

describe("the way a wagon takes", () => {
  test("forward, straight along the main line", () => {
    expect(route(main(3), main(15))).toEqual([{ x: 3, z: 10 }, { x: 15, z: 10 }]);
  });

  test("into a siding over its points, and out the same way", () => {
    expect(route(main(15), stub)).toEqual([{ x: 15, z: 10 }, ...bend, stub.at]);
    expect(route(stub, main(39))).toEqual([stub.at, ...[...bend].reverse(), { x: 39, z: 10 }]);
  });

  test("back along the return line, off the main line and on again", () => {
    const way = route(main(39), main(15));
    expect(way[0]).toEqual({ x: 39, z: 10 });
    expect(way.at(-1)).toEqual({ x: 15, z: 10 });
    expect(way.slice(1, -1).map((p) => p.z)).toEqual([10 + RETURN_Z, 10 + RETURN_Z]);
    // A place further back at one platform is no journey.
    expect(route(main(15), main(12.05))).toEqual([{ x: 15, z: 10 }, { x: 12.05, z: 10 }]);
  });

  test("round a wagon that stands in the way: over the return line, forward too", () => {
    const standing = [{ x: 15, z: 10 }];
    expect(route(main(12), main(27), standing)).toEqual([
      { x: 12, z: 10 },
      { x: 12 - RETURN_Z, z: 10 + RETURN_Z },
      { x: 27 + RETURN_Z, z: 10 + RETURN_Z },
      { x: 27, z: 10 },
    ]);
    // What stands at its ends, beyond them or on another rail is not in the way.
    for (const p of [{ x: 12, z: 10 }, { x: 27, z: 10 }, { x: 30, z: 10 }, { x: 15, z: 10 + SIDING_Z }]) {
      expect(route(main(12), main(27), [p])).toEqual([{ x: 12, z: 10 }, { x: 27, z: 10 }]);
    }
  });

  test("to a place beside the line: on the line while it is free, off it a wagon's place before; and from one", () => {
    const beside = (x: number): Stop => ({ at: { x, z: 10 + RETURN_Z }, line: 10, end: 66 });
    const off = 15 - SLOT_PITCH;
    expect(route(main(3), beside(15))).toEqual([{ x: 3, z: 10 }, { x: off + RETURN_Z, z: 10 }, { x: off, z: 10 + RETURN_Z }, beside(15).at]);
    // Off it at once when a wagon stands on the line before that.
    for (const x of [6, off]) {
      expect(route(main(3), beside(15), [{ x, z: 10 }])).toEqual([{ x: 3, z: 10 }, { x: 3 - RETURN_Z, z: 10 + RETURN_Z }, beside(15).at]);
    }
    expect(route(beside(15), main(3))).toEqual([beside(15).at, { x: 3 - RETURN_Z, z: 10 + RETURN_Z }, { x: 3, z: 10 }]);
    expect(route(beside(3), beside(15))).toEqual([beside(3).at, beside(15).at]);
  });

  test("an engine alone meets a siding's points where they cross the return line", () => {
    // The half of the curve an engine alone runs, each way.
    const half = bend.slice(bend.length >> 1);
    const down = [...half].reverse();
    expect(route(stub, main(3), [], true)).toEqual([stub.at, ...down, { x: 3 - RETURN_Z, z: 10 + RETURN_Z }, { x: 3, z: 10 }]);
    expect(route(main(3), stub, [{ x: 15, z: 10 }], true)).toEqual([{ x: 3, z: 10 }, { x: 3 - RETURN_Z, z: 10 + RETURN_Z }, ...half, stub.at]);
    // From further up the line it turns there, clear of the line.
    expect(route(main(39), stub, [{ x: 30, z: 10 }], true).slice(1)).toEqual([{ x: 39 + RETURN_Z, z: 10 + RETURN_Z }, ...half, stub.at]);
  });

  test("a wagon leaving a siding for an earlier platform uses the return line", () => {
    const way = route(stub, main(3));
    const over = [...bend].reverse();
    expect(way.slice(0, over.length + 1)).toEqual([stub.at, ...over]);
    expect(way.slice(over.length + 1, over.length + 3).map((p) => p.z)).toEqual([10 + RETURN_Z, 10 + RETURN_Z]);
    expect(way.at(-1)).toEqual({ x: 3, z: 10 });
  });

  test("out of the picture: past the buffer at the end of its track", () => {
    expect(exit(main(51)).at(-1)).toEqual({ x: 66 + RUN_OUT, z: 10 });
    expect(exit(stub).at(-1)).toEqual({ x: 66 + RUN_OUT, z: 10 });
  });

  test("a move reads as a train: never under the least, never over about a second", () => {
    expect(seconds(0)).toBe(TWEEN_MIN);
    expect(seconds(12)).toBeGreaterThan(0.5);
    expect(seconds(500)).toBe(TWEEN_MAX);
    expect(TWEEN_MAX).toBeLessThanOrEqual(1);
  });

  test("along the way by length, turned with the rail and never round", () => {
    const way = route(main(15), stub);
    expect(along(way, 0)).toMatchObject({ x: 15, z: 10 });
    const end = along(way, 1);
    expect(end.x).toBeCloseTo(stub.at.x, 12);
    expect(end.z).toBeCloseTo(stub.at.z, 12);
    // Over the points it is turned with the rail: steepest halfway over.
    const middle = (bend.length - 1) / 2;
    const over = (measure(way.slice(0, middle + 2)) + 0.1) / measure(way);
    expect(along(way, over).angle).toBeGreaterThan(1);
    // Running back it keeps its nose forward.
    const back = along(route(main(39), main(15)), 0.5);
    expect(Math.abs(back.angle)).toBe(0);
  });
});

describe("over the headshunt's points", () => {
  // The headshunt at x = -12, the shunter parked at -10, the points past it.
  const track = { line: 10, end: 66, head: -12 };
  const single = (x: number): Stop => ({ at: { x, z: 10 }, ...track });
  const aside = (x: number): Stop => ({ at: { x, z: 10 + RETURN_Z }, ...track });
  const park = single(-10);
  const ends = turnout(-12, 10);
  const points = curve(ends.from, ends.to);

  test("the points start clear of the parked shunter and run out to the return line", () => {
    expect(ends.from.z).toBe(10);
    expect(ends.to.z).toBe(10 + RETURN_Z);
    expect(ends.from.x).toBeCloseTo(-8.8, 12);
    expect(ends.to.x).toBeCloseTo(-6.2, 12);
    expect(ends.from.x - park.at.x).toBeCloseTo(1.2, 12);
  });

  test("off the single track onto the return line, and back, over the points", () => {
    const out = route(park, aside(15));
    expect(out.slice(0, points.length + 1)).toEqual([park.at, ends.from, ...points.slice(1)]);
    expect(out.at(-1)).toEqual(aside(15).at);
    const home = route(aside(15), park);
    expect(home[0]).toEqual(aside(15).at);
    expect(home.slice(-points.length - 1)).toEqual([ends.to, ...points.slice(0, -1).reverse(), park.at]);
    const fromMain = route(single(39), park);
    expect(fromMain.at(-1)).toEqual(park.at);
    expect(fromMain.slice(-points.length - 1)).toEqual([ends.to, ...points.slice(0, -1).reverse(), park.at]);
  });

  test("round a wagon from the single track: over the points, off past the wagon", () => {
    const way = route(park, single(39), [{ x: 15, z: 10 }]);
    expect(way.slice(0, points.length + 1)).toEqual([park.at, ends.from, ...points.slice(1)]);
    const rest = way.slice(points.length + 1);
    expect(rest[0]!.z).toBe(10 + RETURN_Z);
    expect(rest[0]!.x).toBeGreaterThan(ends.to.x);
    expect(rest.at(-1)).toEqual({ x: 39, z: 10 });
  });

  test("on the single track alone it stays on the main line", () => {
    expect(route(park, single(-2))).toEqual([park.at, single(-2).at]);
    expect(route(single(-2), park)).toEqual([single(-2).at, park.at]);
  });

  test("a stop that names no head goes across as before", () => {
    expect(route(main(-10), { at: { x: 15, z: 10 + RETURN_Z }, line: 10, end: 66 })).toEqual([
      { x: -10, z: 10 },
      { x: 15 - (SLOT_PITCH - RETURN_Z), z: 10 },
      { x: 15 - SLOT_PITCH, z: 10 + RETURN_Z },
      { x: 15, z: 10 + RETURN_Z },
    ]);
  });
});

// A peer's line from x = 0 along z = -17, and a yard whose right edge is at 66.
const peer = { at: { x: 0, z: -17 }, length: PEER_LENGTH };
const EDGE = 66;

describe("a peer's goods", () => {
  test("the way spans the line the yard shows: from its yard's end out past the edge", () => {
    const out = goods(peer, EDGE, "out");
    expect(out[0]!.x).toBe(GOODS_END);
    expect(out.at(-1)!.x).toBe(EDGE + RUN_OUT);
    expect(measure(out)).toBe(EDGE + RUN_OUT - GOODS_END);
    // In is the same length the other way, and ends at the yard's end.
    const into = goods(peer, EDGE, "in");
    expect(into.map((p) => p.x)).toEqual([EDGE + RUN_OUT, GOODS_END]);
    // Never past the rail's own end.
    expect(goods({ ...peer, length: 30 }, EDGE, "out").at(-1)!.x).toBe(30);
  });

  test("a train's pace: four seconds at 1x, never under two at any speed", () => {
    expect(goodsSeconds(1)).toBe(GOODS_SECONDS);
    expect(GOODS_SECONDS).toBe(4);
    expect(goodsSeconds(600)).toBe(GOODS_MIN);
    for (const speed of [1, 10, 60, 600]) expect(goodsSeconds(speed)).toBeGreaterThanOrEqual(2);
    // The hop's cap is not this way's: the same length as a move is a second.
    expect(seconds(measure(goods(peer, EDGE, "out")))).toBe(TWEEN_MAX);
  });

  test("out pulls away from a stand, in brakes to one", () => {
    expect([pull(0), pull(1), brake(0), brake(1)]).toEqual([0, 1, 0, 1]);
    expect(pull(0.1)).toBeLessThan(0.05);
    expect(brake(0.9)).toBeGreaterThan(0.95);
    expect(pull(0.5)).toBeLessThan(0.5);
  });
});

describe("a figure's way", () => {
  const place = { x: 4, z: 13 };
  const idle: Person = { key: "hut#0", outfit: "builder", group: "builders", at: place, gate: { x: 4, z: 12.3 }, faces: 1 };
  const bead = { id: "a", title: "a", type: "task", stage: "new", depot: "d", priority: 2, created_at: "" };
  const at = (x: number, platform = "d/default/new"): Person => ({ ...idle, at: { x, z: 11.1 }, gate: { x, z: 12.3 }, faces: -1, platform, bead });

  test("a start walks it out: from its place to the ground, along it, and onto the platform at its wagon", () => {
    expect(walk(idle, at(15))).toEqual([place, { x: 4, z: 12.3 }, { x: 15, z: 12.3 }, { x: 15, z: 11.1 }]);
  });

  test("an end walks it back the same way", () => {
    expect(walk(at(15), idle)).toEqual([...walk(idle, at(15))].reverse());
  });

  test("to another wagon of its platform along the edge; to another platform over the ground", () => {
    expect(walk(at(15), at(12.05))).toEqual([{ x: 15, z: 11.1 }, { x: 12.05, z: 11.1 }]);
    const far = { ...at(27, "d/default/review"), at: { x: 27, z: 55.1 }, gate: { x: 27, z: 56.3 } };
    expect(walk(at(15), far)).toEqual([{ x: 15, z: 11.1 }, { x: 15, z: 12.3 }, far.gate, far.at]);
    // Level with its gate already: no step on the spot.
    expect(walk(idle, at(4))).toEqual([place, { x: 4, z: 12.3 }, { x: 4, z: 11.1 }]);
  });

  test("a walk takes a second or two, however far the hut is", () => {
    expect(WALK_MIN).toBe(TWEEN_MAX);
    expect(walkSeconds(0.5)).toBe(1);
    expect(walkSeconds(measure(walk(idle, at(8))))).toBeCloseTo(5.9 / WALK_SPEED);
    expect(walkSeconds(1.5 * WALK_SPEED)).toBe(1.5);
    expect(walkSeconds(400)).toBe(WALK_MAX);
    expect(WALK_MAX).toBe(2);
  });

  test("the replay's speed is the walk's, down to a move's least", () => {
    expect(walkSeconds(1.5 * WALK_SPEED, 1)).toBe(1.5);
    expect(walkSeconds(1.5 * WALK_SPEED, 2)).toBe(0.75);
    expect(walkSeconds(400, 2)).toBe(1);
    for (const speed of [10, 60, 600]) expect(walkSeconds(400, speed)).toBe(TWEEN_MIN);
  });

  test("the legs keep the pace of the way, up to a run", () => {
    expect(stride(WALK_SPEED, 1)).toBe(1);
    expect(stride(1.5 * WALK_SPEED, 1)).toBe(1.5);
    // A short way in its least second is still a walk, not a slow one.
    expect(stride(0.5, 1)).toBe(1);
    expect(stride(400, WALK_MAX)).toBe(STRIDE_MAX);
    // A walk the replay made shorter: the legs are as much faster.
    expect(stride(WALK_SPEED, walkSeconds(WALK_SPEED, 2))).toBe(2);
    expect(stride(400, walkSeconds(400, 10))).toBeCloseTo((STRIDE_MAX * WALK_MAX) / TWEEN_MIN);
  });

  test("it looks the way it goes, and turns the short way round", () => {
    expect(heading({ x: 0, z: 0 }, { x: 3, z: 0 })).toBeCloseTo(0);
    expect(heading({ x: 0, z: 0 }, { x: 0, z: -3 })).toBeCloseTo(Math.PI / 2);
    expect(Math.abs(heading({ x: 3, z: 0 }, { x: 0, z: 0 }))).toBeCloseTo(Math.PI);
    expect(turn(0, 1, 0.25)).toBe(0.25);
    expect(turn(0, 1, 2)).toBe(1);
    // From just short of a half turn to just past it: on, not back round.
    expect(turn(3, -3, 0.1)).toBeCloseTo(3.1);
    expect(turn(-3, 3, 0.1)).toBeCloseTo(-3.1);
    // No time is the end of the turn, at once.
    expect(turn(0, 2.5, Infinity)).toBe(2.5);
  });

  test("it walks on its way, works at a bead, and is idle at home", () => {
    expect(doing(idle, false)).toBe("idle");
    expect(doing(at(15), true)).toBe("walk");
    expect(doing(idle, true)).toBe("walk");
    expect(doing(at(15), false)).toBe("work");
    // No one works on a wagon that is not there yet.
    expect(doing(at(15), false, false)).toBe("idle");
  });
});

describe("a works' smoke", () => {
  const out = (seconds: number, burnt?: number) => Array.from({ length: PUFFS }, (_, i) => puff(i, seconds, burnt)).filter((p) => p !== undefined);

  test("it starts at the chimney: one puff, then one more at a time, never more than a dozen", () => {
    expect(PUFFS).toBeLessThanOrEqual(12);
    expect(out(0)).toEqual([{ x: 0, y: 0, z: 0, size: expect.any(Number), shade: 0 }]);
    const step = PUFF_SECONDS / PUFFS;
    for (let n = 1; n <= PUFFS; n++) expect(out((n - 0.5) * step)).toHaveLength(n);
    // From then on all of them, round and round.
    for (const seconds of [PUFF_SECONDS, 7.3, 3600.1]) expect(out(seconds)).toHaveLength(PUFFS);
    expect(puff(0, 1 + PUFF_SECONDS)).toEqual(puff(0, 1));
  });

  test("a puff rises, grows and thins out to nothing", () => {
    const [low, mid, high] = [0.1, 0.5, 0.99].map((part) => puff(0, part * PUFF_SECONDS)!);
    expect(low!.y).toBeLessThan(mid!.y);
    expect(mid!.y).toBeLessThan(high!.y);
    expect(high!.y).toBeLessThan(PUFF_RISE);
    expect(low!.size).toBeLessThan(high!.size);
    expect(mid!.shade).toBeLessThanOrEqual(PUFF_SHADE);
    expect(high!.shade).toBeLessThan(0.01);
    expect(high!.x).toBeGreaterThan(0);
  });

  test("when the fire goes out what is in the air rises on, and nothing follows it", () => {
    const burnt = 10;
    expect(out(burnt, burnt)).toHaveLength(PUFFS);
    expect(out(burnt + PUFF_SECONDS / 2, burnt).length).toBeLessThan(PUFFS);
    expect(out(burnt + PUFF_SECONDS / 2, burnt).length).toBeGreaterThan(0);
    expect(out(burnt + PUFF_SECONDS, burnt)).toEqual([]);
    expect(smokes(burnt + PUFF_SECONDS - 0.01, burnt)).toBe(true);
    expect(smokes(burnt + PUFF_SECONDS, burnt)).toBe(false);
    // A fire that never burnt, and one nobody saw lit.
    expect(out(0.5, 0)).toEqual([]);
    expect(out(Infinity, 0)).toEqual([]);
    expect(smokes(3600)).toBe(true);
  });
});

describe("a placed track's path", () => {
  // A track of pieces with a loop in it: a straight to platform one's exit at
  // x = 6, round a half circle to its right and back along x, down, and a
  // turn into platform two's entry at x = -6, 24 below, and a straight on.
  const [exited, entered] = [{ x: 6, z: 12 }, { x: -6, z: 36 }];
  const loop = join(exited, entered)!;
  const path = [{ x: -18, z: 12 }, { x: -6, z: 12 }, ...loop, { x: 6, z: 36 }];
  const placed = (x: number, z: number): Stop => ({ at: { x, z }, line: z, end: 6, path });
  const [one, two] = [placed(2.95, 12), placed(2.95, 36)];
  // How far a point is from the path, and how far from it a way ever is.
  const off = (p: Point, of: Point[] = path) =>
    Math.min(
      ...of.slice(1).map((b, i) => {
        const a = of[i]!;
        const t = Math.min(1, Math.max(0, ((p.x - a.x) * (b.x - a.x) + (p.z - a.z) * (b.z - a.z)) / ((b.x - a.x) ** 2 + (b.z - a.z) ** 2)));
        return Math.hypot(p.x - (a.x + (b.x - a.x) * t), p.z - (a.z + (b.z - a.z) * t));
      }),
    );
  const straying = (way: Point[], of: Point[] = path) => Math.max(...Array.from({ length: 401 }, (_, i) => off(along(way, i / 400), of)));

  test("a place on it is a length along it, and the path runs straight on past both its ends", () => {
    const line = [{ x: 0, z: 0 }, { x: 10, z: 0 }, { x: 10, z: 5 }];
    // The nearest point of the path, on either segment.
    expect(station(line, { x: 4, z: 3 })).toBeCloseTo(4, 9);
    expect(station(line, { x: 12, z: 3 })).toBeCloseTo(13, 9);
    expect(station(line, { x: 10, z: 0 })).toBeCloseTo(10, 9);
    // Before its start and past its end, along the first and the last segment.
    expect(station(line, { x: -2, z: 1 })).toBeCloseTo(-2, 9);
    expect(station(line, { x: 11, z: 9 })).toBeCloseTo(19, 9);
    const at = (c: number) => point(line, c);
    expect(at(4)).toMatchObject({ x: expect.closeTo(4, 9), z: expect.closeTo(0, 9), angle: expect.closeTo(0, 9) });
    expect(at(12)).toMatchObject({ x: expect.closeTo(10, 9), z: expect.closeTo(2, 9), angle: expect.closeTo(-Math.PI / 2, 9) });
    expect(at(-3)).toMatchObject({ x: expect.closeTo(-3, 9), z: expect.closeTo(0, 9) });
    expect(at(19)).toMatchObject({ x: expect.closeTo(10, 9), z: expect.closeTo(9, 9) });
    // One is the other's inverse, out past the ends too.
    for (const c of [-5, 0, 3.3, 10, 12.5, 15, 22]) expect(station(line, at(c))).toBeCloseTo(c, 9);
  });

  test("the way between two lengths of it has both ends and the path's points between, back where the second is the less", () => {
    const line = [{ x: 0, z: 0 }, { x: 10, z: 0 }, { x: 10, z: 5 }];
    const at = (x: number, z: number) => ({ x: expect.closeTo(x, 9), z: expect.closeTo(z, 9) });
    expect(stretch(line, 4, 12)).toEqual([at(4, 0), at(10, 0), at(10, 2)]);
    expect(stretch(line, 12, 4)).toEqual([at(10, 2), at(10, 0), at(4, 0)]);
    // A point of the path at an end is that end, not it twice.
    expect(stretch(line, 4, 10)).toEqual([at(4, 0), at(10, 0)]);
    expect(stretch(line, 10, 4)).toEqual([at(10, 0), at(4, 0)]);
    expect(stretch(line, 0, 15)).toEqual([at(0, 0), at(10, 0), at(10, 5)]);
    // Out past the end it goes straight on.
    expect(stretch(line, 12, 20)).toEqual([at(10, 2), at(10, 5), at(10, 10)]);
    expect(stretch(line, 4, 4)).toEqual([at(4, 0), at(4, 0)]);
  });

  test("a way between its stops is the stretch of it between them, forward and back: on the path all the way, and as long", () => {
    const length = station(path, two.at) - station(path, one.at);
    // The loop is long: a half circle, 12 along, three more turns and 12 of straight.
    expect(length).toBeGreaterThan(50);
    for (const [from, to] of [[one, two], [two, one]] as const) {
      const way = route(from, to);
      expect(way[0]).toEqual({ x: expect.closeTo(from.at.x, 9), z: expect.closeTo(from.at.z, 9) });
      expect(way.at(-1)).toEqual({ x: expect.closeTo(to.at.x, 9), z: expect.closeTo(to.at.z, 9) });
      expect(measure(way)).toBeCloseTo(length, 6);
      expect(straying(way)).toBeLessThan(0.01);
    }
    // The way back is the way forward the other way round, and no return line is taken: nothing stands in it.
    expect(route(two, one, [one.at, { x: 10, z: 20 }], true)).toEqual(route(two, one));
    expect(route(two, one)).toEqual([...route(one, two)].reverse());
    // A stop is where it is: no way at all to itself.
    expect(measure(route(one, one))).toBe(0);
  });

  test("out of the picture is on along the path to its end, and on past it along its last segment's heading", () => {
    for (const from of [one, two]) {
      const out = exit(from);
      expect(out.at(-1)).toEqual({ x: expect.closeTo(path.at(-1)!.x + RUN_OUT, 9), z: expect.closeTo(36, 9) });
      expect(measure(out)).toBeCloseTo(measure(path) + RUN_OUT - station(path, from.at), 6);
      // The path, and the line the last segment lies on, run on past it.
      expect(straying(out, [...path, { x: path.at(-1)!.x + RUN_OUT, z: 36 }])).toBeLessThan(0.01);
    }
  });

  test("stops of two paths that share no rail, or of a path and none, have no rail between them and are joined straight", () => {
    // Another track: the same path 100 down, which has no point of this one's.
    const other = { ...one, at: { x: 2.95, z: 112 }, path: path.map((p) => ({ x: p.x, z: p.z + 100 })) };
    expect(route(one, other)).toEqual([one.at, other.at]);
    expect(route(other, one)).toEqual([other.at, one.at]);
    expect(route(one, { ...two, path: undefined })).toEqual([one.at, two.at]);
    expect(route({ at: two.at, line: 36, end: 6 }, one)).toEqual([two.at, one.at]);
  });

  test("round a loop it turns with the rail, never half a circle at a step, and runs back as it went", () => {
    const rest = (way: Point[]) => Array.from({ length: 401 }, (_, i) => along(way, i / 400).angle);
    for (const way of [route(one, two), route(two, one), exit(one)]) {
      const angles = rest(way);
      angles.slice(1).forEach((angle, i) => expect(Math.abs(angle - angles[i]!)).toBeLessThan(0.5));
    }
    // Forward it faces back along x on the loop's leftward stretch, and ends along x as it began.
    const forward = rest(route(one, two));
    expect(forward[0]).toBeCloseTo(0, 9);
    expect(Math.min(...forward)).toBeCloseTo(-Math.PI, 3);
    expect(Math.max(...forward)).toBeLessThan(1e-9);
    expect(forward.at(-1)).toBeCloseTo(0, 9);
    // Back it starts as a wagon runs back, along x with its nose forward, and keeps that all the way round.
    const back = rest(route(two, one));
    expect(back[0]).toBeCloseTo(0, 9);
    expect(Math.min(...back)).toBeCloseTo(-Math.PI, 3);
    expect(back.at(-1)).toBeCloseTo(0, 9);
  });
});

describe("a place and a path", () => {
  const line = [{ x: 0, z: 0 }, { x: 10, z: 0 }, { x: 10, z: 5 }];

  test("how far a place is from a path is its distance from the nearest segment, the path ending where it does", () => {
    expect(apart(line, { x: 4, z: 3 })).toBeCloseTo(3, 9);
    expect(apart(line, { x: 12, z: 3 })).toBeCloseTo(2, 9);
    expect(apart(line, { x: 10, z: 2 })).toBe(0);
    expect(apart(line, { x: 10, z: 8 })).toBeCloseTo(3, 9);
    // Past the end of the path is off it, though station gives it a length along the path run on.
    expect(apart(line, { x: -2, z: 0 })).toBeCloseTo(2, 9);
    expect(station(line, { x: -2, z: 0 })).toBeCloseTo(-2, 9);
    // A path of one point, and none.
    expect(apart([{ x: 1, z: 1 }], { x: 4, z: 5 })).toBe(5);
    expect(apart([], { x: 4, z: 5 })).toBe(Infinity);
  });

  test("a whole way is at its end to the digit, where a length summed along it and taken off again is a hair short", () => {
    // Lengths that do not add up in floating point.
    const way = [{ x: 0.1, z: 0.2 }, { x: 0.7, z: 0.1 }, { x: 1.9, z: 0.3 }, { x: 2.3, z: 1.1 }, { x: 3.1, z: 0.7 }];
    expect(along(way, 1)).toMatchObject({ x: 3.1, z: 0.7 });
    expect(along(way, 7)).toMatchObject({ x: 3.1, z: 0.7 });
    expect(along(way, 0)).toMatchObject({ x: 0.1, z: 0.2 });
    // A way of one point is that point, as it was, and of none the origin.
    expect(along([{ x: 4, z: 5 }], 1)).toMatchObject({ x: 4, z: 5 });
    expect(along([], 1)).toMatchObject({ x: 0, z: 0 });
  });
});

describe("the way along a platform's bays", () => {
  // Two platforms level in a row, the first with three bays: the headshunt, its
  // piece, 12 either side of its middle at 30, a straight, and the second's
  // piece. Each bay has a path of its own, the track's with the bay in place of
  // the piece.
  const rail = 12;
  const middle = { x: 30, z: rail };
  const path = through([middle, { x: 66, z: rail }], 6, [half(3), PIECE]);
  const entry = { x: 30 - half(3), z: rail };
  const piece: [Point, Point] = [entry, { x: 30 + half(3), z: rail }];
  const lanes = bays(middle, 3);
  const ways = [path, ...lanes.map((lane) => bayed(path, piece, lane))];
  // A wagon at a place of the platform: on the rail, or at the front of a bay, with that way.
  const stand = (bay: number, x = 32.95): Stop => ({ at: { x, z: rail - bay * GRID }, line: rail, end: 72, path: ways[bay]! });
  const [waiting, front1, front2] = [stand(0, 30), stand(1), stand(2)];
  const before: Stop = { at: { x: 15, z: rail }, line: rail, end: 72, path };
  const after: Stop = { at: { x: 66, z: rail }, line: rail, end: 72, path };
  const near = (p: Point, of: Point[]) => apart(of, p);
  // The most any pose along a way is from the nearest of some paths.
  const keeping = (way: Point[], of: Point[][]) => Math.max(...Array.from({ length: 801 }, (_, i) => Math.min(...of.map((o) => near(along(way, i / 800), o)))));

  test("a bay's path is the track's up to the bay and from it, so a way to a place of either is along it", () => {
    // Both end where the track does, and the bay's has the first piece's straight and the headshunt before it.
    for (const way of ways) {
      expect(way[0]).toEqual(path[0]);
      expect(way.at(-1)).toEqual(path.at(-1));
    }
    expect(ways[2]).toEqual([path[0], ...lanes[1]!, ...path.slice(3)]);
    // A stop on the rail of the platform is not on a bay's path, and one on a bay is not on the rail.
    expect(apart(ways[2]!, waiting.at)).toBeGreaterThan(1);
    expect(apart(path, front2.at)).toBeGreaterThan(1);
  });

  test("from a wagon waiting on the rail to the front of a bay, it runs back along the rail to the platform's entry, and on along the bay", () => {
    for (const bay of [front1, front2]) {
      const way = route(waiting, bay);
      expect(way[0]).toEqual(waiting.at);
      expect(way.at(-1)).toEqual(bay.at);
      // Back to the entry, the first point where the bays part, and no further: x only falls until there, and only rises after.
      const turn = way.findIndex((p) => p.x === Math.min(...way.map((q) => q.x)));
      expect(way[turn]).toEqual({ x: expect.closeTo(entry.x, 9), z: expect.closeTo(rail, 9) });
      way.slice(1, turn + 1).forEach((p, i) => expect(p.x).toBeLessThanOrEqual(way[i]!.x));
      way.slice(turn + 1).forEach((p, i) => expect(p.x).toBeGreaterThanOrEqual(way[turn + i]!.x));
      // On the rail's path where it ran back, on the bay's where it runs on: never anywhere else.
      expect(keeping(way, [path, bay.path!])).toBeLessThan(0.01);
      expect(measure(way)).toBeCloseTo(station(path, waiting.at) - station(path, entry) + station(bay.path!, bay.at) - station(bay.path!, entry), 4);
    }
    // To the third bay it passes through the platform's entry, and to the second it does too.
    expect(route(waiting, front2).some((p) => Math.hypot(p.x - entry.x, p.z - entry.z) < 1e-6)).toBe(true);
    expect(route(waiting, front1).some((p) => Math.hypot(p.x - entry.x, p.z - entry.z) < 1e-6)).toBe(true);
  });

  test("from the front of a bay to the rail's place, the way back is along the bay and on along the rail, and the same stops give the same way the other way round", () => {
    const way = route(front2, waiting);
    expect(way[0]).toEqual(front2.at);
    expect(way.at(-1)).toEqual(waiting.at);
    expect(keeping(way, [path, front2.path!])).toBeLessThan(0.01);
    // The one is the other the other way round: the same points, but the ends of each are the stop's own.
    const back = route(waiting, front2);
    expect(measure(way)).toBeCloseTo(measure(back), 6);
    for (const [a, b] of [[way, [...back].reverse()]] as const) a.slice(1, -1).forEach((p, i) => expect(Math.hypot(p.x - b[i + 1]!.x, p.z - b[i + 1]!.z)).toBeLessThan(1e-6));
  });

  test("from a place before the platform to a bay's front, or from it to one after, is along the bay's path, never back", () => {
    for (const bay of [front1, front2]) {
      const [in_, out] = [route(before, bay), route(bay, after)];
      expect(in_[0]).toEqual(before.at);
      expect(in_.at(-1)).toEqual(bay.at);
      expect(out[0]).toEqual(bay.at);
      expect(out.at(-1)).toEqual(after.at);
      for (const way of [in_, out]) {
        way.slice(1).forEach((p, i) => expect(p.x).toBeGreaterThanOrEqual(way[i]!.x));
        expect(keeping(way, [bay.path!])).toBeLessThan(0.01);
      }
      expect(measure(in_)).toBeCloseTo(station(bay.path!, bay.at) - station(bay.path!, before.at), 4);
      expect(measure(out)).toBeCloseTo(station(bay.path!, after.at) - station(bay.path!, bay.at), 4);
    }
    // The way into the bay leaves the rail by its turnout, and the way out comes back on by the other.
    const far = Math.max(...route(front2, after).map((p) => p.z));
    expect(far).toBeCloseTo(rail, 6);
  });

  test("from the front of one bay to the front of another it runs back along its own to the entry, and on along the other's", () => {
    const way = route(front1, front2);
    expect(way.at(-1)).toEqual(front2.at);
    expect(Math.min(...way.map((p) => p.x))).toBeCloseTo(entry.x, 9);
    expect(keeping(way, [front1.path!, front2.path!])).toBeLessThan(0.01);
    // And between two stops on one bay it is the stretch of its path.
    const [a, b] = [stand(1, 30), stand(1, 33)];
    expect(route(a, b).every((p) => p.z === rail - GRID)).toBe(true);
  });

  test("every way begins and ends on the stops' own places, to the digit, whichever of the paths it is along", () => {
    const stops = [waiting, front1, front2, before, after];
    for (const from of stops) {
      for (const to of stops) {
        const way = route(from, to);
        expect(way[0], `${stops.indexOf(from)} to ${stops.indexOf(to)}`).toEqual(from.at);
        expect(way.at(-1), `${stops.indexOf(from)} to ${stops.indexOf(to)}`).toEqual(to.at);
        expect(keeping(way, [...ways, path])).toBeLessThan(0.01);
      }
    }
  });

  test("out of the picture from a bay is on along its path to the track's end, and past it", () => {
    const out = exit(front2);
    expect(out[0]).toEqual({ x: expect.closeTo(front2.at.x, 9), z: expect.closeTo(front2.at.z, 9) });
    expect(out.at(-1)).toEqual({ x: expect.closeTo(path.at(-1)!.x + RUN_OUT, 9), z: expect.closeTo(rail, 9) });
    expect(keeping(out, [[...front2.path!, { x: path.at(-1)!.x + RUN_OUT, z: rail }]])).toBeLessThan(0.01);
  });
});
