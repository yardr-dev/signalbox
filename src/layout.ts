// From a yard's structure to positions on the ground: one pure function.
//
// Every element is placed by its slot in its parent and by constants, except
// a board, which starts where the one above ends: the track of a flow in its
// depot, the platform of a stage in its flow, the line of a peer, the tower
// of a provider; and by its index building n of its stage, place p before
// its door, crew member c. So the same structure gives the same picture.
//
// A slot is given once (place, below) and remembered. public/layout.json
// holds the slots given so far. A depot, a flow, a peer and a tower keep
// theirs: a depot named before an old one moves nothing, and what is new
// takes the next free slot. What left leaves a gap and finds its place if
// it returns. A flow's stages are the exception. They stand in the order a
// bead travels them. While that order is the one remembered, the slots stay,
// gaps and all. When the stages or the transitions change the order, the
// stages are seated again from slot 0 and the track closes up. A stage that
// left leaves no gap; if it returns it is seated in the order, not in the
// slot it had.
//
// The ground is the x/z plane, in the train kit's units (a wagon is 2.7 long
// and 1.2 wide): x runs along the tracks, to the right; z runs down the page,
// from the top of the yard to its last depot. Negative z is the strip above
// the depots: signal boxes and coaling towers, the telegraph wire, the lines
// to peers.

import { bays, GRID, half, PIECE, through } from "./pieces.ts";
import type { Allowance, Bead, Fault, Flow, Group, Yard } from "./yard";

export interface Point {
  x: number;
  z: number;
}

// Along a track: the pitch of platforms, the length of the straight piece under
// each (pieces.ts), which is two of its halves. The number is that file's: it
// takes nothing of this one at run time, so it can be imported here and not ask
// for the pitch before it exists.
export const STAGE_PITCH = 2 * PIECE;
export const PLATFORM_LENGTH = 9.4;
// Across a track: how deep a platform's slab is.
export const PLATFORM_WIDTH = 1.4;
// A platform's standing room: three wagons, the first at the front (right).
export const SLOTS = 3;
export const SLOT_PITCH = 2.95;
// A stage that works more than one bead at once has a bay for each, so many at
// the most: a count says how many more it could work.
export const BAYS = 4;

// Across a track, from its centre line. The far side (negative) is the
// siding's; the near side the platform's and the sheds'.
export const PLATFORM_Z = 1.4;
export const SHED_Z = 3.4;
export const SIDING_Z = -2.6;
export const SIDING_PLATFORM_Z = -4.1;
export const SIDING_SHED_Z = -6;
// The return line: a running line beside the main line, between it and the
// sidings' stubs, laid as rail from the headshunt to the buffer. Where a
// wagon sent back runs, and where a shunter runs round what stands.
export const RETURN_Z = -1.3;

// A group's building stands on a plot this wide from its platform's left
// end, the next one a pitch on, so two fit beside one platform. Its door is
// on the platform's side. The yard is seen from below and from the right, so
// that side is the building's back and what stands before the door is behind
// it: a crew stand idle in a row from the door's corner down the line, on
// the door's side, where the building hides no one. Three to a row, a place
// for each session the group may run; a further row stands behind the last,
// away from the platform.
export const SHED_PITCH = 5;
export const SHED_WIDTH = 2.5;
export const PLACE_FILES = 3;
export const PLACE_PITCH = 0.85;
// From the building's right wall to the first place of a row, and from its
// middle towards the platform to the first row: level with the door.
export const PLACE_X = 0.55;
export const PLACE_Z = 0.9;
// From a building's middle towards its platform: the ground the crew walk
// on, between the buildings and the platforms.
export const GROUND_Z = 1.1;

// Where a figure works: this far from the platform's middle towards its
// track, on the platform's edge, beside a wagon on the rail. Beside one in a
// bay it stands on that bay's track, END_X right of the wagon's middle (half
// a wagon, and 0.4 clear of its buffer): at the end the camera sees, where the
// wagon of a bay nearer the reader does not hide it. The camera sees each bay
// behind up the page and to the right of the one before, so the hat of a
// figure at one x in each would stand over the legs of the next: the figure of
// bay 2 stands STEP_X right of bay 1's, bay 3's another, the last 5.7 right of
// its platform's middle, short of the 6 (PIECE) where its straight ends. One
// whose wagon is not drawn works at the platform's left end, where the count
// is, a step apart from the next.
export const WORK_Z = 0.3;
export const END_X = 1.75;
export const STEP_X = 0.5;
export const TAIL_X = 0.4;
export const TAIL_PITCH = 0.6;
// A platform's lamp, from its left end.
export const LAMP_X = 0.25;

// Down the page. A board is as tall as its depot's flows need, at least three
// (the default, the trains', the wagons'), so a flow added within three moves
// no board below it; each board starts where the one above ends, a gap on.
// A slot no depot stands in still takes a board of three.
export const FLOW_PITCH = 12.5;
export const FLOWS_PER_BOARD = 3;
export const BOARD_HEAD = 4;
export const BOARD_GAP = 2.5;
export const FIRST_TRACK_Z = BOARD_HEAD + 7.5;
export const DEPOT_PITCH = BOARD_HEAD + FLOWS_PER_BOARD * FLOW_PITCH + BOARD_GAP;
// Left of stage 0: the board's edge, with room for the flow's name.
export const BOARD_X = -16;
// The headshunt: the rail a track has before its first platform, with a
// buffer of its own, and where on it the track's shunter is parked, from the
// track's left end. No engine shed: the engine stands in the open, in sight.
export const HEADSHUNT = 6;
export const PARK_X = -4;

// The strip above the depots.
export const CREW_Z = -7;
// Where a crew member stands, from the middle of its signal box.
export const BOX_FRONT_Z = 1.7;
export const CREW_PITCH = 10;
// A provider's tower, the silo of its quota, stands in the signal boxes' row,
// at their pitch, to the left of the first box: the boxes run on to the right
// as the crew grows, and move no tower. The first stands a pitch left of the
// wire's first post, at the boards' edge: the post's sign reads to the right
// from there, and at less it lay over the name of the silo beside it.
export const TOWER_X = BOARD_X - CREW_PITCH;
export const WIRE_Z = -12;
export const PEER_Z = -17;
export const PEER_PITCH = 4;
// A peer's line has a rail each way, this far either side of its middle:
// goods out and goods in pass each other.
export const PEER_RAIL_Z = 0.75;
// A peer's line runs on past any yard's right edge.
export const PEER_LENGTH = 600;
// Where a billboard would stand on x: right of the peers' signs and their
// labels, which stand at x=2, so at the first view no label lies over it.
export const BILLBOARD_X = 24;

