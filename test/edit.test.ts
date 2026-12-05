// What a visitor to the sandbox does to the demo's yard: where a stage can be
// added (src/edit.ts), the description with one added, renamed or taken off or
// with a way back from one to an earlier stage, or with an agent stage working
// another number of beads at once, and the day that is played from it again
// (src/demo.ts).
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { chance, DESCRIPTION, pageAlias, play, START, type Description, type Played } from "../src/demo";
import { added, addLink, addStage, between, earlier, gaps, HIT, KINDS, LIMITS, limitOf, linksOf, platformAt, pressed, REACH, Refusal, removeLink, removeStage, renameStage, row, setLimit, type Addition, type Gap, type Link, type Mark, type Removal, type Renaming } from "../src/edit";
import { layout, PLATFORM_LENGTH, PLATFORM_WIDTH, PLATFORM_Z, type Platform } from "../src/layout";
import { state } from "../src/replay";
import type { Stage } from "../src/yard";
import { middleOf, placeAt, placeDrag, placeNear } from "../src/edit";
import type { Point } from "../src/layout";
import { along, measure } from "../src/motion";
import { fits, GRID, half, join, PIECE, snap, stretches } from "../src/pieces";

// The edit the sandbox's first click makes: lint, run by an agent, between new
// and review on wharf's default track.
const lint: Addition = { depot: "wharf", flow: "default", after: "new", before: "review", kind: "agent", name: "lint" };

// The sandbox's one track, and what the page makes of the bare yard by three
// clicks: lint, run by an agent, where the track is one piece; then a person's
// review before the end; then a script's scan in the first gap, which is now
// between new and lint.
const sandbox = { depot: "sandbox", flow: "default" } as const;
function grown() {
  const one = addStage(START, { ...sandbox, after: "new", before: "merged", kind: "agent", name: "lint" });
  const two = addStage(one, { ...sandbox, after: "lint", before: "merged", kind: "person", name: "review" });
  const three = addStage(two, { ...sandbox, after: "new", before: "lint", kind: "script", name: "scan" });
  return { one, two, three };
}

// An agent stage starts at two beads at once, which is two bays and a piece of
// 18: the tests of where a platform can stand in a placed track are of a piece
// of 12, a stage of one bay, as the stages of people and scripts have.
const single = (d: Description): Description => setLimit(d, { ...sandbox, stage: "lint", limit: 1 });

const stagesOf = (d: Description, depot: string, flow: string) => d.flows[depot]!.find((f) => f.name === flow)!.stages;
const planOf = (d: Description, id: string) => d.beads.find((b) => b.id === id)!.plan;
// The beads of wharf (not wharf.dev) that went from one stage to another.
const went = (p: Played, from: string, to: string) => [...new Set(p.log.events.filter((e) => e.kind === "advanced" && e.data?.from === from && e.data?.to === to && e.bead?.startsWith("wharf-")).map((e) => e.bead))];

// What the description was, to see that no edit changes it.
const untouched = JSON.stringify(DESCRIPTION);

describe("addStage", () => {
  test("puts the stage between its neighbours, leading on to the one it came before", () => {
    const next = addStage(DESCRIPTION, lint);
    expect(stagesOf(next, "wharf", "default").map((s) => s.stage)).toEqual(["backlog", "new", "lint", "decide", "review", "approved", "merged"]);
    const stages = stagesOf(next, "wharf", "default");
    // In the place of review, where it was: the order of the way on is kept.
    expect(stages.find((s) => s.stage === "new")?.next).toEqual(["lint", "decide", "backlog"]);
    expect(stages.find((s) => s.stage === "lint")).toEqual({ stage: "lint", group: "wharf-lint", next: ["review"] });
    // The track's other stages, and every other track, are as they were.
    expect(stages.find((s) => s.stage === "review")).toEqual(stagesOf(DESCRIPTION, "wharf", "default").find((s) => s.stage === "review"));
    expect(next.flows.sextant).toEqual(DESCRIPTION.flows.sextant);
    expect(next.flows.wharf!.slice(1)).toEqual(DESCRIPTION.flows.wharf!.slice(1));
    expect(JSON.stringify(DESCRIPTION)).toBe(untouched);
  });

  test.each([
    ["agent", { name: "wharf-lint", runner: "herdr", limit: 2, config: { kind: "claude" } }],
    ["person", { name: "wharf-lint", runner: "manual", limit: 2, members: ["visitor"] }],
    ["script", { name: "wharf-lint", runner: "exec", limit: 2 }],
  ] as const)("a stage run by a %s has its group, at the end of the list, and its route", (kind, group) => {
    const next = addStage(DESCRIPTION, { ...lint, kind });
    expect(next.groups.at(-1)).toEqual(group);
    expect(next.groups.slice(0, -1)).toEqual(DESCRIPTION.groups);
    expect(next.routes.at(-1)).toEqual({ stage: "lint", group: "wharf-lint", priority: 0, depot: "wharf" });
    expect(next.routes.slice(0, -1)).toEqual(DESCRIPTION.routes);
  });

  test("the route of a typed track is for its type", () => {
    const next = addStage(DESCRIPTION, { depot: "wharf", flow: "wharf.train", after: "open", before: "review", kind: "script", name: "scan" });
    expect(next.routes.at(-1)).toEqual({ stage: "scan", group: "wharf-scan", priority: 0, depot: "wharf", type: "train" });
  });

  test("every bead that went from one stage to the other goes by the new one, and stands there four minutes", () => {
    const next = addStage(DESCRIPTION, lint);
    expect(planOf(next, "wharf-m4tn")).toEqual(["backlog @08:05", "new 26", "lint 4", "review 5", "approved 3"]);
    // Sent back to new, it goes by lint each time.
    expect(planOf(next, "wharf-r1ks")).toEqual(["backlog @08:12", "new 24", "lint 4", "review 6 changes>new", "new 11", "lint 4", "review 4", "approved 3"]);
    // The beads of another depot, and of another track of this one, are as they were.
    expect(planOf(next, "sextant-m7pa")).toEqual(planOf(DESCRIPTION, "sextant-m7pa"));
    expect(planOf(next, "wharf-c1na")).toEqual(planOf(DESCRIPTION, "wharf-c1na"));
    expect(planOf(next, "wharf-q7dm")).toEqual(["backlog @09:50", "new 16 question>decide", "decide @11:20 >new", "new 20", "lint 4", "review 5", "approved 3"]);
  });

  test("a step that holds the bead stays where it is, and one that names the way on names the new stage", () => {
    const held = addStage(DESCRIPTION, { ...lint, depot: "sextant", kind: "person", name: "docs" });
    expect(planOf(held, "sextant-c4mu")).toEqual(["backlog @10:20", "new 13 hold", "unhold @13:40", "new 19", "docs 4", "review 5", "approved 3"]);
    const named: Description = { ...DESCRIPTION, beads: [...DESCRIPTION.beads, { id: "wharf-x1ab", title: "A bead that names its way", at: "09:00", plan: ["backlog @09:05", "new 5 done>review", "review 3", "approved 2"] }] };
    expect(planOf(addStage(named, lint), "wharf-x1ab")).toEqual(["backlog @09:05", "new 5 done>lint", "lint 4", "review 3", "approved 2"]);
  });

  test("a stage before the last, which no step names, is gone by as well", () => {
    const next = addStage(DESCRIPTION, { depot: "gauge", flow: "pr-review", after: "review", before: "done", kind: "agent", name: "scan" });
    expect(planOf(next, "gauge-v2sk")).toEqual(["review 6", "scan 4"]);
    // Sent to decide, it goes nowhere near.
    expect(planOf(next, "gauge-x6nw")).toEqual(planOf(DESCRIPTION, "gauge-x6nw"));
  });

  test.each([
    ["a capital", { name: "Lint" }, /starts with a letter/],
    ["a figure first", { name: "9lives" }, /starts with a letter/],
    ["no name", { name: "" }, /starts with a letter/],
    ["a space", { name: "li nt" }, /starts with a letter/],
    ["a mark", { name: "lint!" }, /starts with a letter/],
    ["a name the track has", { name: "approved" }, /wharf has a stage named approved already/],
    ["a name another track of the depot has", { name: "open" }, /wharf has a stage named open already/],
    ["a name that is a group's", { name: "builders" }, /group named wharf-builders already/],
    ["two that are not neighbours", { before: "approved" }, /new and approved are not next to each other/],
    ["two the wrong way round", { after: "review", before: "new" }, /review and new are not next to each other/],
    ["a siding", { before: "decide" }, /new and decide are not next to each other/],
    ["a stage the track has not", { after: "nowhere" }, /nowhere and review are not next to each other/],
    ["a track the depot has not", { flow: "nowhere" }, /wharf has no track named nowhere/],
    ["a depot the yard has not", { depot: "nowhere" }, /nowhere has no track named default/],
  ] as [string, Partial<Addition>, RegExp][])("refuses %s, with its reason", (_what, change, reason) => {
    expect(() => addStage(DESCRIPTION, { ...lint, ...change })).toThrow(Refusal);
    expect(() => addStage(DESCRIPTION, { ...lint, ...change })).toThrow(reason);
    expect(JSON.stringify(DESCRIPTION)).toBe(untouched);
  });

  test("refuses two neighbours that no bead goes between", () => {
    // Review and merge stand side by side on the train's track; its beads go on from review to approved.
    const add: Addition = { depot: "wharf", flow: "wharf.train", after: "review", before: "merge", kind: "agent", name: "scan" };
    expect(() => addStage(DESCRIPTION, add)).toThrow(/No bead goes from review to merge/);
  });
});

describe("the day after an edit", () => {
  const was = play(DESCRIPTION, pageAlias);
  const now = play(addStage(DESCRIPTION, lint), pageAlias);

  test("wagons that went from new to review stop at lint", () => {
    expect(went(was, "new", "review").length).toBeGreaterThan(10);
    expect(went(now, "new", "review")).toEqual([]);
    expect(went(now, "new", "lint")).toEqual(went(was, "new", "review"));
    // Each leaves it for review, those the day gives time for.
    expect(went(now, "lint", "review").length).toBeGreaterThan(10);
    expect(went(now, "lint", "review").every((id) => went(now, "new", "lint").includes(id))).toBe(true);
    // The other depots' beads still go from new to review.
    expect(now.log.events.some((e) => e.kind === "advanced" && e.bead?.startsWith("sextant-") && e.data?.from === "new" && e.data.to === "review")).toBe(true);
  });

  test("the layout stands a wagon at the platform", () => {
    const n = now.log.events.findIndex((e) => e.kind === "advanced" && e.data?.to === "lint");
    const at = state(now.yard, now.log, n + 1);
    const l = layout({ ...now.yard, beads: at.beads, edges: at.edges }, now.layout);
    expect(l.platforms.some((p) => p.key === "wharf/default/lint" && !p.siding)).toBe(true);
    expect(l.vehicles.some((v) => v.platform === "wharf/default/lint")).toBe(true);
  });

  test("a stage run by a person leaves after its minutes, as one run by an agent does", () => {
    const person = play(addStage(DESCRIPTION, { ...lint, kind: "person" }), pageAlias);
    const mine = person.log.events.filter((e) => e.bead === "wharf-m4tn");
    const claimed = mine.find((e) => e.kind === "claimed" && e.data?.group === "wharf-lint");
    const left = mine.find((e) => e.kind === "advanced" && e.data?.from === "lint");
    expect(claimed).toBeDefined();
    const stood = Date.parse(left!.at) - Date.parse(claimed!.at);
    // Four minutes, and the seconds every step ends late.
    expect(stood).toBeGreaterThanOrEqual(4 * 60_000);
    expect(stood).toBeLessThan(4 * 60_000 + 51_000);
  });

  test("the day ends with the snapshot: an event that would come after it is left out, not an error", () => {
    // Two peer messages are at 12:02.
    const short = play({ ...DESCRIPTION, taken: "12:02" }, pageAlias);
    expect(Date.parse(short.log.events.at(-1)!.at)).toBeLessThan(Date.parse(short.yard.taken_at));
    expect(short.yard.taken_at).toBe("2026-05-12T12:02:00Z");
  });

  test("a session is named by a stable alias of the page's own", () => {
    expect(pageAlias("wharf-m4tn/1")).toMatch(/^s[0-9a-f]{8}$/);
    expect(pageAlias("wharf-m4tn/1")).toBe(pageAlias("wharf-m4tn/1"));
    expect(pageAlias("wharf-m4tn/2")).not.toBe(pageAlias("wharf-m4tn/1"));
  });
});

