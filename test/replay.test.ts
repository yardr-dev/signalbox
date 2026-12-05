import { describe, expect, test } from "vitest";
import window from "../public/events.json";
import snapshot from "../public/yard.json";
import { rows } from "../src/board";
import { brief } from "../src/card";
import { atWork, layout, people } from "../src/layout";
import { Player } from "../src/player";
import { calls, FAULTS, line, opening, outgrown, SHOWN, state, step, STRUCTURE, trains, world, type Log, type State, type YardEvent } from "../src/replay";
import type { Bead, Yard } from "../src/yard";

// The committed snapshot and its events are the fixture: the demo yard and
// its day, as scripts/demo.mjs wrote them.
const yard = snapshot as Yard;
const log = window as Log;

function bead(id: string, over: Partial<Bead> = {}): Bead {
  return { id, title: id, type: "task", stage: "new", depot: "sextant", priority: 2, created_at: "2099-01-01T00:00:00Z", ...over };
}

let seq = 0;
function event(kind: string, id?: string, data?: YardEvent["data"]): YardEvent {
  seq++;
  return { seq, at: new Date(Date.UTC(2099, 0, 1, 0, 0, seq)).toISOString(), kind, ...(id !== undefined ? { bead: id } : {}), ...(data ? { data } : {}) };
}

// A yard of this one's structure with one wagon in it, sextant-a at new,
// and a cast that knows sextant-b too.
const one: Yard = { ...yard, beads: [bead("sextant-a")] };
const cast: Log = { taken_at: yard.taken_at, beads: [bead("sextant-b", { stage: "merged" })], events: [] };
const w = world(one, cast);
const start: State = { beads: one.beads, sessions: {}, edges: [], works: {} };
const run = (events: YardEvent[], from: State = start) => events.reduce((s, e) => step(s, e, w), from);
const at = (s: State, id: string) => s.beads.find((b) => b.id === id);
// Where the picture has a bead: the platform of its wagon.
const platform = (s: State, id: string) => layout({ ...one, beads: s.beads }).vehicles.find((v) => v.key === id)?.platform;
// The beads as yard.json lists them: a state's have the bay they hold besides, which only the replay gives.
const listed = (beads: Bead[]): Bead[] => beads.map(({ bay: _bay, ...rest }) => rest);

describe("the reducer", () => {
  test("a created bead is a wagon at its flow's first platform, behind what stands there", () => {
    const older = bead("sextant-o", { stage: "backlog", created_at: "2098-01-01T00:00:00Z" });
    const s = run([event("created", "sextant-b")], { beads: [...start.beads, older], sessions: {}, edges: [], works: {} });
    expect(at(s, "sextant-b")).toMatchObject({ stage: "backlog" });
    const l = layout({ ...one, beads: s.beads });
    const [first, last] = ["sextant-o", "sextant-b"].map((id) => l.vehicles.find((v) => v.key === id)!);
    expect(last!.platform).toBe("sextant/default/backlog");
    expect(last!.at.x).toBeLessThan(first!.at.x);
  });

  test("a created that names its stage puts the wagon there, not on the flow's first", () => {
    const s = run([event("created", "sextant-b", { stage: "new" })]);
    expect(at(s, "sextant-b")).toMatchObject({ stage: "new" });
    expect(platform(s, "sextant-b")).toBe("sextant/default/new");
    // Made past the buffer, it never was in the picture.
    expect(run([event("created", "sextant-b", { stage: "merged" })])).toBe(start);
  });

  test("after an advance the wagon is at the new platform", () => {
    const s = run([event("advanced", "sextant-a", { from: "new", to: "review", outcome: "done" })]);
    expect(at(s, "sextant-a")!.stage).toBe("review");
    expect(platform(s, "sextant-a")).toBe("sextant/default/review");
    // To the siding, and back along the line.
    const aside = run([event("advanced", "sextant-a", { from: "review", to: "decide", outcome: "question" })], s);
    expect(platform(aside, "sextant-a")).toBe("sextant/default/decide");
    const back = run([event("advanced", "sextant-a", { from: "decide", to: "new" })], aside);
    expect(platform(back, "sextant-a")).toBe("sextant/default/new");
  });

  test("an advance is when the bead last moved; a bead made in the window has not moved yet", () => {
    const e = event("advanced", "sextant-a", { from: "new", to: "decide", outcome: "question" });
    expect(at(run([e]), "sextant-a")!.moved_at).toBe(e.at);
    // The cast has it as it is at the window's end, after its moves.
    const later = world(one, { ...cast, beads: [bead("sextant-b", { stage: "merged", moved_at: "2099-01-02T00:00:00Z" })] });
    const made = step(start, event("created", "sextant-b"), later);
    expect(at(made, "sextant-b")).toMatchObject({ stage: "backlog" });
    expect(at(made, "sextant-b")!.moved_at).toBeUndefined();
  });

  test("after a terminal stage it is gone, and its close changes nothing more", () => {
    const s = run([event("advanced", "sextant-a", { from: "approved", to: "merged" })]);
    expect(s.beads).toEqual([]);
    expect(run([event("closed", "sextant-a")], s)).toBe(s);
  });

  test("a close takes out a wagon that has not left", () => {
    expect(run([event("closed", "sextant-a")]).beads).toEqual([]);
  });

  test("after a session start a figure is at work at its wagon, and none when the session ends", () => {
    const claimed = run([event("claimed", "sextant-a", { group: "wharf-builders", session: "s1" })]);
    expect(at(claimed, "sextant-a")).toMatchObject({ working: true, group: "wharf-builders" });
    const crews = (s: State) => people(layout({ ...one, beads: s.beads })).filter((p) => p.bead !== undefined);
    expect(crews(start)).toEqual([]);
    expect(crews(claimed)).toMatchObject([{ bead: { id: "sextant-a" }, platform: "sextant/default/new", group: "wharf-builders" }]);
    // The start that follows a claim says nothing new.
    const started = run([event("started", "sextant-a", { session: "s1" })], claimed);
    expect(started).toBe(claimed);

    for (const end of ["workspace_removed", "released"]) {
      expect(crews(run([event(end, "sextant-a", { session: "s1" })], claimed)), end).toEqual([]);
    }
    expect(crews(run([event("held", "sextant-a", { session: "s1" })], claimed))).toEqual([]);
    expect(crews(run([event("advanced", "sextant-a", { from: "new", to: "review" })], claimed))).toEqual([]);
  });

  test("a start with no claim before it sets a figure to work too, unless a manual group holds it", () => {
    const owned = { beads: [bead("sextant-a", { group: "wharf-builders" })], sessions: {}, edges: [], works: {} };
    expect(at(run([event("started", "sextant-a", { session: "s1" })], owned), "sextant-a")!.working).toBe(true);
    // A manual group's claim is a person's turn: its start leaves it not working.
    const asked = { ...owned, beads: [bead("sextant-a", { stage: "decide", group: "decisions" })] };
    expect(at(run([event("started", "sextant-a", { session: "s1" })], asked), "sextant-a")).toMatchObject({ working: false, group: "decisions" });
  });

  // yardr says a bead a manual group holds is not worked (internal/web/beads.go
  // working()), and its card says "no session". The board reads the replay's
  // state, so the replay says the same: the claim stands with the queued.
  test("a manual group's claim is not working: the board lists it with the queued, as its card says; a herdr group's is, and first", () => {
    const older = bead("sextant-o", { stage: "review", created_at: "2098-01-01T00:00:00Z" });
    for (const [group, stage, working, order, session] of [
      ["decisions", "decide", false, ["sextant-o", "sextant-a"], "decisions · no session"],
      ["wharf-builders", "new", true, ["sextant-a", "sextant-o"], "wharf-builders · session at work"],
    ] as const) {
      const waiting: Yard = { ...one, beads: [older, bead("sextant-a", { stage })] };
      const day: Log = { ...cast, events: [event("claimed", "sextant-a", { group, session: "s1" }), event("started", "sextant-a", { session: "s1" })] };
      const s = state(waiting, day);
      expect(at(s, "sextant-a"), group).toMatchObject({ working, group });
      expect(rows(waiting, s.beads).map((r) => r.bead.id), group).toEqual(order);
      expect(Object.fromEntries(brief(at(s, "sextant-a")!, (iso) => iso, "").facts).group, group).toBe(session);
    }
  });

  test("the end of an older session leaves the one at work alone", () => {
    const claimed = run([event("claimed", "sextant-a", { group: "wharf-builders", session: "s2" })]);
    expect(run([event("workspace_removed", "sextant-a", { session: "s1" })], claimed)).toBe(claimed);
  });

  test("held shunts the wagon into the siding, unheld back", () => {
    const held = run([event("held", "sextant-a")]);
    expect(at(held, "sextant-a")).toMatchObject({ stage: "new", hold: true });
    expect(platform(held, "sextant-a")).toBe("sextant/default/decide");
    expect(platform(run([event("unheld", "sextant-a")], held), "sextant-a")).toBe("sextant/default/new");
  });

  test("unknown kinds leave the state unchanged", () => {
    expect(FAULTS.has("constructor")).toBe(false);
    const kinds = ["noted", "crew_status", "hook", "peer_message_sent", "peer_message_received", "source_call", "a_kind_of_tomorrow", ""];
    for (const kind of kinds) {
      expect(step(start, event(kind, "sextant-a", { from: "new", to: "review", session: "s1" }), w), kind).toBe(start);
      expect(step(start, event(kind), w), kind).toBe(start);
    }
    // Nor does a known kind about a bead the snapshot does not know.
    for (const kind of SHOWN) {
      expect(step(start, event(kind, "sextant-zzzz", { from: "new", to: "review" }), w), kind).toBe(start);
    }
  });

  test("no step changes the state it was given", () => {
    const before = JSON.stringify(start);
    run([
      event("claimed", "sextant-a", { group: "wharf-builders", session: "s1" }),
      event("created", "sextant-b"),
      event("advanced", "sextant-a", { from: "new", to: "merged" }),
    ]);
    expect(JSON.stringify(start)).toBe(before);
  });
});

