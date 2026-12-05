// The page of a drawing: the yard as a plan of its tracks (?view=plan) or as
// the graph of its day (?view=graph), in yardr's own colours and type. It is
// the page main.ts is, without the picture: the same yard from source.ts,
// the same replay and bar, the same card, and, served by scripts/serve.mjs,
// the same feed. What is drawn is the view's (planview.ts, graphview.ts);
// here are the head, the bar, the card and the frames.

import { choose, chosen, system } from "./night";
import type { ViewName } from "./boot";
import { agreed, ASKING, brief, card, missing, NEEDS_LIVE, NO_ANSWER } from "./card";
import { listen, served } from "./fault";
import { GraphView } from "./graphview";
import { tally } from "./plan";
import { PlanView } from "./planview";
import { Player, SPEEDS } from "./player";
import { line, outgrown } from "./replay";
import { cues, Sound } from "./sound";
import { events, files, OWN, snapshot, type Snapshot } from "./source";
import "./dusk.css";
import type { Card, Detail } from "./card";
import type { State, YardEvent } from "./replay";
import type { Bead, Yard } from "./yard";

// How a view is shown a state: moved to from the one before, or put there.
// left are the beads an advance took past the end of their line.
export interface How {
  tween: boolean;
  left?: ReadonlySet<string>;
}

// What a view asks of the page.
export interface Page {
  // Where the view draws: it scrolls when the drawing is larger.
  sheet: HTMLElement;
  // Whether the reader asked for less motion.
  calm(): boolean;
  // The tip at a pointer, or none.
  tip(text: string | undefined, at?: { clientX: number; clientY: number }): void;
  // A bead's card.
  open(bead: Bead): void;
  // Stand the replay at a time of the yard.
  seek(clock: number): void;
}

// The window of the yard's time a view draws, and where the clock is in it.
export interface Clock {
  from: number;
  to: number;
  at: number;
}

export interface View {
  // The yard changed what it is built of, or the page its size.
  lay(yard: Yard): void;
  // The window's events, all of them, when they are first known and when
  // the feed added to them.
  log(events: readonly YardEvent[], beads: readonly Bead[]): void;
  show(state: State, how: How): void;
  // One frame: what moves, moves.
  frame(dt: number, clock: Clock | undefined): void;
}

const NAMES: Record<ViewName, string> = { plan: "plan", graph: "graph" };
// What each drawing is, in a line under the head.
const LEDES: Record<ViewName, string> = {
  plan: "Every line a flow, every chip a bead. A bead that needs you waits on a siding.",
  graph: "The day as it ran: time to the right, a bead's line through its stages.",
};

const base = import.meta.env.BASE_URL;
const byId = (id: string) => document.getElementById(id)!;

// The yard's clock, in the reader's own time.
const time = new Intl.DateTimeFormat(undefined, { weekday: "short", hour: "2-digit", minute: "2-digit", second: "2-digit" });
const dated = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });
const when = (iso: string) => (Number.isNaN(Date.parse(iso)) ? iso : dated.format(Date.parse(iso)));

function tag<K extends keyof HTMLElementTagNameMap>(name: K, cls = "", text = ""): HTMLElementTagNameMap[K] {
  const e = document.createElement(name);
  if (cls !== "") e.className = cls;
  if (text !== "") e.textContent = text;
  return e;
}