describe("the yard the sandbox opens on", () => {
  const played = play(START, pageAlias);
  const l = layout(played.yard, played.layout);

  test("is one depot with one track of two platforms, and nothing else is drawn", () => {
    expect(played.yard.depots.map((d) => d.name)).toEqual(["sandbox"]);
    expect(l.boards).toHaveLength(1);
    expect(l.tracks.map((t) => t.key)).toEqual(["sandbox/default"]);
    expect(l.platforms.map((p) => [p.stage, p.siding, p.terminal])).toEqual([
      ["new", false, false],
      ["merged", false, true],
    ]);
    // No building, crew, tower or peer: a stage is where they come from.
    expect([l.sheds, l.boxes, l.towers, l.peers, l.sidings].map((list) => list.length)).toEqual([0, 0, 0, 0, 0]);
    expect(gaps(l).map((g) => [g.after, g.before])).toEqual([["new", "merged"]]);
    // Both are the ends of the track: no platform of it is one to rename or take off.
    expect(added(l)).toEqual([]);
  });

  test("a platform's slab is the platform's and no part of the track between: a press on it finds it, up to its edges and no further", () => {
    const [first, last] = l.platforms;
    const [gap] = gaps(l);
    // The middle of the first platform is within REACH of the rail and in the gap, and yet it is on the platform.
    expect(between(l, first!.at)).toEqual(gap);
    expect(platformAt(l, first!.at)).toBe(first);
    expect(platformAt(l, last!.at)).toBe(last);
    // At each corner of the slab, and a hair past each side of it.
    for (const [dx, dz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]] as const) {
      expect(platformAt(l, { x: first!.at.x + (dx * PLATFORM_LENGTH) / 2, z: first!.at.z + (dz * PLATFORM_WIDTH) / 2 })).toBe(first);
    }
    expect(platformAt(l, { x: first!.at.x + PLATFORM_LENGTH / 2 + 0.01, z: first!.at.z })).toBeUndefined();
    expect(platformAt(l, { x: first!.at.x - PLATFORM_LENGTH / 2 - 0.01, z: first!.at.z })).toBeUndefined();
    expect(platformAt(l, { x: first!.at.x, z: first!.at.z + PLATFORM_WIDTH / 2 + 0.01 })).toBeUndefined();
    expect(platformAt(l, { x: first!.at.x, z: first!.at.z - PLATFORM_WIDTH / 2 - 0.01 })).toBeUndefined();
    // The rail between the two platforms, and the rail beside a slab, are the track's.
    expect(platformAt(l, gap!.at)).toBeUndefined();
    expect(platformAt(l, { x: first!.at.x, z: gap!.at.z })).toBeUndefined();
  });

  test("has wagons moving from the first second: two come in within the first minute, and every bead goes through", () => {
    const from = Date.parse(played.log.events[0]!.at);
    const early = played.log.events.filter((e) => e.kind === "created" && Date.parse(e.at) - from <= 60_000);
    expect(early.length).toBeGreaterThanOrEqual(2);
    expect(played.log.events.filter((e) => e.kind === "advanced").map((e) => [e.data?.from, e.data?.to])).toEqual(Array(START.beads.length).fill(["new", "merged"]));
    expect(played.log.events.filter((e) => e.kind === "closed")).toHaveLength(START.beads.length);
    // Opened at its start there is a wagon at once; at the end of the window every one has gone on.
    expect(state(played.yard, played.log, 1).beads).toHaveLength(1);
    expect(state(played.yard, played.log, played.log.events.length).beads).toEqual([]);
  });

  test("is a value of its own: the demo is not in it, and playing it changes neither", () => {
    expect(JSON.stringify(DESCRIPTION)).toBe(untouched);
    expect(START.depots).not.toEqual(expect.arrayContaining(DESCRIPTION.depots));
    expect([START.groups, START.routes, START.crew, START.peers, START.waits, START.extras].map((list) => list.length)).toEqual([0, 0, 0, 0, 0, 0]);
  });
});

describe("a stage added to the bare yard, three times in a row", () => {
  const bare = JSON.stringify(START);
  const { one, two, three } = grown();
  const played = play(three, pageAlias);
  const l = layout(played.yard, played.layout);

  test("each keeps what was added before, and the yard it started from is not changed", () => {
    expect(JSON.stringify(START)).toBe(bare);
    expect(stagesOf(one, "sandbox", "default").map((s) => s.stage)).toEqual(["new", "lint", "merged"]);
    expect(stagesOf(two, "sandbox", "default").map((s) => s.stage)).toEqual(["new", "lint", "review", "merged"]);
    expect(stagesOf(three, "sandbox", "default").map((s) => s.stage)).toEqual(["new", "scan", "lint", "review", "merged"]);
    expect(stagesOf(three, "sandbox", "default").map((s) => s.next)).toEqual([["scan"], ["lint"], ["review"], ["merged"], []]);
    expect(three.groups).toEqual([
      { name: "sandbox-lint", runner: "herdr", limit: 2, config: { kind: "claude" } },
      { name: "sandbox-review", runner: "manual", limit: 2, members: ["visitor"] },
      { name: "sandbox-scan", runner: "exec", limit: 2 },
    ]);
    expect(three.routes.map((r) => [r.stage, r.group])).toEqual([
      ["lint", "sandbox-lint"],
      ["review", "sandbox-review"],
      ["scan", "sandbox-scan"],
    ]);
  });

  test("every bead's plan goes through all three, whichever gap each was added in", () => {
    for (const bead of three.beads) expect(bead.plan).toEqual([expect.stringMatching(/^new \d+$/), "scan 4", "lint 4", "review 4"]);
    // The step the plan had is the one it still starts with.
    expect(planOf(three, "sandbox-a3fk")).toEqual(["new 7", "scan 4", "lint 4", "review 4"]);
    expect(planOf(one, "sandbox-a3fk")).toEqual(["new 7", "lint 4"]);
    expect(planOf(two, "sandbox-a3fk")).toEqual(["new 7", "lint 4", "review 4"]);
  });

  test("the day goes new, scan, lint, review, merged for every bead, and a wagon stands at each platform", () => {
    const route = (bead: string) => played.log.events.filter((e) => e.kind === "advanced" && e.bead === bead).map((e) => e.data?.to);
    for (const bead of three.beads) expect(route(bead.id)).toEqual(["scan", "lint", "review", "merged"]);
    expect(l.platforms.map((p) => p.stage)).toEqual(["new", "scan", "lint", "review", "merged"]);
    for (const stage of ["new", "scan", "lint", "review"]) {
      const n = played.log.events.findIndex((e) => e.kind === "advanced" && e.data?.to === stage) + 1;
      // Before anything has advanced, the wagon stands at new.
      const at = state(played.yard, played.log, stage === "new" ? 1 : n);
      const now = layout({ ...played.yard, beads: at.beads, edges: at.edges }, played.layout);
      expect(now.vehicles.some((v) => v.platform === `sandbox/default/${stage}`), stage).toBe(true);
    }
  });

  test("every added stage has its building, of the kind its runner is, a platform to press, and a plus stands in each of the four gaps", () => {
    expect(l.sheds.map((s) => [s.group, s.kind])).toEqual([
      ["sandbox-scan", "works"],
      ["sandbox-lint", "hut"],
      ["sandbox-review", "station"],
    ]);
    // The first agent stage brings the first tower, with the quota the start holds.
    expect(l.towers.map((t) => t.provider)).toEqual(["claude"]);
    expect(played.quota.providers.map((p) => p.key)).toEqual(["claude"]);
    expect(gaps(l).map((g) => [g.after, g.before])).toEqual([
      ["new", "scan"],
      ["scan", "lint"],
      ["lint", "review"],
      ["review", "merged"],
    ]);
    // The three added platforms, and not the track's ends.
    expect(added(l).map((p) => p.stage)).toEqual(["scan", "lint", "review"]);
    // Each is one a visitor may rename or take off, since the group it was given is the one a change looks for.
    for (const { stage } of added(l)) {
      expect(() => renameStage(three, { ...sandbox, stage, name: `${stage}x` }), stage).not.toThrow();
      expect(() => removeStage(three, { ...sandbox, stage }), stage).not.toThrow();
    }
  });

  test("a name is taken once: the ones added are refused again, and so are the start's own", () => {
    for (const name of ["lint", "review", "scan", "new", "merged"]) {
      expect(() => addStage(three, { ...sandbox, after: "new", before: "scan", kind: "agent", name }), name).toThrow(/has a stage named/);
    }
  });
});

