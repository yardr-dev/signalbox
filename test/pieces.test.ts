import { describe, expect, test } from "vitest";
import { PLATFORM_LENGTH, STAGE_PITCH, type Point } from "../src/layout";
import { along, heading, measure } from "../src/motion";
import { bayed, BAY_RUN, bays, curve, entryOf, fits, GRID, half, join, need, PIECE, snap, stretches, through, TURN_RADIUS } from "../src/pieces";

const r = TURN_RADIUS;
const quarter = (Math.PI / 2) * r;
const at = (x: number, z: number): Point => ({ x, z });
const here = at(0, 0);

// What a join is made of, written out from the rule and not from the code: a
// straight between two points, or a quarter of the circle about a centre
// between two points of it. An S from e to n: a turn at e round
// (e.x, e.z + s*r), a straight along z, a turn round (e.x + 2r, n.z - s*r), a
// straight to n, s being the way n lies across the track, 1 or -1. A loop: a
// half circle round the same first centre, a straight left to above n, a turn
// round (n.x, e.z + 3s*r), a straight along z, and a turn round
// (n.x, n.z - s*r) into n.
interface Line {
  line: [Point, Point];
}
interface Arc {
  turn: Point;
  from: Point;
  to: Point;
}
type Piece = Line | Arc;
const line = (a: Point, b: Point): Line => ({ line: [a, b] });
const arc = (turn: Point, from: Point, to: Point): Arc => ({ turn, from, to });
function pieces(e: Point, n: Point): Piece[] {
  const s = Math.sign(n.z - e.z);
  if (n.x - e.x >= 2 * r) {
    return [
      arc(at(e.x, e.z + s * r), e, at(e.x + r, e.z + s * r)),
      line(at(e.x + r, e.z + s * r), at(e.x + r, n.z - s * r)),
      arc(at(e.x + 2 * r, n.z - s * r), at(e.x + r, n.z - s * r), at(e.x + 2 * r, n.z)),
      line(at(e.x + 2 * r, n.z), n),
    ];
  }
  return [
    arc(at(e.x, e.z + s * r), e, at(e.x + r, e.z + s * r)),
    arc(at(e.x, e.z + s * r), at(e.x + r, e.z + s * r), at(e.x, e.z + 2 * s * r)),
    line(at(e.x, e.z + 2 * s * r), at(n.x, e.z + 2 * s * r)),
    arc(at(n.x, e.z + 3 * s * r), at(n.x, e.z + 2 * s * r), at(n.x - r, e.z + 3 * s * r)),
    line(at(n.x - r, e.z + 3 * s * r), at(n.x - r, n.z - s * r)),
    arc(at(n.x, n.z - s * r), at(n.x - r, n.z - s * r), n),
  ];
}

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);

// How far a point is from a piece: from the segment; from the quarter of the
// circle, which is how far its radius is off r while it is between the two
// radii, else its distance to the nearer end.
function apart(p: Point, piece: Piece): number {
  if ("line" in piece) {
    const [a, b] = piece.line;
    const length = (b.x - a.x) ** 2 + (b.z - a.z) ** 2;
    const t = length === 0 ? 0 : Math.min(1, Math.max(0, ((p.x - a.x) * (b.x - a.x) + (p.z - a.z) * (b.z - a.z)) / length));
    return dist(p, at(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t));
  }
  const side = (to: Point) => (p.x - piece.turn.x) * (to.x - piece.turn.x) + (p.z - piece.turn.z) * (to.z - piece.turn.z);
  if (side(piece.from) >= 0 && side(piece.to) >= 0) return Math.abs(dist(p, piece.turn) - r);
  return Math.min(dist(p, piece.from), dist(p, piece.to));
}
const nearest = (p: Point, all: Piece[]) => Math.min(...all.map((piece) => apart(p, piece)));

// The offsets the rule is read at: the entry dz below and dx to the right of
// an exit at the origin. Some with nothing between the turns, some with a
// straight, some up the page.
const S = [
  { dz: 9, dx: 9 },
  { dz: -9, dx: 9 },
  { dz: 12, dx: 15 },
  { dz: -21, dx: 12 },
  { dz: 9, dx: 30 },
];
const LOOPS = [
  { dz: 18, dx: 0 },
  { dz: -18, dx: 0 },
  { dz: 18, dx: -12 },
  { dz: 24, dx: -7.5 },
  { dz: -30, dx: -1.5 },
];
const BOTH = [...S, ...LOOPS];
// A shift, from one across for two along: the entry is under two turns across,
// twice as far ahead as across or more. Up the page too, and some that go far.
const SHIFTS = [
  { dz: 1.5, dx: 3 },
  { dz: -1.5, dx: 3 },
  { dz: 4.5, dx: 9 },
  { dz: -7.5, dx: 15 },
  { dz: 3, dx: 30 },
];
// Every join but the straight: what a way of turns is checked over.
const ANY = [...BOTH, ...SHIFTS];

