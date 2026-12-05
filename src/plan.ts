// The plan: a yard as a drawing of its tracks, pure. One line for each flow
// of each depot, left to right in the order a bead travels it; a band for
// each depot, one under the other, with a column for each of its own stages,
// the same for every line of it, so a stage reads down the band; the lines
// of a depot run together where they land, at its base. A depot never runs
// into another, so no column is another depot's. A stage only a person moves
// a bead on from is a siding under its line, and a held bead stands there
// too. A bead is a chip on its line at its stage, the first to come the
// furthest along.
//
// Everything here is read off the yard: a band's columns from its depot's
// flows, a
// siding by layout.ts's rule, a line's end from its flow's terminal stage.
// planview.ts draws what this returns, and moves the chips between two of
// them.

import { faulted, flowIndex, holdStage, isSiding, shedGroups, travelOrder } from "./layout";
import type { Bead, Flow, Yard } from "./yard";

// The page's pixels. The first column stands this far in, with room for the
// chips that queue at a line's start; the last this far from the right edge.
// A band's first line stands TOP under the band's top, its stages' names
// HEAD high over it.
export const LEFT = 262;
export const RIGHT = 96;
export const TOP = 78;
export const HEAD = 34;
// Between columns, at least: a narrower page scrolls sideways.
export const COLUMN_MIN = 128;
// Between a depot's lines, and the more a line with a siding takes.
export const LINE_PITCH = 84;
export const SIDING_DROP = 42;
// Between one band's last line and the next band's top.
export const BAND_FOOT = 44;
export const DEPOT_GAP = 30;
// A siding leaves its line this far past the column before it, and its stub
// is this long.
export const SIDING_LEAD = 26;
export const SIDING_RUN = 64;
export const SIDING_STUB = 164;
// A chip: its height, a letter's width in the drawing's type, and the room
// either side of its text, and between two chips.
export const CHIP_H = 22;
export const CHIP_LETTER = 7.25;
export const CHIP_PAD = 9;
export const CHIP_GAP = 5;
// A letter of the svg's 13px monospace text, rounded up.
export const WAITS_LETTER = 8;
// Where the lines of a depot curve together, before the last column.
export const JOIN_RUN = 44;
// The gap before the last column, in gaps between two others: whole, so
// the last column stands on the grid too.
export const LAST_GAP = 2;
// The grid behind a drawing: a step no wider than this, that divides the
// gap between two columns (or two hours) into equal parts, so every column
// stands on a line of it. Down the plan its step is SIDING_DROP, which a
// line's pitch is two of: every rail and siding stands on a line of it too.
export const GRID_MAX = 64;

// What a chip says of its bead: a session at work on it, waiting on a
// person, held, something wrong, or standing in its queue.
export type Tone = "work" | "wait" | "held" | "fault" | "stand";

// A stage's signal: clear while a session is at work there, stop when a bead
// there has a fault, else dark. A stage people work has none.
export type Lamp = "clear" | "stop" | "dark";

export interface Column {
  // The stage's name; the last column is where the depot's lines land.
  stage: string;
  x: number;
  end: boolean;
}

export interface Station {
  stage: string;
  x: number;
  y: number;
  lamp?: Lamp;
}

export interface Siding {
  stage: string;
  // Where it leaves its line, and its stub: from x to x + SIDING_STUB at y.
  from: number;
  x: number;
  y: number;
  // Who its beads wait on: the members of the stage's group, else the group.
  waits: string;
  occupied: boolean;
}

export interface Line {
  key: string;
  depot: string;
  flow: string;
  // What is written over its start.
  label: string;
  y: number;
  from: number;
  to: number;
  // The line of its depot it runs into before the last column, by its y;
  // the depot's first line runs on to the end.
  joins?: number;
  // Where a bead that lands leaves the drawing.
  end: { x: number; y: number };
  // What it ends at, where that is not the last column: a flow that ends
  // at another stage than its depot's first one stops short, at a buffer.
  terminus?: string;
  stations: Station[];
  sidings: Siding[];
}

export interface Chip {
  bead: Bead;
  // The bead's id, without its depot's name where it starts with it: the
  // line says the depot.
  label: string;
  line: string;
  x: number;
  y: number;
  width: number;
  tone: Tone;
}

// The beads of one place that have no room there: "+3".
export interface More {
  key: string;
  x: number;
  y: number;
  count: number;
}

