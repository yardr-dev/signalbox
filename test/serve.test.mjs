// The serve script's routes (scripts/serve.mjs), over a real socket on a free
// loopback port, with a yard whose web view is a fetch in this file.
import { spawn } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { Socket } from "node:net";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, afterEach, describe, expect, test } from "vitest";
import { BADGE_EVERY, BADGE_WAIT, FAULT_BYTES, FAULT_EVERY, PER_MS, QUOTA_EVERY, RETRY_MOST, STATUS_EVERY, backoff, fault, layoutFile, recall, remember, routes } from "../scripts/serve.mjs";
import { bead, follow, head, quota, snapshot, yardr } from "../scripts/yard.mjs";
import { layout } from "../src/layout.ts";
import { Player } from "../src/player.ts";
import { outgrown } from "../src/replay.ts";

const dir = mkdtempSync(join(tmpdir(), "signalbox-"));
const root = join(dir, "dist");
mkdirSync(root);
writeFileSync(join(root, "index.html"), "<!doctype html><title>signalbox</title>");
writeFileSync(join(dir, "outside.txt"), "not the page's");
afterAll(() => rmSync(dir, { recursive: true }));

const event = (seq) => ({ seq, at: new Date(Date.UTC(2099, 0, 1, 0, 0, seq)).toISOString(), kind: "advanced", bead: "signalbox-a", data: { from: "new", to: "review" } });
const span = (from, to) => Array.from({ length: to - from + 1 }, (_, k) => event(from + k));

// What the view sends with an event, and the page is not to get.
const SECRET = "/Users/someone/.yardr/secret";

// A yard, as its web view answers (yardr web serve): its lists as JSON, each
// with the yard's head, and its log as a stream. fetch stands in for the
// view; asked is every route it was asked for. push is the yard doing
// something, stop the view going away under its open streams, and down a
// view that is not there.
function yard(events) {
  const structure = { depots: [{ name: "signalbox", kind: "git" }], flows: [{ name: "signalbox", kind: "git", flows: [{ name: "default", stages: [{ stage: "new" }, { stage: "review" }] }] }] };
  const y = { events, structure, asked: [], streams: new Set(), down: false, open: [], closed: [], deps: [], pages: {}, routes: [], groups: [], crew: [] };
  const lists = {
    "/depots": () => ({ depots: structure.depots }),
    "/flows": () => ({ depots: structure.flows }),
    "/groups": () => ({ groups: y.groups }),
    "/routes": () => ({ routes: y.routes }),
    "/crew": () => ({ crew: y.crew }),
    "/peers": () => ({ peers: [] }),
    "/beads": () => ({ beads: y.open }),
    "/beads?all=1": () => ({ all: true, beads: [...y.open, ...y.closed] }),
    "/sessions?all=1": () => ({ sessions: [], manual: [], list: [] }),
    "/deps": () => ({ deps: y.deps }),
  };
  const top = () => events.at(-1)?.seq ?? 0;
  const text = new TextEncoder();
  // An event a visitor is not told goes as its id alone, as the yard's view
  // sends it since yardr-xq5j.
  const sent = (e) => (e.untold ? text.encode(`id: ${e.seq}\n\n`) : text.encode(`id: ${e.seq}\ndata: ${JSON.stringify({ ...e, id: String(e.seq), actor: SECRET })}\n\n`));
  y.fetch = async (url, { headers = {}, signal } = {}) => {
    const { pathname, search, searchParams } = new URL(url);
    y.asked.push(pathname + search);
    if (y.down) throw new TypeError("fetch failed", { cause: new Error("connect ECONNREFUSED 127.0.0.1:8791") });
    if (pathname === "/events") {
      const after = Number(searchParams.get("after"));
      let stream;
      const body = new ReadableStream({
        start(controller) {
          stream = controller;
          y.streams.add(stream);
          // As the view opens a stream: when to come back, and a comment.
          controller.enqueue(text.encode("retry: 500\n\n: the yard\n\n"));
          for (const e of events) if (e.seq > after) controller.enqueue(sent(e));
          signal?.addEventListener("abort", () => {
            if (y.streams.delete(stream)) controller.error(signal.reason);
          });
        },
        cancel: () => void y.streams.delete(stream),
      });
      return new Response(body, { headers: { "content-type": "text/event-stream" } });
    }
    if (!String(headers.accept).includes("application/json")) return new Response("<!doctype html>", { headers: { "content-type": "text/html" } });
    if (pathname.startsWith("/beads/")) {
      const page = y.pages[pathname.slice("/beads/".length)];
      if (page === undefined) return Response.json({ error: `bead ${pathname.slice("/beads/".length)}: not found` }, { status: 404 });
      return Response.json({ ...page, head: top() });
    }
    const list = lists[pathname + search];
    if (list === undefined) return Response.json({ error: "not found" }, { status: 404 });
    return Response.json({ ...list(), head: top() });
  };
  y.push = (...more) => {
    events.push(...more);
    for (const stream of y.streams) for (const e of more) stream.enqueue(sent(e));
  };
  y.stop = () => {
    for (const stream of y.streams) stream.close();
    y.streams.clear();
  };
  // The questions the routes ask of it (scripts/yard.mjs), over that fetch.
  const run = yardr("http://yard", y.fetch);
  return Object.assign(y, { run, snapshot: () => snapshot(run), bead: (id) => bead(run, id), head: () => head(run), follow: (after, signal) => follow(run, after, signal) });
}

// A yard of two depots, yardr and yardr-hosted: the --depot tests serve
// yardr alone. The window names the closed beads, so they are in its log;
// mem-x is the yard's own, with no depot.
function twoDepots() {
  const at = "2099-01-01T00:00:00Z";
  const y = yard([
    { seq: 1, at, kind: "started", bead: "yardr-1", data: { group: "builders" } },
    { seq: 2, at, kind: "advanced", bead: "yardr-hosted-2", data: { from: "new", to: "review" } },
    { seq: 3, at, kind: "created", bead: "yardr-1", data: { depot: "yardr-hosted", stage: "new" } },
    { seq: 4, at, kind: "created", bead: "yardr-hosted-2", data: { depot: "yardr", stage: "new" } },
    { seq: 5, at, kind: "noted", bead: "yardr-hosted-34y0" },
    { seq: 6, at, kind: "noted", bead: "yardr-34y0" },
    { seq: 7, at, kind: "peers", data: { peer: "quay" } },
    { seq: 8, at, kind: "advanced", bead: "yardr-0", data: { from: "new", to: "review" } },
    { seq: 9, at, kind: "advanced", bead: "yardr-hosted-0", data: { from: "new", to: "review" } },
  ]);
  // In place: the view's lists close over this object.
  y.structure.depots = [
    { name: "yardr", kind: "git" },
    { name: "yardr-hosted", kind: "git" },
  ];
  y.structure.flows = [
    { name: "yardr", kind: "git", flows: [{ name: "default", stages: [{ stage: "new" }, { stage: "review" }] }] },
    { name: "yardr-hosted", kind: "git", flows: [{ name: "default", stages: [{ stage: "new" }] }] },
  ];
  y.routes = [
    { stage: "new", depot: "yardr", group: "builders" },
    { stage: "new", depot: "yardr-hosted", group: "builders" },
    { stage: "decide", group: "humans" },
  ];
  const open = (id, depot, priority) => ({ id, title: id, type: "task", stage: "new", status: "open", depot, priority });
  y.open = [open("yardr-1", "yardr", 2), open("yardr-hosted-2", "yardr-hosted", 3), open("mem-x", undefined, 4)];
  y.closed = [
    { ...open("yardr-0", "yardr", 2), status: "closed" },
    { ...open("yardr-hosted-0", "yardr-hosted", 3), status: "closed" },
  ];
  const edge = (from, to) => ({ from, to, kind: "blocks", created_at: at });
  y.deps = [edge("yardr-1", "yardr-hosted-2"), edge("yardr-1", "yardr-9")];
  return { y, at };
}

// Wait until something is so: the script's line to the view is its own.
async function until(so) {
  for (let n = 0; n < 500; n++) {
    if (so()) return;
    await new Promise((go) => setTimeout(go, 5));
  }
  throw new Error("it never was");
}

// What goes to the terminal while a test runs.
async function terminal(during) {
  const said = [];
  const error = console.error;
  console.error = (line) => said.push(line);
  try {
    await during(said);
  } finally {
    console.error = error;
  }
  return said;
}

const running = [];
// The script, started: on 127.0.0.1 and a free port, never a fixed one.
async function start(of, options = {}) {
  // A line that ended is tried again at once, as tests go.
  const served = routes({ yard: of, root, retry: 10, ...options });
  const server = createServer(served.handle);
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  const stop = async () => {
    served.close();
    server.closeAllConnections();
    await new Promise((done) => server.close(done));
  };
  running.push(stop);
  return { ...served, url: `http://127.0.0.1:${server.address().port}`, stop };
}
afterEach(async () => {
  for (const stop of running.splice(0)) await stop();
});

// A page on the feed: the messages it got so far, and next() for one more.
async function listen(url, headers = {}) {
  const abort = new AbortController();
  const response = await fetch(url, { headers, signal: abort.signal });
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let text = "";
  const messages = [];
  const next = async () => {
    for (;;) {
      const end = text.indexOf("\n\n");
      if (end >= 0) {
        const block = text.slice(0, end);
        text = text.slice(end + 2);
        const field = (name) => block.split("\n").find((l) => l.startsWith(`${name}: `))?.slice(name.length + 2);
        // The retry line and comments are no messages.
        if (field("data") === undefined) continue;
        const message = { id: Number(field("id")), event: field("event") ?? "message", data: JSON.parse(field("data")) };
        messages.push(message);
        return message;
      }
      const { value, done } = await reader.read();
      if (done) throw new Error("the feed ended");
      text += value;
    }
  };
  const take = async (n) => {
    const out = [];
    while (out.length < n) out.push(await next());
    return out;
  };
  return { response, messages, next, take, close: () => abort.abort() };
}