// What the picture makes of a state: the wagon's marks, the figure at it, the
// platforms' lamps, and how many of the builders the hut's sign counts out.
const seen = (s: State, id = "sextant-a") => {
  const l = layout({ ...one, beads: s.beads });
  const wagon = l.vehicles.find((v) => v.key === id);
  const figure = people(l).find((p) => p.bead?.id === id);
  return { chocked: wagon?.chocked === true, lamp: wagon?.lamp === true, figure: figure && (figure.sat ? "sat" : "at work"), lamps: l.lamps.map((p) => p.platform), out: atWork(l, "wharf-builders") };
};
const well = { chocked: false, lamp: false, figure: undefined, lamps: [], out: 0 };

describe("the faults of the reducer", () => {
  const claim = event("claimed", "sextant-a", { group: "wharf-builders", session: "s1" });
  const claimed = run([claim]);

  test("held: chocks and a flag at the wagon until unheld", () => {
    const held = run([event("held", "sextant-a")]);
    expect(seen(held)).toEqual({ ...well, chocked: true });
    expect(seen(run([event("unheld", "sextant-a")], held))).toEqual(well);
  });

  test("a session that stalled, was blocked, gave up or died leaves its figure sat at the wagon, and is not out", () => {
    expect(seen(claimed)).toEqual({ ...well, figure: "at work", out: 1 });
    for (const [kind, fault] of [
      ["session_stalled", "stalled"],
      ["session_blocked", "blocked"],
      ["session_harness_error", "harness_error"],
      ["session_prompt_gave_up", "prompt_gave_up"],
      ["session_died", "died"],
      ["gave_up", "gave_up"],
    ] as const) {
      const e = event(kind, "sextant-a", { session: "s1" });
      const sat = run([e], claimed);
      expect(at(sat, "sextant-a"), kind).toMatchObject({ working: false, group: "wharf-builders", fault: { kind: fault, at: e.at } });
      expect(seen(sat), kind).toEqual({ ...well, figure: "sat" });
      // Its end, when the yard comes to it, sends no one home.
      const ended = run([event("released", "sextant-a", { session: "s1" }), event("workspace_removed", "sextant-a", { session: "s1" })], sat);
      expect(seen(ended), kind).toEqual({ ...well, figure: "sat" });
      // The next session on the bead stands it up; so does the bead moving on, and then nobody is at it.
      for (const start of ["claimed", "started"]) {
        const next = run([event(start, "sextant-a", { group: "wharf-builders", session: "s2" })], ended);
        expect(at(next, "sextant-a")!.fault, `${kind}, ${start}`).toBeUndefined();
        expect(next.sessions, `${kind}, ${start}`).toEqual({ "sextant-a": "s2" });
        expect(seen(next), `${kind}, ${start}`).toEqual({ ...well, figure: "at work", out: 1 });
      }
      expect(seen(run([event("advanced", "sextant-a", { from: "new", to: "review", outcome: "done" })], sat)), kind).toEqual(well);
      expect(run([event("closed", "sextant-a")], sat).beads, kind).toEqual([]);
    }
  });

  test("a session nobody claimed in the window sits too, with the group its fault names", () => {
    const sat = run([event("session_stalled", "sextant-a", { group: "wharf-builders", session: "s1" })]);
    expect(seen(sat)).toEqual({ ...well, figure: "sat" });
  });

  test("the fault of an older session leaves the one at work alone", () => {
    expect(run([event("session_stalled", "sextant-a", { session: "s0" })], claimed)).toBe(claimed);
  });

  test("a blocked session that was answered is at work again", () => {
    const blocked = run([event("session_blocked", "sextant-a", { session: "s1" })], claimed);
    const back = run([event("session_unblocked", "sextant-a", { session: "s1" })], blocked);
    expect(back).toEqual(claimed);
    // Only what was blocked: it puts no other fault right, and starts nothing.
    const stalled = run([event("session_stalled", "sextant-a", { session: "s1" })], claimed);
    expect(run([event("session_unblocked", "sextant-a", { session: "s1" })], stalled)).toBe(stalled);
    expect(run([event("session_unblocked", "sextant-a", { session: "s1" })])).toBe(start);
    // A manual group's claim is never at work, answered or not.
    const asked = run([event("claimed", "sextant-a", { group: "decisions", session: "s1" }), event("session_blocked", "sextant-a", { session: "s1" }), event("session_unblocked", "sextant-a", { session: "s1" })]);
    expect(at(asked, "sextant-a")).toMatchObject({ working: false, group: "decisions" });
    expect(at(asked, "sextant-a")!.fault).toBeUndefined();
  });

  test("an advance with another outcome than done seats the group it left where the wagon arrives", () => {
    const e = event("advanced", "sextant-a", { from: "new", to: "decide", outcome: "question", group: "wharf-builders" });
    const asked = run([e], claimed);
    expect(at(asked, "sextant-a")).toMatchObject({ stage: "decide", group: "wharf-builders", fault: { kind: "ended_question", at: e.at } });
    expect(platform(asked, "sextant-a")).toBe("sextant/default/decide");
    expect(seen(asked)).toEqual({ ...well, figure: "sat" });
    expect(people(layout({ ...one, beads: asked.beads })).find((p) => p.sat)!.platform).toBe("sextant/default/decide");
    // Done, and an advance that names no outcome, are no fault; the next move clears one.
    expect(seen(run([event("advanced", "sextant-a", { from: "decide", to: "new" })], asked))).toEqual(well);
    expect(seen(run([event("advanced", "sextant-a", { from: "new", to: "review", outcome: "done", group: "wharf-builders" })], claimed))).toEqual(well);
    // A script's bad end has no figure to sit: the wagon's lamp says it.
    const failed = run([event("advanced", "sextant-a", { from: "approved", to: "new", outcome: "failed", group: "sextant-assembly" })]);
    expect(seen(failed)).toEqual({ ...well, lamp: true });
    expect(seen(run([claim], failed))).toEqual({ ...well, figure: "at work", out: 1 });
  });

  test("move_refused: a lamp on the wagon until the bead moves or closes, whoever is at it", () => {
    const e = event("move_refused", "sextant-a", { session: "s1", group: "wharf-builders" });
    const refused = run([e], claimed);
    expect(at(refused, "sextant-a")).toMatchObject({ working: true, fault: { kind: "move_refused", at: e.at } });
    expect(refused.sessions).toEqual(claimed.sessions);
    expect(seen(refused)).toEqual({ ...well, lamp: true, figure: "at work", out: 1 });
    // The session's end and the next one's start put nothing right.
    const later = run([event("workspace_removed", "sextant-a", { session: "s1" }), event("claimed", "sextant-a", { group: "wharf-builders", session: "s2" })], refused);
    expect(seen(later)).toEqual({ ...well, lamp: true, figure: "at work", out: 1 });
    expect(seen(run([event("advanced", "sextant-a", { from: "new", to: "review", outcome: "done" })], later))).toEqual(well);
    expect(run([event("closed", "sextant-a")], later).beads).toEqual([]);
    // Nobody at it: the lamp all the same.
    expect(seen(run([e]))).toEqual({ ...well, lamp: true });
  });

  test("stranded: a lamp on the wagon until the bead moves", () => {
    const stranded = run([event("stranded", "sextant-a")]);
    expect(at(stranded, "sextant-a")!.fault!.kind).toBe("stranded");
    expect(seen(stranded)).toEqual({ ...well, lamp: true });
    expect(seen(run([event("advanced", "sextant-a", { from: "new", to: "review" })], stranded))).toEqual(well);
  });

  test("unrouted: the lamp is the platform's the bead sits at, until the bead moves", () => {
    const unrouted = run([event("unrouted", "sextant-a")]);
    expect(at(unrouted, "sextant-a")!.fault!.kind).toBe("unrouted");
    expect(seen(unrouted)).toEqual({ ...well, lamps: ["sextant/default/new"] });
    expect(seen(run([event("advanced", "sextant-a", { from: "new", to: "review" })], unrouted))).toEqual(well);
  });

  test("the last fault is the one shown; a held bead keeps its own", () => {
    const both = run([event("session_stalled", "sextant-a", { session: "s1" }), event("move_refused", "sextant-a")], claimed);
    expect(at(both, "sextant-a")).toMatchObject({ working: false, fault: { kind: "move_refused" } });
    const held = run([event("held", "sextant-a")], both);
    expect(seen(held)).toEqual({ ...well, chocked: true, lamp: true });
    expect(seen(run([event("unheld", "sextant-a")], held))).toEqual({ ...well, lamp: true });
  });

  test("a fault from before the window is the snapshot's, unless the window says more of the bead", () => {
    const fault = { kind: "died", at: "2098-12-31T23:00:00Z" };
    const end: Yard = { ...one, beads: [bead("sextant-a", { group: "wharf-builders", working: false, fault })] };
    const quiet: Log = { ...cast, events: [event("noted", "sextant-a")] };
    expect(seen(state(end, quiet))).toEqual({ ...well, figure: "sat" });
    // The fault the snapshot has is the one this window saw happen: not before it did.
    const loud: Log = { ...cast, events: [event("claimed", "sextant-a", { group: "wharf-builders", session: "s1" }), event("session_died", "sextant-a", { session: "s1" })] };
    expect(seen(state(end, loud, 0))).toEqual(well);
    expect(seen(state(end, loud, 1))).toEqual({ ...well, figure: "at work", out: 1 });
    expect(seen(state(end, loud))).toEqual({ ...well, figure: "sat" });
    const only: Log = { ...cast, events: [event("move_refused", "sextant-a")] };
    const refused: Yard = { ...one, beads: [bead("sextant-a", { fault: { kind: "move_refused", at: only.events[0]!.at } })] };
    expect(seen(state(refused, only, 0))).toEqual(well);
    expect(seen(state(refused, only))).toEqual({ ...well, lamp: true });
  });

  test("the bar names a fault as it passes", () => {
    for (const kind of FAULTS.keys()) expect(SHOWN.has(kind), kind).toBe(true);
    expect(line({ seq: 1, at: "", kind: "session_stalled", bead: "sextant-a", data: { group: "wharf-builders" } })).toBe("session stalled · sextant-a");
    expect(line({ seq: 2, at: "", kind: "move_refused", bead: "sextant-a" })).toBe("move refused · sextant-a");
  });
});

