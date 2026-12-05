// Draws a graph (graph.ts) as SVG: the rows, the hours, every bead's line,
// and the clock as a line down the page with the open beads' chips riding
// it. What the clock has not reached lies under a veil, so the day reads
// as run so far and still to come. A drag across the graph moves the clock:
// the page seeks, and the chips are put where the lines are then. A chip
// changes lanes on a spring (spring.ts), and stands at once for a reader
// who asked for less motion.

import { endOf, graph, rule, spanAt, type Graph, type Row, type Trace } from "./graph";
import { CHIP_H, chipLabel, chipWidth, flowOf, gridStep, said, tone } from "./plan";
import { depotButtons, grid, heldOver, svg } from "./planview";
import { spring, type Sprung } from "./spring";
import type { Clock, How, Page, View } from "./flat";
import type { State, YardEvent } from "./replay";
import type { Bead, Yard } from "./yard";

// The page's pixels: the rows' names stand left of the lines.
const LEFT = 168;
const RIGHT = 84;
const TOP = 46;
const LANE = 22;
const ROW_PAD = 15;
// A band's head, its depot's name, and the room between two bands.
const BAND_HEAD = 30;
const BAND_GAP = 18;
// How far over the graph the strip of the depot's name starts, as on the
// plan: the sheet's own margin.
const OVER = 14;
// A row with this many beads that have not moved since they came folds them
// into one lane, until the reader opens it.
const FOLD_AT = 3;
// A line steps between two rows over this much of the page.
const STEP = 12;
// Pixels a pointer may move and still have clicked.
const SLOP = 4;
// A window that grows (the live page) is drawn again this often.
const AGAIN = 2000;

// An hour of the yard, in the reader's own time.
const HOUR = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" });

// What a screen reader says of a line: whose it is and how it ended.
export function traceLabel(trace: Trace): string {
  const { bead } = trace;
  const head = bead.title === undefined ? bead.id : `${bead.id}, ${bead.title}`;
  if (trace.landed !== undefined) return `${head}, landed ${HOUR.format(trace.landed)}`;
  if (trace.closed !== undefined) return `${head}, closed ${HOUR.format(trace.closed)}`;
  return `${head}, ${bead.stage}`;
}

interface Rider {
  g: SVGGElement;
  bead: Bead;
  trace: Trace | undefined;
  y: Sprung;
  width: number;
  // To be stood in its lane at the next frame, not run there.
  put: boolean;
}

export class GraphView implements View {
  private yard: Yard | undefined;
  private events: readonly YardEvent[] = [];
  private cast: readonly Bead[] = [];
  private model: Graph | undefined;
  private stale = true;
  private built = 0;
  // The time the drawing runs to, and the last the page said.
  private until = 0;
  private clock: Clock | undefined;
  private readonly root = svg("svg", { class: "graph", role: "group", "aria-label": "The yard's day as a graph of its beads through the stages" });
  private readonly still = svg("g");
  private readonly lines = svg("g", { class: "traces" });
  private readonly veil = svg("rect", { class: "veil" });
  private readonly rules = svg("g");
  private readonly hand = svg("g", { class: "hand" });
  private readonly riders = svg("g");
  private readonly chips = new Map<string, Rider>();
  private readonly rowY = new Map<string, number>();
  private readonly byBead = new Map<string, { trace: Trace; g: SVGGElement }>();
  private readonly filter = document.createElement("div");
  private depot: string | undefined;
  // The strip held at the sheet's top: the hours and the clock's plate over
  // all of the graph, and the depot's name once its band is scrolled; the
  // bands' heads by their tops, and the one the strip names.
  private readonly heads = svg("svg", { class: "graph stages", "aria-hidden": "true" });
  private readonly hours = svg("g");
  private readonly plate = svg("g", { class: "hand" });
  private readonly headName = svg("text", { x: 20, y: OVER + 22, class: "band-name" });
  private bands: { depot: string; y: number }[] = [];
  private heading: string | undefined;
  // The rows folded, with their first folded lane, and those the reader
  // opened, by their keys.
  private readonly fold = new Map<string, number>();
  private readonly opened = new Set<string>();
  private width = 0;
  private height = 0;
  // The time the clock's line was last drawn at, and whether a state was
  // shown since: its chips are then to be placed.
  private drawnAt = Number.NaN;
  private fresh = true;

