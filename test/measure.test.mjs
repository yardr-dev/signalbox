// The measure script (contrib/measure/measure.mjs): what it works out from the boxes a page
// gives it, and what it refuses before it starts Chrome. vitest runs in node and no test here
// starts a browser, so how a page lays out was read by running the script on the built pages,
// and the boxes below are ones it read. What these pin is everything the script does with them.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, test } from "vitest";
import { check, chromePath, overlapsOf, render, report, rowsOf } from "../contrib/measure/measure.mjs";

// A box by its edges, as the page gives them: left, top, right, bottom.
const box = (l, t, r, b) => ({ l, t, r, b, w: Math.round((r - l) * 10) / 10, h: Math.round((b - t) * 10) / 10 });

describe("rowsOf", () => {
  test("items centred in a row are one row, though their tops differ", () => {
    // The sandbox's bar at 1000px wide with touch: 48px buttons, the 24px label, the 16px
    // scrubber and clock, centred in a row 66px tall. The tops are 743, 755.2, 759 and 759.2.
    expect(rowsOf([box(12, 743, 68.2, 791), box(76.2, 755.2, 249.5, 778.8), box(257.5, 743, 305.5, 791), box(486.4, 759, 679, 775), box(689, 759.2, 787.4, 774.8)])).toEqual([1, 1, 1, 1, 1]);
  });

  test("a row that wraps is the next row, numbered from the top whatever the order of the items", () => {
    // The same bar at 375px: Play and the first speed in row one, the label, the scrubber and
    // the clock in row two, the last event not shown. The label comes before the speed in the
    // page, and is the lower of the two.
    const bar = [box(12, 611.4, 68.2, 659.4), box(12, 667.4, 83, 691), box(76.2, 611.4, 124.2, 659.4), box(93, 671.2, 254.6, 687.2), box(264.6, 671.4, 363, 687), null];
    expect(rowsOf(bar)).toEqual([1, 2, 1, 2, 2, 0]);
  });

  test("rows that touch, or overlap by less than layout's rounding, are two rows; a real overlap is one", () => {
    expect(rowsOf([box(0, 0, 10, 48), box(0, 48, 10, 60)])).toEqual([1, 2]);
    expect(rowsOf([box(0, 0, 10, 48), box(0, 47.6, 10, 60)])).toEqual([1, 2]);
    expect(rowsOf([box(0, 0, 10, 48), box(0, 47, 10, 60)])).toEqual([1, 1]);
  });

  test("no items, or none with a box, are no rows", () => {
    expect(rowsOf([])).toEqual([]);
    expect(rowsOf([null, null])).toEqual([0, 0]);
  });
});

describe("overlapsOf", () => {
  test("boxes that share more than layout's rounding both across and down overlap, by their numbers from 1", () => {
    // Three labels of the main page's yard at 1280px wide: wharf.dev stands over the corner of
    // default (5.2px down) and over the left of backlog. Default and backlog share 1.5px down but
    // stand 4.3px apart across, so they do not overlap.
    const labels = [box(370.3, 465.8, 460.9, 489.3), box(360.6, 484.1, 416, 501.7), box(420.3, 469.3, 476.5, 485.6)];
    expect(overlapsOf(labels)).toEqual([
      [1, 2],
      [1, 3],
    ]);
    // Every pair of three that all overlap, the first number the lower, in document order.
    expect(overlapsOf([box(0, 0, 10, 10), box(5, 5, 15, 15), box(8, 8, 20, 20)])).toEqual([
      [1, 2],
      [1, 3],
      [2, 3],
    ]);
  });

  test("boxes that touch, or share no more than layout's rounding, do not overlap; a box inside another does", () => {
    // Side by side, one above the other, and corner to corner.
    expect(overlapsOf([box(0, 0, 10, 48), box(10, 0, 20, 48)])).toEqual([]);
    expect(overlapsOf([box(0, 0, 10, 48), box(0, 48, 10, 60)])).toEqual([]);
    expect(overlapsOf([box(0, 0, 10, 48), box(10, 48, 20, 60)])).toEqual([]);
    // Half a pixel across, or down, is the rounding; more is not.
    expect(overlapsOf([box(0, 0, 10, 48), box(9.5, 0, 20, 48)])).toEqual([]);
    expect(overlapsOf([box(0, 0, 10, 48), box(0, 47.5, 10, 60)])).toEqual([]);
    expect(overlapsOf([box(0, 0, 10, 48), box(9.4, 0, 20, 48)])).toEqual([[1, 2]]);
    expect(overlapsOf([box(0, 0, 10, 48), box(0, 47.4, 10, 60)])).toEqual([[1, 2]]);
    // Across alone is not enough: the boxes are in one column and two rows.
    expect(overlapsOf([box(0, 0, 10, 20), box(5, 30, 15, 50)])).toEqual([]);
    expect(overlapsOf([box(0, 0, 100, 100), box(10, 10, 20, 20)])).toEqual([[1, 2]]);
  });

  test("an item with no box never overlaps, and still has its number", () => {
    expect(overlapsOf([])).toEqual([]);
    expect(overlapsOf([null, null])).toEqual([]);
    expect(overlapsOf([null, box(0, 0, 10, 10), null, box(0, 0, 10, 10)])).toEqual([[2, 4]]);
  });
});

