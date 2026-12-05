// How a thing gets from one place of the yard to another: the way along the
// rails, or a figure's over the ground, as a line of points, and where on it
// a thing is. Pure, like layout.ts; scene.ts moves the models along it.

import { HEADSHUNT, PARK_X, PEER_RAIL_Z, PLATFORM_LENGTH, RETURN_Z, SIDING_Z, SLOT_PITCH, type Person, type Point } from "./layout";
import { curve } from "./pieces";

// The S-curve is pieces.ts's, which cannot import this file (layout.ts imports
// pieces.ts, and this file imports layout.ts): the points here and the bays
// there are the one curve.
export { curve };

// Units of ground a second: a stage's pitch takes most of one.
export const TRAIN_SPEED = 14;
// A move is seen and is over: never shorter, never longer than this, at any
// speed of the replay.
export const TWEEN_MIN = 0.3;
export const TWEEN_MAX = 1;
// A figure's pace over the ground, and the least and the most seconds of a
// walk at 1x: a move's longest and twice that, since a person is no train.
// A faster replay walks faster, down to a move's least.
export const WALK_SPEED = 5;
export const WALK_MIN = TWEEN_MAX;
export const WALK_MAX = 2 * TWEEN_MAX;
// The fastest the walking clip plays at 1x, in times its own pace.
export const STRIDE_MAX = 2.5;
// How far past the end of its track a wagon rolls on its way out.
export const RUN_OUT = 9;
// Two places on a rail nearer than this are one place.
const NEAR = 0.1;
// Two lengths of a path nearer than this are one: what rounding leaves.
const SAME = 1e-9;
// A peer's goods are a journey, not a hop: the seconds their way takes at
// 1x, and the least at any speed of the replay.
export const GOODS_SECONDS = 4;
export const GOODS_MIN = 2;
// Where on a peer's line goods stand at the yard's end: on the rail, with
// room before them for the engine that brought them in: the kit's
// locomotive a coupling before them is on the line with all its length.
export const GOODS_END = 4.5;
// The seconds goods in stand at the yard's end before they fade.
export const GOODS_STAND = 0.5;

// A place a wagon stands at.
export interface Stop {
  at: Point;
  // The z of its track's main line, and where that line ends. On a placed
  // track, the z of its own platform's rail: the rows of one track differ.
  line: number;
  end: number;
  // Where the line's rail begins, when that is before its first platform.
  head?: number;
  // On a siding: the left end of the stub, where the points lead in.
  mouth?: Point;
  // On a placed track (pieces.ts): the way its main line runs, the one array
  // for all its stops. A way between two of them is along it and nowhere
  // else: the line, the return line and the points are those of a track laid
  // in a row.
  path?: Point[];
}

// The turnout past a track's parked shunter: the points start clear of it,
// a shunter's half length on, and run this far out to the return line.
export const TURNOUT_GAP = 1.2;
export const TURNOUT_RUN = 2.6;

// The points' curve, from the single track out to the return line: what
// scene.ts lays, and what a way between the two follows.
export function turnout(head: number, line: number): { from: Point; to: Point } {
  const from = { x: head + HEADSHUNT + PARK_X + TURNOUT_GAP, z: line };
  return { from, to: { x: from.x + TURNOUT_RUN, z: line + RETURN_Z } };
}

// On the single track: west of the turnout's points, where the return line
// does not run. A stop that names no head is nowhere near one.
function single(s: Stop): boolean {
  return s.head !== undefined && !s.mouth && s.at.z === s.line && s.at.x < turnout(s.head, s.line).from.x;
}

// The foot of a siding's points: on the main line, the stub's depth to the
// left of its mouth. The curve's middle is over the return line exactly.
function foot(s: Stop): Point {
  return { x: s.mouth!.x + SIDING_Z, z: s.line };
}

// From a stub out to the main line, over the points: the curve scene.ts
// lays, from the stub's left end down to the left.
function points(s: Stop): Point[] {
  return s.mouth ? curve(foot(s), s.mouth).reverse() : [];
}

