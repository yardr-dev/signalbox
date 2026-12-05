// The player bar's rules in src/style.css, and the sandbox card's. vitest runs in
// node, so there is no layout to measure here, and what the bar does at a width
// was measured in headless Chrome. What these pin is the numbers its rules are
// made of, and how they stand to each other: the 48px of a touch screen, the 56px
// that keeps Play as wide as Pause, the width up to which the sandbox's label is
// the short one, the one up to which it moves to the second row, and that the bar
// scrolls; and for the card, the size of its controls and the order of the rules
// that show and hide its parts. A change that moves one of them has to move the
// others, and says so here. The line to take (sandbox.html) has rules of its own,
// pinned the same way after the card's, and the page's markup for its link and its
// lines is read, since where the link stands depends on both.
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";

const sheet = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");
const page = readFileSync(new URL("../sandbox.html", import.meta.url), "utf8");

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

  test("up to 385px the sandbox's label goes to the second row with the scrubber and the clock, and the scrubber is not half the bar", () => {
    // Play, the label and the speeds need 386.1px with 48px buttons (Play 56.2, the
    // label 71, the speeds 218.9, two gaps of 8, 24 of padding), so without this
    // rule at 385px the speeds take a row of their own and the bar is three rows,
    // 150px. Play and the speeds have no order; the three that have one follow them.
    const moves = all.find((r) => r.selectors.includes("body.sandbox #demo") && "order" in r.decls);
    expect(under(moves?.media ?? "")).toBe(385);
    for (const selector of ["body.sandbox #demo", "body.sandbox #scrub", "body.sandbox #clock"]) {
      expect(declared(selector, moves?.media), selector).toMatchObject({ order: "1" });
    }
    // The 640px rule gives the scrubber half the bar, which at 360px leaves the
    // clock no room in the second row. This rule takes it back to the scrubber's own
    // least, and has to come after that one, at the same weight, to win.
    const half = all.find((r) => r.selectors.includes("body.sandbox #scrub") && r.decls["min-width"] === "50%");
    expect(declared("#scrub")).toMatchObject({ "min-width": "80px" });
    expect(declared("body.sandbox #scrub", moves?.media)).toMatchObject({ "min-width": "80px" });
    expect(under(half?.media ?? "")).toBeGreaterThan(under(moves?.media ?? ""));
    expect(all.indexOf(moves) > all.indexOf(half)).toBe(true);
    // At 390px the label stays in the first row: the 8px gap was sized for it.
    expect(under(moves?.media ?? "")).toBeLessThan(390);
  });

  test("the bar scrolls at whatever width its row runs past the edge, and the sandbox's wrap at 640px and under outranks that", () => {
    // The main page's bar scrolled at 640px and under only. From 641px to the 730px
    // its row needs, or the 770px on a touch screen, the clock was cut at the edge
    // with nothing to scroll.
    expect(declared("#bar")).toMatchObject({ "overflow-x": "auto" });
    for (const selector of ["#bar button", "#demo", "#clock"]) {
      expect(declared(selector), selector).toMatchObject({ flex: "none" });
    }
    // The sandbox wraps at phone width and does not scroll there: its rule is the heavier.
    const wraps = all.find((r) => r.selectors.includes("body.sandbox #bar") && r.decls["flex-wrap"] === "wrap");
    expect(wraps?.decls["overflow-x"]).toBe("visible");
    expect(outranks("body.sandbox #bar", "#bar")).toBe(true);
  });
});

