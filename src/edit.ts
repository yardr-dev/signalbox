// What a visitor to the sandbox page does to a yard, as pure functions over
// its description (src/demo.ts): where a stage can be added, which platforms
// were added, which gap or platform a place is on, where a platform can stand
// when it is dragged, and the description with a stage added, renamed or taken
// off, or with a way back given to one added stage or taken from it, or with the
// number of beads an agent stage works at once set. Nothing here draws or
// plays: the page asks where (between, platformAt, added, pressed, placeDrag,
// placeAt, placeNear) and what a card has to offer (earlier, linksOf, limitOf),
// changes the description (addStage, renameStage, removeStage, addLink,
// removeLink, setLimit) and plays the day again.

import { chance, leads, step, type Description, type Group, type Spec } from "./demo";
import { BOARD_HEAD, flowIndex, HEADSHUNT, isSiding, PLATFORM_LENGTH, PLATFORM_WIDTH, PLATFORM_Z, travelOrder, type Board, type Layout, type Platform, type Point, type Track } from "./layout";
import { along, apart } from "./motion";
import { bays, entryOf, fits, GRID, join, need, PIECE, snap } from "./pieces";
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

// A stage's name, as yardr takes one, and an outcome's: the same.
const NAME = /^[a-z][a-z0-9-]*$/;
const NAME_RULE = "A stage name starts with a letter, then has lower case letters, figures and hyphens";
const OUTCOME_RULE = "An outcome name starts with a letter, then has lower case letters, figures and hyphens";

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

// A step of a plan with its minutes halved, odd ones up: a bead that goes the
// same way a second time is quicker at it. A step that has none is as it was.
function halved(text: string): string {
  return text
    .split(" ")
    .map((word, i) => (i > 0 && /^\d+$/.test(word) ? String(Math.ceil(Number(word) / 2)) : word))
    .join(" ");
}

// A plan in which the bead goes back by a link, once: its first step at `from`
// names the outcome and `to` as the way on, and the steps from the last one at
// `to` up to that step again follow it, halved, before the rest of the plan. A
// plan is as it was where its first step at `from` has a way on named or holds
// the bead, where it has none, or where no step at `to` comes before it.
function sendBack(plan: string[], link: Link): string[] {
  const steps = plan.map((text) => step(text, () => 0));
  const i = steps.findIndex((s) => s.stage === link.from);
  const here = steps[i];
  if (here === undefined || here.to !== undefined || here.hold === true) return plan;
  const j = i > 0 ? steps.map((s) => s.stage).lastIndexOf(link.to, i - 1) : -1;
  if (j < 0) return plan;
  return [...plan.slice(0, i), `${plan[i]!} ${link.outcome}>${link.to}`, ...plan.slice(j, i + 1).map(halved), ...plan.slice(i + 1)];
}

