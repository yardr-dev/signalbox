// The graph of a yard's day, pure: time runs to the right, the stages stand
// one over the other, and every bead is a line through them, as on the
// graphs a railway draws its timetable with. Where a bead stood, its line
// runs level; where it moved on, the line steps to the next stage. Each
// depot has a band of rows of its own, one under the other on the same
// hours, as a depot never runs into another: the row at a band's top is
// where its beads land, its base.
//
// It is read off the same window the replay plays (replay.ts): the yard at
// the window's start, and one step for each event after it. graphview.ts
// draws what this returns.

import { holdStage, isSiding } from "./layout";
import { flowOf, landing, stages, tone, type Tone } from "./plan";
import { opening, step, world, type YardEvent } from "./replay";
import type { Bead, Yard } from "./yard";

// A row of the graph: where a depot's beads land, a stage of it, or a
// siding of it.
export interface Row {
  key: string;
  depot: string;
  label: string;
  kind: "end" | "stage" | "siding";
  // The lines that run in it side by side, at most.
  lanes: number;
  // Of them, the beads that have not moved since they came: they have the
  // last lanes, so a view can fold them into one.
  still: number;
}

// A bead at one stage, in one tone, from a time to a time.
export interface Span {
  row: string;
  lane: number;
  from: number;
  to: number;
  tone: Tone;
}

export interface Trace {
  bead: Bead;
  spans: Span[];
  // Made in the window, landed in it, or closed in it without landing.
  born?: number;
  landed?: number;
  closed?: number;
  // It has stood in one row, in one tone, since it came into the window
  // (at its start, or made in it), and stands there still at its end.
  still?: true;
}

export interface Graph {
  from: number;
  to: number;
  rows: Row[];
  traces: Trace[];
}

// A row's key: its depot's, then what it is. No name has a NUL in it.
export const endOf = (depot: string) => `${depot}\u0000end`;
const stageKey = (depot: string, stage: string) => `${depot}\u0000stage\u0000${stage}`;
const sidingKey = (depot: string, stage: string) => `${depot}\u0000siding\u0000${stage}`;

// The rows of a yard, a band for each depot, each from the top: where its
// beads land, its stages from the last a bead travels to the first, and its
// sidings under them.
export function rows(yard: Yard): Row[] {
  return yard.depots.flatMap(({ name: depot }) => {
    const sidings: string[] = [];
    for (const flow of yard.flows.find((f) => f.depot === depot)?.flows ?? []) {
      flow.stages.forEach((s, k) => {
        if (isSiding(flow, k) && s.terminal !== true && !sidings.includes(s.stage)) sidings.push(s.stage);
      });
    }
    return [
      { key: endOf(depot), depot, label: landing(yard, depot), kind: "end", lanes: 1, still: 0 },
      ...stages(yard, depot)
        .reverse()
        .map((stage): Row => ({ key: stageKey(depot, stage), depot, label: stage, kind: "stage", lanes: 1, still: 0 })),
      ...sidings.map((stage): Row => ({ key: sidingKey(depot, stage), depot, label: stage, kind: "siding", lanes: 1, still: 0 })),
    ];
  });
}

// The row a bead stands in: its stage's, or a siding's when its stage is one
// or it is held.
function rowOf(yard: Yard, bead: Bead): string {
  const flow = flowOf(yard, bead);
  if (flow === undefined) return stageKey(bead.depot, bead.stage);
  const held = bead.hold === true ? holdStage(flow) : undefined;
  if (held !== undefined) return sidingKey(bead.depot, held);
  const k = flow.stages.findIndex((s) => s.stage === bead.stage);
  return k >= 0 && isSiding(flow, k) ? sidingKey(bead.depot, bead.stage) : stageKey(bead.depot, bead.stage);
}

