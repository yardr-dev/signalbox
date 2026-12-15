#!/usr/bin/env node
// Serve the page and let it follow a yard as it runs.
//
//   node scripts/serve.mjs [--host 127.0.0.1] [--port 0] [--dir dist]
//     [--layout file] [--hide part] [--depot name] [--only depots]
//   YARDR_WEB=http://127.0.0.1:8791 names the yard's web view (yardr web
//   serve), as for the snapshot (scripts/snapshot.sh);
//   AIQUOKKA=/path/to/aiquokka the binary that says what is left of the
//   providers' quota.
//
// `--hide <part>` keeps a part back: body (a bead's body), notes (a note's
// text: heads alone), events (an event's data but its bead, kind, stages
// and group: enough to move engines, the words go), title (a bead's
// title: wagons alone, and implies body and notes, since a nameless wagon
// has no card). Repeat it, or name parts apart with commas. Nothing is
// hidden unless named.
//
// `--depot <name>` serves those depots alone: a depot not named is not in
// the snapshot, not in the feed and answers no card. Repeat it, or name
// depots apart with commas. A name that is no depot of the yard is no
// error: the yard may add it later. With no --depot, every depot shows.
//
// `--only depots` goes with --depot (it needs one): what the server sends
// holds nothing that no served depot names. Of the yard's groups, those that
// no served depot's routes or flow stages name stay back; so do the routes
// that are no served depot's own (a yard default route goes), the crew and the
// peers, the events of no served depot (one with neither a bead nor a depot
// goes), the quota (nobody is asked for it, the snapshot has none and the feed
// sends none), the slots kept for other depots, and the counts of /api/status
// and /api/badge are of the served depots alone. The events are numbered by
// this run, not the yard (number, below). Without it the server is as it was.
//
// Beside the built page (dist/) it answers five routes: three from the yard's
// web view (scripts/yard.mjs), cut down by src/project.ts, two (status, badge)
// from the last snapshot it took, and takes one report from the page. It
// starts no process of yardr's: it is one more reader of the view's JSON and
// stream.
//
//   GET /api/snapshot           the yard now, its slots, the window of its
//                               log and the providers' quota: {yard, layout,
//                               log, quota}, the four files of public/ in one
//                               answer; quota is null when nobody knows it,
//                               and log.seq is the yard's newest event,
//                               shown or not. With --only depots there is no
//                               quota, and log.seq is the number this run
//                               gave the newest event of the window
//   GET /api/status             this yard's working and waiting counts for
//                               yardr.dev's pages: {working, waiting,
//                               taken_at}, from the last snapshot taken. When
//                               none has been taken yet, or it is older than
//                               a minute, the request starts one snapshot
//                               refresh in the background, at most one at a
//                               time, and answers with what is held, without
//                               waiting; 503 when nothing is held yet.
//                               Readable from https://yardr.dev alone, and
//                               cached for thirty seconds; the counts only,
//                               no titles, ids or names. With --only depots
//                               the counts are of the served depots
//   GET /api/badge              the same counts as a shields.io endpoint
//                               badge for yardr's README: {schemaVersion: 1,
//                               label: "yard", message, color}, "<working>
//                               working · <waiting> waiting" in brightgreen
//                               while the snapshot is fresher than ten
//                               minutes. Older than that, or with none taken
//                               yet, the request waits for the refresh it
//                               starts, up to BADGE_WAIT, and answers from
//                               the snapshot it lands, so the first reader
//                               after a quiet spell sees the counts; only
//                               when the refresh fails or the bound runs out
//                               does it read "offline" in grey, never an
//                               error, so the badge never breaks. A snapshot
//                               older than a minute starts one refresh, as
//                               /api/status does, at most one at a time for
//                               concurrent visitors; live answers are cached
//                               for a minute, an offline one for ten seconds
//                               so recovery shows fast, and the route is
//                               readable from https://yardr.dev alone, as
//                               /api/status is
//   GET /api/feed?after=<seq>   server-sent events: every event of the yard
//                               after seq, each one message with its seq as
//                               the id, for as long as the page listens; and
//                               the quota when it was asked again, a message
//                               of the event "quota" with no id. With --only
//                               depots the ids are this run's numbers, and
//                               there is no quota message
//   GET /api/bead/<id>          one bead for its card (src/card.ts): {bead,
//                               notes, hidden?}, with the bead's body and
//                               notes, less --hide; hidden names the parts
//                               kept back; 404 when the yard has no bead
//                               of that id, when --hide title keeps every
//                               card back, or when the bead has no depot:
//                               the yard's own (its journal, memories,
//                               asks), which the page never shows; with
//                               --depot, a bead of a depot not named is
//                               404 too
//   POST /api/fault             what went wrong in the page's browser
//                               (src/fault.ts): {at, what, detail, agent,
//                               screen}, answered 204 and written as one
//                               line where this script says what it does;
//                               nothing of it is kept
//
// The feed is a relay of the view's stream (/events?format=json): one line
// to the view for all who listen, and each gets what is after its own last.
// A page that reconnects says where it was (Last-Event-ID, as server-sent
// events do by themselves), so nothing is missed, across a restart of this
// script too: the script remembers nothing the page needs. A view that goes
// away is asked again, after the last event it sent, until it is back: a
// second after the first silence, twice as long after every next, up to
// thirty seconds.
//
// The slots it gives are the yard's, not the built page's: it keeps them in
// a file in the yard's home (layoutFile, below; --layout names another), which
// is not there for a yard it has not served, so that yard is laid out from
// slot 0. The layout.json beside the page is the demo's, another yard's, and
// is not read here.
//
// The quota is asked of aiquokka, a call over the network for every provider:
// once a minute at most (QUOTA_EVERY), however many pages ask and listen, and
// not at all while none does. A snapshot in between has the last answer.
//
// There is no login. Whoever reaches the port reads what the routes answer,
// so it listens on this machine alone unless --host says otherwise.
import { createReadStream, existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { homedir } from "node:os";
import { dirname, extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { place, providers } from "../src/layout.ts";
import { bead, follow, head, quota, snapshot, yardr } from "./yard.mjs";

// The milliseconds before a line that ended is tried again: the page's to
// this script, and this script's first try to the view. A try the view does
// not answer waits twice as long as the last, up to RETRY_MOST: a view that
// is restarting is back in a second, and one that is gone for the night is
// not asked every second until morning.
export const RETRY = 1000;
export const RETRY_MOST = 30_000;

// The milliseconds before the line's next try: retry, doubling with every
// try that went unanswered, up to most.
export function backoff(retry, most, tries) {
  return Math.min(retry * 2 ** tries, most);
}

// The milliseconds between two questions to aiquokka, at least; and how long
// a snapshot waits for the answer before it goes without: the feed has it
// for the page when it comes.
export const QUOTA_EVERY = 60_000;
export const QUOTA_WAIT = 3000;

// The milliseconds a status answer stays fresh: older than this, a request
// to /api/status starts one snapshot refresh in the background.
export const STATUS_EVERY = 60_000;

// The milliseconds a badge answer stays live: older than this, /api/badge
// waits for a fresh snapshot before it answers, as yardr.dev's header shows
// nothing of a snapshot older than ten minutes.
export const BADGE_EVERY = 600_000;

// The milliseconds /api/badge waits for the refresh it needs before it
// answers "offline": under shields.io's 3.5 s endpoint request timeout
// (badges/shields services/endpoint-common.js: timeout { request: 3500 }),
// which is what fetches this route — GitHub's camo proxy (CAMO_SOCKET_TIMEOUT
// default 10 s) only fetches shields' rendered badge. takeSnapshot lands
// inside this in the normal case, yard calls plus the 3 s refuel race at
// most; past it the badge answers offline and the refresh lands for the
// next visitor.
export const BADGE_WAIT = 3000;

// A report of the page's: the bytes its body may have, and the milliseconds
// a connection waits before its next one is taken.
export const FAULT_BYTES = 4096;
export const FAULT_EVERY = 1000;

// With --only depots a run's numbers start from its start time in
// milliseconds, this many to the millisecond: they stay below the first of a
// later run unless it gave more than that for every millisecond between the
// two starts.
export const PER_MS = 1000;

// The kind of a report, and the most characters of each other part that are
// written: a line of the log stays a line one can read.
const KIND = /^[a-z][a-z-]{0,31}$/;
const PARTS = { agent: 300, screen: 40, detail: 1000 };

// The line a report is written as, or nothing when it is no report. What a
// browser sent is written as text of one line: nothing in it ends the line
// or moves the terminal's cursor.
export function fault(said) {
  if (said === null || typeof said !== "object") return undefined;
  const { at, what } = said;
  if (typeof what !== "string" || !KIND.test(what)) return undefined;
  if (typeof at !== "string" || Number.isNaN(Date.parse(at))) return undefined;
  const part = {};
  for (const [name, most] of Object.entries(PARTS)) {
    if (typeof said[name] !== "string") return undefined;
    part[name] = said[name].replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, " ").trim().slice(0, most);
  }
  // When the browser says it was: the page sends its reports apart, and the
  // log has no clock of its own.
  return `signalbox: fault ${what} from ${part.agent} ${part.screen}: ${part.detail} at ${new Date(at).toISOString()}`;
}

// A bead's id, as the route takes it: it becomes a part of the path the
// view is asked for, so it has no slash and does not start with a dot.
const ID = /^[a-z0-9][a-z0-9.-]*$/;

// The parts --hide names.
const HIDABLE = new Set(["body", "notes", "events", "title"]);

// What --only names: the one thing the server can keep to.
const ONLY = new Set(["depots"]);

// What an event's data keeps with --hide events: the stages (of an advance,
// its from and to; of a created, its stage) and the group. Enough to move
// engines; the words go.
const KEPT = ["from", "to", "stage", "group"];

// An event with its words kept back: its bead, kind, stages and group, and
// no data key when none of those is there, as the yard's cut has none.
function bare(event) {
  const data = {};
  for (const key of KEPT) {
    const value = event.data?.[key];
    if (value !== undefined) data[key] = value;
  }
  const cut = { ...event };
  if (Object.keys(data).length > 0) cut.data = data;
  else delete cut.data;
  return cut;
}

// A bead with its title kept back: its wagon alone. Left out, not answered
// empty, as a hidden body is.
function untitled(bead) {
  const { title: _title, ...rest } = bead;
  return rest;
}

// The depot of every bead a snapshot carries, by id: the open ones, and
// the log's closed ones. The feed reads what the last snapshot taught.
function beadDepots(yard, log) {
  const beads = new Map();
  for (const bead of yard.beads) beads.set(bead.id, bead.depot);
  for (const bead of log.beads) beads.set(bead.id, bead.depot);
  return beads;
}

// Whether an event leaves with --depot: one of a depot not named goes. Its
// depot is the one its data names; else its bead's, from the snapshot's
// beads; else the longest depot name that prefixes the bead's id with a
// dash (yardr-hosted-34y0 is yardr-hosted's, not yardr's). One with neither
// a bead nor a depot (a crew's, a peer's, the quota's) passes, unless the
// server keeps to its depots (--only depots): those are the yard's, no
// depot's. A bead with no matching depot is cut. The snapshot's log and the
// feed both ask this, so the two cannot disagree.
function passes(event, served, beads, depots, alone = false) {
  const named = event.data?.depot;
  if (typeof named === "string") return served.has(named);
  if (typeof event.bead !== "string") return !alone;
  let depot;
  if (beads.has(event.bead)) depot = beads.get(event.bead);
  else {
    for (const name of depots) {
      if (event.bead.startsWith(`${name}-`) && (typeof depot !== "string" || name.length > depot.length)) depot = name;
    }
  }
  // A bead event that cannot be placed in a served depot is not public.
  return typeof depot === "string" && served.has(depot);
}

// The slots the page is sent with --depot: the shown depots alone, packed to
// consecutive slots 0..n-1 in the order of their stored slots, so no empty
// ground stands where a hidden depot would be. What is kept holds every
// depot's slot, so a depot shown again later gets its old place back.
function pack(depots, names) {
  return Object.fromEntries([...names].sort((a, b) => depots[a] - depots[b]).map((name, slot) => [name, slot]));
}

// The slots the page is sent with --only depots, of the served depots alone:
// the depots packed as --depot packs them, their flows and stages as they are
// kept, no peers, and the towers of the providers the cut yard names, packed
// so no empty ground stands where another's was. A kind of slot added later
// is sent nothing until it is named here. What is kept in the file holds the
// rest.
function ofDepots(slots, now, served) {
  return {
    depots: pack(slots.depots, now.depots.map((d) => d.name)),
    flows: Object.fromEntries(Object.entries(slots.flows).filter(([depot]) => served.has(depot))),
    // By `${depot}/${flow}`: a depot's name has no slash.
    stages: Object.fromEntries(Object.entries(slots.stages).filter(([flow]) => served.has(flow.slice(0, Math.max(0, flow.indexOf("/")))))),
    peers: {},
    towers: pack(slots.towers, providers(now)),
  };
}

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".glb": "model/gltf-binary",
  ".txt": "text/plain; charset=utf-8",
};