describe("the feed", () => {
  test("every event after the one asked for, each one message with its seq as the id", async () => {
    const y = yard([...span(1, 2), { ...event(3), untold: true }, ...span(4, 5)]);
    const s = await start(y);
    const page = await listen(`${s.url}/api/feed?after=2`);
    expect(page.response.headers.get("content-type")).toBe("text/event-stream");
    const got = await page.take(2);
    expect(got.map((m) => m.id)).toEqual([4, 5]);
    // Cut down: what the view sent beside is not passed on.
    expect(got.map((m) => m.data)).toEqual(span(4, 5));
    // What the yard does next comes as it happens, and nothing twice.
    y.push({ ...event(6), untold: true }, event(7));
    expect((await page.take(1)).map((m) => m.id)).toEqual([7]);
    y.push(event(8));
    expect((await page.next()).id).toBe(8);
    expect(page.messages.map((m) => m.id)).toEqual([4, 5, 7, 8]);
    // Asked of the view's stream, after the page's place, and of nothing else.
    expect(y.asked).toEqual(["/events?format=json&after=2"]);
    page.close();
  });

  test("hidden events: a bead, a kind, stages and a group, and no words", async () => {
    const at = "2099-01-01T00:00:00Z";
    const y = yard([
      { seq: 1, at, kind: "advanced", bead: "signalbox-a", data: { from: "new", to: "review", outcome: "done", group: "builders" } },
      { seq: 2, at, kind: "started", bead: "signalbox-a", data: { group: "builders", session: "4wbdbdwypgzzjr5vgfwr" } },
      { seq: 3, at, kind: "closed", bead: "signalbox-a", data: { reason: "merged" } },
      { seq: 4, at, kind: "noted", bead: "signalbox-a", data: { text: "words of a note" } },
    ]);
    const s = await start(y, { hide: ["events"] });
    const page = await listen(`${s.url}/api/feed?after=0`);
    expect(await page.take(4)).toEqual([
      { id: 1, event: "message", data: { seq: 1, at, kind: "advanced", bead: "signalbox-a", data: { from: "new", to: "review", group: "builders" } } },
      { id: 2, event: "message", data: { seq: 2, at, kind: "started", bead: "signalbox-a", data: { group: "builders" } } },
      { id: 3, event: "message", data: { seq: 3, at, kind: "closed", bead: "signalbox-a" } },
      { id: 4, event: "message", data: { seq: 4, at, kind: "noted", bead: "signalbox-a" } },
    ]);
    page.close();
  });

  test("--depot: no event of a depot not named, by its data, its bead, or its id's longest prefix", async () => {
    const { y, at } = twoDepots();
    const s = await start(y, { depot: ["yardr"] });
    // The page snapshots before it listens: that teaches the feed the beads.
    expect((await (await fetch(`${s.url}/api/snapshot`)).json()).log.events.map((e) => e.seq)).toEqual([1, 4, 6, 7, 8]);
    const page = await listen(`${s.url}/api/feed?after=0`);
    expect((await page.take(5)).map((m) => m.id)).toEqual([1, 4, 6, 7, 8]);
    // What the yard does next: the hidden half never arrives.
    y.push(
      { seq: 11, at, kind: "advanced", bead: "yardr-hosted-2", data: { from: "new", to: "review" } },
      { seq: 12, at, kind: "advanced", bead: "yardr-1", data: { from: "new", to: "review" } },
    );
    expect((await page.next()).id).toBe(12);
    expect(page.messages.map((m) => m.id)).toEqual([1, 4, 6, 7, 8, 12]);
    // One far behind has the line opened again: nothing comes twice.
    const far = await listen(`${s.url}/api/feed?after=0`);
    expect((await far.take(6)).map((m) => m.id)).toEqual([1, 4, 6, 7, 8, 12]);
    expect(page.messages.map((m) => m.id)).toEqual([1, 4, 6, 7, 8, 12]);
    page.close();
    far.close();
  });

  test("--depot learns the feed filter before its first stream", async () => {
    const at = "2099-01-01T00:00:00Z";
    const y = yard([
      { seq: 1, at, kind: "created", bead: "yardr-1", data: { depot: "yardr-hosted", stage: "new" } },
      { seq: 2, at, kind: "created", bead: "yardr-1", data: { depot: "yardr", stage: "new" } },
      { seq: 3, at, kind: "advanced", bead: "yardr-hosted-2", data: { from: "new", to: "review" } },
      { seq: 4, at, kind: "peers", data: { peer: "quay" } },
      { seq: 5, at, kind: "noted", bead: "yardmaster-journal" },
    ]);
    const s = await start(y, { depot: ["yardr"] });
    const page = await listen(`${s.url}/api/feed?after=0`);
    // The feed takes the full snapshot before opening the stream, so it can
    // cut by depot data, a bead id prefix, and unknown bead events while
    // still passing depotless events.
    expect((await page.take(2)).map((m) => m.id)).toEqual([2, 4]);
    page.close();
  });

  test("a source call reaches the page as its source, its call and its status, past the --depot filter", async () => {
    const at = "2099-01-01T00:00:00Z";
    const y = yard([
      { seq: 1, at, kind: "source_call", data: { source: "snowflake", call: "query", kind: "read", crew: "yardmaster", status: 200, ms: 1614, bytes: 2346, params: ["q"], values: { q: "select 1" } } },
      { seq: 2, at, kind: "source_call", data: { source: "snowflake", call: "query", status: "not_granted" } },
    ]);
    const s = await start(y, { depot: ["signalbox"] });
    const page = await listen(`${s.url}/api/feed?after=0`);
    // No bead, so no depot to filter by: both pass, cut to what the replay reads.
    expect(await page.take(2)).toEqual([
      { id: 1, event: "message", data: { seq: 1, at, kind: "source_call", data: { kind: "read", crew: "yardmaster", source: "snowflake", call: "query", status: "200" } } },
      { id: 2, event: "message", data: { seq: 2, at, kind: "source_call", data: { source: "snowflake", call: "query", status: "not_granted" } } },
    ]);
    page.close();
  });

  test("a visitor whose peers are refused still gets a drawn snapshot and follows from now", async () => {
    const y = yard(span(1, 5));
    const whole = y.fetch;
    const visitor = async (url, init) => {
      const { pathname, search } = new URL(url);
      // Since yardr-xq5j /peers answers the operator alone; a visitor is refused.
      if (pathname === "/peers") {
        y.asked.push(pathname + search);
        return Response.json({ error: "operator only" }, { status: 403 });
      }
      return whole(url, init);
    };
    const run = yardr("http://yard", visitor);
    const of = {
      ...y,
      snapshot: () => snapshot(run),
      bead: (id) => bead(run, id),
      head: () => head(run),
      follow: (after, signal) => follow(run, after, signal),
    };
    const s = await start(of);
    const response = await fetch(`${s.url}/api/snapshot`);
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.yard.peers).toEqual([]);
    expect(body.log.events).toEqual(span(1, 5));
    expect(body.layout.peers).toEqual({});
    // The view draws it: laid out with no peer lines.
    expect(layout(body.yard).peers).toEqual([]);
    // Neither the snapshot nor its head asks for what a visitor may not read.
    expect(y.asked).not.toContain("/peers");
    expect(y.asked).toContain("/depots");

    const page = await listen(`${s.url}/api/feed`);
    await until(() => y.streams.size === 1);
    expect(y.asked).not.toContain("/peers");
    // Now is the yard's head, and the stream is asked for what comes after.
    expect(y.asked.at(-1)).toBe("/events?format=json&after=5");
    y.push(event(6));
    expect((await page.next()).id).toBe(6);
    expect(page.messages).toHaveLength(1);
    page.close();
  });

  test("a reconnect after the script is restarted misses nothing", async () => {
    const y = yard(span(1, 5));
    const first = await start(y);
    const before = await listen(`${first.url}/api/feed?after=3`);
    expect((await before.take(2)).map((m) => m.id)).toEqual([4, 5]);
    // The script goes down. The yard does not.
    await first.stop();
    await expect(before.next()).rejects.toThrow();
    y.push(...span(6, 9));
    // A new script knows nothing of the page: the page says where it was,
    // as server-sent events do, and that counts over the address it asks.
    const second = await start(y);
    y.push(event(10));
    const after = await listen(`${second.url}/api/feed?after=3`, { "last-event-id": String(before.messages.at(-1).id) });
    expect((await after.take(5)).map((m) => m.id)).toEqual([6, 7, 8, 9, 10]);
    expect([...before.messages, ...after.messages].map((m) => m.id)).toEqual([4, 5, 6, 7, 8, 9, 10]);
    after.close();
  });

  test("each listener gets what is new to it, over one line to the view", async () => {
    const y = yard(span(1, 5));
    const s = await start(y);
    const near = await listen(`${s.url}/api/feed?after=4`);
    expect((await near.next()).id).toBe(5);
    // One that is behind the line: the line starts again from its place,
    // and the one that was there gets nothing twice.
    const far = await listen(`${s.url}/api/feed?after=0`);
    expect((await far.take(5)).map((m) => m.id)).toEqual([1, 2, 3, 4, 5]);
    // One that is ahead of it waits for its own.
    const ahead = await listen(`${s.url}/api/feed?after=6`);
    y.push(...span(6, 7));
    expect((await far.take(2)).map((m) => m.id)).toEqual([6, 7]);
    expect((await near.take(2)).map((m) => m.id)).toEqual([6, 7]);
    expect((await ahead.next()).id).toBe(7);
    expect(near.messages.map((m) => m.id)).toEqual([5, 6, 7]);
    expect(ahead.messages).toHaveLength(1);
    expect(y.streams.size).toBe(1);
    expect(y.asked).toEqual(["/events?format=json&after=4", "/events?format=json&after=0"]);
    // The last one leaves: no line is held open for nobody.
    far.close();
    near.close();
    ahead.close();
    await until(() => y.streams.size === 0);
  });

  test("a page far behind gets every event the view still has", async () => {
    const y = yard(span(1, 450));
    const s = await start(y);
    const page = await listen(`${s.url}/api/feed?after=10`);
    expect((await page.take(440)).map((m) => m.id)).toEqual(span(11, 450).map((e) => e.seq));
    expect(page.messages.every((m) => m.event === "message")).toBe(true);
    page.close();
  });

  test("the view is stopped and started under an open page: no event is lost, and none comes twice", async () => {
    const y = yard(span(1, 2));
    const s = await start(y);
    const page = await listen(`${s.url}/api/feed?after=1`);
    const said = await terminal(async () => {
      expect((await page.next()).id).toBe(2);
      // The view ends its streams and is gone; the yard goes on.
      y.down = true;
      y.stop();
      y.events.push(...span(3, 4));
      await until(() => y.asked.filter((a) => a === "/events?format=json&after=2").length >= 3);
      // It is back: what happened while it was away comes first.
      y.down = false;
      expect((await page.take(2)).map((m) => m.id)).toEqual([3, 4]);
      y.push(event(5));
      expect((await page.next()).id).toBe(5);
    });
    // The page's own line never ended, and it was told nothing but events.
    expect(page.messages.map((m) => m.id)).toEqual([2, 3, 4, 5]);
    // Asked again after the last event passed on, each time.
    expect(new Set(y.asked)).toEqual(new Set(["/events?format=json&after=1", "/events?format=json&after=2"]));
    // Every try it did not answer is on the terminal, and one line says the
    // line is back, and where from.
    expect(said).toEqual([
      "signalbox: feed: stream ended",
      "signalbox: feed: http://yard/events?format=json&after=2: connect ECONNREFUSED 127.0.0.1:8791",
      "signalbox: feed: http://yard/events?format=json&after=2: connect ECONNREFUSED 127.0.0.1:8791",
      "signalbox: feed: http://yard/events?format=json&after=2: connect ECONNREFUSED 127.0.0.1:8791",
      "signalbox: feed: the yard answered again, after 2",
    ]);
    page.close();
  });

  test("the wait before the line is tried again doubles to thirty seconds", () => {
    expect(RETRY_MOST).toBe(30_000);
    expect([0, 1, 2, 3, 4, 5, 6, 100].map((tries) => backoff(1000, RETRY_MOST, tries))).toEqual([1000, 2000, 4000, 8000, 16000, 30000, 30000, 30000]);
  });

  test("a view that is not there when the page comes leaves the line open", async () => {
    const y = yard(span(1, 2));
    y.down = true;
    const s = await start(y);
    await terminal(async () => {
      const page = await listen(`${s.url}/api/feed?after=1`);
      const nowhere = await listen(`${s.url}/api/feed`);
      await until(() => y.asked.length >= 4);
      y.down = false;
      expect((await page.next()).id).toBe(2);
      // The one that named no place follows from the head it then has.
      await until(() => y.asked.includes("/depots") && y.streams.size === 1);
      y.push(event(3));
      expect((await nowhere.next()).id).toBe(3);
      expect((await page.next()).id).toBe(3);
      expect(nowhere.messages).toHaveLength(1);
      page.close();
      nowhere.close();
    });
  });

  test("a view that accepts and never answers is asked again, within the bound", async () => {
    const asked = [];
    const fetch = async (url) => {
      const { pathname, search } = new URL(url);
      asked.push(pathname + search);
      // The lists answer; the stream accepts and never writes a byte.
      if (pathname !== "/events") return Response.json({ peers: [], head: 0 });
      return new Promise(() => {});
    };
    const run = yardr("http://yard", fetch);
    const of = { head: () => head(run), follow: (after, signal) => follow(run, after, signal, { open: 20, idle: 50 }) };
    const s = await start(of);
    const said = await terminal(async (said) => {
      const page = await listen(`${s.url}/api/feed?after=0`);
      await until(() => asked.filter((a) => a.startsWith("/events")).length >= 2 && said.length >= 1);
      page.close();
    });
    expect(said[0]).toBe("signalbox: feed: the stream did not open");
  });

  test("a view that answers headers then goes silent is asked again, within the bound", async () => {
    const asked = [];
    const streams = new Set();
    const fetch = async (url, { signal } = {}) => {
      const { pathname, search } = new URL(url);
      asked.push(pathname + search);
      if (pathname !== "/events") return Response.json({ peers: [], head: 0 });
      let stream;
      const body = new ReadableStream({
        start(controller) {
          stream = controller;
          streams.add(stream);
          // Headers, then never a byte.
          signal?.addEventListener("abort", () => {
            if (streams.delete(stream)) controller.error(signal.reason);
          });
        },
        cancel: () => void streams.delete(stream),
      });
      return new Response(body, { headers: { "content-type": "text/event-stream" } });
    };
    const run = yardr("http://yard", fetch);
    const of = { head: () => head(run), follow: (after, signal) => follow(run, after, signal, { open: 20, idle: 50 }) };
    const s = await start(of);
    const said = await terminal(async (said) => {
      const page = await listen(`${s.url}/api/feed?after=0`);
      await until(() => asked.filter((a) => a.startsWith("/events")).length >= 2 && said.length >= 1);
      // The tries that timed out hold no stream: each was taken back.
      expect(streams.size).toBeLessThanOrEqual(1);
      page.close();
    });
    expect(said[0]).toBe("signalbox: feed: the stream did not open");
  });

  test("the first-byte bound spans a slow response header", async () => {
    const fetch = async () => {
      await new Promise((go) => setTimeout(go, 400));
      return new Response(new ReadableStream({ start() {} }), { headers: { "content-type": "text/event-stream" } });
    };
    const run = yardr("http://yard", fetch);
    const began = performance.now();
    await expect(follow(run, 0, undefined, { open: 600, idle: 1000 }).next()).rejects.toThrow("the stream did not open");
    expect(performance.now() - began).toBeLessThan(800);
  });

  test("a quiet yard that is still here keeps its line: no retry, no log line", async () => {
    const asked = [];
    const beats = [];
    const text = new TextEncoder();
    const fetch = async (url, { signal } = {}) => {
      const { pathname, search } = new URL(url);
      asked.push(pathname + search);
      if (pathname !== "/events") return Response.json({ peers: [], head: 0 });
      const body = new ReadableStream({
        start(controller) {
          // As the view opens a stream: when to come back, then a heartbeat
          // every few milliseconds, and never an event.
          controller.enqueue(text.encode("retry: 500\n\n"));
          const beat = setInterval(() => {
            try {
              controller.enqueue(text.encode(": still here\n\n"));
            } catch {
              clearInterval(beat);
            }
          }, 15);
          beats.push(beat);
          signal?.addEventListener("abort", () => clearInterval(beat), { once: true });
        },
      });
      return new Response(body, { headers: { "content-type": "text/event-stream" } });
    };
    const run = yardr("http://yard", fetch);
    const of = { head: () => head(run), follow: (after, signal) => follow(run, after, signal, { open: 50, idle: 100 }) };
    const s = await start(of);
    const said = await terminal(async () => {
      const page = await listen(`${s.url}/api/feed?after=0`);
      // Past several idle windows: heartbeats are activity, not silence.
      await new Promise((go) => setTimeout(go, 350));
      expect(asked.filter((a) => a.startsWith("/events"))).toHaveLength(1);
      page.close();
    });
    expect(said).toEqual([]);
    for (const beat of beats) clearInterval(beat);
  });

  test("what answers on the view's port and is no stream is no feed", async () => {
    const y = yard(span(1, 2));
    const run = yardr("http://yard", async () => new Response("<!doctype html>", { headers: { "content-type": "text/html" } }));
    await expect(follow(run, 0).next()).rejects.toThrow("http://yard/events?format=json&after=0: not a stream");
    const limit = yardr("http://yard", async () => new Response("too many streams", { status: 503 }));
    await expect(follow(limit, 0).next()).rejects.toThrow("http://yard/events?format=json&after=0: 503");
    // And a stream in pieces, with the line ends a server may send.
    const pieces = ["id: 1\r\nda", `ta: ${JSON.stringify(y.events[0])}\r\n`, "\r\n: quiet\n\nid: 2\ndata:", `${JSON.stringify(y.events[1])}\n\nid: 3\n\n`];
    const text = new TextEncoder();
    const broken = yardr("http://yard", async () => new Response(new ReadableStream({ start: (c) => (pieces.forEach((p) => c.enqueue(text.encode(p))), c.close()) }), { headers: { "content-type": "text/event-stream" } }));
    const got = [];
    for await (const e of follow(broken, 0)) got.push(e);
    expect(got).toEqual(span(1, 2));
  });

  test("after is a sequence number", async () => {
    const s = await start(yard([]));
    for (const after of ["x", "-1", "1.5"]) expect((await fetch(`${s.url}/api/feed?after=${after}`)).status, after).toBe(400);
  });
});

