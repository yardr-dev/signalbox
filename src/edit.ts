// What a visitor to the sandbox page does to a yard, as pure functions over
// its description (src/demo.ts): where a stage can be added, which platforms
// were added, which gap or platform a place is on, and the description with a
// stage added, renamed or taken off. Nothing here draws or plays: the page
// asks where (between, platformAt, added, pressed), changes the description
// (addStage, renameStage, removeStage) and plays the day again.

import { leads, step, type Description, type Group, type Spec } from "./demo";
import { flowIndex, isSiding, PLATFORM_LENGTH, PLATFORM_WIDTH, travelOrder, type Layout, type Platform, type Point, type Track } from "./layout";
import type { Flow, Route, Stage } from "./yard";

// What runs a stage: a session of an agent, a person, or a script.
export const KINDS = ["agent", "person", "script"] as const;
export type Kind = (typeof KINDS)[number];

// A stage to add to a track, between two of its platforms.
export interface Addition {
  depot: string;
  // The flow's name: the name of the track.
  flow: string;
  after: string;
  before: string;
  kind: Kind;
  name: string;
}

// An edit the yard does not take, and why, in words the page shows as they
// are.
export class Refusal extends Error {
  constructor(reason: string) {
    super(reason);
    this.name = "Refusal";
  }
}

// A stage's name, as yardr takes one.
const NAME = /^[a-z][a-z0-9-]*$/;
const NAME_RULE = "A stage name starts with a letter, then has lower case letters, figures and hyphens";

// The minutes a bead stands at a stage that was added: long enough to see.
const MINUTES = 4;

// The group of a stage, by what runs it. A group of agents is of the kind the
// demo's reviewers are, so the towers of the quota stay as they were.
const GROUPS: Record<Kind, (name: string) => Group> = {
  agent: (name) => ({ name, runner: "herdr", limit: 2, config: { kind: "claude" } }),
  person: (name) => ({ name, runner: "manual", limit: 2, members: ["visitor"] }),
  script: (name) => ({ name, runner: "exec", limit: 2 }),
};

// The depot a bead belongs to: its id up to the last dash.
const depotOf = (bead: Spec) => bead.id.slice(0, bead.id.lastIndexOf("-"));

// The platforms of a track's main line, in the order a bead travels them: a
// siding stands off it.
function line(track: Flow): string[] {
  return travelOrder(track).filter((name) => !isSiding(track, track.stages.findIndex((s) => s.stage === name)));
}

// A step of a plan that says where it goes on to, as `to`: the way on a
// step names, after its outcome.
function redirect(text: string, from: string, to: string): string {
  return text
    .split(" ")
    .map((word) => (word.includes(">") && word.split(">")[1] === from ? `${word.split(">")[0]}>${to}` : word))
    .join(" ");
}

// A step of a plan for a stage that is called `to` now: the stage it stands
// at, and the way on it names.
function renamed(text: string, from: string, to: string): string {
  const [at = "", ...words] = redirect(text, from, to).split(" ");
  return [at === from ? to : at, ...words].join(" ");
}

// The flows of a depot, and the one of them a visitor means: its track.
function trackOf(description: Description, depot: string, name: string): { flows: Flow[]; track: Flow } {
  const flows = description.flows[depot] ?? [];
  const track = flows.find((f) => f.name === name);
  if (track === undefined) throw new Refusal(`${depot} has no track named ${name}`);
  return { flows, track };
}

// Whether a bead goes along a track: it is of the depot, and its type takes
// this flow.
const travels = (bead: Spec, depot: string, flows: Flow[], track: Flow) => depotOf(bead) === depot && flows[flowIndex(flows, bead.type ?? "task")] === track;

// Stage names are what routes go by, and a route names a depot: a name that
// another track of the depot has would route its platform here too.
function vacant(flows: Flow[], depot: string, name: string) {
  if (flows.some((f) => f.stages.some((s) => s.stage === name))) throw new Refusal(`${depot} has a stage named ${name} already`);
}

