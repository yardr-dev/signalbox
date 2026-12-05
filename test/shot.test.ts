// What the address asks of the sandbox for a shot (src/shot.ts): a yard
// description served beside the page, and a time of its day to stand at.
import { afterEach, describe, expect, test, vi } from "vitest";
import { pageAlias, play, START, type Description } from "../src/demo";
import { addStage } from "../src/edit";
import { loadYard, shotOf } from "../src/shot";

describe("the address's yard and time", () => {
  test("a bare .json file name and a time of the day are kept", () => {
    expect(shotOf("?yard=lint.json&at=09:40")).toStrictEqual({ yard: "lint.json", at: "09:40" });
    expect(shotOf("?yard=lint.json")).toStrictEqual({ yard: "lint.json" });
    expect(shotOf("?at=09:40")).toStrictEqual({ at: "09:40" });
    // Beside other parameters, whichever way round, and the day's two ends.
    expect(shotOf("?theme=snowflake&at=23:59&yard=my-yard_2.json")).toStrictEqual({ yard: "my-yard_2.json", at: "23:59" });
    expect(shotOf("?at=00:00")).toStrictEqual({ at: "00:00" });
    // A name the address percent-encodes is judged as the page reads it.
    expect(shotOf("?yard=my%20yard.json")).toStrictEqual({ yard: "my yard.json" });
  });

  test.each([
    ["a step up", "../x.json"],
    ["a path", "a/b.json"],
    ["a path from the root", "/x.json"],
    ["an address", "https://x/y.json"],
    ["an address without a scheme", "//x/y.json"],
    ["a drive", "c:x.json"],
    ["a backslash", "a\\b.json"],
    ["a step up inside a name", "a..json"],
    ["a file that is no .json", "x.txt"],
    ["a name that only has the ending in the middle", "x.json.txt"],
    ["no name", ""],
  ])("%s is no yard: ?yard=%s", (_, yard) => {
    expect(shotOf(`?${new URLSearchParams({ yard })}`)).toStrictEqual({});
  });

  test("a name that decodes to a path is no yard, however it is written", () => {
    expect(shotOf("?yard=%2e%2e%2fx.json")).toStrictEqual({});
    expect(shotOf("?yard=a%2Fb.json")).toStrictEqual({});
    expect(shotOf("?yard=a%5Cb.json")).toStrictEqual({});
    expect(shotOf("?yard=https%3A%2F%2Fx%2Fy.json")).toStrictEqual({});
  });

  test.each([
    ["an hour of one digit", "9:40"],
    ["two digits alone", "99:99"],
    ["an hour past the day", "24:00"],
    ["a minute past the hour", "12:60"],
    ["a word", "24h"],
    ["no colon", "0940"],
    ["a minute of one digit", "09:4"],
    ["seconds", "09:40:00"],
    ["a space", " 09:40"],
    ["a line after it", "09:40\n"],
    ["nothing", ""],
  ])("%s is no time: ?at=%s", (_, at) => {
    expect(shotOf(`?${new URLSearchParams({ at })}`)).toStrictEqual({});
  });

  test("a refused yard leaves the time alone, and the time the yard", () => {
    expect(shotOf("?yard=../x.json&at=09:40")).toStrictEqual({ at: "09:40" });
    expect(shotOf("?yard=lint.json&at=9:40")).toStrictEqual({ yard: "lint.json" });
  });

  test("without either, nothing is asked for", () => {
    expect(shotOf("")).toStrictEqual({});
    expect(shotOf("?")).toStrictEqual({});
    expect(shotOf("?board")).toStrictEqual({});
    expect(shotOf("?theme=snowflake")).toStrictEqual({});
    expect(shotOf("?yard&at")).toStrictEqual({});
  });
});

describe("the yard the address names", () => {
  afterEach(() => vi.unstubAllGlobals());

  test("without a file nothing is asked for", async () => {
    const asked = vi.fn();
    vi.stubGlobal("fetch", asked);
    await expect(loadYard("./", undefined)).resolves.toBeUndefined();
    expect(asked).not.toHaveBeenCalled();
  });

  test("a file served beside the page is the yard, asked for by its name under the page's base", async () => {
    const asked = vi.fn(async () => new Response(JSON.stringify(START)));
    vi.stubGlobal("fetch", asked);
    await expect(loadYard("./", "lint.json")).resolves.toEqual(START);
    expect(asked).toHaveBeenLastCalledWith("./lint.json");
    // What a bare name holds is part of the file's name, never of the address:
    // the % of an encoding is a % of the name, and a # or ? starts nothing.
    await loadYard("/box/", "a b#c?d%2e.json");
    expect(asked).toHaveBeenLastCalledWith("/box/a%20b%23c%3Fd%252e.json");
  });

  test("a file that is not there, is no JSON or cannot be asked for is no yard, and is said once", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const answers = [
        // An answer that says no is no yard, whatever it holds.
        async () => new Response("{}", { status: 404, statusText: "Not Found" }),
        // A static server's page for a name it does not have.
        async () => new Response("<!doctype html><title>signalbox</title>"),
        async () => new Response(""),
        async () => {
          throw new TypeError("fetch failed");
        },
      ];
      for (const answer of answers) {
        warn.mockClear();
        vi.stubGlobal("fetch", vi.fn(answer));
        await expect(loadYard("./", "lint.json")).resolves.toBeUndefined();
        expect(warn).toHaveBeenCalledOnce();
      }
    } finally {
      warn.mockRestore();
    }
  });

  test("a description written as JSON plays the day it was written from", () => {
    // What a builder writes to dist/ for a shot: the description the edits made.
    const edited = addStage(START, { depot: "sandbox", flow: "default", after: "new", before: "merged", kind: "agent", name: "lint" });
    const written = JSON.parse(JSON.stringify(edited)) as Description;
    expect(written).toEqual(edited);
    expect(play(written, pageAlias)).toEqual(play(edited, pageAlias));
  });
});
