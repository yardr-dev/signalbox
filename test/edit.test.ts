// What a visitor to the sandbox does to the demo's yard: where a stage can be
// added (src/edit.ts), the description with one added, renamed or taken off,
// and the day that is played from it again (src/demo.ts).
import { describe, expect, test } from "vitest";
import { DESCRIPTION, pageAlias, play, START, type Description, type Played } from "../src/demo";
import { added, addStage, between, gaps, HIT, KINDS, platformAt, pressed, REACH, Refusal, removeStage, renameStage, type Addition, type Gap, type Mark, type Removal, type Renaming } from "../src/edit";
import { layout, PLATFORM_LENGTH, PLATFORM_WIDTH, type Platform } from "../src/layout";
import { state } from "../src/replay";
import type { Stage } from "../src/yard";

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

  test.each(orders(["scan", "lint", "review"]))("the three taken off in turn, %s then %s then %s, give the bare yard's plans back", (...order) => {
    let next = three;
    for (const stage of order) next = removeStage(next, { ...sandbox, stage });
    expect(plans(next)).toEqual(plans(START));
    expect(next).toEqual(START);
    expect(JSON.stringify(next)).toBe(JSON.stringify(START));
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

describe("where a stage can be added", () => {
  const played = play(DESCRIPTION, pageAlias);
  const l = layout(played.yard, played.layout);
  const wharf = gaps(l).filter((g) => g.depot === "wharf" && g.flow === "default");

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
  });

  test("a point on the track between the middles of two platforms is in their gap", () => {
    const gap = wharf[1]!;
    expect(gap.at.z).toBe(l.tracks.find((t) => t.depot === "wharf" && t.flow === "default")!.at.z);
    expect(between(l, gap.at)).toEqual(gap);
    expect(between(l, { x: gap.from, z: gap.at.z + REACH - 0.01 })).toEqual(gap);
    expect(between(l, { x: gap.to - 0.01, z: gap.at.z - REACH + 0.01 })).toEqual(gap);
    // Past the middle of the next platform it is the next gap's.
    expect(between(l, { x: gap.to, z: gap.at.z })).toEqual(wharf[2]);
  });

  test("a point beside the track, or before its first platform or past its last, is in none", () => {
    const gap = wharf[1]!;
    expect(between(l, { x: gap.at.x, z: gap.at.z + REACH + 0.01 })).toBeUndefined();
    expect(between(l, { x: gap.at.x, z: gap.at.z - REACH - 0.01 })).toBeUndefined();
    expect(between(l, { x: wharf[0]!.from - 0.01, z: gap.at.z })).toBeUndefined();
    expect(between(l, { x: wharf.at(-1)!.to, z: gap.at.z })).toBeUndefined();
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