// What the page's side of the script answers, as the sandbox's bar gave it at 375px wide with
// touch, cut to four items.
const c = { build: "dist", page: "sandbox.html", w: 375, h: 700, touch: true, target: "#bar" };
const got = (over = {}) => ({
  window: { w: 375, h: 700 },
  coarse: true,
  dark: false,
  clock: "Tue 09:12:00 AM",
  url: "http://127.0.0.1:60000/dist/sandbox.html?yard=shot-four-at-work.json&at=09:12",
  target: { matches: 1, box: box(0, 602.4, 375, 700), scrollWidth: 375, clientWidth: 375, overflowX: "visible", class: "" },
  items: [
    { item: 'button#play "Pause"', box: box(12, 611.4, 68.2, 659.4) },
    { item: 'span#demo "Made up"', box: box(12, 667.4, 83, 691) },
    { item: "input#scrub", box: box(93, 671.2, 254.6, 687.2) },
    { item: "output#event", box: null },
  ],
  ...over,
});

describe("report", () => {
  test("a row has the target's box, scroll numbers and class, each item with the row it stands in, and what the page read of its scheme, clock and address", () => {
    expect(report(c, got())).toEqual({
      case: c,
      window: { w: 375, h: 700 },
      coarse: true,
      dark: false,
      clock: "Tue 09:12:00 AM",
      url: "http://127.0.0.1:60000/dist/sandbox.html?yard=shot-four-at-work.json&at=09:12",
      target: { matches: 1, l: 0, t: 602.4, r: 375, b: 700, w: 375, h: 97.6, scrollWidth: 375, clientWidth: 375, overflowX: "visible", class: "" },
      rows: 2,
      items: [
        { item: 'button#play "Pause"', l: 12, t: 611.4, r: 68.2, b: 659.4, w: 56.2, h: 48, row: 1 },
        { item: 'span#demo "Made up"', l: 12, t: 667.4, r: 83, b: 691, w: 71, h: 23.6, row: 2 },
        { item: "input#scrub", l: 93, t: 671.2, r: 254.6, b: 687.2, w: 161.6, h: 16, row: 2 },
        { item: "output#event", row: 0 },
      ],
      outside: [],
      overlaps: [],
    });
    // A page with no #clock says null, not nothing; the target's class and the scheme are the page's.
    const night = report(c, got({ clock: null, dark: true, target: { ...got().target, class: "far night" } }));
    expect(night).toMatchObject({ clock: null, dark: true, target: { class: "far night" } });
  });

  test("the items that overlap are named by their numbers, and one with no box is in no pair", () => {
    const items = [
      { item: "a", box: box(370.3, 465.8, 460.9, 489.3) },
      { item: "b", box: box(360.6, 484.1, 416, 501.7) },
      { item: "c", box: null },
      { item: "d", box: box(500, 465.8, 560, 489.3) },
    ];
    expect(report(c, got({ items })).overlaps).toEqual([[1, 2]]);
    expect(report(c, got({ items: items.slice(2) })).overlaps).toEqual([]);
  });

  test("an item past an edge of the window is named with the edges, and an item with no box is never outside", () => {
    const items = [
      { item: "a", box: box(300, 10, 380, 30) },
      { item: "b", box: box(-1, 10, 50, 30) },
      // Within half a pixel of the edge is inside: layout's rounding.
      { item: "c", box: box(0, 10, 375.4, 30) },
      { item: "d", box: box(0, 690, 375, 701) },
      { item: "e", box: box(-10, -2, 400, 20) },
      { item: "f", box: null },
    ];
    expect(report(c, got({ items })).outside).toEqual([
      { item: "a", sides: "right" },
      { item: "b", sides: "left" },
      { item: "d", sides: "bottom" },
      { item: "e", sides: "left right top" },
    ]);
  });

  test("with scroll, the last item's box once the target is scrolled, and whether it lies in the window then", () => {
    // The main page's bar at 700px wide with a mouse: it scrolls by 51px, and the clock's
    // right edge goes from 729.2 to 678.2. A bar that does not scroll leaves it past the edge.
    const win = { window: { w: 700, h: 844 } };
    const scrolled = report(c, got({ ...win, end: { scrollLeft: 51, last: "output#clock", box: box(579.8, 815.4, 678.2, 831) } })).end;
    expect(scrolled).toEqual({ scrollLeft: 51, last: "output#clock", l: 579.8, t: 815.4, r: 678.2, b: 831, w: 98.4, h: 15.6, inside: true });
    const stuck = report(c, got({ ...win, end: { scrollLeft: 0, last: "output#clock", box: box(630.8, 815.4, 729.2, 831) } })).end;
    expect(stuck).toMatchObject({ scrollLeft: 0, r: 729.2, inside: false });
    // No item with a box: nothing lies anywhere.
    expect(report(c, got({ end: { scrollLeft: 0, last: null, box: null } })).end).toEqual({ scrollLeft: 0, last: null, inside: false });
    // Without scroll there is no end.
    expect(report(c, got())).not.toHaveProperty("end");
  });

  test("the input the page took is read back: touch or a scheme that did not take, or a mouse that reads coarse, is an error", () => {
    expect(report(c, got({ coarse: true }))).not.toHaveProperty("error");
    expect(report({ ...c, touch: undefined }, got({ coarse: false }))).not.toHaveProperty("error");
    expect(report(c, got({ coarse: false })).error).toBe("touch is on, but the page reads (pointer: coarse) as false: the emulation did not take");
    expect(report({ ...c, touch: undefined }, got({ coarse: true })).error).toBe("touch is off, but the page reads (pointer: coarse) as true");
    // The row still holds what was measured, to look at.
    expect(report(c, got({ coarse: false }))).toMatchObject({ coarse: false, rows: 2 });
    // A colour scheme is read back as dark: what matchMedia says of prefers-color-scheme.
    expect(report({ ...c, scheme: "dark" }, got({ dark: true }))).not.toHaveProperty("error");
    expect(report({ ...c, scheme: "light" }, got({ dark: false }))).not.toHaveProperty("error");
    expect(report({ ...c, scheme: "dark" }, got({ dark: false })).error).toBe("scheme is dark, but the page reads (prefers-color-scheme: dark) as false: the emulation did not take");
    expect(report({ ...c, scheme: "light" }, got({ dark: true })).error).toBe("scheme is light, but the page reads (prefers-color-scheme: dark) as true: the emulation did not take");
    // With no scheme asked for, the system's is no error, whichever it is.
    expect(report(c, got({ dark: true }))).not.toHaveProperty("error");
    // Two inputs that did not take are both said: the second does not hide the first.
    expect(report({ ...c, scheme: "dark" }, got({ coarse: false, dark: false })).error).toBe(
      "touch is on, but the page reads (pointer: coarse) as false: the emulation did not take; scheme is dark, but the page reads (prefers-color-scheme: dark) as false: the emulation did not take",
    );
  });
});