// The points' curve from the stub's mouth down to where it crosses the
// return line: the half an engine alone runs.
function limb(s: Stop): Point[] {
  const all = curve(foot(s), s.mouth!);
  return all.slice(all.length >> 1).reverse();
}

// Beside its line, on the return line: where a shunter stands clear of what
// is on the rails. Nothing ever stands there for long.
function beside(s: Stop): boolean {
  return !s.mouth && s.at.z !== s.line;
}

// Whether a wagon stands on the main line between two places of it.
function blocked(line: number, a: number, b: number, standing: readonly Point[]): boolean {
  return standing.some((p) => p.z === line && p.x > Math.min(a, b) + NEAR && p.x < Math.max(a, b) - NEAR);
}

// The way from one stop to another: forward along the main line; into and
// out of a siding over its points; back along the return line. Round what
// stands on the main line in between it is the return line too. A place
// beside the line is there because of what stands on it: the way to it is
// the line as far as that is free, off it a wagon's place before; the way
// from it comes on at the far end. An engine alone leaves a siding's points
// where they cross the return line, and comes onto them there: the foot of
// the points is under the wagon that stands before them. Off the single
// track and onto the return line, and back, is over the headshunt's points.
// Two stops on different tracks have no rail between them and are joined
// straight. On a placed track there is one rail, its path: the way between two
// of its stops is the stretch of the path between them, forward or back, with
// no return line to run round on, whatever stands, and an engine alone goes
// the same way. A platform's bays are paths of their own (railway, below).
export function route(from: Stop, to: Stop, standing: readonly Point[] = [], alone = false): Point[] {
  if (from.path || to.path) return railway(from, to);
  if (from.line !== to.line) return [from.at, to.at];
  if (from.mouth && to.mouth && from.mouth.x === to.mouth.x) return [from.at, to.at];
  if (alone && (from.mouth || to.mouth)) {
    // Onto the main line where the points cross the return line: the curve's
    // middle sample, so the joint is on the curve exactly.
    const crossing = (s: Stop): Stop => {
      const { mouth, ...line } = s;
      return mouth ? { ...line, at: limb(s).at(-1)! } : s;
    };
    const between = route(crossing(from), crossing(to), standing);
    const out = from.mouth ? [from.at, ...limb(from)] : [];
    const into = to.mouth ? [...limb(to)].reverse() : [];
    return [...out, ...between.slice(out.length > 0 ? 1 : 0), ...into.slice(into.length > 0 ? 1 : 0), ...(to.mouth ? [to.at] : [])];
  }
  const out = points(from);
  const into = points(to).reverse();
  const leave = out.at(-1) ?? from.at;
  const join = into[0] ?? to.at;
  const way = join.x < leave.x ? -1 : 1;
  const far = Math.abs(join.x - leave.x);
  const off = beside(from);
  const on = beside(to);
  // Back to another platform, not to a place further back at its own: over
  // to the return line. A wagon coming out of a siding joins the main line
  // at the points before it runs back too.
  const back = !to.mouth && join.x < leave.x - PLATFORM_LENGTH;
  const round = !off && !on && far > -2 * RETURN_Z && (back || blocked(from.line, leave.x, join.x, standing));
  // Off the single track onto the return line, and back: over the headshunt's
  // points, where the rail is, not across where none is. One end is on the
  // single track; two places there are one straight, as below.
  const head = from.head ?? to.head;
  if (head !== undefined && single(from) !== single(to) && (round || (off !== on && far > -RETURN_Z))) {
    const ends = turnout(head, from.line);
    const bend = curve(ends.from, ends.to);
    if (single(from)) {
      const mid: Stop = { ...from, at: ends.to };
      return [from.at, ends.from, ...bend.slice(1), ...route(mid, to, standing, alone).slice(1)];
    }
    const mid: Stop = { ...to, at: ends.to };
    return [...route(from, mid, standing, alone).slice(0, -1), ends.to, ...bend.slice(0, -1).reverse(), to.at];
  }
  const z = from.line + RETURN_Z;
  const over: Point[] = [];
  if (round) {
    over.push({ x: leave.x - way * RETURN_Z, z }, { x: join.x + way * RETURN_Z, z });
  } else if (on && !off && far > -RETURN_Z) {
    const last = join.x - way * (SLOT_PITCH - RETURN_Z);
    const free = way * (last - leave.x) > 0 && !blocked(from.line, leave.x, last + way * SLOT_PITCH, standing);
    over.push(...(free ? [{ x: last, z: from.line }, { x: join.x - way * SLOT_PITCH, z }] : [{ x: leave.x - way * RETURN_Z, z }]));
  } else if (off && !on && far > -RETURN_Z) {
    over.push({ x: join.x + way * RETURN_Z, z });
  }
  return [from.at, ...out, ...over, ...into, to.at];
}