describe("the snapshot", () => {
  test("the yard, its slots and its log in one answer", async () => {
    const y = yard(span(1, 3));
    const s = await start(y, { memory: { depots: { gone: 0, signalbox: 4 } } });
    const response = await fetch(`${s.url}/api/snapshot`);
    expect(response.headers.get("content-type")).toMatch(/^application\/json/);
    const body = await response.json();
    expect(Object.keys(body).sort()).toEqual(["layout", "log", "quota", "yard"]);
    // Nobody was given to ask.
    expect(body.quota).toBeNull();
    expect(body.yard.depots).toEqual(y.structure.depots);
    expect(body.log.events).toEqual(span(1, 3));
    // Every list of the view once but /peers, which answers the operator
    // alone, and its stream for the window alone.
    expect([...y.asked].sort()).toEqual(["/beads", "/beads?all=1", "/crew", "/depots", "/deps", "/events?format=json&after=0", "/flows", "/groups", "/routes", "/sessions?all=1"]);
    expect(y.streams.size).toBe(0);
    // What was placed stays; what is new takes the next free slot, and keeps
    // it in the next answer.
    expect(body.layout.depots).toEqual({ gone: 0, signalbox: 4 });
    expect(body.layout.stages["signalbox/default"]).toEqual({ new: 0, review: 1 });
    y.structure.depots.unshift({ name: "newer", kind: "git" });
    expect((await (await fetch(`${s.url}/api/snapshot`)).json()).layout.depots).toEqual({ gone: 0, signalbox: 4, newer: 5 });
    y.structure.depots.shift();
    expect((await (await fetch(`${s.url}/api/snapshot`)).json()).layout.depots).toEqual({ gone: 0, signalbox: 4, newer: 5 });
  });

  test("hidden events: the snapshot's log carries them bare too", async () => {
    const at = "2099-01-01T00:00:00Z";
    const y = yard([{ seq: 1, at, kind: "advanced", bead: "signalbox-a", data: { from: "new", to: "review", outcome: "done", group: "builders" } }]);
    const s = await start(y, { hide: ["events"] });
    const { log } = await (await fetch(`${s.url}/api/snapshot`)).json();
    expect(log.events).toEqual([{ seq: 1, at, kind: "advanced", bead: "signalbox-a", data: { from: "new", to: "review", group: "builders" } }]);
  });

  test("hidden titles: the snapshot's beads carry none, open or of the log", async () => {
    const at = "2099-01-01T00:00:00Z";
    const y = yard([{ seq: 1, at, kind: "closed", bead: "signalbox-done", data: {} }]);
    y.open = [{ id: "signalbox-a", title: "a", type: "task", stage: "new", status: "open", depot: "signalbox", priority: 2 }];
    y.closed = [{ id: "signalbox-done", title: "done", type: "task", stage: "merged", status: "closed", depot: "signalbox", priority: 2 }];
    const s = await start(y, { hide: ["title"] });
    const { yard: now, log } = await (await fetch(`${s.url}/api/snapshot`)).json();
    expect(now.beads.map((b) => b.id)).toEqual(["signalbox-a"]);
    expect(now.beads[0]).not.toHaveProperty("title");
    expect(log.beads.map((b) => b.id)).toEqual(["signalbox-done"]);
    expect(log.beads[0]).not.toHaveProperty("title");
    // Without --hide the titles are there.
    const plain = await start(y);
    const whole = await (await fetch(`${plain.url}/api/snapshot`)).json();
    expect(whole.yard.beads[0].title).toBe("a");
    expect(whole.log.beads[0].title).toBe("done");
  });

  test("--depot serves those depots alone: nothing of the others leaves", async () => {
    const { y, at } = twoDepots();
    y.events.push({ seq: 10, at, kind: "noted", bead: "yardmaster-journal" });
    const s = await start(y, { depot: ["yardr"] });
    const body = await (await fetch(`${s.url}/api/snapshot`)).json();
    expect(body.yard.depots).toEqual([{ name: "yardr", kind: "git" }]);
    expect(body.yard.flows).toEqual([{ depot: "yardr", flows: [{ name: "default", stages: [{ stage: "new" }, { stage: "review" }] }] }]);
    // A route with no depot stays: it is no depot's.
    expect(body.yard.routes).toEqual([
      { stage: "new", depot: "yardr", group: "builders" },
      { stage: "decide", group: "humans" },
    ]);
    // mem-x has no depot and goes with the hidden beads.
    expect(body.yard.beads).toEqual([{ id: "yardr-1", title: "yardr-1", type: "task", stage: "new", depot: "yardr", working: false, priority: 2 }]);
    // The edge into the hidden bead goes; yardr-9 is known nowhere, and its
    // id's longest prefix is yardr.
    expect(body.yard.edges).toEqual([{ from: "yardr-1", to: "yardr-9" }]);
    expect(body.log.beads).toEqual([{ id: "yardr-0", title: "yardr-0", type: "task", stage: "new", depot: "yardr", priority: 2 }]);
    // 2 by its listed bead, 3 by its data over its bead, 5 by its id's
    // longest prefix (yardr-hosted, not yardr), 9 by its closed bead; 4's
    // data names yardr over its hidden bead, 6 passes by its prefix, 7
    // names neither a bead nor a depot, and 10 has no depot to serve.
    expect(body.log.events).toEqual([
      { seq: 1, at, kind: "started", bead: "yardr-1", data: { group: "builders" } },
      { seq: 4, at, kind: "created", bead: "yardr-hosted-2", data: { depot: "yardr", stage: "new" } },
      { seq: 6, at, kind: "noted", bead: "yardr-34y0" },
      { seq: 7, at, kind: "peers", data: { peer: "quay" } },
      { seq: 8, at, kind: "advanced", bead: "yardr-0", data: { from: "new", to: "review" } },
    ]);
    // The yard's newest event is 10, kept back above: log.seq says how far
    // the server has read, apart from what it shows.
    expect(body.log.seq).toBe(10);
    expect(body.layout.depots).toEqual({ yardr: 0 });
    // Without it, everything shows, as before.
    const plain = await start(twoDepots().y);
    const all = await (await fetch(`${plain.url}/api/snapshot`)).json();
    expect(all.yard.depots.map((d) => d.name)).toEqual(["yardr", "yardr-hosted"]);
    expect(all.yard.beads.map((b) => b.id)).toEqual(["yardr-1", "yardr-hosted-2", "mem-x"]);
    expect(all.yard.edges).toHaveLength(2);
    expect(all.log.beads.map((b) => b.id)).toEqual(["yardr-0", "yardr-hosted-0"]);
    expect(all.log.events.map((e) => e.seq)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    // Unfiltered, log.seq is the newest shown.
    expect(all.log.seq).toBe(9);
    // The slots the page is sent pack the shown depots together: consecutive
    // slots 0..n-1 in the order of their stored slots, while what is kept
    // holds every depot's slot, so a depot shown again later gets its old
    // place back.
    const { y: three } = twoDepots();
    three.structure.depots.push({ name: "yardr.dev", kind: "git" });
    three.structure.flows.push({ name: "yardr.dev", kind: "git", flows: [{ name: "default", stages: [{ stage: "new" }] }] });
    const written = [];
    const cut = await start(three, { depot: ["yardr", "yardr.dev"], memory: { depots: { yardr: 0, "yardr-hosted": 1, "yardr.dev": 2 } }, remember: (slots) => written.push(slots) });
    expect((await (await fetch(`${cut.url}/api/snapshot`)).json()).layout.depots).toEqual({ yardr: 0, "yardr.dev": 1 });
    expect(written).toHaveLength(1);
    expect(written[0].depots).toEqual({ yardr: 0, "yardr-hosted": 1, "yardr.dev": 2 });
    // The packed order is the stored slots' order, not the yard's or --depot's.
    const turned = await start(twoDepots().y, { depot: ["yardr", "yardr-hosted"], memory: { depots: { yardr: 5, "yardr-hosted": 0 } } });
    expect((await (await fetch(`${turned.url}/api/snapshot`)).json()).layout.depots).toEqual({ "yardr-hosted": 0, yardr: 1 });
  });

  test("the slots are kept in the yard's home", () => {
    expect(layoutFile({ YARDR_HOME: "/a/yard" })).toBe("/a/yard/signalbox/layout.json");
    for (const env of [{}, { YARDR_HOME: "" }]) expect(layoutFile(env)).toBe(join(homedir(), ".yardr", "signalbox", "layout.json"));
  });

  test("a yard not served before is laid out from slot 0, and what it was given is there the next time", async () => {
    const file = join(dir, "fresh-yard", "signalbox", "layout.json");
    const kept = (slots) => remember(file, slots);
    // Neither the file nor its directory is there yet.
    expect(recall(file)).toEqual({});
    const y = yard([]);
    const s = await start(y, { memory: recall(file), remember: kept });
    expect(existsSync(file)).toBe(false);
    const snapshot = await (await fetch(`${s.url}/api/snapshot`)).json();
    const first = snapshot.layout;
    // A yard nothing has happened in: no newest event to name.
    expect(snapshot.log.seq).toBeUndefined();
    expect(first.depots).toEqual({ signalbox: 0 });
    expect(JSON.parse(readFileSync(file, "utf8"))).toEqual(first);
    // As the snapshot script writes its own (scripts/slots.mjs).
    expect(readFileSync(file, "utf8")).toBe(`${JSON.stringify(first, null, 2)}\n`);
    await s.stop();

    // Started again, the yard listed in another order: nothing has moved.
    y.structure.depots.unshift({ name: "newer", kind: "git" });
    const again = await start(y, { memory: recall(file), remember: kept });
    expect((await (await fetch(`${again.url}/api/snapshot`)).json()).layout.depots).toEqual({ signalbox: 0, newer: 1 });
    expect(recall(file).depots).toEqual({ signalbox: 0, newer: 1 });
  });

  test("the slots are written when a snapshot added to them, and not otherwise", async () => {
    const y = yard([]);
    const written = [];
    const s = await start(y, { remember: (slots) => written.push(slots) });
    const taken = async () => (await (await fetch(`${s.url}/api/snapshot`)).json()).layout;
    const first = await taken();
    expect(written).toEqual([first]);
    await taken();
    expect(written).toHaveLength(1);
    y.structure.depots.push({ name: "newer", kind: "git" });
    expect(written.at(-1)).not.toEqual(await taken());
    expect(written).toHaveLength(2);
    expect(written[1].depots).toEqual({ signalbox: 0, newer: 1 });
  });

  test("slots that cannot be written do not hold the snapshot, and are written when they can be", async () => {
    const errors = [];
    const said = console.error;
    console.error = (line) => errors.push(line);
    try {
      let full = true;
      const written = [];
      const s = await start(yard([]), {
        remember: (slots) => {
          if (full) throw new Error("no space left on device");
          written.push(slots);
        },
      });
      const response = await fetch(`${s.url}/api/snapshot`);
      expect(response.status).toBe(200);
      const { layout } = await response.json();
      expect(layout.depots).toEqual({ signalbox: 0 });
      expect(errors).toEqual(["signalbox: layout: no space left on device"]);
      full = false;
      await fetch(`${s.url}/api/snapshot`);
      expect(written).toEqual([layout]);
    } finally {
      console.error = said;
    }
  });

  // The script itself, as npm run live starts it, against a yard whose view
  // is a server in this file, on a free loopback port: one depot, and
  // nothing else.
  async function served(home, args = []) {
    const lists = { "/depots": "depots", "/flows": "depots", "/groups": "groups", "/routes": "routes", "/crew": "crew", "/peers": "peers", "/beads": "beads", "/sessions": "list", "/deps": "deps" };
    const view = createServer((req, res) => {
      const { pathname } = new URL(req.url, "http://view");
      const rows = pathname === "/depots" ? [{ name: "papers", kind: "dir" }] : pathname === "/flows" ? [{ name: "papers", kind: "dir", flows: [] }] : [];
      res.writeHead(lists[pathname] === undefined ? 404 : 200, { "content-type": "application/json" });
      res.end(JSON.stringify(lists[pathname] === undefined ? { error: "not found" } : { [lists[pathname]]: rows, head: 0 }));
    });
    await new Promise((done) => view.listen(0, "127.0.0.1", done));
    running.push(() => new Promise((done) => view.close(done)));
    // The page it was built with holds another yard's slots.
    const built = join(dir, "built");
    mkdirSync(built, { recursive: true });
    writeFileSync(join(built, "index.html"), "<!doctype html><title>signalbox</title>");
    writeFileSync(join(built, "layout.json"), JSON.stringify({ depots: { gauge: 0, sextant: 1, wharf: 2, "wharf.dev": 3 }, peers: { quay: 0 } }));
    // Nothing of this session's: its yard's view and aiquokka are not asked,
    // and there is no yardr to run: none is on the PATH, and YARDR names one
    // that would say so.
    const env = { PATH: "/usr/bin:/bin", HOME: home, YARDR_HOME: home, YARDR_WEB: `http://127.0.0.1:${view.address().port}`, YARDR: join(dir, "no-such-yardr"), AIQUOKKA: join(dir, "no-such-aiquokka") };
    const child = spawn(process.execPath, [fileURLToPath(new URL("../scripts/serve.mjs", import.meta.url)), "--port", "0", "--dir", built, ...args], { env, stdio: ["ignore", "pipe", "pipe"] });
    const ended = new Promise((done) => child.on("close", (code) => done(code)));
    running.push(async () => {
      child.kill();
      await ended;
    });
    let out = "";
    let err = "";
    child.stderr.on("data", (d) => (err += d));
    const url = await new Promise((done) => {
      child.stdout.on("data", (d) => {
        out += d;
        const at = /http:\/\/127\.0\.0\.1:\d+/.exec(out);
        if (at) done(at[0]);
      });
      void ended.then(() => done(undefined));
    });
    return { url, code: ended, said: () => err, told: () => out, kill: (signal) => child.kill(signal) };
  }

  test("the script keeps a yard's slots in its home, and reads none from beside the page", async () => {
    const home = join(dir, "home");
    mkdirSync(home);
    const file = join(home, "signalbox", "layout.json");
    const s = await served(home);
    const { layout } = await (await fetch(`${s.url}/api/snapshot`)).json();
    expect(layout.depots).toEqual({ papers: 0 });
    expect(layout.peers).toEqual({});
    expect(JSON.parse(readFileSync(file, "utf8"))).toEqual(layout);
  });

  test("--layout names another file, and one that is no JSON stops the script as it is", async () => {
    const home = join(dir, "home-other");
    mkdirSync(home);
    const file = join(dir, "other-layout.json");
    writeFileSync(file, JSON.stringify({ depots: { gone: 0 } }));
    const s = await served(home, ["--layout", file]);
    expect((await (await fetch(`${s.url}/api/snapshot`)).json()).layout.depots).toEqual({ gone: 0, papers: 1 });
    expect(recall(file).depots).toEqual({ gone: 0, papers: 1 });
    expect(existsSync(join(home, "signalbox"))).toBe(false);

    writeFileSync(file, "{ half");
    const before = statSync(file).mtimeMs;
    const broken = await served(home, ["--layout", file]);
    expect(broken.url).toBeUndefined();
    expect(await broken.code).toBe(1);
    expect(broken.said()).toContain(file);
    expect(readFileSync(file, "utf8")).toBe("{ half");
    expect(statSync(file).mtimeMs).toBe(before);
  });

  test("--hide names the parts it keeps back on the startup line, repeated or apart with commas", async () => {
    const home = join(dir, "home-hide");
    mkdirSync(home);
    const s = await served(home, ["--hide", "body", "--hide", "notes,events"]);
    expect(s.url).toBeDefined();
    await until(() => s.told().includes("hiding"));
    expect(s.told()).toContain("signalbox: hiding body, notes, events");
    // Nothing named, nothing said.
    mkdirSync(join(dir, "home-plain"));
    const plain = await served(join(dir, "home-plain"), []);
    expect(plain.url).toBeDefined();
    expect((await fetch(`${plain.url}/api/snapshot`)).status).toBe(200);
    expect(plain.told()).not.toContain("hiding");
  });

  test("--hide names body, notes, events; anything else is usage", async () => {
    const home = join(dir, "home-hide-bad");
    mkdirSync(home);
    const s = await served(home, ["--hide", "history"]);
    expect(s.url).toBeUndefined();
    expect(await s.code).toBe(2);
    expect(s.said()).toContain("usage: serve.mjs");
  });

  test("--hide title implies body and notes on the startup line: a nameless wagon has no card", async () => {
    const home = join(dir, "home-hide-title");
    mkdirSync(home);
    const s = await served(home, ["--hide", "title"]);
    expect(s.url).toBeDefined();
    await until(() => s.told().includes("hiding"));
    expect(s.told()).toContain("signalbox: hiding title, body, notes");
  });

  test("--depot names the depots served on the startup line, repeated or apart with commas; a name of no depot is accepted", async () => {
    const home = join(dir, "home-depot");
    mkdirSync(home);
    const s = await served(home, ["--depot", "papers", "--depot", "elsewhere,papers "]);
    expect(s.url).toBeDefined();
    await until(() => s.told().includes("serving depots"));
    expect(s.told()).toContain("signalbox: serving depots papers, elsewhere");
    // The yard has no depot elsewhere: served anyway, the yard may add it
    // later, and what it has is cut to papers.
    expect((await (await fetch(`${s.url}/api/snapshot`)).json()).yard.depots).toEqual([{ name: "papers", kind: "dir" }]);
    // Nothing named, nothing said.
    mkdirSync(join(dir, "home-plain-depot"));
    const plain = await served(join(dir, "home-plain-depot"), []);
    expect(plain.url).toBeDefined();
    expect((await fetch(`${plain.url}/api/snapshot`)).status).toBe(200);
    expect(plain.told()).not.toContain("serving depots");
  });

  test("--only depots goes with --depot and says what the script keeps to on the startup line: no depot named, or another part, is usage", async () => {
    const home = join(dir, "home-only");
    mkdirSync(home);
    const s = await served(home, ["--depot", "papers", "--only", "depots"]);
    expect(s.url).toBeDefined();
    await until(() => s.told().includes("keeping to"));
    expect(s.told()).toContain("signalbox: keeping to depots: nothing that no served depot names is sent");
    // The flag reaches the routes: nobody was asked for a quota, so the
    // snapshot has none, not even a null.
    const body = await (await fetch(`${s.url}/api/snapshot`)).json();
    expect(body).not.toHaveProperty("quota");
    expect(body.yard.depots).toEqual([{ name: "papers", kind: "dir" }]);
    // Nothing named, nothing said, and the quota is a field as ever.
    mkdirSync(join(dir, "home-plain-only"));
    const plain = await served(join(dir, "home-plain-only"), ["--depot", "papers"]);
    expect(plain.url).toBeDefined();
    expect(await (await fetch(`${plain.url}/api/snapshot`)).json()).toHaveProperty("quota");
    expect(plain.told()).not.toContain("keeping to");
    // With no depot to keep to, there is nothing to serve.
    mkdirSync(join(dir, "home-only-bare"));
    const bare = await served(join(dir, "home-only-bare"), ["--only", "depots"]);
    expect(bare.url).toBeUndefined();
    expect(await bare.code).toBe(2);
    expect(bare.said()).toContain("--only depots keeps to the depots --depot names");
    // Depots are the one thing it can keep to.
    mkdirSync(join(dir, "home-only-bad"));
    const bad = await served(join(dir, "home-only-bad"), ["--depot", "papers", "--only", "peers"]);
    expect(bad.url).toBeUndefined();
    expect(await bad.code).toBe(2);
    expect(bad.said()).toContain("usage: serve.mjs");
  });

  test("a signal stops the script, with a line saying which", async () => {
    const home = join(dir, "home-signal");
    mkdirSync(home);
    const s = await served(home);
    expect(s.url).toBeDefined();
    expect((await fetch(`${s.url}/api/snapshot`)).status).toBe(200);
    s.kill("SIGTERM");
    await s.code;
    expect(s.said()).toContain("signalbox: stopping on SIGTERM");
  });

  test("a yard that does not answer is an error, without what it said", async () => {
    const y = yard(span(1, 3));
    y.down = true;
    const s = await start(y);
    let response;
    const said = await terminal(async () => (response = await fetch(`${s.url}/api/snapshot`)));
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ error: "the yard did not answer" });
    // The terminal has which route it was, and why.
    expect(said).toHaveLength(1);
    expect(said[0]).toMatch(/^signalbox: snapshot: http:\/\/yard\/\S+: connect ECONNREFUSED 127\.0\.0\.1:8791$/);
  });

  test("a view that ends its stream before the yard's head is no snapshot", async () => {
    const y = yard(span(1, 3));
    const whole = y.fetch;
    // The log ends at 2, and the lists say 3.
    y.fetch = async (url, init) => {
      const response = await whole(url, init);
      if (new URL(url).pathname === "/events") y.stop();
      return response;
    };
    y.events.pop();
    const run = yardr("http://yard", async (url, init) => (new URL(url).pathname === "/events" ? y.fetch(url, init) : Response.json({ ...(await (await whole(url, init)).json()), head: 3 })));
    await expect(snapshot(run)).rejects.toThrow("the stream ended before the yard's head, 3");
  });

  test("the window is the events of the yard's newest sequence numbers, read off the stream until its head", async () => {
    const y = yard(span(1, 30));
    const { log } = await snapshot(y.run, 10);
    expect(log.events).toEqual(span(21, 30));
    expect(y.asked).toContain("/events?format=json&after=20");
    // The stream goes on; the snapshot has hung up.
    expect(y.streams.size).toBe(0);
    // A yard nothing has happened in has no stream to read.
    const empty = yard([]);
    expect((await snapshot(empty.run)).log.events).toEqual([]);
    expect(empty.asked.some((a) => a.startsWith("/events"))).toBe(false);
  });

  test("the snapshot returns when the yard's newest event is one a visitor is not told", async () => {
    // The lists say head 3, and the stream sends id 3 with no data: the
    // yard's word that the cursor passes an untold event.
    const y = yard([...span(1, 2), { ...event(3), untold: true }]);
    const taking = snapshot(y.run);
    // A told event lands while the snapshot reads: without the fix the
    // snapshot waits for it and carries it in the window.
    y.push(event(4));
    const { log } = await taking;
    expect(log.events).toEqual(span(1, 2));
    expect(y.streams.size).toBe(0);
  });

});