// The graph of a window: the yard, the beads its log names, its events, and
// the time it ends, which is the last event's when none is given.
export function graph(yard: Yard, cast: readonly Bead[], events: readonly YardEvent[], until?: number): Graph {
  const log = { taken_at: yard.taken_at, beads: cast.filter((b) => !yard.beads.some((y) => y.id === b.id)), events: [...events] };
  const w = world(yard, log);
  const times = events.map((e) => Date.parse(e.at));
  const from = times[0] ?? until ?? Date.parse(yard.taken_at);
  const to = Math.max(times.at(-1) ?? from, until ?? from);
  const table = rows(yard);
  const known = new Set(table.map((r) => r.key));

  const traces = new Map<string, Trace>();
  // By bead, the span that is open: where it stands now, and since when.
  const open = new Map<string, { row: string; tone: Tone; from: number }>();
  const close = (id: string, at: number) => {
    const span = open.get(id);
    open.delete(id);
    if (span !== undefined && known.has(span.row) && at >= span.from) traces.get(id)!.spans.push({ row: span.row, lane: 0, from: span.from, to: at, tone: span.tone });
  };
  const stand = (bead: Bead, at: number) => {
    if (!traces.has(bead.id)) traces.set(bead.id, { bead: w.cast.get(bead.id) ?? bead, spans: [] });
    const next = { row: rowOf(yard, bead), tone: tone(yard, flowOf(yard, bead), bead) };
    const now = open.get(bead.id);
    if (now !== undefined && now.row === next.row && now.tone === next.tone) return;
    close(bead.id, at);
    open.set(bead.id, { ...next, from: at });
  };

  let state = opening(yard, log, w);
  for (const bead of state.beads) stand(bead, from);
  events.forEach((event, i) => {
    const after = step(state, event, w);
    if (after === state || event.bead === undefined) return;
    const id = event.bead;
    const at = Math.max(times[i]!, from);
    const was = state.beads.find((b) => b.id === id);
    const is = after.beads.find((b) => b.id === id);
    state = after;
    if (is !== undefined) {
      if (was === undefined && event.kind === "created") {
        stand(is, at);
        traces.get(id)!.born = at;
      } else stand(is, at);
      return;
    }
    if (was === undefined) return;
    close(id, at);
    const trace = traces.get(id);
    if (trace === undefined) return;
    const bead = w.cast.get(id);
    const past = event.kind === "advanced" && bead !== undefined && event.data?.to !== undefined && w.terminal(bead, event.data.to);
    if (past || (event.kind === "closed" && event.data?.reason === "merged")) trace.landed = at;
    else trace.closed = at;
  });
  for (const id of [...open.keys()]) close(id, to);
  for (const t of traces.values()) {
    const only = t.spans.length === 1 ? t.spans[0]! : undefined;
    if (only !== undefined && only.to === to && t.landed === undefined && t.closed === undefined) t.still = true;
  }

  // The lanes: a bead keeps one for as long as it stands in a row, the
  // first that is free when it comes.
  // The beads that stood still take their lanes last: under the others.
  const stays: { row: string; from: number; to: number; spans: Span[]; still: boolean }[] = [];
  for (const trace of traces.values()) {
    for (const span of trace.spans) {
      const last = stays.at(-1);
      if (last !== undefined && last.spans.at(-1) === trace.spans[trace.spans.indexOf(span) - 1] && last.row === span.row && last.to === span.from) {
        last.to = span.to;
        last.spans.push(span);
      } else stays.push({ row: span.row, from: span.from, to: span.to, spans: [span], still: trace.still === true });
    }
  }
  const free = new Map<string, number[]>();
  // By row, how many still beads it has: counted as their lanes are taken.
  const still = new Map<string, number>();
  for (const stay of [...stays].sort((a, b) => Number(a.still) - Number(b.still) || a.from - b.from || a.to - b.to)) {
    const lanes = free.get(stay.row) ?? [];
    free.set(stay.row, lanes);
    // A still bead takes a lane of its own past the others', never one freed.
    let lane = stay.still ? -1 : lanes.findIndex((end) => end <= stay.from);
    if (lane < 0) lane = lanes.length;
    lanes[lane] = Math.max(stay.to, stay.from + 1);
    for (const span of stay.spans) span.lane = lane;
    if (stay.still) still.set(stay.row, (still.get(stay.row) ?? 0) + 1);
  }
  for (const row of table) {
    row.lanes = Math.max(1, free.get(row.key)?.length ?? 1);
    row.still = still.get(row.key) ?? 0;
  }

  return { from, to, rows: table, traces: [...traces.values()].filter((t) => t.spans.length > 0) };
}

// The span of a trace at a time, if it stands anywhere then.
export function spanAt(trace: Trace, at: number): Span | undefined {
  let found: Span | undefined;
  for (const span of trace.spans) {
    if (span.from <= at && at <= span.to) found = span;
  }
  return found;
}

// The steps a time axis is ruled in, in minutes: the first that leaves the
// marks this many apart at least.
const RULES = [5, 10, 15, 30, 60, 120, 180, 360, 720, 1440];
export function rule(span: number, most: number): number {
  const minutes = span / 60000;
  return (RULES.find((m) => minutes / m <= most) ?? RULES.at(-1)!) * 60000;
}