describe("a stage of the bare yard's track, renamed or taken off", () => {
  const { one, two, three } = grown();
  const stages = (d: Description) => stagesOf(d, "sandbox", "default");
  const plans = (d: Description) => d.beads.map((b) => b.plan);
  const kept = JSON.stringify(three);
  // The stages a bead moves to on the day, in order.
  const route = (p: Played, bead: string) => p.log.events.filter((e) => e.kind === "advanced" && e.bead === bead).map((e) => e.data?.to);
  // Every order a list can be taken in.
  const orders = (names: string[]): string[][] => (names.length < 2 ? [names] : names.flatMap((n, i) => orders([...names.slice(0, i), ...names.slice(i + 1)]).map((rest) => [n, ...rest])));

  test("the only stage added, taken off, gives the bare yard back, to the byte", () => {
    const back = removeStage(one, { ...sandbox, stage: "lint" });
    expect(back).toEqual(START);
    expect(JSON.stringify(back)).toBe(JSON.stringify(START));
    expect(planOf(back, "sandbox-a3fk")).toEqual(["new 7"]);
  });

  test("a stage taken off from between others: what led to it leads on, and its steps, group and route go", () => {
    const next = removeStage(three, { ...sandbox, stage: "lint" });
    expect(stages(next).map((s) => s.stage)).toEqual(["new", "scan", "review", "merged"]);
    expect(stages(next).map((s) => s.next)).toEqual([["scan"], ["review"], ["merged"], []]);
    // The stages that stay are as they were, and so are the groups and routes, in their order.
    expect(stages(next).find((s) => s.stage === "review")).toEqual(stages(three).find((s) => s.stage === "review"));
    expect(next.groups.map((g) => g.name)).toEqual(["sandbox-review", "sandbox-scan"]);
    expect(next.routes.map((r) => [r.stage, r.group])).toEqual([
      ["review", "sandbox-review"],
      ["scan", "sandbox-scan"],
    ]);
    for (const bead of next.beads) expect(bead.plan).toEqual([expect.stringMatching(/^new \d+$/), "scan 4", "review 4"]);
    expect(JSON.stringify(three)).toBe(kept);
  });

  // The three with ways back between them: review back to new and to lint, and lint back to scan.
  const tangled = [
    { from: "review", to: "new", outcome: "changes" },
    { from: "lint", to: "scan", outcome: "redo" },
    { from: "review", to: "lint", outcome: "rework" },
  ].reduce((d, link) => addLink(d, { ...sandbox, ...link }), three);

  test.each(orders(["scan", "lint", "review"]))("the three taken off in turn, %s then %s then %s, give the bare yard's plans back, with ways back between them or none", (...order) => {
    expect(JSON.stringify(tangled)).not.toBe(kept);
    for (const start of [three, tangled]) {
      let next = start;
      for (const stage of order) next = removeStage(next, { ...sandbox, stage });
      expect(plans(next)).toEqual(plans(START));
      expect(next).toEqual(START);
      expect(JSON.stringify(next)).toBe(JSON.stringify(START));
    }
  });

  test("the day after a stage is taken off: wagons go on from the one before it, and its building and tower leave", () => {
    const played = play(removeStage(three, { ...sandbox, stage: "lint" }), pageAlias);
    for (const { id } of three.beads) expect(route(played, id)).toEqual(["scan", "review", "merged"]);
    const l = layout(played.yard, played.layout);
    expect(l.platforms.map((p) => p.stage)).toEqual(["new", "scan", "review", "merged"]);
    // Lint was the one agent stage: its hut goes, and the tower of the provider with it.
    expect(l.sheds.map((s) => [s.group, s.kind])).toEqual([
      ["sandbox-scan", "works"],
      ["sandbox-review", "station"],
    ]);
    expect(l.towers).toEqual([]);
    expect(gaps(l).map((g) => [g.after, g.before])).toEqual([
      ["new", "scan"],
      ["scan", "review"],
      ["review", "merged"],
    ]);
  });

  // The bare yard with these stages on its track, as a hand might write them.
  const written = (list: Stage[]): Description => ({ ...one, flows: { sandbox: [{ name: "default", stages: list }] } });

  // A stage the sandbox did not add: its group has another name, and other stages may have it as well.
  const own: Description = {
    ...written([
      { stage: "new", next: ["lint"] },
      { stage: "lint", group: "builders", next: ["merged"] },
      { stage: "merged", next: [], terminal: true },
    ]),
    groups: [{ name: "builders", runner: "manual", limit: 2, members: ["visitor"] }],
    routes: [{ stage: "lint", group: "builders", priority: 0, depot: "sandbox" }],
  };

  test("what led to a stage leads on to where it led, once, and never to itself", () => {
    // New leads to lint and to merged, and lint to merged and back to new.
    const knotted = written([
      { stage: "new", next: ["lint", "merged"] },
      { stage: "lint", group: "sandbox-lint", next: ["merged", "new"] },
      { stage: "merged", next: [], terminal: true },
    ]);
    expect(stages(removeStage(knotted, { ...sandbox, stage: "lint" }))).toEqual([
      { stage: "new", next: ["merged"] },
      { stage: "merged", next: [], terminal: true },
    ]);
  });

  test("a stage the flow marks terminal is an end of the track, whatever it leads on to", () => {
    const looped = written([
      { stage: "new", next: ["lint"] },
      { stage: "lint", group: "sandbox-lint", next: ["merged"] },
      { stage: "merged", next: ["lint"], terminal: true },
    ]);
    expect(() => removeStage(looped, { ...sandbox, stage: "merged" })).toThrow(/merged ends the track/);
    expect(() => renameStage(looped, { ...sandbox, stage: "merged", name: "gone" })).toThrow(/merged ends the track/);
  });

  test("a stage renamed: the platform, what leads to it and each step of a plan; its group and its route are for the new name", () => {
    const named = renameStage(three, { ...sandbox, stage: "review", name: "check" });
    expect(stages(named).map((s) => s.stage)).toEqual(["new", "scan", "lint", "check", "merged"]);
    expect(stages(named).map((s) => s.next)).toEqual([["scan"], ["lint"], ["check"], ["merged"], []]);
    expect(stages(named).find((s) => s.stage === "check")).toEqual({ stage: "check", group: "sandbox-check", next: ["merged"] });
    // The group is the same one under its new name, where it stood in the list.
    expect(named.groups.map((g) => g.name)).toEqual(["sandbox-lint", "sandbox-check", "sandbox-scan"]);
    expect(named.groups[1]).toEqual({ name: "sandbox-check", runner: "manual", limit: 2, members: ["visitor"] });
    expect(named.routes.map((r) => [r.stage, r.group])).toEqual([
      ["lint", "sandbox-lint"],
      ["check", "sandbox-check"],
      ["scan", "sandbox-scan"],
    ]);
    expect(named.routes[1]).toEqual({ stage: "check", group: "sandbox-check", priority: 0, depot: "sandbox" });
    for (const bead of named.beads) expect(bead.plan).toEqual([expect.stringMatching(/^new \d+$/), "scan 4", "lint 4", "check 4"]);
    // Renamed again, it is not refused. Its group went with the name, and is the one a change looks for.
    const again = renameStage(named, { ...sandbox, stage: "check", name: "look" });
    expect(stages(again).find((s) => s.stage === "look")).toEqual({ stage: "look", group: "sandbox-look", next: ["merged"] });
    expect(again.groups.map((g) => g.name)).toEqual(["sandbox-lint", "sandbox-look", "sandbox-scan"]);
    expect(JSON.stringify(three)).toBe(kept);
  });

  test("the day after a rename: wagons stop at the new name, at a platform that keeps its building, whose group has the new name too", () => {
    const named = renameStage(three, { ...sandbox, stage: "review", name: "check" });
    const played = play(named, pageAlias);
    for (const bead of named.beads) expect(route(played, bead.id)).toEqual(["scan", "lint", "check", "merged"]);
    const l = layout(played.yard, played.layout);
    expect(l.platforms.map((p) => p.stage)).toEqual(["new", "scan", "lint", "check", "merged"]);
    // The building's sign says its group: the platform's name, with the depot's before it.
    expect(l.sheds.find((s) => s.platform === "sandbox/default/check")).toMatchObject({ group: "sandbox-check", kind: "station" });
    // The person's group takes the beads under its new name: a claim by it, at the stage, and none by the old one.
    expect(played.log.events.some((e) => e.kind === "claimed" && e.data?.group === "sandbox-check")).toBe(true);
    expect(played.log.events.some((e) => e.data?.group === "sandbox-review")).toBe(false);
    const n = played.log.events.findIndex((e) => e.kind === "advanced" && e.data?.to === "check");
    const at = state(played.yard, played.log, n + 1);
    expect(layout({ ...played.yard, beads: at.beads, edges: at.edges }, played.layout).vehicles.some((v) => v.platform === "sandbox/default/check")).toBe(true);
  });

  test("a stage renamed and then taken off goes with its group and its route: review, then check, then gone", () => {
    const named = renameStage(two, { ...sandbox, stage: "review", name: "check" });
    expect(removeStage(named, { ...sandbox, stage: "check" })).toEqual(one);
    const back = removeStage(renameStage(three, { ...sandbox, stage: "review", name: "check" }), { ...sandbox, stage: "check" });
    expect(back).toEqual(removeStage(three, { ...sandbox, stage: "review" }));
    expect(back.groups.map((g) => g.name)).toEqual(["sandbox-lint", "sandbox-scan"]);
    expect(back.routes.map((r) => r.group)).toEqual(["sandbox-lint", "sandbox-scan"]);
    // Wagons go from lint straight to the end.
    const played = play(removeStage(named, { ...sandbox, stage: "check" }), pageAlias);
    for (const bead of one.beads) expect(route(played, bead.id)).toEqual(["lint", "merged"]);
  });

  test("the name a renamed stage had is free again: review is added, renamed check, and added again", () => {
    const first = addStage(START, { ...sandbox, after: "new", before: "merged", kind: "person", name: "review" });
    const named = renameStage(first, { ...sandbox, stage: "review", name: "check" });
    // Refused before the group followed the name: "The yard has a group named sandbox-review already".
    const again = addStage(named, { ...sandbox, after: "check", before: "merged", kind: "agent", name: "review" });
    expect(stages(again).map((s) => [s.stage, s.group])).toEqual([
      ["new", undefined],
      ["check", "sandbox-check"],
      ["review", "sandbox-review"],
      ["merged", undefined],
    ]);
    expect(again.groups.map((g) => [g.name, g.runner])).toEqual([
      ["sandbox-check", "manual"],
      ["sandbox-review", "herdr"],
    ]);
    expect(again.routes.map((r) => [r.stage, r.group])).toEqual([
      ["check", "sandbox-check"],
      ["review", "sandbox-review"],
    ]);
    // Each platform has the building of its own group, and wagons stop at both.
    const played = play(again, pageAlias);
    expect(layout(played.yard, played.layout).sheds.map((s) => [s.platform, s.group])).toEqual([
      ["sandbox/default/check", "sandbox-check"],
      ["sandbox/default/review", "sandbox-review"],
    ]);
    for (const bead of again.beads) expect(route(played, bead.id)).toEqual(["check", "review", "merged"]);
    // Either one taken off leaves the other's group and route.
    for (const [gone, left] of [["check", "review"], ["review", "check"]] as const) {
      const rest = removeStage(again, { ...sandbox, stage: gone });
      expect(rest.groups.map((g) => g.name), gone).toEqual([`sandbox-${left}`]);
      expect(rest.routes.map((r) => [r.stage, r.group]), gone).toEqual([[left, `sandbox-${left}`]]);
    }
  });

  test("a step that names a stage as the way on follows a rename, and names where a stage led when it is taken off", () => {
    const sent: Description = { ...two, beads: [...two.beads, { id: "sandbox-x1ab", title: "A bead that names its way", at: "09:00", plan: ["new 5 done>lint", "lint 3 done>review", "review 3"] }] };
    expect(planOf(renameStage(sent, { ...sandbox, stage: "lint", name: "check" }), "sandbox-x1ab")).toEqual(["new 5 done>check", "check 3 done>review", "review 3"]);
    expect(planOf(removeStage(sent, { ...sandbox, stage: "lint" }), "sandbox-x1ab")).toEqual(["new 5 done>review", "review 3"]);
    // A bead that goes by another depot is not asked.
    const other: Description = { ...sent, depots: [...sent.depots, "elsewhere"], beads: [...sent.beads, { id: "elsewhere-y2cd", title: "A bead of a depot with no track", at: "09:00", plan: ["lint 3"] }] };
    expect(planOf(removeStage(other, { ...sandbox, stage: "lint" }), "elsewhere-y2cd")).toEqual(["lint 3"]);
    expect(planOf(renameStage(other, { ...sandbox, stage: "lint", name: "check" }), "elsewhere-y2cd")).toEqual(["lint 3"]);
  });

  // Both change only a stage the sandbox added. A row runs on the yard grown above unless it names another: the demo's,
  // where groups are shared and routes name a depot, or the track written by hand. Each is refused with the reason the
  // page shows, and the yard it ran on is as it was.
  const came = (stage: string) => new RegExp(`${stage} came with the yard, and only a stage you added can change`);
  // The demo with a stage of a visitor's on wharf's track, whose group is its own.
  const linted = addStage(DESCRIPTION, lint);

  test.each([
    ["the stage where the track begins", { stage: "new" }, /new begins the track, and its ends stay as they are/],
    ["the terminal stage", { stage: "merged" }, /merged ends the track, and its ends stay as they are/],
    ["a stage the track has not", { stage: "nowhere" }, /default has no stage named nowhere/],
    ["a track the depot has not", { flow: "nowhere" }, /sandbox has no track named nowhere/],
    ["a depot the yard has not", { depot: "nowhere" }, /nowhere has no track named default/],
    // Its group, wharf-reviewers, is every depot's review group, and the other depots' reviews would lose it.
    ["a stage the demo came with", { depot: "wharf", stage: "review" }, came("review"), DESCRIPTION],
    ["a stage whose group is not named for it", { stage: "lint" }, came("lint"), own],
  ] as [string, Partial<Removal>, RegExp, Description?][])("refuses to take off %s, with its reason", (_what, change, reason, yard = three) => {
    const was = JSON.stringify(yard);
    expect(() => removeStage(yard, { ...sandbox, stage: "lint", ...change })).toThrow(Refusal);
    expect(() => removeStage(yard, { ...sandbox, stage: "lint", ...change })).toThrow(reason);
    expect(JSON.stringify(yard)).toBe(was);
    expect(JSON.stringify(DESCRIPTION)).toBe(untouched);
  });

  test.each([
    ["the stage where the track begins", { stage: "new" }, /new begins the track, and its ends stay as they are/],
    ["the terminal stage", { stage: "merged" }, /merged ends the track, and its ends stay as they are/],
    ["a stage the track has not", { stage: "nowhere" }, /default has no stage named nowhere/],
    ["a track the depot has not", { flow: "nowhere" }, /sandbox has no track named nowhere/],
    ["a depot the yard has not", { depot: "nowhere" }, /nowhere has no track named default/],
    ["a capital", { name: "Check" }, /starts with a letter/],
    ["a figure first", { name: "9lives" }, /starts with a letter/],
    ["no name", { name: "" }, /starts with a letter/],
    ["a space", { name: "che ck" }, /starts with a letter/],
    ["a mark", { name: "check!" }, /starts with a letter/],
    ["a name another stage has", { name: "scan" }, /sandbox has a stage named scan already/],
    ["a name an end of the track has", { name: "merged" }, /sandbox has a stage named merged already/],
    ["the name it has", { name: "review" }, /sandbox has a stage named review already/],
    // Its group is every depot's review group, so five routes would be renamed with it and their platforms lose their building.
    ["a stage the demo came with", { depot: "wharf", stage: "review" }, came("review"), DESCRIPTION],
    ["a stage whose group is not named for it", { stage: "lint" }, came("lint"), own],
    // No stage has the name, but a group does: addStage refuses it for the same reason.
    ["a name that is a group's", { depot: "wharf", stage: "lint", name: "builders" }, /The yard has a group named wharf-builders already/, linted],
  ] as [string, Partial<Renaming>, RegExp, Description?][])("refuses to rename %s, with its reason", (_what, change, reason, yard = three) => {
    const was = JSON.stringify(yard);
    expect(() => renameStage(yard, { ...sandbox, stage: "review", name: "check", ...change })).toThrow(Refusal);
    expect(() => renameStage(yard, { ...sandbox, stage: "review", name: "check", ...change })).toThrow(reason);
    expect(JSON.stringify(yard)).toBe(was);
    expect(JSON.stringify(DESCRIPTION)).toBe(untouched);
  });
});