describe("render", () => {
  test("puts each box and item on a line of its own, and reads back as what it was given", () => {
    const row = report(c, got());
    const lines = render([row]).split("\n");
    expect(lines.filter((line) => line.includes('"item"'))).toHaveLength(4);
    expect(lines.length).toBeLessThan(25);
    expect(JSON.parse(render([row]))).toEqual([row]);
    // Each pair of items that overlap is a line of its own too, and not four.
    const crossed = report(c, got({ items: [{ item: "a", box: box(0, 0, 10, 10) }, { item: "b", box: box(5, 5, 15, 15) }, { item: "c", box: box(8, 8, 20, 20) }] }));
    const pairs = render([crossed]).split("\n").map((line) => line.trim());
    expect(pairs).toContain("[ 1, 2 ],");
    expect(pairs).toContain("[ 2, 3 ]");
    expect(JSON.parse(render([crossed]))).toEqual([crossed]);
  });

  test("keeps a label that holds braces, brackets, quotes and a newline, which the join of lines has to leave alone", () => {
    const tricky = 'button "}] {[ \\" \n  x"';
    const row = report(c, got({ items: [{ item: tricky, box: box(0, 0, 10, 10) }, { item: "b", box: null }] }));
    expect(JSON.parse(render([row]))).toEqual([row]);
  });
});