  constructor(private readonly page: Page) {
    this.filter.className = "filter";
    this.root.append(this.still, this.lines, this.veil, this.rules, this.hand, this.riders);
    // The clock's line runs down the graph; its plate, with the time, stands
    // in the strip over it, where the hours are.
    this.hand.append(svg("line", { y1: TOP - 14 }));
    this.plate.append(svg("rect", { y: OVER + 6, height: 20, rx: 4 }), svg("text", { y: OVER + 20 }));
    this.heads.append(this.hours, this.headName, this.plate);
    page.sheet.append(this.filter, this.heads, this.root);
    page.sheet.addEventListener("scroll", () => this.strip(), { passive: true });
    this.scrubbing();
  }

  // A band's head is part of the drawing until the graph is scrolled under
  // the strip: then the strip names the depot of the band it is in.
  private strip() {
    const { over, at } = heldOver(this.page.sheet, this.heads, this.root, this.bands.map((b) => b.y), BAND_HEAD);
    const depot = at === undefined ? undefined : this.bands[at]!.depot;
    this.heads.classList.toggle("over", over);
    if (depot === this.heading) return;
    this.heading = depot;
    this.headName.textContent = depot ?? "";
  }

  // Open a folded row, or fold an open one.
  private toggle(row: string) {
    if (!this.opened.delete(row)) this.opened.add(row);
    this.stale = true;
    for (const r of this.chips.values()) r.put = true;
  }

  // The button that opens or folds a row's still beads.
  private folder(row: Row, x: number, y: number, open: boolean): SVGGElement {
    const label = `${row.still} unmoved · ${open ? "fold" : "show"}`;
    const g = svg("g", { class: "fold", tabindex: 0, role: "button", "aria-expanded": String(open), "aria-label": `${row.still} beads unmoved in ${row.label} since they came: ${open ? "fold them" : "show them"}` });
    const w = label.length * 7.25 + 16;
    g.append(svg("rect", { x, y: y - 10, width: w, height: 20, rx: 4 }), svg("text", { x: x + 8, y: y + 4.5 }, label));
    g.addEventListener("click", () => this.toggle(row.key));
    g.addEventListener("keydown", (e) => {
      if (e.key !== "Enter" && e.key !== " ") return;
      e.preventDefault();
      this.toggle(row.key);
    });
    return g;
  }

  lay(yard: Yard) {
    this.yard = yard;
    this.stale = true;
    // A snapshot can drop the depot the reader picked: then show them all.
    if (this.depot !== undefined && !yard.depots.some((d) => d.name === this.depot)) this.depot = undefined;
    this.filter.replaceChildren(
      ...depotButtons(yard, this.depot, (depot) => {
        this.depot = depot;
        this.stale = true;
        for (const r of this.chips.values()) r.put = true;
      }),
    );
  }

  log(events: readonly YardEvent[], beads: readonly Bead[]) {
    this.events = events;
    this.cast = beads;
    this.stale = true;
  }

  private x(at: number): number {
    const g = this.model!;
    return LEFT + ((at - g.from) / Math.max(g.to - g.from, 1)) * (this.width - LEFT - RIGHT);
  }

  private time(x: number): number {
    const g = this.model!;
    return g.from + ((x - LEFT) / (this.width - LEFT - RIGHT)) * (g.to - g.from);
  }

  private y(row: string, lane: number): number {
    return (this.rowY.get(row) ?? 0) + ROW_PAD + Math.min(lane, this.fold.get(row) ?? lane) * LANE + LANE / 2;
  }

