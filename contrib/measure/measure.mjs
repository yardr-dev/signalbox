#!/usr/bin/env node
// Read a built page's boxes at a width, with a mouse or with touch.
//
//   node contrib/measure/measure.mjs <spec.json>
//
// It serves the built directories of the spec on a free loopback port and starts one
// headless Chrome. For each case it opens the page at the case's size, in a tab of its
// own, and reads one element, the target, and what is in it, the items: where each one
// stands, which row of the wrapped items it is in, whether the target scrolls, which
// items overlap, and what lies outside the window. Before it reads, a case can set the
// colour scheme, scrub the replay, zoom at a point and tap. Node 22 or newer, no
// dependencies. It stops Chrome and the server itself, at the end and on SIGINT or SIGTERM.
//
// Every case runs in UTC, whatever zone the machine is in (Emulation.setTimezoneOverride):
// a page shows its clock in its reader's own time, so `#clock` then reads as the `at` of
// the sandbox's address does.
//
// Each case is a private window, a browser context of its own: what a page keeps in its storage
// (a tap on the night switch is kept) is gone with the case, and the next page does not find it.
//
// Run it under `env -i` with HOME (a directory of its own) and PATH set, so that the
// Chrome it starts has nothing of your session's: .yardr/depot.md has a line to copy.
//
// The spec is JSON:
//   { chrome?, profile?, shots?, roots: { name: dir }, out, cases: [ ...case ] }
//   chrome   the Chrome to start: this, else $CHROME, else the macOS path. The first of
//            them that is named is the one used, and it has to be there.
//   profile  Chrome's profile directory. Without one it is a temporary directory, removed
//            at the end. A profile named here is never removed, and keeps Chrome's own state
//            for the next run, but no page's storage: every case is a private window.
//   shots    the directory for the PNGs the cases ask for (default: the one `out` is in).
//   roots    the built directories to serve, each under a name: { "dist": "dist" }.
//   out      the result file.
//
// A case is:
//   { build, page, w, h, touch?, scheme?, scrub?, zoom?, tap?, target, items?, scroll?, shot?, shotEnd? }
//   build    the name of a root.
//   page     a file of that build, `sandbox.html`, with a query after it if the page takes one.
//   w, h     the window, in CSS pixels.
//   touch    true: mobile emulation with touch on, so that `(pointer: coarse)` is true.
//            Otherwise a mouse.
//   scheme   "light" or "dark": what the page reads (prefers-color-scheme) as, set before it
//            loads. Without it the page reads the system's.
//   scrub    whole milliseconds after the replay's start: #scrub is set to it and gets an input
//            event. The range has to take it as it is, so a number past its max, or between two
//            of its steps, is an error that says what the range is.
//   zoom     { x, y, deltaY }: a turn of the wheel at the point x, y of the window (CSS px from
//            its top left), sent to the element that stands there. Negative deltaY zooms in.
//   tap      { x, y } or { item, dx?, dy? }: a touch (with `touch`) or a click of the left
//            button of the mouse at a point: x, y, or the centre of the first element that the
//            selector item matches, moved by dx and dy (0 if not given). The item gets 10 s to
//            have a box, and one that lies out of the window, in a bar that scrolls, is scrolled
//            in by as little as it takes.
//   target   a CSS selector for the element to measure (the first one it matches).
//   items    a CSS selector, run inside the target, for the boxes to read.
//            Default: the target's children.
//   scroll   true: also scroll the target to its end, and say where the last item lies.
//   shot     a PNG file name: a screenshot of the window.
//   shotEnd  a PNG file name: the same, with the target scrolled to its end.
// A case with scrub, zoom or tap waits for the page to say it is ready (body[data-ready], which
// both pages set last, once their listeners are on) and settles: the fonts are in, two frames have
// gone and 250 ms. Then it does them in that order, settling after each. The target is waited for
// after them, for it may show only after a tap (the arrivals board). A case with none of them
// does not wait for body[data-ready].
//
// The result is a JSON array with one row for each case, in order. A row has:
//   case     the case as given.
//   window   { w, h }: innerWidth and innerHeight, as the page sees them. With touch, a page
//            with no viewport meta tag is laid out about 980 wide, as on a phone, and the
//            height grows with it: 981 x 1830 for a window of 375 x 700. What lies outside
//            is judged against this window.
//   coarse   matchMedia("(pointer: coarse)").matches, read back from the page.
//   dark     matchMedia("(prefers-color-scheme: dark)").matches, read back from the page.
//   clock    the text of #clock after the case's actions, or null where the page has none.
//   url      location.href after the case's actions: the address the page ended on.
//   target   { matches, l, t, r, b, w, h, scrollWidth, clientWidth, overflowX, class }: how
//            many elements the selector matched, the box of the first (edges and size in px,
//            from the window's top left), its scroll and client widths, its computed
//            overflow-x, and its class attribute ("" if it has none). scrollWidth is larger
//            than clientWidth with `overflow: visible` too, so it does not say that the target
//            scrolls: `end` does.
//   rows     how many rows the items stand in.
//   items    { item, l, t, r, b, w, h, row } for each item, in document order. Rows count
//            from 1 at the top. Row 0 is an item with no box (display: none), and it has
//            no edges.
//   outside  { item, sides } for each item that lies past an edge of the window. sides is
//            left, right, top or bottom, one string.
//   overlaps [i, j] for each pair of items whose boxes share more than half a pixel both across
//            and down, by the numbers of the items (1 for the first, in document order). Boxes
//            that touch do not overlap, an item with no box overlaps none, and an item that
//            lies inside another overlaps it.
//   end      with `scroll`: { scrollLeft, last, l, t, r, b, w, h, inside }. scrollLeft is
//            where the target stood after it was set to its end: 0 means it does not
//            scroll. last is the last item that has a box, and inside is whether it lies
//            in the window then.
//   error    why the case could not be measured, or measured wrong (touch was asked for
//            and the page reads a mouse, or the other way round; a scheme was asked for and
//            the page reads the other: each is said, with "; " between). The other cases
//            still run.
// The exit code is 0 when every case was measured, 1 when one was not or Chrome would not
// start, and 2 when the spec is wrong, which is said before Chrome starts.
//
// Chrome's flags, and why each is there:
//   --headless=new
//       Chrome itself without a window, not the older headless shell.
//   --remote-debugging-port=0
//       A port that Chrome picks, so that it cannot meet one that is taken. Chrome writes
//       it to DevToolsActivePort in the profile, and the script reads it there. A profile
//       that ran before holds the port of that run, so the script deletes the file first.
//   --user-data-dir=<profile>
//       A profile of its own: never your Chrome's, and never a launch that is handed to a
//       Chrome already running and ends there.
//   --no-first-run, --no-default-browser-check
//       No first-run page and no default-browser question in front of the page.
//   --enable-features=NetworkServiceInProcess
//       Without it, under `env -i`, a navigation to http://127.0.0.1 was never committed.
//   --use-mock-keychain, --password-store=basic
//       Chrome stalled without them, under `env -i`. They keep it off the macOS keychain:
//       a mock one, and a plain password store.
//   --disable-background-networking, --disable-component-update, --disable-default-apps,
//   --disable-sync, --disable-extensions, --metrics-recording-only
//       No update, sync or report traffic of Chrome's own to stall behind. agent-browser's
//       launch has these, and the three above.
//   --enable-unsafe-swiftshader
//       Lets WebGL fall back to the software renderer where Chrome has no GPU (a VM, a
//       container). A Mac with a GPU draws WebGL without it. It stays, as agent-browser's
//       launch has it, so that a page with a canvas has something to draw on there too.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const MAC_CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

