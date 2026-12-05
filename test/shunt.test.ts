import { describe, expect, test } from "vitest";
import { PEER_LENGTH, RETURN_Z, SIDING_Z, SLOT_PITCH, type Point } from "../src/layout";
import { goods, goodsSeconds, GOODS_END, GOODS_STAND, RUN_OUT, TWEEN_MAX, TWEEN_MIN, type Pose, type Stop } from "../src/motion";
import { ahead, BACKLOG, consist, coupled, COUPLING, freight, hauling, legSeconds, RELEASE, Shunter, shunting, type Leg, type Order } from "../src/shunt";
import { HEADSHUNT } from "../src/layout";
import { along, measure, station } from "../src/motion";
import { bayed, bays, GRID, half, through, TURN_RADIUS } from "../src/pieces";
import { coord, moved, type Haul } from "../src/shunt";

// A track along z = 10 from its headshunt at x = -12 to its buffer at 54:
// platforms a stage's pitch apart from x = 0, the third (24) a siding.
const LINE = 10;
const track = { line: LINE, end: 54, head: -12 };
const main = (x: number): Stop => ({ at: { x, z: LINE }, ...track });
// A wagon's place at a platform: the first at the front.
const slot = (platform: number, s: number): Stop => main(platform * 12 + SLOT_PITCH - s * SLOT_PITCH);
const mouth = { x: 24 - 4.7, z: LINE + SIDING_Z };
const stub = (s: number): Stop => ({ at: { x: 24 + SLOT_PITCH - s * SLOT_PITCH, z: LINE + SIDING_Z }, ...track, mouth });
const park = main(-10);

// Whether two vehicles are on top of each other: their outlines on the
// ground, each turned as it is drawn. A wagon is 2.7 long, the diesel 2.4,
// both 1.2 wide.
function onTop(a: Pose, long: number, b: Pose, other: number): boolean {
  const box = (p: Pose, length: number) => {
    const along = { x: Math.cos(p.angle), z: -Math.sin(p.angle) };
    return { p, axes: [along, { x: -along.z, z: along.x }], half: [length / 2, 0.6] };
  };
  const [m, n] = [box(a, long), box(b, other)];
  const reach = (of: typeof m, axis: Point) => of.axes.reduce((r, ax, i) => r + Math.abs(ax.x * axis.x + ax.z * axis.z) * of.half[i]!, 0);
  return [...m.axes, ...n.axes].every((axis) => Math.abs((a.x - b.x) * axis.x + (a.z - b.z) * axis.z) < reach(m, axis) + reach(n, axis) - 1e-9);
}

// A track as scene.ts keeps it: the state, in which a wagon stands at once
// where its bead went, and the picture, in which it stands until the shunter
// has taken it there.
class Yard {
  readonly shunter = new Shunter(park, shunting);
  readonly state = new Map<string, Stop>();
  readonly seen = new Map<string, Pose>();
  // What the shunter did, in order, and the orders it let go of.
  readonly legs: Leg[] = [];
  readonly released: string[] = [];
  seconds = 0;

  constructor(stands: Record<string, Stop>) {
    for (const [key, stop] of Object.entries(stands)) {
      this.state.set(key, stop);
      this.seen.set(key, { ...stop.at, angle: 0 });
    }
    this.told();
  }

  private told() {
    this.shunter.stand(new Map([...this.state].map(([key, stop]) => [key, stop.at])));
  }

  // The state changed: these wagons went together, to their places or out.
  move(wagons: Record<string, Stop | undefined>, speed = 1): Order[] {
    const order: Order = { key: Object.keys(wagons).join("+"), wagons: [], speed, close: [] };
    for (const [key, to] of Object.entries(wagons)) {
      order.wagons.push({ key, from: this.state.get(key)!, ...(to ? { to } : {}) });
      if (to) this.state.set(key, to);
      else this.state.delete(key);
    }
    this.told();
    return this.shunter.take(order);
  }

  // On by a time. each is called with where the shunter is.
  tick(dt: number, each?: (engine: Pose, leg: Leg | undefined) => void) {
    for (const order of this.shunter.tick(dt)) {
      this.released.push(order.key);
      for (const h of order.wagons) {
        if (h.to) this.seen.set(h.key, { ...h.to.at, angle: 0 });
        else this.seen.delete(h.key);
      }
    }
    const { engine, wagons, leg } = this.shunter.pose();
    for (const w of wagons) this.seen.set(w.key, w.pose);
    if (leg !== undefined && leg !== this.legs.at(-1)) this.legs.push(leg);
    this.seconds += dt;
    each?.(engine, leg);
  }

  // Until the shunter is parked again.
  run(each?: (engine: Pose, leg: Leg | undefined) => void) {
    this.tick(0, each);
    for (let n = 0; this.shunter.busy; n++) {
      this.tick(0.01, each);
      if (n > 1e5) throw new Error("the shunter never came home");
    }
  }

  // Run with the shunter clear of every wagon all the way.
  clear() {
    this.run((engine, leg) => {
      for (const [key, wagon] of this.seen) {
        expect(onTop(engine, 2.4, wagon, 2.7), `on ${key} at ${JSON.stringify(engine)} (${leg}, ${this.seconds.toFixed(2)}s)`).toBe(false);
      }
    });
  }
}

