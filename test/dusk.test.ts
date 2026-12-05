import { expect, test } from "vitest";
import { readFile } from "node:fs/promises";

// The head, the note and the bar are the picture's as well as the drawings':
// chrome.css has their colours, and dusk.css the drawings' own rules.
const sheet = new TextDecoder().decode(await readFile(new URL("../src/chrome.css", import.meta.url)));
const drawings = new TextDecoder().decode(await readFile(new URL("../src/dusk.css", import.meta.url)));

// What a rule declares, as the sheet writes it: from its selector to the
// next closing brace. text is the whole sheet unless a part of it is asked for.
function body(rule: string, text = sheet): string {
  const at = text.indexOf(`${rule} {`);
  if (at < 0) throw new Error(`no rule for ${rule}`);
  return text.slice(at, text.indexOf("}", at));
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

test.each([
  ["night", night],
  ["day", day],
])("by %s, what is written reads on the ground it is written on", (_, hour) => {
  for (const name of WRITTEN) expect(apart(hour[name]!, hour["--dusk-900"]!), name).toBeGreaterThanOrEqual(4.5);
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

test("on a phone or a touch screen the bar's buttons are 48px each way in a bar of 66px, the speeds 8px apart, in every view", () => {
  const touch = sheet.slice(sheet.indexOf("@media (max-width: 599px), (pointer: coarse) {"));
  expect(touch.length).toBeLessThan(sheet.length);
  expect(body("html[data-chrome] #bar button", touch)).toMatch(/min-height: 48px;\s*min-width: 48px;/);
  expect(body("html[data-chrome] #speeds", touch)).toContain("gap: 8px;");
  // 9px above and below a button, where the bar is 53px with a mouse.
  expect(body("html[data-chrome]", touch)).toContain("--bar-h: 66px;");
  expect(body("html[data-chrome]")).toContain("--bar-h: 53px;");
});

test("the drawings' own sheet names none of the colours: it uses chrome.css's", () => {
  expect(drawings).not.toMatch(/^\s*--(dusk|ink|yard|brass|signal)-[a-z0-9]+:/m);
  expect(drawings).toContain("var(--dusk-900)");
});