describe("a way back from a stage of the bare yard's track", () => {
  const { two, three } = grown();
  const kept = JSON.stringify(two);
  // Review sends wagons back to new, as a review's changes does.
  const back: Link = { ...sandbox, from: "review", to: "new", outcome: "changes" };
  const rework: Link = { ...back, to: "lint", outcome: "rework" };
  const stage = (d: Description, name: string) => stagesOf(d, "sandbox", "default").find((s) => s.stage === name);
  // The stages a bead moves to on the day, in order.
  const route = (p: Played, bead: string) => p.log.events.filter((e) => e.kind === "advanced" && e.bead === bead).map((e) => e.data?.to);
  // The beads the hash sends back at review: a quarter of the sixteen, the same whenever the yard is played.
  const goes = ["sandbox-c2nx", "sandbox-d9pe", "sandbox-p4yb", "sandbox-s6hn"];
  // And the beads the hash picks for a second outcome of the stage, from those the first did not take.
  const second = START.beads.map((b) => b.id).filter((id) => !goes.includes(id) && chance(`${id}reviewrework`) < 1 / 3);

  test("gives the stage the outcome and the way to it, and a third of the beads go back by it: the step at the stage names it, and the steps from new up to the stage again follow it, halved", () => {
    // The rule, as the bead states it: the hash of the bead's id and the stage's name, under a third.
    expect(START.beads.filter((b) => chance(`${b.id}review`) < 1 / 3).map((b) => b.id)).toEqual(goes);
    const next = addLink(two, back);
    expect(stage(next, "review")).toEqual({ stage: "review", group: "sandbox-review", next: ["merged", "new"], outcomes: { changes: "new" } });
    // The other stages, the groups and the routes are as they were.
    expect(stage(next, "lint")).toEqual(stage(two, "lint"));
    expect(stage(next, "new")).toEqual(stage(two, "new"));
    expect(next.groups).toEqual(two.groups);
    expect(next.routes).toEqual(two.routes);
    // An odd number of minutes is rounded up: new 7 is new 4 the second time.
    expect(planOf(next, "sandbox-d9pe")).toEqual(["new 7", "lint 4", "review 4 changes>new", "new 4", "lint 2", "review 2"]);
    expect(planOf(next, "sandbox-c2nx")).toEqual(["new 8", "lint 4", "review 4 changes>new", "new 4", "lint 2", "review 2"]);
    // The others are as they were.
    for (const { id, plan } of next.beads) if (!goes.includes(id)) expect(plan, id).toEqual(planOf(two, id));
    expect(next.beads.filter((b) => b.plan.length > 3).map((b) => b.id)).toEqual(goes);
    expect(JSON.stringify(two)).toBe(kept);
  });

  test("the day after: the beads that go back run to new by the outcome, through lint and review again and on to merged, and the others go straight through", () => {
    const played = play(addLink(two, back), pageAlias);
    for (const { id } of START.beads) expect(route(played, id), id).toEqual(goes.includes(id) ? ["lint", "review", "new", "lint", "review", "merged"] : ["lint", "review", "merged"]);
    const sent = played.log.events.filter((e) => e.kind === "advanced" && e.data?.from === "review" && e.data.to === "new");
    expect(sent.map((e) => e.bead).sort()).toEqual(goes);
    expect(sent.every((e) => e.data?.outcome === "changes")).toBe(true);
    // Every bead is through before the day ends.
    expect(played.log.events.filter((e) => e.kind === "closed")).toHaveLength(START.beads.length);
    // The wagon stands at new again, at the platform it was sent back to. Nothing is drawn for the link: the track has the platforms it had.
    const n = played.log.events.findIndex((e) => e.kind === "advanced" && e.data?.outcome === "changes");
    const at = state(played.yard, played.log, n + 1);
    expect(at.beads.find((b) => b.id === played.log.events[n]!.bead)?.stage).toBe("new");
    const l = layout({ ...played.yard, beads: at.beads, edges: at.edges }, played.layout);
    expect(l.platforms.map((p) => p.stage)).toEqual(["new", "lint", "review", "merged"]);
    expect(l.vehicles.some((v) => v.platform === "sandbox/default/new")).toBe(true);
    // The yard that is played has the fields of a stage that src/project.ts names: the outcomes stay in the description.
    expect(played.yard.flows[0]!.flows[0]!.stages.some((s) => s.outcomes !== undefined)).toBe(false);
  });

  test("taken off, the way back is gone and the description is what it was, to the byte: the outcome, the next and the steps of every plan", () => {
    for (const before of [two, three]) {
      const linked = addLink(before, back);
      expect(linked).not.toEqual(before);
      const gone = removeLink(linked, back);
      expect(gone).toEqual(before);
      expect(JSON.stringify(gone)).toBe(JSON.stringify(before));
    }
    // The stage and the outcome's name say which: the stage it goes to is not needed.
    expect(removeLink(addLink(two, back), { depot: "sandbox", flow: "default", from: "review", outcome: "changes" })).toEqual(two);
  });

  test("a stage added in the way back is in both passes, and a stage added past it in the one that goes on; the way back taken off takes the copy too", () => {
    const linked = addLink(two, back);
    const scan: Addition = { ...sandbox, after: "new", before: "lint", kind: "script", name: "scan" };
    const more = addStage(linked, scan);
    expect(planOf(more, "sandbox-d9pe")).toEqual(["new 7", "scan 4", "lint 4", "review 4 changes>new", "new 4", "scan 4", "lint 2", "review 2"]);
    expect(removeLink(more, back)).toEqual(addStage(two, scan));
    const deploy: Addition = { ...sandbox, after: "review", before: "merged", kind: "person", name: "deploy" };
    const last = addStage(linked, deploy);
    // The step that goes back goes on to new, not to merged: only the pass that goes on has the stage.
    expect(stage(last, "review")?.next).toEqual(["deploy", "new"]);
    expect(planOf(last, "sandbox-d9pe")).toEqual(["new 7", "lint 4", "review 4 changes>new", "new 4", "lint 2", "review 2", "deploy 4"]);
    expect(removeLink(last, back)).toEqual(addStage(two, deploy));
    for (const yard of [more, last]) expect(() => play(yard, pageAlias)).not.toThrow();
  });

  test("a stage with two ways back: no bead takes both, the second takes beads the first did not, and either taken off leaves the other", () => {
    const both = addLink(addLink(two, back), rework);
    expect(stage(both, "review")).toEqual({ stage: "review", group: "sandbox-review", next: ["merged", "new", "lint"], outcomes: { changes: "new", rework: "lint" } });
    expect(linksOf(both, { ...sandbox, stage: "review" })).toEqual([back, rework]);
    // The first takes the beads it takes alone. The second takes some of the others, by the hash of the outcome's name too.
    expect(second.length).toBeGreaterThan(0);
    for (const { id, plan } of both.beads) expect(plan.filter((text) => text.includes(">")), id).toHaveLength(goes.includes(id) || second.includes(id) ? 1 : 0);
    expect(planOf(both, second[0]!)).toEqual([planOf(two, second[0]!)[0], "lint 4", "review 4 rework>lint", "lint 2", "review 2"]);
    const played = play(both, pageAlias);
    for (const id of second) expect(route(played, id), id).toEqual(["lint", "review", "lint", "review", "merged"]);
    for (const id of goes) expect(route(played, id), id).toEqual(["lint", "review", "new", "lint", "review", "merged"]);
    // Either taken off leaves the other, as it was given alone; in either order both give the yard back.
    expect(removeLink(both, rework)).toEqual(addLink(two, back));
    const only = removeLink(both, back);
    expect(linksOf(only, { ...sandbox, stage: "review" })).toEqual([rework]);
    expect(stage(only, "review")?.next).toEqual(["merged", "lint"]);
    for (const { id, plan } of only.beads) expect(plan, id).toEqual(second.includes(id) ? planOf(both, id) : planOf(two, id));
    expect(removeLink(only, rework)).toEqual(two);
    expect(removeLink(removeLink(both, rework), back)).toEqual(two);
  });

  test("two ways to one stage keep it in the next once, and one taken off leaves it there for the other", () => {
    const again: Link = { ...back, outcome: "redo" };
    const both = addLink(addLink(two, back), again);
    expect(stage(both, "review")?.next).toEqual(["merged", "new"]);
    expect(stage(removeLink(both, back), "review")).toEqual({ stage: "review", group: "sandbox-review", next: ["merged", "new"], outcomes: { redo: "new" } });
    expect(removeLink(removeLink(both, back), again)).toEqual(two);
  });

  test("a stage sends wagons back to the stages before it on the main line, new first, and lists the ways back it has in the order they were given", () => {
    expect(earlier(three, { ...sandbox, stage: "review" })).toEqual(["new", "scan", "lint"]);
    expect(earlier(three, { ...sandbox, stage: "scan" })).toEqual(["new"]);
    expect(earlier(three, { ...sandbox, stage: "new" })).toEqual([]);
    expect(earlier(three, { ...sandbox, stage: "nowhere" })).toEqual([]);
    expect(linksOf(three, { ...sandbox, stage: "review" })).toEqual([]);
    expect(linksOf(addLink(addLink(three, rework), back), { ...sandbox, stage: "review" })).toEqual([rework, back]);
    expect(linksOf(addLink(three, back), { ...sandbox, stage: "lint" })).toEqual([]);
  });

  // A way back is from a stage that was added, as a rename and a removal are; one the demo came with is refused.
  const came = (name: string) => new RegExp(`${name} came with the yard, and only a stage you added can change`);
  const demo: Link = { depot: "wharf", flow: "default", from: "review", to: "new", outcome: "changes" };

  test.each([
    ["the stage where the track begins", { from: "new" }, /new begins the track, and its ends stay as they are/],
    ["the terminal stage", { from: "merged" }, /merged ends the track, and its ends stay as they are/],
    ["a stage the track has not", { from: "nowhere" }, /default has no stage named nowhere/],
    ["a track the depot has not", { flow: "nowhere" }, /sandbox has no track named nowhere/],
    ["a depot the yard has not", { depot: "nowhere" }, /nowhere has no track named default/],
    ["the stage itself", { to: "review" }, /review is not before review on this track/],
    ["a stage after it", { from: "lint", to: "review" }, /review is not before lint on this track/],
    ["the end of the track", { to: "merged" }, /merged is not before review on this track/],
    ["a stage the track has not", { to: "nowhere" }, /nowhere is not before review on this track/],
    ["a capital", { outcome: "Changes" }, /An outcome name starts with a letter/],
    ["a figure first", { outcome: "1st" }, /An outcome name starts with a letter/],
    ["no name", { outcome: "" }, /An outcome name starts with a letter/],
    ["a space", { outcome: "send back" }, /An outcome name starts with a letter/],
    ["a mark", { outcome: "changes!" }, /An outcome name starts with a letter/],
    ["an outcome the stage has, to the same stage", {}, /review has an outcome named changes already/, addLink(three, back)],
    ["an outcome the stage has, to another", { to: "lint" }, /review has an outcome named changes already/, addLink(three, back)],
    // Its group, wharf-reviewers, is every depot's review group.
    ["a stage the demo came with", {}, came("review"), DESCRIPTION, demo],
  ] as [string, Partial<Link>, RegExp, Description?, Link?][])("refuses a way back from %s, with its reason", (_what, change, reason, yard = three, link = back) => {
    const was = JSON.stringify(yard);
    expect(() => addLink(yard, { ...link, ...change })).toThrow(Refusal);
    expect(() => addLink(yard, { ...link, ...change })).toThrow(reason);
    expect(JSON.stringify(yard)).toBe(was);
    expect(JSON.stringify(DESCRIPTION)).toBe(untouched);
  });

  test.each([
    ["an outcome the stage has not", { outcome: "rework" }, /review has no outcome named rework/],
    ["a stage the outcome does not go to", { to: "lint" }, /review has no outcome named changes that goes to lint/],
    ["a stage the track has not", { from: "nowhere" }, /default has no stage named nowhere/],
    ["a track the depot has not", { flow: "nowhere" }, /sandbox has no track named nowhere/],
  ] as [string, Partial<Link>, RegExp][])("refuses to take off %s, with its reason", (_what, change, reason) => {
    const yard = addLink(three, back);
    const was = JSON.stringify(yard);
    expect(() => removeLink(yard, { ...back, ...change })).toThrow(Refusal);
    expect(() => removeLink(yard, { ...back, ...change })).toThrow(reason);
    expect(JSON.stringify(yard)).toBe(was);
  });

  test("a stage renamed takes its ways back with it, and a way back to it goes to its new name: in the stage, its next and every plan", () => {
    const linked = addLink(addLink(three, back), rework);
    const check = renameStage(linked, { ...sandbox, stage: "review", name: "check" });
    expect(stage(check, "check")).toEqual({ stage: "check", group: "sandbox-check", next: ["merged", "new", "lint"], outcomes: { changes: "new", rework: "lint" } });
    expect(linksOf(check, { ...sandbox, stage: "check" })).toEqual([{ ...back, from: "check" }, { ...rework, from: "check" }]);
    expect(planOf(check, "sandbox-d9pe")).toEqual(["new 7", "scan 4", "lint 4", "check 4 changes>new", "new 4", "scan 2", "lint 2", "check 2"]);
    // A way back to lint: lint renamed, it goes to check.
    const lint = renameStage(linked, { ...sandbox, stage: "lint", name: "check" });
    expect(stage(lint, "review")).toEqual({ stage: "review", group: "sandbox-review", next: ["merged", "new", "check"], outcomes: { changes: "new", rework: "check" } });
    expect(planOf(lint, second[0]!).filter((text) => text.includes(">"))).toEqual(["review 4 rework>check"]);
    // The day after: the same beads go back the same way, by the names they have now.
    const names = (stages: unknown[]) => stages.map((to) => (to === "lint" ? "check" : to));
    const was = play(linked, pageAlias);
    const now = play(lint, pageAlias);
    for (const { id } of START.beads) expect(route(now, id), id).toEqual(names(route(was, id)));
    expect(now.log.events.filter((e) => e.data?.outcome === "rework")).toHaveLength(second.length);
    expect(JSON.stringify(linked)).not.toBe(kept);
  });

  test("a stage taken off takes its ways back with it, its own and those that go to it, and leaves no step of them in a plan", () => {
    const linked = addLink(addLink(three, back), rework);
    // Review's own go with it.
    expect(removeStage(linked, { ...sandbox, stage: "review" })).toEqual(removeStage(three, { ...sandbox, stage: "review" }));
    // The way back to lint goes when lint does, and the way back to new stays.
    expect(removeStage(linked, { ...sandbox, stage: "lint" })).toEqual(removeStage(addLink(three, back), { ...sandbox, stage: "lint" }));
    // A stage between the two ends of a way back: gone from the way and from its copy, and the way back stays.
    const bare = removeStage(addLink(three, back), { ...sandbox, stage: "lint" });
    expect(bare).toEqual(addLink(removeStage(three, { ...sandbox, stage: "lint" }), back));
    expect(stage(bare, "review")).toEqual({ stage: "review", group: "sandbox-review", next: ["merged", "new"], outcomes: { changes: "new" } });
    expect(stage(bare, "scan")?.next).toEqual(["review"]);
    expect(planOf(bare, "sandbox-d9pe")).toEqual(["new 7", "scan 4", "review 4 changes>new", "new 4", "scan 2", "review 2"]);
    // The day plays on every one of them, and each bead is through.
    for (const yard of [removeStage(linked, { ...sandbox, stage: "review" }), removeStage(linked, { ...sandbox, stage: "lint" }), bare]) {
      const played = play(yard, pageAlias);
      expect(played.log.events.filter((e) => e.kind === "closed")).toHaveLength(START.beads.length);
      for (const { id } of START.beads) expect(route(played, id).at(-1), id).toBe("merged");
    }
    expect(JSON.stringify(linked)).not.toBe(kept);
  });

  test("any run of edits plays after each, and with every way back taken off leaves the plans the stage edits made alone", () => {
    const free = ["alpha", "bravo", "charlie", "delta", "echo", "foxtrot"];
    for (let seed = 1; seed <= 40; seed++) {
      // A small generator, so that a seed that fails runs again.
      let n = seed;
      const roll = (below: number) => Math.floor(((n = (Math.imul(n, 1664525) + 1013904223) >>> 0) / 2 ** 32) * below);
      let yard: Description = START;
      // The same stage edits and no way back.
      let bare: Description = START;
      for (let i = 0; i < 12; i++) {
        const names = stagesOf(yard, "sandbox", "default").map((s) => s.stage);
        const mine = names.slice(1, -1);
        // Everything an edit chooses is chosen here, so that the same edit is the same on both yards.
        const name = free.find((f) => !names.includes(f)) ?? "";
        const at = names[roll(names.length - 1)]!;
        const it = mine[roll(mine.length)] ?? "";
        const runner = KINDS[roll(3)]!;
        const to = names[roll(Math.max(1, names.indexOf(it)))]!;
        const outcome = ["changes", "redo"][roll(2)]!;
        const own = linksOf(yard, { ...sandbox, stage: it });
        const had = own[roll(own.length)];
        const kind = mine.length === 0 ? 0 : roll(6);
        let edit: ((d: Description) => Description) | undefined;
        if (kind === 0) edit = (d) => addStage(d, { ...sandbox, after: at, before: names[names.indexOf(at) + 1]!, kind: runner, name });
        else if (kind === 1) edit = (d) => renameStage(d, { ...sandbox, stage: it, name });
        else if (kind === 2) edit = (d) => removeStage(d, { ...sandbox, stage: it });
        else if (kind < 5) edit = (d) => addLink(d, { ...sandbox, from: it, to, outcome });
        else if (had !== undefined) edit = (d) => removeLink(d, had);
        if (edit === undefined) continue;
        try {
          yard = edit(yard);
          if (kind < 3) bare = edit(bare);
        } catch (err) {
          if (!(err instanceof Refusal)) throw err;
          continue;
        }
        expect(() => play(yard, pageAlias), `seed ${seed}, edit ${i}`).not.toThrow();
      }
      for (const { stage } of stagesOf(yard, "sandbox", "default")) for (const link of linksOf(yard, { ...sandbox, stage })) yard = removeLink(yard, link);
      expect(yard, `seed ${seed}`).toEqual(bare);
    }
  });
});

