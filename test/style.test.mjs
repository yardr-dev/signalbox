// The player bar's rules in src/style.css. vitest runs in node, so there is no
// layout to measure here, and what the bar does at a width was measured in
// headless Chrome. What these pin is the numbers its rules are made of, and how
// they stand to each other: the 48px of a touch screen, the 56px that keeps Play
// as wide as Pause, the width up to which the sandbox's label is the short one.
// A change that moves one of them has to move the others, and says so here.
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";

const sheet = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");

// The rules of a style sheet, each with the media query it stands in ("" for
// none). The sheet has nothing in it but rules and @media blocks of rules, and
// this reads no more than that.
function rules(text, media = "") {
  const found = [];
  let rest = media === "" ? text.replace(/\/\*[\s\S]*?\*\//g, "") : text;
  while (rest.trim() !== "") {
    const open = rest.indexOf("{");
    let close = open + 1;
    for (let depth = 1; depth > 0; close++) depth += rest[close] === "{" ? 1 : rest[close] === "}" ? -1 : 0;
    const head = rest.slice(0, open).trim();
    const body = rest.slice(open + 1, close - 1);
    if (head.startsWith("@media")) found.push(...rules(body, head.slice("@media".length).trim()));
    else {
      const decls = body.split(";").map((d) => d.trim()).filter(Boolean);
      found.push({
        media,
        selectors: head.split(",").map((s) => s.trim().replace(/\s+/g, " ")),
        decls: Object.fromEntries(decls.map((d) => [d.slice(0, d.indexOf(":")).trim(), d.slice(d.indexOf(":") + 1).trim()])),
      });
    }
    rest = rest.slice(close);
  }
  return found;
}

const all = rules(sheet);
// What the sheet declares for a selector under a media query, the later rule over the earlier.
const declared = (selector, media = "") => Object.assign({}, ...all.filter((r) => r.media === media && r.selectors.includes(selector)).map((r) => r.decls));
// A selector's weight as ids, classes and elements, of the simple selectors the sheet has.
const weight = (selector) => [/#[\w-]+/g, /\.[\w-]+|\[[^\]]*\]|:(?!:)[\w-]+/g, /(^|[\s>+~])[a-z][\w-]*/gi].map((re) => (selector.match(re) ?? []).length);
const outranks = (a, b) => {
  const [x, y] = [weight(a), weight(b)];
  const at = x.findIndex((n, i) => n !== y[i]);
  return at >= 0 && x[at] > y[at];
};
// The pixels of a media query's max-width.
const under = (media) => Number(/max-width: (\d+)px/.exec(media)?.[1]);

// The rules and queries of the bar's own, as the sheet words them.
const TOUCH = "(max-width: 599px), (pointer: coarse)";

describe("the player bar's style rules", () => {
  test("the sheet is read as its rules and queries", () => {
    expect(rules("/* a */ a, b  c { d: e; f: g(1) } @media (x) { h { i: j } } k { l: m }")).toEqual([
      { media: "", selectors: ["a", "b c"], decls: { d: "e", f: "g(1)" } },
      { media: "(x)", selectors: ["h"], decls: { i: "j" } },
      { media: "", selectors: ["k"], decls: { l: "m" } },
    ]);
    expect(outranks("#bar #play", "#bar button")).toBe(true);
    expect(outranks("#play", "#bar button")).toBe(false);
    expect(outranks("#bar button", "#bar button")).toBe(false);
  });

  test("on a phone or a touch screen a button of the bar is 48px each way, the speeds 8px apart", () => {
    expect(declared("#bar button", TOUCH)).toMatchObject({ "min-height": "48px", "min-width": "48px" });
    expect(declared("#speeds", TOUCH)).toMatchObject({ gap: "8px" });
  });

  test("Play stays as wide as Pause there: its 56px outranks the buttons' 48px", () => {
    const play = all.filter((r) => r.media === "" && r.decls["min-width"] === "56px").flatMap((r) => r.selectors);
    expect(play.filter((s) => s.endsWith("#play")).some((s) => outranks(s, "#bar button"))).toBe(true);
  });

  test("the note, the card and the board stand clear of the 66px bar of a touch screen", () => {
    // 48px of button and 9px of padding above and below it. The note stands 8px
    // above the bar, and the card and the board end 32px above it, as they did
    // above one of 42px (74px).
    expect(declared("body.replay #note", TOUCH).bottom).toBe("74px");
    expect(declared("body.replay #card", TOUCH)["max-height"]).toBe("calc(100% - 98px)");
    expect(declared("body.replay #board", TOUCH)["max-height"]).toBe("calc(100% - 98px)");
  });

  test("the sandbox's bar above phone width gives way only at the line of the last event and the scrubber", () => {
    for (const selector of ["body.sandbox #bar button", "body.sandbox #demo", "body.sandbox #clock"]) {
      expect(declared(selector), selector).toMatchObject({ flex: "none", "white-space": "nowrap" });
    }
    expect(declared("body.sandbox #event")).toMatchObject({ flex: "1 1 0", "min-width": "0" });
  });

  test("the sandbox's label is the short one up to 720px, past where the bar wraps", () => {
    const tail = all.find((r) => r.selectors.includes("body.sandbox #demo .saved"));
    const wraps = all.find((r) => r.selectors.includes("body.sandbox #bar") && r.decls["flex-wrap"] === "wrap");
    expect(tail?.decls.display).toBe("none");
    expect(under(tail?.media ?? "")).toBe(720);
    expect(under(wraps?.media ?? "")).toBeLessThan(under(tail?.media ?? ""));
  });
});
