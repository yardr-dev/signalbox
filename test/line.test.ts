// The line a visitor takes from the sandbox: the files src/line.ts makes of the
// track (START with stages added by src/edit.ts), the tar file src/tar.ts packs
// them in, and, where this machine has yardr, whether `yardr line check` takes
// the lines. A line is what yardr accepts and only yardr can say so, so that run
// is the test of the rest: it is skipped, with its reason in its name, where no
// yardr is found ($YARDR_BIN, else `yardr` on the PATH; GitHub's CI has none).
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { DESCRIPTION, START, type Description } from "../src/demo";
import { addLink, addStage, removeStage } from "../src/edit";
import { lineOf } from "../src/line";
import { tar } from "../src/tar";

const sandbox = { depot: "sandbox", flow: "default" } as const;

// What the page makes of the bare yard by three clicks, as test/edit.test.ts has
// it: lint, run by an agent, between new and the end; a person's review before
// the end; then a script's scan in the first gap, between new and lint.
const one = addStage(START, { ...sandbox, after: "new", before: "merged", kind: "agent", name: "lint" });
const two = addStage(one, { ...sandbox, after: "lint", before: "merged", kind: "person", name: "review" });
const three = addStage(two, { ...sandbox, after: "new", before: "lint", kind: "script", name: "scan" });
// A way back from the agent's stage, and one from the person's.
const linked = addLink(addLink(three, { ...sandbox, from: "lint", to: "new", outcome: "changes" }), { ...sandbox, from: "review", to: "scan", outcome: "rework" });
// The script's stage taken off again, and with it the way back that led to it.
const shorter = removeStage(linked, { ...sandbox, stage: "scan" });
// What the page cannot make, but a description may hold: the agent's stage leads
// to a stage no outcome names too.
const further: Description = { ...three, flows: { sandbox: three.flows.sandbox!.map((f) => ({ ...f, stages: f.stages.map((s) => (s.stage === "lint" ? { ...s, next: ["review", "scan"] } : s)) })) } };
// The ways back a visitor may name that a line cannot have twice: done is the
// outcome of the way on already, and YAML reads a plain no as a boolean.
const redone = addLink(three, { ...sandbox, from: "lint", to: "new", outcome: "done" });
const noes = addStage(START, { ...sandbox, after: "new", before: "merged", kind: "script", name: "no" });

const THREE = `# The track a visitor built in the signalbox sandbox, as a line. Its stage files, roles and scripts are placeholders.
name: sandbox
kind: git

flows:
  default:
    stages:
      new: { group: waiting, file: flows/default/new.md, manual: [scan] }
      scan: { group: sandbox-scan, file: flows/default/scan.md, outcomes: { done: lint } }
      lint: { group: sandbox-lint, file: flows/default/lint.md, outcomes: { done: review } }
      review: { group: sandbox-review, file: flows/default/review.md, manual: [merged] }
      merged: { end: true }

groups:
  waiting: { people: true }
  sandbox-scan: { run: scripts/sandbox-scan.sh, limit: 2 }
  sandbox-lint: { agent: roles/sandbox-lint.md, limit: 2 }
  sandbox-review: { people: true }
`;

// The stages of a pack.yaml's flow, as the lines of its stage list.
const stagesOf = (pack: string) => pack.slice(pack.indexOf("    stages:\n") + "    stages:\n".length, pack.indexOf("\ngroups:")).trim().split("\n").map((row) => row.trim());

