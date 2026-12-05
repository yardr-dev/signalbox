// The track pieces a placed track is laid from, and which offsets between two
// platforms they can join: pure, like layout.ts and motion.ts, and nothing of
// three.js. A visitor puts each stage's platform on a grid and the track
// between two lays itself from fixed pieces, like a toy train set's: straights,
// and quarter turns of one radius. Only the order of the track is the flow;
// where the pieces lie means nothing to the yard.
//
// Each platform owns a straight piece under it, PIECE either side of its rail's
// middle: today's cell of a platform in a row, so a track with every piece in
// one row is the track as it was drawn before there were pieces. Between one
// platform's piece, at its right end (the exit), and the next one's, at its
// left end (the entry), there is one join or none, by how far the entry lies
// from the exit across the track (dz) and along it (dx):
//   straight  dz = 0, dx >= 0: a straight from one to the other.
//   S         |dz| >= 2r, dx >= 2r: a turn to run along z, a straight, a turn
//             back to run along x, a straight to the entry. Two quarter turns.
//   loop      |dz| >= 4r, dx <= 0, the next platform to the left or straight
//             below or above: a half circle to run back along x, a straight,
//             a turn to run along z, a straight, a turn to run along x into
//             the entry. Four quarter turns.
//   none      any other offset.
// A loop or an S may cross another track or pass under a platform: nothing here
// looks for a way round anything.
//
// Ground, as layout.ts has it: x along the tracks, to the right; z down the
// page. layout.ts imports this file, so the one thing it takes of layout.ts is
// the type of a point.

import type { Point } from "./layout";

// The grid a placed platform's rail middle stands on, in both directions. The
// ends of a platform's piece and the centre of every turn fall on it too.
export const GRID = 1.5;

// A quarter turn's radius, three steps of the grid: the first that keeps the
// longest stock on its rail. A vehicle's room on its rail is 2.8 (a wagon is
// 2.7, the shunter 2.4). Centred on a rail of radius r, its ends lie 2.8
// squared over 8r off the rail's centre line, and on the rail is within half
// the gauge, 0.3, so r is 3.3 or more: at 4.5 the ends are 0.22 off, at 3
// they would be 0.33. Two vehicles a coupling (2.95) apart turn 38 degrees to
// each other there, so their inner corners (1.2 wide) close about 0.14 past
// their gap of 0.25: a light touch on the move through a turn, for wagons only
// ever stand on a platform's straight. Clearing the corners takes about 7, and
// a loop then needs 28 units of depth, more than two rows of the yard.
export const TURN_RADIUS = 4.5;

// Half the straight under a platform: layout.ts's pitch of platforms is two of
// them, and a platform's slab (9.4) lies inside with 1.3 to spare at each end.
// The number is this file's, since layout.ts imports this file and not the
// other way: a pitch asked of layout.ts here would not be there yet.
export const PIECE = 6;

// How finely a turn is sampled, in arc: as finely as scene.ts sweeps a curve,
// so its rails are swept along these very points and a wagon runs along them.
const SAMPLE = 0.05;

// The grid point nearest a point.
export function snap(p: Point): Point {
  // Adding 0 turns a -0 into 0, which Object.is and toEqual tell apart.
  return { x: Math.round(p.x / GRID) * GRID + 0, z: Math.round(p.z / GRID) * GRID + 0 };
}

type Join = "straight" | "S" | "loop";

// Which join an exit and an entry have, if any.
function rule(e: Point, n: Point): Join | undefined {
  const dz = n.z - e.z;
  const dx = n.x - e.x;
  if (dz === 0) return dx >= 0 ? "straight" : undefined;
  if (Math.abs(dz) >= 2 * TURN_RADIUS && dx >= 2 * TURN_RADIUS) return "S";
  if (Math.abs(dz) >= 4 * TURN_RADIUS && dx <= 0) return "loop";
  return undefined;
}

// Whether the pieces can join an exit to an entry.
export function fits(e: Point, n: Point): boolean {
  return rule(e, n) !== undefined;
}

// A quarter of a circle about its centre, from one end to the other, sampled
// every SAMPLE of arc or finer. The ends are the points given, to the digit, so
// the straights either side of a turn meet it at the same numbers.
const ARC = (Math.PI / 2) * TURN_RADIUS;
const SAMPLES = Math.ceil(ARC / SAMPLE);
function quarter(centre: Point, from: Point, to: Point): Point[] {
  const a = { x: from.x - centre.x, z: from.z - centre.z };
  const b = { x: to.x - centre.x, z: to.z - centre.z };
  const way = [from];
  for (let k = 1; k < SAMPLES; k++) {
    const t = (k / SAMPLES) * (Math.PI / 2);
    way.push({ x: centre.x + a.x * Math.cos(t) + b.x * Math.sin(t), z: centre.z + a.z * Math.cos(t) + b.z * Math.sin(t) });
  }
  way.push(to);
  return way;
}