describe("the grid and the pieces", () => {
  test("a turn's radius is three grid steps and a platform's half piece four, so their ends and centres fall on the grid", () => {
    expect(GRID).toBe(1.5);
    expect(TURN_RADIUS).toBe(3 * GRID);
    expect(PIECE).toBe(4 * GRID);
  });

  test("a platform's piece is half its pitch either side of its middle, and holds the slab", () => {
    // layout.ts takes its pitch from this file's piece: the two cannot drift.
    expect(2 * PIECE).toBe(STAGE_PITCH);
    expect(PLATFORM_LENGTH).toBeLessThan(2 * PIECE);
  });

  test("a bay's turnout runs two steps of the grid, so a piece with bays reaches 6, 9, 12 or 15 either side of its middle, on the grid, and one with a bay is the piece it was", () => {
    expect(BAY_RUN).toBe(2 * GRID);
    expect([1, 2, 3, 4].map(half)).toEqual([6, 9, 12, 15]);
    expect(half(1)).toBe(PIECE);
    for (const n of [1, 2, 3, 4, 5, 8]) expect(half(n) % GRID, `${n}`).toBe(0);
    // No bay is still the rail the platform stands on.
    expect(half(0)).toBe(PIECE);
  });
});

describe("snap", () => {
  test("is the nearest grid point, in both directions", () => {
    // Either side of the half step, 0.75: 0.7 is nearer 0, 0.8 nearer 1.5.
    expect(snap(at(0.7, 0.8))).toEqual(at(0, 1.5));
    expect(snap(at(0.74, -0.74))).toEqual(at(0, 0));
    expect(snap(at(-2.3, 20.2))).toEqual(at(-3, 19.5));
    expect(snap(at(100.1, -49.4))).toEqual(at(100.5, -49.5));
  });

  test("leaves a grid point where it is, and never gives -0", () => {
    for (const x of [-12, -1.5, 0, 1.5, 6, 37.5]) expect(snap(at(x, x))).toEqual(at(x, x));
    expect(snap(at(-0.2, -0.1))).toEqual(at(0, 0));
  });

  test("gives a point of the grid, however far from it", () => {
    for (const p of [at(3.3, 4.4), at(-7.7, 0.1), at(1e3 + 0.3, -1e3 - 0.3)]) {
      const s = snap(p);
      expect(s.x / GRID).toBe(Math.round(s.x / GRID));
      expect(s.z / GRID).toBe(Math.round(s.z / GRID));
      expect(Math.abs(s.x - p.x)).toBeLessThanOrEqual(GRID / 2);
      expect(Math.abs(s.z - p.z)).toBeLessThanOrEqual(GRID / 2);
    }
  });
});