// The yard looks a group up by its name, so a second of a name would take the
// first one's place: its runner, its limit and its building.
function vacantGroup(description: Description, group: string) {
  if (description.groups.some((g) => g.name === group)) throw new Refusal(`The yard has a group named ${group} already`);
}

// The stage of a track a visitor means to change, and the stage it leads to
// first. The ends of the track stay as they are: the stage where it begins,
// and the one where a bead leaves it. A stage that came with the yard stays
// too. Its group may be shared with other stages and depots, and its routes
// may name another depot, so a change to them would reach past the stage. The
// group addStage gives a stage is its own, `<depot>-<stage>`, and that name is
// how a stage a visitor added is told from the rest.
function stageToChange(track: Flow, depot: string, stage: string): { at: Stage; way: string } {
  const at = track.stages.find((s) => s.stage === stage);
  if (at === undefined) throw new Refusal(`${track.name} has no stage named ${stage}`);
  if (at === track.stages[0]) throw new Refusal(`${stage} begins the track, and its ends stay as they are`);
  const [way] = at.next ?? [];
  if (at.terminal === true || way === undefined) throw new Refusal(`${stage} ends the track, and its ends stay as they are`);
  if (at.group !== `${depot}-${stage}`) throw new Refusal(`${stage} came with the yard, and only a stage you added can change`);
  return { at, way };
}

// The description with a stage added to a track, between two neighbouring
// platforms of it. The stage stands in the flow after `after`, which leads on
// to it instead of `before`, and it leads to `before`. It has a group of its
// own, `<depot>-<name>`, and the route to it. renameStage keeps the group named
// for the stage, and stageToChange tells by that name that a visitor added the
// stage. Every bead that went from `after` to `before` on the day goes by the
// new stage, and stands there MINUTES. The description given is not changed.
export function addStage(description: Description, add: Addition): Description {
  const { depot, after, before, kind, name } = add;
  if (!NAME.test(name)) throw new Refusal(NAME_RULE);
  if (!KINDS.includes(kind)) throw new Refusal(`A stage is run by an agent, a person or a script, not by ${kind}`);
  const { flows, track } = trackOf(description, depot, add.flow);
  vacant(flows, depot, name);
  const group = `${depot}-${name}`;
  vacantGroup(description, group);

  const stages = line(track);
  const at = stages.indexOf(after);
  if (at < 0 || stages[at + 1] !== before) throw new Refusal(`${after} and ${before} are not next to each other on this track`);
  const from = track.stages.find((s) => s.stage === after);
  if (from?.next?.includes(before) !== true) throw new Refusal(`No bead goes from ${after} to ${before} on this track`);

  // The new stage follows its neighbour in the list, as it does on the track.
  const added: Stage = { stage: name, group, next: [before] };
  const standing = track.stages.flatMap((s): Stage[] => (s.stage === after ? [{ ...s, next: (s.next ?? []).map((n) => (n === before ? name : n)) }, added] : [s]));
  // A route for the stage, narrowed to the track's type as a typed flow's are.
  const route: Route = { stage: name, group, priority: 0, depot, ...(track.type !== undefined ? { type: track.type } : {}) };

  // The beads of this track that went from `after` to `before`: a step at
  // `after` that goes on there, held ones aside, is followed by a step at the
  // new stage. A step that names the way on names the new stage now.
  const beads = description.beads.map((bead): Spec => {
    if (!travels(bead, depot, flows, track)) return bead;
    const plan = bead.plan.flatMap((text) => {
      const here = step(text, () => 0);
      if (here.stage !== after || here.hold === true || leads(from, here) !== before) return [text];
      return [redirect(text, before, name), `${name} ${MINUTES}`];
    });
    return { ...bead, plan };
  });

  return {
    ...description,
    flows: { ...description.flows, [depot]: flows.map((f) => (f === track ? { ...f, stages: standing } : f)) },
    // At the end of the list: a group put among them could change which
    // provider is met first, and with it where the towers stand.
    groups: [...description.groups, GROUPS[kind](group)],
    routes: [...description.routes, route],
    beads,
  };
}