// A depot's part of the plan: its name, its columns, and from where to
// where down the page it lies.
export interface Band {
  depot: string;
  y: number;
  height: number;
  columns: Column[];
  // The gap between two of its columns.
  pitch: number;
}

export interface Plan {
  width: number;
  height: number;
  bands: Band[];
  lines: Line[];
  chips: Chip[];
  more: More[];
}

// The stages of a depot in one order, for its columns, or of the whole yard
// without one: each flow's in the order a bead travels them, a stage a flow
// adds standing after the one before it there. Sidings and the stages a
// flow ends at are no column.
export function stages(yard: Yard, depot?: string): string[] {
  const out: string[] = [];
  for (const { flows } of yard.flows.filter((f) => depot === undefined || f.depot === depot)) {
    for (const flow of flows) {
      let before = -1;
      for (const stage of running(flow)) {
        const at = out.indexOf(stage);
        if (at >= 0) before = Math.max(before, at);
        else out.splice(++before, 0, stage);
      }
    }
  }
  return out;
}

// A flow's stages on its line: travelled in order, no siding, no end.
export function running(flow: Flow): string[] {
  const k = new Map(flow.stages.map((s, i) => [s.stage, i]));
  return travelOrder(flow).filter((name) => flow.stages[k.get(name)!]!.terminal !== true && !isSiding(flow, k.get(name)!));
}

// What a depot's last column is called, or the yard's without one: the
// base where its depots share one, else what a flow ends at where the flows
// agree, else "landed".
export function landing(yard: Yard, depot?: string): string {
  const depots = yard.depots.filter((d) => depot === undefined || d.name === depot);
  const bases = new Set(depots.map((d) => d.base).filter((b): b is string => b !== undefined));
  if (bases.size === 1 && depots.every((d) => d.base !== undefined)) return [...bases][0]!;
  const flows = yard.flows.filter((f) => depot === undefined || f.depot === depot);
  const ends = new Set(flows.flatMap((d) => d.flows.flatMap((f) => f.stages.filter((s) => s.terminal === true).map((s) => s.stage))));
  return ends.size === 1 ? [...ends][0]! : "landed";
}

// The grid's step for a gap: the gap itself where it is no wider than the
// most, else the gap in as few equal parts as bring it under the most.
export function gridStep(gap: number, most = GRID_MAX): number {
  return gap / Math.max(1, Math.ceil(gap / most));
}

// A chip's label and width.
export function chipLabel(bead: Bead): string {
  const prefix = `${bead.depot}-`;
  return bead.id.startsWith(prefix) && bead.id.length > prefix.length ? bead.id.slice(prefix.length) : bead.id;
}

export function chipWidth(label: string): number {
  return Math.round(label.length * CHIP_LETTER + 2 * CHIP_PAD);
}

// Whether a group is people: a session of theirs is no machine at work.
function people(yard: Yard, group: string | undefined): boolean {
  return group !== undefined && yard.groups.find((g) => g.name === group)?.runner === "manual";
}

export function tone(yard: Yard, flow: Flow | undefined, bead: Bead): Tone {
  if (bead.hold === true) return "held";
  if (bead.fault !== undefined) return "fault";
  const k = flow?.stages.findIndex((s) => s.stage === bead.stage) ?? -1;
  if (flow !== undefined && k >= 0 && isSiding(flow, k)) return "wait";
  if (bead.working === true && !people(yard, bead.group ?? flow?.stages[k]?.group)) return "work";
  return "stand";
}