describe("how many beads an agent stage works at once", () => {
  // lint, run by an agent, and review, run by a person, on the bare track, and
  // scan, a script's, before them: each has a group of its own with a limit of two.
  const { three } = grown();
  const lint = { ...sandbox, stage: "lint" };
  const limit = (d: Description, name: string) => d.groups.find((g) => g.name === `sandbox-${name}`)!.limit;
  const others = (d: Description) => d.groups.filter((g) => g.name !== "sandbox-lint");

  test("a stage a visitor added starts at two beads at once, an agent's and a person's and a script's, and only an agent's card has a limit to show", () => {
    expect(["lint", "review", "scan"].map((name) => limit(three, name))).toEqual([2, 2, 2]);
    expect(limitOf(three, lint)).toBe(2);
    expect(limitOf(three, { ...sandbox, stage: "review" })).toBeUndefined();
    expect(limitOf(three, { ...sandbox, stage: "scan" })).toBeUndefined();
  });

  test("it sets the limit of the group of an agent stage that was added, the least and the most too, and changes nothing else", () => {
    const given = JSON.stringify(three);
    for (const n of [1, 3, 8, ...LIMITS]) {
      const set = setLimit(three, { ...lint, limit: n });
      expect(limit(set, "lint")).toBe(n);
      expect(limitOf(set, lint)).toBe(n);
      // Its group as it was but for the limit; every other group, and the rest of the description, as they were.
      expect(set.groups.find((g) => g.name === "sandbox-lint")).toEqual({ ...three.groups.find((g) => g.name === "sandbox-lint"), limit: n });
      expect(others(set)).toEqual(others(three));
      expect({ ...set, groups: three.groups }).toEqual(three);
    }
    // The description given is not changed.
    expect(JSON.stringify(three)).toBe(given);
  });

  test("a limit that is not a whole number from 1 to 8 is refused, and says what is", () => {
    const rule = /An agent stage works 1 to 8 beads at once/;
    for (const n of [0, 9, -1, 2.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => setLimit(three, { ...lint, limit: n }), String(n)).toThrow(Refusal);
      expect(() => setLimit(three, { ...lint, limit: n }), String(n)).toThrow(rule);
    }
    expect(LIMITS).toEqual([1, 8]);
  });

  test("a stage of a person or a script has no limit to set, and a stage that came with the yard or ends the track is refused as any edit refuses it", () => {
    for (const stage of ["review", "scan"]) {
      expect(() => setLimit(three, { ...sandbox, stage, limit: 3 }), stage).toThrow(Refusal);
      expect(() => setLimit(three, { ...sandbox, stage, limit: 3 }), stage).toThrow(/is not an agent stage, and only an agent stage works beads at once/);
    }
    // The demo's review is an agent's, and came with the yard.
    expect(() => setLimit(DESCRIPTION, { depot: "wharf", flow: "default", stage: "review", limit: 3 })).toThrow(/review came with the yard, and only a stage you added can change/);
    expect(() => setLimit(three, { ...sandbox, stage: "new", limit: 3 })).toThrow(/new begins the track/);
    expect(() => setLimit(three, { ...sandbox, stage: "merged", limit: 3 })).toThrow(/merged ends the track/);
    expect(() => setLimit(three, { ...sandbox, stage: "ghost", limit: 3 })).toThrow(/has no stage named ghost/);
    expect(() => setLimit(three, { depot: "sandbox", flow: "ghost", stage: "lint", limit: 3 })).toThrow(/has no track named ghost/);
    // Nothing of that stage's card is offered for any of them.
    for (const stage of ["new", "merged", "ghost"]) expect(limitOf(three, { ...sandbox, stage }), stage).toBeUndefined();
    expect(limitOf(DESCRIPTION, { depot: "wharf", flow: "default", stage: "review" })).toBeUndefined();
    expect(limitOf(three, { depot: "sandbox", flow: "ghost", stage: "lint" })).toBeUndefined();
  });

  test("the day is played by it: no more beads are at the stage's group at once than its limit, and a bigger one has more at once than a smaller", () => {
    // The most beads the group has a session on at one moment of the day: from
    // the claim of a bead to its move on from the stage.
    const busiest = (d: Description) => {
      const open = new Set<string>();
      let most = 0;
      for (const e of play(d, pageAlias).log.events) {
        if (e.kind === "claimed" && e.data?.group === "sandbox-lint") open.add(e.bead!);
        if (e.kind === "advanced" && e.data?.from === "lint") open.delete(e.bead!);
        most = Math.max(most, open.size);
      }
      return most;
    };
    const [one, two, five] = [1, 2, 5].map((n) => busiest(setLimit(three, { ...lint, limit: n })));
    expect(one).toBe(1);
    expect(two).toBe(2);
    expect(five).toBeGreaterThan(two!);
    expect(five).toBeLessThanOrEqual(5);
  });

  test("the card's field takes the range that is set: the markup says the least and the most of LIMITS", () => {
    const field = /<input\b[^>]*\bid="add-at-once"[^>]*>/.exec(readFileSync("sandbox.html", "utf8"))?.[0] ?? "";
    const attributes = Object.fromEntries([...field.matchAll(/\b([\w-]+)="([^"]*)"/g)].map((m) => [m[1], m[2]]));
    expect(attributes).toMatchObject({ type: "number", min: String(LIMITS[0]), max: String(LIMITS[1]), step: "1" });
  });
});

describe("where a stage can be added", () => {
  const played = play(DESCRIPTION, pageAlias);
  const l = layout(played.yard, played.layout);
  const wharf = gaps(l).filter((g) => g.depot === "wharf" && g.flow === "default");
  // The sandbox track with one stage added and its second stage put left and
  // down: the path runs through the platforms in stage order, round a loop.
  const sandboxed = play(single(grown().one), pageAlias);
  const key = (stage: string) => `sandbox/default/${stage}`;
  const put = { [key("new")]: { x: 0, z: 12 }, [key("lint")]: { x: -3, z: 30 }, [key("merged")]: { x: 60, z: 48 } };
  const placed = layout(sandboxed.yard, sandboxed.layout, undefined, {}, [], put);
  const pathGaps = gaps(placed);
  const pair = (g: Gap) => [g.after, g.before];
  // The way of the track between two platforms: from one's exit to the other's entry.
  const way = (from: string, to: string) => join({ x: put[key(from)]!.x + PIECE, z: put[key(from)]!.z }, { x: put[key(to)]!.x - PIECE, z: put[key(to)]!.z })!;
  // How far a point is from a line of points.
  const apart = (points: Point[], p: Point) =>
    Math.min(
      ...points.map((a, i) => {
        const b = points[i + 1] ?? a;
        const [dx, dz] = [b.x - a.x, b.z - a.z];
        const t = dx === 0 && dz === 0 ? 0 : Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz)));
        return Math.hypot(p.x - (a.x + dx * t), p.z - (a.z + dz * t));
      }),
    );
  // How far along a line a point is, by length.
  const walked = (points: Point[], p: Point) => {
    let far = 0;
    for (let i = 1; i < points.length; i++) {
      if (apart([points[i - 1]!, points[i]!], p) < 1e-9) return far + Math.hypot(p.x - points[i - 1]!.x, p.z - points[i - 1]!.z);
      far += measure([points[i - 1]!, points[i]!]);
    }
    return NaN;
  };

  test("each two platforms that follow each other on a main line are a gap, and a siding has none", () => {
    expect(wharf.map((g) => [g.after, g.before])).toEqual([
      ["backlog", "new"],
      ["new", "review"],
      ["review", "approved"],
      ["approved", "merged"],
    ]);
    // Decide stands beside the line, between new and review.
    expect(l.platforms.find((p) => p.key === "wharf/default/decide")?.siding).toBe(true);
    // The platforms between the ends of the line are the ones to press: not the first, the terminal or the siding.
    expect(added(l).filter((p) => p.depot === "wharf" && p.flow === "default").map((p) => p.stage)).toEqual(["new", "review", "approved"]);

    // A placed track follows its path when the next stage stands left of the first.
    expect(placed.platforms.find((p) => p.stage === "lint")!.at.x).toBeLessThan(placed.platforms.find((p) => p.stage === "new")!.at.x);
    expect(measure(way("new", "lint"))).toBeGreaterThan(40);
    expect(pathGaps.map(pair)).toEqual([["new", "lint"], ["lint", "merged"]]);
    expect(added(placed).map((p) => p.stage)).toEqual(["lint"]);
  });

  test("a point on the track between the middles of two platforms is in their gap", () => {
    const gap = wharf[1]!;
    expect(gap.at.z).toBe(l.tracks.find((t) => t.depot === "wharf" && t.flow === "default")!.at.z);
    expect(between(l, gap.at)).toEqual(gap);
    expect(between(l, { x: gap.from, z: gap.at.z + REACH - 0.01 })).toEqual(gap);
    expect(between(l, { x: gap.to - 0.01, z: gap.at.z - REACH + 0.01 })).toEqual(gap);
    // Past the middle of the next platform it is the next gap's.
    expect(between(l, { x: gap.to, z: gap.at.z })).toEqual(wharf[2]);

    // On a placed track, the gap lies halfway by length along the loop or S.
    const [first, second] = pathGaps;
    const loop = way("new", "lint");
    expect(apart(loop, first!.at)).toBeCloseTo(0, 9);
    expect(walked(loop, first!.at)).toBeCloseTo(measure(loop) / 2, 9);
    expect(first!.at).not.toEqual({ x: -1.5, z: placed.tracks[0]!.at.z });
    const s = way("lint", "merged");
    expect(apart(s, second!.at)).toBeCloseTo(0, 9);
    expect(walked(s, second!.at)).toBeCloseTo(measure(s) / 2, 9);
    expect([first!.from, first!.to]).toEqual([0, -3]);
  });

  test("a point beside the track, or before its first platform or past its last, is in none", () => {
    const gap = wharf[1]!;
    expect(between(l, { x: gap.at.x, z: gap.at.z + REACH + 0.01 })).toBeUndefined();
    expect(between(l, { x: gap.at.x, z: gap.at.z - REACH - 0.01 })).toBeUndefined();
    expect(between(l, { x: wharf[0]!.from - 0.01, z: gap.at.z })).toBeUndefined();
    expect(between(l, { x: wharf.at(-1)!.to, z: gap.at.z })).toBeUndefined();

    // A point on the loop is in its gap, including within REACH of the path.
    const [first, second] = pathGaps;
    const loop = way("new", "lint");
    expect(between(placed, first!.at)).toEqual(first);
    for (const part of [0.1, 0.3, 0.7, 0.9]) {
      const p = along(loop, part);
      expect(between(placed, { x: p.x, z: p.z }), `${part}`).toEqual(first);
    }
    const p = along(loop, 0.5);
    const aside = (by: number) => ({ x: p.x + by * Math.cos(p.angle + Math.PI / 2), z: p.z - by * Math.sin(p.angle + Math.PI / 2) });
    expect(between(placed, aside(REACH - 0.05))).toEqual(first);
    expect(between(placed, aside(REACH + 0.05))).toBeUndefined();
    expect(between(placed, second!.at)).toEqual(second);
    expect(between(placed, { x: -1.5, z: placed.tracks[0]!.at.z })).toBeUndefined();
    const [here] = gaps(l);
    expect(between(l, here!.at)).toEqual(here);
  });

  test("every gap of the yard is one a stage is added to, but where no bead goes from one platform to the next", () => {
    const refused: string[] = [];
    for (const g of gaps(l)) {
      for (const kind of KINDS) {
        const add: Addition = { depot: g.depot, flow: g.flow, after: g.after, before: g.before, kind, name: "probe" };
        try {
          // The day plays from it, whatever the stage and what runs it.
          play(addStage(DESCRIPTION, add), pageAlias);
        } catch (err) {
          if (!(err instanceof Refusal)) throw err;
          expect(err.message).toMatch(/^No bead goes from/);
          if (kind === "agent") refused.push(`${g.depot}/${g.flow}: ${g.after} to ${g.before}`);
        }
      }
    }
    expect(refused).toEqual(["wharf/wharf.train: review to merge", "wharf/wharf.train: merge to approved"]);
  });

  test("a press is on the plus whose square it is in, whatever the zoom: HIT across and down, and the nearer where two meet", () => {
    const [first, second] = wharf;
    const marks: Mark<Gap>[] = [
      { of: first!, x: 100, y: 200 },
      { of: second!, x: 130, y: 200 },
    ];
    expect(HIT).toBeGreaterThanOrEqual(44);
    // On a plus's middle, and at the edge of its square on every side.
    expect(pressed(marks, { x: 100, y: 200 })?.of).toBe(first);
    for (const [x, y] of [[100 - HIT / 2, 200], [100, 200 - HIT / 2], [100, 200 + HIT / 2], [100 - HIT / 2, 200 + HIT / 2]] as const) expect(pressed(marks, { x, y })?.of, `${x} ${y}`).toBe(first);
    // A hair past it, on the side no other square is on, it is on none.
    expect(pressed(marks, { x: 100 - HIT / 2 - 0.5, y: 200 })).toBeUndefined();
    expect(pressed(marks, { x: 100, y: 200 - HIT / 2 - 0.5 })).toBeUndefined();
    expect(pressed(marks, { x: 100, y: 200 + HIT / 2 + 0.5 })).toBeUndefined();
    expect(pressed(marks, { x: 130 + HIT / 2 + 0.5, y: 200 })).toBeUndefined();
    // The squares overlap: between the two middles, the nearer one's.
    expect(pressed(marks, { x: 114, y: 200 })?.of).toBe(first);
    expect(pressed(marks, { x: 116, y: 200 })?.of).toBe(second);
    // Off the line between the middles, by the distance and not by the side.
    expect(pressed(marks, { x: 118, y: 215 })?.of).toBe(second);
    expect(pressed(marks, { x: 112, y: 185 })?.of).toBe(first);
    expect(pressed([], { x: 0, y: 0 })).toBeUndefined();
    // A mark carries whatever it is of: a platform's is found the same way.
    const platforms = l.platforms.filter((p) => p.depot === "wharf" && p.flow === "default" && !p.siding).map((of, i): Mark<Platform> => ({ of, x: 10 + 100 * i, y: 50 }));
    expect(pressed(platforms, { x: 112, y: 60 })?.of.stage).toBe("new");
  });
});