// Where the slots given to a yard are kept: in its home, which YARDR_HOME
// names as it does for yardr, else ~/.yardr. The view does not say where its
// yard's home is, so this is the one thing still read from YARDR_HOME:
// nothing of the yard is asked through it.
export function layoutFile(env = process.env) {
  return join(env.YARDR_HOME || join(homedir(), ".yardr"), "signalbox", "layout.json");
}

// The slots that file holds: none when it is not there yet.
export function recall(file) {
  return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
}

// Write them, as scripts/slots.mjs writes public/layout.json. Whole or not at
// all: a script that is stopped half-way leaves the file it found.
export function remember(file, slots) {
  mkdirSync(dirname(file), { recursive: true });
  const half = `${file}.${process.pid}.tmp`;
  writeFileSync(half, `${JSON.stringify(slots, null, 2)}\n`);
  renameSync(half, file);
}

// The routes as one request handler, and close to end what it holds open.
//   yard      {snapshot(), bead(id), head(), follow(after, signal)}: the
//             yard's answers (scripts/yard.mjs)
//   root      the directory of the built page
//   retry     milliseconds before a line that ended is tried again the
//             first time; every try after waits twice as long, up to
//             RETRY_MOST
//   memory    the slots given so far (recall); what a snapshot adds is
//             remembered while the script runs, so nothing placed moves
//   remember  keeps the slots when a snapshot added to them, for the next
//             time the script runs; without it they are forgotten then
//   quota     asks what is left of the providers' quota (scripts/yard.mjs);
//             without it nobody asks, and nobody knows
//   clock     the time in milliseconds, to count QUOTA_EVERY by
//   wait      milliseconds a snapshot waits for the quota
//   hide      the parts kept back (--hide): body, notes, events, title.
//             Nothing hidden when empty.
//   depot     the depots served (--depot). With none named, every depot
//             shows; else a depot not named is not in the snapshot, not in
//             the feed and answers no card.
//   only      what the server keeps to (--only): depots. With it, and a
//             depot named, nothing is sent that no served depot names, and
//             the events are numbered by this run; with none named, nothing
//             is served at all.
export function routes({ yard, root, retry = RETRY, memory = {}, remember, quota, clock = Date.now, wait = QUOTA_WAIT, hide = [], depot = [], only = [] }) {
  const hidden = new Set(hide);
  const served = new Set(depot);
  const alone = only.includes("depots");
  // Whether the depot cuts are made. A server that keeps to its depots makes
  // them with none named too, and then serves none: it fails closed.
  const filtered = served.size > 0 || alone;
  // The providers' quota is the whole subscription's, spent by every depot:
  // a server that keeps to its depots asks nobody for it, so nobody knows,
  // and the snapshot says nothing of it and the feed no word.
  const ask = alone ? undefined : quota;
  const listeners = new Set();
  let slots = memory;
  // What was kept last, as it is written.
  let kept = JSON.stringify(memory);
  let timer;
  // The line to the view, while someone listens: what ends it, and the last
  // sequence number it passed.
  let line;
  let cursor;
  // What the last snapshot taught the feed: the depot of every bead it
  // carried, and the yard's depot names. A filtered feed takes a snapshot
  // before opening its stream if one has not taught it yet.
  let known = filtered ? undefined : { beads: new Map(), depots: [] };
  let learning;
  // What the last snapshot taught /api/status and /api/badge: this yard's
  // working and waiting counts and when they were taken. Nothing until the
  // first snapshot has been taken. refreshing is the snapshot refresh a
  // status or badge request started, while it is on its way: at most one
  // at a time.
  let status;
  let refreshing;

  function teach(yard, log) {
    known = { beads: beadDepots(yard, log), depots: yard.depots.map((d) => d.name) };
    return known;
  }

  function learn() {
    if (known !== undefined) return Promise.resolve(known);
    if (learning === undefined) {
      learning = yard.snapshot()
        .then(({ yard: now, log }) => teach(now, log))
        .finally(() => { learning = undefined; });
    }
    return learning;
  }

  // With --only depots the page is sent numbers of this run's own, not the
  // yard's: the yard's would count, between two events of the served depots,
  // what the rest of the yard did. An event has its number from the first
  // time it is sent, in a snapshot's window or on the feed: one more than
  // the last given, and the same whenever it is sent again, so a page that
  // holds it from a snapshot is not told it twice. A run starts them from its
  // start time (PER_MS), so they are above any an earlier run gave. `yards` is
  // `ours` the other way round: it reads a page's after= back to the yard's.
  //
  // A number says when the server first sent the event, which is not always
  // the order it happened in: after a restart a page may be sent what the yard
  // does next (the feed follows from its head, answerFeed) before a snapshot
  // sends it the older events, and those take the higher numbers. A page
  // reads a window by its last event's number, and every event the feed sends
  // it has a number above any given before, so the page appends it.
  let last = Math.floor(clock() * PER_MS);
  const ours = new Map();
  const yards = new Map();

  function number(seq) {
    let n = ours.get(seq);
    if (n === undefined) {
      n = ++last;
      ours.set(seq, n);
      yards.set(n, seq);
    }
    return n;
  }

  // A window with its events numbered, oldest first as it came. log.seq is
  // the newest event's number, as a page reads where to go on from; an empty
  // window has none, as the yard's has not.
  function numbered(log) {
    const events = log.events.map((e) => ({ ...e, seq: number(e.seq) }));
    return { ...log, events, seq: events.at(-1)?.seq };
  }

  // An event as a message of the feed, its number as the id: the yard's, or
  // with --only depots this run's.
  function message(event) {
    if (!alone) return `id: ${event.seq}\ndata: ${JSON.stringify(event)}\n\n`;
    const seq = number(event.seq);
    return `id: ${seq}\ndata: ${JSON.stringify({ ...event, seq })}\n\n`;
  }

  // The last answer about the quota, null when there was none; when it was
  // asked for; the question on its way; and what went wrong last, said once.
  let fuel = null;
  let fuelled;
  let fuelling;
  let unfuelled;
  // When each connection's last report was taken.
  const reported = new WeakMap();

  const json = (res, status, body) => {
    res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
    res.end(JSON.stringify(body));
  };

  // What the view said goes to the terminal: it may name paths.
  const failed = (what, err) => console.error(`signalbox: ${what}: ${err instanceof Error ? err.message : err}`);

  // The quota, asked again when the last answer is old enough, and then sent
  // to all who listen. Whoever asks while a question is on its way waits for
  // that one. No answer is null: the levels are not known, and an older
  // answer is not passed off as now's.
  function refuel() {
    if (ask === undefined) return Promise.resolve(fuel);
    if (fuelling !== undefined) return fuelling;
    if (fuelled !== undefined && clock() - fuelled < QUOTA_EVERY) return Promise.resolve(fuel);
    fuelled = clock();
    fuelling = (async () => {
      try {
        fuel = (await ask()) ?? null;
        unfuelled = undefined;
      } catch (err) {
        fuel = null;
        const said = err instanceof Error ? err.message : String(err);
        if (said !== unfuelled) failed("quota", err);
        unfuelled = said;
      }
      fuelling = undefined;
      for (const listener of listeners) listener.res.write(`event: quota\ndata: ${JSON.stringify(fuel)}\n\n`);
      return fuel;
    })();
    return fuelling;
  }

  // Keep the slots when they are not the ones kept last. A file that cannot
  // be written does not hold the page: the slots stand while the script runs,
  // and the next snapshot tries again.
  function keep() {
    const now = JSON.stringify(slots);
    if (remember === undefined || now === kept) return;
    try {
      remember(slots);
      kept = now;
    } catch (err) {
      failed("layout", err);
    }
  }

  // The yard now, its slots, the window of its log and the quota: what
  // /api/snapshot answers, and what teaches /api/status and /api/badge.
  // All three routes take it the same way; a refresh keeps the teaching
  // for later.
  async function takeSnapshot() {
    let late;
    // A provider that hangs does not hold the page: it has the last answer.
    const soon = Promise.race([refuel(), new Promise((go) => (late = setTimeout(() => go(fuel), wait)))]);
    let [{ yard: now, log }, left] = await Promise.all([yard.snapshot(), soon]).finally(() => clearTimeout(late));
    // How far the server has read, apart from what it shows: the newest
    // seq of the yard's log events before the cut below, filtered or not,
    // so the reader has one field. Nothing names it when the log holds no
    // event. Not with --only depots: the yard's numbers are not told then,
    // and answerSnapshot gives the window's own.
    if (!alone) {
      const seqs = log.events.map((e) => e && e.seq).filter(Number.isInteger);
      log = { ...log, seq: seqs.length > 0 ? Math.max(...seqs) : undefined };
    }
    const whole = now;
    if (filtered) {
      // From the whole yard, hidden depots too: the feed reads it until
      // the next snapshot.
      teach(now, log);
      const { beads, depots } = known;
      now = {
        ...now,
        depots: now.depots.filter((d) => served.has(d.name)),
        flows: now.flows.filter((f) => served.has(f.depot)),
        // A route with no depot stays: it is no depot's. With --only depots
        // it goes: the served depots' own routes serve their stages.
        routes: now.routes.filter((r) => (r.depot === undefined ? !alone : served.has(r.depot))),
        beads: now.beads.filter((b) => served.has(b.depot)),
        // An edge with an end in a hidden bead goes.
        edges: now.edges.filter((e) => [e.from, e.to].every((end) => passes({ bead: end }, served, beads, depots))),
      };
      if (alone) {
        // Of the yard's groups the ones a served depot's routes or flow
        // stages name stay; the crew and the peers are the yard's, no
        // depot's.
        const named = new Set([...now.routes.map((r) => r.group), ...now.flows.flatMap((d) => d.flows.flatMap((f) => f.stages.map((s) => s.group)))]);
        now = { ...now, groups: now.groups.filter((g) => named.has(g.name)), crew: [], peers: [] };
      }
      log = {
        ...log,
        beads: log.beads.filter((b) => served.has(b.depot)),
        events: log.events.filter((e) => passes(e, served, beads, depots, alone)),
      };
    }
    // For /api/status and /api/badge: every depot of the yard, served or
    // not, so yardr.dev's header and the README's badge show how busy the
    // yard is. At work, and waiting on a person in decide. The yard says
    // which beads are worked: a bead a manual group holds for a person
    // (backlog, siding) has a session and is not, so it is not counted. The
    // counts alone leave: no names, titles or ids. Counted from the yard
    // before the cut above: the snapshot stays filtered. With --only depots
    // they are the served depots' own, as the page's picture is.
    const counted = alone ? now : whole;
    status = { working: counted.beads.filter((b) => b.working).length, waiting: counted.beads.filter((b) => b.stage === "decide").length, taken_at: now.taken_at };
    slots = place(now, slots);
    keep();
    // With --depot the page is sent the packed slots; without it, what is
    // kept. A depot shown again later is packed from its stored slot, so it
    // gets its old place back. With --only depots it is sent the served
    // depots' slots alone.
    let layout = slots;
    if (alone) layout = ofDepots(slots, now, served);
    else if (served.size > 0) layout = { ...slots, depots: pack(slots.depots, now.depots.map((d) => d.name)) };
    // The beads keep their working: the board reads it.
    return { yard: now, log, layout, quota: left };
  }

  async function answerSnapshot(res) {
    try {
      const { yard: now, log: taken, layout, quota: left } = await takeSnapshot();
      // The window is numbered here, as it is sent, and not as it is taken:
      // a refresh for /api/status sends none, and gives no event a number.
      const log = alone ? numbered(taken) : taken;
      let shown = hidden.has("events") ? { ...log, events: log.events.map(bare) } : log;
      if (hidden.has("title")) shown = { ...shown, beads: shown.beads.map(untitled) };
      json(res, 200, { yard: hidden.has("title") ? { ...now, beads: now.beads.map(untitled) } : now, layout, log: shown, ...(alone ? {} : { quota: left }) });
    } catch (err) {
      failed("snapshot", err);
      json(res, 502, { error: "the yard did not answer" });
    }
  }

  // A snapshot with no usable time, one dated in the future, or one older
  // than a minute is refreshed, at most one at a time: /api/status and
  // /api/badge both ask this, so either keeps the numbers live. It hands
  // back the refresh on its way, if there is one, so a caller that needs
  // it can await the same one; /api/status answers with what is held,
  // without waiting.
  function refreshIfOld() {
    const age = status === undefined ? Number.NaN : clock() - Date.parse(status.taken_at);
    if ((!Number.isFinite(age) || age < 0 || age > STATUS_EVERY) && refreshing === undefined) {
      refreshing = takeSnapshot()
        .catch((err) => failed("snapshot", err))
        .finally(() => { refreshing = undefined; });
    }
    return refreshing;
  }

  // This yard's working and waiting counts for yardr.dev's pages, from the
  // last snapshot taken. When none has been taken yet, or it is older than
  // a minute, the request starts one snapshot refresh in the background,
  // at most one at a time, and answers with what is held, without waiting.
  // Until the first snapshot there is nothing to say. The counts alone
  // leave, read from yardr.dev's pages and cached for thirty seconds.
  function answerStatus(res) {
    refreshIfOld();
    if (status === undefined) {
      res.writeHead(503, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "access-control-allow-origin": "https://yardr.dev" });
      res.end(JSON.stringify({ error: "no snapshot yet" }));
      return;
    }
    res.writeHead(200, { "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=30", "access-control-allow-origin": "https://yardr.dev" });
    res.end(JSON.stringify(status));
  }

  // The same counts as a shields.io endpoint badge for yardr's README, from
  // the last snapshot taken. While it is fresher than ten minutes the badge
  // reads "<working> working · <waiting> waiting" in brightgreen; older
  // than that, or with none taken yet, the request waits for the refresh it
  // starts, up to BADGE_WAIT, and answers from the snapshot it lands —
  // concurrent badge visitors await the same one, still at most one — so
  // the first reader after a quiet spell sees the counts. Only when the
  // refresh fails or the bound runs out does it read "offline" in grey,
  // never an error, so the badge never breaks. A snapshot older than a
  // minute but still live starts one refresh as /api/status does and
  // answers at once. The counts alone leave: live answers cached for a
  // minute, an offline one for ten seconds, so recovery shows fast.
  async function answerBadge(res) {
    const wait = refreshIfOld();
    const held = () => {
      const age = status === undefined ? Number.NaN : clock() - Date.parse(status.taken_at);
      return Number.isFinite(age) && age >= 0 && age <= BADGE_EVERY;
    };
    if (!held() && wait !== undefined) {
      let late;
      const over = new Promise((go) => (late = setTimeout(() => go(), BADGE_WAIT)));
      await Promise.race([wait, over]).finally(() => clearTimeout(late));
    }
    const live = held();
    const badge = live
      ? { schemaVersion: 1, label: "yard", message: `${status.working} working · ${status.waiting} waiting`, color: "brightgreen" }
      : { schemaVersion: 1, label: "yard", message: "offline", color: "lightgrey" };
    res.writeHead(200, { "content-type": "application/json; charset=utf-8", "cache-control": live ? "public, max-age=60" : "public, max-age=10", "access-control-allow-origin": "https://yardr.dev" });
    res.end(JSON.stringify(badge));
  }

  async function answerBead(res, id) {
    // Before anything is run.
    if (!ID.test(id)) return json(res, 400, { error: "not a bead id" });
    try {
      const found = await yard.bead(id);
      // The yard's own beads have no depot: its journal, memories, asks. The
      // page never shows them, so they are unknown here, local or not. A
      // nameless wagon has no card either: with --hide title every bead
      // is unknown here, and the page opens nothing. With --depot, a bead
      // of a depot not named is unknown too.
      if (found === undefined || !found.bead.depot || hidden.has("title") || (filtered && !served.has(found.bead.depot))) return json(res, 404, { error: "not found" });
      if (!hidden.has("body") && !hidden.has("notes")) return json(res, 200, found);
      // What is kept back is left out, not answered empty: a note without
      // text is its head alone.
      const bead = { ...found.bead };
      if (hidden.has("body")) delete bead.body;
      const notes = hidden.has("notes")
        ? found.notes.map((said) => {
            const note = {};
            if (said.author !== null && said.author !== undefined) note.author = said.author;
            if (said.at !== null && said.at !== undefined) note.at = said.at;
            return note;
          })
        : found.notes;
      const hiddenParts = ["body", "notes"].filter((part) => hidden.has(part));
      json(res, 200, { bead, notes, ...(hiddenParts.length > 0 ? { hidden: hiddenParts } : {}) });
    } catch (err) {
      failed(`bead ${id}`, err);
      json(res, 502, { error: "the yard did not answer" });
    }
  }

  // The line to the view: every event after the cursor, to each listener it
  // is new to, for as long as someone listens. The view ends its stream when
  // it is stopped, and refuses one while it is down: either way the line is
  // opened again after the last event it passed, so what happened in between
  // comes first and nothing is passed twice. Every try it does not answer
  // waits longer than the last, and says so; when an event passes again, one
  // line says the yard answered, and where from.
  async function relay(signal) {
    // Tries that went unanswered in a row, and whether the line broke since
    // an event last passed: a new line starts hopeful.
    let tries = 0;
    let broke = false;
    while (!signal.aborted) {
      try {
        // A listener that named no place follows from now: the yard's head.
        if (cursor === undefined || [...listeners].some((l) => l.last === undefined)) {
          const now = await yard.head();
          if (signal.aborted) return;
          for (const listener of listeners) listener.last ??= now;
          cursor ??= now;
        }
        const from = cursor;
        for await (const event of yard.follow(cursor, signal)) {
          // Another line has taken over, from another place.
          if (signal.aborted) return;
          if (broke) console.error(`signalbox: feed: the yard answered again, after ${from}`);
          broke = false;
          tries = 0;
          cursor = event.seq;
          const shown = hidden.has("events") ? bare(event) : event;
          // With --depot, an event of a depot not named goes to none: past
          // the cursor, but no listener's mark moves for what it never got.
          const goes = filtered && !passes(event, served, known.beads, known.depots, alone);
          // Made for the first listener that is sent it: with --only depots
          // that is when it is numbered, so one that goes to none has none.
          let said;
          for (const listener of listeners) {
            if (listener.last === undefined || event.seq <= listener.last) continue;
            if (goes) continue;
            said ??= message(shown);
            listener.res.write(said);
            listener.last = event.seq;
          }
        }
        // The view ended its stream without a word. Say so before trying
        // again; an intentional close from the last listener is not a break.
        if (signal.aborted) return;
        failed("feed", new Error("stream ended"));
        broke = true;
      } catch (err) {
        if (signal.aborted) return;
        broke = true;
        failed("feed", err);
        // A comment: the line is alive, the yard did not answer this time.
        for (const listener of listeners) listener.res.write(": the yard did not answer\n\n");
      }
      if (signal.aborted) return;
      // Longer after every silence, and sooner than never: a view that is
      // gone for the night is still asked every thirty seconds.
      const wait = backoff(retry, RETRY_MOST, tries++);
      await new Promise((go) => {
        const over = () => (clearTimeout(again), go());
        const again = setTimeout(() => (signal.removeEventListener("abort", over), go()), wait);
        signal.addEventListener("abort", over, { once: true });
      });
    }
  }

  // Bring the line to where a new listener needs it. One that is at or past
  // the cursor waits for what the line brings anyway. One that is behind it,
  // or names no place, has the line opened again: from its place, which the
  // others have passed and do not get twice.
  function tune(listener) {
    if (line !== undefined && listener.last !== undefined && cursor !== undefined && listener.last >= cursor) return;
    if (listener.last !== undefined && (cursor === undefined || listener.last < cursor)) cursor = listener.last;
    line?.abort();
    line = new AbortController();
    void relay(line.signal);
  }

  // Nobody listens: no line to the view, and no place to keep.
  function hangUp() {
    clearInterval(timer);
    timer = undefined;
    line?.abort();
    line = undefined;
    cursor = undefined;
  }

  async function answerFeed(req, res, url) {
    // Where the page was: what it saw last on this feed, else what its
    // snapshot held.
    const said = req.headers["last-event-id"] ?? url.searchParams.get("after");
    const given = said === null || said === "" ? undefined : Number(said);
    if (given !== undefined && !(Number.isSafeInteger(given) && given >= 0)) return json(res, 400, { error: "after: not a sequence number" });
    // With --only depots the page names one of this run's numbers, and the
    // yard's it stands for is where the page was. A number this run never
    // gave (an earlier run's, when the script was restarted under an open
    // page; 0, of a page with no event yet) stands for no place, and the page
    // is followed from the yard's head, as one that named none is.
    //
    // What the page does then (src/main.ts listen and adopt, src/flat.ts the
    // same): it keeps its window and appends what comes. Every number of this
    // run is above any an earlier run gave, so append() drops none as held
    // already, and the head is past everything the earlier run sent, so
    // nothing the page holds comes again. What the yard did between the
    // page's last event and the head the feed does not say; the page's next
    // snapshot does. It takes one when an event outgrows its picture
    // (outgrown), and a page that is opened again takes one first. That
    // window replaces its own whole, and only the events the feed said after
    // it was taken are kept. Till then the page shows the yard as the earlier
    // run left it, moved by what comes.
    const last = alone && given !== undefined ? yards.get(given) : given;
    if (filtered) {
      try {
        await learn();
      } catch (err) {
        failed("feed snapshot", err);
        return json(res, 502, { error: "the yard did not answer" });
      }
      if (req.destroyed) return;
    }
    res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store", connection: "keep-alive" });
    res.write(`retry: ${retry}\n\n`);
    const listener = { res, last };
    listeners.add(listener);
    // An answer that came after the page's snapshot went without it. One on
    // its way goes to all who listen when it is there.
    if (fuelled !== undefined && fuelling === undefined) res.write(`event: quota\ndata: ${JSON.stringify(fuel)}\n\n`);
    req.on("close", () => {
      listeners.delete(listener);
      if (listeners.size === 0) hangUp();
    });
    // On its own: the yard's events do not wait for the providers.
    timer ??= setInterval(() => void refuel(), QUOTA_EVERY);
    void refuel();
    tune(listener);
  }

  // A report of the page's goes to the terminal and nowhere else. One a
  // second from a connection, and no more than FAULT_BYTES of it: a page
  // gone wrong, or whoever else reaches the port, does not fill the log.
  function answerFault(req, res) {
    const last = reported.get(req.socket);
    const now = clock();
    if (last !== undefined && now - last < FAULT_EVERY) return json(res, 429, { error: "one report a second" });
    reported.set(req.socket, now);
    let over = false;
    // The rest of a body that is too long is not waited for.
    const long = () => {
      over = true;
      res.setHeader("connection", "close");
      json(res, 413, { error: `a report is ${FAULT_BYTES} bytes at most` });
    };
    if (Number(req.headers["content-length"]) > FAULT_BYTES) return long();
    const parts = [];
    let size = 0;
    req.on("data", (part) => {
      if (over) return;
      size += part.length;
      if (size > FAULT_BYTES) return long();
      parts.push(part);
    });
    req.on("end", () => {
      if (over) return;
      let line;
      try {
        line = fault(JSON.parse(Buffer.concat(parts).toString("utf8")));
      } catch {
        // No JSON is no report.
      }
      if (line === undefined) return json(res, 400, { error: "not a report" });
      console.error(line);
      res.writeHead(204, { "cache-control": "no-store" });
      res.end();
    });
  }

  function answerFile(req, res, url) {
    let path;
    try {
      path = resolve(root, `.${decodeURIComponent(url.pathname)}`);
    } catch {
      return json(res, 400, { error: "bad path" });
    }
    // Nothing above the page's own directory.
    if (path !== root && !path.startsWith(root + sep)) return json(res, 404, { error: "not found" });
    if (existsSync(path) && statSync(path).isDirectory()) path = join(path, "index.html");
    if (!existsSync(path)) return json(res, 404, { error: "not found" });
    res.writeHead(200, { "content-type": TYPES[extname(path)] ?? "application/octet-stream", "content-length": statSync(path).size });
    if (req.method === "HEAD") return res.end();
    createReadStream(path).pipe(res);
  }

  function handle(req, res) {
    const url = new URL(req.url ?? "/", "http://signalbox");
    if (url.pathname === "/api/fault") return req.method === "POST" ? answerFault(req, res) : json(res, 405, { error: "POST only" });
    if (req.method !== "GET" && req.method !== "HEAD") return json(res, 405, { error: "GET only" });
    if (url.pathname === "/api/snapshot") return void answerSnapshot(res);
    if (url.pathname === "/api/status") return answerStatus(res);
    if (url.pathname === "/api/badge") return void answerBadge(res);
    if (url.pathname === "/api/feed") return answerFeed(req, res, url);
    if (url.pathname.startsWith("/api/bead/")) return void answerBead(res, url.pathname.slice("/api/bead/".length));
    if (url.pathname.startsWith("/api/")) return json(res, 404, { error: "not found" });
    return answerFile(req, res, url);
  }

  function close() {
    hangUp();
    for (const listener of listeners) listener.res.end();
    listeners.clear();
  }

  return { handle, close, refuel };
}