describe("the sandbox card's style rules", () => {
  test("on a phone or a touch screen the card's buttons, its choice and its fields are 48px tall, and the text of a field is 16px", () => {
    for (const selector of ["#add .kinds label span", "#add button", "#add select", '#add input[type="text"]', '#add input[type="number"]']) {
      expect(declared(selector, TOUCH), selector).toMatchObject({ height: "48px" });
    }
    // Under 16px iOS Safari zooms the page when a field takes focus, and a field
    // takes the 14px of the label it stands in unless it says otherwise.
    for (const selector of ["#add select", '#add input[type="text"]', '#add input[type="number"]']) {
      expect(declared(selector, TOUCH), selector).toMatchObject({ "font-size": "16px" });
    }
  });

  test("the number field is the name's field with the same look at rest, over, in focus and refused", () => {
    for (const state of ["", ":hover", ":focus", '[aria-invalid="true"]']) {
      const [text, number] = [`#add input[type="text"]${state}`, `#add input[type="number"]${state}`];
      expect(declared(number), number).not.toEqual({});
      expect(declared(number), number).toEqual(declared(text));
    }
  });

  test("an agent stage's field for how many beads it works at once stands between the name and the ways back, a number with Set beside it, and is left out until a card shows it", () => {
    const at = (id) => page.indexOf(`id="${id}"`);
    expect(at("add-help")).toBeGreaterThan(at("add-name"));
    expect(at("add-limit")).toBeGreaterThan(at("add-help"));
    expect(at("add-links")).toBeGreaterThan(at("add-limit"));
    // Hidden until the page shows it, as the ways back are.
    expect(/<div\b[^>]*\bid="add-limit"[^>]*\bhidden\b/.test(page)).toBe(true);
    // The field and Set are one row, and the field is described by the help line after the row.
    const row = /<span class="set">([\s\S]*?)<\/span>\s*<\/label>/.exec(page)?.[1] ?? "";
    expect(row).toMatch(/<input\b[^>]*\bid="add-at-once"/);
    expect(row).toMatch(/<button\b[^>]*\bid="add-set"[^>]*\btype="button"/);
    expect(row.indexOf("add-at-once")).toBeLessThan(row.indexOf("add-set"));
    expect(page).toContain('aria-describedby="add-at-once-help"');
    expect(page).toMatch(/<p\b[^>]*\bid="add-at-once-help"[^>]*\baria-live="polite"/);
    // On the page the field is a row of the field, which takes what room there is, and the button, which keeps its own.
    expect(declared("#add .set")).toMatchObject({ display: "flex" });
    expect(declared("#add .set input")).toMatchObject({ flex: "1" });
    expect(declared("#add .set button")).toMatchObject({ flex: "none" });
  });

  test("the ways back on a stage's card, and their list, are left out by the attribute: the rule that hides them comes after the ones that set their display, at the same weight", () => {
    // Both are flex boxes, and `[hidden]` is no more than the browser's own
    // `display: none`, which a display of the author's beats. The card's own
    // rule for it beats theirs only by standing after them.
    const hides = all.find((r) => r.selectors.includes("#add [hidden]"));
    expect(hides?.decls.display).toBe("none");
    for (const selector of ["#add .limit", "#add .links", "#add .linked"]) {
      const shows = all.filter((r) => r.selectors.includes(selector) && "display" in r.decls);
      expect(shows.length, selector).toBeGreaterThan(0);
      for (const rule of shows) expect(all.indexOf(rule) < all.indexOf(hides), selector).toBe(true);
      expect(outranks(selector, "#add [hidden]"), selector).toBe(false);
    }
  });
});