describe("the place before a wagon", () => {
  test("on its rail, a coupling ahead the way it goes", () => {
    expect(ahead(slot(1, 0), 1, [])).toEqual(main(slot(1, 0).at.x + COUPLING));
    expect(ahead(slot(1, 0), -1, [])).toEqual(slot(1, 1));
    expect(COUPLING).toBe(SLOT_PITCH);
  });

  test("beside it on the return line where a wagon stands there, or the rail ends", () => {
    const beside = (x: number) => ({ at: { x, z: LINE + RETURN_Z }, ...track });
    expect(ahead(slot(1, 1), 1, [slot(1, 0).at])).toEqual(beside(slot(1, 0).at.x));
    // A wagon on another rail is not in its place.
    expect(ahead(slot(1, 1), 1, [stub(0).at])).toEqual(slot(1, 0));
    expect(ahead(main(-9), -1, [])).toEqual(beside(-9 - COUPLING));
    expect(ahead(main(52), 1, [])).toEqual(beside(52 + COUPLING));
    // Past the buffer already, on its way out, the rail is the way itself.
    expect(ahead(main(63), 1, [])).toEqual(main(63 + COUPLING));
  });

  test("in a siding: on the stub towards its points, never towards its buffer", () => {
    expect(ahead(stub(0), -1, [])).toEqual(stub(1));
    expect(ahead(stub(0), 1, []).at).toEqual({ x: stub(0).at.x + COUPLING, z: LINE + RETURN_Z });
    expect(ahead(stub(1), 1, []).at.z).toBe(LINE + RETURN_Z);
    // Not behind a wagon that stands between it and the points, and not off the stub.
    expect(ahead(stub(0), -1, [stub(2).at]).at.z).toBe(LINE + RETURN_Z);
    expect(ahead(stub(2), -1, []).at.z).toBe(LINE + RETURN_Z);
  });
});

describe("a shunter's job", () => {
  test("one for an advance, its stops in order: fetch, pull, release, return", () => {
    const yard = new Yard({ a: slot(0, 0) });
    expect(yard.move({ a: slot(1, 0) })).toEqual([]);
    // The state has it there at once; the picture not before it was taken.
    expect(yard.state.get("a")).toEqual(slot(1, 0));
    const at: Partial<Record<Leg, Pose[]>> = {};
    const wagon: Pose[] = [];
    yard.run((engine, leg) => {
      if (leg) (at[leg] ??= []).push(engine);
      if (leg === "fetch") expect(yard.seen.get("a")).toMatchObject(slot(0, 0).at);
      if (leg === "pull") wagon.push(yard.seen.get("a")!);
    });
    expect(yard.legs).toEqual(["fetch", "pull", "release", "return"]);
    expect(yard.released).toEqual(["a"]);
    // From its place on the headshunt, round the wagon over the return line.
    expect(at.fetch![0]).toMatchObject(park.at);
    expect(at.fetch!.some((p) => p.z === LINE + RETURN_Z)).toBe(true);
    // On the rail before the wagon all the way.
    at.pull!.forEach((engine, i) => {
      expect(engine.z).toBe(LINE);
      expect(engine.x - wagon[i]!.x).toBeCloseTo(COUPLING);
      expect(engine.angle).toBeCloseTo(0);
    });
    expect(at.release![0]).toMatchObject({ x: slot(1, 0).at.x + COUPLING, z: LINE });
    expect(yard.seen.get("a")).toMatchObject(slot(1, 0).at);
    // Home again.
    expect(yard.shunter.pose()).toEqual({ engine: { ...park.at, angle: 0 }, wagons: [] });
    expect(yard.shunter.at).toEqual(park);
  });

  test("a few seconds at 1x; at a replay's speed a way is a move's least, never less", () => {
    const yard = new Yard({ a: slot(0, 0) });
    yard.move({ a: slot(1, 0) });
    yard.run();
    expect(yard.seconds).toBeGreaterThan(2);
    expect(yard.seconds).toBeLessThanOrEqual(3 * TWEEN_MAX + RELEASE + 0.02);
    for (const speed of [10, 60, 600]) {
      const fast = new Yard({ a: slot(0, 0) });
      fast.move({ a: slot(1, 0) }, speed);
      fast.run();
      expect(fast.seconds).toBeCloseTo(3 * TWEEN_MIN + RELEASE, 1);
    }
    expect(legSeconds(500, 1)).toBe(TWEEN_MAX);
    expect(legSeconds(12, 2)).toBeCloseTo(12 / 14 / 2);
    expect(legSeconds(12, 600)).toBe(TWEEN_MIN);
  });

  test("out past the buffer with a bead that left, and back alone", () => {
    const yard = new Yard({ a: slot(4, 0) });
    yard.move({ a: undefined });
    let far = 0;
    yard.run((engine, leg) => {
      if (leg === "pull") far = Math.max(far, yard.seen.get("a")!.x);
      expect(engine.z === LINE || leg !== "pull").toBe(true);
    });
    expect(far).toBeCloseTo(track.end + RUN_OUT, 0);
    expect(yard.legs).toEqual(["fetch", "pull", "release", "return"]);
    expect(yard.seen.has("a")).toBe(false);
  });

  test("into a siding it leads beside the stub, and the wagon goes over the points", () => {
    const yard = new Yard({ a: slot(1, 0) });
    yard.move({ a: stub(0) });
    const zs = new Set<number>();
    yard.run((engine, leg) => {
      if (leg !== "pull") return;
      zs.add(engine.z);
      expect(engine.x).toBeGreaterThan(yard.seen.get("a")!.x);
    });
    expect(zs.has(LINE + RETURN_Z)).toBe(true);
    expect(zs.has(LINE + SIDING_Z)).toBe(false);
    expect(yard.seen.get("a")).toMatchObject(stub(0).at);
  });

  test("where the way turns back it runs round: out of a siding, and on up the line", () => {
    const yard = new Yard({ a: stub(0) });
    yard.move({ a: slot(3, 0) });
    const sides: Partial<Record<number, number[]>> = {};
    let pulls = 0;
    yard.run((engine, leg) => {
      if (leg === "pull" && yard.legs.at(-2) !== "pull") pulls = yard.legs.filter((l) => l === "pull").length;
      if (leg === "pull") (sides[pulls] ??= []).push(Math.sign(engine.x - yard.seen.get("a")!.x));
    });
    expect(yard.legs).toEqual(["fetch", "pull", "round", "pull", "release", "return"]);
    // Before the wagon either way: left of it down the points, right of it after.
    expect(new Set(sides[1])).toEqual(new Set([-1]));
    expect(new Set(sides[2])).toEqual(new Set([1]));
    expect(yard.seen.get("a")).toMatchObject(slot(3, 0).at);
  });
});