const FLAGS = [
  "--headless=new", "--remote-debugging-port=0", "--no-first-run", "--no-default-browser-check",
  "--enable-features=NetworkServiceInProcess", "--use-mock-keychain", "--password-store=basic",
  "--disable-background-networking", "--disable-component-update", "--disable-default-apps", "--disable-sync",
  "--disable-extensions", "--metrics-recording-only", "--enable-unsafe-swiftshader",
];

const SPEC_KEYS = ["chrome", "profile", "shots", "roots", "out", "cases"];
const CASE_KEYS = ["build", "page", "w", "h", "touch", "scheme", "scrub", "zoom", "tap", "target", "items", "scroll", "shot", "shotEnd"];

// What a built page asks for, by the end of its name. A file of another kind goes out as bytes,
// which a browser will not run as a script or read as a style sheet.
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".glb": "model/gltf-binary",
  ".wasm": "application/wasm",
};

// How far a box may stand past an edge of the window, into the row above it, or into another
// box, before it counts: layout's rounding.
const SLACK = 0.5;
// How long Chrome gets to say where it listens, to answer a call, and for the page to say it is
// ready, for the target to show in it, and for a tapped item to have a box.
const LISTEN = 20_000;
const CALL = 30_000;
const SHOWS = 10_000;

const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const text = (value) => typeof value === "string" && value.trim() !== "";
const finite = (value) => typeof value === "number" && Number.isFinite(value);
const stat = (path) => {
  try {
    return statSync(path);
  } catch {
    return null;
  }
};
const isDir = (path) => stat(path)?.isDirectory() === true;
const isFile = (path) => stat(path)?.isFile() === true;