// A stage of a track, by where it stands: the one to take off the track.
export interface Removal {
  depot: string;
  // The flow's name: the name of the track.
  flow: string;
  stage: string;
}

// The description with a stage taken off its track, as addStage put it on. It
// acts on a stage a visitor added and refuses any other. Each stage that led to
// it leads to what it led to instead, and none of them leads to itself or twice
// to one stage. Its steps are gone from every plan, and a step that names it as
// the way on names what it led to first. Its group goes, and the routes to the
// group. Where the track begins and where it ends stay: those are refused. The
// description given is not changed.
export function removeStage(description: Description, remove: Removal): Description {
  const { depot, stage } = remove;
  const { flows, track } = trackOf(description, depot, remove.flow);
  const { at: gone, way } = stageToChange(track, depot, stage);

  // A stage that led to it leads on to where it led, in the place it had in
  // the list, once and not to itself.
  const past = (s: Stage): Stage => {
    if (!s.next?.includes(stage)) return s;
    const next = s.next.flatMap((n) => (n === stage ? (gone.next ?? []) : [n]));
    return { ...s, next: [...new Set(next)].filter((n) => n !== s.stage) };
  };
  const stages = track.stages.filter((s) => s !== gone).map(past);
  const beads = description.beads.map((bead): Spec => {
    if (!travels(bead, depot, flows, track)) return bead;
    return { ...bead, plan: bead.plan.filter((text) => step(text, () => 0).stage !== stage).map((text) => redirect(text, stage, way)) };
  });

  return {
    ...description,
    flows: { ...description.flows, [depot]: flows.map((f) => (f === track ? { ...f, stages } : f)) },
    // Its own group, the `<depot>-<stage>` addStage gave it, which no other stage has.
    groups: description.groups.filter((g) => g.name !== gone.group),
    routes: description.routes.filter((r) => r.group !== gone.group),
    beads,
  };
}

// A stage of a track, and the name it is to have.
export interface Renaming extends Removal {
  name: string;
}

// The description with a stage of a track called something else: the stage,
// each next that names it, and each step of a plan that stands at it or names
// it as the way on. It acts on a stage a visitor added, as addStage put it on,
// and refuses any other. The name is one addStage takes. The stage's group
// follows: it is `<depot>-<name>` in the list, in the stage and in each route
// to it, so the sign of its building says the new name and the old one is free
// for a stage added next. The route to the stage is for the new name, or the
// platform would lose its building and its crew. Where the track begins and
// where it ends stay: those are refused. The description given is not changed.
export function renameStage(description: Description, rename: Renaming): Description {
  const { depot, stage, name } = rename;
  if (!NAME.test(name)) throw new Refusal(NAME_RULE);
  const { flows, track } = trackOf(description, depot, rename.flow);
  const { at } = stageToChange(track, depot, stage);
  vacant(flows, depot, name);
  // A name no stage has can still be a group's: the demo's wharf-builders is
  // the group of every depot's `new`.
  const group = `${depot}-${name}`;
  vacantGroup(description, group);

  const call = (n: string) => (n === stage ? name : n);
  const stages = track.stages.map((s) => ({
    ...s,
    stage: call(s.stage),
    ...(s === at ? { group } : {}),
    ...(s.next !== undefined ? { next: s.next.map(call) } : {}),
  }));
  const beads = description.beads.map((bead): Spec => (travels(bead, depot, flows, track) ? { ...bead, plan: bead.plan.map((text) => renamed(text, stage, name)) } : bead));

  return {
    ...description,
    flows: { ...description.flows, [depot]: flows.map((f) => (f === track ? { ...f, stages } : f)) },
    // Renamed where it stands: addStage puts a group last so as not to change
    // which provider is met first, and a rename does not either.
    groups: description.groups.map((g) => (g.name === at.group ? { ...g, name: group } : g)),
    routes: description.routes.map((r) => (r.group === at.group ? { ...r, ...(r.stage === stage ? { stage: name } : {}), group } : r)),
    beads,
  };
}