describe("the window's start, read off the window", () => {
  const events = [
    event("advanced", "sextant-a", { from: "new", to: "review", group: "wharf-builders" }),
    event("created", "sextant-b"),
    event("advanced", "sextant-b", { from: "backlog", to: "new" }),
    event("advanced", "sextant-b", { from: "new", to: "merged" }),
    event("closed", "sextant-b"),
  ];
  const day: Log = { ...cast, events };
  const end: Yard = { ...yard, beads: [bead("sextant-a", { stage: "review" }), bead("sextant-idle", { stage: "backlog", group: "backlog", working: true })] };

  test("a bead stands where its first advance left, with the crew that advance names", () => {
    expect(at(opening(end, day), "sextant-a")).toMatchObject({ stage: "new", group: "wharf-builders", working: true });
    // A manual group had it as a person's turn, not worked.
    const asked: Log = { ...cast, events: [event("advanced", "sextant-a", { from: "decide", to: "review", group: "decisions" })] };
    expect(at(opening(end, asked), "sextant-a")).toMatchObject({ stage: "decide", group: "decisions", working: false });
  });

  test("a bead made in the window is not there yet; one nothing happened to is as it is now", () => {
    const s = opening(end, day);
    expect(at(s, "sextant-b")).toBeUndefined();
    expect(at(s, "sextant-idle")).toEqual(end.beads[1]);
  });

  test("a bead the window moves counts from when it was made until it does; a scrub forward weathers what waits", () => {
    const made = "2099-01-01T00:00:00Z";
    const asked: YardEvent = { seq: 9001, at: "2099-01-09T00:00:00Z", kind: "advanced", bead: "sextant-a", data: { from: "backlog", to: "decide" } };
    const last: YardEvent = { seq: 9002, at: "2099-01-13T00:00:00Z", kind: "hook" };
    const window: Log = { ...cast, events: [{ seq: 9000, at: "2099-01-04T00:00:00Z", kind: "hook" }, asked, last] };
    const now: Yard = { ...yard, beads: [bead("sextant-a", { stage: "decide", created_at: made, moved_at: asked.at })] };
    expect(at(opening(now, window), "sextant-a")).toEqual(bead("sextant-a", { stage: "backlog", created_at: made }));
    expect(state(now, window)).toEqual({ beads: now.beads, sessions: {}, edges: [], works: {} });

    const player = new Player(now, window);
    const wagon = () => layout({ ...now, beads: player.state.beads }, {}, player.clock).vehicles.find((v) => v.key === "sextant-a")!;
    const day = 24 * 60 * 60 * 1000;
    expect(wagon()).toMatchObject({ platform: "sextant/default/backlog", age: 3, weather: "dull" });
    player.seek(player.from + 4.5 * day);
    expect(wagon()).toMatchObject({ platform: "sextant/default/backlog", weather: "rusted" });
    // Moved to decide: fresh again, and older from there.
    player.seek(Date.parse(asked.at));
    expect(wagon()).toMatchObject({ platform: "sextant/default/decide", age: 0 });
    expect(wagon().weather).toBeUndefined();
    player.seek(player.to);
    expect(wagon()).toMatchObject({ platform: "sextant/default/decide", age: 4, weather: "dull" });
  });

  // sextant-mt44: made with --stage new, by a yard whose created names no
  // stage. The wagon stood on backlog while the yard and the card said new.
  test("a bead made at a later stage, its created naming none, stands where the snapshot has it", () => {
    const made = event("created", "sextant-c");
    const now: Yard = { ...yard, beads: [bead("sextant-c", { stage: "new" })] };
    const window: Log = { ...cast, beads: [], events: [made, event("hook")] };
    expect(at(opening(now, window), "sextant-c")).toBeUndefined();
    expect(at(state(now, window, 1), "sextant-c")).toMatchObject({ stage: "new" });
    expect(listed(state(now, window).beads)).toEqual(now.beads);
    // The player, as the page runs it: at the window's end, and following.
    const player = new Player(now, window);
    player.seek(player.to);
    expect(layout({ ...now, beads: player.state.beads }).vehicles.find((v) => v.key === "sextant-c")!.platform).toBe("sextant/default/new");

    // Moved since: the snapshot's stage is of now, and the past is where its
    // first advance left.
    const on = event("advanced", "sextant-c", { from: "new", to: "review" });
    const later: Yard = { ...yard, beads: [bead("sextant-c", { stage: "review", moved_at: on.at })] };
    const longer: Log = { ...window, events: [made, on] };
    expect(at(state(later, longer, 1), "sextant-c")).toMatchObject({ stage: "new" });
    expect(listed(state(later, longer).beads)).toEqual(later.beads);
    // What the event says of the past stands over both.
    const said: Log = { ...window, events: [{ ...made, data: { stage: "backlog" } }, { ...on, data: { from: "backlog", to: "review" } }] };
    expect(at(state(later, said, 1), "sextant-c")).toMatchObject({ stage: "backlog" });
    expect(listed(state(later, said).beads)).toEqual(later.beads);
  });

  test("state(snapshot, events[0..n]) walks the window to the snapshot", () => {
    expect(state(end, day, 0)).toEqual(opening(end, day));
    expect(at(state(end, day, 3), "sextant-b")!.stage).toBe("new");
    expect(at(state(end, day, 4), "sextant-b")).toBeUndefined();
    expect(state(end, day).beads.map((b) => [b.id, b.stage]).sort()).toEqual(end.beads.map((b) => [b.id, b.stage]).sort());
  });
});