describe("the sandbox's line to take", () => {
  test("its row has a line of the bar to itself, last, and the bar wraps for it at any width", () => {
    // Above 640px the bar is one row that scrolls where it must. While the row
    // shows, the bar wraps instead, so the rule is for the bar that has the row, and
    // it outranks the bar's own overflow.
    const shown = "body.sandbox #bar:has(> #take:not([hidden]))";
    expect(declared(shown)).toMatchObject({ "flex-wrap": "wrap", "overflow-x": "visible" });
    expect(outranks(shown, "#bar")).toBe(true);
    // The row takes the whole of a line, and comes after the three that move to the
    // second row up to 385px, which have order 1.
    expect(declared("body.sandbox #take")).toMatchObject({ flex: "1 1 100%", order: "2" });
    const moves = all.find((r) => r.selectors.includes("body.sandbox #demo") && "order" in r.decls);
    expect(Number(moves?.decls.order)).toBeLessThan(2);
  });

  test("the attribute hides the row and the lines, though each is a flex box: its rule outranks the display", () => {
    for (const shown of ["body.sandbox #take", "body.sandbox #take-how"]) {
      expect(declared(shown), shown).toMatchObject({ display: "flex" });
      expect(declared(`${shown}[hidden]`), shown).toMatchObject({ display: "none" });
      expect(outranks(`${shown}[hidden]`, shown), shown).toBe(true);
    }
  });

  test("the button is the bar's own, so that a phone or a touch screen makes it 48px, and it is filled as the form's primary is", () => {
    const own = declared("body.sandbox #bar #take-go");
    expect(own).not.toHaveProperty("height");
    expect(own).not.toHaveProperty("min-height");
    expect(declared("#bar button", TOUCH)).toMatchObject({ "min-height": "48px" });
    // It wins over the bar's outlined button, and is the colour of the form's primary.
    expect(outranks("body.sandbox #bar #take-go", "#bar button")).toBe(true);
    expect(own).toMatchObject({ background: "var(--button-primary)", color: "var(--text-on-accent)" });
    expect(own.background).toBe(declared("#add button.primary").background);
  });

  test("the three lines are mono, select whole at a tap, and wrap where they must", () => {
    const code = declared("body.sandbox #take-how code");
    expect(code).toMatchObject({ "user-select": "all", "-webkit-user-select": "all", "overflow-wrap": "anywhere", "max-width": "100%" });
    expect(code.font).toContain("monospace");
  });

  test("the link to get yardr is plain text in the design system's link colour, comes after the button and ahead of the lines, and is 48px tall where the bar's buttons are", () => {
    // The button has no order, so it is 0 and stands first; the link is 1 and the lines are
    // 2. On a phone the lines wrap onto a line of their own, and the link, in the button's
    // line, adds no height there.
    const get = declared("body.sandbox #take-get");
    expect(declared("body.sandbox #bar #take-go")).not.toHaveProperty("order");
    expect(Number(get.order)).toBeGreaterThan(0);
    expect(Number(get.order)).toBeLessThan(Number(declared("body.sandbox #take-how").order));
    // The colour is --text-link of the design system (tokens/colors.css: #7AA2F7 on dusk,
    // #1A56C8 in the light theme), which the sandbox copies as it copies the rest, and the
    // underline says that it is text to follow.
    expect(get).toMatchObject({ color: "var(--text-link)", "text-decoration": "underline" });
    expect(declared("body.sandbox")).toMatchObject({ "--text-link": "#7aa2f7" });
    expect(declared(':root[data-theme="light"] body.sandbox')).toMatchObject({ "--text-link": "#1a56c8" });
    // On a phone or a touch screen it is the rule for the bar's buttons that makes it 48px.
    const touch = all.find((r) => r.media === TOUCH && r.selectors.includes("body.sandbox #take-get"));
    expect(touch?.selectors).toContain("#bar button");
    expect(touch?.decls).toMatchObject({ "min-height": "48px", "min-width": "48px" });
    // Its focus ring is the button's, and its words stay on one line.
    const ring = all.find((r) => r.selectors.includes("body.sandbox #take-get:focus-visible"));
    expect(ring?.decls).toMatchObject({ outline: "2px solid var(--focus-ring)", "outline-offset": "1px" });
    expect(get).toMatchObject({ "white-space": "nowrap" });
  });

  test("the page has the link in the row, after the button and ahead of the lines, to the install section of yardr.dev in a tab of its own, and the lines are the three commands", () => {
    const at = (id) => page.indexOf(`id="${id}"`);
    expect(at("take")).toBeGreaterThan(-1);
    expect(at("take-go")).toBeGreaterThan(at("take"));
    expect(at("take-get")).toBeGreaterThan(at("take-go"));
    expect(at("take-how")).toBeGreaterThan(at("take-get"));
    // The sandbox keeps nothing, so a visitor who left the page would lose the track.
    const link = /<a\b[^>]*\bid="take-get"[^>]*>/.exec(page)?.[0] ?? "";
    const attributes = Object.fromEntries([...link.matchAll(/\b([\w-]+)="([^"]*)"/g)].map((m) => [m[1], m[2]]));
    expect(attributes).toMatchObject({ href: "https://yardr.dev/#install", target: "_blank", rel: "noopener" });
    // The second and third lines work in the directory the first makes, and name the
    // file that the button saves.
    const how = /<div\b[^>]*\bid="take-how"[^>]*>([\s\S]*?)<\/div>/.exec(page)?.[1] ?? "";
    const lines = [...how.matchAll(/<code>([\s\S]*?)<\/code>/g)].map((m) => m[1].replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&"));
    expect(lines).toEqual(["mkdir sandbox && tar -xf sandbox.tar -C sandbox", "yardr line check ./sandbox --depot <depot>", "yardr line apply ./sandbox --depot <depot>"]);
  });
});