describe("which offsets the pieces can join", () => {
  test("level and not behind is a straight; under two turns across and twice as far ahead a shift; far enough across and ahead an S; far enough across and not ahead a loop; no other offset", () => {
    // The rule in its own words, read at every grid offset within eighteen
    // steps either way.
    const joins = (dz: number, dx: number) => {
      const across = Math.abs(dz);
      if (dz === 0) return dx >= 0;
      return (across < 2 * r && dx >= 2 * across) || (across >= 2 * r && dx >= 2 * r) || (across >= 4 * r && dx <= 0);
    };
    for (let dz = -18 * GRID; dz <= 18 * GRID; dz += GRID) {
      for (let dx = -18 * GRID; dx <= 18 * GRID; dx += GRID) {
        const n = at(dx, dz);
        expect(fits(here, n), `${dx},${dz}`).toBe(joins(dz, dx));
        expect(join(here, n) !== undefined, `${dx},${dz}`).toBe(joins(dz, dx));
      }
    }
  });

  test("refuses a shift with less than twice its width ahead, an S with less than two turns ahead, and a loop with less than four turns across", () => {
    // 6 across takes 12 ahead as a shift, and is under two turns for an S.
    expect(join(here, at(9, 6))).toBeUndefined();
    expect(join(here, at(6, 9))).toBeUndefined();
    expect(join(here, at(0, 12))).toBeUndefined();
    // Straight below at two turns is no S, nothing lies ahead of it, and no loop yet.
    expect(join(here, at(0, 9))).toBeUndefined();
    // Level but behind, and a step off level with less than two steps ahead of it, or none.
    expect(join(here, at(-1.5, 0))).toBeUndefined();
    expect(join(here, at(1.5, 1.5))).toBeUndefined();
    expect(join(here, at(0, 1.5))).toBeUndefined();
    for (const n of [at(9, 6), at(6, 9), at(0, 12), at(0, 9), at(-1.5, 0), at(1.5, 1.5), at(0, 1.5)]) expect(fits(here, n)).toBe(false);
  });

  test("a shift takes twice its width ahead: 3 for a step across, 9 for 4.5, and from 9 across an S, which takes 9 ahead", () => {
    // Just short and just enough, then where the S begins and a loop.
    for (const [n, joined] of [[at(2, 1.5), false], [at(3, 1.5), true], [at(8, 4.5), false], [at(9, 4.5), true], [at(9, 9), true], [at(0, 18), true]] as const) {
      expect(fits(here, n), `${n.x},${n.z}`).toBe(joined);
      expect(join(here, n) !== undefined, `${n.x},${n.z}`).toBe(joined);
    }
    // Up the page the same, and the last shift, 7.5 across, is the longest: 15 ahead.
    expect(fits(here, at(3, -1.5))).toBe(true);
    expect(fits(here, at(2.9, -1.5))).toBe(false);
    expect(fits(here, at(15, 7.5))).toBe(true);
    expect(fits(here, at(13.5, 7.5))).toBe(false);
  });

  test("need is the least that an entry ahead of the exit lies from it across a given offset: the rule's own edge", () => {
    expect([0, 1.5, 4.5, 9].map(need)).toEqual([0, 3, 9, 9]);
    // Either way across, the shifts' widest, and the S that is no wider for being further across.
    expect([-1.5, -4.5, 7.5, 12, 18, -27].map(need)).toEqual([3, 9, 15, 9, 9, 9]);
    // Where need says a join is there, and a step short of it none is: at every offset across within eighteen steps.
    for (let dz = -18 * GRID; dz <= 18 * GRID; dz += GRID) {
      expect(fits(here, at(need(dz), dz)), `${dz}`).toBe(true);
      expect(fits(here, at(need(dz) - GRID, dz)), `${dz}`).toBe(false);
    }
  });

  test("a place that is no number joins nothing", () => {
    expect(join(here, at(NaN, 0))).toBeUndefined();
    expect(join(here, at(12, NaN))).toBeUndefined();
    expect(fits(here, at(NaN, NaN))).toBe(false);
  });

  test("the offset is from where the exit stands, not from the origin", () => {
    const e = at(-7.5, 30);
    expect(join(e, at(-7.5 + 9, 30 + 9))).toBeDefined();
    expect(join(e, at(-7.5 + 9, 30 + 6))).toBeUndefined();
  });
});