describe("the bay a wagon keeps while it stays at its stage", () => {
  // The demo yard with its builders at a limit of two, so sextant's new has two
  // bays, and no person's stage in its flow, so a page can place its platforms
  // and they are drawn. Six beads are made in the window, oldest first; the
  // cast knows them by the stage they end at.
  const two: Yard = {
    ...yard,
    groups: yard.groups.map((g) => (g.name === "wharf-builders" ? { ...g, limit: 2 } : g)),
    flows: yard.flows.map((f) => (f.depot === "sextant" ? { ...f, flows: f.flows.map((fl) => ({ ...fl, stages: fl.stages.filter((s) => s.stage !== "decide") })) } : f)),
    beads: [],
  };
  const put = Object.fromEntries(["backlog", "new", "review", "approved", "merged"].map((stage, i) => [`sextant/default/${stage}`, { x: 48 * i, z: 12 }]));
  const made: Bead[] = "abcdef".split("").map((x, i) => bead(`sextant-${x}`, { stage: "merged", created_at: `2099-01-01T00:00:0${i}Z` }));
  // Each bead's stage and bay, a dash for one that waits on the rail.
  const held = (s: State) => Object.fromEntries(s.beads.map((b) => [b.id.slice(-1), `${b.stage} ${b.bay ?? "-"}`]));
  const drawn = (beads: Bead[]) => layout({ ...two, beads }, {}, undefined, {}, [], put);

  // After each event, where each bead stands.
  const days: [YardEvent, Record<string, string>][] = [
    [event("created", "sextant-a", { stage: "new" }), { a: "new 0" }],
    [event("created", "sextant-b", { stage: "new" }), { a: "new 0", b: "new 1" }],
    // The first leaves; the second stays in its bay, and bay 0 is free.
    [event("advanced", "sextant-a", { from: "new", to: "review" }), { a: "review 0", b: "new 1" }],
    // A bead that comes takes the lowest bay no one holds.
    [event("created", "sextant-c", { stage: "new" }), { a: "review 0", b: "new 1", c: "new 0" }],
    // Three at two bays: the third waits on the rail.
    [event("created", "sextant-d", { stage: "new" }), { a: "review 0", b: "new 1", c: "new 0", d: "new -" }],
    // One leaves, and the one waiting takes its bay. It takes the lowest free at review, not the bay it held at new.
    [event("advanced", "sextant-c", { from: "new", to: "review" }), { a: "review 0", b: "new 1", c: "review 1", d: "new 0" }],
    [event("created", "sextant-e", { stage: "new" }), { a: "review 0", b: "new 1", c: "review 1", d: "new 0", e: "new -" }],
    [event("created", "sextant-f", { stage: "new" }), { a: "review 0", b: "new 1", c: "review 1", d: "new 0", e: "new -", f: "new -" }],
    // A session on the later of two waiting wagons puts it ahead of no one: no bay changes hands.
    [event("claimed", "sextant-f", { group: "wharf-builders", session: "s1" }), { a: "review 0", b: "new 1", c: "review 1", d: "new 0", e: "new -", f: "new -" }],
    // Until a bay is freed: of those waiting, the session at work takes it, then the oldest.
    [event("advanced", "sextant-b", { from: "new", to: "review" }), { a: "review 0", b: "review 2", c: "review 1", d: "new 0", e: "new -", f: "new 1" }],
    // A close frees a bay as an advance does.
    [event("closed", "sextant-d"), { a: "review 0", b: "review 2", c: "review 1", e: "new 0", f: "new 1" }],
  ];
  const log: Log = { taken_at: yard.taken_at, beads: made, events: days.map(([e]) => e) };
  const w2 = world(two, log);
  const stepped = days.reduce<State[]>((all, [e]) => [...all, step(all.at(-1)!, e, w2)], [state(two, log, 0)]);

  test("a bead takes the lowest free bay when it comes, keeps it until it leaves, and a waiting one takes the bay freed, a session at work first", () => {
    expect(held(stepped[0]!)).toEqual({});
    days.forEach(([e, bays], i) => expect(held(stepped[i + 1]!), line(e)).toEqual(bays));
  });

  test("beads of two flows of one depot that share a stage's name do not share its bays: each flow's platform has its own", () => {
    // wharf's default flow and its train flow both have review, at the reviewers, who have three bays.
    const kinds: Log = { taken_at: yard.taken_at, beads: [bead("wharf-a", { depot: "wharf", stage: "merged" }), bead("wharf-t", { depot: "wharf", type: "train", stage: "merged" })], events: [event("created", "wharf-a", { stage: "review" }), event("created", "wharf-t", { stage: "review" })] };
    expect(held(state({ ...yard, beads: [] }, kinds))).toEqual({ a: "review 0", t: "review 0" });
  });

  test("a wagon is where it was when another leaves its stage, and the bay left stays free until a wagon comes into it", () => {
    const front = (l: ReturnType<typeof layout>) => l.platforms.find((p) => p.key === "sextant/default/new")!.bays!;
    const at = (n: number, id: string) => drawn(stepped[n]!.beads).vehicles.find((v) => v.key === id)?.at;
    const [bay0, bay1] = front(drawn(stepped[2]!.beads));
    expect(at(2, "sextant-a")).toEqual(bay0);
    expect(at(2, "sextant-b")).toEqual(bay1);
    // a has left: b has not moved, and no wagon stands in the first bay.
    expect(at(3, "sextant-b")).toEqual(bay1);
    expect(drawn(stepped[3]!.beads).vehicles.filter((v) => v.platform === "sextant/default/new").map((v) => v.at)).toEqual([bay1]);
    // c comes into it.
    expect(at(4, "sextant-c")).toEqual(bay0);
    expect(at(4, "sextant-b")).toEqual(bay1);
  });

  test("any moment of the window has the bays that stepping to it gives, scrubbed forwards or back", () => {
    for (let n = 0; n <= days.length; n++) expect(held(state(two, log, n)), `${n}`).toEqual(held(stepped[n]!));
    const player = new Player(two, log);
    const times = log.events.map((e) => Date.parse(e.at));
    // The window's first event is where the clock starts, so n counts from 1.
    for (const n of [...times.keys()].map((i) => i + 1).concat([...times.keys()].map((i) => i + 1).reverse())) {
      player.seek(times[n - 1]!);
      expect(held(player.state), `seek to ${n}`).toEqual(held(stepped[n]!));
    }
  });

  test("the beads at the window's start take their platform's bays in the order of slots, a session at work first: the first picture is the snapshot's", () => {
    const standing: Yard = {
      ...two,
      beads: [
        bead("sextant-a", { stage: "new", created_at: "2099-01-01T00:00:01Z" }),
        bead("sextant-b", { stage: "new", created_at: "2099-01-01T00:00:02Z" }),
        bead("sextant-c", { stage: "new", group: "wharf-builders", working: true, created_at: "2099-01-01T00:00:03Z" }),
        // A platform with one bay has none to keep.
        bead("sextant-d", { stage: "backlog", created_at: "2099-01-01T00:00:04Z" }),
      ],
    };
    const quiet: Log = { taken_at: yard.taken_at, beads: [], events: [event("hook")] };
    const s = opening(standing, quiet);
    expect(held(s)).toEqual({ a: "new 1", b: "new -", c: "new 0", d: "backlog -" });
    const where = (beads: Bead[]) => drawn(beads).vehicles.map((v) => [v.key, v.at]);
    expect(where(s.beads)).toEqual(where(standing.beads));
    // The snapshot, as a page draws it, still has none.
    expect(standing.beads.some((b) => b.bay !== undefined)).toBe(false);
  });
});