// How near a place has to be to a path to be on it, for the way between two
// paths: what rounding leaves, and a good deal over.
const ON = 0.01;

// The way between two stops where either is on a placed track. One path is one
// rail: the stretch of it between the stops. A wagon in one of a platform's
// bays has the bay's path, the track's with the bay in place of the platform's
// piece (pieces.ts bayed), and two such paths are one rail where they are the
// same, so a way to a place on the first stop's path is along it, and a way
// from a place on the second's is along that. Otherwise the wagon runs back
// along its own path to where the two part, which for the bays of one platform
// is the platform's entry, every bay's path having the track's up to there, and
// on along the other's. Two paths that have no start in common are two tracks,
// with no rail between them: joined straight, as a path and none are. A way
// along two paths begins and ends on the stops' own places, which a path of
// another array comes near to and a length along it does not give back to the
// digit.
function railway(from: Stop, to: Stop): Point[] {
  const [a, b] = [from.path, to.path];
  if (a === undefined || b === undefined) return [from.at, to.at];
  if (a === b) return stretch(a, station(a, from.at), station(a, to.at));
  const ends = (way: Point[]) => [from.at, ...way.slice(1, -1), to.at];
  if (apart(a, to.at) <= ON) return ends(stretch(a, station(a, from.at), station(a, to.at)));
  if (apart(b, from.at) <= ON) return ends(stretch(b, station(b, from.at), station(b, to.at)));
  const shared = parted(a, b);
  if (shared === 0) return [from.at, to.at];
  const [back, on] = [measure(a.slice(0, shared)), measure(b.slice(0, shared))];
  return ends([...stretch(a, station(a, from.at), back), ...stretch(b, on, station(b, to.at)).slice(1)]);
}

// How many points two paths begin with in common.
function parted(a: Point[], b: Point[]): number {
  let n = 0;
  while (n < a.length && n < b.length && a[n]!.x === b[n]!.x && a[n]!.z === b[n]!.z) n++;
  return n;
}

// Out of the picture: along the main line, past the buffer at its end. On a
// path, to its end and on along the heading of its last segment.
export function exit(from: Stop): Point[] {
  if (from.path) return stretch(from.path, station(from.path, from.at), measure(from.path) + RUN_OUT);
  return [from.at, ...points(from), { x: Math.max(from.end, from.at.x) + RUN_OUT, z: from.line }];
}

// The way of a peer's goods: the line as the yard shows it, from its yard's
// end out past the yard's right edge (the rail runs on, off the page), on
// the rail of its direction. Goods in come the same way back.
export function goods(line: { at: Point; length: number }, edge: number, way: "out" | "in"): Point[] {
  const z = line.at.z + (way === "out" ? PEER_RAIL_Z : -PEER_RAIL_Z);
  const near = { x: line.at.x + GOODS_END, z };
  const far = { x: Math.min(line.at.x + line.length, Math.max(edge, near.x) + RUN_OUT), z };
  return way === "out" ? [near, far] : [far, near];
}