// A plan in which the bead does not go back by a link any more: each step that
// names its outcome loses the word, and the copy that follows it is gone. The
// copy ends with the next step at the stage and has no other: the step that went
// back was the plan's first there, and the way copied has the stage once, last.
// A way back from another stage that the copy holds is whole inside it, and goes
// with it.
function takeBack(plan: string[], link: Link): string[] {
  const steps = plan.map((text) => step(text, () => 0));
  const word = `${link.outcome}>${link.to}`;
  const out: string[] = [];
  for (let i = 0; i < plan.length; i++) {
    const at = steps[i]!;
    if (at.stage !== link.from || at.outcome !== link.outcome || at.to !== link.to) {
      out.push(plan[i]!);
      continue;
    }
    out.push(
      plan[i]!
        .split(" ")
        .filter((w) => w !== word)
        .join(" "),
    );
    const end = steps.findIndex((s, k) => k > i && s.stage === link.from);
    i = end < 0 ? plan.length : end;
  }
  return out;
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
// group. Its links go first, its own and those that point at it, as removeLink
// takes them off: a way back to a stage that is gone would lead nowhere, and
// the stage's next is what the stages that led to it lead to instead. Where the
// track begins and where it ends stay: those are refused. The description given
// is not changed.
export function removeStage(given: Description, remove: Removal): Description {
  const { depot, stage } = remove;
  const asked = trackOf(given, depot, remove.flow).track;
  // Refused here, before a link is taken off.
  stageToChange(asked, depot, stage);
  const description = linksIn(depot, asked)
    .filter((link) => link.from === stage || link.to === stage)
    .reduce((d, link) => removeLink(d, link), given);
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
// each next that names it, each outcome that goes to it, and each step of a plan
// that stands at it or names it as the way on. It acts on a stage a visitor
// added, as addStage put it on, and refuses any other. The name is one addStage
// takes. The stage's group follows: it is `<depot>-<name>` in the list, in the
// stage and in each route to it, so the sign of its building says the new name
// and the old one is free for a stage added next. The route to the stage is for
// the new name, or the platform would lose its building and its crew. Where the
// track begins and where it ends stay: those are refused. The description given
// is not changed.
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
    // A stage's own links go with it, and a way back to it goes to its new name.
    ...(s.outcomes !== undefined ? { outcomes: Object.fromEntries(Object.entries(s.outcomes).map(([outcome, to]) => [outcome, call(to)])) } : {}),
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

// A way back from a stage of a track: an outcome the stage has, named as a
// session ends with it, which sends a bead to a stage before it.
export interface Link {
  depot: string;
  // The flow's name: the name of the track.
  flow: string;
  from: string;
  to: string;
  outcome: string;
}

// Every link of a track: each stage's outcomes, the stages in their order.
function linksIn(depot: string, track: Flow): Link[] {
  return track.stages.flatMap((s) => Object.entries(s.outcomes ?? {}).map(([outcome, to]): Link => ({ depot, flow: track.name, from: s.stage, to, outcome })));
}

// The links a stage has, in the order they were given: what its card lists.
export function linksOf(description: Description, at: Removal): Link[] {
  return linksIn(at.depot, trackOf(description, at.depot, at.flow).track).filter((link) => link.from === at.stage);
}

// The stages a stage can send a bead back to: those before it on the track's
// main line, in the order a bead travels them, so that the first is where the
// track begins. None for a stage that stands on no main line.
export function earlier(description: Description, at: Removal): string[] {
  const stages = line(trackOf(description, at.depot, at.flow).track);
  return stages.slice(0, Math.max(0, stages.indexOf(at.stage)));
}

// The description with a way back given to a stage of a track: `to` is added to
// the stage's next, and `outcome: to` to its outcomes. Of the beads whose plan
// passes the stage, those with `chance(id + from)` under a third go back once:
// their step at the stage names the outcome and `to` as the way on, and the
// steps from `to` up to the stage again follow it, halved (sendBack). The same
// beads go whenever the yard is played, and a wagon that goes back runs back
// along the track (on the return line, on a track in a row): nothing else is
// drawn for a link. It acts on a stage a visitor
// added and refuses any other, as removeStage does, so the track's two ends are
// refused. `to` stands before the stage on the track's main line, the outcome's
// name is as a stage's, and a stage has an outcome of a name once. A bead goes
// back at most once at a stage, so a second outcome of a stage takes the beads
// that `chance(id + from + outcome)` picks and the first did not take: with
// both ways in one bead's plan, the second's copy would stand inside the
// first's, and taking the first off would leave the second's steps in a plan
// that does not lead to them. The description given is not changed.
export function addLink(description: Description, add: Link): Description {
  const { depot, from, to, outcome } = add;
  if (!NAME.test(outcome)) throw new Refusal(OUTCOME_RULE);
  const { flows, track } = trackOf(description, depot, add.flow);
  const { at } = stageToChange(track, depot, from);
  if (!earlier(description, { depot, flow: add.flow, stage: from }).includes(to)) throw new Refusal(`${to} is not before ${from} on this track`);
  if (Object.hasOwn(at.outcomes ?? {}, outcome)) throw new Refusal(`${from} has an outcome named ${outcome} already`);

  // The first outcome of a stage is chosen by the stage's name alone.
  const salt = Object.keys(at.outcomes ?? {}).length === 0 ? "" : outcome;
  const stages = track.stages.map((s): Stage => (s === at ? { ...s, next: s.next?.includes(to) ? s.next : [...(s.next ?? []), to], outcomes: { ...s.outcomes, [outcome]: to } } : s));
  const beads = description.beads.map((bead): Spec => (travels(bead, depot, flows, track) && chance(bead.id + from + salt) < 1 / 3 ? { ...bead, plan: sendBack(bead.plan, add) } : bead));

  return {
    ...description,
    flows: { ...description.flows, [depot]: flows.map((f) => (f === track ? { ...f, stages } : f)) },
    beads,
  };
}

// The description with a way back taken from a stage, as addLink gave it: the
// outcome is gone from the stage, and `to` from its next unless another outcome
// of the stage goes there. Each step that names the outcome loses it, and so
// does the copy that follows it (takeBack), so that a bead stands in its plan
// where it stood before the way was given: this is addLink undone, and any
// other way back stays. The stage and the outcome's name say which; `to`, where
// the caller has it, has to be where the outcome goes. A stage that has no such
// outcome is refused. The description given is not changed.
export function removeLink(description: Description, remove: Omit<Link, "to"> & { to?: string }): Description {
  const { depot, from, outcome } = remove;
  const { flows, track } = trackOf(description, depot, remove.flow);
  const at = track.stages.find((s) => s.stage === from);
  if (at === undefined) throw new Refusal(`${track.name} has no stage named ${from}`);
  const to = at.outcomes !== undefined && Object.hasOwn(at.outcomes, outcome) ? at.outcomes[outcome] : undefined;
  if (to === undefined || (remove.to !== undefined && remove.to !== to)) throw new Refusal(`${from} has no outcome named ${outcome}${remove.to !== undefined ? ` that goes to ${remove.to}` : ""}`);

  const left = Object.entries(at.outcomes ?? {}).filter(([name]) => name !== outcome);
  const stages = track.stages.map((s): Stage => {
    if (s !== at) return s;
    const kept: Stage = { ...s };
    if (s.next !== undefined) kept.next = s.next.filter((n) => n !== to || left.some(([, goes]) => goes === to));
    if (left.length > 0) kept.outcomes = Object.fromEntries(left);
    else delete kept.outcomes;
    return kept;
  });
  const link: Link = { depot, flow: track.name, from, to, outcome };
  const beads = description.beads.map((bead): Spec => (travels(bead, depot, flows, track) ? { ...bead, plan: takeBack(bead.plan, link) } : bead));

  return {
    ...description,
    flows: { ...description.flows, [depot]: flows.map((f) => (f === track ? { ...f, stages } : f)) },
    beads,
  };
}

// How many beads an agent stage may work at once, the least and the most.
export const LIMITS = [1, 8] as const;

// A stage of a track, and how many beads it is to work at once.
export interface Limiting extends Removal {
  limit: number;
}

// The group that works the beads of an agent stage: a stage a visitor added,
// whose group is run by agents, as addStage makes it for an agent. A stage of
// people or of a script is no agent's, and is refused as any other that
// stageToChange refuses.
function agents(description: Description, stage: Removal): Group {
  const { track } = trackOf(description, stage.depot, stage.flow);
  const { at } = stageToChange(track, stage.depot, stage.stage);
  const group = description.groups.find((g) => g.name === at.group);
  if (group?.runner !== "herdr") throw new Refusal(`${stage.stage} is not an agent stage, and only an agent stage works beads at once`);
  return group;
}

// How many beads an agent stage works at once, which its card shows; none for
// a stage that is not an agent's, or that a visitor cannot change.
export function limitOf(description: Description, stage: Removal): number | undefined {
  try {
    return agents(description, stage).limit;
  } catch (err) {
    if (err instanceof Refusal) return undefined;
    throw err;
  }
}

// The description with an agent stage of a track working that many beads at
// once: its group's limit, which the day plays by (src/demo.ts) and which the
// stage's platform shows as bays, one for each. It acts on a stage a visitor
// added that agents run, and refuses any other: a stage of people or of a
// script keeps the limit addStage gave it, which changes nothing there. The
// limit is a whole number from LIMITS[0] to LIMITS[1]. The description given
// is not changed.
export function setLimit(description: Description, set: Limiting): Description {
  const group = agents(description, set);
  if (!Number.isInteger(set.limit) || set.limit < LIMITS[0] || set.limit > LIMITS[1]) throw new Refusal(`An agent stage works ${LIMITS[0]} to ${LIMITS[1]} beads at once`);
  return { ...description, groups: description.groups.map((g) => (g === group ? { ...g, limit: set.limit } : g)) };
}

// A place of the track where a stage can be added: between two neighbouring
// platforms of its main line.
export interface Gap {
  depot: string;
  flow: string;
  after: string;
  before: string;
  // Where it is shown: on the track's centre line, in the middle between the
  // two platforms; on a placed track, the middle by length of the join between
  // them.
  at: Point;
  // The x of the middles of the two platforms: the gap is the track between.
  from: number;
  to: number;
}

// How far from a track's centre line a point still is on it: its rails and the
// edge of the platform beside them, so that a pointer can be put on it at the
// first view, where a unit of the ground is a few pixels across.
export const REACH = 1.8;

// A platform's rail middle: where the pieces put the track under it (the
// middle of its straight piece, pieces.ts), and what a page puts a platform at.
export const middleOf = (p: Platform): Point => ({ x: p.at.x, z: p.front.z });

// Where a platform's piece begins and ends on its rail: what layout says of a
// platform on a placed track, as far either side of its middle as its bays make
// it; else one bay's, PIECE either side.
const pieceOf = (p: Platform): [Point, Point] => {
  const { x, z } = middleOf(p);
  return p.piece ?? [{ x: x - PIECE, z }, { x: x + PIECE, z }];
};

// How far a platform's piece reaches either side of its middle: as far as its
// bays make it.
function reachOf(p: Platform): number {
  const [near, far] = pieceOf(p);
  return (far.x - near.x) / 2;
}

// Where a platform's piece begins on a placed track's path: the index of its
// entry, which its exit follows (pieces.ts entryOf). A platform that is not on
// the path comes after those that are.
function onPath(path: Point[], p: Platform): number {
  const at = entryOf(path, pieceOf(p));
  return at >= 0 ? at : path.length;
}

// The platforms of a track's main line in a layout, in the order of the track:
// a siding stands off it. A track in a row has them left to right. A placed
// track has its path, and the platforms are in the order it runs through
// them, which is not the order of x where a loop puts the next stage to the
// left.
function mainLine(l: Layout, track: Track): Platform[] {
  const line = l.platforms.filter((p) => p.depot === track.depot && p.flow === track.flow && !p.siding);
  const { path } = track;
  if (path === undefined) return line.sort((a, b) => a.at.x - b.at.x);
  const where = new Map(line.map((p) => [p, onPath(path, p)]));
  return line.sort((a, b) => where.get(a)! - where.get(b)!);
}

// A gap, and for a placed track the way between its platforms: the stretch of
// the path from the earlier one's exit to the later one's entry, a join or the
// one point they share. A track in a row has no way: its gap is the straight
// between the platforms' middles.
interface Span {
  gap: Gap;
  way?: Point[];
}

// The spans of a layout: for each track, each two platforms that follow each
// other on its main line.
function spans(l: Layout): Span[] {
  return l.tracks.flatMap((track) => {
    const line = mainLine(l, track);
    const { path } = track;
    return line.slice(1).map((next, i): Span => {
      const prev = line[i]!;
      const gap: Gap = { depot: track.depot, flow: track.flow, after: prev.stage, before: next.stage, at: { x: (prev.at.x + next.at.x) / 2, z: track.at.z }, from: prev.at.x, to: next.at.x };
      if (path === undefined) return { gap };
      const way = path.slice(onPath(path, prev) + 1, onPath(path, next) + 1);
      const { x, z } = along(way, 0.5);
      return { gap: { ...gap, at: { x, z } }, way };
    });
  });
}

// Every gap of a layout: for each track, each two platforms that follow each
// other on its main line.
export function gaps(l: Layout): Gap[] {
  return spans(l).map((s) => s.gap);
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
// and between the middles of the two platforms; on a placed track, within REACH
// of the way between them. None for a point beside the track, before its first
// platform or past its last.
export function between(l: Layout, at: Point): Gap | undefined {
  return spans(l).find(({ gap, way }) => (way !== undefined ? apart(way, at) <= REACH : Math.abs(at.z - gap.at.z) <= REACH && gap.from <= at.x && at.x < gap.to))?.gap;
}

// The platform a point is on: over its slab, which is no part of the track
// between platforms, though it lies within REACH of the rail. The point is
// where a press meets the slab's top. None for a point that is on no platform.
export function platformAt(l: Layout, at: Point): Platform | undefined {
  return l.platforms.find((p) => Math.abs(at.x - p.at.x) <= PLATFORM_LENGTH / 2 && Math.abs(at.z - p.at.z) <= PLATFORM_WIDTH / 2);
}

// The clear ground two platforms keep between their slabs: one that comes
// nearer than this to another is where it cannot stand.
const MARGIN = 1;
// How far in from a board's left edge a track keeps, for it grows right and
// down only: a track that crossed the edge would stand on the bare ground.
const EDGE = 1;
// How far from the spot it is asked for placeNear looks, in steps of the grid.
const RINGS = 40;

// The platforms of each track's main line level in a row, in the order of the
// track, as a page keeps a track until its visitor moves a platform by hand: the
// first where it stands, and each of the others with its piece beginning where
// the one before it ends, so that a join between two is one of no length. A
// piece is as long as its bays make it, and a row makes room for that, which a
// row of slots a pitch apart does not. The spots are the middles of rails, to be
// given to `layout` as `placed`; they are on the grid where the first is, since
// every piece is a whole number of its steps long. A siding stands off the line
// and has none.
export function row(l: Layout): Record<string, Point> {
  const out: Record<string, Point> = {};
  for (const track of l.tracks) {
    const line = mainLine(l, track);
    const first = line[0];
    if (first === undefined) continue;
    let end: number | undefined;
    for (const p of line) {
      const [near, far] = pieceOf(p);
      const half = (far.x - near.x) / 2;
      const x = end === undefined ? middleOf(p).x : end + half;
      out[p.key] = { x, z: middleOf(first).z };
      end = x + half;
    }
  }
  return out;
}

// What `placeAt` needs of a layout for one platform: where the piece of the
// platform before it on its track ends, and where the piece of the one after it
// begins (the joins run between them and its own piece), whether it is the
// track's first (its headshunt lies before it), and the board its track is on.
// `placeDrag` also needs the platforms after it on its track's main line, for it
// moves them.
interface Around {
  platform: Platform;
  prev?: Point;
  next?: Point;
  later: Platform[];
  first: boolean;
  board: Board;
}

function around(l: Layout, key: string): Around | undefined {
  const platform = l.platforms.find((p) => p.key === key);
  const track = platform && l.tracks.find((t) => t.depot === platform.depot && t.flow === platform.flow);
  const board = track && l.boards.find((b) => b.depot === track.depot);
  if (!platform || !track || !board) return undefined;
  const line = mainLine(l, track);
  const i = line.indexOf(platform);
  if (i < 0) return undefined;
  const [before, after] = [line[i - 1], line[i + 1]];
  return { platform, ...(before ? { prev: pieceOf(before)[1] } : {}), ...(after ? { next: pieceOf(after)[0] } : {}), later: line.slice(i + 1), first: i === 0, board };
}

// A stretch of the ground, as the x and the z it covers.
interface Ground {
  x: [from: number, to: number];
  z: [from: number, to: number];
}

const overlap = (a: Ground, b: Ground) => a.x[0] < b.x[1] && b.x[0] < a.x[1] && a.z[0] < b.z[1] && b.z[0] < a.z[1];

// What a platform's slab covers, with its middle at `at`.
const slabGround = ({ x, z }: Point): Ground => ({ x: [x - PLATFORM_LENGTH / 2, x + PLATFORM_LENGTH / 2], z: [z - PLATFORM_WIDTH / 2, z + PLATFORM_WIDTH / 2] });

// What the bays of a platform that has n cover, past its rail: their straights,
// where wagons stand, a half step of the grid either side of each. None for a
// platform with one bay. The rail's own is where its slab is beside.
function baysGround({ x, z }: Point, n: number): Ground | undefined {
  return n > 1 ? { x: [x - PIECE, x + PIECE], z: [z - (n - 1) * GRID - GRID / 2, z - GRID / 2] } : undefined;
}

// Whether a bay's turnout crosses a slab: the sampled curve is the rail laid
// (pieces.ts), and the slab's ground has half a grid of room for the sleepers.
function turnoutOverlaps(middle: Point, n: number, slab: Ground): boolean {
  if (n < 2) return false;
  const room = GRID / 2;
  const ground: Ground = {
    x: [slab.x[0] - room, slab.x[1] + room],
    z: [slab.z[0] - room, slab.z[1] + room],
  };
  const crosses = (a: Point, b: Point): boolean => {
    let first = 0;
    let last = 1;
    const axes: [origin: number, delta: number, min: number, max: number][] = [
      [a.x, b.x - a.x, ground.x[0], ground.x[1]],
      [a.z, b.z - a.z, ground.z[0], ground.z[1]],
    ];
    for (const [origin, delta, min, max] of axes) {
      if (delta === 0) {
        if (origin < min || origin > max) return false;
        continue;
      }
      const from = (min - origin) / delta;
      const to = (max - origin) / delta;
      first = Math.max(first, Math.min(from, to));
      last = Math.min(last, Math.max(from, to));
      if (first > last) return false;
    }
    return true;
  };
  return bays(middle, n).some((way) => way.some((point, i) => {
    const before = way[i - 1];
    // The horizontal straight has its own clearance check in baysGround.
    return before !== undefined && point.z !== before.z && crosses(before, point);
  }));
}

// How many bays a platform has.
const bayed = (p: Platform) => p.bays?.length ?? 1;

// Whether the platform in `at` can stand with its rail's middle at a spot: no
// other slab within MARGIN of its own, and none over its bays, nor its slab over
// another's; the pieces can join it to the platform before and the one after,
// and its piece, its bays and the joins stay on the board, in from its left edge
// and below its head. Its piece is as long as its bays make it. A track may
// cross another and pass under a platform: nothing looks for a way round.
function standsAt(l: Layout, { platform, prev, next, first, board }: Around, middle: Point): boolean {
  const slab = middle.z + PLATFORM_Z;
  if (l.platforms.some((o) => o.key !== platform.key && Math.abs(o.at.x - middle.x) < PLATFORM_LENGTH + MARGIN && Math.abs(o.at.z - slab) < PLATFORM_WIDTH + MARGIN)) return false;
  const [here, mine] = [slabGround({ x: middle.x, z: slab }), baysGround(middle, bayed(platform))];
  for (const o of l.platforms) {
    if (o.key === platform.key) continue;
    const theirs = baysGround(middleOf(o), bayed(o));
    const other = slabGround(o.at);
    if ((mine && overlap(mine, other)) || turnoutOverlaps(middle, bayed(platform), other)) return false;
    if ((theirs && overlap(theirs, here)) || turnoutOverlaps(middleOf(o), bayed(o), here)) return false;
  }
  const reach = reachOf(platform);
  const entry = { x: middle.x - reach, z: middle.z };
  const exit = { x: middle.x + reach, z: middle.z };
  if ((prev && !fits(prev, entry)) || (next && !fits(exit, next))) return false;
  // Only what the move changes: this platform's piece and its bays, and the
  // joins to its neighbours. A track left with a fallback straight elsewhere (a
  // stage taken off) does not keep a platform from moving. The first platform
  // has the headshunt before its piece, which is part of the track.
  const way = [entry, exit, ...(mine ? [{ x: middle.x, z: mine.z[0] }] : []), ...(first ? [{ x: entry.x - HEADSHUNT, z: entry.z }] : []), ...(prev ? join(prev, entry)! : []), ...(next ? join(exit, next)! : [])];
  return way.every((p) => p.x >= board.at.x + EDGE && p.z >= board.at.z + BOARD_HEAD);
}

// The spot, if the platform with this key can stand with its rail's middle
// there, else none: for a platform being dragged, which holds the last spot
// that it was given. The middle is on the grid already: the page snaps it.
export function placeAt(l: Layout, key: string, middle: Point): Point | undefined {
  const at = around(l, key);
  return at !== undefined && standsAt(l, at, middle) ? middle : undefined;
}

// The platform with its rail's middle at a spot, as a layout would stand it
// there: its slab, its front, its piece and its bays go with it.
function movedTo(p: Platform, to: Point): Platform {
  const [dx, dz] = [to.x - p.at.x, to.z - p.front.z];
  const by = (q: Point): Point => ({ x: q.x + dx, z: q.z + dz });
  const piece = p.piece && ([by(p.piece[0]), by(p.piece[1])] satisfies [Point, Point]);
  return { ...p, at: by(p.at), front: by(p.front), ...(piece ? { piece } : {}), ...(p.bays ? { bays: p.bays.map(by) } : {}) };
}

// The spots to set for a platform dragged to `want`, by platform key: its own,
// and each platform after it on its track's main line that moved; none where the
// pieces cannot serve it. `from` is where the platforms stood when the drag
// began, and the platforms after this one are laid from there at every step: `l`
// is the layout of the drag's last step, which may have pushed them, and a push
// that is not asked for again is undone, as a finger that goes back has them back.
//
// Where the platform stands at `want` (standsAt) it is the one spot, and the
// platforms after it are where they stood. Where it does not, it is pushed right:
// to where its piece begins as far past the exit of the platform before it as the
// pieces need for the offset across (need), or where it was wanted if that is
// further. The platform before it never moves. The platforms after it are pushed
// right as far as the next one's entry needs to stand clear of its exit, all by
// the same amount, so that the joins between them stay as they were. The spots
// are asked for as standsAt asks them, among the platforms where they would
// stand: for the platform, its slab and bays clear of the others, its joins to
// its neighbours, and its piece on the board; for each one that moved, the slab,
// the bays and the board, its joins being as they were, moved alike.
export function placeDrag(l: Layout, key: string, want: Point, from: Record<string, Point>): Record<string, Point> | undefined {
  const at = around(l, key);
  if (at === undefined) return undefined;
  const { platform, prev, later, board } = at;
  const stood = (p: Platform): Point => from[p.key] ?? middleOf(p);
  // A platform after this one pushed `by` right of where it stood, and its entry.
  const pushed = (p: Platform, by: number): Point => ({ x: stood(p).x + by, z: stood(p).z });
  const entry = (p: Platform, by: number): Point => ({ x: pushed(p, by).x - reachOf(p), z: stood(p).z });
  const [after] = later;
  // Whether the platform stands at a spot, and each platform after it, pushed that far, stands clear.
  const serves = (spot: Point, by: number): boolean => {
    const laid = { ...l, platforms: l.platforms.map((p) => (p.key === key ? movedTo(p, spot) : later.includes(p) ? movedTo(p, pushed(p, by)) : p)) };
    if (!standsAt(laid, { ...at, next: after && entry(after, by) }, spot)) return false;
    return by === 0 || later.every((p) => standsAt(laid, { platform: p, later: [], first: false, board }, pushed(p, by)));
  };
  if (serves(want, 0)) return { [key]: want };

  const reach = reachOf(platform);
  const spot: Point = { x: prev ? Math.max(want.x, prev.x + reach + need(want.z - prev.z)) : want.x, z: want.z };
  const by = after ? Math.max(0, spot.x + reach + need(stood(after).z - spot.z) - entry(after, 0).x) : 0;
  if (!serves(spot, by)) return undefined;
  return { [key]: spot, ...Object.fromEntries(by > 0 ? later.map((p) => [p.key, pushed(p, by)]) : []) };
}

// The first spot the platform with this key can stand at, looking outward from
// the grid point nearest `near` in rings of one step of the grid, RINGS out at
// the most: for a stage that was added between two platforms, whose spot is
// not asked for. Within a ring the spots nearer the middle come first. None
// where there is no spot.
export function placeNear(l: Layout, key: string, near: Point): Point | undefined {
  const at = around(l, key);
  if (at === undefined) return undefined;
  const centre = snap(near);
  for (let ring = 0; ring <= RINGS; ring++) {
    const spots: { i: number; j: number }[] = [];
    for (let i = -ring; i <= ring; i++) {
      for (let j = -ring; j <= ring; j++) {
        if (Math.max(Math.abs(i), Math.abs(j)) === ring) spots.push({ i, j });
      }
    }
    spots.sort((a, b) => Math.hypot(a.i, a.j) - Math.hypot(b.i, b.j) || a.j - b.j || a.i - b.i);
    for (const { i, j } of spots) {
      const spot = { x: centre.x + i * GRID, z: centre.z + j * GRID };
      if (standsAt(l, at, spot)) return spot;
    }
  }
  return undefined;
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