export interface Board {
  key: string;
  depot: string;
  // Its top left corner.
  at: Point;
  width: number;
  depth: number;
}

export interface Track {
  key: string;
  depot: string;
  flow: string;
  type?: string;
  // Its left end, on the centre line; it runs to the right.
  at: Point;
  length: number;
  // Where its shunter stands idle: on the headshunt, left of that end. A
  // siding's stub has none.
  park?: Point;
  // A placed track only: its main line as the track pieces lay it, from the
  // headshunt's left end to the buffer, through its platforms in the order of
  // the track. Its left end is then the first piece's, and its length runs to
  // the last piece's right end. What runs on it still goes as it did.
  path?: Point[];
  // A placed track only, and only where a platform has bays: the polylines of
  // its platforms' bays, but for the rail's own, in the order of the track
  // (pieces.ts bays). Each leaves the path by a turnout and rejoins it by
  // another.
  bays?: Point[][];
}

export interface Platform {
  key: string;
  depot: string;
  flow: string;
  stage: string;
  // Its centre.
  at: Point;
  // Where a wagon in slot 0 stands; slot s is s * SLOT_PITCH to the left.
  front: Point;
  // On a placed track: where its piece begins and ends on the rail, its entry
  // and its exit (pieces.ts), as far from its middle as half(bays) says.
  piece?: [Point, Point];
  // Where a wagon being worked stands in each of its bays, the first being
  // `front`, the rail's own. Only a platform that has bays (a stage that works
  // more than one bead at once, on a placed track): each is the front's x, a
  // step of the grid further from the platform's slab than the one before.
  bays?: Point[];
  // Off the main line: only a person moves a bead on from here.
  siding: boolean;
  terminal: boolean;
  // A review stage carries a signal.
  signal: boolean;
}

// How far right of a platform's middle its name stands, at its right end: in
// the middle it would cover the wagons behind it, further left the sheds'
// names.
const NAME_X = 3.2;

// Where a platform's name stands: on its edge away from its track. The scene
// puts the name there, and a page that takes a press on the name finds it
// there.
export function nameAt(p: Platform): Point {
  return { x: p.at.x + NAME_X, z: p.at.z + (p.siding ? -1 : 1) * (PLATFORM_WIDTH / 2) };
}

export interface Place {
  key: string;
  at: Point;
}

// What a group is housed in. People have a station. A group that runs
// sessions in panes has a crew: builders a site hut, reviewers an office.
// A group whose sessions are scripts is a works, and has no figures.
export type ShedKind = "station" | "hut" | "office" | "works";

// A group's building, beside a platform it is routed to. A station and a
// works stand at each of them; a crew has one building on every board it is
// routed to, at the first of the board's platforms, and walks from there to
// every platform of its group on that board.
export interface Shed {
  key: string;
  group: string;
  platform: string;
  kind: ShedKind;
  // The middle of its plot.
  at: Point;
  // Which way on z leads away from the track: where the building stands.
  away: 1 | -1;
  runner: string;
  limit: number;
  // Where its crew stand idle: none for a station or a works.
  places: Place[];
  // A works' gate, in a picture of a moment that knows of one.
  gate?: Gate;
}

// How a works' run ended: what it ran on landed, or the gate failed.
export type Outcome = "landed" | "failed";

// A works' gate at a moment of the yard: the beads its sessions run the gate
// and the merge on, each since when where that was seen, and how its last
// run ended. A run that starts puts out what the one before it left.
export interface Gate {
  runs: { bead: string; since?: string }[];
  last?: Outcome;
}

// A building's key: where it stands, and whose it is.
export function shedKey(depot: string, flow: string, stage: string, group: string): string {
  return `${depot}/${flow}/${stage}/${group}`;
}

// The faults the yard found on a bead, not a session's end: a lamp shows them.
export const OF_BEAD = ["move_refused", "stranded", "unrouted"];

// Whether a fault is the end of a session: its figure sits at the wagon.
export function seats(fault: Fault | undefined): fault is Fault {
  return fault !== undefined && !OF_BEAD.includes(fault.kind);
}

// A fault in words, as the tip and the card say it: "session gave up",
// "session ended with question", "move refused".
export function faulted(fault: Fault): string {
  const { kind } = fault;
  const what = kind.startsWith("ended_") ? `ended with ${kind.slice(6)}` : kind.replaceAll("_", " ");
  return `${seats(fault) ? "session " : ""}${what}`;
}

// How a wagon looks that has waited on a person: its paint dull from this
// many days at its stage, rusted, then moss on top. Under the first it is
// fresh.
export type Weather = "dull" | "rusted" | "mossy";
export const WEATHER: [days: number, step: Weather][] = [
  [14, "mossy"],
  [7, "rusted"],
  [3, "dull"],
];
const DAY = 24 * 60 * 60 * 1000;

// The step of an age in days: none for a wagon that is fresh.
export function weather(days: number): Weather | undefined {
  return WEATHER.find(([from]) => days >= from)?.[1];
}

// The days a bead has stood at its stage by a time (in milliseconds): since
// it last moved, or was made. None for a bead whose times do not read.
export function age(bead: Bead, now: number): number | undefined {
  const days = (now - Date.parse(bead.moved_at ?? bead.created_at)) / DAY;
  return Number.isNaN(days) ? undefined : Math.max(0, days);
}

// A session at work on a bead: where its figure stands. Or one that ended
// badly: where its figure sits.
export interface Work {
  // The bead's id.
  key: string;
  bead: Bead;
  group: string;
  platform: string;
  // The wagon's drawn index; none when its wagon is not drawn.
  slot?: number;
  at: Point;
  // Behind the platform, level with at: where the way there leaves the ground.
  gate: Point;
  // Which way on z its wagon stands from it, and so which way it looks. One at
  // the right end of a wagon in a bay stands at its wagon's z, and looks along
  // x instead (looks).
  reach: 1 | -1;
  // The point it looks at, when that is not straight up or down the page: the
  // middle of its wagon, for one in a bay, which lies straight to its left.
  // None for one on the rail's edge, or in the tail.
  looks?: Point;
  // Its session ended badly: the figure sits here, and is not out.
  sat?: true;
}