// The seconds goods take over their way, at a speed of the replay. Not by
// length, and with a cap of its own: the longest way of the yard reads as
// one at any speed.
export function goodsSeconds(speed: number): number {
  return Math.max(GOODS_MIN, GOODS_SECONDS / speed);
}

export function measure(path: Point[]): number {
  let length = 0;
  for (let i = 1; i < path.length; i++) length += Math.hypot(path[i]!.x - path[i - 1]!.x, path[i]!.z - path[i - 1]!.z);
  return length;
}

// The seconds a way of this length takes.
export function seconds(length: number): number {
  return Math.min(TWEEN_MAX, Math.max(TWEEN_MIN, length / TRAIN_SPEED));
}

// Slow away, slow in.
export function ease(t: number): number {
  return t * t * (3 - 2 * t);
}

// Slow away and gone at speed; in at speed and slow to a stand: the halves
// of ease, for a way that starts or ends out of the picture.
export function pull(t: number): number {
  return 2 * ease(t / 2);
}

export function brake(t: number): number {
  return 1 - pull(1 - t);
}

export interface Pose extends Point {
  // The turn about the vertical that lays a model along the way, as
  // scene.ts turns its rails: 0 is along x. A wagon running back is not
  // turned round: the first segment's angle is within a quarter turn, and
  // each after it is the one of its two ways along the rail that is nearer
  // the last's, so the angle never jumps by a half turn.
  angle: number;
}

// Where a thing is after part of the way, 0 to 1 by length.
export function along(path: Point[], part: number, facing?: number): Pose {
  const first = path[0] ?? { x: 0, z: 0 };
  let left = Math.min(1, Math.max(0, part)) * measure(path);
  let pose: Pose = { ...first, angle: facing ?? 0 };
  let last = facing;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1]!;
    const b = path[i]!;
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    if (length === 0) continue;
    const forward = b.x >= a.x ? 1 : -1;
    const folded = Math.atan2(-(b.z - a.z) * forward, (b.x - a.x) * forward);
    // Folded into a quarter turn either side of x, a rail that runs back
    // along a turn would be seen from the other end: a loop's leftward stretch
    // turns the model to face backwards. The angle goes on from the last one
    // instead, a half turn off the folded one where that is nearer. A corner
    // of exactly a quarter turn is no nearer either way: the folded one, as
    // the way's first, and not one that turns the model round on the next.
    const off = last === undefined ? 0 : (last - folded) / Math.PI;
    const halves = Math.sign(off) * Math.ceil(Math.abs(off) - 0.5 - SAME);
    const angle = halves === 0 ? folded : folded + halves * Math.PI;
    last = angle;
    const t = Math.min(1, left / length);
    pose = { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, angle };
    if (left <= length) break;
    left -= length;
  }
  // The whole way is at its end to the digit, which a length summed along the
  // way and taken off again does not always give back.
  const end = path.at(-1);
  return part >= 1 && end !== undefined && path.length > 1 ? { ...pose, x: end.x, z: end.z } : pose;
}

// The segments of a path that have a length, each with the length of the path
// before it.
function segments(path: Point[]): { a: Point; b: Point; length: number; start: number }[] {
  const out: { a: Point; b: Point; length: number; start: number }[] = [];
  let start = 0;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1]!;
    const b = path[i]!;
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    if (length === 0) continue;
    out.push({ a, b, length, start });
    start += length;
  }
  return out;
}

// How far a place is from a path: from the nearest of its segments, or from its
// one point. The path ends where it does here, unlike in station.
export function apart(path: Point[], at: Point): number {
  let least = Infinity;
  for (let i = 0; i < path.length; i++) {
    const a = path[i]!;
    const b = path[i + 1] ?? a;
    const [dx, dz] = [b.x - a.x, b.z - a.z];
    const length = dx * dx + dz * dz;
    const t = length === 0 ? 0 : Math.min(1, Math.max(0, ((at.x - a.x) * dx + (at.z - a.z) * dz) / length));
    least = Math.min(least, Math.hypot(at.x - (a.x + dx * t), at.z - (a.z + dz * t)));
  }
  return least;
}