describe("the committed day", () => {
  const brief = (b: Bead) => [b.id, b.stage, b.working === true ? b.group : undefined, b.hold === true];

  test("played to its end it is the snapshot: every open bead, its stage, its crew", () => {
    expect(log.events.length).toBeGreaterThan(500);
    expect(state(yard, log).beads.map(brief).sort()).toEqual(yard.beads.map(brief).sort());
  });

  test("its faults come and go: a stalled session sits until the next one starts, a refused move is lit until the bead moves", () => {
    const first = (kind: string) => log.events.findIndex((e) => e.kind === kind);
    for (const [kind, fault] of [["session_stalled", "stalled"], ["move_refused", "move_refused"]] as const) {
      const n = first(kind);
      const id = log.events[n]!.bead!;
      expect(state(yard, log, n).beads.find((b) => b.id === id)?.fault, kind).toBeUndefined();
      expect(state(yard, log, n + 1).beads.find((b) => b.id === id)!.fault, kind).toEqual({ kind: fault, at: log.events[n]!.at });
      // Put right before the window's end.
      expect(state(yard, log).beads.find((b) => b.id === id)?.fault, kind).toBeUndefined();
    }
  });

  test("it starts from another yard, and every moment of it can be laid out", () => {
    expect(state(yard, log, 0).beads.map(brief).sort()).not.toEqual(yard.beads.map(brief).sort());
    for (let n = 0; n <= log.events.length; n += 50) {
      const beads = state(yard, log, n).beads;
      const l = layout({ ...yard, beads });
      expect(l.vehicles.length + l.counts.reduce((sum, c) => sum + c.more, 0), `after ${n}`).toBe(beads.length);
    }
  });

  test("the file holds what the replay reads and nothing of the rest", () => {
    const keys = new Set(log.events.flatMap((e) => Object.keys(e)));
    expect([...keys].sort()).toEqual(["at", "bead", "data", "kind", "seq"]);
    const data = new Set(log.events.flatMap((e) => Object.keys(e.data ?? {})));
    for (const key of data) expect(["from", "to", "stage", "outcome", "group", "session", "depot", "type", "peer", "kind", "crew", "reason"]).toContain(key);
    // A stage is where a bead was made, on its created alone.
    for (const e of log.events) if (e.data?.stage !== undefined) expect(e.kind).toBe("created");
    // A reason is the yard's word for a landing, never what somebody wrote.
    for (const e of log.events) if (e.data?.reason !== undefined) expect(e).toMatchObject({ kind: "closed", data: { reason: "merged" } });
    // Sessions by alias, never by the yard's own name for them.
    for (const e of log.events) if (e.data?.session !== undefined) expect(e.data.session).toMatch(/^s[0-9a-f]+$/);
    expect(JSON.stringify(log)).not.toMatch(/\/Users\/|worktree/);
  });
});

describe("the player", () => {
  test("it stands at the window's start, and runs an hour in a minute at 60x", () => {
    const p = new Player(yard, log);
    expect(p.clock).toBe(Date.parse(log.events[0]!.at));
    expect(p.speed).toBe(60);
    p.advance(60);
    expect(p.clock - p.from).toBe(3600_000);
  });

  test("played or scrubbed to a time, the state is the same", () => {
    const played = new Player(yard, log);
    const scrubbed = new Player(yard, log);
    played.speed = 600;
    let passed = 0;
    for (let frame = 0; frame < 300; frame++) passed += played.advance(0.1).length;
    expect(passed).toBeGreaterThan(100);
    scrubbed.seek(played.clock);
    expect(scrubbed.state).toEqual(played.state);
    expect(scrubbed.shown).toEqual(played.shown);
  });

  test("the window's end stops the play, at the snapshot", () => {
    const p = new Player(yard, log);
    p.playing = true;
    p.speed = 600;
    p.seek(p.to - 1000);
    p.advance(10);
    expect(p.playing).toBe(false);
    expect(p.clock).toBe(p.to);
    expect(p.state).toEqual(state(yard, log));
  });

  test("an event in one line: kind, bead, from -> to", () => {
    expect(line({ seq: 1, at: "", kind: "advanced", bead: "sextant-a", data: { from: "new", to: "review", outcome: "done" } })).toBe("advanced · sextant-a · new -> review (done)");
    expect(line({ seq: 2, at: "", kind: "peer_message_sent", data: { peer: "quay", kind: "mail" } })).toBe("peer message sent · quay · mail");
    expect(line({ seq: 3, at: "", kind: "closed", bead: "sextant-a" })).toBe("closed · sextant-a");
    expect(line({ seq: 4, at: "", kind: "dep_added", bead: "sextant-b", data: { from: "sextant-a", kind: "blocks" } })).toBe("dep added · sextant-b · waits for sextant-a");
    expect(line({ seq: 5, at: "", kind: "dep_removed", bead: "sextant-b", data: { from: "sextant-a", kind: "discovered-from" } })).toBe("dep removed · sextant-b · discovered-from sextant-a");
    expect(line({ seq: 6, at: "", kind: "source_call", data: { source: "snowflake", call: "query", status: "200" } })).toBe("source call · snowflake · query");
  });
});

