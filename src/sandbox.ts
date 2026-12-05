// The sandbox page: a made-up yard that starts as one piece of track, and the
// stages a visitor adds to it. A plus stands on every gap of the track all the
// time; a tap or a click on one, or on the track between two platforms, opens
// a form, the kind of stage and its name. The stage is added to the yard's
// description (src/edit.ts), the day is played again from it (src/demo.ts) and
// the replay starts over, playing. A tap or a click on a platform that was
// added opens the same form as a card, with the stage's name, to rename it or
// take it off: the same edit and the same replay. The card also sends wagons
// back: it gives the stage an outcome that goes to an earlier stage, which a
// third of the wagons that reach the stage take, and takes off those the stage
// has. An agent stage's card sets how many beads it works at once, which its
// platform shows as a bay for each (src/pieces.ts), up to four. The yard is
// made up and nothing is saved: the description is held in the page, and a
// reload gives the bare track again. What a visitor can take away is
// the track: from the first stage added, the bar has a button that saves it as a
// yardr line (src/line.ts) in a tar file (src/tar.ts), and shows the three lines
// that unpack it, check it and install it, with a link beside the button to get
// yardr. For a shot of it the address may name a yard description served beside
// the page and a time of its day (src/shot.ts): the page opens on that yard,
// stood at that time and paused.
//
// The camera, the pan and zoom and the sun are view.ts's, which main.ts looks
// through as well; the page takes nothing else of main.ts: no card, no board,
// no sound and no yard as it runs, and it is day or night as the system says.

import * as THREE from "three";
import { CSS2DObject, CSS2DRenderer } from "three/addons/renderers/CSS2DRenderer.js";
import { begin, failed, handheld, lighter } from "./canvas";
import { pageAlias, play, START, type Description } from "./demo";
import { added, addLink, addStage, between, earlier, gaps, limitOf, linksOf, middleOf, placeDrag, placeNear, platformAt, pressed, Refusal, removeLink, removeStage, renameStage, row, setLimit, type Gap, type Kind, type Link, type Mark } from "./edit";
import { loadKit } from "./kit";
import { layout, nameAt, PLATFORM_Z, SHED_Z, type Platform, type Point, type Track } from "./layout";
import { lineOf } from "./line";
import { palette } from "./palette";
import { snap } from "./pieces";
import { Player, SPEEDS } from "./player";
import { line, trains, type State } from "./replay";
import { draw, Grid, PLATFORM_HEIGHT, refuel, release, SlabMark, Stock, type Show } from "./scene";
import { clearHoverCursor, setHoverCursor } from "./sandbox-cursor";
import * as shot from "./shot";
import { tar } from "./tar";
import { dressPage, PIXEL_RATIO, SLOP, View, type Spot } from "./view";
import "./style.css";
import type { Yard } from "./yard";

const base = import.meta.env.BASE_URL;
const host = document.getElementById("yard")!;
const note = document.getElementById("note")!;
const bar = document.getElementById("bar")!;
const toggle = document.getElementById("play")!;
const speeds = document.getElementById("speeds")!;
const scrub = document.getElementById("scrub") as HTMLInputElement;
const clock = document.getElementById("clock")!;
const current = document.getElementById("event")!;
// The line to take: its row of the bar, the button, and the three lines that
// unpack the file, check it and install it. The link beside the button, to get
// yardr, is the markup's alone: it shows with the row.
const take = document.getElementById("take")!;
const takeGo = document.getElementById("take-go")!;
const takeHow = document.getElementById("take-how")!;
const form = document.getElementById("add") as HTMLFormElement;
const title = document.getElementById("add-title")!;
const where = document.getElementById("add-where")!;
const kinds = document.getElementById("add-kinds")!;
const named = document.getElementById("add-name") as HTMLInputElement;
const help = document.getElementById("add-help")!;
const cancel = document.getElementById("add-cancel")!;
const remove = document.getElementById("add-remove")!;
const go = document.getElementById("add-go")!;
// The ways back on a stage's card: what it has, a stage to send wagons back to,
// the outcome's name, and Add.
const links = document.getElementById("add-links")!;
const linked = document.getElementById("add-linked")!;
const to = document.getElementById("add-to") as HTMLSelectElement;
const outcome = document.getElementById("add-outcome") as HTMLInputElement;
const outcomeHelp = document.getElementById("add-outcome-help")!;
const give = document.getElementById("add-link")!;
// An agent stage's card also has how many beads it works at once, and Set.
const limits = document.getElementById("add-limit")!;
const atOnce = document.getElementById("add-at-once") as HTMLInputElement;
const atOnceHelp = document.getElementById("add-at-once-help")!;
const set = document.getElementById("add-set")!;

// Day or night as the reader's system says: the page has no switch.
const system = window.matchMedia("(prefers-color-scheme: dark)");
dressPage(system.matches, undefined);

// The yard's clock, in the reader's own time.
const time = new Intl.DateTimeFormat(undefined, { weekday: "short", hour: "2-digit", minute: "2-digit", second: "2-digit" });

