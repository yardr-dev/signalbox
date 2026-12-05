// Draws a plan (plan.ts) as SVG, and moves its chips from one to the next.
// What stands still is drawn once for a yard and a width: a band for each
// depot with its stages' names and columns, the lines with their sleepers,
// platforms and signals, the sidings. A chip is kept by its bead and runs
// to where the next plan has it on two springs,
// one along and one across: a new place only changes where they pull to, so
// a chip that is sent on mid-run turns from where it is, at any speed of the
// replay. A reader who asked for less motion sees a chip in its new place.

import { CHIP_H, HEAD, plan, said, SIDING_STUB, type Band, type Chip, type Line, type Plan } from "./plan";
import { spring, type Sprung } from "./spring";
import type { How, Page, View } from "./flat";
import type { State } from "./replay";
import type { Bead, Yard } from "./yard";

const SVG = "http://www.w3.org/2000/svg";

// How far over the plan the strip of the stages' names starts: the sheet's
// own margin, which it takes over. It is HEAD high under that.
const OVER = 14;

export function svg<K extends keyof SVGElementTagNameMap>(name: K, attrs: Record<string, string | number> = {}, text?: string): SVGElementTagNameMap[K] {
  const e = document.createElementNS(SVG, name);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  if (text !== undefined) e.textContent = text;
  return e;
}

// The depots, as buttons over a drawing: all of them, or one. The one
// pressed is the one named, or all where none is.
export function depotButtons(yard: Yard, picked: string | undefined, pick: (depot: string | undefined) => void): HTMLButtonElement[] {
  return [undefined, ...yard.depots.map((d) => d.name)].map((name) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = name ?? "all depots";
    b.setAttribute("aria-pressed", String(picked === name));
    b.addEventListener("click", () => {
      for (const other of b.parentElement?.children ?? []) other.setAttribute("aria-pressed", String(other === b));
      pick(name);
    });
    return b;
  });
}

// A band's head: its depot's name over the lines' names, its stages' names
// over its columns, at a height in the drawing.
function head(b: Band, y: number): SVGElement[] {
  return [svg("text", { x: 20, y: y + 22, class: "band-name" }, b.depot), ...b.columns.map((c) => svg("text", { x: c.x, y: y + 22, class: c.end ? "stage end" : "stage" }, c.stage))];
}

// A chip on the page: its element, and the two springs it rides.
interface Rider {
  g: SVGGElement;
  bead: Bead;
  line: string;
  x: Sprung;
  y: Sprung;
  // Past the end of its line: it goes when it is there.
  leaving: boolean;
}

// The hollow rail of yardr's drawings: a stroke, and a darker one in it.
function rail(d: string, cls = ""): SVGGElement {
  const g = svg("g", { class: `rail ${cls}` });
  g.append(svg("path", { d, class: "outer" }), svg("path", { d, class: "inner" }));
  return g;
}

// A line's way: straight, and for one that joins another the curve into it.
function way(l: Line): string {
  if (l.joins === undefined) return `M${l.from},${l.y} L${l.to},${l.y}`;
  const end = l.end.x - 34;
  const mid = (l.to + end) / 2;
  return `M${l.from},${l.y} L${l.to},${l.y} C${mid},${l.y} ${mid},${l.joins} ${end},${l.joins}`;
}

export class PlanView implements View {
  private yard: Yard | undefined;
  private readonly root = svg("svg", { class: "plan", role: "group", "aria-label": "The yard as a plan of its tracks" });
  // The stages' names, in a strip of their own that stays at the top of the
  // sheet when the plan is scrolled down, and goes sideways with it.
  private readonly names = svg("svg", { class: "plan stages", "aria-hidden": "true" });
  private readonly still = svg("g");
  private readonly counts = svg("g");
  private readonly riders = svg("g");
  private readonly sparks = svg("g");
  private readonly chips = new Map<string, Rider>();
  // The lamps and the sidings by their keys: a state changes their class.
  private readonly lamps = new Map<string, SVGElement>();
  private readonly sidings = new Map<string, SVGElement>();
  private readonly filter = document.createElement("div");
  private depot: string | undefined;
  private bands: Band[] = [];
  // The band whose names the strip shows, by its depot.
  private heading: string | undefined;
  private drawn = "";
  private last: State | undefined;