describe("lineOf", () => {
  test("the track after three stages is a pack.yaml and the files it names", () => {
    const line = lineOf(three);
    expect(line["pack.yaml"]).toBe(THREE);
    // In the track's order, then what the groups bring: a script's file and an
    // agent's, in the order the stages use them. The people's groups bring none,
    // and the stage that ends the track has no file: yardr refuses one there.
    expect(Object.keys(line)).toEqual(["pack.yaml", "flows/default/new.md", "flows/default/scan.md", "flows/default/lint.md", "flows/default/review.md", "scripts/sandbox-scan.sh", "roles/sandbox-lint.md"]);
  });

  test("each file has words in it, and a script begins by naming its interpreter and ends by exiting", () => {
    for (const d of [START, one, three, linked, shorter, further, redone, noes]) {
      for (const [path, text] of Object.entries(lineOf(d))) {
        expect(text.trim(), path).not.toBe("");
        expect(text.endsWith("\n"), path).toBe(true);
        if (path.startsWith("scripts/")) {
          expect(text.startsWith("#!/bin/sh\n# "), path).toBe(true);
          expect(text.endsWith("\nexit 0\n"), path).toBe(true);
        }
      }
    }
  });

  test("every file pack.yaml names is in the line, and every file of the line is named", () => {
    for (const d of [START, one, three, linked, shorter, further, redone, noes]) {
      const line = lineOf(d);
      const named = [...line["pack.yaml"]!.matchAll(/\b(?:file|agent|run): (\S+?)[ ,}]/g)].map((m) => m[1]);
      expect(Object.keys(line).filter((p) => p !== "pack.yaml").sort()).toEqual([...new Set(named)].sort());
    }
  });

  test("the stage a bead is made in has people to move it on, a person's stage has its card, an agent's and a script's say what each outcome does", () => {
    const line = lineOf(three);
    expect(line["flows/default/new.md"]).toContain("A bead comes in here and waits for a person to move it on.");
    expect(line["flows/default/new.md"]).not.toContain("## Ask");
    expect(line["flows/default/review.md"]).toMatch(/\n## Ask\nkind: moves\nquestion: .+\ncontext:\n- .+\n$/);
    expect(line["flows/default/lint.md"]).toContain("An agent works a bead here.");
    expect(line["flows/default/lint.md"]).toContain("- `done`: the bead goes to review.\n");
    expect(line["flows/default/scan.md"]).toContain("A script works a bead here.");
    expect(line["roles/sandbox-lint.md"]).toContain("the stage lint of the flow default");
    expect(line["scripts/sandbox-scan.sh"]).toContain("# The work of the stage scan goes here");
  });

  test("a way back is an outcome of an agent's stage under its name, and a manual move of a person's", () => {
    const line = lineOf(linked);
    expect(stagesOf(line["pack.yaml"]!)).toEqual([
      "new: { group: waiting, file: flows/default/new.md, manual: [scan] }",
      "scan: { group: sandbox-scan, file: flows/default/scan.md, outcomes: { done: lint } }",
      "lint: { group: sandbox-lint, file: flows/default/lint.md, outcomes: { done: review, changes: new } }",
      "review: { group: sandbox-review, file: flows/default/review.md, manual: [merged, scan] }",
      "merged: { end: true }",
    ]);
    expect(line["flows/default/lint.md"]).toContain("- `done`: the bead goes to review.\n- `changes`: the bead goes to new.\n");
    expect(line["flows/default/review.md"]).toContain("A person moves the bead to merged or scan.\n");
    // The rest is as it was.
    expect(Object.keys(line)).toEqual(Object.keys(lineOf(three)));
  });

  test("a stage taken off is gone with its file, its group and the way back that led to it", () => {
    const line = lineOf(shorter);
    expect(stagesOf(line["pack.yaml"]!)).toEqual([
      "new: { group: waiting, file: flows/default/new.md, manual: [lint] }",
      "lint: { group: sandbox-lint, file: flows/default/lint.md, outcomes: { done: review, changes: new } }",
      "review: { group: sandbox-review, file: flows/default/review.md, manual: [merged] }",
      "merged: { end: true }",
    ]);
    expect(Object.keys(line)).toEqual(["pack.yaml", "flows/default/new.md", "flows/default/lint.md", "flows/default/review.md", "roles/sandbox-lint.md"]);
    expect(line["pack.yaml"]).not.toContain("scan");
  });

  test("the bare track is its two stages: a stage with people, and the end", () => {
    expect(stagesOf(lineOf(START)["pack.yaml"]!)).toEqual(["new: { group: waiting, file: flows/default/new.md, manual: [merged] }", "merged: { end: true }"]);
    expect(lineOf(START)["pack.yaml"]).toContain("\ngroups:\n  waiting: { people: true }\n");
  });

  test("a stage an agent or a script works that leads to a stage no outcome names makes it a manual move", () => {
    expect(stagesOf(lineOf(further)["pack.yaml"]!)[2]).toBe("lint: { group: sandbox-lint, file: flows/default/lint.md, outcomes: { done: review }, manual: [scan] }");
    expect(lineOf(further)["flows/default/lint.md"]).toContain("A person may also move the bead to scan.\n");
  });

  test("a way back named done leaves the one done as it is, and its stage a manual move: a key twice is no line", () => {
    const line = lineOf(redone);
    expect(stagesOf(line["pack.yaml"]!)[2]).toBe("lint: { group: sandbox-lint, file: flows/default/lint.md, outcomes: { done: review }, manual: [new] }");
    expect(line["pack.yaml"]!.match(/lint: .*/)![0].match(/done:/g)).toHaveLength(1);
  });

  test("a name YAML would read as a boolean is quoted, wherever it stands", () => {
    const line = lineOf(noes);
    expect(stagesOf(line["pack.yaml"]!)).toEqual([
      'new: { group: waiting, file: flows/default/new.md, manual: ["no"] }',
      '"no": { group: sandbox-no, file: flows/default/no.md, outcomes: { done: merged } }',
      "merged: { end: true }",
    ]);
  });

  test("a yard that is not one depot's track with a flow named default, a stage that has no group the yard has or leads nowhere, or a group that is run in another way is refused", () => {
    expect(() => lineOf(DESCRIPTION)).toThrow("4 depots");
    expect(() => lineOf({ ...START, flows: { sandbox: [{ name: "other", stages: [] }] } })).toThrow("sandbox has no flow named default");
    expect(() => lineOf({ ...three, groups: [] })).toThrow("scan is worked by sandbox-scan, which the yard does not have");
    expect(() => lineOf({ ...three, groups: three.groups.map((g) => ({ ...g, runner: "other" })) })).toThrow("sandbox-scan runs by other");
    expect(() => lineOf({ ...three, flows: { sandbox: three.flows.sandbox!.map((f) => ({ ...f, stages: f.stages.map((s) => (s.stage === "new" ? { ...s, next: [] } : s)) })) } })).toThrow("new leads nowhere");
  });

  test("the description given is not changed", () => {
    const before = JSON.stringify(linked);
    lineOf(linked);
    expect(JSON.stringify(linked)).toBe(before);
  });
});

