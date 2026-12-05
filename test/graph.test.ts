import { describe, expect, test } from "vitest";
import events from "../public/events.json";
import snapshot from "../public/yard.json";
import { END, graph, rows, rule, spanAt } from "../src/graph";
import { traceLabel } from "../src/graphview";
import { state, type Log } from "../src/replay";
import type { Yard } from "../src/yard";

const yard = snapshot as Yard;
const log = events as Log;
const cast = [...log.beads, ...yard.beads];
const g = graph(yard, cast, log.events);

describe("the rows", () => {
  test("where the beads land, the stages from the last to the first, then the sidings", () => {
    const table = rows(yard);
    expect(table[0]).toMatchObject({ key: END, label: "main", kind: "end" });
    const names = table.filter((r) => r.kind === "stage").map((r) => r.label);
    expect(names.at(-1)).toBe("backlog");
    expect(names.indexOf("approved")).toBeLessThan(names.indexOf("review"));
    expect(table.filter((r) => r.kind === "siding").map((r) => r.label)).toEqual(["decide"]);
    expect(table.at(-1)!.kind).toBe("siding");
  });
});

describe("the demo's day", () => {
  test("runs from its first event to its last", () => {
    expect(g.from).toBe(Date.parse(log.events[0]!.at));
    expect(g.to).toBe(Date.parse(log.events.at(-1)!.at));
    expect(graph(yard, cast, log.events, g.to + 60000).to).toBe(g.to + 60000);
  });

  test("a trace's spans follow each other, inside the window", () => {
    for (const trace of g.traces) {
      trace.spans.forEach((span, i) => {
        expect(span.from).toBeGreaterThanOrEqual(g.from);
        expect(span.to).toBeLessThanOrEqual(g.to);
        expect(span.to).toBeGreaterThanOrEqual(span.from);
        if (i > 0) expect(span.from).toBeGreaterThanOrEqual(trace.spans[i - 1]!.to);
      });
    }
  });

  test("the beads that stand at a time are the replay's open beads then", () => {
    for (const n of [150, 275, 400, 610, log.events.length]) {
      const at = Date.parse(log.events[n - 1]!.at);
      // Between two events of one instant the replay is mid-way: step past it.
      if (n < log.events.length && Date.parse(log.events[n]!.at) === at) continue;
      const open = new Set(state(yard, log, n).beads.map((b) => b.id));
      for (const trace of g.traces) {
        const stands = trace.spans.some((s) => s.from <= at && at < s.to) || (at === g.to && trace.spans.at(-1)!.to === g.to && trace.landed === undefined && trace.closed === undefined);
        expect([trace.bead.id, stands]).toEqual([trace.bead.id, open.has(trace.bead.id)]);
      }
    }
  });

  test("a landing is the end of its trace, and a bead still open has none", () => {
    const landed = g.traces.filter((t) => t.landed !== undefined);
    expect(landed.length).toBeGreaterThan(0);
    for (const t of landed) expect(t.landed).toBe(t.spans.at(-1)!.to);
    const open = new Set(yard.beads.map((b) => b.id));
    for (const t of g.traces.filter((t) => open.has(t.bead.id))) {
      expect(t.landed).toBeUndefined();
      expect(t.spans.at(-1)!.to).toBe(g.to);
    }
  });

  test("a bead that waits on a person, or is held, stands in the siding's row", () => {
    const waited = g.traces.flatMap((t) => t.spans).filter((s) => s.tone === "wait" || s.tone === "held");
    expect(waited.length).toBeGreaterThan(0);
    for (const span of waited) expect(span.row).toBe("siding/decide");
  });

  test("no two beads share a lane of a row at one time, and a row has its lanes", () => {
    const by = new Map<string, { from: number; to: number; bead: string }[]>();
    for (const trace of g.traces) {
      for (const span of trace.spans) {
        const key = `${span.row}/${span.lane}`;
        by.set(key, [...(by.get(key) ?? []), { from: span.from, to: span.to, bead: trace.bead.id }]);
        expect(span.lane).toBeLessThan(g.rows.find((r) => r.key === span.row)!.lanes);
      }
    }
    for (const spans of by.values()) {
      spans.sort((a, b) => a.from - b.from);
      for (let i = 1; i < spans.length; i++) {
        if (spans[i]!.bead !== spans[i - 1]!.bead) expect(spans[i]!.from).toBeGreaterThanOrEqual(spans[i - 1]!.to);
      }
    }
  });

  test("a bead keeps its lane while it stands in a row", () => {
    for (const trace of g.traces) {
      trace.spans.forEach((span, i) => {
        const before = trace.spans[i - 1];
        if (before && before.row === span.row && before.to === span.from) expect(span.lane).toBe(before.lane);
      });
    }
  });

  test("the span at a time is the one that holds it", () => {
    const trace = g.traces.find((t) => t.spans.length > 2)!;
    const span = trace.spans[1]!;
    expect(spanAt(trace, (span.from + span.to) / 2)).toBe(span);
    expect(spanAt(trace, g.from - 1)).toBeUndefined();
  });

  test("a yard with no events has no traces to draw but its open beads' places", () => {
    const still = graph(yard, yard.beads, []);
    expect(still.from).toBe(still.to);
    expect(still.traces.every((t) => t.spans.every((s) => s.from === s.to))).toBe(true);
  });
});

describe("the hours", () => {
  test("are ruled in the first step that leaves no more marks than fit", () => {
    const hour = 3600000;
    expect(rule(11 * hour, 10)).toBe(2 * hour);
    expect(rule(11 * hour, 12)).toBe(hour);
    expect(rule(20 * 60000, 10)).toBe(5 * 60000);
    expect(rule(90 * 24 * hour, 4)).toBe(24 * hour);
  });
});

describe("a line's label", () => {
  test("names its bead and says how it ended, so a closed bead can be found without its chip", () => {
    const landed = g.traces.find((t) => t.landed !== undefined)!;
    expect(traceLabel(landed)).toMatch(new RegExp(`^${landed.bead.id}\\b.*, landed `));
    const closed = g.traces.find((t) => t.closed !== undefined && t.landed === undefined);
    if (closed) expect(traceLabel(closed)).toContain(", closed ");
    const open = g.traces.find((t) => t.landed === undefined && t.closed === undefined)!;
    expect(traceLabel(open)).toMatch(new RegExp(`, ${open.bead.stage}$`));
  });
});