// A figure: one of a crew, idle at its place or at work on a bead; or a crew
// member of the yard at its signal box.
export interface Person {
  // Its place's key: a figure keeps its place whatever it does.
  key: string;
  outfit: "builder" | "reviewer" | "crew";
  group?: string;
  at: Point;
  // Where its way meets the ground between the buildings and the platforms:
  // level with its place, or behind the platform it works at.
  gate: Point;
  // Which way on z it looks: at its wagon, or down the page at the reader. A
  // figure with looks looks there instead.
  faces: 1 | -1;
  // The point it looks at, when that is not straight up or down the page: its
  // wagon's middle, for a figure at a wagon in a bay; one that sat there has
  // its back to the wagon, the mirror of that point about where it stands.
  looks?: Point;
  // At work: the platform, and the bead.
  platform?: string;
  bead?: Bead;
  // Sat at that bead, hat off: its session ended badly.
  sat?: true;
}

// A bead on a track: a wagon, or the locomotive of a train.
export interface Vehicle {
  key: string;
  bead: Bead;
  kind: "wagon" | "locomotive";
  platform: string;
  at: Point;
  // Held: wheel chocks at it, and a red flag on it.
  chocked?: true;
  // A fault with no figure to show it: a lamp on it, flashing red.
  lamp?: true;
  // At a stage where it waits on a person: the days it has stood there, and
  // what they did to it. A wagon that waits on the yard has neither.
  age?: number;
  weather?: Weather;
  // The open beads it waits for, in the order of the edges: an amber lamp
  // on it, wherever they stand.
  waits?: Wait[];
}

// What a wagon waits for: the blocker of a blocks edge, while it is open,
// with the depot and the stage it is at. A blocker that has closed is waited
// for no more.
export interface Wait {
  on: string;
  depot: string;
  stage: string;
}

// A lamp on a platform, flashing red: a bead that sits there has no route.
export interface Lamp {
  key: string;
  platform: string;
  at: Point;
}

// What a platform holds beyond what is drawn.
export interface Count {
  key: string;
  platform: string;
  at: Point;
  more: number;
  of: "beads" | "wagons" | "trains" | "bays";
}

export interface SignalBox {
  key: string;
  name: string;
  at: Point;
}

// A provider's tower: the silo of the quota its agents burn, drawn as coal
// in the indicators beside it.
export interface Tower {
  key: string;
  // The provider, as the row names it.
  provider: string;
  at: Point;
}

// What is left of a window, in percent, between none and all of it; nothing
// for a window nobody knows.
export function left(a: Allowance | undefined): number | undefined {
  if (a === undefined || !Number.isFinite(a.used_percent)) return undefined;
  return Math.max(0, Math.min(100, 100 - a.used_percent));
}

// How the coal that is left looks: amber under this much of it, red under
// that; at none the tower is out.
export type Coal = "plenty" | "low" | "last" | "out";
export const LOW = 20;
export const LAST = 5;
export function coal(percent: number): Coal {
  return percent <= 0 ? "out" : percent < LAST ? "last" : percent < LOW ? "low" : "plenty";
}

// The providers the yard burns the quota of: the provider of every group
// that starts agents, then of every crew member, each once, or the kind
// where the row carries none: a yard with no limits source keeps today's
// towers. People and scripts burn none.
export function providers(yard: Yard): string[] {
  const agents = yard.groups.filter((g) => g.runner !== "manual" && g.runner !== "exec");
  const names = [...agents, ...yard.crew].map((of) => of.provider ?? of.kind).filter((name) => typeof name === "string");
  return [...new Set(names)];
}

export interface PeerLine {
  key: string;
  name: string;
  at: Point;
  length: number;
  // A source's station, not a peer's line: its sign reads the source's
  // name, not the way to it.
  source?: true;
}

// The sources the page draws a station for: the ?sources= query parameter,
// a comma list, each once, in order, in lower case. None without it. Matches
// case-insensitively: Snowflake, SNOWFLAKE and snowflake are one source.
export function sources(search: string): string[] {
  const seen = new Set<string>();
  for (const name of (new URLSearchParams(search).get("sources") ?? "").split(",")) {
    const source = name.trim().toLowerCase();
    if (source !== "" && !seen.has(source)) seen.add(source);
  }
  return [...seen];
}

// A source's station, as its sign reads it: Snowflake for snowflake,
// whatever the case.
export function stationName(source: string): string {
  return source.charAt(0).toUpperCase() + source.slice(1).toLowerCase();
}

export interface Layout {
  boards: Board[];
  tracks: Track[];
  // The stub a siding's wagons stand on, left end first.
  sidings: Track[];
  platforms: Platform[];
  sheds: Shed[];
  work: Work[];
  vehicles: Vehicle[];
  counts: Count[];
  lamps: Lamp[];
  boxes: SignalBox[];
  towers: Tower[];
  peers: PeerLine[];
  // Where a billboard would stand: the next free peer slot, below the
  // peers' lines and the sources' stations. What draws decides whether one
  // stands there.
  billboard: Point;
  // The telegraph wire: its left end and its length.
  wire: { at: Point; length: number };
}

// The slots given so far, by name: what public/layout.json holds. A slot is
// a place in a row (board 2, platform 4), not a position.
export interface Slots {
  depots: Record<string, number>;
  // By depot, then by flow.
  flows: Record<string, Record<string, number>>;
  // By `${depot}/${flow}`, then by stage.
  stages: Record<string, Record<string, number>>;
  peers: Record<string, number>;
  towers: Record<string, number>;
}

// The stages of a flow in the order a bead travels them: breadth first along
// the transitions from the first stage, then what no transition reaches, then
// the terminal stages, so the track ends where a bead does. A siding has its
// place in this order too: it stands off the line, beside that place.
export function travelOrder(flow: Flow): string[] {
  const known = new Map(flow.stages.map((s) => [s.stage, s]));
  const seen = new Set<string>();
  const queue = flow.stages.slice(0, 1).map((s) => s.stage);
  for (let q = 0; q < queue.length; q++) {
    const name = queue[q]!;
    if (seen.has(name)) continue;
    seen.add(name);
    for (const next of known.get(name)?.next ?? []) {
      if (known.has(next) && !seen.has(next)) queue.push(next);
    }
  }
  const order = [...seen, ...flow.stages.map((s) => s.stage).filter((n) => !seen.has(n))];
  const terminal = (n: string) => known.get(n)?.terminal === true;
  return [...order.filter((n) => !terminal(n)), ...order.filter(terminal)];
}