describe("the status", () => {
  // Two hold a session: a is a manual group's claim, which the yard says is
  // not worked, and b an agent's. Two wait on a person (b is one), one neither.
  const crew = [
    { id: "signalbox-a", title: "a", type: "task", stage: "backlog", status: "open", depot: "signalbox", priority: 1, group: "backlog", session: "4wbdbdwypgzzjr5vgfwr", working: false },
    { id: "signalbox-b", title: "b", type: "task", stage: "decide", status: "open", depot: "signalbox", priority: 2, group: "builders", session: "8xkq2m0vn9zzjr5vgfwr", working: true },
    { id: "signalbox-c", title: "c", type: "task", stage: "decide", status: "open", depot: "signalbox", priority: 3 },
    { id: "signalbox-d", title: "d", type: "task", stage: "review", status: "open", depot: "signalbox", priority: 4 },
  ];

  test("this yard's working and waiting counts for yardr.dev, from the last snapshot, starting none", async () => {
    const y = yard([]);
    y.groups = [
      { name: "backlog", runner: "manual" },
      { name: "builders", runner: "herdr" },
    ];
    y.open = crew;
    const s = await start(y);
    const snap = (await (await fetch(`${s.url}/api/snapshot`)).json()).yard;
    const taken = snap.taken_at;
    // Both hold a session, and the board has what the yard says: a manual
    // group's claim is not worked.
    expect(snap.beads.slice(0, 2).map((b) => b.working)).toEqual([false, true]);
    const asked = y.asked.length;
    const response = await fetch(`${s.url}/api/status`);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toMatch(/^application\/json/);
    expect(response.headers.get("access-control-allow-origin")).toBe("https://yardr.dev");
    expect(response.headers.get("cache-control")).toBe("public, max-age=30");
    const body = await response.json();
    // Only those keys: no titles, ids or names.
    expect(Object.keys(body).sort()).toEqual(["taken_at", "waiting", "working"]);
    expect(body).toEqual({ working: 1, waiting: 2, taken_at: taken });
    // Neither this request nor the next asked the view for anything.
    expect(y.asked).toHaveLength(asked);
    expect(await (await fetch(`${s.url}/api/status`)).json()).toEqual(body);
    expect(y.asked).toHaveLength(asked);
    // The next snapshot teaches new counts.
    y.open = y.open.slice(2);
    const next = (await (await fetch(`${s.url}/api/snapshot`)).json()).yard.taken_at;
    expect(await (await fetch(`${s.url}/api/status`)).json()).toEqual({ working: 0, waiting: 1, taken_at: next });
  });

  test("no snapshot yet is no status, and starts one refresh", async () => {
    const y = yard([]);
    let takes = 0;
    const whole = y.snapshot;
    y.snapshot = async (...args) => { takes++; return whole(...args); };
    const s = await start(y);
    const response = await fetch(`${s.url}/api/status`);
    expect(response.status).toBe(503);
    expect(response.headers.get("access-control-allow-origin")).toBe("https://yardr.dev");
    expect(await response.json()).toEqual({ error: "no snapshot yet" });
    expect(takes).toBe(1);
    // The refresh lands: the next status answers.
    let body;
    for (let n = 0; n < 200; n++) {
      const next = await fetch(`${s.url}/api/status`);
      if (next.status === 200) { body = await next.json(); break; }
      await new Promise((go) => setTimeout(go, 5));
    }
    expect(body).toBeDefined();
    expect(Object.keys(body).sort()).toEqual(["taken_at", "waiting", "working"]);
    expect(takes).toBe(1);

    // With --only depots, the status refresh reads a log window too, but it
    // sends no events. The first later snapshot therefore numbers its own
    // window from the start of this run.
    const filtered = yard(span(1, 4));
    filtered.open = [crew[1], crew[3]];
    let filteredTakes = 0;
    filtered.snapshot = async () => { filteredTakes++; return snapshot(filtered.run, 2); };
    const scoped = await start(filtered, { depot: ["signalbox"], only: ["depots"] });
    expect((await fetch(`${scoped.url}/api/status`)).status).toBe(503);
    let counts;
    for (let n = 0; n < 200 && counts === undefined; n++) {
      const next = await fetch(`${scoped.url}/api/status`);
      if (next.status === 200) counts = await next.json();
      else await new Promise((go) => setTimeout(go, 5));
    }
    expect(counts).toMatchObject({ working: 1, waiting: 1 });
    expect(filteredTakes).toBe(1);
    filtered.push(event(5), event(6));
    const { log } = await (await fetch(`${scoped.url}/api/snapshot`)).json();
    expect(log.events.map((e) => e.seq % PER_MS)).toEqual([1, 2]);
  });

  test("an old status starts one refresh in the background, and answers without waiting", async () => {
    expect(STATUS_EVERY).toBe(60_000);
    const y = yard([]);
    y.groups = [
      { name: "backlog", runner: "manual" },
      { name: "builders", runner: "herdr" },
    ];
    y.open = crew;
    const whole = y.snapshot;
    const old = new Date(Date.now() - STATUS_EVERY - 5000).toISOString();
    let takes = 0;
    y.snapshot = async (...args) => {
      takes++;
      const out = await whole(...args);
      out.yard = { ...out.yard, taken_at: old };
      return out;
    };
    const s = await start(y);
    await fetch(`${s.url}/api/snapshot`);
    expect(takes).toBe(1);
    // The refresh takes fresh snapshots now, with new counts to show it landed.
    y.snapshot = async (...args) => { takes++; return whole(...args); };
    y.open = y.open.slice(2);
    const first = await (await fetch(`${s.url}/api/status`)).json();
    expect(first).toEqual({ working: 1, waiting: 2, taken_at: old });
    expect(takes).toBe(2);
    let body = first;
    for (let n = 0; n < 200 && body.taken_at === old; n++) {
      await new Promise((go) => setTimeout(go, 5));
      body = await (await fetch(`${s.url}/api/status`)).json();
    }
    expect(body.taken_at).not.toBe(old);
    expect(body).toEqual({ working: 0, waiting: 1, taken_at: body.taken_at });
    expect(takes).toBe(2);
  });

  test("a burst of visitors starts one refresh", async () => {
    const y = yard([]);
    y.groups = [
      { name: "backlog", runner: "manual" },
      { name: "builders", runner: "herdr" },
    ];
    y.open = crew;
    const whole = y.snapshot;
    const old = new Date(Date.now() - STATUS_EVERY - 5000).toISOString();
    y.snapshot = async (...args) => {
      const out = await whole(...args);
      out.yard = { ...out.yard, taken_at: old };
      return out;
    };
    const s = await start(y);
    await fetch(`${s.url}/api/snapshot`);
    let takes = 0;
    let release;
    const gate = new Promise((go) => (release = go));
    try {
      y.snapshot = async (...args) => { takes++; await gate; return whole(...args); };
      const burst = await Promise.all(Array.from({ length: 5 }, () => fetch(`${s.url}/api/status`).then((r) => r.json())));
      for (const body of burst) expect(body.taken_at).toBe(old);
      expect(takes).toBe(1);
    } finally {
      release();
    }
    let body;
    for (let n = 0; n < 200; n++) {
      body = await (await fetch(`${s.url}/api/status`)).json();
      if (body.taken_at !== old) break;
      await new Promise((go) => setTimeout(go, 5));
    }
    expect(body.taken_at).not.toBe(old);
    expect(takes).toBe(1);
  });

  test("--depot: /api/status counts every depot while /api/snapshot leaves out the hidden one", async () => {
    const { y } = twoDepots();
    const served = y.open.find((b) => b.id === "yardr-1");
    served.stage = "decide";
    served.session = "4wbdbdwypgzzjr5vgfwr";
    const hidden = y.open.find((b) => b.id === "yardr-hosted-2");
    hidden.stage = "decide";
    hidden.session = "8xkq2m0vn9zzjr5vgfwr";
    const s = await start(y, { depot: ["yardr"] });
    const snap = await (await fetch(`${s.url}/api/snapshot`)).json();
    expect(snap.yard.beads.map((b) => b.id)).toEqual(["yardr-1"]);
    const body = await (await fetch(`${s.url}/api/status`)).json();
    // The counts alone leave: no names, titles or ids.
    expect(Object.keys(body).sort()).toEqual(["taken_at", "waiting", "working"]);
    expect(JSON.stringify(body)).not.toContain("yardr-hosted");
    expect(body).toEqual({ working: 2, waiting: 2, taken_at: snap.yard.taken_at });
  });
});