// What the system's pointer is, for the words that tell a visitor what to do,
// and how wide a window is a phone's: under it the form is a sheet along the
// bottom edge (src/style.css says the same).
const coarse = window.matchMedia("(pointer: coarse)");
const narrow = window.matchMedia("(max-width: 599px)");

// How far a pointer may move between down and up and still have tapped. A
// finger wanders more than a mouse does; the picture pans by as much, which the
// width of a plus's square makes no difference to.
const TOUCH_SLOP = 10;
// Where a plus is: over the rail, at the middle of its gap, and this many CSS px
// above the rail on the page. A plus on the rail would lie over the platforms,
// their names and the wagons, the more as stages are added and the track is
// fitted smaller; held up on a stem, it is clear of them, at any zoom.
const LIFT = 28;

// The least a wagon can be told apart at, in CSS px to a unit of the ground: a
// wagon is 2.7 long, so a platform is 75 px wide and a stage's pitch 96. Where
// the whole track would be fitted smaller than this, as it is on a phone after
// a few stages, the view stays at this and holds the new platform instead.
const LEGIBLE = 8;

const hint = "drag to pan, pinch or scroll to zoom";
// Said once a stage is added: the track's two ends can be dragged as well.
const dragHint = "drag a stage to move it";

// What a press is on: a gap, where a stage is added, or a platform that was
// added, to rename or take off.
type Target = { gap: Gap } | { platform: Platform };

// A press on the slab of a platform of a main line, which becomes a drag of it
// once the pointer passes the slop: the pointer, the platform's key, where the
// press was on the page and where on the ground at the slab's top, and the
// platform's spot when the drag began, with every platform's (`start`: each step
// lays the track from there, so the stages a drag pushes come back with the
// finger) and the last spot the finger asked for (`wanted`). Until then the
// press may be a tap. A press that catches a stage is shown at once by the mark
// on its slab (SlabMark), with no hold: where a press lands tells a move from a
// pan.
interface Grab {
  id: number;
  key: string;
  x: number;
  y: number;
  at: THREE.Vector3;
  from?: Point;
  start?: Record<string, Point>;
  wanted?: Point;
}

// What an edit does to the spots the visitor put platforms at, by platform key:
// a stage renamed keeps its spot under its new name (the key the edit names),
// one taken off leaves it, one added between two takes the first spot the
// pieces can serve near them, and one that works another number of beads at
// once, whose piece is as long as its bays make it, keeps its spot where the
// pieces can still serve it and else takes the first they can near it.
type Placing = { renamed: string } | { removed: string } | { added: [after: string, before: string] } | { limited: true };

// The gap's name, to tell whether two are the same one.
const gapKey = (g: Gap) => `${g.depot}/${g.flow}/${g.after}/${g.before}`;
// The target's name, to tell whether two are the same one: a platform's has
// three parts and a gap's four.
const key = (t: Target | undefined) => t && ("gap" in t ? gapKey(t.gap) : t.platform.key);

// The plus on a gap, where a stage can stand: a label of the picture like the
// others, so it is as big on the page at any zoom and goes with the picture
// when the yard is drawn anew. Its element is a point on the rail; the disc and
// the stem it stands on are drawn from it (src/style.css). On the track that has
// had no stage added to it, it says what to do.
interface Plus {
  gap: Gap;
  element: HTMLElement;
  object: CSS2DObject;
}
function plus(gap: Gap, bare: boolean): Plus {
  const element = document.createElement("div");
  element.className = "label add";
  element.style.setProperty("--lift", `${LIFT}px`);
  const disc = document.createElement("span");
  disc.className = "disc";
  element.append(disc);
  if (bare) {
    const words = document.createElement("span");
    words.className = "words";
    words.textContent = `${coarse.matches ? "Tap" : "Click"} a plus to add a stage`;
    element.append(words);
  }
  const object = new CSS2DObject(element);
  object.position.set(gap.at.x, 0, gap.at.z);
  return { gap, element, object };
}