// The names that have a slot keep it; the others take the slots after the
// last one given, in the order they come. A slot once given is not given
// again, so what left the yard leaves a gap and finds its place if it returns.
// A flow's stages are seated by seatStages, not here.
function seat(taken: Record<string, number> | undefined, names: string[]): Record<string, number> {
  const out: Record<string, number> = { ...taken };
  let free = Math.max(-1, ...Object.values(out)) + 1;
  for (const name of names) {
    if (!Object.hasOwn(out, name)) out[name] = free++;
  }
  return out;
}

// A flow's stages, in travel order. The remembered slots are kept while they
// are exactly these stages in this order, so a gap in a flow that did not
// change stays, and the platforms still run in that order. Otherwise the
// stages are seated again from slot 0: a stage that left is dropped, and the
// track closes up. The caller's record is not written.
function seatStages(taken: Record<string, number> | undefined, flow: Flow): Record<string, number> {
  const order = travelOrder(flow);
  const memory = taken ?? {};
  const same = order.every((name) => Object.hasOwn(memory, name)) && Object.keys(memory).length === order.length;
  if (same) {
    const slots = order.map((name) => memory[name]!);
    const bySlot = [...order].sort((a, b) => memory[a]! - memory[b]!);
    if (new Set(slots).size === order.length && bySlot.every((name, i) => name === order[i])) return { ...memory };
  }
  return Object.fromEntries(order.map((name, i) => [name, i]));
}

// A slot for every depot, flow, stage, peer and provider of the yard: the
// remembered one, else the next free one in order of first sight (depots,
// flows and peers as the yard lists them, providers as its groups and then
// its crew name them). A flow's stages are seated in the order a bead
// travels them. What memory holds and the yard does not is kept, except a
// stage a flow no longer has: that flow's track closes up.
export function place(yard: Yard, memory: Partial<Slots> = {}): Slots {
  const out: Slots = {
    depots: seat(memory.depots, yard.depots.map((d) => d.name)),
    flows: { ...memory.flows },
    stages: { ...memory.stages },
    peers: seat(memory.peers, yard.peers.map((p) => p.name)),
    towers: seat(memory.towers, providers(yard)),
  };
  for (const { depot, flows } of yard.flows) {
    out.flows[depot] = seat(out.flows[depot], flows.map((f) => f.name));
    for (const flow of flows) {
      const id = `${depot}/${flow.name}`;
      out.stages[id] = seatStages(out.stages[id], flow);
    }
  }
  return out;
}

// A human stage is a siding, except the one a flow starts at: the backlog is
// where the track begins, not a place off it.
export function isSiding(flow: Flow, k: number): boolean {
  return k > 0 && flow.stages[k]?.human === true;
}

// Where a flow's held beads stand: its first siding, if it has one.
export function holdStage(flow: Flow): string | undefined {
  return flow.stages.find((_, k) => isSiding(flow, k))?.stage;
}

// The flow a bead of this type travels: the depot's flow for the type, else
// its default flow (the one for no type), else its first.
export function flowIndex(flows: Flow[], type: string): number {
  const typed = flows.findIndex((f) => f.type === type);
  if (typed >= 0) return typed;
  const plain = flows.findIndex((f) => f.type === undefined);
  return plain >= 0 ? plain : 0;
}

// The groups with a shed at a stage: those a route sends the stage's beads
// to, the plain route's first, then the special ones (a label, a higher
// priority) in match order. Each group once.
export function shedGroups(yard: Yard, depot: string, flow: Flow, stage: string): string[] {
  const matching = yard.routes
    .filter((r) => r.stage === stage)
    .filter((r) => r.depot === undefined || r.depot === depot)
    .filter((r) => r.type === undefined || r.type === flow.type);
  // sort is stable: routes of one priority keep their match order.
  const ordered = [...matching].sort((a, b) => a.priority - b.priority);
  return [...new Set(ordered.map((r) => r.group))];
}

// What houses a group: by its runner, and for a crew by its name.
export function shedKind(group: Group | undefined): ShedKind {
  if (group?.runner === "manual") return "station";
  // A group the yard does not list is a works too: something takes its beads.
  if (group === undefined || group.runner === "exec") return "works";
  return group.name.includes("review") ? "office" : "hut";
}

// The group whose crew works a stage, where its platform may have bays: only
// the stage's own group, as the stage names it, so a group that a route sends
// beads to and no stage names has a shed and no more. A group of people or of
// scripts has none.
function crewOf(yard: Yard, flow: Flow, stage: string): Group | undefined {
  const group = yard.groups.find((g) => g.name === flow.stages.find((s) => s.stage === stage)?.group);
  return group !== undefined && ["hut", "office"].includes(shedKind(group)) ? group : undefined;
}

// How many bays a stage's platform has: one for each unit of its crew's limit,
// up to BAYS, and at least the rail it stands on. By the limit alone: a page
// draws bays on a placed track only (layout), and the replay counts them with
// this, so a wagon keeps the bay it took (Bead.bay) and the two agree.
export function bayCount(yard: Yard, depot: string, flowName: string, stage: string): number {
  const flow = yard.flows.find((f) => f.depot === depot)?.flows.find((f) => f.name === flowName);
  const crew = flow && crewOf(yard, flow, stage);
  return Math.max(1, Math.min(BAYS, crew?.limit ?? 1));
}