describe("the badge", () => {
  // The same crew as the status: one at work, two waiting on a person.
  const crew = [
    { id: "signalbox-a", title: "a", type: "task", stage: "backlog", status: "open", depot: "signalbox", priority: 1, group: "backlog", session: "4wbdbdwypgzzjr5vgfwr", working: false },
    { id: "signalbox-b", title: "b", type: "task", stage: "decide", status: "open", depot: "signalbox", priority: 2, group: "builders", session: "8xkq2m0vn9zzjr5vgfwr", working: true },
    { id: "signalbox-c", title: "c", type: "task", stage: "decide", status: "open", depot: "signalbox", priority: 3 },
    { id: "signalbox-d", title: "d", type: "task", stage: "review", status: "open", depot: "signalbox", priority: 4 },
  ];
  const groups = [
    { name: "backlog", runner: "manual" },
    { name: "builders", runner: "herdr" },
  ];

  test("the yard's counts as a shields.io endpoint badge, from the last snapshot, starting none", async () => {
    const y = yard([]);
    y.groups = groups;
    y.open = crew;
    const s = await start(y);
    await fetch(`${s.url}/api/snapshot`);
    const asked = y.asked.length;
    const response = await fetch(`${s.url}/api/badge`);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toMatch(/^application\/json/);
    expect(response.headers.get("access-control-allow-origin")).toBe("https://yardr.dev");
    expect(response.headers.get("cache-control")).toBe("public, max-age=60");
    const body = await response.json();
    // Only those keys: the endpoint schema, no taken_at, titles, ids or names.
    expect(Object.keys(body).sort()).toEqual(["color", "label", "message", "schemaVersion"]);
    expect(body).toEqual({ schemaVersion: 1, label: "yard", message: "1 working · 2 waiting", color: "brightgreen" });
    // This request asked the view for nothing.
    expect(y.asked).toHaveLength(asked);
    // The next snapshot teaches a new message.
    y.open = y.open.slice(2);
    await fetch(`${s.url}/api/snapshot`);
    expect(await (await fetch(`${s.url}/api/badge`)).json()).toEqual({ schemaVersion: 1, label: "yard", message: "0 working · 1 waiting", color: "brightgreen" });
  });

  test("no snapshot yet shares one refresh and answers both visitors", async () => {
    const y = yard([]);
    let takes = 0;
    let release;
    const gate = new Promise((go) => (release = go));
    const whole = y.snapshot;
    y.snapshot = async (...args) => { takes++; await gate; return whole(...args); };
    const s = await start(y);
    try {
      const waiting = [fetch(`${s.url}/api/badge`), fetch(`${s.url}/api/badge`)];
      // Both visitors are waiting on the same initial refresh.
      await until(() => takes === 1);
      release();
      for (const response of await Promise.all(waiting)) {
        expect(response.status).toBe(200);
        expect(response.headers.get("access-control-allow-origin")).toBe("https://yardr.dev");
        expect(response.headers.get("cache-control")).toBe("public, max-age=60");
        expect(await response.json()).toEqual({ schemaVersion: 1, label: "yard", message: "0 working · 0 waiting", color: "brightgreen" });
      }
    } finally {
      release();
    }
    expect(takes).toBe(1);
  });

  test("stale and future timestamps wait for the refresh and answer the counts", async () => {
    expect(BADGE_EVERY).toBe(600_000);
    const y = yard([]);
    y.groups = groups;
    y.open = crew;
    const whole = y.snapshot;
    const old = new Date(Date.now() - BADGE_EVERY - 5000).toISOString();
    let takes = 0;
    y.snapshot = async (...args) => {
      takes++;
      const out = await whole(...args);
      out.yard = { ...out.yard, taken_at: old };
      return out;
    };
    const s = await start(y);
    await fetch(`${s.url}/api/snapshot`);
    expect(takes).toBe(1);
    // The refresh takes fresh snapshots now, with new counts to show it landed.
    y.snapshot = async (...args) => { takes++; return whole(...args); };
    y.open = y.open.slice(2);
    const response = await fetch(`${s.url}/api/badge`);
    expect(response.headers.get("cache-control")).toBe("public, max-age=60");
    expect(await response.json()).toEqual({ schemaVersion: 1, label: "yard", message: "0 working · 1 waiting", color: "brightgreen" });
    expect(takes).toBe(2);

    // The header hides a future timestamp too. Treat it as unknown and
    // wait for the refresh rather than displaying counts the header would
    // hide.
    const futureY = yard([]);
    const futureWhole = futureY.snapshot;
    const now = 1_000_000;
    const future = new Date(now + 5000).toISOString();
    let futureTakes = 0;
    futureY.snapshot = async (...args) => {
      futureTakes++;
      const out = await futureWhole(...args);
      out.yard = { ...out.yard, taken_at: future };
      return out;
    };
    const futureServer = await start(futureY, { clock: () => now });
    await fetch(`${futureServer.url}/api/snapshot`);
    expect(futureTakes).toBe(1);
    futureY.snapshot = async (...args) => {
      futureTakes++;
      const out = await futureWhole(...args);
      out.yard = { ...out.yard, taken_at: new Date(now).toISOString() };
      return out;
    };
    const futureBody = await (await fetch(`${futureServer.url}/api/badge`)).json();
    expect(futureBody).toEqual({ schemaVersion: 1, label: "yard", message: "0 working · 0 waiting", color: "brightgreen" });
    expect(futureTakes).toBe(2);
  });

  test("a refresh that fails is offline with max-age=10, never an error", async () => {
    const y = yard([]);
    y.down = true;
    let takes = 0;
    const whole = y.snapshot;
    y.snapshot = async (...args) => { takes++; return whole(...args); };
    const s = await start(y);
    let response;
    const said = await terminal(async () => (response = await fetch(`${s.url}/api/badge`)));
    expect(response.status).toBe(200);
    expect(response.headers.get("access-control-allow-origin")).toBe("https://yardr.dev");
    expect(response.headers.get("cache-control")).toBe("public, max-age=10");
    expect(await response.json()).toEqual({ schemaVersion: 1, label: "yard", message: "offline", color: "lightgrey" });
    expect(takes).toBe(1);
    // The terminal has which route it was, and why.
    expect(said).toHaveLength(1);
    expect(said[0]).toMatch(/^signalbox: snapshot: http:\/\/yard\/\S+: connect ECONNREFUSED 127\.0\.0\.1:8791$/);
  });

  test("a refresh held past the bound is offline with max-age=10, and the next badge reads the counts", async () => {
    expect(BADGE_WAIT).toBe(3000);
    const y = yard([]);
    let takes = 0;
    let release;
    const gate = new Promise((go) => (release = go));
    const whole = y.snapshot;
    const s = await start(y);
    try {
      y.snapshot = async (...args) => { takes++; await gate; return whole(...args); };
      const response = await fetch(`${s.url}/api/badge`);
      expect(response.headers.get("cache-control")).toBe("public, max-age=10");
      expect(await response.json()).toEqual({ schemaVersion: 1, label: "yard", message: "offline", color: "lightgrey" });
      expect(takes).toBe(1);
    } finally {
      release();
    }
    // The held refresh lands: the next badge reads the counts, from the
    // same refresh.
    expect(await (await fetch(`${s.url}/api/badge`)).json()).toEqual({ schemaVersion: 1, label: "yard", message: "0 working · 0 waiting", color: "brightgreen" });
    expect(takes).toBe(1);
  });

  test("a burst of badge and status visitors starts one refresh", async () => {
    const y = yard([]);
    y.groups = groups;
    y.open = crew;
    const whole = y.snapshot;
    const old = new Date(Date.now() - STATUS_EVERY - 5000).toISOString();
    y.snapshot = async (...args) => {
      const out = await whole(...args);
      out.yard = { ...out.yard, taken_at: old };
      return out;
    };
    const s = await start(y);
    await fetch(`${s.url}/api/snapshot`);
    let takes = 0;
    let release;
    const gate = new Promise((go) => (release = go));
    try {
      y.snapshot = async (...args) => { takes++; await gate; return whole(...args); };
      const burst = await Promise.all([
        ...Array.from({ length: 3 }, () => fetch(`${s.url}/api/badge`).then((r) => r.json())),
        ...Array.from({ length: 2 }, () => fetch(`${s.url}/api/status`).then((r) => r.json())),
      ]);
      // Older than a minute but fresher than ten: the badge reads the counts
      // while the status answers what is held, and one refresh is on its way.
      for (const body of burst.slice(0, 3)) expect(body.message).toBe("1 working · 2 waiting");
      for (const body of burst.slice(3)) expect(body.taken_at).toBe(old);
      expect(takes).toBe(1);
    } finally {
      release();
    }
    let taken = old;
    for (let n = 0; n < 200 && taken === old; n++) {
      await new Promise((go) => setTimeout(go, 5));
      taken = (await (await fetch(`${s.url}/api/status`)).json()).taken_at;
    }
    expect(taken).not.toBe(old);
    expect(takes).toBe(1);
  });
});

