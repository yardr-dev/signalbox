import { describe, expect, test } from "vitest";
import events from "../public/events.json";
import snapshot from "../public/yard.json";
import { endOf, graph, rows, rule, spanAt } from "../src/graph";
import { traceLabel } from "../src/graphview";
import { landing, stages } from "../src/plan";
import { state, type Log } from "../src/replay";
import type { Yard } from "../src/yard";

const yard = snapshot as Yard;
const log = events as Log;
const cast = [...log.beads, ...yard.beads];
const g = graph(yard, cast, log.events);

describe("the rows", () => {
  test("a band for each depot, in the yard's order", () => {
    const table = rows(yard);
    const order = table.map((r) => r.depot).filter((d, i, all) => all.indexOf(d) === i);
    expect(order).toEqual(yard.depots.map((d) => d.name));
    // A band is whole: no depot's rows stand among another's.
    expect(table.map((r) => r.depot).filter((d, i, all) => i === 0 || all[i - 1] !== d)).toEqual(order);
  });

  test("each band: where its beads land, its own stages from the last to the first, then its sidings", () => {
    const table = rows(yard);
    for (const { name } of yard.depots) {
      const band = table.filter((r) => r.depot === name);
      expect(band[0]).toMatchObject({ key: endOf(name), label: landing(yard, name), kind: "end" });
      expect(band.filter((r) => r.kind === "stage").map((r) => r.label)).toEqual(stages(yard, name).reverse());
      const kinds = band.map((r) => r.kind);
      expect(kinds.lastIndexOf("stage")).toBeLessThan(kinds.indexOf("siding") === -1 ? Infinity : kinds.indexOf("siding"));
    }
    const wharf = table.filter((r) => r.depot === "wharf");
    expect(wharf.filter((r) => r.kind === "siding").map((r) => r.label)).toEqual(["decide"]);
    expect(wharf.at(-1)!.kind).toBe("siding");
  });

  test("a stage two depots both have is a row in each", () => {
    const table = rows(yard);
    const review = table.filter((r) => r.label === "review");
    expect(review.length).toBeGreaterThan(1);
    expect(new Set(review.map((r) => r.key)).size).toBe(review.length);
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

  test("a bead stands only in rows of its own depot", () => {
    const depotOf = new Map(g.rows.map((r) => [r.key, r.depot]));
    for (const t of g.traces) for (const span of t.spans) expect(depotOf.get(span.row)).toBe(t.bead.depot);
  });

  test("a bead that waits on a person, or is held, stands in the siding's row", () => {
    const waited = g.traces.flatMap((t) => t.spans).filter((s) => s.tone === "wait" || s.tone === "held");
    expect(waited.length).toBeGreaterThan(0);
    const sidings = new Set(g.rows.filter((r) => r.kind === "siding").map((r) => r.key));
    for (const span of waited) expect(sidings.has(span.row)).toBe(true);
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

describe("the beads that stood still", () => {
  test("are those in one row, in one tone, since they came, and there still at the end", () => {
    const still = g.traces.filter((t) => t.still);
    expect(still.length).toBeGreaterThan(0);
    // Some were there at the start, some were made in the window.
    expect(still.some((t) => t.born !== undefined)).toBe(true);
    for (const t of still) {
      expect(t.spans).toHaveLength(1);
      expect(t.spans[0]!.to).toBe(g.to);
      expect([t.landed, t.closed]).toEqual([undefined, undefined]);
    }
    for (const t of g.traces.filter((t) => !t.still)) {
      const moved = t.spans.length > 1 || t.spans[0]!.to < g.to || t.landed !== undefined || t.closed !== undefined;
      expect(moved, t.bead.id).toBe(true);
    }
  });

  test("take the last lanes of their row, one each, and the row counts them", () => {
    for (const row of g.rows) {
      const spans = g.traces.flatMap((t) => t.spans.map((s) => ({ s, still: t.still === true }))).filter((x) => x.s.row === row.key);
      const still = spans.filter((x) => x.still);
      expect(row.still, row.key).toBe(still.length);
      const busy = row.lanes - row.still;
      expect(new Set(still.map((x) => x.s.lane)).size).toBe(still.length);
      for (const x of still) expect(x.s.lane).toBeGreaterThanOrEqual(busy);
      for (const x of spans.filter((x) => !x.still)) expect(x.s.lane).toBeLessThan(busy);
    }
  });
});