describe("check", () => {
  const dir = mkdtempSync(join(tmpdir(), "signalbox-measure-"));
  afterAll(() => rmSync(dir, { recursive: true }));
  mkdirSync(join(dir, "dist"));
  writeFileSync(join(dir, "dist", "sandbox.html"), "<!doctype html><title>signalbox sandbox</title>");
  writeFileSync(join(dir, "dist", "index.html"), "<!doctype html><title>signalbox</title>");
  // A page of the directory above the build: a case may not reach it with `..`.
  writeFileSync(join(dir, "outside.html"), "<!doctype html><title>not the build's</title>");
  const dist = join(dir, "dist");

  const spec = (over = {}) => ({ roots: { dist }, out: join(dir, "out", "result.json"), cases: [{ build: "dist", page: "sandbox.html", w: 375, h: 700, target: "#bar" }], ...over });
  // The spec with its one case changed.
  const withCase = (change) => spec({ cases: [{ ...spec().cases[0], ...change }] });
  const gone = (page) => `case 1: no page ${page} in ${dist}`;
  const schemeBad = 'case 1: scheme is not "light" or "dark"';
  const scrubBad = "case 1: scrub is not a whole number of milliseconds, 0 or more";
  const zoomBad = "case 1: zoom is not { x, y, deltaY }: a point of the window, and a turn of the wheel that is not 0";
  const tapBad = "case 1: tap is not { x, y } or { item, dx?, dy? }: a point of the window, or a CSS selector and the offset from its centre";

  test("a spec that can run has no problems", () => {
    expect(check(spec())).toEqual([]);
    // Every key a spec and a case may have; a query after the page; a query alone, which is
    // the build's index; and a page with a slash before it. A tap is a point or an item, with
    // or without an offset, and a point need not be whole.
    expect(
      check({
        chrome: "/a/chrome",
        profile: join(dir, "profile"),
        shots: join(dir, "shots"),
        roots: { dist },
        out: join(dir, "result.json"),
        cases: [
          {
            build: "dist",
            page: "sandbox.html?x=1#y",
            w: 375,
            h: 700,
            touch: true,
            scheme: "dark",
            scrub: 3600000,
            zoom: { x: 640, y: 400, deltaY: -3000 },
            tap: { item: "#arrivals", dx: 4, dy: -4 },
            target: "#bar",
            items: "#bar button",
            scroll: true,
            shot: "a.png",
            shotEnd: "b.png",
          },
          { build: "dist", page: "?theme=night", w: 1280, h: 800, touch: false, scheme: "light", scrub: 0, tap: { x: 12.5, y: 400 }, target: "#bar" },
          { build: "dist", page: "/index.html", w: 1280, h: 800, tap: { item: "#arrivals" }, target: "#bar" },
        ],
      }),
    ).toEqual([]);
  });

  test.each([
    ["a case with no target", withCase({ target: undefined }), ["case 1: no target (a CSS selector for the element to measure)"]],
    ["a case with an empty target", withCase({ target: "  " }), ["case 1: no target (a CSS selector for the element to measure)"]],
    ["a build that is not in roots", withCase({ build: "dist2" }), ['case 1: build "dist2" is not in roots (dist)']],
    ["a case with no build", withCase({ build: undefined }), ["case 1: no build (a name of roots: dist)"]],
    ["a build named for a member of every object", withCase({ build: "constructor" }), ['case 1: build "constructor" is not in roots (dist)']],
    ["a page that is not in its build", withCase({ page: "nothere.html" }), [gone("nothere.html")]],
    ["a page that leaves its build", withCase({ page: "../outside.html" }), [gone("../outside.html")]],
    ["a case with no page", withCase({ page: undefined }), ["case 1: no page (a file of the build, such as index.html)"]],
    ["a width that is not whole", withCase({ w: 37.5 }), ["case 1: w is not a whole number of pixels, 1 or more"]],
    ["a height of nothing", withCase({ h: 0 }), ["case 1: h is not a whole number of pixels, 1 or more"]],
    ["a touch that is a word", withCase({ touch: "yes" }), ["case 1: touch is not true or false"]],
    ["a scroll that is a number", withCase({ scroll: 1 }), ["case 1: scroll is not true or false"]],
    ["a scheme that is a word", withCase({ scheme: "blue" }), [schemeBad]],
    ["a scheme that is not a string", withCase({ scheme: true }), [schemeBad]],
    ["a scrub that is not whole", withCase({ scrub: 1500.5 }), [scrubBad]],
    ["a scrub before the start", withCase({ scrub: -1000 }), [scrubBad]],
    ["a scrub that is a string", withCase({ scrub: "3600000" }), [scrubBad]],
    ["a zoom with no deltaY", withCase({ zoom: { x: 640, y: 400 } }), [zoomBad]],
    ["a zoom of a wheel that does not turn", withCase({ zoom: { x: 640, y: 400, deltaY: 0 } }), [zoomBad]],
    ["a zoom at a point before the window", withCase({ zoom: { x: -1, y: 400, deltaY: -100 } }), [zoomBad]],
    ["a zoom with a key that is a typo", withCase({ zoom: { x: 640, y: 400, deltaY: -100, deltay: -100 } }), [zoomBad]],
    ["a zoom that is a number", withCase({ zoom: -3000 }), [zoomBad]],
    ["a tap with no point and no item", withCase({ tap: {} }), [tapBad]],
    ["a tap with one coordinate", withCase({ tap: { x: 4 } }), [tapBad]],
    ["a tap with a point and an item", withCase({ tap: { x: 1, y: 2, item: "#arrivals" } }), [tapBad]],
    ["a tap on an item that is empty", withCase({ tap: { item: " " } }), [tapBad]],
    ["a tap on an item with an offset that is a word", withCase({ tap: { item: "#arrivals", dx: "4" } }), [tapBad]],
    ["a tap that is a selector", withCase({ tap: "#arrivals" }), [tapBad]],
    ["items that are empty", withCase({ items: "" }), ["case 1: items is not a CSS selector"]],
    ["a shot in a directory", withCase({ shot: "a/b.png" }), ["case 1: shot is not a file name ending in .png"]],
    ["a shotEnd that is no png", withCase({ shotEnd: "b.jpg" }), ["case 1: shotEnd is not a file name ending in .png"]],
    ["a shot that goes up", withCase({ shot: "../a.png" }), ["case 1: shot is not a file name ending in .png"]],
    ["a key of a case that is a typo", withCase({ tuch: true }), ['case 1: unknown key "tuch" (build, page, w, h, touch, scheme, scrub, zoom, tap, target, items, scroll, shot, shotEnd)']],
    ["a case that is not an object", spec({ cases: ["x"] }), ["case 1: not an object"]],
    ["a spec with no out", spec({ out: undefined }), ["spec: no out (the file the result is written to)"]],
    ["a spec with no cases", spec({ cases: [] }), ["spec: no cases"]],
    ["a key of the spec that is a typo", spec({ root: { dist } }), ['spec: unknown key "root" (chrome, profile, shots, roots, out, cases)']],
    ["a chrome that is not a path", spec({ chrome: 7 }), ["spec: chrome is not a path"]],
    ["a root that is not a directory", spec({ roots: { dist, gone: join(dir, "gone") } }), [`roots.gone: ${join(dir, "gone")} is not a directory`]],
    ["a root that is not a path", spec({ roots: { dist, gone: 7 } }), ["roots.gone: not a path"]],
    ["a spec with no roots", spec({ roots: {} }), ['spec: no roots (the built directories to serve, each under a name: { "dist": "dist" })']],
  ])("%s is refused with its reason", (_, bad, reasons) => {
    expect(check(bad)).toEqual(reasons);
  });

  test("a spec that is no object is refused", () => {
    for (const bad of [null, [], "dist", 7]) expect(check(bad)).toEqual(["the spec is not an object"]);
  });

  test("two cases that write one shot are refused, and every problem is said at once", () => {
    const twice = { ...spec().cases[0], shot: "a.png" };
    expect(check(spec({ cases: [twice, { ...twice, w: 390 }] }))).toEqual(["case 2: shot a.png is used twice (case 1 has it)"]);
    expect(check(spec({ cases: [{ ...spec().cases[0], target: undefined }, { ...spec().cases[0], build: "x" }] }))).toEqual([
      "case 1: no target (a CSS selector for the element to measure)",
      'case 2: build "x" is not in roots (dist)',
    ]);
  });
});

describe("chromePath", () => {
  const MAC = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
  const there = () => true;

  test("is the spec's, else $CHROME, else the macOS one", () => {
    expect(chromePath({ chrome: "/a" }, { CHROME: "/b" }, there)).toBe("/a");
    expect(chromePath({}, { CHROME: "/b" }, there)).toBe("/b");
    expect(chromePath({}, {}, there)).toBe(MAC);
    expect(chromePath({}, { CHROME: "" }, there)).toBe(MAC);
  });

  test("refuses with the path it tried, and does not go on to the next one", () => {
    // The spec's Chrome is not there and $CHROME's is: a refusal, for the Chrome that was asked for.
    expect(() => chromePath({ chrome: "/a" }, { CHROME: "/b" }, (path) => path === "/b")).toThrow("no Chrome at /a (the spec's chrome)");
    expect(() => chromePath({}, { CHROME: "/b" }, () => false)).toThrow("no Chrome at /b ($CHROME)");
    expect(() => chromePath({}, {}, () => false)).toThrow(`no Chrome at ${MAC}`);
  });
});
