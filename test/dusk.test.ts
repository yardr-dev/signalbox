import { expect, test } from "vitest";
import { readFile } from "node:fs/promises";
import { css, dress } from "../src/palette";
import { Grid } from "../src/scene";

// The head, the note and the bar are the picture's as well as the drawings':
// chrome.css has their colours, and dusk.css the drawings' own rules. style.css
// is the picture's own, its labels among them.
const sheet = new TextDecoder().decode(await readFile(new URL("../src/chrome.css", import.meta.url)));
const drawings = new TextDecoder().decode(await readFile(new URL("../src/dusk.css", import.meta.url)));
const picture = new TextDecoder().decode(await readFile(new URL("../src/style.css", import.meta.url)));

// What a rule declares, as the sheet writes it: from its selector to the
// next closing brace. text is the whole sheet unless a part of it is asked for.
function body(rule: string, text = sheet): string {
  const clean = text.replace(/\/\*[\s\S]*?\*\//g, "");
  const found = [...clean.matchAll(/([^{}]+)\{([^{}]*)\}/g)].find((match) =>
    match[1]!.split(",").some((selector) => selector.trim() === rule),
  );
  if (!found) throw new Error(`no rule for ${rule}`);
  return found[2]!;
}

// The colours a rule names: the drawings' by night, and what the day gives
// the same names.
function named(rule: string): Record<string, string> {
  return Object.fromEntries([...body(rule).matchAll(/(--[a-z0-9-]+): (#[0-9a-f]{6});/g)].map((m) => [m[1]!, m[2]!]));
}

// How light a colour is, and how far two are apart, as WCAG reckons it.
function light(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}
function apart(a: string, b: string): number {
  const [most, least] = [light(a), light(b)].sort((x, y) => y - x);
  return (most! + 0.05) / (least! + 0.05);
}

// What the drawings write in: the inks, the orange of what waits, the brass
// of the made-up yard's word, and the two signals.
const WRITTEN = ["--ink-50", "--ink-100", "--ink-300", "--ink-500", "--yard-300", "--yard-400", "--brass-400", "--signal-green", "--signal-red"];

const night = named("html[data-chrome]");
const day = { ...night, ...named("html[data-chrome][data-day]") };

test("the day gives every colour of the night a value of its own", () => {
  const hours = named("html[data-chrome][data-day]");
  for (const name of Object.keys(night)) expect(hours[name], name).toBeDefined();
});

// palette.ts keeps numeric copies of these tones rather than reading chrome.css.
const labelHours: [name: string, hour: Record<string, string>, dark: boolean, pill: string][] = [
  ["night", night, true, "--dusk-750"],
  ["day", day, false, "--dusk-950"],
];
test.each(labelHours)("by %s, what is written reads on the ground it is written on, and its ink on its pill", (_, hour, dark, pill) => {
  for (const name of WRITTEN) expect(apart(hour[name]!, hour["--dusk-900"]!), name).toBeGreaterThanOrEqual(4.5);
  dress(dark);
  expect(css("ground")).toBe(hour["--dusk-900"]);
  expect(css("bed")).toBe(hour["--dusk-800"]);
  expect(css("ink")).toBe(hour["--ink-100"]);
  expect(css("pill")).toBe(hour[pill]);
  expect(apart(css("ink"), css("pill"))).toBeGreaterThanOrEqual(4.5);
});

// scene.ts's Grid keeps a numeric copy of --grid too: the colour and the opacity
// the drawings stroke their own grid in.
test.each([
  ["night", true, "html[data-chrome]"],
  ["day", false, "html[data-chrome][data-day]"],
])("by %s, the picture's grid is the drawings' grid: --grid's colour and opacity", (_, dark, rule) => {
  const [r, g, b, a] = body(rule).match(/--grid: rgb\((\d+) (\d+) (\d+) \/ ([\d.]+)\);/)!.slice(1).map(Number) as [number, number, number, number];
  const grid = new Grid();
  grid.dress(dark);
  expect(grid.root.material.color.getHex()).toBe((r << 16) | (g << 8) | b);
  expect(grid.root.material.opacity).toBe(a);
});

test.each([
  ["night", night],
  ["day", day],
])("by %s, white reads on the orange of a chip at work and of Play", (_, hour) => {
  expect(apart("#ffffff", hour["--yard-600"]!)).toBeGreaterThanOrEqual(4.5);
});

test("every rule of chrome.css stands under html[data-chrome], so that the picture's own classes are not restyled", () => {
  // The picture has labels called .count, and the plan's chips have a .led: a
  // rule of the head's that did not stand under the root's attribute (and the
  // head) would reach them.
  const text = sheet.replace(/\/\*[\s\S]*?\*\//g, "");
  const selectors = [...text.matchAll(/([^{}]+)\{/g)].map((m) => m[1]!.trim()).filter((s) => !s.startsWith("@")).flatMap((s) => s.split(",").map((one) => one.trim()));
  expect(selectors).toContain("html[data-chrome] .head .count");
  expect(selectors.filter((s) => !s.startsWith("html[data-chrome]"))).toEqual([]);
});

test("on a phone or a touch screen the bar's buttons are 48px each way in a bar of 66px, the speeds 8px apart, in every view; on a phone the bar is two rows", () => {
  const touchAt = sheet.indexOf("@media (max-width: 599px), (pointer: coarse) {");
  const touch = sheet.slice(touchAt);
  expect(touch.length).toBeLessThan(sheet.length);
  expect(body("html[data-chrome] #bar button", touch)).toMatch(/min-height: 48px;\s*min-width: 48px;/);
  expect(body("html[data-chrome] #speeds", touch)).toContain("gap: 8px;");
  // 9px above and below a button, where the bar is 53px with a mouse.
  expect(body("html[data-chrome]", touch)).toContain("--bar-h: 66px;");
  expect(body("html[data-chrome]")).toContain("--bar-h: 53px;");

  // At 599px or less the views have a row of their own over the controls: 48px
  // and the 66px of the touch bar make 114px, and the controls scroll in theirs.
  // The rule stands after the touch rule, or the touch rule's 66px would win and
  // clip the controls. Above 599px the controls have no box, so the bar is one
  // row as it was.
  const phoneAt = sheet.indexOf("@media (max-width: 599px) {");
  expect(phoneAt, "a rule for 599px or less, after the touch rule").toBeGreaterThan(touchAt);
  const phone = sheet.slice(phoneAt);
  expect(body("html[data-chrome]", phone)).toContain("--bar-h: 114px;");
  expect(body("html[data-chrome] #bar", phone)).toContain("flex-direction: column;");
  expect(body("html[data-chrome] #views", phone)).toContain("height: 48px;");
  expect(body("html[data-chrome] #views", phone), "the views do not stay at the bar's right end").toContain("position: static;");
  expect(body("html[data-chrome] #views", phone), "the views stand over the controls").toContain("order: -1;");
  // The pills stay 28px and what takes a tap is 48px, in the row of 48px: a box over
  // each, 10px beyond it above and below. It starts inside the link's 1px border, so
  // it is set 11px out above and below and 1px at the sides.
  expect(body("html[data-chrome] #views a", phone), "the pill holds its tap box").toContain("position: relative;");
  expect(body("html[data-chrome] #views a::after", phone), "a tap box of 48px over a pill of 28px").toContain("inset: -11px -1px;");
  expect(body("html[data-chrome] #controls", phone), "the controls scroll in their own row").toContain("overflow-x: auto;");
  expect(body("html[data-chrome] #controls"), "above 599px the controls have no box").toContain("display: contents;");
});

test("the head's four counts wrap where the head is too narrow for them, each count whole", () => {
  // One row of about 440px ran past a phone's edge, and the page's overflow
  // cut the last count.
  expect(body("html[data-chrome] .head .counts")).toContain("flex-wrap: wrap;");
  expect(body("html[data-chrome] .head .counts")).not.toContain("white-space: nowrap");
  expect(body("html[data-chrome] .head .count")).toContain("white-space: nowrap;");
});

test("the drawings' own sheet names none of the colours: it uses chrome.css's", () => {
  expect(drawings).not.toMatch(/^\s*--(dusk|ink|yard|brass|signal)-[a-z0-9]+:/m);
  expect(drawings).toContain("var(--dusk-900)");
});

test("a siding's words in the plan are stroked in the page's ground, under the letters, so that a rail that runs through them does not cut them", () => {
  // planview.ts draws the words after every rail of the band; a lower siding's points still
  // cross the words above it, and what shows through between the letters is the rail. The
  // stroke is the ground the words stand on, and paint-order puts it under the fill.
  const words = body(".plan .siding .waits", drawings);
  expect(words).toContain("paint-order: stroke;");
  expect(words).toContain("stroke: var(--dusk-900);");
});

test("far out, a window 599px wide or less hides every label but the depots' names and a tower that is out, with its provider's name and not its reset time, and a wider one hides what it did", () => {
  // A phone's first view is a pixel or two to a unit of ground, and the labels, at their
  // full size, covered the yard. A desktop's first view is below FAR as well, and its
  // stages' names are what the page is about. So the line is the width, not the zoom and
  // not a touch screen. A rule is a list, which body() finds only by its last selector, so
  // this reads the selectors that say `display: none`, as the test above does for
  // chrome.css. A query is read as its block, with rules one level deep.
  const text = picture.replace(/\/\*[\s\S]*?\*\//g, "");
  const query = /@media ([^{]+)\{((?:[^{}]*\{[^{}]*\})*)\s*\}/g;
  const hidden = (css: string) =>
    [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .filter((m) => /\bdisplay:\s*none;/.test(m[2]!))
      .flatMap((m) => m[1]!.split(",").map((one) => one.trim()))
      .filter((s) => s.startsWith("#yard.far "));

  const phone = [...text.matchAll(query)].filter((m) => m[2]!.includes("#yard.far "));
  expect(phone.map((m) => m[1]!.trim()), "a narrow window's far rules stand in one query, of width alone").toEqual(["(max-width: 599px)"]);
  const narrow = hidden(phone[0]![2]!);
  for (const kind of ["stage", "flow", "crew", "now", "wire", "peer", "tower", "count", "goods"]) {
    const selector = `#yard.far .label.${kind}`;
    expect(narrow, kind).toContain(selector);
    expect(body(selector, phone[0]![2]!)).toContain("display: none;");
  }
  expect(narrow, "a depot's name is read from far out").not.toContain("#yard.far .label.depot");
  // A tower whose level nobody knows says nothing from that far, and a yard with no quota has
  // no other state. One that is out is read from anywhere, and with its name hidden it says whose.
  expect(narrow, "a tower whose level nobody knows says nothing from far out").toContain("#yard.far .label.fuel.unknown");
  expect(narrow, "a tower's sign is not hidden whole").not.toContain("#yard.far .label.fuel");
  expect(narrow, "a tower that is out is read from far out").not.toContain("#yard.far .label.fuel.out");
  expect(body("#yard.far .label.fuel.out::before", phone[0]![2]!), "a tower that is out says whose").toContain("attr(data-provider)");
  expect(body("#yard.far .label.fuel.out", phone[0]![2]!), "its pill ends at the tower's middle, clear of the depots' names").toContain("translate: -50% 0;");
  // The pill grows left from there, and what follows "out" (scene.ts puts it in a span) pushed it past a phone's left edge.
  expect(narrow, "the time a tower that is out resets is left out of its pill").toContain("#yard.far .label.fuel.out .when");

  // Outside the query, in any window: the buildings' signs and the towers' small print, as before.
  expect(hidden(text.replace(query, "")).sort()).toEqual(["#yard.far .label.fuel.plain", "#yard.far .label.group", "#yard.far .label.plan"]);
  expect(text.replace(query, ""), "a wider window, and a view nearer in, keep the time").not.toContain(".when");
});