// Where a place is on a path: the length of the path up to the point of it
// nearest the place. The path runs straight on past both its ends, as a wagon
// that leaves does past the buffer, so a place out there has its length too.
export function station(path: Point[], p: Point): number {
  const parts = segments(path);
  let near = Infinity;
  let at = 0;
  parts.forEach(({ a, b, length, start }, i) => {
    const t = ((p.x - a.x) * (b.x - a.x) + (p.z - a.z) * (b.z - a.z)) / (length * length);
    const held = Math.min(i === parts.length - 1 ? Infinity : 1, Math.max(i === 0 ? -Infinity : 0, t));
    const off = Math.hypot(p.x - (a.x + (b.x - a.x) * held), p.z - (a.z + (b.z - a.z) * held));
    if (off < near) {
      near = off;
      at = start + held * length;
    }
  });
  return at;
}

// The pose after a length of a path, which runs straight on past its ends as
// in station.
export function point(path: Point[], s: number): Pose {
  const total = measure(path);
  if (s >= 0 && s <= total) return along(path, total > 0 ? s / total : 0);
  const parts = segments(path);
  const end = parts[s < 0 ? 0 : parts.length - 1];
  if (end === undefined) return along(path, 0);
  const t = (s - end.start) / end.length;
  return { ...along(path, s < 0 ? 0 : 1), x: end.a.x + (end.b.x - end.a.x) * t, z: end.a.z + (end.b.z - end.a.z) * t };
}

// The way between two lengths of a path: its points between them, both ends
// included, from the first to the second, so back along it where the second
// is the less. A point of the path at an end is not said twice.
export function stretch(path: Point[], a: number, b: number): Point[] {
  const [near, far] = a <= b ? [a, b] : [b, a];
  const way: Point[] = [point(path, near)];
  let run = 0;
  path.forEach((p, i) => {
    if (i > 0) run += Math.hypot(p.x - path[i - 1]!.x, p.z - path[i - 1]!.z);
    if (run > near + SAME && run < far - SAME) way.push(p);
  });
  way.push(point(path, far));
  const out = way.map(({ x, z }) => ({ x, z }));
  return a <= b ? out : out.reverse();
}

// A figure's way from where it stands to where it goes: over the ground
// between the buildings and the platforms, off it and onto it at a gate
// level with each end. Beside another wagon of one platform it goes along
// the platform's edge.
export function walk(from: Person, to: Person): Point[] {
  if (from.platform !== undefined && from.platform === to.platform) return [from.at, to.at];
  const way = [from.at, from.gate, to.gate, to.at];
  return way.filter((p, i) => i === 0 || p.x !== way[i - 1]!.x || p.z !== way[i - 1]!.z);
}

// A destination can change while a figure is on its way. Start at its actual
// position and keep to the ground, stepping off its old platform only if it
// has reached it; do not finish the abandoned route first.
export function continueWalk(from: Person, to: Person, at: Point, onPlatform: boolean): Point[] {
  if (from.platform !== undefined && from.platform === to.platform) return [at, to.at];
  const way = [at];
  if (onPlatform && from.platform !== undefined) way.push(from.gate);
  way.push(to.gate, to.at);
  return way.filter((p, i) => i === 0 || p.x !== way[i - 1]!.x || p.z !== way[i - 1]!.z);
}

// The seconds a walk of this length takes, at a speed of the replay: at 1x a
// second at a walking pace, and never more than two, however far the hut is
// from the wagon. The replay's clock is the walk's: at 10x it is a tenth of
// that, but never under a move's least, as for a wagon.
export function walkSeconds(length: number, speed = 1): number {
  const plain = Math.min(WALK_MAX, Math.max(WALK_MIN, length / WALK_SPEED));
  return Math.max(TWEEN_MIN, plain / speed);
}

