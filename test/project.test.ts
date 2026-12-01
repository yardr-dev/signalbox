import { describe, expect, test } from "vitest";
import { cardOf, eventOf, logOf, quotaOf, yardOf, type Raw } from "../src/project";

// What the yard's view answers, with what must not leave the machine.
const SECRET = "/Users/someone/.yardr/secret";
const lists = {
  depots: [{ name: "signalbox", kind: "git", base: "main", path: SECRET, env_file: SECRET }],
  flows: [
    {
      name: "signalbox",
      kind: "git",
      flows: [{ name: "default", source: "repo@0f415ee", type: null, stages: [{ stage: "new", group: "builders", next: ["review"], stage_file: SECRET, beads: [{ id: "signalbox-a", title: SECRET }] }] }],
      elsewhere: [{ id: "signalbox-b", title: SECRET }],
    },
  ],
  groups: [{ name: "builders", runner: "herdr", limit: 2, args: [SECRET], provider: "zai", config: { kind: "pi", provider: "zai", model: "a-model", env_file: SECRET } }],
  routes: [{ id: "r1", stage: "new", type: null, group: "builders", priority: 0 }],
  crew: [{ name: "yardmaster", provider: "openai", config: { kind: "claude", provider: "secret-config", env_file: SECRET }, state: "running", dir: SECRET, handle: { pid: 1 } }],
  peers: [{ name: "quay", send: ["mail"], url: SECRET, key: SECRET }],
  beads: [
    { id: "signalbox-a", title: "a", body: SECRET, type: "task", stage: "new", status: "open", depot: "signalbox", session: "4wbdbdwypgzzjr5vgfwr", priority: 2, created_at: "2099-01-01T00:00:00Z" },
    { id: "signalbox-b", title: "b", type: "task", stage: "backlog", status: "open", depot: "signalbox", priority: 2, created_at: "2099-01-01T00:00:00Z" },
  ],
};
const alias = (session: string) => `s${session.length}`;

