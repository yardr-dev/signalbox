import { describe, expect, test } from "vitest";
import events from "../public/events.json";
import snapshot from "../public/yard.json";
import { chipLabel, chipWidth, CHIP_GAP, COLUMN_MIN, GRID_MAX, gridStep, landing, LEFT, LINE_PITCH, plan, RIGHT, running, said, SIDING_DROP, stages, tally, TOP, tone } from "../src/plan";
import { state, type Log } from "../src/replay";
import type { Bead, Yard } from "../src/yard";

const demo = snapshot as Yard;
const log = events as Log;

// A yard of one depot: a default flow with a siding, and a flow of reviews
// that ends at another stage.
function yard(): Yard {
  return {
    taken_at: "2099-01-01T12:00:00Z",
    depots: [{ name: "wharf", kind: "git", base: "main" }],
    flows: [
      {
        depot: "wharf",
        flows: [
          {
            name: "default",
            stages: [
              { stage: "backlog", group: "backlog", next: ["new"], human: true },
              { stage: "new", group: "builders", next: ["review", "decide"] },
              { stage: "decide", group: "decisions", next: ["new"], human: true },
              { stage: "review", group: "reviewers", next: ["merged", "new"] },
              { stage: "merged", next: [], terminal: true },
            ],
          },
          {
            name: "pr-review",
            type: "pr-review",
            stages: [
              { stage: "review", group: "reviewers", next: ["done"] },
              { stage: "done", next: [], terminal: true },
            ],
          },
        ],
      },
    ],
    groups: [
      { name: "backlog", runner: "manual", limit: 9, members: ["nell"] },
      { name: "decisions", runner: "manual", limit: 9, members: ["nell"] },
      { name: "builders", runner: "herdr", limit: 3, kind: "claude" },
      { name: "reviewers", runner: "herdr", limit: 3, kind: "codex" },
    ],
    routes: [],
    crew: [],
    peers: [],
    beads: [],
  };
}

function bead(id: string, stage: string, more: Partial<Bead> = {}): Bead {
  return { id, type: "task", stage, depot: "wharf", priority: 2, created_at: "2099-01-01T08:00:00Z", ...more };
}

describe("the columns", () => {
  test("are the stages a bead travels, without sidings and ends", () => {
    expect(stages(yard())).toEqual(["backlog", "new", "review"]);
    expect(running(yard().flows[0]!.flows[1]!)).toEqual(["review"]);
  });

  test("the demo's stand in the order its flows travel them", () => {
    const names = stages(demo);
    expect(names.indexOf("backlog")).toBe(0);
    expect(names.indexOf("new")).toBeLessThan(names.indexOf("review"));
    expect(names.indexOf("review")).toBeLessThan(names.indexOf("approved"));
    expect(names).not.toContain("decide");
    expect(names).not.toContain("merged");
  });

  test("the last is the depots' base, or what the flows end at", () => {
    expect(landing(demo)).toBe("main");
    const mixed = yard();
    mixed.depots = [{ name: "wharf", kind: "dir" }];
    expect(landing(mixed)).toBe("landed");
    mixed.flows[0]!.flows.pop();
    expect(landing(mixed)).toBe("merged");
  });

  test("a narrow page keeps its columns apart, as wide as its widest band", () => {
    const p = plan(demo, demo.beads, 320);
    expect(p.width).toBe(Math.max(...demo.depots.map((d) => LEFT + RIGHT + stages(demo, d.name).length * COLUMN_MIN)));
    for (const band of p.bands) {
      const xs = band.columns.map((c) => c.x);
      expect(xs).toEqual([...xs].sort((a, b) => a - b));
    }
    expect(plan(demo, demo.beads, 1600).width).toBe(1600);
  });

  test("a depot's last column is its own base, or what its flows end at", () => {
    const y = yard();
    expect(landing(y, "wharf")).toBe("main");
    y.depots[0] = { name: "wharf", kind: "dir" };
    expect(landing(y, "wharf")).toBe("landed");
  });
});