async function start() {
  const kit = await loadKit(base, undefined);
  // A shot of the page: the address may name a yard served beside it, to open
  // on in place of START, and a time of its day to stand at (src/shot.ts).
  const { yard: file, at } = shot.shotOf(window.location.search);
  // The yard as the visitor has made it so far, and the day played from it.
  let description: Description = (await shot.loadYard(base, file)) ?? START;
  // Where platforms stand, by platform key: the rail's middle, on the grid
  // (src/pieces.ts). The track lays itself from the pieces through what is in
  // it, and a stage that works several beads at once has its bays on it, so
  // every platform of a main line is put from the page's start. A spot means
  // nothing to the yard: it is the page's, and a reload gives the bare track
  // again.
  let placed: Record<string, Point> = {};
  let { yard, log, layout: slots, quota } = play(description, pageAlias);
  const lay = (at: Pick<Yard, "beads" | "edges"> & Partial<Pick<State, "works">>, now: number | undefined, put: Record<string, Point>) => layout({ ...yard, beads: at.beads, edges: at.edges ?? [] }, slots, now, at.works ?? {}, [], put);
  const plan = (at: Pick<Yard, "beads" | "edges"> & Partial<Pick<State, "works">>, now?: number) => lay(at, now, placed);
  // The platforms in a row (src/edit.ts), as the track is until the visitor
  // moves a platform by hand: the first where its slot has it, on the grid (the
  // rows are a little off it, all by the same), and the others after it, each
  // piece as long as its bays make it, which the layout of the slots says. So
  // what the visitor adds or sets lengthens the row and moves no platform off it.
  const rowed = (): Record<string, Point> => {
    const bare = lay(yard, undefined, {}).platforms.filter((p) => !p.siding);
    return row(lay(yard, undefined, Object.fromEntries(bare.map((p) => [p.key, snap(middleOf(p))]))));
  };
  placed = rowed();
  // The yard as it stands, whatever the time: where its platforms are.
  let stands = plan(yard);
  let picture = draw(stands, kit);
  refuel(picture.towers, quota);
  // The day opens at its start, and plays: there are wagons moving at once. A
  // shot opens it at the time the address names, held there, which the window's
  // ends bound as a scrub is, and before the stock is made, so that the stock
  // stands as the day does then. The first player only: an edit plays the day
  // again from its start.
  let player = new Player(yard, log);
  player.playing = true;
  if (at !== undefined) {
    player.seek(Date.parse(`${description.day}T${at}:00Z`));
    player.playing = false;
  }
  const stock = new Stock(plan(player.state, player.clock), kit, picture.sheds);

  // A plus on every gap of the track, the platforms that were added, and which
  // of them is lit: the one the pointer is over, or the one the form is open
  // for. The track says what to do for as long as nothing is added to it, and the
  // bar has the line to take for as long as something is, with the lines that
  // unpack it once it was taken.
  let pluses: Plus[] = [];
  let stages: Platform[] = [];
  let lit: Target | undefined;
  const mark = () => {
    stages = added(stands);
    pluses = gaps(stands).map((gap) => plus(gap, stages.length === 0));
    for (const { object } of pluses) picture.root.add(object);
    lit = undefined;
    host.style.cursor = "";
    take.hidden = stages.length === 0;
    if (take.hidden) takeHow.hidden = true;
  };
  mark();

  const make = (antialias: boolean) => new THREE.WebGLRenderer({ antialias });
  const { renderer, why } = begin(make, window.devicePixelRatio, PIXEL_RATIO, false, window.location.search, () => window.localStorage, handheld(window));
  host.append(renderer.domElement);
  const labels = new CSS2DRenderer();
  labels.domElement.id = "labels";
  host.append(labels.domElement);
  const view = new View(host, picture.bounds, picture.root, stock.root);
  const { scene, ground, controls } = view;

  const size = () => {
    const { w, h } = view.resize();
    renderer.setSize(w, h);
    labels.setSize(w, h);
    // The note stands above the bar by the bar's height, at any width: at phone
    // width the bar wraps, and on a touch screen its buttons are 48px
    // (src/style.css), so it is taller than the 54px the style sheet leaves for
    // the main page's bar. fit and a resize both come through here, and fit
    // reads where the note is. The style sheet's 54px stands until this first
    // runs.
    note.style.bottom = `${bar.offsetHeight + 8}px`;
    return { w, h };
  };
  // What the first view holds. A board is three tracks deep, whatever it has,
  // and the wire runs over it: the whole picture, as the main page fits it,
  // would show the one track small, and a finger on a phone needs it large. So
  // the view holds the picture's width, towers and all, and only the depth of
  // the tracks: from the top of their board to a building's depth below the
  // lowest rail, which a placed track's path may reach far down.
  const lowest = (t: Track) => t.path?.reduce((far, p) => Math.max(far, p.z), t.at.z) ?? t.at.z;
  const focus = () => {
    const box = picture.bounds.clone();
    box.min.z = Math.min(...stands.boards.map((b) => b.at.z));
    box.max.z = Math.max(...stands.tracks.map(lowest)) + SHED_Z + 4;
    return box;
  };
  // on is the platform just added: the view holds it where the whole track
  // would be too small to read. keep leaves the view where it is, as the
  // visitor arranged it, and holds on to the platform alone.
  const fit = (on?: Point, keep = false) => {
    const { w, h } = size();
    if (!keep) view.fit(focus(), w, h, [note, bar]);
    if (on && view.camera.zoom < LEGIBLE) view.look(new THREE.Vector3(on.x, 0, on.z), LEGIBLE);
  };
  const render = () => view.render(renderer, labels);

  const say = () => {
    const said = `a made-up yard · ${hint}${stages.length > 0 ? ` · ${dragHint}` : ""}`;
    note.textContent = why ? `${said} · ${lighter(why)}` : said;
  };

  // The grid on the ground, the main page's too (src/scene.ts): laid again
  // where a board's size changed, which a platform put further right or down
  // makes it, and in the tone of the hour, given again when day turns to night.
  const grid = new Grid();
  grid.dress(system.matches);
  grid.lay(stands.boards);
  scene.add(grid.root);
  // The mark on the slab of the platform a press has caught (src/scene.ts): the
  // page's too, in the scene beside the picture, and in the hour's blue.
  const outline = new SlabMark();
  outline.dress(system.matches);
  scene.add(outline.root);

  // Drawn again on the next frame, and on every frame while anything moves.
  let stale = true;
  // A reader who asked for less motion sees the figures standing, not at it.
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
  stock.still = calm.matches;
  calm.addEventListener("change", () => {
    stock.still = calm.matches;
    stale = true;
  });
  controls.addEventListener("change", () => (stale = true));
  window.addEventListener("resize", () => {
    size();
    arrange();
    stale = true;
  });
  system.addEventListener("change", () => {
    dressPage(system.matches, undefined);
    ground.setHex(palette.ground);
    grid.dress(system.matches);
    outline.dress(system.matches);
    stale = true;
  });

  // Where things of the ground are on the page, as the marks a press is tested
  // against (src/edit.ts). A mark stands `lift` CSS px above its point.
  const floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const top = new THREE.Plane(new THREE.Vector3(0, 1, 0), -PLATFORM_HEIGHT);
  const marked = <T>(things: T[], at: (thing: T) => Point, lift = 0): Mark<T>[] =>
    things.map((of) => {
      const spot = view.spot(new THREE.Vector3(at(of).x, 0, at(of).z));
      return { of, x: spot.clientX, y: spot.clientY - lift };
    });
  // What a place on the page is on. A plus first, then a platform that was
  // added, so that a press on a plus never opens a platform: the square a
  // finger is given round each, tested on the page and not on the ground, so it
  // is the same size at any zoom. A platform has two, one at its middle and one
  // at its name, which stand further apart the closer the view is. Then what is
  // under the place on the ground, where the camera's ray through it meets a
  // plane: the platform's slab, at its top, which opens the card of one that
  // was added and nothing for the track's ends; else the track between the
  // platforms, at the ground.
  const over = (at: Spot): Target | undefined => {
    const press = { x: at.clientX, y: at.clientY };
    const plus = pressed(marked(pluses.map((p) => p.gap), (gap) => gap.at, LIFT), press);
    if (plus) return { gap: plus.of };
    const platform = pressed([...marked(stages, (p) => p.at), ...marked(stages, nameAt)], press);
    if (platform) return { platform: platform.of };
    const ray = view.aim(at).ray;
    const slab = ray.intersectPlane(top, new THREE.Vector3());
    const on = slab && platformAt(stands, { x: slab.x, z: slab.z });
    if (on) return stages.includes(on) ? { platform: on } : undefined;
    const hit = ray.intersectPlane(floor, new THREE.Vector3());
    const gap = hit === null ? undefined : between(stands, { x: hit.x, z: hit.z });
    return gap && { gap };
  };
  const light = (target: Target | undefined) => {
    if (key(target) === key(lit)) return;
    lit = target;
    for (const p of pluses) p.element.classList.toggle("hot", gapKey(p.gap) === key(target));
    host.style.cursor = target ? "pointer" : "";
  };

  // What the form is open for: a gap, to add a stage, or a platform, to rename
  // or take off.
  let chosen: Target | undefined;
  // Why a name is refused, in the place of what a name is; nothing to say puts
  // that back. The stage's name and the outcome's each have one.
  const refusing = (words: HTMLElement, field: HTMLInputElement) => {
    const what = words.textContent;
    return (reason?: string) => {
      words.textContent = reason ?? what;
      words.classList.toggle("error", reason !== undefined);
      field.setAttribute("aria-invalid", String(reason !== undefined));
    };
  };
  const refused = refusing(help, named);
  const refusedOutcome = refusing(outcomeHelp, outcome);
  const refusedLimit = refusing(atOnceHelp, atOnce);
  // Where the form is. On a narrow window it is a sheet along the bottom edge,
  // above the bar, and above whatever the on-screen keyboard covers: the part
  // of the window's bottom the visual viewport ends short of, which the style
  // sheet is given as two lengths, where the sheet's bottom is and how much
  // room there is above it. A wide window has a popover beside the press, on
  // the page and clear of the bar.
  const arrange = (at?: Spot) => {
    if (form.hidden) return;
    const seen = window.visualViewport;
    // A page that is pinched in has a visual viewport that says nothing of a keyboard.
    const covered = seen && seen.scale === 1 ? Math.max(0, window.innerHeight - seen.offsetTop - seen.height) : 0;
    const bottom = Math.max(bar.offsetHeight, covered);
    form.style.setProperty("--bottom", `${bottom}px`);
    form.style.setProperty("--room", `${window.innerHeight - bottom}px`);
    if (narrow.matches) {
      form.style.left = form.style.top = "";
      return;
    }
    if (!at) return;
    const box = form.getBoundingClientRect();
    form.style.left = `${Math.max(8, Math.min(at.clientX + 14, window.innerWidth - box.width - 8))}px`;
    form.style.top = `${Math.max(8, Math.min(at.clientY + 14, window.innerHeight - box.height - bar.offsetHeight - 8))}px`;
  };
  window.visualViewport?.addEventListener("resize", () => arrange());
  window.visualViewport?.addEventListener("scroll", () => arrange());
  // The name takes focus when the tap is over, on its click. A field focused in
  // the middle of a tap is lost to the mouse events a finger's tap brings
  // after it, and a phone raises its keyboard only for a field that a click
  // focused.
  let focusing = false;
  // The ways back a card offers: the stages before this one, to choose from, and
  // the ones it has, each with Remove. The outcome is `changes` to begin with, as
  // a review's is.
  const offer = ({ depot, flow, stage, key }: Platform) => {
    const at = { depot, flow, stage };
    to.replaceChildren(...earlier(description, at).map((name) => new Option(name, name)));
    outcome.value = "changes";
    refusedOutcome();
    const own = linksOf(description, at);
    linked.hidden = own.length === 0;
    linked.replaceChildren(
      ...own.map((link) => {
        const item = document.createElement("li");
        const said = document.createElement("span");
        said.className = "what";
        const name = document.createElement("b");
        name.textContent = link.outcome;
        said.append(name, `, back to ${link.to}`);
        const take = document.createElement("button");
        take.type = "button";
        take.textContent = "Remove";
        take.setAttribute("aria-label", `Remove ${link.outcome}, back to ${link.to}`);
        take.addEventListener("click", () => attempt(() => [removeLink(description, link), key], refusedOutcome, null));
        item.append(said, take);
        return item;
      }),
    );
  };
  // What an agent stage's card says of how many beads it works at once: the
  // number it has now in the field, between the name and the ways back. A stage
  // of people or of a script has none to set, and its card no field for it.
  const offerLimit = ({ depot, flow, stage }: Platform) => {
    const limit = limitOf(description, { depot, flow, stage });
    limits.hidden = limit === undefined;
    atOnce.value = limit === undefined ? "" : String(limit);
    refusedLimit();
  };
  const open = (target: Target, at: Spot) => {
    // Only a stage to add takes the name at once. A card is as often for
    // Remove, and a phone would raise its keyboard for nothing.
    focusing = "gap" in target;
    // The form is open for it already: what is typed stays.
    if (key(chosen) === key(target)) return;
    chosen = target;
    light(target);
    // The card is the form with the stage's name in it, no kind to choose and
    // no place to say, Remove beside it, and Rename for Add; and the stage's
    // ways back, between the name and the buttons.
    const card = "platform" in target;
    if ("gap" in target) {
      title.textContent = "Add a stage";
      where.textContent = `Between ${target.gap.after} and ${target.gap.before}`;
      named.value = "";
      limits.hidden = true;
    } else {
      title.textContent = "Change a stage";
      named.value = target.platform.stage;
      offer(target.platform);
      offerLimit(target.platform);
    }
    where.hidden = kinds.hidden = card;
    links.hidden = remove.hidden = !card;
    go.textContent = card ? "Rename" : "Add";
    refused();
    form.hidden = false;
    arrange(at);
  };
  const shut = () => {
    chosen = undefined;
    focusing = false;
    form.hidden = true;
    // The keyboard goes with the field.
    named.blur();
    light(undefined);
  };

  // The platform whose slab a press is on, if it is of a main line, and the
  // press is not on a plus, which is tried first as in `over`: what a drag from
  // the press would move.
  const grabbing = (e: PointerEvent): Grab | undefined => {
    if (pressed(marked(pluses.map((p) => p.gap), (gap) => gap.at, LIFT), { x: e.clientX, y: e.clientY })) return undefined;
    const at = view.aim(e).ray.intersectPlane(top, new THREE.Vector3());
    const on = at && platformAt(stands, { x: at.x, z: at.z });
    return at && on && !on.siding ? { id: e.pointerId, key: on.key, x: e.clientX, y: e.clientY, at } : undefined;
  };
  // The mark on the slab of the platform with this key, where it stands now, for
  // as long as a press holds it; none for a press that caught no platform.
  const hold = (key?: string) => {
    outline.show(stands.platforms.find((p) => p.key === key)?.at);
    stale = true;
  };
  // Whether the visitor has moved a platform by hand: the track is then theirs
  // and the view too, and an edit leaves both as they are.
  let dragged = false;
  // The yard drawn again after a platform was put somewhere else, and the day
  // as it stands at the same clock: the stock stands where the new picture has
  // it, and the replay goes on from where it was.
  const moved = () => {
    redraw();
    present({ tween: false });
    stale = true;
    host.style.cursor = "grabbing";
  };
  // What the pointer of a press on a platform does after it went down: once
  // it is past the slop the platform follows it, by steps of the grid, to the
  // spots the track's pieces can serve (placeDrag): off its line by a shift or
  // an S, where the pieces need room along the track the platform and the ones
  // after it pushed right to make it. Each step lays the track from where it
  // stood when the drag began, so a stage that was pushed comes back where the
  // finger does. Where no spot can be served the platform stays at the last one
  // it was given, and the mark shows the spot the finger is at, refused, until
  // the finger is where the pieces can serve one.
  const drag = (e: PointerEvent, g: Grab) => {
    if (g.from === undefined) {
      if (Math.hypot(e.clientX - g.x, e.clientY - g.y) <= (e.pointerType === "mouse" ? SLOP : TOUCH_SLOP)) return;
      g.from = placed[g.key] ?? middleOf(stands.platforms.find((p) => p.key === g.key)!);
      g.start = { ...placed };
      g.wanted = g.from;
      // The pointer moves the platform now, and neither the picture nor the
      // card; and its release is no tap.
      controls.enabled = false;
      down = undefined;
      shut();
      host.style.cursor = "grabbing";
    }
    const on = view.aim(e).ray.intersectPlane(top, new THREE.Vector3());
    if (on === null) return;
    const want = snap({ x: g.from.x + on.x - g.at.x, z: g.from.z + on.z - g.at.z });
    // The finger is in the cell it was in, and the answer is the one it had. The
    // platform's own spot cannot say so: a pushed one is not the spot wanted.
    if (g.wanted?.x === want.x && g.wanted.z === want.z) return;
    g.wanted = want;
    const spots = placeDrag(stands, g.key, want, g.start!);
    if (spots === undefined) {
      outline.show({ x: want.x, z: want.z + PLATFORM_Z }, true);
      stale = true;
      return;
    }
    const next = { ...g.start, ...spots };
    // A spot the platform was at already, with the stages after it where they
    // were, moves nothing: no picture to draw, and the track is a row still
    // where a wiggle past the slop was all there was.
    if (Object.entries(next).some(([k, p]) => p.x !== placed[k]?.x || p.z !== placed[k]?.z)) {
      placed = next;
      dragged = true;
      moved();
    }
    // The picture was drawn anew: the mark goes with the platform, and back to
    // it from the spot that was refused.
    hold(g.key);
  };
  // The drag is over, or was cancelled: the platform stays at the last spot it
  // was given, the mark leaves it, and the controls pan again.
  const drop = () => {
    if (grab?.from !== undefined) {
      controls.enabled = true;
      host.style.cursor = "";
    }
    grab = undefined;
    hold();
  };

  // A tap or a click, not the end of a drag or a pinch: one pointer, up where
  // it went down. A second finger is not the first pointer, so a pinch is none,
  // and a press on a platform that moves past the slop is a drag of it, which
  // is none either. On a gap or a platform that was added it opens the form,
  // anywhere else it closes it.
  let down: { x: number; y: number } | undefined;
  let grab: Grab | undefined;
  host.addEventListener("pointerdown", (e) => {
    down = e.isPrimary && e.button === 0 ? { x: e.clientX, y: e.clientY } : undefined;
    // A second finger goes unheard by a drag that is going, and ends a press
    // that might have become one: it is a pinch. The mark shows the stage a
    // press has caught, and goes where the press caught none.
    if (grab?.from === undefined) {
      grab = down && grabbing(e);
      hold(grab?.key);
    }
  });
  host.addEventListener("pointercancel", (e) => {
    down = undefined;
    if (grab?.id === e.pointerId) drop();
  });
  host.addEventListener("click", () => {
    if (focusing && chosen) named.focus({ preventScroll: true });
    focusing = false;
  });
  host.addEventListener("pointerup", (e) => {
    if (grab?.id === e.pointerId) drop();
    const from = down;
    down = undefined;
    if (!from || Math.hypot(e.clientX - from.x, e.clientY - from.y) > (e.pointerType === "mouse" ? SLOP : TOUCH_SLOP)) return;
    const target = over(e);
    if (target) open(target, e);
    else shut();
  });
  // A mouse over a plus lights it, and over a platform that was added shows the
  // pointer; over a slab that a press would take, added or not, it shows the open
  // hand instead, until a form is open or a drag begins. A finger has no hover:
  // the plus is there to be seen.
  host.addEventListener("pointermove", (e) => {
    if (grab?.id === e.pointerId) drag(e, grab);
    if (chosen === undefined && e.pointerType === "mouse") {
      const idle = e.buttons === 0;
      light(idle ? over(e) : undefined);
      // light sets the cursor when what is lit changes, and the hand comes and
      // goes with the same thing lit, or none: it is set on every move.
      if (idle) setHoverCursor(host, !!grabbing(e), !!lit);
    }
  });
  host.addEventListener("pointerleave", () => {
    if (chosen === undefined) {
      light(undefined);
      clearHoverCursor(host, grab?.from !== undefined);
    }
  });
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape") shut();
  });
  cancel.addEventListener("click", shut);
  named.addEventListener("input", () => refused());
  outcome.addEventListener("input", () => refusedOutcome());
  atOnce.addEventListener("input", () => refusedLimit());

  // The bar: what the replay shows of the day. The towers are of now, and the
  // picture is of another time: it says so, as the main page's replay does.
  document.body.classList.add("replay", "past");
  const told = () => {
    toggle.textContent = player.playing ? "Pause" : "Play";
    for (const b of speeds.querySelectorAll("button")) b.setAttribute("aria-pressed", String(Number(b.dataset.speed) === player.speed));
    scrub.max = String(player.to - player.from);
    scrub.value = String(player.clock - player.from);
    clock.textContent = time.format(player.clock);
    current.textContent = player.shown ? line(player.shown) : "";
  };
  // The files that crossed a link since its last mail: that mail's wagons.
  const loaded = new Map<string, number>();
  const present = (how: Show) => stock.show(plan(player.state, player.clock), how);
  // A scrub is a new state, not a move: everything stands where it was then.
  const seek = (clock: number) => {
    player.seek(clock);
    loaded.clear();
    present({ tween: false });
    stale = true;
    told();
  };
  for (const x of SPEEDS) {
    const b = document.createElement("button");
    b.type = "button";
    b.dataset.speed = String(x);
    b.textContent = `${x}x`;
    b.addEventListener("click", () => {
      player.speed = x;
      told();
    });
    speeds.append(b);
  }
  toggle.addEventListener("click", () => {
    // At the end of the window, play starts the day again.
    if (!player.playing && player.clock >= player.to) seek(player.from);
    player.playing = !player.playing;
    told();
  });
  scrub.addEventListener("input", () => seek(player.from + Number(scrub.value)));

  // Take this line: the track as it stands, as a line in a tar file that the
  // browser saves, and the bar's three lines that unpack it, check it and install
  // it. The bar is taller by those, so the note and the form stand clear of it
  // anew, as for a window that was resized. A name too long for a tar header is
  // the one way a track is no archive: the note says so, where the page says what
  // it is, and nothing is saved. The next edit or press puts the note's own words
  // back.
  takeGo.addEventListener("click", () => {
    say();
    let bytes: Uint8Array<ArrayBuffer>;
    try {
      bytes = tar(lineOf(description), Math.floor(Date.now() / 1000));
    } catch (err) {
      if (!(err instanceof RangeError)) throw err;
      note.textContent = "The line cannot be taken: a stage's name is too long for a tar file";
      return;
    }
    const url = URL.createObjectURL(new Blob([bytes], { type: "application/x-tar" }));
    const save = document.createElement("a");
    save.href = url;
    save.download = "sandbox.tar";
    document.body.append(save);
    save.click();
    save.remove();
    // The save has its own copy of the bytes by then.
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
    takeHow.hidden = false;
    size();
    arrange();
    stale = true;
  });

  // The yard drawn anew from what it is now: where its structure changed, as
  // the main page does for a yard that grew, or where a platform was put
  // somewhere else, and the grid with it where a board's size changed. A drag
  // draws it at every step, so the picture it replaces gives back what it held.
  const redraw = () => {
    const old = picture.root;
    // A label is an element of the page: it goes with its object.
    old.traverse((o) => {
      if (o instanceof CSS2DObject) o.element.remove();
    });
    scene.remove(old);
    stands = plan(yard);
    picture = draw(stands, kit);
    release(old, picture.root, stock.root);
    mark();
    scene.add(picture.root);
    stock.house(picture.sheds);
    view.shine(picture.bounds);
    refuel(picture.towers, quota);
    grid.lay(stands.boards);
  };
  // The day played again from what the visitor made: the yard is drawn anew,
  // and the replay starts from the window's start, playing. The track is longer
  // or shorter by a platform, or a platform has another name, so it is fitted
  // to the window again, as at the start, and the platform the change is at is
  // in view, on a phone too: the key of one of the new track. Once the visitor
  // has moved a platform the view stays as it is, and holds the platform the
  // change is at only where the whole track would be too small to read, and a
  // platform keeps its spot through the edit, as `placing` says; until then the
  // track is a row (rowed), laid anew.
  const change = (next: Description, at: string, placing?: Placing) => {
    description = next;
    ({ yard, log, layout: slots, quota } = play(description, pageAlias));
    if (!dragged) {
      // Nothing has been moved by hand: the track is a row still, which the
      // edit has made a platform longer or shorter or named another way.
      placed = rowed();
    } else {
      if (placing && "renamed" in placing && Object.hasOwn(placed, placing.renamed)) {
        placed[at] = placed[placing.renamed]!;
        delete placed[placing.renamed];
      }
      if (placing && "removed" in placing) delete placed[placing.removed];
      if (placing && "added" in placing) {
        // The stage stands in its slot until it has a spot, and its neighbours
        // are where the visitor put them: it takes the first spot the pieces can
        // serve near the middle between them, and its slot if there is none.
        const l = plan(yard);
        const [a, b] = placing.added.map((key) => l.platforms.find((p) => p.key === key)).map((p) => p && middleOf(p));
        const spot = a && b && placeNear(l, at, { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 });
        if (spot) placed[at] = spot;
      }
      if (placing && "limited" in placing && Object.hasOwn(placed, at)) {
        // Its piece is as long as its bays make it, and may no longer fit between
        // its neighbours or clear of the slabs: the spot it has if the pieces
        // still serve it there, else the first they serve near it.
        const spot = placeNear(plan(yard), at, placed[at]!);
        if (spot) placed[at] = spot;
      }
    }
    redraw();
    // After the redraw, which counts the stages the note says what to do with.
    say();
    // The speed the visitor chose stays.
    const speed = player.speed;
    player = new Player(yard, log);
    player.speed = speed;
    player.playing = true;
    seek(player.from);
    fit(stands.platforms.find((p) => p.key === at)?.at, dragged);
  };
  // An edit the visitor asked for, made and shown; or why the yard does not take
  // it, said in the form, which stays open. The edit says where the change is
  // by the key of a platform of the new track, and what it does to the spots
  // of the platforms. A refusal is said where the edit was asked for, with that
  // field's words, and takes its focus: the stage's name unless the edit is a
  // way back's, whose Remove has no field to take it.
  const attempt = (edit: () => [Description, string, Placing?], say = refused, field: HTMLInputElement | null = named) => {
    try {
      change(...edit());
    } catch (err) {
      if (!(err instanceof Refusal)) throw err;
      say(err.message);
      field?.focus({ preventScroll: true });
      return;
    }
    shut();
  };
  // Add, on a gap's form, and Rename, on a platform's card.
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    if (chosen === undefined) return;
    const name = named.value.trim();
    if ("gap" in chosen) {
      const { depot, flow, after, before } = chosen.gap;
      const kind = new FormData(form).get("kind") as Kind;
      attempt(() => [addStage(description, { depot, flow, after, before, kind, name }), `${depot}/${flow}/${name}`, { added: [`${depot}/${flow}/${after}`, `${depot}/${flow}/${before}`] }]);
    } else {
      const { depot, flow, stage, key } = chosen.platform;
      // The name it has is no change: nothing to play again.
      if (name === stage) return shut();
      attempt(() => [renameStage(description, { depot, flow, stage, name }), `${depot}/${flow}/${name}`, { renamed: key }]);
    }
  });
  remove.addEventListener("click", () => {
    if (chosen === undefined || "gap" in chosen) return;
    const { depot, flow, stage, key } = chosen.platform;
    // The platform that closes up in its place is the one after it on the track.
    const next = gaps(stands).find((g) => g.depot === depot && g.flow === flow && g.after === stage)?.before;
    attempt(() => [removeStage(description, { depot, flow, stage }), `${depot}/${flow}/${next}`, { removed: key }]);
  });
  // Add, on a card's ways back: the stage is the one on the card, and where the
  // wagons go is the stage chosen. Enter in the outcome's name is this Add, not
  // the form's Rename.
  const send = () => {
    if (chosen === undefined || "gap" in chosen) return;
    const { depot, flow, stage, key } = chosen.platform;
    const link: Link = { depot, flow, from: stage, to: to.value, outcome: outcome.value.trim() };
    attempt(() => [addLink(description, link), key], refusedOutcome, outcome);
  };
  give.addEventListener("click", send);
  outcome.addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    send();
  });
  // Set, on an agent stage's card: the stage is the one on the card, and how
  // many beads it works at once the number in the field. The number it has is no
  // change: nothing to play again. Enter in the field is this Set, not the
  // form's Rename.
  const setAtOnce = () => {
    if (chosen === undefined || "gap" in chosen) return;
    const { depot, flow, stage, key } = chosen.platform;
    const limit = Number(atOnce.value);
    if (limit === limitOf(description, { depot, flow, stage })) return shut();
    attempt(() => [setLimit(description, { depot, flow, stage, limit }), key, { limited: true }], refusedLimit, atOnce);
  };
  set.addEventListener("click", setAtOnce);
  atOnce.addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    setAtOnce();
  });

  // The frames: the replay's clock, what is on its way, and the picture when
  // either changed it. A frame after a long pause (a hidden tab) counts as a
  // short one, so the day does not jump.
  let before = performance.now();
  const frame = (at: number) => {
    const dt = Math.min((at - before) / 1000, 0.1);
    before = at;
    if (player.playing) {
      const passed = player.advance(dt);
      for (const e of passed) if (e.kind === "hook") stock.flash();
      for (const t of trains(passed, loaded)) stock.goods(t.peer, t.way, t.kind, player.speed, t.files);
      // A bead an advance took out of the state went past the buffer.
      if (passed.length > 0) present({ tween: true, left: new Set(passed.filter((e) => e.kind === "advanced").map((e) => e.bead ?? "")), speed: player.speed });
      told();
    }
    const moving = stock.tick(dt);
    if (moving || stale) {
      stale = false;
      render();
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);

  told();
  say();
  // Now that the bar and the note are on the page.
  fit();
  render();
  // For whoever drives the page from outside (a screenshot, a test).
  document.body.dataset.ready = "true";
}

start().catch((err: unknown) => {
  console.error(err);
  note.textContent = failed(err);
});