describe("a shunter's queue", () => {
  test("three moves on one shunter are taken in order, one after another without a way home between", () => {
    const yard = new Yard({ a: slot(1, 0), b: slot(0, 0), c: slot(0, 1) });
    expect(BACKLOG).toBe(3);
    expect(yard.move({ a: slot(3, 0) })).toEqual([]);
    expect(yard.move({ b: slot(1, 0) })).toEqual([]);
    expect(yard.move({ c: slot(1, 1) })).toEqual([]);
    expect(["a", "b", "c"].map((key) => yard.shunter.holds(key))).toEqual([true, true, true]);
    yard.run(() => {
      // A wagon stands where it was until its turn.
      if (!yard.released.includes("b") && yard.legs.filter((l) => l === "pull").length < 2) expect(yard.seen.get("b")).toMatchObject(slot(0, 0).at);
    });
    expect(yard.released).toEqual(["a", "b", "c"]);
    expect(yard.legs).toEqual(["fetch", "pull", "release", "fetch", "pull", "release", "fetch", "pull", "release", "return"]);
    for (const [key, stop] of yard.state) expect(yard.seen.get(key), key).toMatchObject(stop.at);
    expect(yard.shunter.holds("a")).toBe(false);
  });

  test("a backlog over that is given up: the orders come back, and the shunter is parked", () => {
    const yard = new Yard({ a: slot(1, 0), b: slot(0, 0), c: slot(0, 1), d: slot(0, 2) });
    yard.move({ a: slot(3, 0) });
    yard.tick(0.4);
    yard.move({ b: slot(1, 0) });
    yard.move({ c: slot(1, 1) });
    const back = yard.move({ d: slot(1, 2) });
    expect(back.map((o) => o.key)).toEqual(["a", "b", "c", "d"]);
    expect(yard.shunter.busy).toBe(false);
    expect(yard.shunter.pose()).toEqual({ engine: { ...park.at, angle: 0 }, wagons: [] });
    expect(yard.shunter.tick(1)).toEqual([]);
    // It takes the next as if nothing had been.
    expect(yard.move({ a: slot(4, 0) })).toEqual([]);
  });

  test("an order that comes while it runs home turns it round there", () => {
    const yard = new Yard({ a: slot(3, 0), b: slot(1, 0) });
    yard.move({ a: slot(4, 0) });
    while (yard.legs.at(-1) !== "return") yard.tick(0.01);
    yard.tick(0.1);
    const here = yard.shunter.pose().engine;
    expect(here.x).toBeGreaterThan(park.at.x + 1);
    yard.move({ b: slot(3, 0) });
    yard.tick(0);
    expect(yard.legs.at(-1)).toBe("fetch");
    expect(yard.shunter.pose().engine).toMatchObject({ x: here.x, z: here.z });
    yard.run();
    expect(yard.legs).toEqual(["fetch", "pull", "release", "return", "fetch", "pull", "release", "return"]);

    // On a placed track the new fetch begins with the shunter's facing on its
    // way home, even when the first segment is folded to the other direction.
    const middles = [{ x: 0, z: 12 }, { x: 0, z: 36 }, { x: 12, z: 36 }];
    const path = through(middles, HEADSHUNT);
    const end = path.at(-1)!;
    const placed = (platform: number): Stop => {
      const { x, z } = middles[platform]!;
      return { at: { x: x + SLOT_PITCH, z }, line: z, end: end.x, head: path[0]!.x, path };
    };
    const home: Stop = { at: { x: -10, z: 12 }, line: 12, end: end.x, head: path[0]!.x, path };
    const onTrack = new Shunter(home, shunting);
    const [one, two, three] = [placed(0), placed(1), placed(2)];
    onTrack.stand(new Map([["one", one.at], ["two", two.at], ["three", three.at]]));
    onTrack.take({ key: "first", wagons: [{ key: "one", from: one, to: two }], speed: 1, close: [] });
    let before: number | undefined;
    for (let n = 0; n < 10000 && onTrack.busy; n++) {
      onTrack.tick(0.01);
      const pose = onTrack.pose();
      if (pose.leg !== "return" || pose.engine.angle > -2.8) continue;
      before = pose.engine.angle;
      onTrack.take({ key: "second", wagons: [{ key: "three", from: three, to: two }], speed: 1, close: [] });
      onTrack.tick(0);
      expect(Math.abs(onTrack.pose().engine.angle - before)).toBeLessThan(0.5);
      break;
    }
    expect(before).toBeDefined();

    // A release on a curve keeps the heading of the pull that just ended.
    const place = (s: number): Stop => {
      const { x, z } = along(path, s / measure(path));
      return { at: { x, z }, line: z, end: end.x, head: path[0]!.x, path };
    };
    const curved = new Shunter(home, shunting);
    const from = place(25);
    const to = place(35);
    curved.stand(new Map([["curved", from.at]]));
    curved.take({ key: "curve", wagons: [{ key: "curved", from, to }], speed: 1, close: [] });
    let pulledAngle: number | undefined;
    for (let n = 0; n < 10000 && curved.busy; n++) {
      curved.tick(0.01);
      const pose = curved.pose();
      if (pose.leg === "pull") pulledAngle = pose.engine.angle;
      if (pose.leg === "release") {
        expect(pulledAngle).toBeDefined();
        expect(Math.abs(pose.engine.angle - pulledAngle!)).toBeLessThan(0.5);
        break;
      }
    }
  });

  test("a place is kept by the order that will pull its wagon away, and a wagon that closes up into it stands until then", () => {
    const yard = new Yard({ a: slot(0, 0), b: slot(0, 1), c: slot(0, 2), d: slot(1, 0) });
    expect(yard.shunter.keeps(slot(0, 0).at)).toBeUndefined();
    yard.move({ d: slot(3, 0) });
    yard.move({ a: slot(1, 0) });
    const order = yard.shunter.keeps(slot(0, 0).at)!;
    expect(order.key).toBe("a");
    expect(yard.shunter.keeps(slot(0, 1).at)).toBeUndefined();
    // b closes up into a's place, and c into b's: both wait for a's order.
    order.close.push({ key: "b", from: slot(0, 1).at });
    expect(yard.shunter.keeps(slot(0, 1).at)).toBe(order);
    order.close.push({ key: "c", from: slot(0, 2).at });
    // The state has b where a stood; the shunter plans among the wagons as they stand.
    yard.state.set("b", slot(0, 0));
    yard.state.set("c", slot(0, 1));
    yard.shunter.stand(new Map([...yard.state].map(([key, stop]) => [key, stop.at])));
    yard.seen.delete("b");
    yard.seen.delete("c");
    yard.seen.set("b", { ...slot(0, 1).at, angle: 0 });
    yard.seen.set("c", { ...slot(0, 2).at, angle: 0 });
    while (yard.released.length < 2) yard.tick(0.01, (engine) => {
      for (const key of ["b", "c"]) expect(onTop(engine, 2.4, yard.seen.get(key)!, 2.7), key).toBe(false);
    });
    expect(yard.released).toEqual(["d", "a"]);
    expect(yard.shunter.keeps(slot(0, 0).at)).toBeUndefined();
  });
});

