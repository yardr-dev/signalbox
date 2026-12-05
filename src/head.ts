// The head of a page: what it is, a line on it, and the yard in four counts.
// The picture (main.ts) and the drawings (flat.ts) build it here and
// chrome.css styles it, so the three views have one head and not three.

import { tally } from "./plan";
import type { Bead, Yard } from "./yard";

function tag<K extends keyof HTMLElementTagNameMap>(name: K, cls = "", text = ""): HTMLElementTagNameMap[K] {
  const e = document.createElement(name);
  if (cls !== "") e.className = cls;
  if (text !== "") e.textContent = text;
  return e;
}

// name is what the page is called after "signalbox /", lede the line on it.
// tell counts the beads of the yard in its four tones.
export function head(name: string, lede: string): { root: HTMLElement; tell(yard: Yard, beads: readonly Bead[]): void } {
  const root = tag("header", "head");
  const title = tag("div", "title");
  title.append(tag("b", "", "signalbox"), tag("span", "slash", "/"), tag("span", "name", name));
  const counts = tag("div", "counts");
  const count = (tone: string, word: string) => {
    const item = tag("span", `count ${tone}`);
    const n = tag("b", "", "0");
    item.append(tag("i", "led"), n, tag("span", "", word));
    counts.append(item);
    return { item, n };
  };
  const counted = { work: count("work", "at work"), wait: count("wait", "wait on you"), fault: count("fault", "stopped"), stand: count("stand", "standing") };
  root.append(title, tag("p", "lede", lede), counts);

  const say = (c: { item: HTMLElement; n: HTMLElement }, n: number) => {
    c.n.textContent = String(n);
    c.item.classList.toggle("none", n === 0);
  };
  return {
    root,
    tell(yard, beads) {
      const t = tally(yard, beads);
      say(counted.work, t.work);
      say(counted.wait, t.wait + t.held);
      say(counted.fault, t.fault);
      say(counted.stand, t.stand);
    },
  };
}
