// The yards kept as files for shots of the sandbox (src/fixtures.ts): the file
// of each in public/ is what its function makes, and its day has what the shot
// is for.
import { readFileSync, writeFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { pageAlias, play, type Description } from "../src/demo";
import { fourAtWork } from "../src/fixtures";
import { Player } from "../src/player";

// A file as it is committed: the description as JSON, indented, and a line end.
const written = (description: Description) => `${JSON.stringify(description, null, 2)}\n`;

describe("four at work", () => {
  const description = fourAtWork();

  test("is the file committed in public/, which WRITE_FIXTURES=1 writes in its place", () => {
    const file = "public/shot-four-at-work.json";
    if (process.env.WRITE_FIXTURES === "1") {
      writeFileSync(file, written(description));
      return;
    }
    expect(readFileSync(file, "utf8"), `${file} is not what fourAtWork() makes (src/fixtures.ts). Write it with: WRITE_FIXTURES=1 npx vitest run test/fixtures.test.ts`).toBe(written(description));
  });

  test("has four sessions at work on `work` at 09:12 UTC", () => {
    const { yard, log } = play(description, pageAlias);
    // What the page does for ?at=09:12 (src/sandbox.ts).
    const player = new Player(yard, log);
    player.seek(Date.parse(`${description.day}T09:12:00Z`));
    const working = player.state.beads.filter((b) => b.stage === "work" && b.working === true);
    expect(working.map((b) => b.id)).toHaveLength(4);
    expect(new Set(working.map((b) => player.state.sessions[b.id])).size).toBe(4);
  });
});