describe("a join", () => {
  test("level is a straight from one end to the other", () => {
    expect(join(at(6, 12), at(18, 12))).toEqual([at(6, 12), at(18, 12)]);
    expect(join(at(6, 12), at(60, 12))).toEqual([at(6, 12), at(60, 12)]);
  });

  test("an exit that is the entry is that one point, as a row of pieces end to end has", () => {
    expect(join(at(6, 12), at(6, 12))).toEqual([at(6, 12)]);
  });

  test("nine below and nine ahead is an S of two turns and no straight", () => {
    const way = join(here, at(9, 9))!;
    expect(way[0]).toEqual(here);
    expect(way.at(-1)).toEqual(at(9, 9));
    // Where the two turns meet, heading along z.
    expect(way).toContainEqual(at(4.5, 4.5));
    expect(measure(way)).toBeCloseTo(2 * quarter, 2);
    expect(stretches(way).map((s) => s.turn)).toEqual([true]);
  });

  test("the S up the page is the S down it, turned over", () => {
    const down = join(here, at(21, 12))!;
    const up = join(here, at(21, -12))!;
    expect(up).toHaveLength(down.length);
    up.forEach((p, i) => {
      expect(p.x).toBeCloseTo(down[i]!.x, 12);
      expect(p.z).toBeCloseTo(-down[i]!.z, 12);
    });
  });

  test("straight below at eighteen is a loop of four turns", () => {
    const way = join(here, at(0, 18))!;
    expect(way[0]).toEqual(here);
    expect(way.at(-1)).toEqual(at(0, 18));
    // Out and round to the right, back across to the left, down and in.
    for (const p of [at(4.5, 4.5), at(0, 9), at(-4.5, 13.5)]) expect(way).toContainEqual(p);
    expect(measure(way)).toBeCloseTo(4 * quarter, 2);
  });

  test("a shift is one sampled S-curve from the exit to the entry: the siding's points, flat at both ends", () => {
    const n = at(3, 1.5);
    const way = join(here, n)!;
    expect(way[0]).toEqual(here);
    expect(way.at(-1)).toEqual(n);
    // The curve of the points, sampled as a turn is: every 0.05 or finer, so its rails are swept along these points.
    expect(way).toEqual(curve(here, n, 0.05));
    // Its middle is the middle of the shift, and it lies between the exit and the entry, going ahead and across all the way.
    const middle = way[(way.length - 1) / 2]!;
    expect(middle.x).toBeCloseTo(1.5, 12);
    expect(middle.z).toBeCloseTo(0.75, 12);
    for (let i = 1; i < way.length; i++) {
      expect(way[i]!.x, `${i}`).toBeGreaterThan(way[i - 1]!.x);
      expect(way[i]!.z, `${i}`).toBeGreaterThan(way[i - 1]!.z);
    }
    // It is one turn, with no straight.
    expect(stretches(way).map((s) => s.turn)).toEqual([true]);
  });

  test("a shift is steeper the shorter it is for its width, 45 degrees half way at the least, and the one up the page is the one down it, turned over", () => {
    for (const { dz, dx } of SHIFTS) {
      const way = join(here, at(dx, dz))!;
      const legs = way.slice(1).map((p, i) => Math.abs(heading(way[i]!, p)));
      // The slope of the S's middle is twice the shift over the run, and it is the steepest.
      expect(Math.tan(Math.max(...legs)), `${dx},${dz}`).toBeCloseTo((2 * Math.abs(dz)) / dx, 2);
      expect(Math.max(...legs), `${dx},${dz}`).toBeLessThanOrEqual(Math.PI / 4 + 1e-9);
      const mirror = join(here, at(dx, -dz))!;
      mirror.forEach((p, i) => {
        expect(p.x).toBeCloseTo(way[i]!.x, 12);
        expect(p.z).toBeCloseTo(-way[i]!.z, 12);
      });
    }
  });

  test("each is as long as its pieces", () => {
    for (const { dz, dx } of S) {
      const length = 2 * quarter + (Math.abs(dz) - 2 * r) + (dx - 2 * r);
      expect(measure(join(here, at(dx, dz))!), `S ${dx},${dz}`).toBeCloseTo(length, 2);
    }
    for (const { dz, dx } of LOOPS) {
      const length = 4 * quarter - dx + (Math.abs(dz) - 4 * r);
      expect(measure(join(here, at(dx, dz))!), `loop ${dx},${dz}`).toBeCloseTo(length, 2);
    }
  });

  test("every point is within 0.01 of a straight of the rule or a circle of radius 4.5 about a grid point", () => {
    for (const { dz, dx } of BOTH) {
      const n = at(dx, dz);
      const all = pieces(here, n);
      for (const p of join(here, n)!) expect(nearest(p, all), `${dx},${dz}`).toBeLessThan(0.01);
      // The circles are the grid's: their centres stand on grid points.
      for (const piece of all) if ("turn" in piece) expect(snap(piece.turn)).toEqual(piece.turn);
    }
  });

  test("it meets the pieces in order, and each turn's ends are in it", () => {
    for (const { dz, dx } of BOTH) {
      const n = at(dx, dz);
      const way = join(here, n)!;
      const all = pieces(here, n);
      // The last piece each point is on: none before it has a later one.
      const on = way.map((p) => all.map((piece) => apart(p, piece) < 1e-9).lastIndexOf(true));
      expect(on.every((k) => k >= 0), `${dx},${dz}`).toBe(true);
      expect(on, `${dx},${dz}`).toEqual([...on].sort((a, b) => a - b));
      expect(on.at(-1), `${dx},${dz}`).toBe(all.length - 1);
      for (const piece of all) if ("turn" in piece) for (const end of [piece.from, piece.to]) expect(way, `${dx},${dz}`).toContainEqual(end);
    }
  });

  test("a turn is sampled every 0.25 of arc or finer, and no point comes twice", () => {
    for (const { dz, dx } of ANY) {
      const way = join(here, at(dx, dz))!;
      for (let i = 1; i < way.length; i++) expect(way[i]!.x !== way[i - 1]!.x || way[i]!.z !== way[i - 1]!.z, `${dx},${dz} at ${i}`).toBe(true);
      // A chord is no longer than its arc: the turns are the segments of the
      // way that lie across both axes.
      const turns = stretches(way).filter((s) => s.turn);
      expect(turns.length).toBeGreaterThan(0);
      for (const { way: sampled } of turns) {
        for (let i = 1; i < sampled.length; i++) expect(dist(sampled[i]!, sampled[i - 1]!)).toBeLessThanOrEqual(0.25);
      }
    }
  });

  test("a turn's ends meet the straights with the same heading: no kink anywhere, and it leaves and enters along x", () => {
    // The most a sample of 0.25 of arc can turn by, at the circle's radius.
    const most = 0.25 / r;
    for (const { dz, dx } of ANY) {
      const way = join(here, at(dx, dz))!;
      const legs = way.slice(1).map((p, i) => heading(way[i]!, p));
      expect(Math.abs(legs[0]!), `${dx},${dz}`).toBeLessThan(most);
      expect(Math.abs(legs.at(-1)!), `${dx},${dz}`).toBeLessThan(most);
      for (let i = 1; i < legs.length; i++) {
        const change = Math.abs(((legs[i]! - legs[i - 1]! + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
        expect(change, `${dx},${dz} at ${i}`).toBeLessThanOrEqual(most);
      }
    }
  });

  test("its straights end on grid points where the exit and the entry stand on one", () => {
    for (const { dz, dx } of BOTH) {
      for (const { turn, way } of stretches(join(at(6, 7.5), at(6 + dx, 7.5 + dz))!)) {
        if (!turn) for (const p of way) expect(snap(p), `${dx},${dz}`).toEqual(p);
      }
    }
  });

  test("the points it gives are its own: the exit and the entry are not held, nor altered", () => {
    const e = at(0, 0);
    const n = at(9, 9);
    const way = join(e, n)!;
    expect(way[0]).not.toBe(e);
    expect(way.at(-1)).not.toBe(n);
    way[0]!.x = 99;
    expect(e).toEqual(at(0, 0));
  });
});

describe("a wagon along the pieces", () => {
  // The wagon runs its way as motion.ts's along has it: a fraction of its
  // length from the start. It stays on the pieces, and turns where they do.
  for (const [name, cases] of [
    ["an S", S],
    ["a loop", LOOPS],
  ] as const) {
    test(`along ${name} it stays within 0.01 of the pieces, and its heading is the same along each straight`, () => {
      for (const { dz, dx } of cases) {
        const n = at(dx, dz);
        const way = join(here, n)!;
        const all = pieces(here, n);
        const lines = all.filter((piece): piece is Line => "line" in piece);
        // The straight a point is well inside, not at its ends where a turn
        // begins: its place in the rule's list, or -1.
        const inside = (p: Point) => lines.findIndex((piece) => apart(p, piece) < 1e-9 && Math.min(dist(p, piece.line[0]), dist(p, piece.line[1])) > 1e-6);
        const poses = Array.from({ length: 101 }, (_, k) => along(way, k / 100));
        const where = poses.map(inside);
        poses.forEach((pose, k) => expect(nearest(pose, all), `${name} ${dx},${dz} at ${k}`).toBeLessThan(0.01));
        for (let k = 1; k < poses.length; k++) {
          if (where[k]! >= 0 && where[k] === where[k - 1]) expect(poses[k]!.angle, `${name} ${dx},${dz} at ${k}`).toBeCloseTo(poses[k - 1]!.angle, 12);
        }
        // It turns on the turns: the heading is not one throughout.
        const turning = poses.filter((_, k) => where[k]! < 0).map((pose) => pose.angle);
        expect(Math.max(...turning) - Math.min(...turning), `${name} ${dx},${dz}`).toBeGreaterThan(0.5);
        // And it starts at the exit and ends at the entry.
        expect(dist(poses[0]!, here)).toBeLessThan(1e-9);
        expect(dist(poses[100]!, n)).toBeLessThan(1e-9);
      }
    });
  }

  test("along a shift it starts at the exit, ends at the entry, runs level at both ends and steepest half way, and never goes back", () => {
    for (const { dz, dx } of SHIFTS) {
      const n = at(dx, dz);
      const way = join(here, n)!;
      const poses = Array.from({ length: 101 }, (_, k) => along(way, k / 100));
      expect(dist(poses[0]!, here)).toBeLessThan(1e-9);
      expect(dist(poses[100]!, n)).toBeLessThan(1e-9);
      // Heading as the rails are: the angle is up the page for a shift up it.
      const steep = poses.map((pose) => Math.abs(pose.angle));
      expect(steep[0], `${dx},${dz}`).toBeLessThan(0.05);
      expect(steep[100], `${dx},${dz}`).toBeLessThan(0.05);
      expect(Math.max(...steep), `${dx},${dz}`).toBeCloseTo(Math.atan((2 * Math.abs(dz)) / dx), 1);
      expect(steep.indexOf(Math.max(...steep)), `${dx},${dz}`).toBeGreaterThan(40);
      expect(steep.indexOf(Math.max(...steep)), `${dx},${dz}`).toBeLessThan(60);
      for (let k = 1; k < poses.length; k++) {
        expect(poses[k]!.x, `${dx},${dz} at ${k}`).toBeGreaterThan(poses[k - 1]!.x);
        expect(Math.sign(poses[k]!.z - poses[k - 1]!.z), `${dx},${dz} at ${k}`).toBe(Math.sign(dz));
      }
    }
  });
});

describe("the way through platforms", () => {
  test("platforms in a row, each at its place, are one straight from the headshunt to the last piece", () => {
    const way = through([at(0, 12), at(STAGE_PITCH, 12), at(2 * STAGE_PITCH, 12)], 6);
    expect(way).toEqual([at(-12, 12), at(-6, 12), at(6, 12), at(18, 12), at(30, 12)]);
    expect(stretches(way)).toEqual([{ turn: false, way: [at(-12, 12), at(30, 12)] }]);
  });

  test("it runs through the piece ends of each platform, each piece a straight, and a join between", () => {
    const middles = [at(0, 12), at(33, 21), at(21, 57)];
    const way = through(middles, 6);
    expect(way[0]).toEqual(at(-12, 12));
    for (const m of middles) {
      const entry = way.findIndex((p) => p.x === m.x - PIECE && p.z === m.z);
      expect(entry, `${m.x},${m.z}`).toBeGreaterThanOrEqual(0);
      expect(way[entry + 1]).toEqual(at(m.x + PIECE, m.z));
    }
    // The way from one's exit to the next's entry is the join of the two.
    const [a, b] = [at(PIECE, 12), at(33 - PIECE, 21)];
    const i = way.findIndex((p) => p.x === a.x && p.z === a.z);
    expect(way.slice(i, i + join(a, b)!.length)).toEqual(join(a, b));
  });

  test("a platform with bays has a piece as long as they make it, and the way runs from its entry to its exit, the headshunt as long before the first as ever", () => {
    // Three bays, 12 either side of the middle, and a platform of one bay, which has the half it was.
    expect(through([at(0, 12), at(36, 12)], 6, [half(3), PIECE])).toEqual([at(-18, 12), at(-12, 12), at(12, 12), at(30, 12), at(42, 12)]);
    // The join starts at the exit of the long piece, and ends at the entry of the one that follows it.
    const way = through([at(0, 12), at(36, 30)], 6, [half(2)]);
    expect(way.slice(0, 3)).toEqual([at(-15, 12), at(-9, 12), at(9, 12)]);
    expect(way.slice(2, 2 + join(at(9, 12), at(30, 30))!.length)).toEqual(join(at(9, 12), at(30, 30)));
    expect(way.at(-1)).toEqual(at(42, 30));
    // A half for no platform is PIECE: the way as it was.
    expect(through([at(0, 12), at(12, 12)], 6, [])).toEqual(through([at(0, 12), at(12, 12)], 6));
    expect(through([at(0, 12), at(12, 12)], 6, [PIECE, PIECE])).toEqual(through([at(0, 12), at(12, 12)], 6));
  });

  test("where the pieces cannot join two platforms one straight segment does, and nothing throws", () => {
    // Three off level, and one set behind the other.
    expect(through([at(0, 12), at(12, 15)], 6)).toEqual([at(-12, 12), at(-6, 12), at(6, 12), at(6, 15), at(18, 15)]);
    expect(through([at(30, 12), at(0, 12)], 6)).toEqual([at(18, 12), at(24, 12), at(36, 12), at(-6, 12), at(6, 12)]);
  });

  test("none is no way; one is the headshunt and its piece", () => {
    expect(through([], 6)).toEqual([]);
    expect(through([at(0, 12)], 6)).toEqual([at(-12, 12), at(-6, 12), at(6, 12)]);
  });

  test("the way is its own points, and the middles are not altered", () => {
    const given = [at(0, 12), at(33, 21)];
    const before = structuredClone(given);
    const way = through(given, 6);
    expect(given).toEqual(before);
    for (const p of way) for (const m of given) expect(p).not.toBe(m);
  });
});

describe("a platform's bays", () => {
  const rail = 12;
  const middle = at(30, rail);
  // How far a polyline is from the rail at an x: it runs one way along x, so each x has one point of it.
  const off = (way: Point[], x: number): number => {
    for (let i = 1; i < way.length; i++) {
      const [a, b] = [way[i - 1]!, way[i]!];
      if (x >= a.x && x <= b.x) return rail - (b.x === a.x ? a.z : a.z + ((b.z - a.z) * (x - a.x)) / (b.x - a.x));
    }
    return Number.NaN;
  };

  test("a platform of n bays has n - 1 polylines besides its own rail, none for one", () => {
    expect([0, 1].map((n) => bays(middle, n))).toEqual([[], []]);
    expect([2, 3, 4].map((n) => bays(middle, n).length)).toEqual([1, 2, 3]);
    // The first n - 1 of the polylines are the same whatever n is: a platform with another bay has the rest as they were.
    expect(bays(middle, 4).slice(0, 2)).toEqual(bays(middle, 3));
  });

  test("each is a turnout off the rail, a straight a step of the grid further out than the one before, and a turnout back on", () => {
    for (const n of [2, 3, 4]) {
      bays(middle, n).forEach((way, k) => {
        const i = k + 1;
        const z = rail - GRID * i;
        // Ends on the rail, a turnout's run for each bay before the straight, which spans the piece of one bay either side of the middle.
        expect(way[0], `${n} bays, bay ${i}`).toEqual(at(30 - PIECE - BAY_RUN * i, rail));
        expect(way.at(-1), `${n} bays, bay ${i}`).toEqual(at(30 + PIECE + BAY_RUN * i, rail));
        expect(way.filter((p) => p.z === z)).toEqual([at(30 - PIECE, z), at(30 + PIECE, z)]);
        for (const p of way) if (p.x > 30 - PIECE && p.x < 30 + PIECE) expect(p.z).toBe(z);
        // The turnouts are the S of the points (curve): the one in and the one out, sampled as it samples.
        const [on, off] = [curve(at(30 - PIECE - BAY_RUN * i, rail), at(30 - PIECE, z)), curve(at(30 + PIECE, z), at(30 + PIECE + BAY_RUN * i, rail))];
        expect(way).toEqual([...on, ...off]);
        // It runs one way along x, a point said once.
        way.slice(1).forEach((p, j) => expect(p.x).toBeGreaterThan(way[j]!.x));
      });
    }
  });

  test("a turnout shifts a bay one step and runs two: half way along it the bay is half way out, and it is flat where it leaves and where it arrives", () => {
    for (const [k, way] of bays(middle, 4).entries()) {
      const i = k + 1;
      const run = BAY_RUN * i;
      expect(off(way, 30 - PIECE - run / 2), `${i}`).toBeCloseTo((GRID * i) / 2, 9);
      expect(off(way, 30 + PIECE + run / 2), `${i}`).toBeCloseTo((GRID * i) / 2, 9);
      // Flat at both ends, as curve is: the first step off the rail is far less than a step of the way along.
      expect(off(way, 30 - PIECE - run + 0.1)).toBeLessThan(0.02 * i);
      expect(off(way, 30 - PIECE - 0.1)).toBeGreaterThan(GRID * i - 0.02 * i);
    }
  });

  test("they nest: where two run at one x the outer is further from the rail than the inner, and they never cross or meet", () => {
    const set = bays(middle, 4);
    for (let k = 1; k < set.length; k++) {
      const [inner, outer] = [set[k - 1]!, set[k]!];
      let x = inner[0]!.x;
      for (; x <= inner.at(-1)!.x; x += 0.01) {
        expect(off(outer, x), `bay ${k + 1} over bay ${k} at x = ${x}`).toBeGreaterThan(off(inner, x));
      }
      // Where wagons stand, on the straights, they are a step of the grid apart, 0.3 clear of a wagon's 1.2 each side.
      expect(off(outer, 30) - off(inner, 30)).toBeCloseTo(GRID, 9);
    }
    expect(GRID).toBeGreaterThan(1.2);
  });

  test("the same bays stand at another middle, moved", () => {
    const [here, there] = [bays(at(30, 12), 3), bays(at(-6, 40.5), 3)];
    here.forEach((way, k) => {
      expect(there[k]).toHaveLength(way.length);
      way.forEach((p, j) => {
        expect(there[k]![j]!.x - p.x).toBeCloseTo(-36, 9);
        expect(there[k]![j]!.z - p.z).toBeCloseTo(28.5, 9);
      });
    });
  });
});

describe("a bay in the way of a track", () => {
  const rail = 12;
  const middle = at(30, rail);
  // A track of two platforms in a row, the first with three bays: the headshunt, its piece 12 either side of its middle, a straight, the second's piece.
  const path = through([middle, at(66, rail)], 6, [half(3), PIECE]);
  const piece: [Point, Point] = [at(18, rail), at(42, rail)];
  const [one, two] = bays(middle, 3) as [Point[], Point[]];

  test("a platform's piece is where the path has its entry and then its exit, and not where it only passes through its entry", () => {
    expect(path).toEqual([at(12, rail), at(18, rail), at(42, rail), at(60, rail), at(72, rail)]);
    expect(entryOf(path, piece)).toBe(1);
    expect(entryOf(path, [at(60, rail), at(72, rail)])).toBe(3);
    expect(entryOf(path, [at(1, 1), at(2, 2)])).toBe(-1);
    // A loop's straight can pass through an entry on the grid, and the piece has its exit next.
    const passing = [at(0, 0), at(18, rail), at(18, 30), at(18, rail), at(42, rail)];
    expect(entryOf(passing, piece)).toBe(3);
  });

  test("the way through a bay is the path up to the bay's first point, the bay, and the path on from its last, no point said twice", () => {
    // The longest bay's turnouts begin at the entry and end at the exit: the bay takes the piece's place.
    expect(bayed(path, piece, two)).toEqual([path[0], ...two, ...path.slice(3)]);
    // A shorter one leaves the rail after the entry and rejoins it before the exit, which the rail still has.
    const short = bayed(path, piece, one);
    expect(short).toEqual([path[0], path[1], ...one, path[2], ...path.slice(3)]);
    for (const way of [short, bayed(path, piece, two)]) way.slice(1).forEach((p, i) => expect(p.x === way[i]!.x && p.z === way[i]!.z).toBe(false));
  });

  test("it is a way of its own, and the path is not altered; where the path has no such piece it is the path", () => {
    const given = structuredClone(path);
    const way = bayed(path, piece, two);
    expect(path).toEqual(given);
    for (const p of way) for (const q of [...path, ...two]) expect(p).not.toBe(q);
    expect(bayed(path, [at(1, 1), at(2, 2)], one)).toBe(path);
    expect(bayed([], piece, one)).toEqual([]);
  });
});

describe("a way cut into what is laid", () => {
  test("an S with its straights is a turn, a straight, a turn and a straight, each straight its two ends", () => {
    const way = join(here, at(21, 15))!;
    const cut = stretches(way);
    expect(cut.map((s) => s.turn)).toEqual([true, false, true, false]);
    // The straight along z between the turns, and the one into the entry.
    expect(cut[1]!.way).toEqual([at(r, r), at(r, 15 - r)]);
    expect(cut[3]!.way).toEqual([at(2 * r, 15), at(21, 15)]);
    // The stretches share their ends and between them hold every point once.
    expect(cut[0]!.way[0]).toEqual(here);
    expect(cut[0]!.way.at(-1)).toEqual(cut[1]!.way[0]);
    expect(cut[2]!.way[0]).toEqual(cut[1]!.way[1]);
    expect(cut[2]!.way.at(-1)).toEqual(cut[3]!.way[0]);
    expect(cut.reduce((n, s) => n + s.way.length - 1, 1)).toBe(way.length);
  });

  test("a loop's half circle is one turn, and the straights lie between the turns", () => {
    const cut = stretches(join(here, at(-12, 27))!);
    expect(cut.map((s) => s.turn)).toEqual([true, false, true, false, true]);
    // The straight left, twelve long, then the straight down.
    expect(cut[1]!.way).toEqual([at(0, 2 * r), at(-12, 2 * r)]);
    expect(cut[3]!.way).toEqual([at(-12 - r, 3 * r), at(-12 - r, 27 - r)]);
  });

  test("straights that follow one another along one heading are one; a change of heading makes two", () => {
    const row = [at(0, 0), at(6, 0), at(12, 0), at(12, 5), at(12, 9), at(2, 9)];
    expect(stretches(row).map((s) => s.way)).toEqual([[at(0, 0), at(12, 0)], [at(12, 0), at(12, 9)], [at(12, 9), at(2, 9)]]);
    expect(stretches(row).some((s) => s.turn)).toBe(false);
  });

  test("a single segment across both axes is a straight, laid at its angle", () => {
    expect(stretches([at(0, 0), at(6, 3)])).toEqual([{ turn: false, way: [at(0, 0), at(6, 3)] }]);
    expect(stretches([at(0, 0), at(6, 0), at(12, 3), at(18, 3)]).map((s) => s.turn)).toEqual([false, false, false]);
  });

  test("a point twice, and a way of no segment, give no stretch for nothing", () => {
    expect(stretches([at(0, 0), at(0, 0), at(6, 0)])).toEqual([{ turn: false, way: [at(0, 0), at(6, 0)] }]);
    expect(stretches([at(0, 0)])).toEqual([]);
    expect(stretches([])).toEqual([]);
  });
});