// A directory of the test's own, for archives and what is unpacked from them.
let dir = "";
beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "signalbox-line-"));
});
afterAll(() => {
  if (dir !== "") rmSync(dir, { recursive: true, force: true });
});

const run = (command: string, args: string[]) => spawnSync(command, args, { encoding: "utf8", timeout: 30_000 });

// What `tar -tvf` lists of an archive: each entry's mode and its name, the first
// and the last of its words (the ones between are the owner, the size and the
// date, which differ from one tar to the next).
function listed(file: string): [mode: string, name: string][] {
  const out = run("tar", ["-tvf", file]);
  expect(out.status, out.stderr).toBe(0);
  return out.stdout
    .trim()
    .split("\n")
    .map((row) => {
      const words = row.trim().split(/\s+/);
      return [words[0]!, words.at(-1)!];
    });
}

// The archive written under a name, and unpacked into a directory of its own.
function unpacked(name: string, files: Record<string, string>): string {
  const file = join(dir, `${name}.tar`);
  writeFileSync(file, tar(files, 1_780_000_000));
  const into = join(dir, name);
  mkdirSync(into);
  const out = run("tar", ["-xf", file, "-C", into]);
  expect(out.status, out.stderr).toBe(0);
  return into;
}

describe("tar", () => {
  test("tar lists the line's files, in order, 0644 and a script 0755, and unpacks them as they were", () => {
    const files = lineOf(three);
    const into = unpacked("three", files);
    expect(listed(join(dir, "three.tar"))).toEqual(Object.keys(files).map((name) => [name.startsWith("scripts/") ? "-rwxr-xr-x" : "-rw-r--r--", name]));
    for (const [name, text] of Object.entries(files)) expect(readFileSync(join(into, name), "utf8"), name).toBe(text);
  });

  test("a header has the ustar magic, the size, the time and a checksum that adds up", () => {
    const text = "a line\n";
    const bytes = tar({ "a.txt": text }, 1_780_000_000);
    // A header, the file in a block of its own, and the two blocks that end it.
    expect(bytes.length).toBe(512 + 512 + 1024);
    const field = (at: number, size: number) => new TextDecoder().decode(bytes.subarray(at, at + size)).replace(/\0.*$/s, "");
    expect(field(0, 100)).toBe("a.txt");
    expect(field(100, 8)).toBe("0000644");
    expect(field(124, 12)).toBe(text.length.toString(8).padStart(11, "0"));
    expect(field(136, 12)).toBe((1_780_000_000).toString(8).padStart(11, "0"));
    expect(String.fromCharCode(bytes[156]!)).toBe("0");
    expect(field(257, 6)).toBe("ustar");
    expect(field(263, 2)).toBe("00");
    // The checksum is of the header with its own eight bytes read as spaces.
    const sum = bytes.subarray(0, 512).reduce((total, byte, at) => total + (at >= 148 && at < 156 ? 0x20 : byte), 0);
    expect(field(148, 6)).toBe(sum.toString(8).padStart(6, "0"));
    expect([bytes[154], bytes[155]]).toEqual([0, 0x20]);
    expect(field(512, 7)).toBe(text);
    expect(bytes.subarray(1024).every((byte) => byte === 0)).toBe(true);
  });

  test("a file of exactly a block, one past it, and an empty one are padded and unpacked whole", () => {
    const files = { "block.txt": "b".repeat(512), "more.txt": "m".repeat(513), "none.txt": "" };
    const into = unpacked("blocks", files);
    for (const [name, text] of Object.entries(files)) expect(readFileSync(join(into, name), "utf8"), name).toBe(text);
    expect(tar(files, 0).length % 512).toBe(0);
  });

  test("the same files and time make the same bytes, and another time makes another", () => {
    const files = lineOf(three);
    expect(tar(files, 7)).toEqual(tar(files, 7));
    expect(tar(files, 7)).not.toEqual(tar(files, 8));
  });

  test("a path of more than 100 bytes is split at a slash, into the prefix and the name, and unpacked whole", () => {
    const long = `${"d".repeat(60)}/${"e".repeat(60)}/${"f".repeat(60)}.md`;
    const into = unpacked("long", { [long]: "kept\n" });
    expect(readFileSync(join(into, long), "utf8")).toBe("kept\n");
    expect(listed(join(dir, "long.tar"))).toEqual([["-rw-r--r--", long]]);
  });

  test("a path no header holds, and a file with no name, are refused", () => {
    expect(() => tar({ [`${"x".repeat(101)}`]: "" }, 0)).toThrow("too long");
    expect(() => tar({ [`${"d".repeat(156)}/f`]: "" }, 0)).toThrow("too long");
    expect(() => tar({ "": "" }, 0)).toThrow("no name");
    expect(() => tar({ a: "" }, -1)).toThrow("does not fit");
  });
});