  constructor(private readonly page: Page) {
    this.filter.className = "filter";
    this.root.append(this.still, this.sparks, this.counts, this.riders);
    page.sheet.append(this.filter, this.names, this.root);
    page.sheet.addEventListener("scroll", () => this.strip(), { passive: true });
  }

  // Each band's names are part of the drawing until the plan is scrolled
  // under the strip: then the strip shows the names of the band it is in.
  private strip() {
    // Every box is read before anything is written: a scroll lays out once.
    const strip = this.names.getBoundingClientRect();
    const sheet = this.page.sheet.getBoundingClientRect();
    const plan = this.root.getBoundingClientRect();
    // Over the plan once it stands at the sheet's top, held there.
    const over = this.page.sheet.scrollTop > 0 && strip.top - sheet.top < 1;
    // The last band whose head has gone under the strip.
    let band: Band | undefined;
    if (over) for (const b of this.bands) if (b.y + HEAD <= strip.bottom - plan.top + 1) band = b;
    this.names.classList.toggle("over", over);
    if (band?.depot === this.heading) return;
    this.heading = band?.depot;
    this.names.replaceChildren(...(band ? head(band, OVER) : []));
  }

  lay(yard: Yard) {
    this.yard = yard;
    this.drawn = "";
    if (this.depot !== undefined && !yard.depots.some((d) => d.name === this.depot)) this.depot = undefined;
    this.filter.replaceChildren(
      ...depotButtons(yard, this.depot, (depot) => {
        this.depot = depot;
        if (this.last) this.show(this.last, { tween: false });
      }),
    );
  }

  log() {
    // The plan is the yard at one moment: its events move it through show.
  }

  private draw(p: Plan) {
    this.root.setAttribute("width", String(p.width));
    this.root.setAttribute("height", String(p.height));
    this.root.setAttribute("viewBox", `0 0 ${p.width} ${p.height}`);
    this.names.setAttribute("width", String(p.width));
    this.names.setAttribute("height", String(OVER + HEAD));
    this.names.setAttribute("viewBox", `0 0 ${p.width} ${OVER + HEAD}`);
    this.bands = p.bands;
    this.heading = undefined;
    this.names.replaceChildren();
    this.lamps.clear();
    this.sidings.clear();
    const out: SVGElement[] = [];
    p.bands.forEach((b, i) => {
      if (i > 0) out.push(svg("line", { x1: 0, y1: b.y, x2: p.width, y2: b.y, class: "band-rule" }));
      out.push(...head(b, b.y));
      for (const c of b.columns) out.push(svg("line", { x1: c.x, y1: b.y + HEAD, x2: c.x, y2: b.y + b.height, class: "column" }));
    });
    // The lines that run into another first: the one they join lies over.
    for (const l of [...p.lines].sort((a, b) => Number(b.joins !== undefined) - Number(a.joins !== undefined))) {
      out.push(svg("line", { x1: l.from + 8, y1: l.y, x2: l.to - 4, y2: l.y, class: "sleepers" }));
      for (const s of l.sidings) {
        const key = `${l.key}/${s.stage}`;
        const g = svg("g", { class: "siding" });
        const bend = s.from + (s.x - s.from) / 2;
        g.append(
          rail(`M${s.from},${l.y} C${bend},${l.y} ${bend},${s.y} ${s.x},${s.y} L${s.x + SIDING_STUB},${s.y}`),
          svg("line", { x1: s.x + SIDING_STUB + 3, y1: s.y - 7, x2: s.x + SIDING_STUB + 3, y2: s.y + 7, class: "buffer" }),
          svg("rect", { x: s.x + 8, y: s.y + 14, width: SIDING_STUB - 8, height: 6, rx: 2, class: "platform" }),
          svg("text", { x: s.x + 8, y: s.y + 36, class: "waits" }),
        );
        g.dataset.stage = s.stage;
        this.sidings.set(key, g);
        out.push(g);
      }
      out.push(rail(way(l)));
      out.push(svg("text", { x: 20, y: l.y - 22, class: "line-name" }, l.label));
      if (l.joins === undefined && l.end.x === l.to) {
        // A line that stops short of the last column: a buffer, and what it ends at.
        out.push(svg("line", { x1: l.to + 3, y1: l.y - 7, x2: l.to + 3, y2: l.y + 7, class: "buffer" }));
        if (l.terminus !== undefined) out.push(svg("text", { x: l.to + 14, y: l.y + 4.5, class: "terminus" }, l.terminus));
      }
      for (const s of l.stations) {
        out.push(svg("rect", { x: s.x - 46, y: s.y + 14, width: 84, height: 6, rx: 2, class: "platform" }));
        if (s.lamp === undefined) continue;
        const post = svg("g", { class: "signal" });
        post.append(svg("line", { x1: s.x + 48, y1: s.y - 9, x2: s.x + 48, y2: s.y - 30 }), svg("circle", { cx: s.x + 48, cy: s.y - 33, r: 4.5 }));
        this.lamps.set(`${l.key}/${s.stage}`, post);
        out.push(post);
      }
      if (l.joins === undefined && l.end.x < l.to) out.push(svg("circle", { cx: l.end.x, cy: l.end.y, r: 3, class: "landing" }));
    }
    this.still.replaceChildren(...out);
  }