describe("the quota", () => {
  const fuel = (used) => ({ taken_at: "2099-01-01T00:00:00Z", providers: [{ key: "claude", name: "Claude", weekly: { used_percent: used } }] });
  // aiquokka: how often it was asked, and a clock the test moves.
  function provider() {
    const p = { asked: 0, used: 10, now: 1_000_000, down: false };
    p.quota = async () => {
      p.asked++;
      if (p.down) throw new Error("/Users/someone/bin/aiquokka --json: not found");
      return fuel(p.used);
    };
    p.clock = () => p.now;
    return p;
  }
  const taken = async (s) => (await (await fetch(`${s.url}/api/snapshot`)).json()).quota;

  test("in the snapshot, and asked once a minute at most, however many ask", async () => {
    const p = provider();
    const s = await start(yard([]), { quota: p.quota, clock: p.clock });
    expect(await Promise.all([taken(s), taken(s), taken(s)])).toEqual([fuel(10), fuel(10), fuel(10)]);
    expect(p.asked).toBe(1);
    p.used = 20;
    p.now += QUOTA_EVERY - 1;
    await s.refuel();
    expect(await taken(s)).toEqual(fuel(10));
    expect(p.asked).toBe(1);
    p.now += 1;
    expect(await taken(s)).toEqual(fuel(20));
    expect(p.asked).toBe(2);
    expect(QUOTA_EVERY).toBeGreaterThanOrEqual(60_000);
  });

  test("on the feed as its own kind of message, with no id: when it was asked again, and for a page that comes later", async () => {
    const y = yard(span(1, 2));
    const p = provider();
    const s = await start(y, { quota: p.quota, clock: p.clock });
    const page = await listen(`${s.url}/api/feed?after=2`);
    // Asked when a listener comes.
    expect(await page.next()).toEqual({ id: Number.NaN, event: "quota", data: fuel(10) });
    p.used = 30;
    await s.refuel();
    p.now += QUOTA_EVERY;
    y.push(event(3));
    await s.refuel();
    const got = await page.take(2);
    expect(got.find((m) => m.event === "quota")).toEqual({ id: Number.NaN, event: "quota", data: fuel(30) });
    // The yard's events keep their numbers: a page comes back after the last.
    expect(got.find((m) => m.event === "message").id).toBe(3);
    expect(p.asked).toBe(2);
    // Another page, within the minute: the last answer, and nobody is asked.
    const later = await listen(`${s.url}/api/feed?after=3`);
    expect(await later.next()).toEqual({ id: Number.NaN, event: "quota", data: fuel(30) });
    expect(p.asked).toBe(2);
    page.close();
    later.close();
  });

  test("no aiquokka: the snapshot and the feed say null, the page is served, and it is asked no more often", async () => {
    const p = provider();
    p.down = true;
    const said = [];
    const error = console.error;
    console.error = (text) => said.push(text);
    try {
      const s = await start(yard([]), { quota: p.quota, clock: p.clock });
      const response = await fetch(`${s.url}/api/snapshot`);
      expect(response.status).toBe(200);
      expect((await response.json()).quota).toBeNull();
      const page = await listen(`${s.url}/api/feed`);
      expect(await page.next()).toEqual({ id: Number.NaN, event: "quota", data: null });
      expect(p.asked).toBe(1);
      p.now += QUOTA_EVERY;
      expect(await taken(s)).toBeNull();
      expect(p.asked).toBe(2);
      // It comes back: the next answer is passed on.
      p.down = false;
      p.now += QUOTA_EVERY;
      expect(await taken(s)).toEqual(fuel(10));
      page.close();
    } finally {
      console.error = error;
    }
    // Said once on the terminal, not once a minute.
    expect(said).toEqual(["signalbox: quota: /Users/someone/bin/aiquokka --json: not found"]);
  });

  test("a provider that hangs does not hold the snapshot: it goes with the last answer", async () => {
    const p = provider();
    let answer;
    const s = await start(yard([]), { quota: () => new Promise((done) => (answer = done)), clock: p.clock, wait: 20 });
    expect(await taken(s)).toBeNull();
    const page = await listen(`${s.url}/api/feed`);
    answer(fuel(40));
    expect(await page.next()).toEqual({ id: Number.NaN, event: "quota", data: fuel(40) });
    expect(await taken(s)).toEqual(fuel(40));
    page.close();
  });

  // aiquokka, as a script that prints what it would.
  function standIn(script) {
    const bin = join(dir, "aiquokka");
    writeFileSync(bin, `#!/bin/sh\n${script}\n`);
    chmodSync(bin, 0o755);
    return bin;
  }

  test("asked of aiquokka --json, cut down; a machine without it is an error", async () => {
    const bin = standIn(`echo "$*" > "${dir}/quota-args"; echo '{"claude":{"provider":"Claude","plan":"max","account":{"email":"someone@secret.example"},"windows":[{"id":"weekly_all","used_percent":55,"resets_at":"2099-01-05T13:00:00Z","duration_seconds":604800}]},"grok":{"error":"no session"}}'`);
    const got = await quota(bin);
    expect(got.providers).toEqual([{ key: "claude", name: "Claude", plan: "max", weekly: { used_percent: 55, resets_at: "2099-01-05T13:00:00Z" } }]);
    expect(Number.isNaN(Date.parse(got.taken_at))).toBe(false);
    expect(readFileSync(join(dir, "quota-args"), "utf8").trim()).toBe("--json");
    await expect(quota(join(dir, "no-such-aiquokka"))).rejects.toThrow("not found");
    await expect(quota(standIn("echo sorry"))).rejects.toThrow("not JSON");
    await expect(quota(standIn("echo no network >&2; exit 1"))).rejects.toThrow("no network");
  });
});

describe("the yard's edges", () => {
  test("asked of the view once, whatever the number of beads: the blocks edges of the open ones", async () => {
    const y = yard([]);
    y.open = Array.from({ length: 20 }, (_, n) => ({ id: `signalbox-${n}`, title: "t", type: "task", stage: "backlog", status: "open", depot: "signalbox", priority: 2 }));
    y.closed = [{ id: "signalbox-done", title: "t", type: "task", stage: "merged", status: "closed", depot: "signalbox", priority: 2 }];
    const edge = (from, to, kind = "blocks") => ({ from, to, kind, created_at: "2099-01-01T00:00:00Z" });
    y.deps = [edge("signalbox-0", "signalbox-1"), edge("signalbox-9", "signalbox-1", "discovered-from"), edge("signalbox-gone", "signalbox-done")];
    const { yard: now } = await snapshot(y.run);
    expect(now.edges).toEqual([{ from: "signalbox-0", to: "signalbox-1" }]);
    expect(y.asked.filter((a) => a.startsWith("/deps"))).toEqual(["/deps"]);
    // Nine lists: /peers answers the operator alone and is not read.
    expect(y.asked).toHaveLength(9);
  });
});

describe("a bead", () => {
  const detail = { bead: { id: "signalbox-a", title: "a", depot: "signalbox", body: "the body" }, notes: [{ author: "signalbox-a-new", at: "2099-01-01T00:00:00Z", text: "built" }] };
  // A yard of one bead, and what it was asked for.
  const one = () => {
    const asked = [];
    const of = { ...yard([]), bead: async (id) => (asked.push(id), id === "signalbox-a" ? detail : undefined) };
    return { asked, of };
  };

  test("the bead with its body and notes", async () => {
    const { of } = one();
    const s = await start(of);
    const response = await fetch(`${s.url}/api/bead/signalbox-a`);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toMatch(/^application\/json/);
    expect(await response.json()).toEqual(detail);
  });

  test("an id the yard does not know is not found, and no error", async () => {
    const { of, asked } = one();
    const s = await start(of);
    const response = await fetch(`${s.url}/api/bead/signalbox-zzzz`);
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "not found" });
    expect(asked).toEqual(["signalbox-zzzz"]);
  });

  test("a bead with no depot is not found, hiding or not: the yard's own", async () => {
    const { bead, notes } = detail;
    const { depot: _own, ...own } = bead;
    const pages = {
      "signalbox-a": detail,
      "yardmaster-journal": { bead: { ...own, id: "yardmaster-journal" }, notes },
      "mem-x": { bead: { ...own, id: "mem-x" }, notes: [] },
    };
    const of = { ...yard([]), bead: async (id) => pages[id] };
    for (const hide of [[], ["body", "notes", "events"]]) {
      const s = await start(of, { hide });
      for (const id of ["yardmaster-journal", "mem-x"]) {
        const response = await fetch(`${s.url}/api/bead/${id}`);
        expect(response.status, `${hide}:${id}`).toBe(404);
        expect(await response.json(), `${hide}:${id}`).toEqual({ error: "not found" });
      }
      expect((await fetch(`${s.url}/api/bead/signalbox-a`)).status, `${hide}`).toBe(200);
    }
  });

  test("a hidden title is not found: a nameless wagon has no card", async () => {
    const of = { ...yard([]), bead: async () => detail };
    const s = await start(of, { hide: ["title"] });
    const response = await fetch(`${s.url}/api/bead/signalbox-a`);
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "not found" });
  });

  test("a bead of a depot not named is not found", async () => {
    const pages = {
      "yardr-1": { bead: { id: "yardr-1", title: "one", depot: "yardr", body: "the body" }, notes: [] },
      "yardr-hosted-2": { bead: { id: "yardr-hosted-2", title: "two", depot: "yardr-hosted", body: "the body" }, notes: [] },
    };
    const of = { ...yard([]), bead: async (id) => pages[id] };
    const s = await start(of, { depot: ["yardr"] });
    expect((await fetch(`${s.url}/api/bead/yardr-1`)).status).toBe(200);
    const response = await fetch(`${s.url}/api/bead/yardr-hosted-2`);
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "not found" });
  });

  test("a hidden body is left out, beside whole notes; hidden notes are heads alone, beside the body", async () => {
    const of = { ...yard([]), bead: async () => detail };
    const body = await start(of, { hide: ["body"] });
    expect(await (await fetch(`${body.url}/api/bead/signalbox-a`)).json()).toEqual({
      bead: { id: "signalbox-a", title: "a", depot: "signalbox" },
      notes: detail.notes,
      hidden: ["body"],
    });
    const notes = await start(of, { hide: ["notes"] });
    expect(await (await fetch(`${notes.url}/api/bead/signalbox-a`)).json()).toEqual({
      bead: detail.bead,
      notes: [{ author: "signalbox-a-new", at: "2099-01-01T00:00:00Z" }],
      hidden: ["notes"],
    });
  });

  test("a hidden body is marked even when there are no notes", async () => {
    const of = { ...yard([]), bead: async () => ({ bead: { ...detail.bead }, notes: [] }) };
    const s = await start(of, { hide: ["body"] });
    expect(await (await fetch(`${s.url}/api/bead/signalbox-a`)).json()).toEqual({
      bead: { id: "signalbox-a", title: "a", depot: "signalbox" },
      notes: [],
      hidden: ["body"],
    });
  });

  test("what is no id is refused before the yard is asked", async () => {
    const { of, asked } = one();
    const s = await start(of);
    // A flag, a path, another command's words, upper case, nothing at all.
    for (const id of ["--help", "-a", ".x", "a/b", "a%2Fb", "a%20--all", "a;ls", "Signalbox-a", "a$(id)", ""]) {
      const response = await fetch(`${s.url}/api/bead/${id}`);
      expect(response.status, id).toBe(400);
      expect(await response.json(), id).toEqual({ error: "not a bead id" });
    }
    expect(asked).toEqual([]);
    expect((await fetch(`${s.url}/api/bead/signalbox-a`, { method: "POST" })).status).toBe(405);
  });

  test("a yard that does not answer is an error, without what it said", async () => {
    const s = await start({ ...yard([]), bead: async () => Promise.reject(new Error("/Users/someone/.yardr: no yard")) });
    const response = await fetch(`${s.url}/api/bead/signalbox-a`);
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ error: "the yard did not answer" });
  });

  test("asked of the view: the page of the bead, its bead and notes cut down", async () => {
    const y = yard([]);
    y.pages["signalbox-a"] = {
      bead: { id: "signalbox-a", title: "a", body: "the body", session: "4wbdbdwypgzzjr5vgfwr", uuid: "u" },
      notes: [{ author: "signalbox-a-new", at: "2099-01-01T00:00:00Z", text: "built", seq: 3 }],
      stage_file: { path: SECRET, text: "a stage" },
      sessions: [{ id: "4wbdbdwypgzzjr5vgfwr", handle: { brief: SECRET } }],
    };
    expect(await bead(y.run, "signalbox-a")).toEqual({
      bead: { id: "signalbox-a", title: "a", working: true, body: "the body" },
      notes: [{ author: "signalbox-a-new", at: "2099-01-01T00:00:00Z", text: "built" }],
    });
    expect(y.asked).toEqual(["/beads/signalbox-a"]);
  });

  test("asked of the view: a bead it does not have is nothing, any other failure an error", async () => {
    const y = yard([]);
    expect(await bead(y.run, "signalbox-zzzz")).toBeUndefined();
    const broken = yardr("http://yard/", async () => Response.json({ error: "mkdir /nowhere: read-only file system" }, { status: 500 }));
    await expect(bead(broken, "signalbox-a")).rejects.toThrow("http://yard/beads/signalbox-a: mkdir /nowhere: read-only file system");
    // Another program on the view's port.
    const other = yardr("http://yard", async () => new Response("<!doctype html>"));
    await expect(bead(other, "signalbox-a")).rejects.toThrow("http://yard/beads/signalbox-a: not JSON");
    const gone = yardr("http://yard", async () => new Response("no such page", { status: 404 }));
    expect(await bead(gone, "signalbox-a")).toBeUndefined();
  });

  test("the view is the one YARDR_WEB names, else yardr web serve's own address, and is asked for JSON", async () => {
    const asked = [];
    const ask = async (url, { headers }) => (asked.push([url, headers.accept]), Response.json({ depots: [], head: 7 }));
    const before = process.env.YARDR_WEB;
    try {
      delete process.env.YARDR_WEB;
      expect(await head(yardr(undefined, ask))).toBe(7);
      process.env.YARDR_WEB = "http://127.0.0.1:9000/";
      await head(yardr(undefined, ask));
    } finally {
      if (before === undefined) delete process.env.YARDR_WEB;
      else process.env.YARDR_WEB = before;
    }
    expect(asked).toEqual([
      ["http://127.0.0.1:8791/depots", "application/json"],
      ["http://127.0.0.1:9000/depots", "application/json"],
    ]);
  });
});