// Oldest first, so a bead that arrives later stands behind the ones there.
function byAge(a: Bead, b: Bead): number {
  return a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

// A session that ended badly sits at its bead, no longer at work.
const sat = (b: Bead): boolean => b.working !== true && seats(b.fault);
// A bead a crew's session is at, at work or sat after a bad end.
const crewed = (groups: ReadonlyMap<string, Group>, b: Bead): boolean =>
  (b.working === true || sat(b)) && ["hut", "office"].includes(shedKind(groups.get(b.group ?? "")));

// The beads of a platform in the order they take its slots. A session at work
// takes a slot before a bead that only stands, so its figure works at a wagon.
// One that sits after a bad end does not. Within each, oldest first.
export function forSlots(groups: ReadonlyMap<string, Group>, beads: Bead[]): Bead[] {
  const session = (b: Bead) => crewed(groups, b) && !sat(b);
  const aged = [...beads].sort(byAge);
  return [...aged.filter(session), ...aged.filter((b) => !session(b))];
}

// now is the time the picture is of, for the wagons' ages: when the snapshot
// was taken, or where a replay stands. gates are the works' at that time, by
// their buildings' keys: the snapshot has none, a replay's state does.
// stations are the sources the page draws a line for (?sources=), below the
// peers' lines. placed are the rail middles of platforms the page has put
// where it likes, on the grid (pieces.ts), by the platform's key: the
// sandbox's, where a visitor places a stage. A flow with a main-line platform
// in it, and no siding stage, is a placed track: its platforms stand where they
// were put, those not put where their slots have them, and its main line runs
// through them from track pieces (Track.path). Any other flow is laid as it
// ever was, whatever placed holds. The yard page places nothing.
export function layout(yard: Yard, memory: Partial<Slots> = {}, now: number = Date.parse(yard.taken_at), gates: Record<string, Gate> = {}, stations: string[] = [], placed: Record<string, Point> = {}): Layout {
  const slots = place(yard, memory);
  const out: Layout = {
    boards: [],
    tracks: [],
    sidings: [],
    platforms: [],
    sheds: [],
    work: [],
    vehicles: [],
    counts: [],
    lamps: [],
    boxes: [],
    towers: [],
    peers: [],
    billboard: { x: BILLBOARD_X, z: PEER_Z },
    wire: { at: { x: BOARD_X, z: WIRE_Z }, length: 0 },
  };
  const groups = new Map<string, Group>(yard.groups.map((g) => [g.name, g]));
  const open = new Set(yard.beads.map((b) => b.id));
  // A wagon whose train is open is coupled behind it, not at its own platform.
  const coupled = (b: Bead) => b.train !== undefined && open.has(b.train);
  // Every building a route asks for, with its board and the slots of its
  // platform: a crew keeps only the first of its own on a board, below.
  const sheds: { shed: Shed; depot: string; rank: number[] }[] = [];
  let right = 0;

  // A board's depth: the slots its flows stand in, gaps and all, at least
  // three. Each board starts where the one above ends, a gap on, so a depot's
  // top is the boards and gaps above it; what left leaves a board of three.
  const depths = new Map<string, number>();
  for (const depot of yard.depots) {
    const flowSlots = Object.values(slots.flows[depot.name] ?? {});
    const tracks = flowSlots.length > 0 ? Math.max(...flowSlots) + 1 : 1;
    depths.set(depot.name, BOARD_HEAD + Math.max(tracks, FLOWS_PER_BOARD) * FLOW_PITCH);
  }
  const tops = new Map<string, number>();
  const bySlot = [...yard.depots].sort((a, b) => slots.depots[a.name]! - slots.depots[b.name]!);
  let cursor = 0;
  let prev = -1;
  for (const depot of bySlot) {
    const slot = slots.depots[depot.name]!;
    cursor += (slot - prev - 1) * DEPOT_PITCH;
    tops.set(depot.name, cursor);
    cursor += depths.get(depot.name)! + BOARD_GAP;
    prev = slot;
  }

  yard.depots.forEach((depot) => {
    const flows = yard.flows.find((f) => f.depot === depot.name)?.flows ?? [];
    const top = tops.get(depot.name)!;
    const beads = yard.beads.filter((b) => b.depot === depot.name);
    // How far the board reaches: its last platform, and where a placed track
    // runs, right and down.
    let stages = 1;
    let farX = -Infinity;
    let farZ = -Infinity;

    flows.forEach((flow, j) => {
      const track = slots.flows[depot.name]![flow.name]!;
      const z = top + FIRST_TRACK_Z + track * FLOW_PITCH;
      const id = `${depot.name}/${flow.name}`;
      const here = beads.filter((b) => flowIndex(flows, b.type) === j);
      const platform = (stage: string) => slots.stages[id]![stage]!;
      // A held bead is shunted into the siding, whatever its stage.
      const held = holdStage(flow);
      const stands = (b: Bead) => (b.hold === true && held !== undefined ? held : b.stage);
      // Whether the page put a stage's platform somewhere. A flow with one put
      // and no siding stage is a placed track: the pieces make a main line and
      // have no points to branch a siding from, so a flow with a siding is laid
      // as ever, whatever is put.
      const put = (stage: string) => Object.hasOwn(placed, `${id}/${stage}`);
      const placing = flow.stages.every((_, k) => !isSiding(flow, k)) && flow.stages.some((s) => put(s.stage));
      // The middle of a platform's rail: where it was put on a placed track,
      // else in its slot, on the track's line.
      const spot = (stage: string): Point => (placing && put(stage) ? placed[`${id}/${stage}`]! : { x: platform(stage) * STAGE_PITCH, z });

      // The main line runs from the first platform to the last one on it.
      let last = 0;
      flow.stages.forEach((stage, k) => {
        stages = Math.max(stages, platform(stage.stage) + 1);
        if (!isSiding(flow, k)) last = Math.max(last, platform(stage.stage));
      });
      // The group whose crew works a stage, where its platform has bays: only
      // on a placed track.
      const workers = (stage: string): Group | undefined => (placing ? crewOf(yard, flow, stage) : undefined);
      // How many bays a platform has: on a placed track, as many as its crew's
      // limit gives it (bayCount), and the rail alone elsewhere.
      const wideAt = (stage: string): number => (placing ? bayCount(yard, depot.name, flow.name, stage) : 1);
      // A placed track begins at its first piece's left end and ends at its
      // last piece's right end, and its path runs between, past the headshunt.
      // A piece reaches as far either side of its middle as its bays make it.
      const order = placing ? travelOrder(flow) : [];
      const middles = order.map(spot);
      const halves = order.map((stage) => half(wideAt(stage)));
      const first = middles[0];
      const end = middles.at(-1);
      const start: Point = first ? { x: first.x - halves[0]!, z: first.z } : { x: -STAGE_PITCH / 2, z };
      const path = placing ? through(middles, HEADSHUNT, halves) : undefined;
      for (const p of path ?? []) {
        farX = Math.max(farX, p.x);
        farZ = Math.max(farZ, p.z);
      }
      const lanes = order.flatMap((stage, i) => bays(middles[i]!, wideAt(stage)));
      out.tracks.push({
        key: id,
        depot: depot.name,
        flow: flow.name,
        ...(flow.type !== undefined ? { type: flow.type } : {}),
        at: start,
        length: end ? end.x + halves.at(-1)! - start.x : (last + 1) * STAGE_PITCH,
        park: { x: start.x + PARK_X, z: start.z },
        ...(path !== undefined ? { path } : {}),
        ...(lanes.length > 0 ? { bays: lanes } : {}),
      });

      flow.stages.forEach((stage, k) => {
        const { x, z: line } = spot(stage.stage);
        const siding = isSiding(flow, k);
        const key = `${id}/${stage.stage}`;
        const rail = line + (siding ? SIDING_Z : 0);
        const front = { x: x + SLOT_PITCH, z: rail };
        const platformZ = line + (siding ? SIDING_PLATFORM_Z : PLATFORM_Z);
        // Its bays, the rail it stands on the first: where a wagon being worked
        // stands in each, at the front's x. Each is a step of the grid further
        // from the slab than the one before.
        const wide = wideAt(stage.stage);
        const fronts = Array.from({ length: wide }, (_, i): Point => ({ x: front.x, z: rail - i * GRID }));
        const piece: [Point, Point] = [{ x: x - half(wide), z: rail }, { x: x + half(wide), z: rail }];
        out.platforms.push({
          key,
          depot: depot.name,
          flow: flow.name,
          stage: stage.stage,
          at: { x, z: platformZ },
          front,
          ...(placing ? { piece } : {}),
          ...(wide > 1 ? { bays: fronts } : {}),
          siding,
          terminal: stage.terminal === true,
          signal: stage.stage === "review",
        });
        if (siding) {
          out.sidings.push({
            key,
            depot: depot.name,
            flow: flow.name,
            at: { x: x - PLATFORM_LENGTH / 2, z: rail },
            length: PLATFORM_LENGTH,
          });
        }

        const standing = here.filter((b) => stands(b) === stage.stage).sort(byAge);

        // What stands at the platform: the first train with its wagons, or
        // three beads, a session at work ahead of one that only stands. A
        // count says what is not drawn. With bays the first beads stand one at
        // the front of each, and behind the first of them, on the rail, the next
        // two, where slots 1 and 2 are: a platform with one bay is as it ever was.
        const loose = standing.filter((b) => !coupled(b));
        const trains = loose.filter((b) => b.type === "train");
        const slot = (s: number): Point => ({ x: front.x - s * SLOT_PITCH, z: rail });
        const count = { x: x - PLATFORM_LENGTH / 2, z: rail };
        const train = trains[0];
        // The bead drawn in each slot here, and where its wagon stands.
        const drawn: Bead[] = [];
        const stood = new Map<Bead, Point>();
        // A fault is seen at the wagon unless a figure sits there for it, or
        // it is the platform's: no route from here.
        // It weathers by its own stage, wherever it stands: a wagon coupled
        // to a train, or held in the siding, is not at its stage's platform.
        const stand = (v: Vehicle) => {
          const b = v.bead;
          const lamp = b.fault !== undefined && b.fault.kind !== "unrouted" && !(sat(b) && crewed(groups, b));
          const waits = flows[flowIndex(flows, b.type)]?.stages.find((s) => s.stage === b.stage)?.human === true;
          const days = waits ? age(b, now) : undefined;
          const step = days !== undefined ? weather(days) : undefined;
          out.vehicles.push({
            ...v,
            ...(b.hold === true ? { chocked: true } : {}),
            ...(lamp ? { lamp: true } : {}),
            ...(days !== undefined ? { age: days } : {}),
            ...(step !== undefined ? { weather: step } : {}),
          });
          drawn.push(b);
          stood.set(b, v.at);
        };
        if (train !== undefined) {
          stand({ key: train.id, bead: train, kind: "locomotive", platform: key, at: slot(0) });
          const wagons = forSlots(groups, yard.beads.filter((b) => b.train === train.id));
          wagons.slice(0, SLOTS).forEach((b, s) => {
            stand({ key: b.id, bead: b, kind: "wagon", platform: key, at: slot(s + 1) });
          });
          if (wagons.length > SLOTS) {
            out.counts.push({ key: `${key}#wagons`, platform: key, at: slot(SLOTS + 1), more: wagons.length - SLOTS, of: "wagons" });
          }
          // Whatever else is here stands unseen behind the train.
          if (trains.length > 1) {
            out.counts.push({ key: `${key}#trains`, platform: key, at: count, more: trains.length - 1, of: "trains" });
          }
          const rest = loose.length - trains.length;
          if (rest > 0) {
            out.counts.push({ key: `${key}#beads`, platform: key, at: count, more: rest, of: "beads" });
          }
        } else {
          const shown = wide + SLOTS - 1;
          // Where a bead may stand, in order: each bay's front, then behind the
          // first, on the rail. A bead holds the bay the replay put it in
          // (Bead.bay), so one that leaves moves no other. The rest, in the order
          // of slots, take the bays no one holds, lowest first, then the rail.
          const ranked = forSlots(groups, loose);
          const spots = [...fronts, ...Array.from({ length: SLOTS - 1 }, (_, i) => slot(i + 1))];
          const held = fronts.map((_, i) => (wide > 1 ? ranked.find((b) => b.bay === i) : undefined));
          const rest = ranked.filter((b) => !held.includes(b));
          spots.forEach((at, i) => {
            const b = held[i] ?? rest.shift();
            if (b !== undefined) stand({ key: b.id, bead: b, kind: "wagon", platform: key, at });
          });
          if (loose.length > shown) {
            out.counts.push({ key: `${key}#beads`, platform: key, at: count, more: loose.length - shown, of: "beads" });
          }
        }
        // The bays a group could use that are not drawn, at the left end of the last.
        const more = (workers(stage.stage)?.limit ?? 0) - BAYS;
        if (more > 0) {
          out.counts.push({ key: `${key}#bays`, platform: key, at: { x: x - PIECE, z: fronts.at(-1)!.z }, more, of: "bays" });
        }

        // On the slab's left end, where the count is; the signal has the right.
        if (standing.some((b) => b.fault?.kind === "unrouted")) {
          out.lamps.push({ key: `${key}#unrouted`, platform: key, at: { x: x - PLATFORM_LENGTH / 2 + LAMP_X, z: platformZ } });
        }

        // Buildings stand beyond the platform, away from the track; a crew's
        // places are in rows from its door's corner, the first place nearest.
        const away: 1 | -1 = siding ? -1 : 1;
        const middle = line + (siding ? SIDING_SHED_Z : SHED_Z);
        const ground = middle - away * GROUND_Z;
        shedGroups(yard, depot.name, flow, stage.stage).forEach((name, n) => {
          const group = groups.get(name);
          const kind = shedKind(group);
          const limit = group?.limit ?? 0;
          const at = { x: x - PLATFORM_LENGTH / 2 + SHED_WIDTH / 2 + n * SHED_PITCH, z: middle };
          const places: Place[] = [];
          const row = kind === "hut" || kind === "office" ? limit : 0;
          for (let p = 0; p < row; p++) {
            places.push({
              key: `${key}/${name}#${p}`,
              at: {
                x: at.x + SHED_WIDTH / 2 + PLACE_X + (p % PLACE_FILES) * PLACE_PITCH,
                z: at.z - away * (PLACE_Z - Math.floor(p / PLACE_FILES) * PLACE_PITCH),
              },
            });
          }
          const shed = shedKey(depot.name, flow.name, stage.stage, name);
          const gate = kind === "works" && Object.hasOwn(gates, shed) ? gates[shed] : undefined;
          sheds.push({
            shed: { key: shed, group: name, platform: key, kind, at, away, runner: group?.runner ?? "", limit, places, ...(gate ? { gate } : {}) },
            depot: depot.name,
            rank: [track, platform(stage.stage), n],
          });
        });

        // A session of a crew is a figure at work here, beside its wagon: on
        // the platform's edge, level with it, for a wagon on the rail; and
        // for a wagon in a bay, on that bay's track at the wagon's right end,
        // the end the camera sees, so the wagon of a bay nearer the reader
        // does not hide it, and STEP_X further right for each bay behind the
        // first, so that the figure of a bay nearer does not either. There the
        // wagon lies straight to its left, and it faces it (looks). Or at
        // the platform's left end when its wagon is only counted, or stands
        // past the slab behind a train. A bead people work, and one a script
        // works, is no figure's; nor is a wagon behind a train that stands
        // elsewhere, or is not drawn. A session that ended badly left its
        // figure where it worked.
        let tail = 0;
        // Every wagon of a platform with bays stands alongside its slab, the
        // fourth bay's too; behind a train the fourth vehicle stands past it.
        const inBays = wide > 1 && train === undefined;
        const worked = [...drawn, ...standing.filter((b) => !coupled(b) && !drawn.includes(b))];
        for (const b of worked.filter((m) => crewed(groups, m))) {
          const s = drawn.indexOf(b);
          const wagon = stood.get(b);
          const beside = wagon !== undefined && (inBays || s < SLOTS);
          // A wagon off the rail stands in a bay: the one whose front it is.
          const offRail = beside && wagon.z !== rail;
          const bay = offRail ? fronts.findIndex((f) => f.z === wagon.z) : 0;
          const wx = offRail ? wagon.x + END_X + (bay - 1) * STEP_X : beside ? wagon.x : x - PLATFORM_LENGTH / 2 + TAIL_X + tail++ * TAIL_PITCH;
          const wz = offRail ? wagon.z : platformZ - away * WORK_Z;
          out.work.push({
            key: b.id,
            bead: b,
            group: b.group!,
            platform: key,
            ...(beside ? { slot: s } : {}),
            at: { x: wx, z: wz },
            gate: { x: wx, z: ground },
            reach: away === 1 ? -1 : 1,
            ...(offRail ? { looks: { x: wagon.x, z: wagon.z } } : {}),
            ...(sat(b) ? { sat: true } : {}),
          });
        }
      });
    });

    // A placed track's board holds its path, and a half pitch beyond it as a
    // board has beyond its last piece. It grows right and down, and moves no
    // board below: a track may reach over another depot's.
    const width = Math.max(stages * STAGE_PITCH, farX + STAGE_PITCH / 2) - BOARD_X;
    right = Math.max(right, BOARD_X + width);
    out.boards.push({
      key: depot.name,
      depot: depot.name,
      at: { x: BOARD_X, z: top },
      width,
      depth: Math.max(depths.get(depot.name)!, farZ + STAGE_PITCH / 2 - top),
    });
  });

  // What waits for what, in the order of the edges: said on the wagon that
  // waits, the same wherever its blocker stands. A wagon that is not drawn
  // has nothing to say it on.
  const wagons = new Map(out.vehicles.map((v) => [v.key, v]));
  const beads = new Map(yard.beads.map((b) => [b.id, b]));
  for (const { from, to } of yard.edges ?? []) {
    const blocker = beads.get(from);
    const wagon = wagons.get(to);
    if (blocker === undefined || wagon === undefined) continue;
    wagon.waits = [...(wagon.waits ?? []), { on: from, depot: blocker.depot, stage: blocker.stage }];
  }

  // A crew has one building on a board: at the platform of the lowest slots
  // there, so what is added to the board later takes it nowhere else. A group
  // is the yard's, but a board shows where its crews come from, and a walk
  // stays on it.
  const before = (a: number[], b: number[]) => {
    const i = a.findIndex((v, k) => v !== b[k]);
    return i >= 0 && a[i]! < b[i]!;
  };
  for (const { shed, depot, rank } of sheds) {
    const crew = shed.kind === "hut" || shed.kind === "office";
    const first = crew && !sheds.some((o) => o.shed.group === shed.group && o.depot === depot && o.shed !== shed && before(o.rank, rank));
    if (!crew || first) out.sheds.push(shed);
  }

  yard.crew.forEach((member, c) => {
    out.boxes.push({ key: `crew/${member.name}`, name: member.name, at: { x: c * CREW_PITCH, z: CREW_Z } });
  });
  for (const provider of providers(yard)) {
    out.towers.push({ key: `tower/${provider}`, provider, at: { x: TOWER_X - slots.towers[provider]! * CREW_PITCH, z: CREW_Z } });
  }
  yard.peers.forEach((peer) => {
    out.peers.push({
      key: `peer/${peer.name}`,
      name: peer.name,
      at: { x: 0, z: PEER_Z - slots.peers[peer.name]! * PEER_PITCH },
      length: PEER_LENGTH,
    });
  });
  // A source's station: a line like a peer's, below the peers' lines, each
  // once; one a peer's line already goes to is that line. Sources match
  // case-insensitively: the line keeps the lower case.
  const drawn = new Set(yard.peers.map((p) => p.name.toLowerCase()));
  let rank = Math.max(-1, ...Object.values(slots.peers));
  for (const station of stations) {
    const name = station.toLowerCase();
    if (drawn.has(name)) continue;
    drawn.add(name);
    out.peers.push({ key: `source/${name}`, name, source: true, at: { x: 0, z: PEER_Z - ++rank * PEER_PITCH }, length: PEER_LENGTH });
  }
  // A slot of its own below those, as a station takes: what left the yard
  // keeps its slot above it, and a source's station its own.
  out.billboard.z = PEER_Z - ++rank * PEER_PITCH;
  out.wire.length = Math.max(right, yard.crew.length * CREW_PITCH) - BOARD_X;
  return out;
}

// Where every element of a layout is, by its key: what must not move when
// the structure grows or its order changes.
export function positions(l: Layout): Map<string, Point> {
  const at = new Map<string, Point>();
  const put = (kind: string, key: string, p: Point) => at.set(`${kind}:${key}`, p);
  l.boards.forEach((e) => put("board", e.key, e.at));
  l.tracks.forEach((e) => put("track", e.key, e.at));
  l.sidings.forEach((e) => put("siding", e.key, e.at));
  l.platforms.forEach((e) => put("platform", e.key, e.at));
  l.sheds.forEach((e) => {
    put("shed", e.key, e.at);
    e.places.forEach((b) => put("place", b.key, b.at));
  });
  l.work.forEach((e) => put("work", e.key, e.at));
  l.vehicles.forEach((e) => put("vehicle", e.key, e.at));
  l.counts.forEach((e) => put("count", e.key, e.at));
  l.lamps.forEach((e) => put("lamp", e.key, e.at));
  l.boxes.forEach((e) => put("box", e.key, e.at));
  l.towers.forEach((e) => put("tower", e.key, e.at));
  l.peers.forEach((e) => put("peer", e.key, e.at));
  // No billboard: it follows the peers' last slot, so a new peer moves it.
  put("wire", "wire", l.wire.at);
  return at;
}

// The figures of a layout: every crew's, each at its place before a door or
// at work on a bead of its group, and the yard's crew members at their signal
// boxes. A building has the work of its own board only, so a figure walks
// from its board's door to the wagon and back, never from one board to
// another. before is the figures as they were: a session keeps the figure it
// has, so the end of another sends that one home and no one else anywhere. A
// new session takes the first figure at home; one more than the places drawn
// has none.
//
// The group's sessions are one pool for the whole yard, and each of its
// buildings shows that pool from where it stands: as many idle before the
// door as the group may still start, the limit less all who are out, on
// whatever board. So a group on several boards has more figures than its
// limit, an idle crew at every door: the price of a board that shows by
// itself where its crews come from. The places left empty for those out on
// another board are the last ones free, so nobody steps aside for them.
//
// A session that ended badly is not out, so its figure is one more than the
// places: it sits at the bead under a key of its own (satKey), back to the
// wagon, and the place it came from is free for the next session.
export function people(l: Layout, before: readonly Person[] = []): Person[] {
  const out: Person[] = [];
  const board = new Map(l.platforms.map((p) => [p.key, p.depot]));
  for (const shed of l.sheds) {
    const all = l.work.filter((w) => w.group === shed.group && board.get(w.platform) === board.get(shed.platform));
    const outfit = shed.kind === "office" ? "reviewer" : "builder";
    for (const w of all.filter((w) => w.sat)) {
      const faces = w.reach === 1 ? -1 : 1;
      // Back to its wagon, which lies along x for one in a bay as it does along z on the rail.
      const looks = w.looks && { x: 2 * w.at.x - w.looks.x, z: w.looks.z };
      out.push({ key: satKey(w.key), outfit, group: shed.group, at: w.at, gate: w.gate, faces, ...(looks ? { looks } : {}), platform: w.platform, bead: w.bead, sat: true });
    }
    const here = all.filter((w) => !w.sat);
    const sessions = new Map(here.map((w) => [w.key, w]));
    const kept = new Map<string, Work>();
    for (const p of before) {
      const work = p.bead && sessions.get(p.bead.id);
      if (!work || !shed.places.some((place) => place.key === p.key)) continue;
      kept.set(p.key, work);
      sessions.delete(work.key);
    }
    const fresh = [...sessions.values()];
    let idle = shed.limit - atWork(l, shed.group);
    for (const place of shed.places) {
      const work = kept.get(place.key) ?? fresh.shift();
      if (!work && idle-- <= 0) continue;
      out.push({
        key: place.key,
        outfit,
        group: shed.group,
        at: work?.at ?? place.at,
        gate: work?.gate ?? { x: place.at.x, z: shed.at.z - shed.away * GROUND_Z },
        faces: work?.reach ?? 1,
        ...(work?.looks ? { looks: work.looks } : {}),
        ...(work ? { platform: work.platform, bead: work.bead } : {}),
      });
    }
  }
  // Before its box, on the side of the yard.
  for (const box of l.boxes) {
    const at = { x: box.at.x, z: box.at.z + BOX_FRONT_Z };
    out.push({ key: box.key, outfit: "crew", at, gate: at, faces: 1 });
  }
  return out;
}

// The key of the figure sat at a bead.
export function satKey(bead: string): string {
  return `sat/${bead}`;
}

// How many of a group's sessions are at work, in the whole yard: what each of
// its buildings' signs says. One that ended is not at work, though its figure
// still sits there.
export function atWork(l: Layout, group: string): number {
  return l.work.filter((w) => w.group === group && !w.sat).length;
}