describe("the bands", () => {
  test("one for each depot, with only the stages of its own flows", () => {
    const p = plan(demo, demo.beads, 1440);
    expect(p.bands.map((b) => b.depot)).toEqual(demo.depots.map((d) => d.name));
    for (const band of p.bands) {
      expect(band.columns.filter((c) => !c.end).map((c) => c.stage)).toEqual(stages(demo, band.depot));
      expect(band.columns.at(-1)).toMatchObject({ stage: landing(demo, band.depot), end: true });
    }
    // A depot that runs fewer stages than the yard has fewer columns.
    expect(Math.min(...p.bands.map((b) => b.columns.length))).toBeLessThan(stages(demo).length + 1);
  });

  test("stand one under the other, each holding its depot's lines, and a line lands in its own band", () => {
    const p = plan(demo, demo.beads, 1440);
    p.bands.forEach((band, i) => {
      const next = p.bands[i + 1];
      if (next) expect(band.y + band.height).toBeLessThan(next.y);
      const end = band.columns.at(-1)!.x;
      for (const l of p.lines.filter((l) => l.depot === band.depot)) {
        expect(l.y).toBeGreaterThan(band.y);
        expect(l.y).toBeLessThan(band.y + band.height);
        if (l.terminus === undefined) expect(l.end.x).toBe(end);
      }
    });
    expect(p.height).toBeGreaterThan(p.bands.at(-1)!.y + p.bands.at(-1)!.height);
  });

  test("a depot picked is drawn alone, with its own lines and chips", () => {
    const p = plan(demo, demo.beads, 1440, "wharf");
    expect(p.bands.map((b) => b.depot)).toEqual(["wharf"]);
    expect(p.bands[0]!.y).toBe(0);
    expect(new Set(p.lines.map((l) => l.depot))).toEqual(new Set(["wharf"]));
    expect(p.chips.every((c) => c.bead.depot === "wharf")).toBe(true);
    expect(p.chips.length).toBeGreaterThan(0);
  });
});

describe("the lines", () => {
  test("one for each flow, the depot's first running to the last column", () => {
    const p = plan(yard(), [], 1200);
    expect(p.lines.map((l) => l.label)).toEqual(["depot · wharf", "wharf · pr-review"]);
    const [main, reviews] = p.lines;
    expect(main!.joins).toBeUndefined();
    expect(main!.end.x).toBe(p.bands[0]!.columns.at(-1)!.x);
    // It ends at another stage than the depot's line: it stops short.
    expect(reviews!.joins).toBeUndefined();
    expect(reviews!.terminus).toBe("done");
    expect(reviews!.end).toEqual({ x: reviews!.to, y: reviews!.y });
  });

  test("a flow that ends where the depot's first does runs into it", () => {
    const p = plan(demo, [], 1440);
    const wharf = p.lines.filter((l) => l.depot === "wharf");
    expect(wharf.map((l) => l.joins)).toEqual([undefined, wharf[0]!.y, wharf[0]!.y]);
    expect(p.lines.find((l) => l.key === "gauge/pr-review")!.terminus).toBe("done");
  });

  test("a stage only a person moves a bead on from is a siding, the backlog is not", () => {
    const p = plan(yard(), [bead("wharf-a", "decide")], 1200);
    const main = p.lines[0]!;
    expect(main.stations.map((s) => s.stage)).toEqual(["backlog", "new", "review"]);
    expect(main.sidings).toHaveLength(1);
    const siding = main.sidings[0]!;
    expect(siding).toMatchObject({ stage: "decide", waits: "nell", occupied: true });
    expect(siding.from).toBeGreaterThan(main.stations[1]!.x);
    expect(siding.y).toBeGreaterThan(main.y);
    expect(p.chips[0]).toMatchObject({ label: "a", y: siding.y, tone: "wait" });
  });

  test("a signal stands where a machine works, clear while a session is at it", () => {
    const p = plan(yard(), [bead("wharf-a", "new", { working: true, group: "builders" }), bead("wharf-b", "review", { fault: { kind: "stalled", at: "" } })], 1200);
    expect(p.lines[0]!.stations.map((s) => s.lamp)).toEqual([undefined, "clear", "stop"]);
    expect(plan(yard(), [], 1200).lines[0]!.stations.map((s) => s.lamp)).toEqual([undefined, "dark", "dark"]);
  });
});