describe("a track in a row of pieces", () => {
  // What a page puts every platform at until its visitor moves one: the slots, on the grid, and then the row.
  const slotted = (d: Description) => {
    const p = play(d, pageAlias);
    const bare = layout(p.yard, p.layout).platforms.filter((o) => !o.siding);
    return layout(p.yard, p.layout, undefined, {}, [], Object.fromEntries(bare.map((o) => [o.key, snap(middleOf(o))])));
  };
  const key = (stage: string) => `sandbox/default/${stage}`;
  const stages = ["new", "scan", "lint", "review", "merged"];

  test("the bare track of two platforms is its slots, a pitch of 12 apart, level and on the grid", () => {
    expect(row(slotted(START))).toEqual({ [key("new")]: { x: 0, z: 12 }, [key("merged")]: { x: 12, z: 12 } });
  });

  test("each platform's piece begins where the one before it ends: the middles are the halves of two pieces apart, and an agent stage's two bays make room", () => {
    // scan is a script's, lint an agent's with two bays, review a person's: halves 6, 6, 9, 6, 6.
    const spots = row(slotted(grown().three));
    expect(stages.map((s) => spots[key(s)]!.x)).toEqual([0, 12, 27, 42, 54]);
    expect(stages.map((s) => spots[key(s)]!.z)).toEqual([12, 12, 12, 12, 12]);
    for (const s of stages) expect(spots[key(s)]!.x % GRID, s).toBe(0);
    // More bays, more room: the pieces after lint go on by what its piece grew.
    for (const [limit, half_] of [[1, 6], [3, 12], [4, 15]] as const) {
      const set = row(slotted(setLimit(grown().three, { ...sandbox, stage: "lint", limit })));
      expect(stages.map((s) => set[key(s)]!.x), `${limit}`).toEqual([0, 12, 18 + half_, 18 + 2 * half_ + 6, 18 + 2 * half_ + 18]);
    }
  });

  test("laid as placed, the row is one straight from the headshunt to the last piece, no platform is off the track, and each stands where the pieces serve it", () => {
    for (const limit of [1, 2, 4]) {
      const d = setLimit(grown().three, { ...sandbox, stage: "lint", limit });
      const p = play(d, pageAlias);
      const put = row(slotted(d));
      const l = layout(p.yard, p.layout, undefined, {}, [], put);
      const [track] = l.tracks;
      // One straight, with each join of no length: no point twice and no turn.
      const cut = stretches(track!.path!);
      expect(cut, `${limit}`).toHaveLength(1);
      expect(cut[0]!.turn).toBe(false);
      expect(track!.path!.at(-1)).toEqual({ x: put[key("merged")]!.x + PIECE, z: 12 });
      // Each platform stands where the pieces serve it, among the others as they are.
      for (const s of stages) expect(placeAt(l, key(s), put[key(s)]!), `${limit} ${s}`).toEqual(put[key(s)]);
      // The slabs are clear of each other, as placeAt asks: half of two pieces is more than the slab and its margin.
      for (const s of stages.slice(1)) {
        const [a, b] = [stages[stages.indexOf(s) - 1]!, s].map((o) => l.platforms.find((q) => q.stage === o)!);
        expect(b!.at.x - a!.at.x).toBeGreaterThan(PLATFORM_LENGTH + 1);
      }
    }
  });

  test("it asks nothing of the yard but its layout, and a siding stands off the row", () => {
    const l = slotted(grown().three);
    const given = JSON.stringify(l);
    row(l);
    expect(JSON.stringify(l)).toBe(given);
    // The demo's wharf default flow has a siding stage: its platform is no part of the row.
    const demo = play(DESCRIPTION, pageAlias);
    const flow = demo.yard.flows.find((f) => f.depot === "wharf")!.flows[0]!;
    const siding = flow.stages.find((s) => s.human === true && s !== flow.stages[0])!;
    const rowed = row(layout(demo.yard, demo.layout));
    expect(rowed[`wharf/default/${flow.stages[0]!.stage}`]).toBeDefined();
    expect(rowed[`wharf/default/${siding.stage}`]).toBeUndefined();
  });
});

