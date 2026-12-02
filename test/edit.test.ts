// What a visitor to the sandbox does to the demo's yard: where a stage can be
// added (src/edit.ts), the description with one added, and the day that is
// played from it again (src/demo.ts).
import { describe, expect, test } from "vitest";
import { DESCRIPTION, pageAlias, play, START, type Description, type Played } from "../src/demo";
import { addStage, between, gaps, HIT, KINDS, pressed, REACH, Refusal, type Addition, type Mark } from "../src/edit";
import { layout } from "../src/layout";
import { state } from "../src/replay";

// The edit the sandbox's first click makes: lint, run by an agent, between new
// and review on wharf's default track.
const lint: Addition = { depot: "wharf", flow: "default", after: "new", before: "review", kind: "agent", name: "lint" };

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
  const at = { depot: "sandbox", flow: "default" } as const;
  const bare = JSON.stringify(START);
  // lint, run by an agent, where the track is one piece; then a person's review before the end;
  // then a script's scan in the first gap, which is now between new and lint.
  const one = addStage(START, { ...at, after: "new", before: "merged", kind: "agent", name: "lint" });
  const two = addStage(one, { ...at, after: "lint", before: "merged", kind: "person", name: "review" });
  const three = addStage(two, { ...at, after: "new", before: "lint", kind: "script", name: "scan" });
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

  test("every added stage has its building, of the kind its runner is, and a plus stands in each of the four gaps", () => {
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
  });

  test("a name is taken once: the ones added are refused again, and so are the start's own", () => {
    for (const name of ["lint", "review", "scan", "new", "merged"]) {
      expect(() => addStage(three, { ...at, after: "new", before: "scan", kind: "agent", name }), name).toThrow(/has a stage named/);
    }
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
    const marks: Mark[] = [
      { gap: first!, x: 100, y: 200 },
      { gap: second!, x: 130, y: 200 },
    ];
    expect(HIT).toBeGreaterThanOrEqual(44);
    // On a plus's middle, and at the edge of its square on every side.
    expect(pressed(marks, { x: 100, y: 200 })?.gap).toBe(first);
    for (const [x, y] of [[100 - HIT / 2, 200], [100, 200 - HIT / 2], [100, 200 + HIT / 2], [100 - HIT / 2, 200 + HIT / 2]] as const) expect(pressed(marks, { x, y })?.gap, `${x} ${y}`).toBe(first);
    // A hair past it, on the side no other square is on, it is on none.
    expect(pressed(marks, { x: 100 - HIT / 2 - 0.5, y: 200 })).toBeUndefined();
    expect(pressed(marks, { x: 100, y: 200 - HIT / 2 - 0.5 })).toBeUndefined();
    expect(pressed(marks, { x: 100, y: 200 + HIT / 2 + 0.5 })).toBeUndefined();
    expect(pressed(marks, { x: 130 + HIT / 2 + 0.5, y: 200 })).toBeUndefined();
    // The squares overlap: between the two middles, the nearer one's.
    expect(pressed(marks, { x: 114, y: 200 })?.gap).toBe(first);
    expect(pressed(marks, { x: 116, y: 200 })?.gap).toBe(second);
    // Off the line between the middles, by the distance and not by the side.
    expect(pressed(marks, { x: 118, y: 215 })?.gap).toBe(second);
    expect(pressed(marks, { x: 112, y: 185 })?.gap).toBe(first);
    expect(pressed([], { x: 0, y: 0 })).toBeUndefined();
  });
});
