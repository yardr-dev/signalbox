// Yards for shots of the sandbox (src/shot.ts). Each is built here, in code, so
// that it cannot drift from `Description` unnoticed, and committed as JSON in
// public/, where `npm run build` copies it beside the page for `?yard=` to open.
// test/fixtures.test.ts holds each file to its function and, with
// WRITE_FIXTURES=1, writes it.

import { START, type Description } from "./demo";
import { addStage, setLimit } from "./edit";

const sandbox = { depot: "sandbox", flow: "default" } as const;

// Beads that come in beside START's, in the shape of START_BEADS (src/demo.ts):
// the id, the title, the time it comes in and the minutes it stands at `new`.
const MORE = [["t4mz", "Warn when the cache is a week old", "09:03", 6]] as const;

// For the shot of a platform with all four bays at work. Its file is
// public/shot-four-at-work.json, and sandbox.html?yard=shot-four-at-work.json&at=09:12
// (UTC) opens it. The yard is START's day with one agent stage, `work`, between `new`
// and `merged`, set to work four beads at once, which is four bays. Three of the day's
// own beads are at work on it at 09:12; the bead added here is the fourth, at `work`
// from about 09:10 to about 09:14. It joins the day before `work` is added, so that it
// goes by `work` as every bead does. A change to the day that leaves fewer than four at
// work at 09:12 fails the test, and this bead's time is the one to move.
export function fourAtWork(): Description {
  const beads = [...START.beads, ...MORE.map(([id, title, at, minutes]) => ({ id: `sandbox-${id}`, title, at, plan: [`new ${minutes}`] }))];
  const added = addStage({ ...START, beads }, { ...sandbox, after: "new", before: "merged", kind: "agent", name: "work" });
  return setLimit(added, { ...sandbox, stage: "work", limit: 4 });
}