export async function open(name: ViewName) {
  document.documentElement.dataset.view = name;
  // Day or night, as the picture has it (night.ts): the stylesheet's colours
  // turn on the root, before anything is drawn.
  const dusk = byId("night");
  const turned = (dark: boolean) => {
    document.documentElement.toggleAttribute("data-day", !dark);
    dusk.setAttribute("aria-pressed", String(dark));
  };
  turned(chosen() ?? system.matches);
  dusk.addEventListener("click", () => {
    const dark = document.documentElement.hasAttribute("data-day");
    choose(dark);
    turned(dark);
  });
  system.addEventListener("change", () => {
    if (chosen() === undefined) turned(system.matches);
  });
  document.title = `signalbox · ${NAMES[name]}`;
  const host = byId("yard");
  const tip = byId("tip");
  const side = byId("card");
  const note = byId("note");
  const bar = byId("bar");
  const play = byId("play");
  const live = byId("live");
  const speeds = byId("speeds");
  const mute = byId("sound");
  const scrub = byId("scrub") as HTMLInputElement;
  const clock = byId("clock");
  const current = byId("event");

  // The head: what the page is, and the yard in four counts.
  const head = tag("header", "head");
  const title = tag("div", "title");
  title.append(tag("b", "", "signalbox"), tag("span", "slash", "/"), tag("span", "name", NAMES[name]));
  const lede = tag("p", "lede", LEDES[name]);
  const counts = tag("div", "counts");
  const count = (tone: string, word: string) => {
    const item = tag("span", `count ${tone}`);
    const n = tag("b", "", "0");
    item.append(tag("i", "led"), n, tag("span", "", word));
    counts.append(item);
    return { item, n };
  };
  const counted = { work: count("work", "at work"), wait: count("wait", "wait on you"), fault: count("fault", "stopped"), stand: count("stand", "standing") };
  head.append(title, lede, counts);
  const sheet = tag("div", "sheet");
  host.append(head, sheet);

  try {
    listen();
    const api = await snapshot().catch((err: unknown) => {
      served(true);
      throw err;
    });
    served(api !== undefined);
    const own = api ? undefined : await files(OWN);
    const demo = !api && !own;
    const dir = own ? OWN : base;
    byId("demo").hidden = !demo;
    let { yard } = api ?? own ?? (await files(base))!;
    const log = api ? api.log : await events(dir);

    const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
    // The card of a bead, as main.ts has it: the snapshot's bead at once,
    // and what the yard answers when a script serves the page.
    let turn = 0;
    const put = (c: Card) => {
      const facts = tag("dl");
      for (const [what, value] of c.facts) facts.append(tag("dt", "", what), tag("dd", "", value));
      const shutter = tag("button", "shut", "Close");
      shutter.type = "button";
      shutter.addEventListener("click", shut);
      side.replaceChildren(shutter, tag("div", "id", c.id), tag("h2", "", c.title));
      if (c.facts.length > 0) side.append(facts);
      if (c.body !== "") side.append(tag("p", "body", c.body));
      for (const n of c.notes) side.append(tag("h3", "", n.head), tag("p", "", n.text));
      if (c.remark !== "") side.append(tag("p", "remark", c.remark));
      side.scrollTop = 0;
      side.hidden = false;
    };
    const openCard = async (bead: Bead) => {
      if (bead.title === undefined) return;
      const mine = ++turn;
      if (!api) return put(brief(bead, when, NEEDS_LIVE));
      put(brief(bead, when, ASKING));
      let next: Card;
      try {
        const response = await fetch(`${base}api/bead/${encodeURIComponent(bead.id)}`);
        if (response.status === 404) next = missing(bead.id);
        else if (!response.ok) throw new Error(`api/bead: ${response.status}`);
        else next = card(agreed((await response.json()) as Detail, bead), when);
      } catch {
        next = brief(bead, when, NO_ANSWER);
      }
      if (mine === turn) put(next);
    };
    function shut() {
      turn++;
      side.hidden = true;
    }
    window.addEventListener("keydown", (e) => {
      if (e.key === "Escape") shut();
    });

    let seekTo: (clock: number) => void = () => {};
    const page: Page = {
      sheet,
      calm: () => calm.matches,
      tip: (text, at) => {
        if (text === undefined || at === undefined) {
          tip.style.display = "none";
          return;
        }
        tip.textContent = text;
        tip.style.display = "block";
        tip.style.left = `${Math.max(8, Math.min(at.clientX + 14, window.innerWidth - tip.offsetWidth - 8))}px`;
        tip.style.top = `${Math.max(8, Math.min(at.clientY + 14, window.innerHeight - tip.offsetHeight - 8))}px`;
      },
      open: (bead) => void openCard(bead),
      seek: (at) => seekTo(at),
    };
    const view: View = name === "plan" ? new PlanView(page) : new GraphView(page);
    view.lay(yard);

    const told = (beads: readonly Bead[]) => {
      const t = tally(yard, beads);
      const say = (c: { item: HTMLElement; n: HTMLElement }, n: number) => {
        c.n.textContent = String(n);
        c.item.classList.toggle("none", n === 0);
      };
      say(counted.work, t.work);
      say(counted.wait, t.wait + t.held);
      say(counted.fault, t.fault);
      say(counted.stand, t.stand);
    };
    const still: State = { beads: yard.beads, sessions: {}, edges: yard.edges ?? [], works: {} };

    const first = log && new Player(yard, log, api && Date.parse(yard.taken_at));
    if (api) first?.follow();
    let frame: (dt: number) => void;
    let state = () => still;
    const hint = name === "graph" ? "drag across the graph to move the clock" : "a chip opens its bead";

    if (first) {
      let player = first;
      state = () => player.state;
      let skew = api ? Date.parse(yard.taken_at) - Date.now() : 0;
      const now = () => Date.now() + skew;
      let fed = false;
      // The window's events as the view has them: the snapshot's, and the
      // feed's after them.
      let window_: YardEvent[] = [...log.events];
      let cast: Bead[] = [...log.beads, ...yard.beads];
      view.log(window_, cast);
      const present = (how: How) => {
        view.show(player.state, how);
        told(player.state.beads);
      };
      document.body.classList.add("replay");
      bar.hidden = false;
      const sound = new Sound(
        () => window.localStorage,
        () => new AudioContext(),
      );
      const bars = () => {
        mute.setAttribute("aria-pressed", String(sound.on));
        play.textContent = player.playing ? "Pause" : "Play";
        live.textContent = fed || !player.live ? "Live" : "Live · no feed";
        live.setAttribute("aria-pressed", String(player.live));
        scrub.max = String(player.to - player.from);
        for (const b of speeds.querySelectorAll("button")) b.setAttribute("aria-pressed", String(Number(b.dataset.speed) === player.speed));
        scrub.value = String(player.clock - player.from);
        scrub.style.setProperty("--at", `${((player.clock - player.from) / Math.max(player.to - player.from, 1)) * 100}%`);
        clock.textContent = time.format(player.clock);
        current.textContent = player.shown ? line(player.shown) : "";
      };
      for (const x of SPEEDS) {
        const b = tag("button", "", `${x}x`);
        b.type = "button";
        b.dataset.speed = String(x);
        b.addEventListener("click", () => {
          player.speed = x;
          bars();
        });
        speeds.append(b);
      }
      const seek = (at: number) => {
        player.live = false;
        player.seek(at);
        present({ tween: false });
        bars();
      };
      seekTo = seek;
      play.addEventListener("click", () => {
        if (player.live) {
          player.live = false;
          player.playing = false;
        } else {
          if (!player.playing && player.clock >= player.to) seek(player.from);
          player.playing = !player.playing;
        }
        bars();
      });
      mute.addEventListener("click", () => {
        sound.set(!sound.on);
        bars();
      });
      for (const touch of ["pointerup", "keydown"]) window.addEventListener(touch, () => sound.wake());
      scrub.addEventListener("input", () => seek(player.from + Number(scrub.value)));

      const noted = () => {
        const span = api ? `following the yard, events since ${time.format(player.from)}` : `${window_.length} events, ${time.format(player.from)} to ${time.format(player.to)}`;
        note.textContent = `${demo ? "a made-up yard · " : ""}${yard.depots.length} depots · ${span} · ${hint}`;
      };

      if (api) {
        live.hidden = false;
        live.addEventListener("click", () => {
          player.extend(now());
          player.follow();
          present({ tween: false });
          bars();
        });
        // A new snapshot in place of the one the page has: see main.ts.
        const adopt = (next: Snapshot) => {
          const before = player;
          yard = next.yard;
          skew = Date.parse(yard.taken_at) - Date.now();
          player = new Player(yard, next.log, now());
          window_ = [...next.log.events];
          for (const event of before.after(player.seq)) {
            if (player.append(event)) window_.push(event);
          }
          cast = [...next.log.beads, ...yard.beads];
          player.speed = before.speed;
          if (before.live) player.follow();
          else {
            player.seek(before.clock);
            player.playing = before.playing;
          }
          view.lay(yard);
          view.log(window_, cast);
          present({ tween: before.live });
          noted();
          bars();
        };
        let asking = false;
        let again = false;
        const refresh = async () => {
          again = true;
          if (asking) return;
          asking = true;
          try {
            while (again) {
              again = false;
              const next = await snapshot();
              if (next) adopt(next);
            }
          } catch (err) {
            console.warn(err);
          } finally {
            asking = false;
          }
        };
        const hear = () => {
          const feed = new EventSource(`${base}api/feed?after=${player.seq}`);
          feed.onopen = () => {
            fed = true;
            bars();
          };
          feed.onmessage = (message) => {
            const event = JSON.parse(message.data as string) as YardEvent;
            if (!player.append(event)) return;
            window_.push(event);
            view.log(window_, cast);
            if (outgrown(event, player.world)) void refresh();
          };
          feed.addEventListener("reset", () => void refresh());
          feed.onerror = () => {
            fed = false;
            bars();
            if (feed.readyState !== EventSource.CLOSED) return;
            feed.close();
            setTimeout(hear, 3000);
          };
        };
        hear();
      }

      frame = (dt) => {
        if (api) player.extend(now());
        if (player.playing) {
          const passed = player.advance(dt);
          for (const cue of cues(passed)) sound.play(cue);
          if (passed.length > 0) {
            const left = new Set(passed.filter((e) => e.kind === "advanced").map((e) => e.bead ?? ""));
            present({ tween: true, left });
          }
          if (api && !player.live && player.clock >= player.to) player.follow();
          bars();
        }
        view.frame(dt, { from: player.from, to: player.to, at: player.clock });
      };
      present({ tween: false });
      bars();
      noted();
    } else {
      view.log([], yard.beads);
      view.show(still, { tween: false });
      told(still.beads);
      frame = (dt) => view.frame(dt, undefined);
      note.textContent = `${demo ? "a made-up yard · " : ""}${yard.depots.length} depots · ${yard.beads.length} open beads · as of ${yard.taken_at.replace("T", " ").replace("Z", " UTC")}`;
    }

    // The page's size is the drawing's width: laid again, and shown as it
    // stands.
    let width = sheet.clientWidth;
    new ResizeObserver(() => {
      if (sheet.clientWidth === width) return;
      width = sheet.clientWidth;
      view.lay(yard);
      view.show(state(), { tween: false });
    }).observe(sheet);
    calm.addEventListener("change", () => view.show(state(), { tween: false }));
    // A click beside the card closes it.
    document.addEventListener("pointerup", (e) => {
      // A drawing may hold the pointer while it is down: what lies under it
      // says what was clicked, not who holds it.
      const target = document.elementFromPoint(e.clientX, e.clientY) ?? e.target;
      if (target instanceof Element && !side.contains(target) && target.closest("[data-bead]") === null) shut();
    });

    let before = performance.now();
    const run = (t: number) => {
      const dt = Math.min((t - before) / 1000, 0.1);
      before = t;
      frame(dt);
      requestAnimationFrame(run);
    };
    requestAnimationFrame(run);
    document.body.dataset.ready = "true";
  } catch (err) {
    console.error(err);
    note.textContent = err instanceof Error ? err.message : String(err);
  }
}