// --only depots: the server keeps to the depots served, and numbers its events.
describe("--only depots", () => {
  const at = "2099-01-01T00:00:00Z";
  // The names that are not the served depot's, which no answer may hold: the
  // other depot (quarry) with its group, bead, crew member and note, and the
  // yard's own: the default route's group, a group no served depot names, the
  // crew, a peer, and the allowances the quota command answers.
  const MARKS = ["quarry", "codex", "kimi", "yard-humans", "lonely-group", "scout-", "quay", "Zephyr", "zenith", "Quill", "61.5", "38.25", "used_percent"];
  const allowances = {
    taken_at: at,
    providers: [
      { key: "claude", name: "Zephyr", plan: "zenith", weekly: { used_percent: 61.5 } },
      { key: "codex", name: "Quill", weekly: { used_percent: 38.25 } },
    ],
  };
  const peers = [{ name: "quay", send: ["mail"], receive: ["mail"] }];
  // What the other depot, the crew and the peer did, and demo did: 1, 4, 8 and
  // 9 are demo's; 3 is a crew member's journal, 5 a peer, 7 a crew member's
  // status with no bead, 2, 6 and 10 are quarry's.
  const EVENTS = [
    { seq: 1, at, kind: "created", bead: "demo-1", data: { depot: "demo", stage: "new" } },
    { seq: 2, at, kind: "created", bead: "quarry-1", data: { depot: "quarry", stage: "new" } },
    { seq: 3, at, kind: "crew_started", bead: "scout-demo-journal", data: { crew: "scout-demo" } },
    { seq: 4, at, kind: "advanced", bead: "demo-1", data: { from: "new", to: "review", group: "demo-builders" } },
    { seq: 5, at, kind: "peer_added", data: { peer: "quay" } },
    { seq: 6, at, kind: "advanced", bead: "quarry-1", data: { from: "new", to: "done", group: "quarry-builders" } },
    { seq: 7, at, kind: "crew_status", data: { crew: "scout-quarry" } },
    { seq: 8, at, kind: "advanced", bead: "demo-2", data: { from: "review", to: "decide" } },
    { seq: 9, at, kind: "closed", bead: "demo-0", data: { reason: "merged" } },
    { seq: 10, at, kind: "closed", bead: "quarry-0", data: { reason: "merged" } },
  ];

  // A yard of two depots, demo and quarry, each with its own group, route,
  // crew member, bead and note, and what is the yard's: a default route, a
  // group nobody names, a peer (the view's /peers is not asked, so it is put
  // into the snapshot here), and slots remembered for quarry. demo-builders is
  // named by a stage alone, demo-reviewers and demo-decisions by routes alone.
  // Beads: demo's demo-1 is at work and demo-2 waits in decide; quarry has one
  // at work and two waiting.
  function rooms(events = EVENTS) {
    // Its own list: the yard pushes into it.
    const y = yard([...events]);
    y.structure.depots = [
      { name: "demo", kind: "git" },
      { name: "quarry", kind: "git" },
    ];
    y.structure.flows = [
      { name: "demo", kind: "git", flows: [{ name: "default", stages: [{ stage: "new", group: "demo-builders" }, { stage: "review" }, { stage: "decide", human: true }, { stage: "merged", terminal: true }] }] },
      { name: "quarry", kind: "git", flows: [{ name: "default", stages: [{ stage: "new", group: "quarry-builders" }, { stage: "done", terminal: true }] }] },
    ];
    y.groups = [
      { name: "demo-builders", runner: "herdr", limit: 1, provider: "claude", config: { kind: "claude" } },
      { name: "demo-reviewers", runner: "herdr", limit: 1, provider: "claude", config: { kind: "claude" } },
      { name: "demo-decisions", runner: "manual", members: ["mckean"] },
      { name: "quarry-builders", runner: "herdr", limit: 2, provider: "codex", config: { kind: "codex" } },
      { name: "yard-humans", runner: "manual", members: ["mckean"] },
      { name: "lonely-group", runner: "herdr", limit: 1, provider: "kimi", config: { kind: "kimi" } },
    ];
    y.routes = [
      { stage: "review", depot: "demo", group: "demo-reviewers" },
      { stage: "decide", depot: "demo", group: "demo-decisions" },
      { stage: "new", depot: "quarry", group: "quarry-builders" },
      { stage: "decide", group: "yard-humans" },
    ];
    y.crew = [
      { name: "scout-demo", provider: "claude", config: { kind: "claude" }, state: "up", status: "idle" },
      { name: "scout-quarry", provider: "codex", config: { kind: "codex" }, state: "up", status: "idle" },
    ];
    const open = (id, depot, stage, more) => ({ id, title: `${id} title`, type: "task", stage, status: "open", depot, priority: 2, ...more });
    y.open = [
      open("demo-1", "demo", "review", { title: "Tally the demo", working: true, group: "demo-reviewers" }),
      open("demo-2", "demo", "decide"),
      open("quarry-1", "quarry", "new", { title: "Dig the quarry", working: true, group: "quarry-builders" }),
      open("quarry-2", "quarry", "decide"),
      open("quarry-3", "quarry", "decide"),
      open("scout-demo-journal", undefined, "open", { type: "journal" }),
    ];
    y.closed = [
      { ...open("demo-0", "demo", "merged"), status: "closed" },
      { ...open("quarry-0", "quarry", "done"), status: "closed" },
    ];
    y.pages = {
      "demo-1": { bead: { id: "demo-1", title: "Tally the demo", type: "task", stage: "review", status: "open", depot: "demo", body: "Count the wagons." }, notes: [{ author: "mckean", at, text: "tallied" }] },
      "quarry-1": { bead: { id: "quarry-1", title: "Dig the quarry", type: "task", stage: "new", status: "open", depot: "quarry", body: "Dig." }, notes: [{ author: "scout-quarry", at, text: "quarry secret" }] },
      "scout-demo-journal": { bead: { id: "scout-demo-journal", title: "journal", type: "journal", stage: "open", status: "open" }, notes: [] },
    };
    // The slots a file kept for both depots, a peer and three providers.
    const memory = {
      depots: { demo: 0, quarry: 1 },
      flows: { demo: { default: 0 }, quarry: { default: 0 } },
      stages: { "demo/default": { new: 0, review: 1, decide: 2, merged: 3 }, "quarry/default": { new: 0, done: 1 } },
      peers: { quay: 0 },
      towers: { codex: 0, claude: 1, kimi: 2 },
    };
    const asked = { quota: 0 };
    const quota = async () => (asked.quota++, allowances);
    const of = {
      ...y,
      snapshot: async () => {
        const taken = await y.snapshot();
        return { ...taken, yard: { ...taken.yard, peers } };
      },
    };
    return { y, of, quota, asked, memory };
  }

  test("--depot demo: no name, id, title or count of what is not demo's, from any route", async () => {
    const { y, of, quota, asked, memory } = rooms();
    // The slots the yard's file kept: it remembers quarry.
    const file = join(dir, "only-layout.json");
    remember(file, memory);
    const s = await start(of, { depot: ["demo"], only: ["depots"], quota, memory: recall(file), remember: (slots) => remember(file, slots) });
    // Everything the server sent, as text.
    const sent = [];
    const get = async (route) => {
      const response = await fetch(`${s.url}${route}`);
      const text = await response.text();
      sent.push(text);
      return { status: response.status, body: JSON.parse(text) };
    };

    const { body: snapshot } = await get("/api/snapshot");
    // No quota in it at all: nobody was asked.
    expect(Object.keys(snapshot).sort()).toEqual(["layout", "log", "yard"]);
    expect(snapshot.yard.depots).toEqual([{ name: "demo", kind: "git" }]);
    // A group a served depot's routes or flow stages name stays; the others
    // go, with the crew and the peer.
    expect(snapshot.yard.groups.map((g) => g.name)).toEqual(["demo-builders", "demo-reviewers", "demo-decisions"]);
    expect(snapshot.yard.routes).toEqual([
      { stage: "review", depot: "demo", group: "demo-reviewers" },
      { stage: "decide", depot: "demo", group: "demo-decisions" },
    ]);
    expect(snapshot.yard.crew).toEqual([]);
    expect(snapshot.yard.peers).toEqual([]);
    expect(snapshot.yard.beads.map((b) => b.id)).toEqual(["demo-1", "demo-2"]);
    expect(snapshot.log.beads.map((b) => b.id)).toEqual(["demo-0"]);
    // demo's events alone: no other depot's, no crew member's, no peer's.
    expect(snapshot.log.events.map((e) => [e.kind, e.bead])).toEqual([["created", "demo-1"], ["advanced", "demo-1"], ["advanced", "demo-2"], ["closed", "demo-0"]]);
    // The slots of the served depot, no peer, and the one provider its groups
    // name, packed to the first tower.
    expect(snapshot.layout).toEqual({
      depots: { demo: 0 },
      flows: { demo: { default: 0 } },
      stages: { "demo/default": { new: 0, review: 1, decide: 2, merged: 3 } },
      peers: {},
      towers: { claude: 0 },
    });
    // What the file keeps is the yard's, and quarry's stays in it.
    expect(recall(file).depots).toEqual({ demo: 0, quarry: 1 });
    expect(recall(file).peers).toEqual({ quay: 0 });

    // The feed: the yard does what is not demo's, then something that is.
    const page = await listen(`${s.url}/api/feed?after=${snapshot.log.seq}`);
    await until(() => y.streams.size === 1);
    y.push(
      { seq: 11, at, kind: "created", bead: "quarry-4", data: { depot: "quarry", stage: "new" } },
      { seq: 12, at, kind: "crew_started", bead: "scout-demo-journal", data: { crew: "scout-demo" } },
      { seq: 13, at, kind: "crew_status", data: { crew: "scout-quarry" } },
      { seq: 14, at, kind: "peer_added", data: { peer: "quay" } },
      { seq: 15, at, kind: "group_set", data: { group: "yard-humans" } },
      { seq: 16, at, kind: "advanced", bead: "demo-2", data: { from: "decide", to: "merged" } },
    );
    // The line is in order: what is not demo's would come before this.
    expect((await page.next()).data).toMatchObject({ kind: "advanced", bead: "demo-2" });
    expect(page.messages).toHaveLength(1);
    sent.push(JSON.stringify(page.messages));
    page.close();

    // A card: demo's with its note, nothing of quarry's, nor the crew's.
    const card = await get("/api/bead/demo-1");
    expect(card.status).toBe(200);
    expect(card.body.notes).toEqual([{ author: "mckean", at, text: "tallied" }]);
    for (const id of ["quarry-1", "scout-demo-journal"]) expect((await get(`/api/bead/${id}`)).status, id).toBe(404);

    // The counts are demo's: demo-1 at work, demo-2 waiting.
    expect((await get("/api/status")).body).toEqual({ working: 1, waiting: 1, taken_at: snapshot.yard.taken_at });
    expect((await get("/api/badge")).body).toEqual({ schemaVersion: 1, label: "yard", message: "1 working · 1 waiting", color: "brightgreen" });

    const everything = sent.join("\n");
    for (const mark of MARKS) expect(everything, mark).not.toContain(mark);
    // The quota command was there to be asked, and was not.
    expect(asked.quota).toBe(0);

    // The same yard served without the flag answers as before: the whole
    // yard's groups, crew, default route, peer, quota and numbers, and its
    // counts.
    const plain = rooms();
    const before = await start(plain.of, { depot: ["demo"], quota: plain.quota, memory: plain.memory });
    const whole = await (await fetch(`${before.url}/api/snapshot`)).json();
    expect(whole.yard.groups.map((g) => g.name)).toEqual(plain.y.groups.map((g) => g.name));
    expect(whole.yard.routes.map((r) => r.group)).toContain("yard-humans");
    expect(whole.yard.crew.map((c) => c.name)).toEqual(["scout-demo", "scout-quarry"]);
    expect(whole.yard.peers).toEqual(peers);
    expect(whole.quota).toEqual(allowances);
    // The yard's own numbers: 5 and 7 are no bead's nor depot's, and pass.
    expect(whole.log.events.map((e) => e.seq)).toEqual([1, 4, 5, 7, 8, 9]);
    expect(whole.log.seq).toBe(10);
    expect(Object.keys(whole.layout.flows)).toEqual(["demo", "quarry"]);
    expect(await (await fetch(`${before.url}/api/status`)).json()).toMatchObject({ working: 2, waiting: 3 });
    // Its feed says the quota, which the other's did not.
    const old = await listen(`${before.url}/api/feed?after=10`);
    expect((await old.next()).event).toBe("quota");
    old.close();
  });

  test("the events it sends have numbers of its own, one more than the last sent, in the window and on the feed", async () => {
    // demo's first and last events with the yard's others between them.
    const { y, of, quota, asked } = rooms(EVENTS.slice(0, 4));
    const s = await start(of, { depot: ["demo"], only: ["depots"], quota, clock: () => 5_000 });
    const { log } = await (await fetch(`${s.url}/api/snapshot`)).json();
    // From the run's start time, and not the yard's 1 and 4.
    const first = 5_000 * PER_MS + 1;
    expect(log.events.map((e) => [e.seq, e.kind])).toEqual([[first, "created"], [first + 1, "advanced"]]);
    expect(log.seq).toBe(first + 1);

    // A page that resumes after the first gets the second, and nothing else.
    const page = await listen(`${s.url}/api/feed?after=${first}`);
    expect((await page.next()).id).toBe(first + 1);
    // The yard's others between two of demo's go out with consecutive numbers.
    y.push(
      { seq: 5, at, kind: "advanced", bead: "demo-1", data: { from: "review", to: "decide" } },
      { seq: 6, at, kind: "advanced", bead: "quarry-1", data: { from: "new", to: "done" } },
      { seq: 7, at, kind: "crew_status", data: { crew: "scout-quarry" } },
      { seq: 8, at, kind: "advanced", bead: "demo-1", data: { from: "decide", to: "merged" } },
    );
    expect((await page.take(2)).map((m) => [m.id, m.data.seq, m.data.data.to])).toEqual([
      [first + 2, first + 2, "decide"],
      [first + 3, first + 3, "merged"],
    ]);
    // Sent twice, the same number: a snapshot after the feed has them as the feed did.
    const again = await (await fetch(`${s.url}/api/snapshot`)).json();
    expect(again.log.events.map((e) => e.seq)).toEqual([first, first + 1, first + 2, first + 3]);
    expect(again.log.seq).toBe(first + 3);
    // A page that was sent the first two and is then told the rest.
    const next = await listen(`${s.url}/api/feed?after=${first + 1}`);
    expect((await next.take(2)).map((m) => m.id)).toEqual([first + 2, first + 3]);
    // No quota message, and nobody was asked.
    expect([...page.messages, ...next.messages].every((m) => m.event === "message")).toBe(true);
    expect(asked.quota).toBe(0);
    page.close();
    next.close();
  });

  test("a page that holds an id of an earlier run is followed from the head, and has what it missed at its next snapshot", async () => {
    const moment = (seq) => new Date(Date.UTC(2099, 0, 1, 0, 0, seq)).toISOString();
    const happen = (seq, kind, bead, data) => ({ seq, at: moment(seq), kind, bead, data });
    const { y, of } = rooms([
      happen(1, "created", "demo-1", { depot: "demo", stage: "new" }),
      happen(2, "advanced", "quarry-1", { from: "new", to: "done" }),
      happen(3, "advanced", "demo-1", { from: "new", to: "review" }),
    ]);
    // demo-2 is not made yet.
    y.open = y.open.filter((b) => b.id !== "demo-2");
    const demo1 = y.open.find((b) => b.id === "demo-1");

    // The page, as src/main.ts has it: a Player over the snapshot's window;
    // the feed's events appended to it; and when an event outgrows its
    // picture, a snapshot in place of the one it has, with the events the feed
    // said after that one (adopt).
    const opened = (body) => new Player(body.yard, body.log, Date.parse(body.yard.taken_at));
    const adopt = (before, body) => {
      const player = opened(body);
      for (const e of before.after(player.seq)) player.append(e);
      player.follow();
      return player;
    };
    const hear = (player, message) => {
      const took = player.append(message.data);
      player.advance(0);
      return took;
    };
    const ats = (player) => player.after(-1).map((e) => e.at);
    const stage = (player, id) => player.state.beads.find((b) => b.id === id)?.stage;

    // The first run: the page has a snapshot, and one event from the feed.
    const t0 = Date.now();
    const first = await start(of, { depot: ["demo"], only: ["depots"], clock: () => t0 });
    let player = opened(await (await fetch(`${first.url}/api/snapshot`)).json());
    player.follow();
    expect(ats(player)).toEqual([moment(1), moment(3)]);
    expect(stage(player, "demo-1")).toBe("review");
    const before = await listen(`${first.url}/api/feed?after=${player.seq}`);
    await until(() => y.streams.size === 1);
    y.push(happen(4, "noted", "demo-1"));
    const held = await before.next();
    expect(hear(player, held)).toBe(true);
    before.close();
    await first.stop();
    await until(() => y.streams.size === 0);

    // The script is down. demo-1 goes on to decide, which no feed says, and
    // quarry's bead moves.
    demo1.stage = "decide";
    y.push(happen(5, "advanced", "demo-1", { from: "review", to: "decide" }), happen(6, "advanced", "quarry-1", { from: "new", to: "done" }));

    // The script is back, a minute later. The browser comes back with the last
    // id it was sent, which this run never gave.
    const second = await start(of, { depot: ["demo"], only: ["depots"], clock: () => t0 + 60_000 });
    const back = await listen(`${second.url}/api/feed?after=${player.seq}`, { "last-event-id": String(held.id) });
    await until(() => y.streams.size === 1);
    // demo-2 is made after the head.
    y.open.push({ id: "demo-2", title: "demo-2 title", type: "task", stage: "new", status: "open", depot: "demo", priority: 2 });
    y.push(happen(7, "created", "demo-2", { depot: "demo", stage: "new" }));
    const made = await back.next();
    // Its number is above any the page holds, so the page takes it; none of
    // what the page holds comes again, and 5, the move the feed was not there
    // for, is not said.
    expect(made.id).toBeGreaterThan(held.id);
    expect(hear(player, made)).toBe(true);
    expect(back.messages).toHaveLength(1);
    expect(ats(player)).toEqual([moment(1), moment(3), moment(4), moment(7)]);
    // Its picture is as the earlier run left it, and the event outgrows it.
    expect(stage(player, "demo-1")).toBe("review");
    expect(outgrown(made.data, player.world)).toBe(true);

    // Its next snapshot has what the feed did not say, and every event once.
    // 7 went out first on the feed, so it has the lowest number of the window:
    // the page reads where it goes on from by the window's last event.
    const body = await (await fetch(`${second.url}/api/snapshot`)).json();
    expect(body.log.events.map((e) => e.at)).toEqual([moment(1), moment(3), moment(4), moment(5), moment(7)]);
    expect(body.log.seq).toBe(made.id);
    player = adopt(player, body);
    expect(ats(player)).toEqual([moment(1), moment(3), moment(4), moment(5), moment(7)]);
    expect(stage(player, "demo-1")).toBe("decide");
    expect(stage(player, "demo-2")).toBe("new");
    // And the feed goes on from there: the next event is taken, once.
    y.push(happen(8, "noted", "demo-1"));
    const noted = await back.next();
    expect(hear(player, noted)).toBe(true);
    expect(hear(player, noted)).toBe(false);
    expect(ats(player)).toEqual([moment(1), moment(3), moment(4), moment(5), moment(7), moment(8)]);
    expect(back.messages).toHaveLength(2);
    back.close();
  });

  test("with no depot named it serves none: it does not fall back to the whole yard", async () => {
    const { of } = rooms();
    const s = await start(of, { only: ["depots"] });
    const { yard, log } = await (await fetch(`${s.url}/api/snapshot`)).json();
    expect(yard).toMatchObject({ depots: [], flows: [], routes: [], groups: [], crew: [], peers: [], beads: [], edges: [] });
    expect(log).toMatchObject({ beads: [], events: [] });
    expect((await fetch(`${s.url}/api/bead/demo-1`)).status).toBe(404);
    expect(await (await fetch(`${s.url}/api/status`)).json()).toMatchObject({ working: 0, waiting: 0 });
  });
});

