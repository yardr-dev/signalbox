// The sandbox page: a made-up yard that starts as one piece of track, and the
// stages a visitor adds to it. A plus stands on every gap of the track all the
// time; a tap or a click on one, or on the track between two platforms, opens
// a form, the kind of stage and its name. The stage is added to the yard's
// description (src/edit.ts), the day is played again from it (src/demo.ts) and
// the replay starts over, playing. The yard is made up and nothing is saved:
// the description is held in the page, and a reload gives the bare track again.
//
// The camera, the pan and zoom and the sun are view.ts's, which main.ts looks
// through as well; the page takes nothing else of main.ts: no card, no board,
// no sound and no yard as it runs, and it is day or night as the system says.

import * as THREE from "three";
import { CSS2DObject, CSS2DRenderer } from "three/addons/renderers/CSS2DRenderer.js";
import { begin, failed, handheld, lighter } from "./canvas";
import { pageAlias, play, START, type Description } from "./demo";
import { addStage, between, gaps, pressed, Refusal, type Gap, type Kind, type Mark } from "./edit";
import { loadKit } from "./kit";
import { layout, SHED_Z, type Point } from "./layout";
import { palette } from "./palette";
import { Player, SPEEDS } from "./player";
import { line, trains, type State } from "./replay";
import { draw, refuel, Stock, type Show } from "./scene";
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
const form = document.getElementById("add") as HTMLFormElement;
const where = document.getElementById("add-where")!;
const named = document.getElementById("add-name") as HTMLInputElement;
const help = document.getElementById("add-help")!;
const cancel = document.getElementById("add-cancel")!;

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