describe("a train", () => {
  test("is one job: its wagons coupled behind one another all the way, the shunter before the first", () => {
    const keys = ["train", "w1", "w2", "w3"];
    const at = (platform: number) => Object.fromEntries(keys.map((key, s) => [key, slot(platform, s)]));
    for (const [from, to] of [[0, 1], [3, 1]] as const) {
      const yard = new Yard(at(from));
      yard.move(at(to));
      let pulled = 0;
      yard.run((engine, leg) => {
        if (leg !== "pull") return;
        pulled++;
        const xs = keys.map((key) => yard.seen.get(key)!.x);
        // Up the line the train's front is its first; back, its last.
        const front = to > from ? xs[0]! : xs[3]!;
        expect(Math.abs(engine.x - front)).toBeCloseTo(COUPLING);
        expect(Math.sign(engine.x - front)).toBe(to > from ? 1 : -1);
        for (let i = 1; i < xs.length; i++) expect(xs[i - 1]! - xs[i]!).toBeCloseTo(SLOT_PITCH);
      });
      expect(pulled).toBeGreaterThan(10);
      expect(yard.legs).toEqual(["fetch", "pull", "release", "return"]);
      expect(yard.released).toEqual([keys.join("+")]);
    }
  });
});

describe("the shunter is never on top of a wagon", () => {
  // A full yard: three at the first platform, two at the next, one in the
  // siding, two further up.
  const full = () => new Yard({ a: slot(0, 0), b: slot(0, 1), c: slot(0, 2), d: slot(1, 0), e: slot(1, 1), s: stub(0), f: slot(3, 0), g: slot(3, 1) });

  test("behind the others at its platform, and to a place behind others", () => {
    const yard = full();
    yard.move({ b: slot(1, 2) });
    yard.clear();
    yard.move({ c: slot(3, 2) });
    yard.clear();
    expect(yard.released).toEqual(["b", "c"]);
  });

  test("into the siding, out of it up the line and down it", () => {
    const yard = full();
    yard.move({ e: stub(1) });
    yard.clear();
    yard.move({ s: slot(3, 2) });
    yard.clear();
    yard.move({ e: slot(1, 1) });
    yard.clear();
    expect(yard.legs.filter((l) => l === "round").length).toBe(1);
  });

  test("back along the return line, back into the siding, and out past the buffer through the yard", () => {
    const yard = full();
    yard.move({ g: slot(1, 2) });
    yard.clear();
    yard.move({ f: stub(1) });
    yard.clear();
    yard.move({ a: undefined });
    yard.clear();
    yard.move({ s: undefined });
    yard.clear();
  });

  test("with three moves waiting, each among the wagons as they stand by then", () => {
    const yard = full();
    yard.move({ d: slot(3, 2) });
    yard.move({ a: slot(1, 0) });
    yard.move({ b: slot(1, 2) });
    yard.clear();
    expect(yard.released).toEqual(["d", "a", "b"]);
    for (const [key, stop] of yard.state) expect(yard.seen.get(key), key).toMatchObject(stop.at);
  });
});

// A peer's line from x = 0 along z = -17, and a yard whose right edge is at 66.
const peer = { at: { x: 0, z: -17 }, length: PEER_LENGTH };
const EDGE = 66;