// yardr, where this machine has it: $YARDR_BIN, else `yardr` on the PATH. It must
// run, which it is asked by the version it prints.
function findYardr(): string | undefined {
  const named = process.env.YARDR_BIN;
  const bin = named !== undefined && named !== "" ? named : "yardr";
  const ran = spawnSync(bin, ["--version"], { encoding: "utf8", env: { PATH: process.env.PATH ?? "/usr/bin:/bin", HOME: tmpdir() }, timeout: 30_000 });
  return ran.error === undefined && ran.status === 0 ? bin : undefined;
}

const yardr = findYardr();

// `yardr line check` reads a line with a depot, and a line that has flows needs
// one (yardr-ftwc). So the test makes a yard of its own, as a script would: in a
// short temporary directory with nothing of this session's in its environment (a
// YARDR_ variable leads back to the yard that runs the tests), `yardr init` with
// an operator, a throwaway git repository with one commit, and that as a depot.
// Nothing is started but the server that owns the yard's store, which is stopped
// at the end by yardr, and the directory is removed.
describe.skipIf(yardr === undefined)("yardr line check takes the lines (skipped where no yardr is found: set $YARDR_BIN, or put yardr on the PATH)", () => {
  let home = "";
  const env = () => ({ PATH: process.env.PATH ?? "/usr/bin:/bin", HOME: home });
  const yard = (args: string[]) => spawnSync(yardr!, ["--home", join(home, "yard"), "--actor", "tester", ...args], { encoding: "utf8", env: env(), timeout: 60_000 });
  const ok = (what: string, out: { status: number | null; stdout: string; stderr: string }) => expect(out.status, `${what}: ${out.stderr}${out.stdout}`).toBe(0);

  beforeAll(() => {
    home = mkdtempSync(join(tmpdir(), "sbx-"));
    const repo = join(home, "repo");
    mkdirSync(repo);
    ok("git init", spawnSync("git", ["init", "-q", "-b", "main", repo], { encoding: "utf8", env: env() }));
    ok("git commit", spawnSync("git", ["-C", repo, "-c", "user.name=tester", "-c", "user.email=tester@example.com", "commit", "-q", "--allow-empty", "-m", "start"], { encoding: "utf8", env: env() }));
    ok("yardr init", yard(["init", "--harness", "claude", "--operator", "tester"]));
    ok("yardr depot add", yard(["depot", "add", "sbx", repo, "--base", "main"]));
  });
  afterAll(() => {
    if (home === "") return;
    yard(["server", "stop"]);
    rmSync(home, { recursive: true, force: true });
  });

  // The line as the visitor has it: packed, and unpacked by the first of the three
  // lines on the bar, `mkdir sandbox && tar -xf sandbox.tar -C sandbox`.
  const taken = (slug: string, d: Description) => unpacked(`yardr-${slug}`, lineOf(d));

  test.each([
    { slug: "bare", title: "the bare track", d: START },
    { slug: "three", title: "three stages, one of each kind", d: three },
    { slug: "linked", title: "a way back from an agent's stage and from a person's", d: linked },
    { slug: "shorter", title: "a stage taken off again", d: shorter },
    { slug: "further", title: "a stage that leads on to one no outcome names", d: further },
    { slug: "redone", title: "a way back named done", d: redone },
    { slug: "noes", title: "a stage named no", d: noes },
  ])("$title", ({ slug, title, d }) => {
    const out = yard(["line", "check", taken(slug, d), "--depot", "sbx", "--json"]);
    ok(title, out);
    expect(JSON.parse(out.stdout)).toMatchObject({ pack: "sandbox", kind: "git", depot: "sbx", flow: "default" });
  });

  test("a line with a stage file that has no content is refused, so that the checks above can fail", () => {
    const into = taken("empty", three);
    writeFileSync(join(into, "flows/default/lint.md"), "\n");
    const out = yard(["line", "check", into, "--depot", "sbx"]);
    expect(out.status).toBe(1);
    expect(`${out.stderr}${out.stdout}`).toContain("flows/default/lint.md is empty");
  });
});
