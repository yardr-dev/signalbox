// What a visitor to the sandbox page does to a yard, as pure functions over
// its description (src/demo.ts): where a stage can be added, which of those
// places a press is on, and the description with one added. Nothing here
// draws or plays: the page asks where (between, pressed), changes the
// description (addStage) and plays the day again.

import { leads, step, type Description, type Group, type Spec } from "./demo";
import { flowIndex, isSiding, travelOrder, type Layout, type Point } from "./layout";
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

// The description with a stage added to a track, between two neighbouring
// platforms of it. The stage stands in the flow after `after`, which leads on
// to it instead of `before`, and it leads to `before`. It has a group of its
// own, `<depot>-<name>`, and the route to it. Every bead that went from
// `after` to `before` on the day goes by the new stage, and stands there
// MINUTES. The description given is not changed.
export function addStage(description: Description, add: Addition): Description {
  const { depot, after, before, kind, name } = add;
  if (!NAME.test(name)) throw new Refusal("A stage name starts with a letter, then has lower case letters, figures and hyphens");
  if (!KINDS.includes(kind)) throw new Refusal(`A stage is run by an agent, a person or a script, not by ${kind}`);
  const flows = description.flows[depot] ?? [];
  const track = flows.find((f) => f.name === add.flow);
  if (track === undefined) throw new Refusal(`${depot} has no track named ${add.flow}`);
  // Stage names are what routes go by, and a route names a depot: a name that
  // another track of the depot has would route its platform here too.
  if (flows.some((f) => f.stages.some((s) => s.stage === name))) throw new Refusal(`${depot} has a stage named ${name} already`);
  const group = `${depot}-${name}`;
  if (description.groups.some((g) => g.name === group)) throw new Refusal(`The yard has a group named ${group} already`);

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
    if (depotOf(bead) !== depot || flows[flowIndex(flows, bead.type ?? "task")] !== track) return bead;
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

// Every gap of a layout: for each track, each two platforms that follow each
// other on its main line.
export function gaps(l: Layout): Gap[] {
  return l.tracks.flatMap((track) => {
    const line = l.platforms.filter((p) => p.depot === track.depot && p.flow === track.flow && !p.siding).sort((a, b) => a.at.x - b.at.x);
    return line.slice(1).map((next, i): Gap => {
      const prev = line[i]!;
      return { depot: track.depot, flow: track.flow, after: prev.stage, before: next.stage, at: { x: (prev.at.x + next.at.x) / 2, z: track.at.z }, from: prev.at.x, to: next.at.x };
    });
  });
}

// The gap a point of the ground is on: within REACH of a track's centre line,
// and between the middles of the two platforms. None for a point beside the
// track, before its first platform or past its last.
export function between(l: Layout, at: Point): Gap | undefined {
  return gaps(l).find((g) => Math.abs(at.z - g.at.z) <= REACH && g.from <= at.x && at.x < g.to);
}

// What a finger is given of the page round a plus, in CSS px across and down:
// the design system's touch target on a phone, where the least a hit may be is
// 44. It is the page's px, not the ground's, so the plus is as easy to hit
// zoomed out as in.
export const HIT = 48;

// A gap as it stands on the page: where its plus is drawn, in CSS px from the
// same corner as the press that is tested against it.
export interface Mark {
  gap: Gap;
  x: number;
  y: number;
}

// The plus a press is on: the press lies within HIT of the plus's middle (half
// of it each way), and where two of those squares meet it is the plus whose
// middle is the nearer. None for a press that is on no plus.
export function pressed(marks: Mark[], at: { x: number; y: number }): Mark | undefined {
  let found: Mark | undefined;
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