async function main() {
  const { values } = parseArgs({
    options: {
      host: { type: "string", default: "127.0.0.1" },
      port: { type: "string", default: "0" },
      dir: { type: "string", default: fileURLToPath(new URL("../dist", import.meta.url)) },
      layout: { type: "string", default: layoutFile() },
      hide: { type: "string", multiple: true, default: [] },
      depot: { type: "string", multiple: true, default: [] },
      only: { type: "string", multiple: true, default: [] },
    },
  });
  const port = Number(values.port);
  const root = resolve(values.dir);
  // Repeatable, or apart with commas; each once, in the order named.
  const named = (given) => [...new Set(given.flatMap((part) => part.split(",")).map((part) => part.trim()).filter((part) => part !== ""))];
  const hide = named(values.hide);
  const depot = named(values.depot);
  const only = named(values.only);
  if (!Number.isInteger(port) || port < 0 || hide.some((part) => !HIDABLE.has(part)) || only.some((part) => !ONLY.has(part))) {
    console.error("usage: serve.mjs [--host 127.0.0.1] [--port 0] [--dir dist] [--layout file] [--hide part] [--depot name] [--only depots]");
    process.exit(2);
  }
  // Keeping to the served depots, with none named, would serve none: a launch
  // line that lost its --depot is told so, not left to show an empty yard.
  if (only.length > 0 && depot.length === 0) {
    console.error("signalbox: --only depots keeps to the depots --depot names, and none is named");
    process.exit(2);
  }
  // A nameless wagon has no card: title implies body and notes, and the
  // startup line names all three.
  if (hide.includes("title")) for (const part of ["body", "notes"]) if (!hide.includes(part)) hide.push(part);
  if (!existsSync(join(root, "index.html"))) {
    console.error(`signalbox: no page in ${root}: npm run build writes it`);
    process.exit(1);
  }
  // The slots this yard was given before. A file that is no JSON is left as
  // it is: laying out afresh over it would lose what it held.
  const layout = resolve(values.layout);
  let memory;
  try {
    memory = recall(layout);
  } catch (err) {
    console.error(`signalbox: ${layout}: ${err instanceof Error ? err.message : err}: mend it, or delete it to have the yard laid out afresh`);
    process.exit(1);
  }
  const run = yardr();
  const yard = { snapshot: () => snapshot(run), bead: (id) => bead(run, id), head: () => head(run), follow: (after, signal) => follow(run, after, signal) };
  const { handle, close } = routes({ yard, root, memory, remember: (slots) => remember(layout, slots), quota: () => quota(), hide, depot, only });

  const server = createServer(handle);
  server.listen(port, values.host, () => {
    const at = server.address();
    const name = at.family === "IPv6" ? `[${at.address}]` : at.address;
    console.log(`signalbox: the yard, live, at http://${name}:${at.port}/`);
    const local = ["127.0.0.1", "::1", "localhost"].includes(values.host);
    if (!local) console.log("signalbox: no login: whoever reaches that address reads the depots' beads, their bodies and notes, its groups and events");
    if (hide.length > 0) console.log(`signalbox: hiding ${hide.join(", ")}`);
    if (depot.length > 0) console.log(`signalbox: serving depots ${depot.join(", ")}`);
    if (only.length > 0) console.log(`signalbox: keeping to ${only.join(", ")}: nothing that no served depot names is sent`);
  });
  // What stopped the script goes to the log with it: the death of 22 Oct
  // left nothing behind. A death no handler catches (SIGKILL, OOM) leaves
  // only launchd's restart as its trace.
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
    process.on(signal, () => {
      console.error(`signalbox: stopping on ${signal}`);
      close();
      server.close();
      // A page that keeps its line open does not hold the script.
      server.closeAllConnections();
    });
  }
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