  private chip(c: Chip): Rider {
    const g = svg("g", { class: "chip", tabindex: 0, role: "button" });
    g.dataset.bead = c.bead.id;
    const inner = svg("g", { class: "in" });
    inner.append(
      svg("rect", { x: -c.width / 2, y: -CHIP_H / 2, width: c.width, height: CHIP_H, rx: 4 }),
      svg("text", { x: 0, y: 4.5 }, c.label),
      svg("circle", { cx: c.width / 2 - 1, cy: -CHIP_H / 2 + 1, r: 3.5, class: "led" }),
    );
    g.append(inner);
    const rider: Rider = { g, bead: c.bead, line: c.line, x: spring(c.x), y: spring(c.y), leaving: false };
    const tell = (e: PointerEvent) => this.page.tip(this.yard ? said(this.yard, rider.bead) : undefined, e);
    g.addEventListener("pointerenter", tell);
    g.addEventListener("pointermove", tell);
    g.addEventListener("pointerleave", () => this.page.tip(undefined));
    g.addEventListener("click", () => this.page.open(rider.bead));
    g.addEventListener("keydown", (e) => {
      if (e.key !== "Enter" && e.key !== " ") return;
      e.preventDefault();
      this.page.open(rider.bead);
    });
    return rider;
  }

  private put(r: Rider) {
    r.g.setAttribute("transform", `translate(${r.x.at.toFixed(2)},${r.y.at.toFixed(2)})`);
  }

  // A chip that goes: faded where it is, then off the page.
  private drop(id: string, r: Rider, at_once: boolean) {
    this.chips.delete(id);
    if (at_once) return r.g.remove();
    r.g.classList.add("gone");
    r.g.style.pointerEvents = "none";
    setTimeout(() => r.g.remove(), 220);
  }