describe("a peer's goods are pulled too", () => {
  const line = (dir: "out" | "in") => {
    const way = goods(peer, EDGE, dir);
    const at = hauling(way)[0]!;
    const shunter = new Shunter({ at, line: at.z, end: Infinity }, freight(way, dir));
    const order = (key: string, speed = 1): Order => ({ key, wagons: [{ key, from: { at: way[0]!, line: at.z, end: Infinity } }], speed, close: [] });
    return { way, shunter, order };
  };

  test("out behind the line's shunter, from the yard's end past the edge; it comes back alone", () => {
    const { way, shunter, order } = line("out");
    // Parked before the place goods stand at, on their rail.
    expect(shunter.pose().engine).toEqual({ x: GOODS_END + COUPLING, z: way[0]!.z, angle: 0 });
    shunter.take(order("mail"));
    const legs: Leg[] = [];
    let seconds = 0;
    let released = 0;
    for (; shunter.busy || seconds === 0; seconds += 0.01) {
      const out = shunter.tick(0.01);
      if (out.length > 0) released = seconds;
      const { engine, wagons, leg } = shunter.pose();
      if (leg && leg !== legs.at(-1)) legs.push(leg);
      for (const w of wagons) expect(engine.x - w.pose.x).toBeCloseTo(COUPLING);
    }
    // No way to them: it stands coupled where they appear.
    expect(legs).toEqual(["pull", "release", "return"]);
    expect(released).toBeCloseTo(goodsSeconds(1), 1);
    expect(shunter.pose().engine.x).toBe(GOODS_END + COUPLING);
  });

  test("mail is a van, and a wagon behind it for each of its images; a ping and a bead are one vehicle", () => {
    const parts = (kind: string | undefined, files?: number) => consist(kind, files).map((v) => v.part);
    expect(parts("mail")).toEqual(["van"]);
    expect(parts("mail", 2)).toEqual(["van", "wagon", "wagon"]);
    // The two wagons are alike, and no van's kind.
    const [van, first, second] = consist("mail", 2);
    expect(first).toEqual(second);
    expect(first).not.toEqual(van);
    // Whatever crossed before them: a ping and a bead carry no image.
    expect(consist("ping", 2)).toEqual([{ part: "van", pick: 0, size: 0.65 }]);
    expect(consist("bead", 2)).toEqual([{ part: "van", pick: 1, size: 1 }]);
    expect(consist("bead")).not.toEqual(consist("mail"));
    expect(parts(undefined, 1)).toEqual(["van", "wagon"]);
  });

  test("a train's vehicles are a coupling apart, on the rail: out its last at the yard's end, in its first", () => {
    for (const dir of ["out", "in"] as const) {
      const way = goods(peer, EDGE, dir);
      expect(coupled(way, dir, 1)).toEqual([way]);
      const ways = coupled(way, dir, 3);
      const near = ways.map((w) => (dir === "out" ? w[0]! : w.at(-1)!).x);
      expect(near).toEqual(dir === "out" ? [GOODS_END + 2 * COUPLING, GOODS_END + COUPLING, GOODS_END] : [GOODS_END, GOODS_END + COUPLING, GOODS_END + 2 * COUPLING]);
      for (const w of ways) expect(w.map((p) => p.z)).toEqual(way.map((p) => p.z));
    }
  });

  test("a mail with two images is one order: the engine, the van and two wagons, coupled in that order, either way", () => {
    for (const dir of ["out", "in"] as const) {
      const { way, shunter } = line(dir);
      const at = hauling(way)[0]!;
      const keys = consist("mail", 2).map((_, i) => `mail/${i}`);
      shunter.take({ key: "mail", wagons: keys.map((key) => ({ key, from: { at, line: at.z, end: Infinity } })), speed: 1, close: [] });
      const ahead = dir === "out" ? 1 : -1;
      const released: string[] = [];
      let pulled = 0;
      for (let i = 0; shunter.busy && i < 2000; i++) {
        released.push(...shunter.tick(0.01).map((o) => o.key));
        const { engine, wagons, leg } = shunter.pose();
        if (leg !== "pull") continue;
        pulled++;
        expect(wagons.map((w) => w.key)).toEqual(keys);
        // From the engine back, a coupling each.
        const row = [engine, ...wagons.map((w) => w.pose)];
        for (let n = 1; n < row.length; n++) expect((row[n - 1]!.x - row[n]!.x) * ahead).toBeCloseTo(COUPLING);
        // None of it behind where the line begins.
        for (const p of row) expect(p.x).toBeGreaterThan(peer.at.x + 1.35);
      }
      expect(pulled).toBeGreaterThan(0);
      // One run for the mail.
      expect(released).toEqual(["mail"]);
      expect(shunter.pose().engine.x).toBeCloseTo(at.x);
    }
  });

  test("the line's engine runs up the line to make room for a longer train behind it", () => {
    const { way, shunter } = line("out");
    const at = hauling(way)[0]!;
    shunter.take({ key: "mail", wagons: ["a", "b"].map((key) => ({ key, from: { at, line: at.z, end: Infinity } })), speed: 1, close: [] });
    shunter.tick(0.01);
    expect(shunter.pose()).toMatchObject({ leg: "fetch", wagons: [] });
  });

  test("in behind an engine of the peer's, which stands while they do and goes home", () => {
    const { way, shunter, order } = line("in");
    expect(shunter.pose().engine).toEqual({ x: EDGE + RUN_OUT - COUPLING, z: way[0]!.z, angle: 0 });
    shunter.take(order("mail", 600));
    expect(shunter.tick(goodsSeconds(600) - 0.01)).toEqual([]);
    const { engine, wagons } = shunter.pose();
    expect(wagons[0]!.pose.x - engine.x).toBeCloseTo(COUPLING);
    expect(shunter.tick(0.02).map((o) => o.key)).toEqual(["mail"]);
    expect(shunter.pose()).toMatchObject({ engine: { x: GOODS_END - COUPLING }, leg: "release" });
    // On the rail still: the line begins at 0.
    expect(GOODS_END - COUPLING - 1.2).toBeGreaterThan(0);
    shunter.tick(GOODS_STAND + TWEEN_MIN);
    expect(shunter.pose().leg).toBe("return");
    shunter.tick(TWEEN_MAX);
    expect(shunter.busy).toBe(false);
  });

  test("two messages one way do not share a position: the second waits for the shunter", () => {
    const { shunter, order } = line("out");
    shunter.take(order("mail"));
    shunter.take(order("ping"));
    const seen: string[] = [];
    for (let n = 0; shunter.busy && n < 1e4; n++) {
      shunter.tick(0.01);
      const { wagons } = shunter.pose();
      expect(wagons.length).toBeLessThanOrEqual(1);
      if (wagons[0] && wagons[0].key !== seen.at(-1)) seen.push(wagons[0].key);
    }
    expect(seen).toEqual(["mail", "ping"]);
  });
});

describe("any yard, any move", () => {
  // The same moves every run.
  const dice = (seed: number) => () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32;
  const places = [0, 1, 3, 4].flatMap((p) => [0, 1, 2].map((s) => slot(p, s))).concat([0, 1, 2].map(stub));

  // A test to a seed: each has the timeout to itself, and a failure names its seed.
  const seeds = Array.from({ length: 25 }, (_, i) => i + 1);

  test.each(seeds)("the shunter keeps clear of every wagon, and every wagon ends where the state has it (seed %i)", (seed) => {
    const random = dice(seed);
    const pick = <T>(of: T[]): T => of[Math.floor(random() * of.length)]!;
    const free = [...places];
    const take = () => free.splice(Math.floor(random() * free.length), 1)[0]!;
    const yard = new Yard(Object.fromEntries(Array.from({ length: 7 }, (_, i) => [`w${i}`, take()])));
    for (let move = 0; move < 12 && yard.state.size > 0; move++) {
      // One, two or three orders at a time: the later ones wait.
      for (let n = 1 + Math.floor(random() * 3); n > 0 && yard.state.size > 0; n--) {
        const key = pick([...yard.state.keys()]);
        const from = yard.state.get(key)!;
        const to = random() < 0.15 ? undefined : take();
        free.push(from);
        expect(yard.move({ [key]: to })).toEqual([]);
      }
      yard.clear();
      for (const [key, stop] of yard.state) expect(yard.seen.get(key), key).toMatchObject(stop.at);
      expect(yard.seen.size).toBe(yard.state.size);
    }
  });
});