  // A drag across the graph moves the clock; a click on a line opens its
  // bead, and one beside every line puts the clock there.
  private scrubbing() {
    let down: { x: number; y: number; moved: boolean } | undefined;
    const seek = (e: PointerEvent) => {
      if (!this.model || !this.clock) return;
      const box = this.root.getBoundingClientRect();
      this.page.seek(Math.min(this.model.to, Math.max(this.model.from, this.time(e.clientX - box.left))));
    };
    this.root.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || (e.target as Element).closest(".chip, .fold") !== null) return;
      down = { x: e.clientX, y: e.clientY, moved: false };
      this.root.setPointerCapture(e.pointerId);
    });
    this.root.addEventListener("pointermove", (e) => {
      if (!down) return;
      if (!down.moved && Math.hypot(e.clientX - down.x, e.clientY - down.y) <= SLOP) return;
      down.moved = true;
      this.root.classList.add("scrubbing");
      this.page.tip(undefined);
      seek(e);
    });
    const up = (e: PointerEvent) => {
      const was = down;
      down = undefined;
      this.root.classList.remove("scrubbing");
      if (!was || was.moved) return;
      // The pointer is the root's while it is down: what lies under it says
      // whose line was meant.
      const hit = document.elementFromPoint(e.clientX, e.clientY)?.closest<SVGGElement>(".trace");
      const found = hit?.dataset.bead === undefined ? undefined : this.byBead.get(hit.dataset.bead);
      if (found) this.page.open(this.standing(found.trace));
      else seek(e);
    };
    this.root.addEventListener("pointerup", up);
    this.root.addEventListener("pointercancel", () => {
      down = undefined;
      this.root.classList.remove("scrubbing");
    });
  }

  // A trace's bead as it stands at the clock, where a chip has it.
  private standing(trace: Trace): Bead {
    return this.chips.get(trace.bead.id)?.bead ?? trace.bead;
  }

  private build() {
    if (!this.yard) return;
    this.stale = false;
    this.built = performance.now();
    const g = graph(this.yard, this.cast, this.events, this.until === 0 ? undefined : this.until);
    this.model = g;
    this.width = Math.max(this.page.sheet.clientWidth, 640);

    let y = TOP;
    this.rowY.clear();
    this.fold.clear();
    this.bands = [];
    const out: SVGElement[] = [];
    const folders: SVGElement[] = [];
    // The depot picked, or every depot: a band each, under its name.
    const shown = g.rows.filter((r) => this.depot === undefined || r.depot === this.depot);
    shown.forEach((row: Row, i) => {
      const before = shown[i - 1];
      if (before === undefined || before.depot !== row.depot) {
        if (before !== undefined) y += BAND_GAP;
        this.bands.push({ depot: row.depot, y });
        out.push(svg("text", { x: 20, y: y + 20, class: "band-name" }, row.depot));
        y += BAND_HEAD;
      } else if (row.kind === "siding" && before.kind !== "siding") y += 10;
      this.rowY.set(row.key, y);
      // Many beads that have not moved since they came: one lane for them all.
      const busy = row.lanes - row.still;
      const folds = row.still >= FOLD_AT;
      const folded = folds && !this.opened.has(row.key);
      if (folded) this.fold.set(row.key, busy);
      const h = 2 * ROW_PAD + (folded ? busy + 1 : row.lanes) * LANE;
      const mid = y + h / 2;
      if (folded) {
        const ly = y + ROW_PAD + busy * LANE + LANE / 2;
        const button = this.folder(row, LEFT, ly, false);
        folders.push(button);
        // Their dotted line, from the first of them to come, past the button.
        const w = Number(button.firstElementChild!.getAttribute("width"));
        const first = Math.min(...g.traces.filter((t) => t.still && t.spans[0]!.row === row.key).map((t) => t.spans[0]!.from));
        out.push(svg("line", { x1: Math.max(LEFT + w + 8, this.x(first)), y1: ly, x2: this.x(g.to), y2: ly, class: "fold-way" }));
      } else if (folds) folders.push(this.folder(row, 20, mid + (row.kind === "siding" ? 38 : 22), true));
      if (row.kind === "siding") out.push(svg("rect", { x: 0, y: y + 1, width: this.width, height: h - 1, class: "siding-band" }), svg("rect", { x: 0, y: y + 1, width: 3, height: h - 1, class: "siding-edge" }));
      out.push(svg("line", { x1: 0, y1: y, x2: this.width, y2: y, class: "row-rule" }));
      out.push(svg("text", { x: 20, y: mid + 4.5, class: `row-name ${row.kind}` }, row.label));
      if (row.kind === "siding") out.push(svg("text", { x: 20, y: mid + 22, class: "row-note" }, "siding · waits on you"));
      if (row.kind === "end") {
        const d = `M${LEFT - 30},${mid} L${this.width - 20},${mid}`;
        const rail = svg("g", { class: "rail" });
        rail.append(svg("path", { d, class: "outer" }), svg("path", { d, class: "inner" }));
        out.push(rail);
      }
      y += h;
    });
    out.push(svg("line", { x1: 0, y1: y, x2: this.width, y2: y, class: "row-rule" }));
    this.height = y + 8;
    this.heads.setAttribute("width", String(this.width));
    this.heads.setAttribute("height", String(OVER + BAND_HEAD + 4));
    this.heads.setAttribute("viewBox", `0 0 ${this.width} ${OVER + BAND_HEAD + 4}`);
    this.heading = undefined;
    this.headName.textContent = "";
    this.root.setAttribute("width", String(this.width));
    this.root.setAttribute("height", String(this.height));
    this.root.setAttribute("viewBox", `0 0 ${this.width} ${this.height}`);
    this.still.replaceChildren(...out);

    // The hours, over the veil: they are of the whole day.
    const ruled: SVGElement[] = [];
    const named: SVGElement[] = [];
    const every = rule(g.to - g.from, Math.max(2, Math.floor((this.width - LEFT - RIGHT) / 110)));
    // From the first mark of the reader's own clock in the window.
    const zone = new Date(g.from).getTimezoneOffset() * 60000;
    const mark = Math.ceil((g.from - zone) / every) * every + zone;
    // The grid under it all: a line on every hour mark, and between two the
    // fewest equal steps that keep it fine. The rows have rules of their own.
    if (g.to > g.from) this.still.prepend(...grid({ x: 0, y: 0, width: this.width, height: this.height }, gridStep(this.x(mark + every) - this.x(mark)), this.x(mark)));
    for (let t = mark; t <= g.to; t += every) {
      const x = Math.round(this.x(t));
      ruled.push(svg("line", { x1: x, y1: TOP - 8, x2: x, y2: this.height - 8, class: "hour" }));
      named.push(svg("text", { x, y: OVER + 22, class: "hour-name" }, HOUR.format(t)));
    }
    // The hours' names, in the strip: they stay over the graph when it scrolls.
    this.hours.replaceChildren(...named);
    // The folds' buttons, over the veil: they open a row at any time.
    this.rules.replaceChildren(...ruled, ...folders);

    this.byBead.clear();
    this.lines.replaceChildren(
      ...g.traces.filter((t) => this.rowY.has(endOf(t.bead.depot)) && !(t.still && this.fold.has(t.spans[0]!.row))).map((trace) => {
        const endY = this.y(endOf(trace.bead.depot), 0);
        // A line is a button too: a closed bead has no chip, so its line is
        // the only way to its card.
        const group = svg("g", { class: "trace", tabindex: 0, role: "button", "aria-label": traceLabel(trace) });
        group.dataset.bead = trace.bead.id;
        // One way through every span, level and then a step to the next.
        let d = "";
        let at = { x: 0, y: 0 };
        const tones: SVGElement[] = [];
        trace.spans.forEach((span, i) => {
          const x0 = this.x(span.from);
          const x1 = this.x(span.to);
          const sy = this.y(span.row, span.lane);
          if (i === 0) d += `M${x0.toFixed(1)},${sy}`;
          else if (sy !== at.y) d += ` C${(at.x + STEP / 2).toFixed(1)},${at.y} ${(at.x + STEP / 2).toFixed(1)},${sy} ${(at.x + STEP).toFixed(1)},${sy}`;
          const start = i === 0 || sy === at.y ? x0 : Math.min(at.x + STEP, Math.max(x1, at.x + STEP));
          const end = Math.max(x1, start);
          d += ` L${end.toFixed(1)},${sy}`;
          if (span.tone !== "stand" && end - start > 0.5) tones.push(svg("path", { d: `M${start.toFixed(1)},${sy} L${end.toFixed(1)},${sy}`, class: `tone ${span.tone}` }));
          at = { x: end, y: sy };
        });
        const marks: SVGElement[] = [];
        if (trace.landed !== undefined) {
          d += ` C${(at.x + STEP / 2).toFixed(1)},${at.y} ${(at.x + STEP / 2).toFixed(1)},${endY} ${(at.x + STEP).toFixed(1)},${endY}`;
          marks.push(svg("circle", { cx: (at.x + STEP).toFixed(1), cy: endY, r: 4, class: "landed" }));
        } else if (trace.closed !== undefined) {
          marks.push(svg("circle", { cx: at.x.toFixed(1), cy: at.y, r: 3, class: "closed" }));
        }
        const first = trace.spans[0]!;
        if (trace.born !== undefined) marks.push(svg("circle", { cx: this.x(first.from).toFixed(1), cy: this.y(first.row, first.lane), r: 2.5, class: "born" }));
        group.append(svg("path", { d, class: "hit" }), svg("path", { d, class: "way" }), ...tones, ...marks);
        group.addEventListener("pointerenter", (e) => this.pick(trace.bead.id, e));
        group.addEventListener("pointermove", (e) => this.pick(trace.bead.id, e));
        group.addEventListener("pointerleave", () => this.pick(undefined));
        group.addEventListener("focus", () => this.pick(trace.bead.id));
        group.addEventListener("blur", () => this.pick(undefined));
        group.addEventListener("keydown", (e) => {
          if (e.key !== "Enter" && e.key !== " ") return;
          e.preventDefault();
          this.page.open(this.standing(trace));
        });
        this.byBead.set(trace.bead.id, { trace, g: group });
        return group;
      }),
    );
    for (const r of this.chips.values()) r.trace = this.byBead.get(r.bead.id)?.trace;
    if (this.picked !== undefined) this.byBead.get(this.picked)?.g.classList.add("on");
    this.drawnAt = Number.NaN;
    this.strip();
    if (this.events.length === 0) this.rules.append(svg("text", { x: LEFT, y: TOP + 60, class: "row-note" }, "The graph needs the yard's events: a snapshot with its events.json, or the live page."));
  }

  // The line under the pointer stands out, and the tip says whose it is.
  private picked: string | undefined;
  private pick(id: string | undefined, e?: PointerEvent) {
    if (this.root.classList.contains("scrubbing")) return;
    if (id !== this.picked) {
      if (this.picked !== undefined) this.byBead.get(this.picked)?.g.classList.remove("on");
      this.picked = id;
      this.root.classList.toggle("picking", id !== undefined);
      if (id !== undefined) this.byBead.get(id)?.g.classList.add("on");
    }
    const found = id === undefined ? undefined : this.byBead.get(id);
    this.page.tip(found ? this.says(found.trace) : undefined, e);
  }

  // What the tip says of a line: its bead as it stands at the clock, or,
  // when it is not in the yard then, when it landed, closed or is made.
  private says(trace: Trace): string | undefined {
    if (!this.yard) return undefined;
    const rider = this.chips.get(trace.bead.id);
    if (rider) return said(this.yard, rider.bead);
    const { bead } = trace;
    const head = bead.title === undefined ? bead.id : `${bead.id} · ${bead.title}`;
    const hour = (at: number) => HOUR.format(at);
    const at = this.clock?.at ?? Infinity;
    const first = trace.spans[0]!.from;
    if (at < first) return `${head}\n${trace.born !== undefined ? "made" : "first seen"} ${hour(first)}`;
    if (trace.landed !== undefined) return `${head}\nlanded ${hour(trace.landed)}`;
    if (trace.closed !== undefined) return `${head}\nclosed ${hour(trace.closed)}`;
    return head;
  }

  private chip(bead: Bead): Rider {
    const label = chipLabel(bead);
    const width = chipWidth(label);
    const g = svg("g", { class: "chip", tabindex: 0, role: "button" });
    g.dataset.bead = bead.id;
    const inner = svg("g", { class: "in" });
    const h = CHIP_H - 4;
    inner.append(svg("rect", { x: -width / 2, y: -h / 2, width, height: h, rx: 4 }), svg("text", { x: 0, y: 4.5 }, label), svg("circle", { cx: width / 2 - 1, cy: -h / 2 + 1, r: 3.5, class: "led" }));
    g.append(inner);
    const rider: Rider = { g, bead, trace: this.byBead.get(bead.id)?.trace, y: spring(0), width, put: true };
    const tell = (e: PointerEvent) => this.pick(rider.bead.id, e);
    g.addEventListener("pointerenter", tell);
    g.addEventListener("pointermove", tell);
    g.addEventListener("pointerleave", () => this.pick(undefined));
    g.addEventListener("click", () => this.page.open(rider.bead));
    g.addEventListener("keydown", (e) => {
      if (e.key !== "Enter" && e.key !== " ") return;
      e.preventDefault();
      this.page.open(rider.bead);
    });
    return rider;
  }

  // Where a chip belongs across the page at a time: its line's lane.
  private lane(r: Rider, at: number): number | undefined {
    // A chip of a depot not shown has no line here, and stands nowhere.
    // Nor does one folded with the other still beads of its row.
    const span = r.trace && spanAt(r.trace, at);
    if (span === undefined || !this.rowY.has(span.row) || (r.trace!.still && this.fold.has(span.row))) return undefined;
    return this.y(span.row, span.lane);
  }

  show(state: State, how: How) {
    if (!this.yard) return;
    if (this.stale || this.width !== Math.max(this.page.sheet.clientWidth, 640)) this.build();
    const moving = how.tween && !this.page.calm();
    const seen = new Set<string>();
    for (const bead of state.beads) {
      seen.add(bead.id);
      let r = this.chips.get(bead.id);
      const fresh = r === undefined;
      if (!r) {
        r = this.chip(bead);
        this.chips.set(bead.id, r);
        this.riders.append(r.g);
        if (moving) {
          r.g.classList.add("fresh");
          const g = r.g;
          requestAnimationFrame(() => requestAnimationFrame(() => g.classList.remove("fresh")));
        }
      }
      r.bead = bead;
      r.g.setAttribute("class", `chip ${tone(this.yard, flowOf(this.yard, bead), bead)}${r.g.classList.contains("fresh") ? " fresh" : ""}`);
      r.g.setAttribute("aria-label", `${bead.id}${bead.title === undefined ? "" : `, ${bead.title}`}, ${bead.stage}`);
      if (!moving || fresh) r.put = true;
    }
    for (const [id, r] of this.chips) {
      if (seen.has(id)) continue;
      this.chips.delete(id);
      if (!moving) r.g.remove();
      else {
        r.g.classList.add("gone");
        r.g.style.pointerEvents = "none";
        setTimeout(() => r.g.remove(), 220);
      }
    }
    this.fresh = true;
  }

  frame(dt: number, clock: Clock | undefined) {
    this.clock = clock;
    if (!this.yard) return;
    // A window that grows is drawn again now and then, to its new end.
    if (clock && clock.to > this.until && (this.until === 0 || performance.now() - this.built > AGAIN)) {
      this.until = clock.to;
      this.stale = true;
    }
    if (this.stale) this.build();
    const g = this.model;
    if (!g) return;
    const at = clock ? Math.min(clock.at, g.to) : g.to;
    const x = this.x(at);
    // The clock stands, and so does every chip: nothing to draw.
    const stood = at === this.drawnAt && !this.fresh;
    if (stood && [...this.chips.values()].every((r) => !r.put && r.y.rest)) return;
    this.drawnAt = at;
    this.fresh = false;
    if (!stood) {
      this.veil.setAttribute("x", x.toFixed(1));
      this.veil.setAttribute("y", String(TOP - 8));
      this.veil.setAttribute("width", Math.max(0, this.width - x).toFixed(1));
      this.veil.setAttribute("height", String(Math.max(0, this.height - TOP)));
      this.hand.style.display = this.plate.style.display = clock ? "" : "none";
      if (clock) {
        const label = HOUR.format(at);
        const line = this.hand.firstElementChild as SVGLineElement;
        const [plate, text] = [...this.plate.children] as [SVGRectElement, SVGTextElement];
        this.hand.setAttribute("transform", `translate(${x.toFixed(1)},0)`);
        this.plate.setAttribute("transform", `translate(${x.toFixed(1)},0)`);
        line.setAttribute("y2", String(this.height - 8));
        if (text.textContent !== label) text.textContent = label;
        const w = label.length * 7.25 + 14;
        plate.setAttribute("x", String(-w / 2));
        plate.setAttribute("width", String(w));
      }
    }
    // The chips ride the clock, right of it while there is room.
    const flip = x > this.width - RIGHT + 8;
    for (const r of this.chips.values()) {
      const y = this.lane(r, at);
      if (y === undefined) {
        r.g.style.display = "none";
        continue;
      }
      r.g.style.display = "";
      r.y.to = y;
      if (r.put) {
        r.put = false;
        r.y.at = y;
        r.y.v = 0;
      } else r.y.step(dt);
      const cx = flip ? x - 8 - r.width / 2 : x + 8 + r.width / 2;
      r.g.setAttribute("transform", `translate(${cx.toFixed(1)},${r.y.at.toFixed(1)})`);
    }
  }
}