// The file of a build that a path in it names, or null. A path that leaves the build is no
// file of it, and none names the build's index.html.
function fileOf(root, path) {
  const file = resolve(root, path.replace(/^\/+/, "") || "index.html");
  return file.startsWith(root + sep) && isFile(file) ? file : null;
}

// The part of a case's page that is a path, before its query or fragment.
const pathOf = (page) => page.split(/[?#]/)[0];

// The row each box stands in: 1 for the topmost, 0 for an item with no box (null: it is not
// shown). The boxes are taken from the top edge down, and one starts a new row where it begins
// at or below the bottom of the row so far. It is not the top edges that are compared, for items
// centred in a row differ in height and so in top: a 48px button and a 16px slider in one row
// have tops 16px apart.
export function rowsOf(boxes) {
  const rows = boxes.map(() => 0);
  const order = boxes.flatMap((box, i) => (box === null ? [] : [i])).sort((a, b) => boxes[a].t - boxes[b].t || boxes[a].l - boxes[b].l);
  let row = 0;
  let bottom = -Infinity;
  for (const i of order) {
    if (boxes[i].t >= bottom - SLACK) {
      row++;
      bottom = boxes[i].b;
    } else bottom = Math.max(bottom, boxes[i].b);
    rows[i] = row;
  }
  return rows;
}

// The pairs of items whose boxes overlap, by their numbers (1 for the first, in document order):
// the boxes share more than layout's rounding both across and down, as rowsOf takes a box into the
// row above it. Boxes that touch do not overlap, one that lies inside another does, and an item with
// no box (null) overlaps none.
export function overlapsOf(boxes) {
  const pairs = [];
  boxes.forEach((a, i) => {
    if (a === null) return;
    for (let j = i + 1; j < boxes.length; j++) {
      const b = boxes[j];
      if (b !== null && Math.min(a.r, b.r) - Math.max(a.l, b.l) > SLACK && Math.min(a.b, b.b) - Math.max(a.t, b.t) > SLACK) pairs.push([i + 1, j + 1]);
    }
  });
  return pairs;
}

// The edges of the window that a box lies past: left, right, top, bottom.
function outside(box, win) {
  return [box.l < -SLACK && "left", box.r > win.w + SLACK && "right", box.t < -SLACK && "top", box.b > win.h + SLACK && "bottom"].filter(Boolean);
}

// The row of the result for a case, from what the page said (the answer of look): the boxes
// with the row each stands in, the items past the window's edges and the pairs that overlap,
// and the input the page took against the one the case asked for.
export function report(c, got) {
  const boxes = got.items.map(({ box }) => box);
  const rows = rowsOf(boxes);
  const past = (box) => (box === null ? [] : outside(box, got.window));
  const target = got.target;
  const row = {
    case: c,
    window: got.window,
    coarse: got.coarse,
    dark: got.dark,
    clock: got.clock,
    url: got.url,
    target: { matches: target.matches, ...target.box, scrollWidth: target.scrollWidth, clientWidth: target.clientWidth, overflowX: target.overflowX, class: target.class },
    rows: Math.max(0, ...rows),
    items: got.items.map(({ item, box }, n) => ({ item, ...box, row: rows[n] })),
    outside: got.items.flatMap(({ item, box }) => (past(box).length > 0 ? [{ item, sides: past(box).join(" ") }] : [])),
    overlaps: overlapsOf(boxes),
  };
  if (got.end !== undefined) {
    const { scrollLeft, last, box } = got.end;
    row.end = { scrollLeft, last, ...box, inside: box !== null && past(box).length === 0 };
  }
  // A page that was not given the input it was asked for says nothing of it, and measures as
  // if it had been: only the page can say what it took. Each input that was not taken is said,
  // for two can fail at once.
  const wrong = [];
  if (c.touch === true && !got.coarse) wrong.push("touch is on, but the page reads (pointer: coarse) as false: the emulation did not take");
  if (c.touch !== true && got.coarse) wrong.push("touch is off, but the page reads (pointer: coarse) as true");
  if (c.scheme !== undefined && got.dark !== (c.scheme === "dark")) wrong.push(`scheme is ${c.scheme}, but the page reads (prefers-color-scheme: dark) as ${got.dark}: the emulation did not take`);
  if (wrong.length > 0) row.error = wrong.join("; ");
  return row;
}

// A zoom is { x, y, deltaY } and a tap { x, y } or { item, dx?, dy? }. Neither holds a key but its
// own, so that a typo is refused and not dropped, and a point is two numbers, 0 or more: whether it
// is inside the window only the page can say, when the case runs.
const only = (value, keys) => isObject(value) && Object.keys(value).every((key) => keys.includes(key));
const point = (x, y) => [x, y].every((n) => finite(n) && n >= 0);
const isZoom = (zoom) => only(zoom, ["x", "y", "deltaY"]) && point(zoom.x, zoom.y) && finite(zoom.deltaY) && zoom.deltaY !== 0;
const isTap = (tap) =>
  isObject(tap) && "item" in tap
    ? only(tap, ["item", "dx", "dy"]) && text(tap.item) && ["dx", "dy"].every((key) => !(key in tap) || finite(tap[key]))
    : only(tap, ["x", "y"]) && point(tap.x, tap.y);

// What is wrong with a spec, a line for each, or [] when it can run. The files are looked for
// here too, so that Chrome does not start for a page that is not there.
export function check(spec) {
  if (!isObject(spec)) return ["the spec is not an object"];
  const bad = [];
  for (const key of Object.keys(spec)) if (!SPEC_KEYS.includes(key)) bad.push(`spec: unknown key "${key}" (${SPEC_KEYS.join(", ")})`);
  for (const key of ["chrome", "profile", "shots"]) if (key in spec && !text(spec[key])) bad.push(`spec: ${key} is not a path`);
  if (!text(spec.out)) bad.push("spec: no out (the file the result is written to)");
  const roots = isObject(spec.roots) ? spec.roots : {};
  const names = Object.keys(roots).join(", ");
  // Every case names a root, so without any there is nothing more to say about them.
  if (names === "") return [...bad, 'spec: no roots (the built directories to serve, each under a name: { "dist": "dist" })'];
  for (const [name, dir] of Object.entries(roots)) {
    if (!text(dir)) bad.push(`roots.${name}: not a path`);
    else if (!isDir(resolve(dir))) bad.push(`roots.${name}: ${resolve(dir)} is not a directory`);
  }
  if (!Array.isArray(spec.cases) || spec.cases.length === 0) return [...bad, "spec: no cases"];
  const shots = new Map();
  spec.cases.forEach((c, i) => {
    const at = `case ${i + 1}`;
    if (!isObject(c)) return void bad.push(`${at}: not an object`);
    for (const key of Object.keys(c)) if (!CASE_KEYS.includes(key)) bad.push(`${at}: unknown key "${key}" (${CASE_KEYS.join(", ")})`);
    if (!text(c.build)) bad.push(`${at}: no build (a name of roots: ${names})`);
    else if (!Object.hasOwn(roots, c.build)) bad.push(`${at}: build "${c.build}" is not in roots (${names})`);
    // A root that is no directory is said once, above: its pages are not looked for.
    const root = Object.hasOwn(roots, c.build) && text(roots[c.build]) ? resolve(roots[c.build]) : null;
    if (!text(c.page)) bad.push(`${at}: no page (a file of the build, such as index.html)`);
    else if (root !== null && isDir(root) && fileOf(root, pathOf(c.page)) === null) bad.push(`${at}: no page ${pathOf(c.page) || "index.html"} in ${root}`);
    for (const key of ["w", "h"]) if (!Number.isInteger(c[key]) || c[key] < 1) bad.push(`${at}: ${key} is not a whole number of pixels, 1 or more`);
    for (const key of ["touch", "scroll"]) if (key in c && typeof c[key] !== "boolean") bad.push(`${at}: ${key} is not true or false`);
    if ("scheme" in c && c.scheme !== "light" && c.scheme !== "dark") bad.push(`${at}: scheme is not "light" or "dark"`);
    if ("scrub" in c && !(Number.isInteger(c.scrub) && c.scrub >= 0)) bad.push(`${at}: scrub is not a whole number of milliseconds, 0 or more`);
    if ("zoom" in c && !isZoom(c.zoom)) bad.push(`${at}: zoom is not { x, y, deltaY }: a point of the window, and a turn of the wheel that is not 0`);
    if ("tap" in c && !isTap(c.tap)) bad.push(`${at}: tap is not { x, y } or { item, dx?, dy? }: a point of the window, or a CSS selector and the offset from its centre`);
    if (!text(c.target)) bad.push(`${at}: no target (a CSS selector for the element to measure)`);
    if ("items" in c && !text(c.items)) bad.push(`${at}: items is not a CSS selector`);
    for (const key of ["shot", "shotEnd"]) {
      if (!(key in c)) continue;
      if (typeof c[key] !== "string" || !/^[^/\\]+\.png$/.test(c[key])) bad.push(`${at}: ${key} is not a file name ending in .png`);
      else if (shots.has(c[key])) bad.push(`${at}: ${key} ${c[key]} is used twice (case ${shots.get(c[key])} has it)`);
      else shots.set(c[key], i + 1);
    }
  });
  return bad;
}

// The Chrome to start: the spec's, else $CHROME, else the macOS one. The first that is named is
// the one used and has to be there: a different Chrome from the one asked for would measure
// something else and say nothing.
export function chromePath(spec, env = process.env, exists = existsSync) {
  const [path, from] = spec.chrome
    ? [spec.chrome, "the spec's chrome"]
    : env.CHROME
      ? [env.CHROME, "$CHROME"]
      : [MAC_CHROME, "where Chrome is on macOS: name another in the spec's chrome or in $CHROME"];
  if (!exists(path)) throw new Error(`no Chrome at ${path} (${from})`);
  return path;
}

// The rows as JSON, with each object or array of plain values (a box, an item, a pair of items
// that overlap) on a line of its own: a result is 60 lines to read, and not 300. Only whitespace
// between tokens is joined, and a string holds no raw newline, so what is read back is what was
// written.
export function render(rows) {
  return `${JSON.stringify(rows, null, 1).replace(/\{[^{}[\]]*\}|\[[^{}[\]]*\]/g, (flat) => flat.replace(/\s*\n\s*/g, " "))}\n`;
}

// Runs in the page: it is sent as source, so it uses nothing of this file's. The target's box,
// scroll numbers and class, the items' boxes, what the page reads of the colour scheme, its clock
// and its address, and with `end` the last item's box once the target has been scrolled to its end.
// It answers { why } while there is nothing to read yet.
function look(targetSel, itemsSel, end) {
  const round = (n) => Math.round(n * 10) / 10;
  const box = (el) => {
    if (el.getClientRects().length === 0) return null;
    const b = el.getBoundingClientRect();
    return { l: round(b.left), t: round(b.top), r: round(b.right), b: round(b.bottom), w: round(b.width), h: round(b.height) };
  };
  const label = (el) => {
    const words = el.textContent.trim().replace(/\s+/g, " ");
    const name = el.localName + (el.id ? `#${el.id}` : el.classList.length > 0 ? `.${el.classList[0]}` : "");
    return words === "" ? name : `${name} "${words.length > 20 ? `${words.slice(0, 19)}...` : words}"`;
  };
  const found = document.querySelectorAll(targetSel);
  const target = found[0];
  if (target === undefined) return { why: `nothing matches ${targetSel}` };
  const at = box(target);
  if (at === null) return { why: `${targetSel} has no box (display: none?)` };
  const list = itemsSel === null ? [...target.children] : [...target.querySelectorAll(itemsSel)];
  if (list.length === 0) return { why: itemsSel === null ? `${targetSel} has no children` : `nothing in ${targetSel} matches ${itemsSel}` };
  const got = {
    window: { w: innerWidth, h: innerHeight },
    coarse: matchMedia("(pointer: coarse)").matches,
    dark: matchMedia("(prefers-color-scheme: dark)").matches,
    clock: document.querySelector("#clock")?.textContent ?? null,
    url: location.href,
    target: { matches: found.length, box: at, scrollWidth: target.scrollWidth, clientWidth: target.clientWidth, overflowX: getComputedStyle(target).overflowX, class: target.getAttribute("class") ?? "" },
    items: list.map((el) => ({ item: label(el), box: box(el) })),
  };
  if (end) {
    // Set it, and read it back: what the target took is what it scrolls.
    target.scrollLeft = target.scrollWidth;
    const last = list.filter((el) => box(el) !== null).at(-1);
    got.end = { scrollLeft: round(target.scrollLeft), last: last === undefined ? null : label(last), box: last === undefined ? null : box(last) };
    target.scrollLeft = 0;
  }
  return got;
}

// Runs in the page, as look does: the scrubber set to `ms` after the replay's start, and an input
// event for the page to hear. A range input rounds what it is given into its range and to its step,
// so it is read back: a scrub it took as another is not the one that was asked for.
function scrub(ms) {
  const el = document.querySelector("#scrub");
  if (el === null) return { why: "scrub: the page has no #scrub" };
  el.value = String(ms);
  if (Number(el.value) !== ms) return { why: `scrub: #scrub took ${el.value} for ${ms} (min ${el.min}, max ${el.max}, step ${el.step})` };
  el.dispatchEvent(new Event("input", { bubbles: true }));
  return {};
}

// Runs in the page: a turn of the wheel at a point, sent to the element that stands there. It bubbles
// up to whatever listens, as the wheel of a mouse does. A negative deltaY zooms in.
function wheel(x, y, deltaY) {
  const el = document.elementFromPoint(x, y);
  if (el === null) return { why: `zoom: ${x}, ${y} is outside the window` };
  el.dispatchEvent(new WheelEvent("wheel", { deltaY, clientX: x, clientY: y, bubbles: true, cancelable: true }));
  return {};
}

// Runs in the page: where a tap lands, as { x, y }. That is the point x, y, or with an item the centre
// of the first element it matches, moved by x, y. An item that lies out of the window, in a bar that
// scrolls (the arrivals button at phone width), is scrolled in by as little as it takes, as a swipe
// would. It answers { why } while the item has no box, and for a point outside the window, where the
// tap would reach nothing and say nothing.
function aim(item, x, y) {
  if (item !== null) {
    const el = document.querySelector(item);
    if (el === null) return { why: `tap: nothing matches ${item}` };
    if (el.getClientRects().length === 0) return { why: `tap: ${item} has no box (display: none?)` };
    el.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" });
    const b = el.getBoundingClientRect();
    x += b.left + b.width / 2;
    y += b.top + b.height / 2;
  }
  return document.elementFromPoint(x, y) === null ? { why: `tap: ${x}, ${y} is outside the window` } : { x, y };
}

// Ask `probe` every 100 ms until it answers with something, or `ms` have gone: its last answer.
async function poll(ms, probe) {
  const until = Date.now() + ms;
  for (;;) {
    const answer = await probe();
    if (answer || Date.now() >= until) return answer;
    await sleep(100);
  }
}

// A static server over the built directories, each under its name: /<name>/<path>.
function serve(roots) {
  const server = createServer((req, res) => {
    let parts = [];
    try {
      parts = decodeURIComponent(new URL(req.url, "http://x").pathname).split("/").filter(Boolean);
    } catch {}
    const file = Object.hasOwn(roots, parts[0]) ? fileOf(roots[parts[0]], parts.slice(1).join("/")) : null;
    if (file === null) return void res.writeHead(404).end();
    res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream", "cache-control": "no-store" });
    res.end(readFileSync(file));
  });
  return new Promise((ok) => server.listen(0, "127.0.0.1", () => ok(server)));
}

// Chrome's DevTools protocol over a web socket: send answers with a call's result, once waits
// for an event of a session. A call that Chrome does not answer is an error after CALL, and
// so is every call still open when Chrome closes the socket: nothing here waits for ever.
async function connect(url) {
  const ws = new WebSocket(url);
  await new Promise((ok, bad) => {
    ws.onopen = ok;
    ws.onerror = () => bad(new Error(`no connection to Chrome at ${url}`));
  });
  let ids = 0;
  const pending = new Map();
  const waiters = new Set();
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id) {
      pending.get(m.id)?.(m);
      pending.delete(m.id);
    } else for (const wait of [...waiters]) wait(m);
  };
  ws.onclose = () => {
    for (const answer of pending.values()) answer({ error: { message: "Chrome closed the connection" } });
    pending.clear();
  };
  const send = (method, params = {}, sessionId) =>
    new Promise((ok, bad) => {
      const id = ++ids;
      const timer = setTimeout(() => {
        pending.delete(id);
        bad(new Error(`${method}: no answer in ${CALL / 1000} s`));
      }, CALL);
      pending.set(id, (m) => {
        clearTimeout(timer);
        if (m.error) bad(new Error(`${method}: ${m.error.message}`));
        else ok(m.result);
      });
      ws.send(JSON.stringify({ id, method, params, sessionId }));
    });
  const once = (method, sessionId) =>
    new Promise((ok, bad) => {
      const wait = (m) => {
        if (m.method !== method || m.sessionId !== sessionId) return;
        clearTimeout(timer);
        waiters.delete(wait);
        ok(m.params);
      };
      const timer = setTimeout(() => {
        waiters.delete(wait);
        bad(new Error(`no ${method} in ${CALL / 1000} s`));
      }, CALL);
      waiters.add(wait);
    });
  return { send, once, close: () => ws.close() };
}