describe("where a platform of a placed track can stand", () => {
  // The sandbox's track with two stages added: new, lint, review and merged,
  // each put where an S joins it to the next. lint's entry is 9 below and 9
  // right of new's exit. The tests move one of them, `lint` mostly, and change
  // what stands round it where a case needs it.
  const played = play(single(grown().two), pageAlias);
  const key = (stage: string) => `sandbox/default/${stage}`;
  const at = (x: number, z: number): Point => ({ x, z });
  const put = { [key("new")]: at(0, 12), [key("lint")]: at(21, 21), [key("review")]: at(45, 45), [key("merged")]: at(72, 21) };
  const laid = (over: Record<string, Point> = {}) => layout(played.yard, played.layout, undefined, {}, [], { ...put, ...over });
  const l = laid();
  const lint = (to: Point, on = l) => placeAt(on, key("lint"), to);

  test("the fixture is one track of four platforms, each joined to the next", () => {
    expect(l.tracks).toHaveLength(1);
    expect(l.tracks[0]!.path).toBeDefined();
    expect(l.platforms.map((p) => p.stage)).toEqual(["new", "lint", "review", "merged"]);
    expect(l.platforms.map(middleOf)).toEqual(Object.values(put));
  });

  test("it gives back a spot that the pieces serve: an S, 9 below and 9 right of the previous piece's exit, a shift, a straight, and a loop", () => {
    // new's exit is (6, 12): the entry 9 below and 9 right of it is (15, 21), and lint's middle 6 on.
    expect(lint(at(21, 21))).toEqual(at(21, 21));
    // Level with new, a straight; and a bigger S.
    expect(lint(at(21, 12))).toEqual(at(21, 12));
    expect(lint(at(24, 24))).toEqual(at(24, 24));
    // 3 below and 9 right of it, a shift: it takes 6 along; and the least a step across takes, 3 along.
    expect(lint(at(21, 15))).toEqual(at(21, 15));
    expect(lint(at(15, 13.5))).toEqual(at(15, 13.5));
    // 18 below new's exit and to the left of it, a loop from new, and an S on to review.
    expect(lint(at(-3, 30))).toEqual(at(-3, 30));
  });

  test("it refuses a spot the pieces cannot join to the platform before it or to the one after it", () => {
    // 6 below new's exit takes 12 along as a shift, and has 9, and is under two turns for an S; 3 below it takes 6 along, and has 3.
    expect(lint(at(21, 18))).toBeUndefined();
    expect(lint(at(15, 15))).toBeUndefined();
    expect(lint(at(12, 13.5))).toBeUndefined();
    // A loop is 18 across the track and none ahead: 15 across is neither a loop nor an S.
    expect(lint(at(-3, 27))).toBeUndefined();
    // The join on to review counts as well: its entry is 3 below lint's exit, and 3 along it, short of the 6 a shift takes.
    expect(lint(at(21, 21), laid({ [key("review")]: at(36, 24) }))).toBeUndefined();
    // 3 more along, and the shift is there.
    expect(lint(at(21, 21), laid({ [key("review")]: at(39, 24) }))).toEqual(at(21, 21));
  });

  test("it refuses a spot whose slab is on another platform's, or within a unit of it, and takes the next step clear of it", () => {
    // merged is joined from review by a loop at each of these spots, so only
    // the slabs say where it cannot stand: new's, at (0, 12), has its slab 1.4
    // below the rail, 9.4 long and 1.4 across.
    const merged = (to: Point, on = l) => placeAt(on, key("merged"), to);
    expect(merged(at(0, 12))).toBeUndefined();
    expect(merged(at(9, 12))).toBeUndefined();
    // Not on it: 0.1 of ground between the slabs, and the margin is 1.
    expect(merged(at(0, 13.5))).toBeUndefined();
    // 1.6 between them across, and 1.1 along.
    expect(merged(at(0, 15))).toEqual(at(0, 15));
    expect(merged(at(10.5, 12))).toEqual(at(10.5, 12));
    // The same spot, with new gone from there: the slab was what refused it.
    expect(merged(at(0, 13.5), laid({ [key("new")]: at(0, 90) }))).toEqual(at(0, 13.5));
    // A platform's own slab is no other's.
    expect(lint(at(21, 21))).toEqual(at(21, 21));
  });

  test("it refuses a spot where the track would leave its board: a loop past the left edge, a row above the head, a headshunt past the edge", () => {
    // A second stage 18 below the first: at x = -6 its loop turns past the
    // board's edge, and at -4.5 it runs along the line one unit in from it.
    expect(lint(at(-4.5, 30))).toEqual(at(-4.5, 30));
    expect(lint(at(-6, 30))).toBeUndefined();
    // Off the grid, which the page never asks: a loop along the edge itself, at -16, is no more in than past it.
    expect(lint(at(-5.5, 30))).toBeUndefined();
    // The board's head is 4 below its top, which is 0: a row at 6 is clear of it, one at 3 is not.
    const high = laid({ [key("new")]: at(0, 15) });
    expect(lint(at(21, 6), high)).toEqual(at(21, 6));
    expect(lint(at(21, 3), high)).toBeUndefined();
    // The first platform's headshunt, 6 before its piece, has to be on the board too: its piece alone would stand at -9.
    const first = (to: Point) => placeAt(l, key("new"), to);
    expect(first(at(-3, 12))).toEqual(at(-3, 12));
    expect(first(at(-4.5, 12))).toBeUndefined();
  });

  test("it looks at the move and not at the rest of the track: a platform may be moved where another join was left to a fallback straight", () => {
    // review at (33, 24): its entry, (27, 24), is 3 below lint's exit, (27, 21), which no piece joins.
    const broken = laid({ [key("review")]: at(33, 24) });
    expect(join(at(27, 21), at(27, 24))).toBeUndefined();
    expect(placeAt(broken, key("new"), at(0, 12))).toEqual(at(0, 12));
    // lint moved to where both its joins fit is accepted, and where one does not, is not.
    expect(lint(at(12, 12), broken)).toEqual(at(12, 12));
    expect(lint(at(21, 21), broken)).toBeUndefined();
  });

  test("the platforms stand in the order of the track where its path passes through a later platform's entry", () => {
    // review at (12, 12) has its entry at (6, 12), which is new's exit: the path passes that point twice,
    // and the first is new's. review is found by its piece, the entry and then the exit.
    const tight = laid({ [key("review")]: at(12, 12) });
    expect(tight.tracks[0]!.path!.filter((p) => p.x === 6 && p.z === 12)).toHaveLength(2);
    expect(gaps(tight).map((g) => [g.after, g.before])).toEqual([["new", "lint"], ["lint", "review"], ["review", "merged"]]);
    expect(added(tight).map((p) => p.stage)).toEqual(["lint", "review"]);
  });

  test("a platform that is not there has no spot, and a track in a row, which nothing put, is asked about as it stands", () => {
    expect(placeAt(l, key("ghost"), at(0, 0))).toBeUndefined();
    expect(placeNear(l, key("ghost"), at(0, 0))).toBeUndefined();
    expect(placeDrag(l, key("ghost"), at(0, 0), put)).toBeUndefined();
    const row = layout(played.yard, played.layout);
    expect(row.tracks[0]!.path).toBeUndefined();
    const slot = middleOf(row.platforms.find((p) => p.stage === "lint")!);
    expect(placeAt(row, key("lint"), slot)).toEqual(slot);
    // A row's platforms are 12 apart: 3 along, lint's slab would be 9 from the next one's, which is on it.
    expect(placeAt(row, key("lint"), { x: slot.x + 3, z: slot.z })).toBeUndefined();
  });

  test("a spot is asked for from the nearest grid point, looking out ring by ring: the midpoint if it is served, else the nearest step that is", () => {
    const midway = (a: string, b: string) => {
      const [p, q] = [a, b].map((stage) => middleOf(l.platforms.find((o) => o.stage === stage)!));
      return at((p!.x + q!.x) / 2, (p!.z + q!.z) / 2);
    };
    // Between new and review: a grid point, and served.
    expect(midway("new", "review")).toEqual(at(22.5, 28.5));
    expect(placeNear(l, key("lint"), at(22.5, 28.5))).toEqual(at(22.5, 28.5));
    // A point off the grid is the grid point nearest it.
    expect(placeNear(l, key("lint"), at(22.8, 28.2))).toEqual(at(22.5, 28.5));

    // review stands next to new in the row, with no room between them: the nearest
    // spot lint is served at is one a loop reaches from new's exit, 18 below the row,
    // and a loop back up to review's entry.
    const tight = laid({ [key("review")]: at(12, 12) });
    const found = placeNear(tight, key("lint"), at(6, 12))!;
    expect(found).toEqual(at(6, 30));
    // Nothing in a ring nearer than its own is served.
    const ring = (p: Point) => Math.max(Math.abs(p.x - 6), Math.abs(p.z - 12)) / GRID;
    expect(ring(found)).toBe(12);
    for (let i = -11; i <= 11; i++) {
      for (let j = -11; j <= 11; j++) expect(placeAt(tight, key("lint"), at(6 + i * GRID, 12 + j * GRID)), `${i} ${j}`).toBeUndefined();
    }
    expect(placeAt(tight, key("lint"), found)).toEqual(found);
  });

  // The same track with lint working that many beads at once: a bay each, up to four, and a piece as long as its longest turnout is, 6, 9, 12 or 15 either side.
  const wide = (limit: number, over: Record<string, Point> = {}) => {
    const p = play(setLimit(grown().two, { ...sandbox, stage: "lint", limit }), pageAlias);
    return layout(p.yard, p.layout, undefined, {}, [], { ...put, ...over });
  };
  // A platform of another track, which the track's own tests have no need of: with its rail's middle at a spot, and bays if it is given them.
  const elsewhere = (middle: Point, n = 1): Platform => {
    const { piece: _piece, bays: _bays, ...bare } = l.platforms[0]!;
    return { ...bare, key: "quay/default/a", depot: "quay", flow: "default", stage: "a", at: at(middle.x, middle.z + PLATFORM_Z), front: at(middle.x + 2.95, middle.z), ...(n > 1 ? { bays: Array.from({ length: n }, (_, i) => at(middle.x + 2.95, middle.z - i * GRID)) } : {}) };
  };
  const among = (on: ReturnType<typeof layout>, ...platforms: Platform[]) => ({ ...on, platforms: [...on.platforms, ...platforms] });

  test("a platform with bays has a longer piece, and the pieces have to join its ends to its neighbours: where a piece of 12 is served an S away from new's exit, one of 24 is not", () => {
    const three = wide(3);
    expect(three.platforms.find((p) => p.stage === "lint")!.piece).toEqual([at(9, 21), at(33, 21)]);
    // new's exit is (6, 12). Entry 15 is 9 right and 9 below it, an S; entry 9 is 3 right of it, none.
    expect(lint(at(21, 21), l)).toEqual(at(21, 21));
    expect(lint(at(21, 21), three)).toBeUndefined();
    // Its entry 9 right and 9 below, and its exit under review's entry for a loop up to it.
    expect(lint(at(27, 21), three)).toEqual(at(27, 21));
    // Two bays, a piece of 18: the same entry is 3 short, and the exit 3 short of a loop, so the next step on is the one served.
    expect(lint(at(27, 21), wide(2))).toBeUndefined();
    expect(lint(at(30, 21), wide(2))).toEqual(at(30, 21));
  });

  test("the next platform is joined from the exit of the longer piece", () => {
    const [one, three] = [l, wide(3)];
    const review = (to: Point, on: typeof l) => placeAt(on, key("review"), to);
    // lint's exit is (27, 21) with one bay and (33, 21) with three. An entry 9 right and 9 below the one is review at (42, 30), and for the other it is at (48, 30).
    expect(review(at(42, 30), one)).toEqual(at(42, 30));
    expect(review(at(42, 30), three)).toBeUndefined();
    expect(review(at(48, 30), three)).toEqual(at(48, 30));
  });

  test("a platform's bays are kept clear of another platform's slab, as its slab is of another's bays", () => {
    // Another track's slab 2 above lint's rail, over the middle of its bays: it stands clear of lint's own slab, and of one bay.
    const clear = (x: number) => elsewhere(at(x, 17.6));
    expect(clear(27).at).toEqual(at(27, 19));
    expect(lint(at(27, 21), wide(3))).toEqual(at(27, 21));
    expect(lint(at(27, 21), among(wide(3), clear(27)))).toBeUndefined();
    expect(lint(at(30, 21), among(wide(2), clear(30)))).toBeUndefined();
    expect(lint(at(24, 21), among(wide(1), clear(24)))).toEqual(at(24, 21));
    // A slab can cover the turnout beyond the straight's end, even where it is
    // clear of the straight and of the platform's own slab.
    expect(lint(at(27, 21), among(wide(3), elsewhere(at(40.7, 18.5))))).toBeUndefined();
    // The slab of lint's, in its turn, over the three bays of another's platform that has its middle 4 below the rail of lint's: beside the bays, not on them, it is let be.
    const bays = elsewhere(at(21, 25), 3);
    expect(lint(at(21, 21), among(l, bays))).toBeUndefined();
    // The other platform's turnout reaches under the slab although its straight
    // ends just beyond it.
    expect(lint(at(27, 21), among(l, elsewhere(at(37.8, 25.4), 3)))).toBeUndefined();
    expect(lint(at(21, 21), among(l, elsewhere(at(21, 25))))).toEqual(at(21, 21));
    expect(lint(at(21, 21), among(l, elsewhere(at(21, 29), 3)))).toEqual(at(21, 21));
  });

  test("a platform's bays are kept on its board, below its head, whole", () => {
    // new 3 down: an S 9 below it and 9 right of its exit is at 6, and three bays reach 3.75 above the rail there, into the head.
    const high = { [key("new")]: at(0, 15) };
    expect(lint(at(21, 6), wide(1, high))).toEqual(at(21, 6));
    expect(lint(at(27, 6), wide(3, high))).toBeUndefined();
  });

  test("a spot for a platform whose piece grew is asked for from where it stands: the nearest the pieces serve", () => {
    const three = wide(3);
    // At 21, 21 it was served with a piece of 12 and is not with one of 24. The nearest spot that is served has the entry 9 right of new's exit: 6 steps of the grid on, no further than any other.
    const found = placeNear(three, key("lint"), at(21, 21))!;
    expect(found).toEqual(at(27, 21));
    expect(lint(found, three)).toEqual(found);
    // A spot it has is the spot it keeps.
    expect(placeNear(l, key("lint"), at(21, 21))).toEqual(at(21, 21));
  });

  describe("dragged along the track", () => {
    // The same track level at pitch 12, as the page starts it: each piece's exit
    // is the next one's entry, and a slab is 2.6 from the next.
    const flat = { [key("new")]: at(0, 12), [key("lint")]: at(12, 12), [key("review")]: at(24, 12), [key("merged")]: at(36, 12) };
    const level = (over: Record<string, Point> = {}, on: Played = played) => layout(on.yard, on.layout, undefined, {}, [], { ...flat, ...over });
    // What a drag of the stage to a spot gives: on the track as the last step of the drag left it, and from where it began.
    const drag = (stage: string, to: Point, on = level(), from: Record<string, Point> = flat) => placeDrag(on, key(stage), to, from);

    test("the track is level, every join of no length", () => {
      const on = level();
      expect(on.platforms.map(middleOf)).toEqual(Object.values(flat));
      expect(stretches(on.tracks[0]!.path!)).toHaveLength(1);
      expect(on.platforms.every((p) => p.piece![1].x - p.piece![0].x === 12)).toBe(true);
    });

    test("a spot that the pieces serve is the one spot, and the platforms after it stay where they stood", () => {
      expect(drag("lint", at(12, 12))).toEqual({ [key("lint")]: at(12, 12) });
      // 18 below: a loop out of new's exit and another up into review's entry, with nothing to push.
      expect(drag("lint", at(12, 30))).toEqual({ [key("lint")]: at(12, 30) });
    });

    test("a platform dragged off its row is pushed right as far as the shift or the S takes, and the platforms after it with it, all by as much", () => {
      // [across the row, where lint stands, how far the rest are pushed]. A step across takes 3 along: lint's entry is 3 past new's exit; its exit is
      // 3 short of review's entry, which is 6 on, as lint is, so review has to move 6, and merged with it.
      for (const [down, x, by] of [[1.5, 15, 6], [3, 18, 12], [4.5, 21, 18], [7.5, 27, 30], [9, 21, 18], [12, 21, 18], [-1.5, 15, 6], [-4.5, 21, 18]] as const) {
        const spots = { [key("lint")]: at(x, 12 + down), [key("review")]: at(24 + by, 12), [key("merged")]: at(36 + by, 12) };
        expect(drag("lint", at(12, 12 + down)), `${down}`).toEqual(spots);
        // As the page asks, from the start of the drag, and as a test without it would: the platforms are where they stand.
        expect(drag("lint", at(12, 12 + down), level(), {}), `${down}`).toEqual(spots);
      }
    });

    test("dragged along its row it goes no further left than the platform before it, which never moves, and takes the ones after it along as it goes right", () => {
      expect(drag("lint", at(0, 12))).toEqual({ [key("lint")]: at(12, 12) });
      expect(drag("lint", at(6, 12))).toEqual({ [key("lint")]: at(12, 12) });
      // A piece is no nearer the next one's than its own length: right of where it was, the ones after it stand a piece on.
      expect(drag("lint", at(24, 12))).toEqual({ [key("lint")]: at(24, 12), [key("review")]: at(36, 12), [key("merged")]: at(48, 12) });
      expect(drag("lint", at(30, 12))).toEqual({ [key("lint")]: at(30, 12), [key("review")]: at(42, 12), [key("merged")]: at(54, 12) });
    });

    test("the first platform has none before it to be pushed by, and pushes the rest; the last has none after it", () => {
      // new 1.5 down: its exit is (6, 13.5), and lint's entry is 3 on to it: all three after it move 3.
      expect(drag("new", at(0, 13.5))).toEqual({ [key("new")]: at(0, 13.5), [key("lint")]: at(15, 12), [key("review")]: at(27, 12), [key("merged")]: at(39, 12) });
      // merged 1.5 down: its entry is 3 on from review's exit, (30, 12).
      expect(drag("merged", at(36, 13.5))).toEqual({ [key("merged")]: at(39, 13.5) });
    });

    test("a platform with bays has a longer piece, and is pushed by that: its entry is a shift past the exit before it, and its exit is as far short of the next entry", () => {
      const two = level({}, play(grown().two, pageAlias));
      expect(two.platforms.find((p) => p.stage === "lint")!.piece).toEqual([at(3, 12), at(21, 12)]);
      // new's exit is (6, 12): the piece reaches half(2), 9, either side of lint's middle, and the shift takes 3: lint is at 6 + 9 + 3, and its exit, at 27, is 3 short of review's, which is 12 on.
      expect(drag("lint", at(12, 13.5), two)).toEqual({ [key("lint")]: at(6 + half(2) + 3, 13.5), [key("review")]: at(36, 12), [key("merged")]: at(48, 12) });
      // A piece of one bay, the same drag: 6 and 3, and the others move 6.
      expect(drag("lint", at(12, 13.5))).toEqual({ [key("lint")]: at(6 + half(1) + 3, 13.5), [key("review")]: at(30, 12), [key("merged")]: at(42, 12) });
    });

    test("it gives none where the pieces cannot serve it: another track's slab in the way of the platform or of one it pushes, the head of the board, the left edge", () => {
      // Another platform's slab where lint is pushed to, (15, 13.5), and where review is, (30, 12): lint at (12, 13.5) is pushed, and the slab is in the way.
      expect(drag("lint", at(12, 13.5), among(level(), elsewhere(at(15, 13.5))))).toBeUndefined();
      expect(drag("lint", at(12, 13.5), among(level(), elsewhere(at(30, 12))))).toBeUndefined();
      // Clear of both, it is the same push.
      expect(drag("lint", at(12, 13.5), among(level(), elsewhere(at(30, 30))))).toEqual(drag("lint", at(12, 13.5)));
      // The board's head is 4 below its top: an S up to 3 runs into it, and a shift up to 4.5 does not.
      expect(drag("lint", at(12, 3))).toBeUndefined();
      expect(drag("lint", at(12, 4.5))).toEqual({ [key("lint")]: at(27, 4.5), [key("review")]: at(24 + 30, 12), [key("merged")]: at(36 + 30, 12) });
      // The first platform has its headshunt before its piece, and it stays on the board as it does for placeAt.
      expect(drag("new", at(-4.5, 12))).toBeUndefined();
      expect(drag("new", at(-3, 12))).toEqual({ [key("new")]: at(-3, 12) });
    });

    test("a finger that goes back has the platforms back: the answer is the same whatever the last step pushed them to, and they stand where the drag began", () => {
      const pushed = drag("lint", at(12, 16.5))!;
      expect(pushed).toEqual({ [key("lint")]: at(21, 16.5), [key("review")]: at(42, 12), [key("merged")]: at(54, 12) });
      const after = level(pushed);
      // Onto review's first spot, which lint's step before left empty, and back on its row among them.
      for (const want of [at(12, 12), at(12, 13.5), at(24, 12), at(12, 30), at(30, 15), at(12, 3), at(12, 16.5)]) {
        expect(drag("lint", want, after), `${want.x},${want.z}`).toEqual(drag("lint", want));
      }
      expect({ ...flat, ...drag("lint", at(12, 12), after) }).toEqual(flat);
    });

    test("whatever it gives, the pieces serve: each spot among the others, each join of the track, and the platforms before the dragged one are not moved", () => {
      const order = ["new", "lint", "review", "merged"];
      const on = level();
      const given = JSON.stringify(on);
      for (const stage of order) {
        for (const x of [0, 6, 12, 24, 36, 48]) {
          for (const z of [3, 6, 12, 13.5, 15, 21, 30]) {
            const spots = drag(stage, at(x, z), on);
            if (spots === undefined) continue;
            const where = `${stage} ${x},${z}`;
            const after = level(spots);
            for (const [k, spot] of Object.entries(spots)) expect(placeAt(after, k, spot), `${where} ${k}`).toEqual(spot);
            expect(Object.keys(spots).every((k) => order.indexOf(k.split("/")[2]!) >= order.indexOf(stage)), where).toBe(true);
            for (let i = 1; i < after.platforms.length; i++) expect(fits(after.platforms[i - 1]!.piece![1], after.platforms[i]!.piece![0]), `${where} ${i}`).toBe(true);
          }
        }
      }
      expect(JSON.stringify(on)).toBe(given);
    });
  });
});