// A place of the track where a stage can be added: between two neighbouring
// platforms of its main line.
export interface Gap {
  depot: string;
  flow: string;
  after: string;
  before: string;
  // Where it is shown: on the track's centre line, in the middle between the
  // two platforms.
  at: Point;
  // The x of the middles of the two platforms: the gap is the track between.
  from: number;
  to: number;
}

// How far from a track's centre line a point still is on it: its rails and the
// edge of the platform beside them, so that a pointer can be put on it at the
// first view, where a unit of the ground is a few pixels across.
export const REACH = 1.8;

// The platforms of a track's main line in a layout, left to right: a siding
// stands off it.
function mainLine(l: Layout, track: Track): Platform[] {
  return l.platforms.filter((p) => p.depot === track.depot && p.flow === track.flow && !p.siding).sort((a, b) => a.at.x - b.at.x);
}

// Every gap of a layout: for each track, each two platforms that follow each
// other on its main line.
export function gaps(l: Layout): Gap[] {
  return l.tracks.flatMap((track) => {
    const line = mainLine(l, track);
    return line.slice(1).map((next, i): Gap => {
      const prev = line[i]!;
      return { depot: track.depot, flow: track.flow, after: prev.stage, before: next.stage, at: { x: (prev.at.x + next.at.x) / 2, z: track.at.z }, from: prev.at.x, to: next.at.x };
    });
  });
}

// The platforms of a layout that a visitor may rename or take off: on each
// track's main line, those between its first platform and its terminal one,
// the stages addStage put there. The ends of the track stay as they are, and a
// siding is no part of the line.
export function added(l: Layout): Platform[] {
  return l.tracks.flatMap((track) =>
    mainLine(l, track)
      .slice(1)
      .filter((p) => !p.terminal),
  );
}

// The gap a point of the ground is on: within REACH of a track's centre line,
// and between the middles of the two platforms. None for a point beside the
// track, before its first platform or past its last.
export function between(l: Layout, at: Point): Gap | undefined {
  return gaps(l).find((g) => Math.abs(at.z - g.at.z) <= REACH && g.from <= at.x && at.x < g.to);
}

// The platform a point is on: over its slab, which is no part of the track
// between platforms, though it lies within REACH of the rail. The point is
// where a press meets the slab's top. None for a point that is on no platform.
export function platformAt(l: Layout, at: Point): Platform | undefined {
  return l.platforms.find((p) => Math.abs(at.x - p.at.x) <= PLATFORM_LENGTH / 2 && Math.abs(at.z - p.at.z) <= PLATFORM_WIDTH / 2);
}

// What a finger is given of the page round a plus or a platform, in CSS px
// across and down: the design system's touch target on a phone, where the
// least a hit may be is 44. It is the page's px, not the ground's, so a plus
// is as easy to hit zoomed out as in.
export const HIT = 48;

// Something a press can be on, as it stands on the page: what it is, and where
// it is, in CSS px from the same corner as the press that is tested against
// it. A gap's plus is a Mark<Gap>, an added platform's a Mark<Platform>.
export interface Mark<T> {
  of: T;
  x: number;
  y: number;
}

// The mark a press is on: the press lies within HIT of the mark's middle (half
// of it each way), and where two of those squares meet it is the mark whose
// middle is the nearer. None for a press that is on no mark.
export function pressed<T>(marks: Mark<T>[], at: { x: number; y: number }): Mark<T> | undefined {
  let found: Mark<T> | undefined;
  let nearest = Infinity;
  for (const mark of marks) {
    const across = Math.abs(at.x - mark.x);
    const down = Math.abs(at.y - mark.y);
    if (across > HIT / 2 || down > HIT / 2) continue;
    const away = Math.hypot(across, down);
    if (away < nearest) {
      nearest = away;
      found = mark;
    }
  }
  return found;
}