// One case, in a tab of its own so that the touch emulation of one cannot reach the next: its
// row of the result. Each case is a private window too, so storage does not cross between cases.
async function measure(c, cdp, url, shots) {
  const { send, once } = cdp;
  const { browserContextId } = await send("Target.createBrowserContext");
  try {
    const { targetId } = await send("Target.createTarget", { url: "about:blank", browserContextId });
    const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
    const page = (method, params) => send(method, params, sessionId);
    const evaluate = async (expression) => {
      const r = await page("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
      if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception?.description ?? r.exceptionDetails.text).split("\n")[0]);
      return r.result.value;
    };
    const read = (end) => evaluate(`(${look})(${JSON.stringify(c.target)}, ${JSON.stringify(c.items ?? null)}, ${end})`);
    // Boxes move until the fonts are in and the page has had two frames and a moment to lay out.
    const settle = () => evaluate("document.fonts.ready.then(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(ok, 250)))))");
    // What a page function answers once it has no `why` to give, asked again for up to `ms` (0: once).
    // A `why` that lasts is the error.
    const until = async (ms, ask) => {
      let why = "";
      const got = await poll(ms, async () => {
        const answer = await ask();
        if (answer.why === undefined) return answer;
        why = answer.why;
        return null;
      });
      if (got === null) throw new Error(ms > 0 ? `${why}, waited ${ms / 1000} s` : why);
      return got;
    };
    // A tap at a point or on an item: a finger with touch, else the left button of a mouse that
    // moves there first. An item gets SHOWS to have a box, and a point is where it is.
    const tap = async (t) => {
      const item = t.item ?? null;
      const [x, y] = item === null ? [t.x, t.y] : [t.dx ?? 0, t.dy ?? 0];
      const at = await until(item === null ? 0 : SHOWS, () => evaluate(`(${aim})(${JSON.stringify(item)}, ${x}, ${y})`));
      if (c.touch === true) {
        await page("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [at] });
        await page("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      } else {
        await page("Input.dispatchMouseEvent", { type: "mouseMoved", ...at });
        await page("Input.dispatchMouseEvent", { type: "mousePressed", ...at, button: "left", buttons: 1, clickCount: 1 });
        await page("Input.dispatchMouseEvent", { type: "mouseReleased", ...at, button: "left", buttons: 0, clickCount: 1 });
      }
    };
    // What the case does to the page, in the order it is done.
    const acts = [
      ["scrub", (ms) => until(0, () => evaluate(`(${scrub})(${ms})`))],
      ["zoom", ({ x, y, deltaY }) => until(0, () => evaluate(`(${wheel})(${x}, ${y}, ${deltaY})`))],
      ["tap", tap],
    ].filter(([key]) => c[key] !== undefined);
    await page("Page.enable");
    await page("Runtime.enable");
    // Touch is a phone's window (mobile) and touch events. Both are set for a mouse too, off.
    await page("Emulation.setDeviceMetricsOverride", { width: c.w, height: c.h, deviceScaleFactor: 1, mobile: c.touch === true });
    await page("Emulation.setTouchEmulationEnabled", { enabled: c.touch === true, maxTouchPoints: c.touch === true ? 5 : 1 });
    // UTC for every case, and the case's colour scheme where it names one: a page reads both as it
    // starts, so they are set before it is opened.
    await page("Emulation.setTimezoneOverride", { timezoneId: "UTC" });
    if (c.scheme !== undefined) await page("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: c.scheme }] });
    // The wait for the load event is set up with the navigation, so that it cannot come between.
    const [nav] = await Promise.all([page("Page.navigate", { url }), once("Page.loadEventFired", sessionId)]);
    if (nav.errorText) throw new Error(`navigate: ${nav.errorText}`);
    if (acts.length > 0) {
      // A page's listeners are on once its script has run to the end, and for both pages that is
      // after the load (main.ts awaits the yard and its models first): it says so in body[data-ready].
      const ready = await poll(SHOWS, () => evaluate('document.body?.dataset.ready === "true"'));
      if (!ready) throw new Error(`the page did not say it was ready (body[data-ready]) in ${SHOWS / 1000} s, so a scrub, zoom or tap could land before its listeners are on`);
      await settle();
      for (const [key, act] of acts) {
        await act(c[key]);
        await settle();
      }
    }
    // The target last: a page may draw it from script after the load, and a board shows only after a tap.
    await until(SHOWS, () => read(false));
    await settle();
    const got = await read(c.scroll === true);
    if (got.why !== undefined) throw new Error(got.why);
    const row = report(c, got);
    const shoot = async (name) => {
      const { data } = await page("Page.captureScreenshot", { format: "png" });
      mkdirSync(shots, { recursive: true });
      writeFileSync(join(shots, name), Buffer.from(data, "base64"));
    };
    if (c.shot) await shoot(c.shot);
    if (c.shotEnd) {
      await evaluate(`(() => { const el = document.querySelector(${JSON.stringify(c.target)}); el.scrollLeft = el.scrollWidth; return new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))); })()`);
      await shoot(c.shotEnd);
    }
    return row;
  } finally {
    // Disposing of the context closes its tab too.
    await send("Target.disposeBrowserContext", { browserContextId }).catch(() => {});
  }
}

async function main() {
  const [file] = process.argv.slice(2);
  if (file === undefined) {
    console.error("usage: node contrib/measure/measure.mjs <spec.json>");
    process.exit(2);
  }
  let spec;
  try {
    spec = JSON.parse(readFileSync(file, "utf8"));
  } catch (err) {
    console.error(`measure: ${file}: ${err.message}`);
    process.exit(2);
  }
  const problems = check(spec);
  if (problems.length > 0) {
    for (const problem of problems) console.error(`measure: ${file}: ${problem}`);
    process.exit(2);
  }
  let chrome;
  try {
    chrome = chromePath(spec);
  } catch (err) {
    console.error(`measure: ${err.message}`);
    process.exit(1);
  }
  const roots = Object.fromEntries(Object.entries(spec.roots).map(([name, dir]) => [name, resolve(dir)]));
  const out = resolve(spec.out);
  const shots = resolve(spec.shots ?? dirname(out));
  mkdirSync(dirname(out), { recursive: true });

  // What is started is stopped by the handle held on it: the server, Chrome, and a profile this
  // script made. One that the spec named is left as it was.
  const made = spec.profile === undefined;
  const profile = made ? mkdtempSync(join(tmpdir(), "measure-")) : resolve(spec.profile);
  mkdirSync(profile, { recursive: true });
  // A profile that ran before holds the port of that run: the file read below is to be this one's.
  rmSync(join(profile, "DevToolsActivePort"), { force: true });
  const server = await serve(roots);
  const port = server.address().port;
  const child = spawn(chrome, [...FLAGS, `--user-data-dir=${profile}`, "about:blank"], { stdio: "ignore" });
  let spawned = null;
  child.on("error", (err) => (spawned = err));
  const gone = () => child.exitCode !== null || child.signalCode !== null;
  let cdp;
  let stopped = false;
  const stop = async () => {
    if (stopped) return;
    stopped = true;
    cdp?.close();
    child.kill();
    server.close();
    server.closeAllConnections();
    // Chrome gets a moment to go, and then it is made to. A profile is removed once Chrome is not
    // writing in it.
    await poll(5000, () => gone());
    if (!gone()) child.kill("SIGKILL");
    if (made) rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  };
  process.on("exit", () => child.kill());
  for (const [signal, code] of [["SIGINT", 130], ["SIGTERM", 143]]) process.on(signal, () => void stop().then(() => process.exit(code)));

  let failed = 0;
  try {
    // Chrome says where it listens in DevToolsActivePort, in its profile.
    const active = join(profile, "DevToolsActivePort");
    const at = await poll(LISTEN, () => {
      if (spawned !== null) throw spawned;
      let found = null;
      try {
        const [where, path] = readFileSync(active, "utf8").trim().split("\n");
        if (path) found = { where, path };
      } catch {}
      if (found === null && gone()) throw new Error(`Chrome exited (${child.exitCode ?? child.signalCode}) before it said where it listens: is ${profile} in use by another Chrome?`);
      return found;
    });
    if (at === null) throw new Error(`Chrome did not say where it listens in ${LISTEN / 1000} s`);
    cdp = await connect(`ws://127.0.0.1:${at.where}${at.path}`);
    console.log(`measure: chrome pid ${child.pid}, server on 127.0.0.1:${port}`);
    const rows = [];
    for (const [n, c] of spec.cases.entries()) {
      let row;
      try {
        row = await measure(c, cdp, new URL(`${c.build}/${c.page}`, `http://127.0.0.1:${port}/`).href, shots);
      } catch (err) {
        row = { case: c, error: err.message };
      }
      if (row.error !== undefined) failed++;
      rows.push(row);
      const what = `case ${n + 1}: ${c.build}/${c.page} ${c.w}x${c.h} ${c.touch ? "touch" : "mouse"}`;
      if (row.error !== undefined) console.error(`${what}: ${row.error}`);
      else console.log(`${what}: ${row.rows} ${row.rows === 1 ? "row" : "rows"}, ${row.items.length} items, ${row.outside.length} outside, ${row.overlaps.length} overlapping, coarse ${row.coarse}`);
    }
    writeFileSync(out, render(rows));
    console.log(`measure: ${rows.length} ${rows.length === 1 ? "case" : "cases"}, ${failed} failed -> ${out}`);
  } catch (err) {
    console.error(`measure: ${err.message}`);
    failed = Math.max(failed, 1);
  } finally {
    await stop();
  }
  process.exit(failed > 0 ? 1 : 0);
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