describe("the projection", () => {
  test("the yard keeps the fields the picture names and nothing of the rest", () => {
    const yard = yardOf(lists, "2099-01-01T00:00:00Z");
    expect(yard).toEqual({
      taken_at: "2099-01-01T00:00:00Z",
      depots: [{ name: "signalbox", kind: "git", base: "main" }],
      flows: [{ depot: "signalbox", flows: [{ name: "default", stages: [{ stage: "new", group: "builders", next: ["review"] }] }] }],
      groups: [{ name: "builders", runner: "herdr", limit: 2, kind: "pi", provider: "zai" }],
      routes: [{ stage: "new", group: "builders", priority: 0 }],
      crew: [{ name: "yardmaster", kind: "claude", provider: "openai", state: "running" }],
      peers: [{ name: "quay", send: ["mail"] }],
      beads: [
        { id: "signalbox-a", title: "a", type: "task", stage: "new", depot: "signalbox", working: true, priority: 2, created_at: "2099-01-01T00:00:00Z" },
        { id: "signalbox-b", title: "b", type: "task", stage: "backlog", depot: "signalbox", working: false, priority: 2, created_at: "2099-01-01T00:00:00Z" },
      ],
      edges: [],
    });
    expect(JSON.stringify(yard)).not.toMatch(/secret|4wbdbdwypgzzjr5vgfwr/);
  });

  test("a bead's last session that ended badly is its fault, with the group it was of", () => {
    const session = (bead: string, state: string, started_at: string, more: Raw = {}): Raw => ({ id: "4wbdbdwypgzzjr5vgfwr", bead, group: "builders", state, started_at, handle: { brief: SECRET }, error: SECRET, ...more });
    const beads = ["a", "b", "c", "d", "e", "f"].map((n) => ({ id: `signalbox-${n}`, title: n, type: "task", stage: "new", status: "open", depot: "signalbox", priority: 2, created_at: "2099-01-01T00:00:00Z" }));
    const sessions = [
      // Died, and nothing since.
      session("signalbox-a", "done", "2099-01-01T01:00:00Z", { ended_at: "2099-01-01T01:30:00Z" }),
      session("signalbox-a", "died", "2099-01-01T02:00:00Z", { ended_at: "2099-01-01T02:30:00Z" }),
      // Died, and done since: in whatever order the yard lists them.
      session("signalbox-b", "done", "2099-01-01T03:00:00Z", { ended_at: "2099-01-01T03:30:00Z" }),
      session("signalbox-b", "died", "2099-01-01T02:00:00Z", { ended_at: "2099-01-01T02:30:00Z" }),
      // Ended by someone's choice: no fault.
      session("signalbox-c", "released", "2099-01-01T02:00:00Z", { ended_at: "2099-01-01T02:30:00Z" }),
      session("signalbox-d", "held", "2099-01-01T02:00:00Z", { ended_at: "2099-01-01T02:30:00Z" }),
      // Failed, and a session at work on it now.
      session("signalbox-e", "failed", "2099-01-01T02:00:00Z", { ended_at: "2099-01-01T02:30:00Z" }),
      session("signalbox-e", "running", "2099-01-01T03:00:00Z"),
      // A manual group's claim: the store keeps it as a running session.
      session("signalbox-f", "running", "2099-01-01T03:00:00Z", { group: "backlog" }),
    ];
    // e holds a session and the yard sends no working: a yard that says
    // nothing has the session say it. f holds one too, and the yard says it
    // is not worked: a manual group's claim is a person's turn.
    beads[4] = { ...beads[4]!, session: "4wbdbdwypgzzjr5vgfwr", group: "builders" } as (typeof beads)[number];
    beads[5] = { ...beads[5]!, stage: "backlog", session: "4wbdbdwypgzzjr5vgfwr", group: "backlog", working: false } as (typeof beads)[number];
    const yard = yardOf({ ...lists, beads, sessions }, "2099-01-01T04:00:00Z");
    expect(yard.beads.map((b) => [b.id, b.working, b.group, b.fault])).toEqual([
      ["signalbox-a", false, "builders", { kind: "died", at: "2099-01-01T02:30:00Z" }],
      ["signalbox-b", false, undefined, undefined],
      ["signalbox-c", false, undefined, undefined],
      ["signalbox-d", false, undefined, undefined],
      ["signalbox-e", true, "builders", undefined],
      ["signalbox-f", false, "backlog", undefined],
    ]);
    expect(Object.keys(yard.beads[0]!).sort()).toEqual(["created_at", "depot", "fault", "group", "id", "priority", "stage", "title", "type", "working"]);
  });

  test("a bead's last advance in the window is when it moved; one the window does not move has none", () => {
    const events = [
      { seq: 3, at: "2099-01-01T03:00:00Z", kind: "advanced", bead: "signalbox-a", data: { from: "backlog", to: "new" } },
      { seq: 2, at: "2099-01-01T02:00:00Z", kind: "advanced", bead: "signalbox-a", data: { from: "new", to: "backlog" } },
      // No move: a note, and an advance with no time.
      { seq: 4, at: "2099-01-01T03:30:00Z", kind: "noted", bead: "signalbox-b" },
      { seq: 5, kind: "advanced", bead: "signalbox-b" },
    ];
    const yard = yardOf({ ...lists, events }, "2099-01-01T04:00:00Z");
    expect(yard.beads.map((b) => [b.id, b.moved_at])).toEqual([
      ["signalbox-a", "2099-01-01T03:00:00Z"],
      ["signalbox-b", undefined],
    ]);
    expect(Object.keys(yard.beads[1]!)).not.toContain("moved_at");
    expect(JSON.stringify(yard)).not.toMatch(/secret|4wbdbdwypgzzjr5vgfwr/);
  });

  test("the open beads are listed by priority, then the oldest first, however the view lists them", () => {
    const bead = (id: string, priority: number, created_at: string): Raw => ({ id, title: id, type: "task", stage: "new", status: "open", depot: "signalbox", priority, created_at });
    // The view's order: the newest change first.
    const beads = [bead("signalbox-d", 2, "2099-01-03T00:00:00Z"), bead("signalbox-b", 2, "2099-01-01T00:00:00Z"), bead("signalbox-a", 1, "2099-01-04T00:00:00Z"), bead("signalbox-c", 2, "2099-01-01T00:00:00Z")];
    expect(yardOf({ ...lists, beads }, "2099-01-05T00:00:00Z").beads.map((b) => b.id)).toEqual(["signalbox-a", "signalbox-b", "signalbox-c", "signalbox-d"]);
    const closed = beads.map((b): Raw => ({ ...b, status: "closed" }));
    const window = closed.map((b, n) => ({ seq: n + 1, at: "t", kind: "closed", bead: b.id }));
    expect(logOf("2099-01-05T00:00:00Z", window, closed, alias).beads.map((b) => b.id)).toEqual(["signalbox-a", "signalbox-b", "signalbox-c", "signalbox-d"]);
  });

  test("a bead's expected arrival and late mark pass through, cut to the board's fields", () => {
    const bead = (id: string, more: Raw): Raw => ({ id, title: id, type: "task", stage: "new", status: "open", depot: "signalbox", priority: 2, created_at: "2099-01-01T00:00:00Z", ...more });
    const beads = [
      bead("signalbox-a", {
        eta: { low: "2h", high: "5h", queue: "1h", ahead: 3, stages: [{ stage: "new", median: "30m", beads: [SECRET] }, { stage: "review" }], unclocked: ["approved", 7], samples: 42, path: SECRET },
        late: { stage: "new", in_stage: "6h", p90: "2h", since: SECRET },
      }),
      // Served half, or not at all: nothing passes.
      bead("signalbox-b", { eta: { low: "2h" }, late: { stage: "new" } }),
      bead("signalbox-c", {}),
    ];
    const yard = yardOf({ ...lists, beads }, "2099-01-01T00:00:00Z");
    expect(yard.beads[0]).toMatchObject({
      eta: { low: "2h", high: "5h", queue: "1h", ahead: 3, stages: [{ stage: "new", median: "30m" }], unclocked: ["approved"], samples: 42 },
      late: { stage: "new", in_stage: "6h", p90: "2h" },
    });
    expect(yard.beads[1]).not.toHaveProperty("eta");
    expect(yard.beads[1]).not.toHaveProperty("late");
    expect(yard.beads[2]).not.toHaveProperty("eta");
    expect(JSON.stringify(yard)).not.toMatch(/secret/);
  });

  test("the edges are the blocks ones with an open bead at an end, each once, as its two ends", () => {
    const edge = (from: unknown, to: unknown, kind: string): Raw => ({ from, to, kind, created_at: "2099-01-01T00:00:00Z", actor: SECRET });
    const edges = [
      edge("signalbox-a", "signalbox-b", "blocks"),
      // The view lists an edge once; one listed twice is still one.
      edge("signalbox-a", "signalbox-b", "blocks"),
      edge("signalbox-b", "signalbox-a", "discovered-from"),
      edge("signalbox-t", "signalbox-a", "parent"),
      edge("wharf-x", "signalbox-a", "blocks"),
      // Every edge of the yard is listed: these two beads have closed.
      edge("signalbox-gone", "signalbox-done", "blocks"),
      edge({ path: SECRET }, "signalbox-a", "blocks"),
    ];
    const yard = yardOf({ ...lists, edges }, "2099-01-01T00:00:00Z");
    expect(yard.edges).toEqual([
      { from: "signalbox-a", to: "signalbox-b" },
      { from: "wharf-x", to: "signalbox-a" },
    ]);
    expect(JSON.stringify(yard)).not.toMatch(/secret/);
  });

  test("an event keeps its number, time, kind and bead, and a few names of its data", () => {
    const started: Raw = {
      seq: 7,
      id: "7",
      bead: "signalbox-a",
      kind: "started",
      actor: "yard",
      at: "2099-01-01T00:00:07Z",
      data: { session: "4wbdbdwypgzzjr5vgfwr", handle: { log: SECRET, pid: 1 }, key: SECRET, body: SECRET, from: "someone", group: "builders" },
    };
    // from and to are stages on an advance alone.
    expect(eventOf(started, alias)).toEqual({ seq: 7, at: "2099-01-01T00:00:07Z", kind: "started", bead: "signalbox-a", data: { group: "builders", session: "s20" } });
    expect(eventOf({ seq: 8, at: "t", kind: "advanced", bead: "signalbox-a", data: { from: "new", to: "review", outcome: "done", note: SECRET } }, alias).data).toEqual({
      from: "new",
      to: "review",
      outcome: "done",
    });
    // A created keeps the stage the bead was made at, and no other kind does.
    expect(eventOf({ seq: 8, at: "t", kind: "created", bead: "signalbox-a", data: { title: SECRET, stage: "new", depot: "signalbox", type: "task" } }, alias).data).toEqual({ stage: "new", depot: "signalbox", type: "task" });
    expect(eventOf({ seq: 8, at: "t", kind: "updated", bead: "signalbox-a", data: { stage: SECRET } }, alias).data).toBeUndefined();
    // An edge keeps the bead at its other end and its kind.
    for (const kind of ["dep_added", "dep_removed"]) {
      expect(eventOf({ seq: 8, at: "t", kind, bead: "signalbox-b", actor: "yardmaster", data: { from: "signalbox-a", kind: "blocks", to: SECRET, note: SECRET } }, alias)).toEqual({
        seq: 8,
        at: "t",
        kind,
        bead: "signalbox-b",
        data: { kind: "blocks", from: "signalbox-a" },
      });
    }
    // A close says that it was a landing, in the yard's word for one; what somebody wrote as the reason stays.
    expect(eventOf({ seq: 8, at: "t", kind: "closed", bead: "signalbox-a", data: { reason: "merged", deliveries: [SECRET] } }, alias).data).toEqual({ reason: "merged" });
    expect(eventOf({ seq: 8, at: "t", kind: "closed", bead: "signalbox-a", data: { reason: SECRET } }, alias)).toEqual({ seq: 8, at: "t", kind: "closed", bead: "signalbox-a" });
    // The last stage of a flow that goes on past merged is no landing: its reason stays too.
    expect(eventOf({ seq: 8, at: "t", kind: "closed", bead: "signalbox-a", data: { reason: "live" } }, alias)).toEqual({ seq: 8, at: "t", kind: "closed", bead: "signalbox-a" });
    expect(eventOf({ seq: 8, at: "t", kind: "updated", bead: "signalbox-a", data: { reason: "merged" } }, alias).data).toBeUndefined();
    // A name that is no string is no name; no data, no key.
    expect(eventOf({ seq: 9, at: "t", kind: "hook", data: { type: { path: SECRET }, peer: 3 } }, alias)).toEqual({ seq: 9, at: "t", kind: "hook" });
    // A change of structure keeps its kind, by which the page takes a new snapshot, and its names.
    const route = { route: 12, stage: "review", group: "reviewers", priority: 10, type: "", depot: "signalbox", label: SECRET };
    expect(eventOf({ seq: 10, at: "t", kind: "route_added", actor: "yard", data: route }, alias)).toEqual({ seq: 10, at: "t", kind: "route_added", data: { group: "reviewers", depot: "signalbox", type: "" } });
    for (const kind of ["group_set", "group_removed", "route_removed"]) {
      expect(eventOf({ seq: 11, at: "t", kind, data: { group: "reviewers", runner: SECRET, limit: 2, members: [SECRET], routes: [route] } }, alias)).toEqual({ seq: 11, at: "t", kind, data: { group: "reviewers" } });
    }
    // A source call keeps its source, its call and its status, as text; its
    // params, values, bytes and how long it took stay behind: the page is public.
    const call = { source: "snowflake", call: "query", kind: "read", crew: "yardmaster", status: 200, ms: 1614, bytes: 2346, params: ["q"], values: { q: SECRET } };
    const kept = eventOf({ seq: 12, at: "t", kind: "source_call", data: call }, alias);
    expect(kept.data).toEqual({ kind: "read", crew: "yardmaster", source: "snowflake", call: "query", status: "200" });
    expect(JSON.stringify(kept)).not.toMatch(/secret/);
    // Refused: the status is the yard's word for why, and still text.
    expect(eventOf({ seq: 13, at: "t", kind: "source_call", data: { source: "snowflake", call: "query", status: "not_granted" } }, alias).data).toEqual({
      source: "snowflake",
      call: "query",
      status: "not_granted",
    });
    // On no other kind are they names.
    expect(eventOf({ seq: 14, at: "t", kind: "noted", bead: "signalbox-a", data: { source: SECRET, call: SECRET, status: 200 } }, alias)).toEqual({ seq: 14, at: "t", kind: "noted", bead: "signalbox-a" });
  });

  test("the log's beads are the closed ones its window names", () => {
    const all = [
      ...lists.beads,
      { id: "signalbox-c", title: "c", body: SECRET, type: "task", stage: "merged", status: "closed", depot: "signalbox", priority: 2, created_at: "2099-01-01T00:00:00Z" },
      { id: "signalbox-d", title: "d", type: "task", stage: "merged", status: "closed", depot: "signalbox", priority: 2, created_at: "2099-01-01T00:00:00Z" },
    ];
    const window = [
      { seq: 1, at: "t", kind: "closed", bead: "signalbox-c" },
      { seq: 2, at: "t", kind: "noted", bead: "signalbox-a", data: { text: SECRET } },
    ];
    const log = logOf("2099-01-01T00:00:00Z", window, all, alias);
    expect(log.beads).toEqual([{ id: "signalbox-c", title: "c", type: "task", stage: "merged", depot: "signalbox", priority: 2, created_at: "2099-01-01T00:00:00Z" }]);
    expect(log.events.map((e) => e.seq)).toEqual([1, 2]);
    expect(JSON.stringify(log)).not.toMatch(/secret/);
  });

  test("a bead's card has its body and notes, and nothing else of the bead's page", () => {
    const primed = {
      bead: { ...lists.beads[0], uuid: "u", hold: true, labels: ["web"], updated_at: "2099-01-02T00:00:00Z", created_by: "yardmaster", revision: "r" },
      notes: [{ bead: "signalbox-a", kind: "note", author: "signalbox-a-new", text: "what changed", at: "2099-01-01T01:00:00Z", seq: 7 }],
      flow: { name: "default", source: "repo@0f415ee" },
      stage_file: { path: SECRET, text: SECRET },
      deps: [{ from: "signalbox-b", to: "signalbox-a", kind: "blocks" }],
      sessions: [{ id: "4wbdbdwypgzzjr5vgfwr", bead: "signalbox-a", state: "running", handle: { brief: SECRET } }],
      head: 7,
    };
    expect(cardOf(primed)).toEqual({
      bead: {
        id: "signalbox-a",
        title: "a",
        type: "task",
        stage: "new",
        depot: "signalbox",
        // The session is there; its name stays in the yard.
        working: true,
        hold: true,
        labels: ["web"],
        priority: 2,
        created_at: "2099-01-01T00:00:00Z",
        status: "open",
        updated_at: "2099-01-02T00:00:00Z",
        body: SECRET,
      },
      notes: [{ author: "signalbox-a-new", at: "2099-01-01T01:00:00Z", text: "what changed" }],
    });
    // Its last session failed, and nothing since: the fault the snapshot has
    // (yardOf), and the group whose session it was.
    const idle = { ...primed.bead, session: null };
    const session = (state: string, started_at: string, more: Raw = {}): Raw => ({ id: "4wbdbdwypgzzjr5vgfwr", bead: "signalbox-a", group: "builders", state, started_at, handle: { brief: SECRET }, error: SECRET, ...more });
    const failed = [session("failed", "2099-01-01T02:00:00Z", { ended_at: "2099-01-01T02:30:00Z" }), session("done", "2099-01-01T01:00:00Z", { ended_at: "2099-01-01T01:30:00Z" })];
    const left = cardOf({ ...primed, bead: idle, sessions: failed }).bead;
    expect(left).toMatchObject({ working: false, group: "builders", fault: { kind: "failed", at: "2099-01-01T02:30:00Z" } });
    // The card shown first is the snapshot's bead: the two agree.
    const [shown] = yardOf({ ...lists, beads: [idle], sessions: failed }, "t").beads;
    expect(left).toEqual({ ...shown, status: "open", updated_at: "2099-01-02T00:00:00Z", body: SECRET });
    // A session at work on it now is the news: no fault, whatever came before.
    const running = cardOf({ ...primed, sessions: [...failed, session("running", "2099-01-01T03:00:00Z")] }).bead;
    expect(running.working).toBe(true);
    expect(running.fault).toBeUndefined();
    // A manual group's claim holds a session too: the page says beside the
    // bead, not in it, that nobody is at work, and the card agrees.
    expect(cardOf({ ...primed, working: false }).bead.working).toBe(false);
    // Listed as running, though the bead names no session: no fault either.
    expect(cardOf({ ...primed, bead: idle, sessions: [...failed, session("running", "2099-01-01T03:00:00Z")] }).bead.fault).toBeUndefined();
    expect(JSON.stringify(cardOf({ ...primed, bead: { ...idle, body: "" }, sessions: failed }))).not.toMatch(/secret/);
    // What is not a bead with notes is an empty card, not an error.
    expect(cardOf({})).toEqual({ bead: { working: false }, notes: [] });
  });

  test("the quota keeps each provider's name, plan, week and five hours, and nothing of the account", () => {
    // What aiquokka --json prints, as its providers name their windows.
    const printed = {
      claude: {
        provider: "Claude",
        plan: "max",
        account: { id: "secret-id", email: "someone@secret.example" },
        windows: [
          { id: "session", label: "5h", used_percent: 8, resets_at: "2099-01-01T05:00:00Z", duration_seconds: 18000 },
          { id: "weekly_all", label: "Weekly", used_percent: 55, resets_at: "2099-01-05T13:00:00Z", duration_seconds: 604800 },
          { id: "weekly_scoped", label: "Weekly Other", used_percent: 46, resets_at: "2099-01-05T12:00:00Z", duration_seconds: 604800 },
        ],
      },
      codex: { provider: "Codex", plan: "plus", windows: [{ id: "7d", label: "Weekly", used_percent: 2, duration_seconds: 604800 }], extra: [{ label: "Resets", value: "secret" }] },
      kimi: { provider: "Kimi", windows: [{ id: "5h", label: "5h", used_percent: 0, resets_at: "2099-01-01T05:00:00Z", used: 0, limit: 100, duration_seconds: 18000 }] },
      // Money, a provider that failed, and what is no provider at all.
      deepseek: { provider: "DeepSeek", windows: [{ id: "balance/usd", label: "Balance", remaining: 5.05, currency: "USD" }] },
      grok: { error: "secret: no session" },
      odd: { provider: "Odd", windows: [{ id: "weekly", used_percent: "secret", duration_seconds: 604800 }] },
      none: null,
    };
    const quota = quotaOf(printed, "2099-01-01T00:00:00Z");
    expect(quota).toEqual({
      taken_at: "2099-01-01T00:00:00Z",
      providers: [
        { key: "claude", name: "Claude", plan: "max", weekly: { used_percent: 55, resets_at: "2099-01-05T13:00:00Z" }, short: { used_percent: 8, resets_at: "2099-01-01T05:00:00Z" } },
        { key: "codex", name: "Codex", plan: "plus", weekly: { used_percent: 2 } },
        { key: "kimi", name: "Kimi", short: { used_percent: 0, resets_at: "2099-01-01T05:00:00Z" } },
      ],
    });
    expect(JSON.stringify(quota)).not.toMatch(/secret/);
    // Whatever was printed, it is a quota: of no provider.
    for (const nothing of [undefined, null, "", [], 3]) expect(quotaOf(nothing, "t")).toEqual({ taken_at: "t", providers: [] });
  });
});