  show(state: State, how: How) {
    if (!this.yard) return;
    this.last = state;
    const p = plan(this.yard, state.beads, this.page.sheet.clientWidth, this.depot);
    const key = JSON.stringify([p.width, p.height, p.bands, p.lines.map((l) => [l.key, l.y, l.from, l.to, l.joins, l.stations.map((s) => [s.stage, s.x]), l.sidings.map((s) => [s.stage, s.x, s.y])])]);
    if (key !== this.drawn) {
      this.draw(p);
      this.drawn = key;
      this.strip();
    }
    const moving = how.tween && !this.page.calm();

    for (const l of p.lines) {
      for (const s of l.stations) this.lamps.get(`${l.key}/${s.stage}`)?.setAttribute("class", `signal ${s.lamp ?? "dark"}`);
      for (const s of l.sidings) {
        const g = this.sidings.get(`${l.key}/${s.stage}`);
        if (!g) continue;
        g.setAttribute("class", s.occupied ? "siding occupied" : "siding");
        g.querySelector(".waits")!.textContent = s.occupied ? `${s.stage} · waits on ${s.waits === "a person" ? "you" : s.waits}` : `${s.stage} · siding`;
      }
    }

    this.counts.replaceChildren(
      ...p.more.map((m) => {
        const g = svg("g", { class: "more", transform: `translate(${m.x},${m.y})` });
        g.append(svg("rect", { x: -15, y: -CHIP_H / 2, width: 30, height: CHIP_H, rx: 4 }), svg("text", { x: 0, y: 4.5 }, `+${m.count}`));
        return g;
      }),
    );

    const seen = new Set<string>();
    for (const c of p.chips) {
      const id = c.bead.id;
      seen.add(id);
      let r = this.chips.get(id);
      if (r && r.leaving) {
        // Back on the plan before it was off it: a scrub, or a bead sent back.
        r.leaving = false;
        r.g.classList.remove("gone");
        r.g.style.pointerEvents = "";
      }
      if (!r) {
        r = this.chip(c);
        this.chips.set(id, r);
        this.riders.append(r.g);
        this.put(r);
        if (moving) {
          // A chip comes up out of nothing much: a little smaller, and clear.
          r.g.classList.add("fresh");
          const g = r.g;
          requestAnimationFrame(() => requestAnimationFrame(() => g.classList.remove("fresh")));
        }
      }
      r.bead = c.bead;
      r.line = c.line;
      r.g.setAttribute("class", `chip ${c.tone}${r.g.classList.contains("fresh") ? " fresh" : ""}`);
      r.g.setAttribute("aria-label", `${c.bead.id}${c.bead.title === undefined ? "" : `, ${c.bead.title}`}, ${c.bead.stage}`);
      r.x.to = c.x;
      r.y.to = c.y;
      if (!moving) {
        r.x.at = c.x;
        r.y.at = c.y;
        r.x.v = r.y.v = 0;
        this.put(r);
      }
    }
    for (const [id, r] of this.chips) {
      if (seen.has(id) || r.leaving) continue;
      const line = p.lines.find((l) => l.key === r.line);
      if (moving && how.left?.has(id) && line) {
        // Landed: it runs out along its line, and goes at the end.
        r.leaving = true;
        r.x.to = line.end.x;
        r.y.to = line.end.y;
        r.g.style.pointerEvents = "none";
      } else {
        this.drop(id, r, !moving);
      }
    }
    // What was leaving when the picture was put, not moved, is gone.
    if (!moving) for (const [id, r] of this.chips) if (r.leaving) this.drop(id, r, true);
  }

  // A landing: a ring that opens where the line ends.
  private spark(x: number, y: number) {
    const ring = svg("circle", { cx: x, cy: y, r: 5, class: "spark" });
    this.sparks.append(ring);
    setTimeout(() => ring.remove(), 700);
  }

  frame(dt: number) {
    for (const [id, r] of this.chips) {
      const along = r.x.step(dt);
      const across = r.y.step(dt);
      if (along || across) this.put(r);
      if (r.leaving && Math.abs(r.x.to - r.x.at) < 10 && Math.abs(r.y.to - r.y.at) < 4) {
        this.spark(r.x.to, r.y.to);
        this.drop(id, r, false);
      }
    }
  }
}