describe("a peer's trains", () => {
  const sent = (kind: string, peer = "quay") => event("peer_message_sent", undefined, { peer, kind });
  const received = (kind: string, peer = "quay") => event("peer_message_received", undefined, { peer, kind });

  test("a plain mail is a train with no file, out or in; a file alone is none", () => {
    expect(trains([sent("mail")], new Map())).toEqual([{ peer: "quay", way: "out", kind: "mail", files: 0 }]);
    expect(trains([received("mail")], new Map())).toEqual([{ peer: "quay", way: "in", kind: "mail", files: 0 }]);
    expect(trains([sent("file"), received("file")], new Map())).toEqual([]);
    expect(trains([sent("ping"), received("bead")], new Map()).map((t) => [t.way, t.kind, t.files])).toEqual([["out", "ping", 0], ["in", "bead", 0]]);
    // Not a peer's, or not a message that crossed.
    expect(trains([event("hook"), event("peer_message_sent"), event("advanced", "sextant-a", { from: "new", to: "review" })], new Map())).toEqual([]);
  });

  test("the files that crossed before a mail are that mail's: one run for it, either way", () => {
    for (const [message, way] of [[sent, "out"], [received, "in"]] as const) {
      const loaded = new Map<string, number>();
      expect(trains([message("file"), message("file"), message("mail"), message("mail")], loaded)).toEqual([
        { peer: "quay", way, kind: "mail", files: 2 },
        { peer: "quay", way, kind: "mail", files: 0 },
      ]);
      expect(loaded.size).toBe(0);
    }
  });

  test("the files wait for their mail from one lot of events to the next, by link and by way", () => {
    const loaded = new Map<string, number>();
    expect(trains([sent("file"), received("file"), sent("file", "bern")], loaded)).toEqual([]);
    // A ping between them takes none along.
    expect(trains([sent("ping"), sent("file")], loaded)).toEqual([{ peer: "quay", way: "out", kind: "ping", files: 0 }]);
    expect(trains([received("mail"), sent("mail", "bern"), sent("mail")], loaded).map((t) => [t.peer, t.way, t.files])).toEqual([
      ["quay", "in", 1],
      ["bern", "out", 1],
      ["quay", "out", 2],
    ]);
  });

  test("a file that did not cross is no wagon, and the files of mail that did not are not the next one's", () => {
    const refused = (kind: string, direction: string) => event("peer_message_refused", undefined, { peer: "quay", kind, direction });
    const failed = (kind: string) => event("peer_message_failed", undefined, { peer: "quay", kind });
    expect(trains([sent("file"), failed("file"), sent("mail")], new Map())[0]!.files).toBe(1);
    expect(trains([received("file"), refused("file", "in"), received("mail")], new Map())[0]!.files).toBe(1);
    expect(trains([sent("file"), failed("mail"), sent("mail")], new Map())).toEqual([{ peer: "quay", way: "out", kind: "mail", files: 0 }]);
    expect(trains([received("file"), refused("mail", "in"), received("mail")], new Map())).toEqual([{ peer: "quay", way: "in", kind: "mail", files: 0 }]);
    // Mail refused the other way is another rail's.
    expect(trains([received("file"), refused("mail", "out"), received("mail")], new Map())[0]!.files).toBe(1);
  });
});

describe("a source's round trips", () => {
  const call = (source = "snowflake", name = "query", status = "200") => event("source_call", undefined, { source, call: name, status });

  test("one finished call is one round trip: its source, its call, and whether it comes back", () => {
    expect(calls([call()])).toEqual([{ source: "snowflake", call: "query", failed: false }]);
    expect(calls([call("linear", "issues")])).toEqual([{ source: "linear", call: "issues", failed: false }]);
    // Any other kind, or a call that names no source or no call, is none.
    expect(calls([event("hook"), event("peer_message_sent", undefined, { peer: "quay", kind: "mail" }), event("source_call", undefined, { source: "snowflake" })])).toEqual([]);
  });

  test("a status other than 2xx never comes back: the return leg is lost", () => {
    for (const status of ["200", "201", "204"]) expect(calls([call("snowflake", "query", status)])[0]!.failed, status).toBe(false);
    for (const status of ["404", "500", "0", "not_granted", "limit"]) expect(calls([call("snowflake", "query", status)])[0]!.failed, status).toBe(true);
    expect(calls([event("source_call", undefined, { source: "snowflake", call: "query" })])[0]!.failed).toBe(true);
  });
});