describe("the chips", () => {
  test("the oldest at a stage stands the furthest along, the next behind it", () => {
    const p = plan(yard(), [bead("wharf-new", "new", { moved_at: "2099-01-01T11:00:00Z" }), bead("wharf-old", "new", { moved_at: "2099-01-01T09:00:00Z" })], 1200);
    const [old, young] = [p.chips.find((c) => c.label === "old")!, p.chips.find((c) => c.label === "new")!];
    expect(old.y).toBe(p.lines[0]!.y);
    expect(old.x - young.x).toBe(old.width / 2 + CHIP_GAP + young.width / 2);
  });

  test("what has no room is counted behind the last", () => {
    const many = Array.from({ length: 30 }, (_, i) => bead(`wharf-${String(i).padStart(4, "0")}`, "new"));
    const p = plan(yard(), many, 900);
    expect(p.more).toHaveLength(1);
    expect(p.chips.length + p.more[0]!.count).toBe(30);
    expect(Math.min(...p.chips.map((c) => c.x - c.width / 2))).toBeGreaterThan(p.lines[0]!.stations[0]!.x);
  });

  test("a held bead stands on the siding, whatever its stage", () => {
    const p = plan(yard(), [bead("wharf-a", "review", { hold: true })], 1200);
    expect(p.chips[0]).toMatchObject({ tone: "held", y: p.lines[0]!.sidings[0]!.y });
  });

  test("a bead rides the line of its type's flow", () => {
    const p = plan(yard(), [bead("wharf-a", "review", { type: "pr-review" })], 1200);
    expect(p.chips[0]!.line).toBe("wharf/pr-review");
  });

  test("a label drops the depot's name, and the width is the label's", () => {
    expect(chipLabel(bead("wharf-k3ha", "new"))).toBe("k3ha");
    expect(chipLabel(bead("other-k3ha", "new"))).toBe("other-k3ha");
    expect(chipWidth("k3ha")).toBeLessThan(chipWidth("other-k3ha"));
  });

  test("every open bead of the demo's day has a chip or is counted", () => {
    for (const n of [0, 100, 300, log.events.length]) {
      const beads = state(demo, log, n).beads;
      const p = plan(demo, beads, 1440);
      expect(p.chips.length + p.more.reduce((sum, m) => sum + m.count, 0)).toBe(beads.length);
    }
  });
});

describe("a bead's tone", () => {
  const y = yard();
  const flow = y.flows[0]!.flows[0]!;
  test("held before a fault, a fault before waiting, and people are no session at work", () => {
    expect(tone(y, flow, bead("a", "new", { hold: true, fault: { kind: "stalled", at: "" } }))).toBe("held");
    expect(tone(y, flow, bead("a", "new", { fault: { kind: "stalled", at: "" }, working: true }))).toBe("fault");
    expect(tone(y, flow, bead("a", "decide", { working: true, group: "decisions" }))).toBe("wait");
    expect(tone(y, flow, bead("a", "backlog", { working: true, group: "backlog" }))).toBe("stand");
    expect(tone(y, flow, bead("a", "new", { working: true, group: "builders" }))).toBe("work");
    expect(tone(y, flow, bead("a", "new"))).toBe("stand");
  });

  test("the head's counts are the beads by tone", () => {
    expect(tally(y, [bead("a", "new", { working: true }), bead("b", "decide"), bead("c", "backlog"), bead("d", "review", { hold: true })])).toEqual({ work: 1, wait: 1, held: 1, fault: 0, stand: 1 });
  });

  test("the tip says the bead, where it stands and how", () => {
    expect(said(y, bead("wharf-a", "decide", { title: "Drop v1?", group: "decisions" }))).toBe("wharf-a · Drop v1?\ndecide · decisions · waits on you");
    expect(said(y, bead("wharf-a", "new", { fault: { kind: "stalled", at: "" } }))).toBe("wharf-a\nnew · session stalled");
  });
});

describe("the grid", () => {
  test("its step is the gap where that is fine enough, else the gap in the fewest equal parts under the most", () => {
    expect(gridStep(48)).toBe(48);
    expect(gridStep(GRID_MAX)).toBe(GRID_MAX);
    expect(gridStep(128)).toBe(64);
    expect(gridStep(130)).toBeCloseTo(130 / 3);
    expect(gridStep(300)).toBe(60);
  });

  test("every column of a band, its last too, stands on a line of the band's grid", () => {
    for (const width of [320, 1440, 2560]) {
      for (const band of plan(demo, demo.beads, width).bands) {
        const step = gridStep(band.pitch);
        expect(step).toBeLessThanOrEqual(GRID_MAX);
        for (const c of band.columns) {
          const n = (c.x - LEFT) / step;
          expect(Math.abs(n - Math.round(n)) * step, `${band.depot} ${c.stage} at ${width}`).toBeLessThanOrEqual(0.5);
        }
      }
    }
  });

  test("every rail and siding stands on a line of it down the band", () => {
    expect(LINE_PITCH % SIDING_DROP).toBe(0);
    const p = plan(demo, demo.beads, 1440);
    for (const band of p.bands) {
      for (const l of p.lines.filter((l) => l.depot === band.depot)) {
        expect((l.y - band.y - TOP) % SIDING_DROP).toBe(0);
        for (const s of l.sidings) expect((s.y - band.y - TOP) % SIDING_DROP).toBe(0);
      }
    }
  });
});