// The gap's name, to tell whether two are the same one.
const key = (g: Gap | undefined) => g && `${g.depot}/${g.flow}/${g.after}/${g.before}`;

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
  // The yard as the visitor has made it so far, how many stages that is, and
  // the day played from it.
  let description: Description = START;
  let added = 0;
  let { yard, log, layout: slots, quota } = play(description, pageAlias);
  const plan = (at: Pick<Yard, "beads" | "edges"> & Partial<Pick<State, "works">>, now?: number) => layout({ ...yard, beads: at.beads, edges: at.edges ?? [] }, slots, now, at.works);
  // The yard as it stands, whatever the time: where its platforms are.
  let stands = plan(yard);
  let picture = draw(stands, kit);
  refuel(picture.towers, quota);
  // The day opens at its start, and plays: there are wagons moving at once.
  let player = new Player(yard, log);
  player.playing = true;
  const stock = new Stock(plan(player.state, player.clock), kit, picture.sheds);

  // A plus on every gap of the track, and which of them is lit: the one the
  // pointer is over, or the one the form is open for.
  let pluses: Plus[] = [];
  let lit: Gap | undefined;
  const mark = () => {
    pluses = gaps(stands).map((gap) => plus(gap, added === 0));
    for (const { object } of pluses) picture.root.add(object);
    lit = undefined;
    host.style.cursor = "";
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
    return { w, h };
  };
  // What the first view holds. A board is three tracks deep, whatever it has,
  // and the wire runs over it: the whole picture, as the main page fits it,
  // would show the one track small, and a finger on a phone needs it large. So
  // the view holds the picture's width, towers and all, and only the depth of
  // the tracks: from the top of their board to a building's depth below them.
  const focus = () => {
    const box = picture.bounds.clone();
    box.min.z = Math.min(...stands.boards.map((b) => b.at.z));
    box.max.z = Math.max(...stands.tracks.map((t) => t.at.z)) + SHED_Z + 4;
    return box;
  };
  // on is the platform just added: the view holds it where the whole track
  // would be too small to read.
  const fit = (on?: Point) => {
    const { w, h } = size();
    view.fit(focus(), w, h, [note, bar]);
    if (on && view.camera.zoom < LEGIBLE) view.look(new THREE.Vector3(on.x, 0, on.z), LEGIBLE);
  };
  const render = () => view.render(renderer, labels);

  const say = () => {
    const said = `a made-up yard · ${hint}`;
    note.textContent = why ? `${said} · ${lighter(why)}` : said;
  };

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
    stale = true;
  });

  // The gap a place on the page is on. A plus first: the square a finger is
  // given round it (src/edit.ts), tested on the page and not on the ground, so
  // it is the same size at any zoom. Then the track itself: the ground there is
  // where the camera's ray through the place meets the ground's plane.
  const floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const over = (at: Spot): Gap | undefined => {
    const marks = pluses.map((p): Mark => {
      const spot = view.spot(new THREE.Vector3(p.gap.at.x, 0, p.gap.at.z));
      return { gap: p.gap, x: spot.clientX, y: spot.clientY - LIFT };
    });
    const on = pressed(marks, { x: at.clientX, y: at.clientY });
    if (on) return on.gap;
    const hit = view.aim(at).ray.intersectPlane(floor, new THREE.Vector3());
    return hit === null ? undefined : between(stands, { x: hit.x, z: hit.z });
  };
  const light = (gap: Gap | undefined) => {
    if (key(gap) === key(lit)) return;
    lit = gap;
    for (const p of pluses) p.element.classList.toggle("hot", key(p.gap) === key(gap));
    host.style.cursor = gap ? "pointer" : "";
  };

  // The gap the form is open for.
  let chosen: Gap | undefined;
  // Why a name is refused, in the place of what a name is; nothing to say puts
  // that back.
  const what = help.textContent;
  const refused = (reason?: string) => {
    help.textContent = reason ?? what;
    help.classList.toggle("error", reason !== undefined);
    named.setAttribute("aria-invalid", String(reason !== undefined));
  };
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
  const open = (gap: Gap, at: Spot) => {
    focusing = true;
    // The form is open for it already: what is typed stays.
    if (key(chosen) === key(gap)) return;
    chosen = gap;
    light(gap);
    where.textContent = `Between ${gap.after} and ${gap.before}`;
    named.value = "";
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

  // A tap or a click, not the end of a drag or a pinch: one pointer, up where
  // it went down. A second finger is not the first pointer, so a pinch is none.
  // On a gap it opens the form, anywhere else it closes it.
  let down: { x: number; y: number } | undefined;
  host.addEventListener("pointerdown", (e) => {
    down = e.isPrimary && e.button === 0 ? { x: e.clientX, y: e.clientY } : undefined;
  });
  host.addEventListener("pointercancel", () => (down = undefined));
  host.addEventListener("click", () => {
    if (focusing && chosen) named.focus({ preventScroll: true });
    focusing = false;
  });
  host.addEventListener("pointerup", (e) => {
    const from = down;
    down = undefined;
    if (!from || Math.hypot(e.clientX - from.x, e.clientY - from.y) > (e.pointerType === "mouse" ? SLOP : TOUCH_SLOP)) return;
    const gap = over(e);
    if (gap) open(gap, e);
    else shut();
  });
  // A mouse over a plus lights it, until a form is open or a drag begins. A
  // finger has no hover: the plus is there to be seen.
  host.addEventListener("pointermove", (e) => {
    if (chosen === undefined && e.pointerType === "mouse") light(e.buttons === 0 ? over(e) : undefined);
  });
  host.addEventListener("pointerleave", () => {
    if (chosen === undefined) light(undefined);
  });
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape") shut();
  });
  cancel.addEventListener("click", shut);
  named.addEventListener("input", () => refused());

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

  // The day played again from what the visitor made: the yard is drawn anew
  // where its structure changed, as the main page does for a yard that grew,
  // and the replay starts from the window's start, playing. The track is longer
  // by a platform, so it is fitted to the window again, as at the start, and the
  // new platform is in view, on a phone too.
  const add = (next: Description, gap: Gap, name: string) => {
    description = next;
    added++;
    ({ yard, log, layout: slots, quota } = play(description, pageAlias));
    // A label is an element of the page: it goes with its object.
    picture.root.traverse((o) => {
      if (o instanceof CSS2DObject) o.element.remove();
    });
    scene.remove(picture.root);
    stands = plan(yard);
    picture = draw(stands, kit);
    mark();
    scene.add(picture.root);
    stock.house(picture.sheds);
    view.shine(picture.bounds);
    refuel(picture.towers, quota);
    // The speed the visitor chose stays.
    const speed = player.speed;
    player = new Player(yard, log);
    player.speed = speed;
    player.playing = true;
    seek(player.from);
    fit(stands.platforms.find((p) => p.key === `${gap.depot}/${gap.flow}/${name}`)?.at);
  };
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    if (chosen === undefined) return;
    const { depot, flow, after, before } = chosen;
    const kind = new FormData(form).get("kind") as Kind;
    const name = named.value.trim();
    try {
      add(addStage(description, { depot, flow, after, before, kind, name }), chosen, name);
    } catch (err) {
      if (!(err instanceof Refusal)) throw err;
      refused(err.message);
      named.focus({ preventScroll: true });
      return;
    }
    shut();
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