describe("a shunter on a placed track", () => {
  // Three platforms: one at the top, two 24 below it with a loop between (a
  // half circle to the right, back along x, down, and a turn into two's
  // entry), three a pitch on from two. The headshunt is before one.
  const middles = [{ x: 0, z: 12 }, { x: 0, z: 36 }, { x: 12, z: 36 }];
  const path = through(middles, HEADSHUNT);
  const end = path.at(-1)!;
  // A wagon's place at a platform: the first at the front.
  const slot = (platform: number, s: number): Stop => {
    const { x, z } = middles[platform]!;
    return { at: { x: x + SLOT_PITCH - s * SLOT_PITCH, z }, line: z, end: end.x, head: path[0]!.x, path };
  };
  const park: Stop = { at: { x: -10, z: 12 }, line: 12, end: end.x, head: path[0]!.x, path };
  // How far a point is from a line of points.
  const off = (p: Point, of: Point[] = path) =>
    Math.min(
      ...of.slice(1).map((b, i) => {
        const a = of[i]!;
        const t = Math.min(1, Math.max(0, ((p.x - a.x) * (b.x - a.x) + (p.z - a.z) * (b.z - a.z)) / ((b.x - a.x) ** 2 + (b.z - a.z) ** 2)));
        return Math.hypot(p.x - (a.x + (b.x - a.x) * t), p.z - (a.z + (b.z - a.z) * t));
      }),
    );
  // The track's rail runs on past its buffer, out of the picture.
  const rail = [...path, { x: end.x + RUN_OUT + COUPLING + 1, z: end.z }];

  // What one order does, tick by tick: the engine and the wagons' poses, and which leg.
  interface Seen {
    engine: Pose;
    wagons: Pose[];
    leg: Leg | undefined;
  }
  const drive = (wagons: Haul[], each?: (seen: Seen) => void, home: Stop = park) => {
    const shunter = new Shunter(home, shunting);
    shunter.stand(new Map(wagons.map((h) => [h.key, h.from.at])));
    shunter.take({ key: "order", wagons, speed: 1, close: [] });
    const legs: Leg[] = [];
    const pulling: Seen[] = [];
    for (let n = 0; shunter.busy; n++) {
      shunter.tick(0.01);
      const { engine, wagons: at, leg } = shunter.pose();
      const seen = { engine, wagons: at.map((w) => w.pose), leg };
      if (leg && leg !== legs.at(-1)) legs.push(leg);
      if (leg === "pull") pulling.push(seen);
      each?.(seen);
      if (n > 1e5) throw new Error("the shunter never came home");
    }
    return { legs, pulling };
  };
  // Ten points of a pull, from its first sample to its last.
  const tenth = <T>(of: T[]): T[] => Array.from({ length: 10 }, (_, k) => of[Math.round((k * (of.length - 1)) / 9)]!);
  // Everything stays on the rail, and the engine never swings round at a turn.
  const onRail = (rails: Point[]) => {
    let angle: number | undefined;
    return ({ engine, wagons }: Seen) => {
      for (const p of [engine, ...wagons]) expect(off(p, rails), JSON.stringify(p)).toBeLessThan(0.01);
      if (angle !== undefined) expect(Math.abs(engine.angle - angle)).toBeLessThan(0.5);
      angle = engine.angle;
    };
  };

  test("a place along the track is a length of its path, and the stop at one is where the path is", () => {
    const stop = slot(0, 0);
    for (const c of [-3, 0, 5, 30, measure(path), measure(path) + 4]) expect(coord(moved(stop, c))).toBeCloseTo(c, 6);
    expect(moved(stop, 7).path).toBe(path);
    // Not by x: round the loop the way turns back along it.
    expect(coord(slot(1, 0)) - coord(slot(0, 0))).toBeGreaterThan(50);
    expect(slot(1, 0).at.x).toBe(slot(0, 0).at.x);
    // Off a path it is x on the stop's own line.
    expect(coord(main(7))).toBe(7);
    expect(moved(main(7), 12)).toEqual(main(12));
  });

  test("the place before a wagon is a coupling on along the path, by length and not by chord, whatever stands", () => {
    const stop = { ...slot(0, 0), at: { x: 5, z: 12 } };
    for (const way of [1, -1] as const) {
      const place = ahead(stop, way, [stop.at, { x: 5 + way * COUPLING, z: 12 }]);
      expect(place.path).toBe(path);
      expect(coord(place) - coord(stop)).toBeCloseTo(way * COUPLING, 6);
      expect(off(place.at)).toBeLessThan(1e-6);
    }
    // From the end of the piece into the turn, a coupling of arc is the chord a turn's radius gives, a little less.
    const into = ahead({ ...stop, at: { x: 6, z: 12 } }, 1, []).at;
    expect(Math.hypot(into.x - 6, into.z - 12)).toBeCloseTo(2 * TURN_RADIUS * Math.sin(COUPLING / (2 * TURN_RADIUS)), 2);
    expect(COUPLING - Math.hypot(into.x - 6, into.z - 12)).toBeGreaterThan(0.04);
  });

  test("round the loop to the next platform, the engine is a coupling ahead of the wagon by length, all along the rail", () => {
    const { legs, pulling } = drive([{ key: "w", from: slot(0, 0), to: slot(1, 0) }], (seen) => onRail(path)(seen));
    expect(legs).toEqual(["fetch", "pull", "release", "return"]);
    expect(pulling.length).toBeGreaterThan(50);
    for (const { engine, wagons } of tenth(pulling)) expect(Math.abs(station(path, engine) - station(path, wagons[0]!) - COUPLING)).toBeLessThan(0.01);
    // It faces back along x on the loop's leftward stretch, and the wagon with it.
    expect(Math.min(...pulling.map((p) => p.engine.angle))).toBeLessThan(-3);
    expect(Math.min(...pulling.map((p) => p.wagons[0]!.angle))).toBeLessThan(-3);
  });

  test("back round the loop it is the same way round: the engine before the wagon, towards where it goes", () => {
    const { legs, pulling } = drive([{ key: "w", from: slot(1, 0), to: slot(0, 0) }], onRail(path));
    expect(legs).toEqual(["fetch", "pull", "release", "return"]);
    for (const { engine, wagons } of tenth(pulling)) expect(Math.abs(station(path, wagons[0]!) - station(path, engine) - COUPLING)).toBeLessThan(0.01);
  });

  test("a consist is coupled all the way round: the wagons a coupling apart, the engine before the first", () => {
    const keys = ["a", "b"];
    const { pulling } = drive(keys.map((key, i) => ({ key, from: slot(0, i), to: slot(1, i) })), onRail(path));
    expect(pulling.length).toBeGreaterThan(50);
    // From the left, as the shunter has them: the first is the last of the consist, the last the one in front.
    for (const { engine, wagons } of tenth(pulling)) {
      const [rear, front] = wagons.map((w) => station(path, w));
      expect(Math.abs(station(path, engine) - front! - COUPLING)).toBeLessThan(0.01);
      expect(Math.abs(front! - rear! - COUPLING)).toBeLessThan(0.01);
    }
  });

  test("out past the buffer from the top of the track: through the loop and on past the path's end along its last segment", () => {
    let far = 0;
    const { legs, pulling } = drive([{ key: "w", from: slot(0, 0) }], (seen) => {
      onRail(rail)(seen);
      far = Math.max(far, ...seen.wagons.map((w) => w.x));
    });
    expect(legs).toEqual(["fetch", "pull", "release", "return"]);
    // The last of the pull a tick sees is a hair short of its end: the way eases in.
    expect(far).toBeCloseTo(end.x + RUN_OUT, 1);
    const last = pulling.at(-1)!;
    expect(last.wagons[0]!.z).toBeCloseTo(end.z, 6);
    expect(last.engine.x - last.wagons[0]!.x).toBeCloseTo(COUPLING, 2);
    for (const { engine, wagons } of tenth(pulling)) expect(Math.abs(station(rail, engine) - station(rail, wagons[0]!) - COUPLING)).toBeLessThan(0.01);
  });

  test("any moves on the track: on the rail all the way, a coupling ahead on every pull, every order let go of and the shunter home", () => {
    const dice = (seed: number) => () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32;
    for (let seed = 1; seed <= 3; seed++) {
      const random = dice(seed);
      const places = [0, 1, 2].flatMap((p) => [0, 1, 2].map((s) => slot(p, s)));
      const state = new Map<string, Stop>();
      for (const key of ["a", "b", "c"]) state.set(key, places.splice(Math.floor(random() * places.length), 1)[0]!);
      const shunter = new Shunter(park, shunting);
      const told = () => shunter.stand(new Map([...state].map(([key, stop]) => [key, stop.at])));
      told();
      const check = onRail(rail);
      const pulls: Seen[] = [];
      const released: string[] = [];
      const moves: string[] = [];
      for (let move = 0; move < 5; move++) {
        const key = [...state.keys()][Math.floor(random() * state.size)]!;
        const from = state.get(key)!;
        const to = places.splice(Math.floor(random() * places.length), 1)[0]!;
        places.push(from);
        state.set(key, to);
        told();
        shunter.take({ key: `${key}${move}`, wagons: [{ key, from, to }], speed: 1, close: [] });
        moves.push(`${key}${move}`);
        for (let n = 0; shunter.busy; n++) {
          released.push(...shunter.tick(0.01).map((o) => o.key));
          const { engine, wagons, leg } = shunter.pose();
          const seen = { engine, wagons: wagons.map((w) => w.pose), leg };
          check(seen);
          if (leg === "pull") pulls.push(seen);
          if (n > 1e5) throw new Error("the shunter never came home");
        }
        expect(shunter.at).toEqual(park);
      }
      expect(released).toEqual(moves);
      expect(pulls.length).toBeGreaterThan(0);
      for (const { engine, wagons } of pulls) expect(Math.abs(Math.abs(station(rail, engine) - station(rail, wagons[0]!)) - COUPLING)).toBeLessThan(0.01);
    }
  });

  describe("into the bays of a platform and out again", () => {
    // Three platforms level in a row, 48 apart: one with its rail alone, two
    // with three bays, three with two. A wagon in a bay has the track's path
    // with that bay in place of the platform's piece.
    const line = 12;
    const centres = [{ x: 0, z: line }, { x: 48, z: line }, { x: 96, z: line }];
    const wide = [1, 3, 2];
    const reach = wide.map(half);
    const laid = through(centres, HEADSHUNT, reach);
    const pieces = centres.map((c, i): [Point, Point] => [{ x: c.x - reach[i]!, z: line }, { x: c.x + reach[i]!, z: line }]);
    // The path through each bay of a platform, by bay: the track's own for the rail.
    const paths = (platform: number) => [laid, ...bays(centres[platform]!, wide[platform]!).map((lane) => bayed(laid, pieces[platform]!, lane))];
    const wayOf = [paths(0), paths(1), paths(2)];
    const front = (platform: number, bay: number): Stop => ({ at: { x: centres[platform]!.x + SLOT_PITCH, z: line - bay * GRID }, line, end: laid.at(-1)!.x, head: laid[0]!.x, path: wayOf[platform]![bay]! });
    const home: Stop = { at: { x: laid[0]!.x + 2, z: line }, line, end: laid.at(-1)!.x, head: laid[0]!.x, path: laid };
    // All the ways any of it could keep to: everything stays on one of them.
    const every = [...wayOf[1]!, ...wayOf[2]!];
    // The engine is never swung round. A turnout shifts a bay 1:2, so half way along it the heading is 45 degrees,
    // in the three units of the first; at the speed of a move, a second for any way, that is several tenths of a
    // radian between two ticks of 0.01 s, and never as much as 45 degrees.
    const stays = (rails: Point[][]) => {
      let angle: number | undefined;
      return ({ engine, wagons }: Seen) => {
        for (const p of [engine, ...wagons]) expect(Math.min(...rails.map((r) => off(p, r))), JSON.stringify(p)).toBeLessThan(0.01);
        if (angle !== undefined) expect(Math.abs(engine.angle - angle)).toBeLessThan(Math.PI / 4);
        angle = engine.angle;
      };
    };

    test("into a bay from the platform before, over its turnout: the engine is a coupling ahead by length all the way, on the bay's path", () => {
      for (const bay of [1, 2]) {
        const to = front(1, bay);
        const { legs, pulling } = drive([{ key: "w", from: front(0, 0), to }], stays([to.path!]), home);
        expect(legs, `bay ${bay}`).toEqual(["fetch", "pull", "release", "return"]);
        expect(pulling.length).toBeGreaterThan(20);
        for (const { engine, wagons } of tenth(pulling)) expect(Math.abs(station(to.path!, engine) - station(to.path!, wagons[0]!) - COUPLING), `bay ${bay}`).toBeLessThan(0.01);
        // It left the rail for the bay: the wagon was off the rail by the last of its pull, and on the rail at its first.
        expect(Math.abs(pulling.at(-1)!.wagons[0]!.z - (line - bay * GRID))).toBeLessThan(0.3);
        expect(pulling[0]!.wagons[0]!.z).toBeCloseTo(line, 6);
      }
    });

    test("out of a bay to the platform after, over the turnout that rejoins the rail, the same", () => {
      for (const bay of [1, 2]) {
        const from = front(1, bay);
        // The wagon and the shunter that pulls it keep to the bay's path; the shunter alone goes home along the rail, which is straight.
        const { legs, pulling } = drive([{ key: "w", from, to: front(2, 0) }], stays([from.path!, laid]), home);
        expect(legs, `bay ${bay}`).toEqual(["fetch", "pull", "release", "return"]);
        for (const { engine, wagons } of tenth(pulling)) expect(Math.abs(station(from.path!, engine) - station(from.path!, wagons[0]!) - COUPLING), `bay ${bay}`).toBeLessThan(0.01);
        expect(pulling[0]!.wagons[0]!.z).toBeCloseTo(line - bay * GRID, 6);
        expect(Math.abs(pulling.at(-1)!.wagons[0]!.z - line)).toBeLessThan(0.3);
      }
    });

    test("out past the buffer from a bay: along its path to the track's end, and on along the last segment", () => {
      const from = front(1, 2);
      const track = [...from.path!, { x: laid.at(-1)!.x + RUN_OUT + COUPLING + 1, z: line }];
      let far = 0;
      const { legs } = drive([{ key: "w", from }], (seen) => {
        stays([track])(seen);
        far = Math.max(far, ...seen.wagons.map((w) => w.x));
      }, home);
      expect(legs).toEqual(["fetch", "pull", "release", "return"]);
      expect(far).toBeCloseTo(laid.at(-1)!.x + RUN_OUT, 1);
    });

    test("from a bay of one platform to a bay of the next: back along its own to where they part, and on, on the rails all the way, and every order let go of", () => {
      const [from, to] = [front(1, 1), front(2, 1)];
      const { legs, pulling } = drive([{ key: "w", from, to }], stays([...every, laid]), home);
      expect(legs).toEqual(["fetch", "pull", "release", "return"]);
      expect(pulling.length).toBeGreaterThan(20);
      // The wagon ends in the bay it was sent to.
      const last = pulling.at(-1)!.wagons[0]!;
      expect(Math.abs(last.x - to.at.x)).toBeLessThan(0.5);
      expect(Math.abs(last.z - to.at.z)).toBeLessThan(0.5);
      // It went back past the first platform's bay before it went on: the way is a back-and-forth, which the coupling by length does not hold to.
      expect(Math.min(...pulling.map((p) => p.wagons[0]!.x))).toBeLessThan(from.at.x - 10);
    });

    test("any moves among the bays: on the rails all the way, every order let go of and the shunter home", () => {
      const dice = (seed: number) => () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32;
      const places = [0, 1, 2].flatMap((platform) => wayOf[platform]!.flatMap((_, bay) => [front(platform, bay)]));
      const outward = [...every, laid];
      for (let seed = 1; seed <= 3; seed++) {
        const random = dice(seed);
        const free = [...places];
        const state = new Map<string, Stop>();
        for (const key of ["a", "b"]) state.set(key, free.splice(Math.floor(random() * free.length), 1)[0]!);
        const shunter = new Shunter(home, shunting);
        const told = () => shunter.stand(new Map([...state].map(([key, stop]) => [key, stop.at])));
        told();
        const check = stays(outward);
        const released: string[] = [];
        const moves: string[] = [];
        for (let move = 0; move < 4; move++) {
          const key = [...state.keys()][Math.floor(random() * state.size)]!;
          const from = state.get(key)!;
          const to = free.splice(Math.floor(random() * free.length), 1)[0]!;
          free.push(from);
          state.set(key, to);
          told();
          shunter.take({ key: `${key}${move}`, wagons: [{ key, from, to }], speed: 1, close: [] });
          moves.push(`${key}${move}`);
          for (let n = 0; shunter.busy; n++) {
            released.push(...shunter.tick(0.01).map((o) => o.key));
            const { engine, wagons, leg } = shunter.pose();
            check({ engine, wagons: wagons.map((w) => w.pose), leg });
            if (n > 1e5) throw new Error("the shunter never came home");
          }
          expect(shunter.at).toEqual(home);
        }
        expect(released).toEqual(moves);
      }
    });
  });
});