// How fast the walking clip plays over a way that takes these seconds: at 1x
// with the feet at the pace over the ground, as far as legs go (a long way
// in two seconds is a run, not a blur), and as much faster as the replay
// made the walk shorter.
export function stride(length: number, seconds: number): number {
  const plain = walkSeconds(length);
  return Math.min(STRIDE_MAX, Math.max(1, length / plain / WALK_SPEED)) * (plain / seconds);
}

// The way a thing looks that goes from a to b, as scene.ts turns a model: 0
// is along x, a quarter turn is up the page.
export function heading(a: Point, b: Point): number {
  return Math.atan2(-(b.z - a.z), b.x - a.x);
}

// A turn from one angle towards another, by at most step: the short way round.
export function turn(from: number, to: number, step: number): number {
  const full = 2 * Math.PI;
  const left = ((((to - from) % full) + full + Math.PI) % full) - Math.PI;
  return Math.abs(left) <= step ? to : from + Math.sign(left) * step;
}

// What a figure does: it walks while it is on its way, works while it stands
// at a bead, and is idle at home; and at a bead whose wagon has not come to
// a stand there yet, since no one works on a wagon that moves. One whose
// session ended badly sits at its bead, wherever the wagon is.
export type Doing = "idle" | "walk" | "work" | "sit";
export function doing(person: Person, moving: boolean, stands = true): Doing {
  if (moving) return "walk";
  if (person.sat) return "sit";
  return person.bead !== undefined && stands ? "work" : "idle";
}

// A works' smoke: this many puffs leave its chimney one after another, and
// each takes this many seconds to rise this far, drift this far with the
// wind, and thin out to nothing. Its time is the page's own: at any speed of
// the replay smoke rises as smoke does.
export const PUFFS = 8;
export const PUFF_SECONDS = 2.6;
export const PUFF_RISE = 2.8;
export const PUFF_DRIFT = 0.9;
// How wide a puff is as it leaves the chimney and as it fades, and the most
// that is seen of it.
export const PUFF_SIZE: [from: number, to: number] = [0.28, 0.8];
export const PUFF_SHADE = 0.8;

// A puff of smoke, from its chimney's mouth.
export interface Puff {
  x: number;
  y: number;
  z: number;
  size: number;
  // How much of it is seen, 0 to 1.
  shade: number;
}

// Whether any smoke is left over a fire lit so many seconds ago that burnt
// for so many of them: all of them (Infinity) while it burns.
export function smokes(seconds: number, burnt = Infinity): boolean {
  return seconds >= 0 && seconds < burnt + PUFF_SECONDS;
}

// Where puff i of a fire is, by the seconds since it was lit: none before
// its turn has come, and none that would have left the chimney after the
// fire went out. So smoke starts at the chimney, and what is in the air when
// the fire goes out rises on and fades.
export function puff(i: number, seconds: number, burnt = Infinity): Puff | undefined {
  if (!smokes(seconds, burnt)) return undefined;
  const turn = (i / PUFFS) * PUFF_SECONDS;
  if (seconds < turn) return undefined;
  const left = turn + Math.floor((seconds - turn) / PUFF_SECONDS) * PUFF_SECONDS;
  if (left >= burnt) return undefined;
  const part = (seconds - left) / PUFF_SECONDS;
  // Each a little to its own side, so the plume is no straight line.
  const sway = Math.sin(i * 2.4) * 0.22 * part;
  return {
    x: PUFF_DRIFT * part * part + sway,
    y: PUFF_RISE * part,
    z: Math.cos(i * 1.7) * 0.18 * part,
    size: PUFF_SIZE[0] + (PUFF_SIZE[1] - PUFF_SIZE[0]) * part,
    // Soon there, and thinner all the way up.
    shade: PUFF_SHADE * Math.min(1, part / 0.12) * (1 - part),
  };
}
