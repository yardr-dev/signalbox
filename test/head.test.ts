import { expect, test } from "vitest";
import snapshot from "../public/yard.json";
import { head } from "../src/head";
import { tally } from "../src/plan";
import type { Yard } from "../src/yard";

const demo = snapshot as Yard;

// Elements that only remember what they were given: enough to build the head
// and read it back, where the tests have no page.
class Fake {
  className = "";
  textContent = "";
  children: Fake[] = [];
  constructor(readonly name: string) {}
  append(...more: Fake[]) {
    this.children.push(...more);
  }
  classList = {
    toggle: (name: string, on: boolean) => {
      const rest = this.className.split(" ").filter((c) => c !== "" && c !== name);
      this.className = (on ? [...rest, name] : rest).join(" ");
    },
  };
}
(globalThis as { document?: unknown }).document = { createElement: (name: string) => new Fake(name) };

// The head as the page has it: its root, and its four counts, each as the
// element of its number and whether it is faded.
function built(name: string, lede: string) {
  const { root, tell } = head(name, lede);
  const top = root as unknown as Fake;
  const counts = top.children[2]!.children;
  return {
    top,
    tell,
    numbers: () => counts.map((c) => Number(c.children[1]!.textContent)),
    faded: () => counts.map((c) => c.className.split(" ").includes("none")),
  };
}

test("is the page's name, a line on it and the four counts, at none", () => {
  const { top, numbers, faded } = built("yard", "A line on it.");
  expect(top.name).toBe("header");
  expect(top.className).toBe("head");
  const [title, lede, counts] = top.children;
  expect(title!.children.map((e) => e.textContent)).toEqual(["signalbox", "/", "yard"]);
  expect(lede!.textContent).toBe("A line on it.");
  expect(counts!.children.map((c) => [c.className, c.children[2]!.textContent])).toEqual([
    ["count work", "at work"],
    ["count wait", "wait on you"],
    ["count fault", "stopped"],
    ["count stand", "standing"],
  ]);
  // Told nothing yet: they read 0 but are not faded until the yard is told.
  expect(numbers()).toEqual([0, 0, 0, 0]);
  expect(faded()).toEqual([false, false, false, false]);
});

test("counts a yard's beads in its four tones, a held bead among those that wait on you, and fades a count of none", () => {
  const { tell, numbers, faded } = built("plan", "");
  const t = tally(demo, demo.beads);
  // The demo has a bead that is held, so the sum is the one that is tested.
  expect(t.held).toBeGreaterThan(0);
  tell(demo, demo.beads);
  expect(numbers()).toEqual([t.work, t.wait + t.held, t.fault, t.stand]);
  expect(faded()).toEqual([t.work === 0, false, t.fault === 0, false]);
  tell(demo, []);
  expect(numbers()).toEqual([0, 0, 0, 0]);
  expect(faded()).toEqual([true, true, true, true]);
  // A count that came back is no longer faded.
  tell(demo, demo.beads);
  expect(faded()).toEqual([t.work === 0, false, t.fault === 0, false]);
});