// A works runs the gate and the merge: sextant-a at approved, where the
// assembly takes it.
describe("the works of the replay", () => {
  const key = "sextant/default/approved/sextant-assembly";
  const approved: State = { ...start, beads: [bead("sextant-a", { stage: "approved" })] };
  const claim = () => event("claimed", "sextant-a", { group: "sextant-assembly", session: "s1" });
  const begin = () => event("started", "sextant-a", { session: "s1" });
  const shed = (s: State) => layout({ ...one, beads: s.beads }, {}, undefined, s.works).sheds.find((x) => x.key === key)!;

  test("a session that starts at a works' stage opens a run there, from that moment", () => {
    const claimed = run([claim()], approved);
    expect(claimed.works).toEqual({});
    const started = begin();
    const running = run([started], claimed);
    expect(running.works).toEqual({ [key]: { runs: [{ bead: "sextant-a", since: started.at }] } });
    expect(shed(running).gate).toEqual(running.works[key]);
    // Said again, and whatever else is said of the bead while it runs: the same state.
    expect(run([begin(), event("noted", "sextant-a")], running)).toBe(running);
    // The window began between the claim and the start: the stage's route says whose it is.
    expect(run([begin()], approved).works[key]!.runs).toHaveLength(1);
  });

  test("a crew's session, and one of people, is no works' run", () => {
    const built = run([event("claimed", "sextant-a", { group: "wharf-builders", session: "s1" }), begin()]);
    expect(built.works).toEqual({});
    const backlog: State = { ...start, beads: [bead("sextant-a", { stage: "backlog" })] };
    expect(run([event("claimed", "sextant-a", { group: "backlog", session: "s1" }), begin()], backlog).works).toEqual({});
    // A crew's bead that stands at a works' stage: its group is not routed there.
    const stray: State = { ...start, beads: [bead("sextant-a", { stage: "approved", group: "wharf-builders" })] };
    expect(run([begin()], stray).works).toEqual({});
    expect(w.works(bead("sextant-a"), "new")).toBeUndefined();
    expect(w.works(bead("sextant-a"), "approved")).toBe(key);
  });

  test("an advance past the buffer is a landing; the close that follows changes nothing", () => {
    const running = run([claim(), begin()], approved);
    const landed = run([event("advanced", "sextant-a", { group: "sextant-assembly", from: "approved", to: "merged" })], running);
    expect(landed.works).toEqual({ [key]: { runs: [], last: "landed" } });
    expect(run([event("closed", "sextant-a", { reason: "merged" }), event("workspace_removed", "sextant-a", { session: "s2" })], landed)).toBe(landed);
    // A close as merged with no advance before it is the landing itself.
    expect(run([event("closed", "sextant-a", { reason: "merged" })], running).works[key]).toEqual({ runs: [], last: "landed" });
  });

  test("a flow that goes on from merged lands on the advance into merged, as one where merged is last does", () => {
    // The same yard with a flow that goes on from merged to live, live terminal.
    const flows = one.flows.map((d) =>
      d.depot !== "sextant"
        ? d
        : { ...d, flows: d.flows.map((f) => ({ ...f, stages: [...f.stages.filter((s) => s.stage !== "merged"), { stage: "merged", next: ["live"] }, { stage: "live", terminal: true }] })) },
    );
    const w2 = world({ ...one, flows }, cast);
    const go = (events: YardEvent[], from: State) => events.reduce((s, e) => step(s, e, w2), from);
    const running = go([claim(), begin()], approved);
    // The advance into merged lands the run, though the bead stands on there.
    const landed = go([event("advanced", "sextant-a", { group: "sextant-assembly", from: "approved", to: "merged" })], running);
    expect(landed.works).toEqual({ [key]: { runs: [], last: "landed" } });
    expect(at(landed, "sextant-a")!.stage).toBe("merged");
    // Past the buffer and closed as live (no reason leaves the yard): the bead
    // is gone as from any terminal, and the lamp stays what the landing said.
    const out = go([event("advanced", "sextant-a", { from: "merged", to: "live", outcome: "done" }), event("closed", "sextant-a")], landed);
    expect(out.beads).toEqual([]);
    expect(out.works).toEqual({ [key]: { runs: [], last: "landed" } });
  });

  test("an advance with the outcome failed is a gate that failed, until the next run starts", () => {
    const running = run([claim(), begin()], approved);
    const failed = run([event("advanced", "sextant-a", { group: "sextant-assembly", from: "approved", to: "new", outcome: "failed" })], running);
    expect(failed.works).toEqual({ [key]: { runs: [], last: "failed" } });
    expect(shed(failed).gate).toEqual({ runs: [], last: "failed" });
    // The builder's session on it is none of the works'.
    const rebuilt = run([event("claimed", "sextant-a", { group: "wharf-builders", session: "s2" }), event("started", "sextant-a", { session: "s2" })], failed);
    expect(rebuilt.works).toBe(failed.works);
    const again = run([event("advanced", "sextant-a", { from: "new", to: "approved", outcome: "done" }), claim(), begin()], rebuilt);
    expect(again.works[key]!.last).toBeUndefined();
    expect(again.works[key]!.runs.map((r) => r.bead)).toEqual(["sextant-a"]);
  });

  test("a run that ends any other way is over, and the lamp is as the run before left it", () => {
    const failed: State = { ...approved, works: { [key]: { runs: [{ bead: "sextant-a" }], last: "failed" } } };
    const working: State = { ...failed, beads: [bead("sextant-a", { stage: "approved", group: "sextant-assembly", working: true })] };
    for (const end of [event("held", "sextant-a"), event("session_died", "sextant-a"), event("advanced", "sextant-a", { from: "approved", to: "backlog" }), event("closed", "sextant-a")]) {
      expect(run([end], working).works, end.kind).toEqual({ [key]: { runs: [], last: "failed" } });
    }
    const unlit = run([event("held", "sextant-a")], run([claim(), begin()], approved));
    expect(unlit.works).toEqual({ [key]: { runs: [] } });
  });

  test("a window that begins in a run has it open, since nobody knows when", () => {
    const out: YardEvent = event("advanced", "sextant-a", { group: "sextant-assembly", from: "approved", to: "merged" });
    const window: Log = { taken_at: yard.taken_at, beads: [bead("sextant-a", { stage: "merged" })], events: [out, event("closed", "sextant-a", { reason: "merged" })] };
    const now: Yard = { ...yard, beads: [] };
    expect(opening(now, window).works).toEqual({ [key]: { runs: [{ bead: "sextant-a" }] } });
    expect(state(now, window).works).toEqual({ [key]: { runs: [], last: "landed" } });
  });

  test("layout gives a gate to its works and to no other building", () => {
    const gate = { runs: [], last: "landed" as const };
    const hut = "sextant/default/new/wharf-builders";
    const l = layout(one, {}, undefined, { [key]: gate, [hut]: gate });
    expect(l.sheds.find((s) => s.key === key)!.gate).toBe(gate);
    expect(l.sheds.find((s) => s.key === hut)).not.toHaveProperty("gate");
    expect(layout(one).sheds.find((s) => s.key === key)).not.toHaveProperty("gate");
  });

  test("the committed window: a scrub across a landing has the run open from started and landed at merged; a failed gate says so", () => {
    const wl = world(yard, log);
    const ends = (failed: boolean) =>
      log.events.findIndex((e, n) => {
        if (e.kind !== "advanced" || e.data?.from !== "approved" || (e.data.outcome === "failed") !== failed) return false;
        // One whose start the window saw too.
        return log.events.slice(0, n).some((s) => s.kind === "started" && s.bead === e.bead);
      });
    for (const [failed, last] of [[false, "landed"], [true, "failed"]] as const) {
      const end = ends(failed);
      const out = log.events[end]!;
      expect(out.data!.to).toBe(failed ? "new" : "merged");
      const begun = log.events.slice(0, end).map((e) => e.kind === "started" && e.bead === out.bead).lastIndexOf(true);
      const works = wl.works({ ...wl.cast.get(out.bead!)!, group: out.data!.group! }, "approved")!;
      const runs = (n: number) => (state(yard, log, n).works[works]?.runs ?? []).filter((r) => r.bead === out.bead);
      expect(runs(begun)).toEqual([]);
      expect(runs(begun + 1)).toEqual([{ bead: out.bead, since: log.events[begun]!.at }]);
      expect(runs(end)).toHaveLength(1);
      expect(state(yard, log, end + 1).works[works]).toEqual({ runs: [], last });
    }
    // Every run of the window is over at its end, or its bead is at work now.
    const open = Object.values(state(yard, log).works).flatMap((g) => g.runs.map((r) => r.bead));
    expect(open).toEqual(yard.beads.filter((b) => b.working === true && wl.works(b, b.stage) !== undefined).map((b) => b.id));
  });
});

// Who waits for whom: sextant-b in backlog for sextant-a at new, on one
// board, and for wharf-x on another.
describe("the waits of the replay", () => {
  const beads = [bead("sextant-a"), bead("sextant-b", { stage: "backlog" }), bead("wharf-x", { depot: "wharf" })];
  const three: Yard = { ...yard, beads };
  const none: Log = { taken_at: yard.taken_at, beads: [], events: [] };
  const w3 = world(three, none);
  const from: State = { beads, sessions: {}, edges: [], works: {} };
  const go = (events: YardEvent[], s: State = from) => events.reduce((s, e) => step(s, e, w3), s);
  const blocks = (kind: string, waits: string, on: string) => event(kind, waits, { from: on, kind: "blocks" });
  // Who has a lamp, and for whom.
  const lamps = (s: State) => layout({ ...three, beads: s.beads, edges: s.edges }).vehicles.flatMap((v) => (v.waits ?? []).map((w) => [v.key, w.on]));

  test("a blocks edge added is a lamp, on one board and across two alike; removed, it is gone", () => {
    const one = go([blocks("dep_added", "sextant-b", "sextant-a")]);
    expect(one.edges).toEqual([{ from: "sextant-a", to: "sextant-b" }]);
    expect(lamps(one)).toEqual([["sextant-b", "sextant-a"]]);
    const both = go([blocks("dep_added", "sextant-b", "wharf-x")], one);
    expect(lamps(both)).toEqual([
      ["sextant-b", "sextant-a"],
      ["sextant-b", "wharf-x"],
    ]);
    // Said again, it is the same state.
    expect(go([blocks("dep_added", "sextant-b", "wharf-x")], both)).toBe(both);
    const less = go([blocks("dep_removed", "sextant-b", "sextant-a")], both);
    expect(lamps(less)).toEqual([["sextant-b", "wharf-x"]]);
    expect(go([blocks("dep_removed", "sextant-b", "sextant-a")], less)).toBe(less);
    // The beads are as they were.
    expect(less.beads).toBe(from.beads);
  });

  test("only a blocks edge is a wait, and only for a bead the snapshot knows", () => {
    for (const kind of ["parent", "discovered-from"]) {
      expect(go([event("dep_added", "sextant-b", { from: "sextant-a", kind })])).toBe(from);
    }
    expect(go([event("dep_added", "sextant-b", { kind: "blocks" })])).toBe(from);
    expect(go([blocks("dep_added", "sextant-zzzz", "sextant-a")])).toBe(from);
  });

  test("closing a blocker takes its wait, and the last one puts the lamp out; the wagon that waited stands as it did", () => {
    const both = go([blocks("dep_added", "sextant-b", "sextant-a"), blocks("dep_added", "sextant-b", "wharf-x")]);
    const less = go([event("closed", "sextant-a")], both);
    expect(lamps(less)).toEqual([["sextant-b", "wharf-x"]]);
    const free = go([event("closed", "wharf-x")], less);
    expect(free.edges).toEqual([]);
    expect(lamps(free)).toEqual([]);
    expect(free.beads).toEqual([bead("sextant-b", { stage: "backlog" })]);
  });

  test("a blocker past the buffer is waited for no more, before its close and after", () => {
    const waiting = go([blocks("dep_added", "sextant-b", "sextant-a")]);
    const landed = go([event("advanced", "sextant-a", { from: "approved", to: "merged" })], waiting);
    expect(lamps(landed)).toEqual([]);
    // The close finds no wagon, and still takes the edge.
    expect(go([event("closed", "sextant-a")], landed).edges).toEqual([]);
  });

  test("a wagon that closes waits for nothing", () => {
    const waiting = go([blocks("dep_added", "sextant-b", "sextant-a")]);
    expect(go([event("closed", "sextant-b")], waiting).edges).toEqual([]);
  });

  test("the window's start: an edge it adds is not there yet, one it removes is, any other is the snapshot's", () => {
    const kept = { from: "sextant-a", to: "sextant-b" };
    const added = { from: "wharf-x", to: "sextant-b" };
    const removed = { from: "wharf-x", to: "sextant-a" };
    const events = [blocks("dep_added", added.to, added.from), blocks("dep_removed", removed.to, removed.from), blocks("dep_added", removed.to, removed.from), blocks("dep_removed", removed.to, removed.from)];
    const now: Yard = { ...three, edges: [kept, added] };
    const window: Log = { ...none, events };
    expect(opening(now, window).edges).toEqual([kept, removed]);
    expect(state(now, window, 1).edges).toEqual([kept, removed, added]);
    expect(state(now, window).edges).toEqual([kept, added]);
    // A snapshot from before the page drew edges has none.
    expect(opening(three, none).edges).toEqual([]);
  });
});

