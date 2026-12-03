#!/usr/bin/env node
// Write the demo: a made-up yard and one day of it, as the four files a
// snapshot is (yard.json, events.json, layout.json, quota.json). They are
// committed in public/, where the page plays them when nothing serves it a
// yard, and the tests read them as their fixture.
//
//   node scripts/demo.mjs [dir]     (npm run demo; dir is public when left out)
//
// Nothing here is read from a yard. The yard is described in src/demo.ts, and
// played there: this script plays that description with the alias a snapshot
// gives a session (scripts/yard.mjs), and writes what comes out. The same
// description gives the same files, to the byte: test/demo.test.mjs holds the
// committed ones to it. To change the demo, change the description and run
// this again; the tests that name a bead of it say which they need.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { DESCRIPTION, play } from "../src/demo.ts";
import { alias } from "./yard.mjs";

const MINUTE = 60_000;

// The made-up yard and its day: {yard, log, layout, quota}, the four files.
// A day that has an event within a minute of its snapshot is the author's to
// mend: the sandbox page plays a day of its own, and leaves such an event be.
export function demo() {
  const made = play(DESCRIPTION, alias);
  const end = Date.parse(made.yard.taken_at);
  const late = made.log.events.find((e) => Date.parse(e.at) >= end - MINUTE);
  if (late) throw new Error(`demo: ${late.kind}${late.bead ? ` of ${late.bead}` : ""} is at ${late.at}, within a minute of the snapshot (${DESCRIPTION.taken}): move the plan`);
  return made;
}

// The four files, each as scripts/snapshot.mjs writes it.
export function files({ yard, log, layout, quota }) {
  return { "yard.json": yard, "events.json": log, "layout.json": layout, "quota.json": quota };
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dir = process.argv[2] ?? join(dirname(fileURLToPath(import.meta.url)), "..", "public");
  mkdirSync(dir, { recursive: true });
  const made = demo();
  for (const [name, value] of Object.entries(files(made))) writeFileSync(join(dir, name), `${JSON.stringify(value, null, 2)}\n`);
  console.log(`demo: ${made.yard.beads.length} open beads and ${made.log.events.length} events of ${DESCRIPTION.day}, in ${dir}`);
}