// Ways laid end to end: where one ends is where the next begins, and the point
// is said once. The points are the caller's no more: a way of copies.
function chain(...ways: Point[][]): Point[] {
  const out: Point[] = [];
  for (const way of ways) {
    for (const p of way) {
      const last = out.at(-1);
      if (last === undefined || last.x !== p.x || last.z !== p.z) out.push({ x: p.x, z: p.z });
    }
  }
  return out;
}

// The way from an exit to an entry over the pieces, as a line of points from
// one to the other: a straight as its two ends, a turn sampled, and no point
// twice. A straight of no length is no point more, so an exit that is the entry
// is that one point. None where the pieces cannot join them.
export function join(e: Point, n: Point): Point[] | undefined {
  const r = TURN_RADIUS;
  // Which way along z the first turn takes: 1 down the page, -1 up it.
  const toward = Math.sign(n.z - e.z);
  switch (rule(e, n)) {
    case "straight":
      return chain([e, n]);
    case "S": {
      // The first turn runs from e to the point `out`, heading along z, round
      // `centre`; the second from `back` to `onto`, heading along x again.
      const centre = { x: e.x, z: e.z + toward * r };
      const out = { x: e.x + r, z: centre.z };
      const back = { x: e.x + r, z: n.z - toward * r };
      const onto = { x: e.x + 2 * r, z: n.z };
      return chain(quarter(centre, e, out), [out, back], quarter({ x: onto.x, z: back.z }, back, onto), [onto, n]);
    }
    case "loop": {
      // A half circle round `centre` to `low`, heading back along -x; a
      // straight to above the entry; a turn round `bend` to `down`, heading
      // along z, a straight, and the last turn round `last` into the entry.
      const centre = { x: e.x, z: e.z + toward * r };
      const side = { x: e.x + r, z: centre.z };
      const low = { x: e.x, z: e.z + 2 * toward * r };
      const above = { x: n.x, z: low.z };
      const bend = { x: n.x, z: e.z + 3 * toward * r };
      const down = { x: n.x - r, z: bend.z };
      const up = { x: n.x - r, z: n.z - toward * r };
      return chain(quarter(centre, e, side), quarter(centre, side, low), [low, above], quarter(bend, above, down), [down, up], quarter({ x: n.x, z: up.z }, up, n));
    }
    default:
      return undefined;
  }
}

// The way through platforms, as a track of the main line has it: from the
// headshunt's left end (`head` long, before the first piece), each platform's
// piece, and between two the join of one's exit to the next's entry. The
// platforms are the middles of their rails, in the order of the track. Where
// the pieces cannot join two, one straight segment does, so a track made
// impossible is still a line and nothing throws; the page that places the
// platforms keeps a visitor from making one.
export function through(middles: Point[], head: number): Point[] {
  const first = middles[0];
  if (first === undefined) return [];
  const ways: Point[][] = [[{ x: first.x - PIECE - head, z: first.z }]];
  let exit: Point | undefined;
  for (const m of middles) {
    const entry = { x: m.x - PIECE, z: m.z };
    if (exit !== undefined) ways.push(join(exit, entry) ?? [exit, entry]);
    exit = { x: m.x + PIECE, z: m.z };
    ways.push([entry, exit]);
  }
  return chain(...ways);
}

// A way of a placed track, cut into what is laid separately: straights, which
// are two points, and turns, which are every sample. Every piece lies along x
// or z, so a segment that does is a straight and one that does not is a chord
// of a turn; straights of one heading that follow each other are one straight,
// as a track in one row is one. Turns that follow each other are one turn: a
// half circle is swept in one piece. A single segment that lies across both
// axes is where the pieces could not join two platforms: a straight, at its
// angle.
export interface Stretch {
  turn: boolean;
  way: Point[];
}

export function stretches(path: Point[]): Stretch[] {
  const out: Stretch[] = [];
  // Which way the last stretch runs: along an axis, one way, or "turn".
  let facing = "";
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1]!;
    const b = path[i]!;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    if (dx === 0 && dz === 0) continue;
    const now = dz === 0 ? (dx > 0 ? "+x" : "-x") : dx === 0 ? (dz > 0 ? "+z" : "-z") : "turn";
    const last = out.at(-1);
    if (last === undefined || now !== facing) {
      out.push({ turn: false, way: [a, b] });
      facing = now;
    } else if (now === "turn") {
      last.way.push(b);
    } else {
      last.way[1] = b;
    }
  }
  for (const s of out) s.turn = s.way.length > 2;
  return out;
}