// The page as it follows a yard: a snapshot taken in the middle of the
// window, and what came after it as the feed says it, one event at a time.
describe("live", () => {
  // The yard as a snapshot taken after the window's first k events has it:
  // the beads open then, the closed ones among the rest, the log so far.
  function taken(k: number): { yard: Yard; log: Log } {
    const open = state(yard, log, k).beads;
    const ids = new Set(open.map((b) => b.id));
    const rest = [...world(yard, log).cast.values()].filter((b) => !ids.has(b.id));
    return { yard: { ...yard, beads: open }, log: { taken_at: yard.taken_at, beads: rest, events: log.events.slice(0, k) } };
  }
  // An event as it comes over the feed: text, and back.
  const wire = (e: YardEvent) => JSON.parse(JSON.stringify(e)) as YardEvent;

  test("the feed's events are applied as the replay applies them", () => {
    // Where the replay of the whole window ends, whatever the snapshot began
    // as: read once, not once per snapshot below.
    const brief = (b: Bead) => `${b.id} ${b.stage} ${b.working === true} ${b.hold === true}`;
    const ended = state(yard, log).beads.map(brief).sort();
    for (const k of [0, 0.25, 0.5, 0.75].map((part) => Math.floor(part * log.events.length)).concat(log.events.length - 1)) {
      const snap = taken(k);
      const p = new Player(snap.yard, snap.log, Date.parse(log.events[k]!.at));
      p.follow();
      expect(p.state.beads.map((b) => b.id).sort(), `at ${k}`).toEqual(snap.yard.beads.map((b) => b.id).sort());
      // The replay of the same window, from the same snapshot.
      const w = world(snap.yard, snap.log);
      let replayed = state(snap.yard, snap.log);
      const tail = log.events.slice(k);
      const passed: YardEvent[] = [];
      for (let i = 0; i < tail.length; i++) {
        const e = tail[i]!;
        expect(p.append(wire(e))).toBe(true);
        // A frame between any two: the picture follows event by event.
        passed.push(...p.advance(0.016));
        replayed = step(replayed, e, w);
        // The frame passes the one event the feed brought, no more and none
        // late. Both states are built by the same reducer, so that order is
        // what keeps them the same.
        expect(passed.length, `after ${e.seq}`).toBe(i + 1);
        // The whole state every hundredth event, and at the tail's end: after
        // every one of a day's events it costs seconds, and under load more
        // than the timeout (sextant-s9n8).
        if ((i + 1) % 100 === 0 || i + 1 === tail.length) expect(p.state, `after ${e.seq}`).toEqual(replayed);
      }
      // By number: the order is the claim, and the states above already say
      // the feed's copies read as the window's.
      expect(passed.map((e) => e.seq)).toEqual(tail.map((e) => e.seq));
      // And as the replay of the whole window ends: the same wagons at the
      // same stages, with the same sessions at work.
      expect(p.state.beads.map(brief).sort(), `from ${k}`).toEqual(ended);
      expect(p.clock).toBe(p.to);
      expect(p.playing).toBe(true);
    }
  });

  test("an event the window holds already is not taken twice", () => {
    const p = new Player(yard, log);
    const last = log.events.at(-1)!;
    expect(p.append(last)).toBe(false);
    expect(p.append({ ...last, seq: last.seq + 1 })).toBe(true);
    expect(p.append({ ...last, seq: last.seq + 1 })).toBe(false);
    expect(p.seq).toBe(last.seq + 1);
    expect(p.after(last.seq).map((e) => e.seq)).toEqual([last.seq + 1]);
  });

  test("scrubbed back it is the replay of the window, and follow returns to now", () => {
    const now = Date.parse(log.events.at(-1)!.at) + 60_000;
    const p = new Player(yard, log, now);
    expect(p.to).toBe(now);
    p.follow();
    p.live = false;
    p.seek(p.from + 3600_000);
    const then = p.state;
    // The yard goes on: the window grows, the picture stays at its moment.
    const next: YardEvent = { seq: p.seq + 1, at: new Date(now + 1000).toISOString(), kind: "created", bead: yard.beads[0]!.id };
    p.append(next);
    p.extend(now + 5000);
    expect(p.to).toBe(now + 5000);
    expect(p.state).toBe(then);
    p.follow();
    expect(p.clock).toBe(now + 5000);
    expect(p.live).toBe(true);
    expect(p.state).toEqual(state(yard, { ...log, events: [...log.events, next] }));
  });

  test("a window without events yet starts now", () => {
    const p = new Player({ ...yard, beads: [] }, { taken_at: "", beads: [], events: [] }, 5000);
    p.follow();
    expect([p.from, p.to, p.clock]).toEqual([5000, 5000, 5000]);
    expect(p.append({ seq: 1, at: new Date(6000).toISOString(), kind: "hook" })).toBe(true);
    expect(p.advance(0.016).map((e) => e.seq)).toEqual([1]);
  });

  test("what a snapshot does not hold asks for a new one", () => {
    const at = (kind: string, id?: string, data?: YardEvent["data"]) => outgrown(event(kind, id, data), w);
    // The kinds yardr logs for a change of structure (internal/store).
    for (const kind of ["depot_updated", "depot_removed", "flow_set", "flow_removed", "group_set", "group_removed", "route_added", "route_removed", "peer_added", "peer_removed", "peer_renamed", "crew_defined", "pack_applied"]) {
      expect(STRUCTURE.has(kind), kind).toBe(true);
      expect(at(kind), kind).toBe(true);
    }
    // A new shed for a group the yard has: the projected event, as the feed gives it.
    const routeAdded = wire(event("route_added", undefined, { group: "wharf-builders", depot: "sextant", type: "task" }));
    expect(outgrown(routeAdded, w)).toBe(true);
    // A bead the cast does not know, when the event brings it in.
    expect(at("created", "sextant-new")).toBe(true);
    expect(at("advanced", "sextant-new", { from: "backlog", to: "new" })).toBe(true);
    expect(at("noted", "sextant-new")).toBe(false);
    expect(at("crew_status", "flagman-journal")).toBe(false);
    // What it knows moves by the reducer alone.
    expect(at("created", "sextant-b")).toBe(false);
    expect(at("advanced", "sextant-a", { from: "new", to: "review" })).toBe(false);
    expect(at("claimed", "sextant-a", { group: "wharf-builders", session: "s1" })).toBe(false);
    // A group comes by its group_set, never by the claim that names it.
    expect(at("claimed", "sextant-a", { group: "a-new-group", session: "s1" })).toBe(false);
    expect(at("hook")).toBe(false);
  });
});