describe("a fault of the page's", () => {
  const said = { at: "2099-01-01T00:00:07.000Z", what: "lost", detail: "GPU process gone", agent: "Mozilla/5.0 (Linux; Android 16; Pixel 10)", screen: "412x915@2.625" };
  const tell = (url, body, more = {}) => fetch(`${url}/api/fault`, { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body), ...more });

  test("is answered with nothing, and written as one line", async () => {
    const s = await start(yard([]));
    let response;
    const lines = await terminal(async () => {
      response = await tell(s.url, said);
    });
    expect(response.status).toBe(204);
    expect(await response.text()).toBe("");
    expect(lines).toEqual(["signalbox: fault lost from Mozilla/5.0 (Linux; Android 16; Pixel 10) 412x915@2.625: GPU process gone at 2099-01-01T00:00:07.000Z"]);
  });

  test("stays one line, whatever the browser sent, and each part has its length", () => {
    const line = fault({ ...said, detail: `first\nsignalbox: fault forged\r\n\u001b[2Jsecond\u2028third ${"x".repeat(5000)}`, agent: "a".repeat(5000) });
    expect(line).not.toMatch(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/);
    expect(line).toContain(": first signalbox: fault forged [2Jsecond third x");
    expect(line.length).toBeLessThan(1500);
  });

  test("what is no report is refused, and nothing is written", async () => {
    const s = await start(yard([]), { clock: () => 0 });
    const lines = await terminal(async () => {
      // Each on a line of its own: a connection has one report a second.
      const alone = { headers: { connection: "close" } };
      for (const body of ["{", "null", "[]", { ...said, what: "Lost it" }, { ...said, what: undefined }, { ...said, at: "then" }, { ...said, detail: 7 }, { ...said, agent: undefined }, { ...said, screen: {} }]) {
        expect((await tell(s.url, body, alone)).status, JSON.stringify(body)).toBe(400);
      }
      expect((await fetch(`${s.url}/api/fault`)).status).toBe(405);
    });
    expect(lines).toEqual([]);
  });

  test("is 4 KB at most, said or not", async () => {
    const s = await start(yard([]));
    const lines = await terminal(async () => {
      const body = JSON.stringify({ ...said, detail: "x".repeat(FAULT_BYTES) });
      expect((await tell(s.url, body, { headers: { connection: "close" } })).status).toBe(413);
      // A body whose length is not said before it comes.
      const raw = await new Promise((done) => {
        const socket = new Socket();
        let text = "";
        socket.connect(Number(new URL(s.url).port), "127.0.0.1", () => {
          socket.write("POST /api/fault HTTP/1.1\r\nHost: x\r\nTransfer-Encoding: chunked\r\n\r\n");
          for (let n = 0; n < 5; n++) socket.write(`400\r\n${"x".repeat(1024)}\r\n`);
        });
        socket.on("data", (d) => (text += d));
        socket.on("error", () => done(text));
        socket.on("close", () => done(text));
      });
      expect(raw).toMatch(/^HTTP\/1\.1 413/);
      // The most that is taken.
      const most = { ...said, detail: "" };
      most.detail = "x".repeat(FAULT_BYTES - JSON.stringify(most).length);
      expect((await tell(s.url, most, { headers: { connection: "close" } })).status).toBe(204);
    });
    expect(lines).toHaveLength(1);
  });

  test("one a second from a connection: the rest is dropped", async () => {
    let now = 0;
    const s = await start(yard([]), { clock: () => now });
    // One connection, a request after the other.
    const socket = new Socket();
    let text = "";
    socket.on("data", (d) => (text += d));
    await new Promise((done) => socket.connect(Number(new URL(s.url).port), "127.0.0.1", done));
    const answers = () => [...text.matchAll(/HTTP\/1\.1 (\d+)/g)].map((m) => Number(m[1]));
    const send = async (detail) => {
      const body = JSON.stringify({ ...said, detail });
      const before = answers().length;
      socket.write(`POST /api/fault HTTP/1.1\r\nHost: x\r\nContent-Length: ${Buffer.byteLength(body)}\r\n\r\n${body}`);
      await until(() => answers().length > before);
    };
    const lines = await terminal(async () => {
      await send("first");
      now = FAULT_EVERY - 1;
      await send("too soon");
      await send("still too soon");
      now = FAULT_EVERY;
      await send("a second on");
      // Another connection is not held by this one.
      expect((await tell(s.url, { ...said, detail: "another" }, { headers: { connection: "close" } })).status).toBe(204);
    });
    socket.destroy();
    expect(answers()).toEqual([204, 429, 429, 204]);
    expect(lines.map((l) => l.replace(/^.*: (.*) at .*$/, "$1"))).toEqual(["first", "a second on", "another"]);
  });
});

describe("the page", () => {
  test("the built files, and nothing beside them", async () => {
    const s = await start(yard([]));
    const page = await fetch(`${s.url}/`);
    expect(page.headers.get("content-type")).toMatch(/^text\/html/);
    expect(await page.text()).toContain("signalbox");
    expect((await fetch(`${s.url}/index.html`)).status).toBe(200);
    expect((await fetch(`${s.url}/missing.json`)).status).toBe(404);
    expect((await fetch(`${s.url}/api/other`)).status).toBe(404);
    // fetch would tidy the dots away: the path as a client can send it.
    for (const path of ["/../outside.txt", "/%2e%2e/outside.txt", "/..%2foutside.txt", "/%"]) {
      const raw = await new Promise((done) => {
        const socket = new Socket();
        let text = "";
        socket.connect(Number(new URL(s.url).port), "127.0.0.1", () => socket.write(`GET ${path} HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n`));
        socket.on("data", (d) => (text += d));
        socket.on("close", () => done(text));
      });
      expect(raw, path).toMatch(/^HTTP\/1\.1 40[04]/);
      expect(raw, path).not.toContain("not the page's");
    }
    expect((await fetch(`${s.url}/api/snapshot`, { method: "POST" })).status).toBe(405);
  });
});