// Oldest at its stage first: it stands the furthest along.
function bySince(a: Bead, b: Bead): number {
  const [x, y] = [a.moved_at ?? a.created_at, b.moved_at ?? b.created_at];
  return x < y ? -1 : x > y ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

// A stretch along a line, from where to where; two meet where they share
// some of it, and touching is not sharing.
type Span = readonly [from: number, to: number];

function meet(a: Span, b: Span): boolean {
  return a[0] < b[1] && b[0] < a[1];
}

// The plan of a yard on a page this wide, with these beads on it, or of one
// depot of it. Each band is as wide as the page, or as its own columns need
// where that is wider; the plan is as wide as its widest band.
export function plan(yard: Yard, beads: readonly Bead[], width: number, only?: string): Plan {
  const bands: Band[] = [];
  const lines: Line[] = [];
  const chips: Chip[] = [];
  const more: More[] = [];
  let y = 0;

  for (const depot of yard.depots.filter((d) => only === undefined || d.name === only)) {
    const names = stages(yard, depot.name);
    const wide = Math.max(width, LEFT + RIGHT + names.length * COLUMN_MIN);
    // The last gap is the widest: the lines of a depot curve together in it.
    const pitch = (wide - LEFT - RIGHT) / (names.length + LAST_GAP - 1);
    const columns: Column[] = [...names.map((stage, i) => ({ stage, x: Math.round(LEFT + i * pitch), end: false })), { stage: landing(yard, depot.name), x: Math.round(wide - RIGHT), end: true }];
    const xOf = new Map(columns.filter((c) => !c.end).map((c) => [c.stage, c.x]));
    const endX = columns.at(-1)!.x;
    const joinX = (columns.at(-2)?.x ?? LEFT) + JOIN_RUN;
    const top = y;
    y += TOP;
    const flows = yard.flows.find((f) => f.depot === depot.name)?.flows ?? [];
    const here = beads.filter((b) => b.depot === depot.name);
    // The depot's first line that lands: where it is, and at which stage.
    let first: { y: number; at: string } | undefined;
    flows.forEach((flow, f) => {
      const on = running(flow);
      const k = new Map(flow.stages.map((s, i) => [s.stage, i]));
      const order = travelOrder(flow);
      const mine = here.filter((b) => flowIndex(flows, b.type) === f);
      const held = holdStage(flow);
      // Where a bead stands: its stage, or the siding when it is held.
      const at = (b: Bead) => (b.hold === true && held !== undefined ? held : b.stage);
      const group = (stage: string) => flow.stages[k.get(stage)!]?.group ?? shedGroups(yard, depot.name, flow, stage)[0];

      const xs = on.map((s) => xOf.get(s)!);
      const from = on.length > 0 && xs[0]! > LEFT ? xs[0]! - pitch / 2 : 20;
      const ends = flow.stages.filter((s) => s.terminal === true).map((s) => s.stage);
      // It runs to the last column when it is the depot's first to land, and
      // into that line when it ends at the same stage; else it stops short.
      const lands = ends.length > 0 && (first === undefined || ends.includes(first.at));
      const joins = lands && first !== undefined ? first.y : undefined;
      const to = lands ? (joins === undefined ? wide - 20 : joinX) : (xs.at(-1) ?? from) + pitch * 0.7;
      const end = lands ? { x: endX, y: joins ?? y } : { x: to, y };
      const terminus = lands ? undefined : ends[0];

      const stations: Station[] = on.map((stage, i) => {
        const there = mine.filter((b) => at(b) === stage);
        const machine = !people(yard, group(stage)) && group(stage) !== undefined;
        const lamp: Lamp | undefined = !machine ? undefined : there.some((b) => b.fault !== undefined) ? "stop" : there.some((b) => tone(yard, flow, b) === "work") ? "clear" : "dark";
        return { stage, x: xs[i]!, y, ...(lamp !== undefined ? { lamp } : {}) };
      });

      // A siding hangs under its line, past the stage before it on the way, on
      // the first row down where no siding placed before it is in its way: one
      // in that row that covers any of its span, from where it leaves to where
      // its stub or its words end; one in the row above whose words lie over its
      // stub; one in the row below whose stub lies under its words. A chip
      // stands on a stub and reaches up into the words in the row above.
      const sidings: Siding[] = [];
      const spans: { row: number; start: number; end: number; stub: Span; lettering: Span }[] = [];
      for (const stage of order) {
        const i = k.get(stage)!;
        if (!isSiding(flow, i) || flow.stages[i]!.terminal === true) continue;
        const before = order.slice(0, order.indexOf(stage)).reverse().find((s) => xOf.has(s) && on.includes(s));
        const leaves = (before !== undefined ? xOf.get(before)! : from) + SIDING_LEAD;
        const g = group(stage);
        const members = yard.groups.find((x) => x.name === g)?.members ?? [];
        const waits = members.length > 0 ? members.join(", ") : (g ?? "a person");
        // The words planview.ts writes under it, 8 in from its stub's start:
        // the form for a bead that waits there, which is the longer of the two,
        // so a siding keeps its row as beads come and go.
        const words = `${stage} · waits on ${waits === "a person" ? "you" : waits}`;
        const x = leaves + SIDING_RUN;
        const wordsEnd = x + 8 + WAITS_LETTER * words.length;
        const end = Math.max(x + SIDING_STUB, wordsEnd);
        const stub: Span = [x, x + SIDING_STUB];
        const lettering: Span = [x + 8, wordsEnd];
        let row = 1;
        while (spans.some((s) => (s.row === row && s.start < end && leaves < s.end) || (s.row === row - 1 && meet(s.lettering, stub)) || (s.row === row + 1 && meet(lettering, s.stub)))) row++;
        spans.push({ row, start: leaves, end, stub, lettering });
        sidings.push({ stage, from: leaves, x, y: y + SIDING_DROP * row, waits, occupied: mine.some((b) => at(b) === stage) });
      }

      const label = f === 0 ? `depot · ${depot.name}` : `${depot.name} · ${flow.name}`;
      lines.push({ key: `${depot.name}/${flow.name}`, depot: depot.name, flow: flow.name, label, y, from, to, ...(joins !== undefined ? { joins } : {}), end, ...(terminus !== undefined ? { terminus } : {}), stations, sidings });

      // The chips of a place, from its front back along the rail, while
      // there is room; what has none is a count behind the last.
      const stand = (key: string, front: number, back: number, cy: number, there: Bead[]) => {
        let right = front;
        const sorted = [...there].sort(bySince);
        for (let n = 0; n < sorted.length; n++) {
          const bead = sorted[n]!;
          const label = chipLabel(bead);
          const w = chipWidth(label);
          const rest = sorted.length - n;
          // The last chip may take the room a count would need.
          const need = rest > 1 ? w + CHIP_GAP + 34 : w;
          if (right - need < back && n > 0) {
            more.push({ key, x: right - 17, y: cy, count: rest });
            return;
          }
          chips.push({ bead, label, line: `${depot.name}/${flow.name}`, x: right - w / 2, y: cy, width: w, tone: tone(yard, flow, bead) });
          right -= w + CHIP_GAP;
        }
      };
      stations.forEach((s, i) => {
        const back = i === 0 ? from + 4 : stations[i - 1]!.x + 46;
        stand(`${depot.name}/${flow.name}/${s.stage}`, s.x + 36, back, y, mine.filter((b) => at(b) === s.stage));
      });
      for (const s of sidings) stand(`${depot.name}/${flow.name}/${s.stage}`, s.x + SIDING_STUB - 6, s.x + 4, s.y, mine.filter((b) => at(b) === s.stage));

      first ??= lands ? { y, at: ends[0]! } : undefined;
      y += LINE_PITCH + SIDING_DROP * Math.max(0, ...sidings.map((s) => Math.round((s.y - y) / SIDING_DROP)));
    });
    // The band ends under its last line's platforms, or its sidings' words.
    if (flows.length > 0) y += BAND_FOOT - LINE_PITCH;
    bands.push({ depot: depot.name, y: top, height: y - top, columns, pitch });
    y += DEPOT_GAP;
  }

  const full = Math.max(width, ...bands.map((b) => b.columns.at(-1)!.x + RIGHT));
  return { width: full, height: Math.max(0, y - DEPOT_GAP) + 8, bands, lines, chips, more };
}

// The flow a bead travels in its depot.
export function flowOf(yard: Yard, bead: Bead): Flow | undefined {
  const flows = yard.flows.find((f) => f.depot === bead.depot)?.flows ?? [];
  return flows[flowIndex(flows, bead.type)];
}

// How many beads there are of each tone: what the page's head counts.
export function tally(yard: Yard, beads: readonly Bead[]): Record<Tone, number> {
  const counts: Record<Tone, number> = { work: 0, wait: 0, held: 0, fault: 0, stand: 0 };
  for (const bead of beads) counts[tone(yard, flowOf(yard, bead), bead)]++;
  return counts;
}

// A tone in words, as the tip says it.
export const TONES: Record<Tone, string> = {
  work: "a session at work",
  wait: "waits on you",
  held: "held",
  fault: "stopped",
  stand: "standing",
};

// What the tip says of a bead: its id and title, then where it stands and
// how.
export function said(yard: Yard, bead: Bead): string {
  const t = tone(yard, flowOf(yard, bead), bead);
  const how = t === "fault" && bead.fault !== undefined ? faulted(bead.fault) : TONES[t];
  const head = bead.title === undefined ? bead.id : `${bead.id} · ${bead.title}`;
  return `${head}\n${[bead.stage, bead.group, how].filter((x) => x !== undefined).join(" · ")}`;
}
