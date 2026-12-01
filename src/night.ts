// Day or night: the reader's system says, until the bar's switch says
// otherwise; that choice is kept for the next visit, and given up again when
// it is what the system says anyway. A browser that refuses its storage has
// the switch all the same. The yard's picture (main.ts) and its drawings
// (flat.ts) ask here, so a choice made in one holds in the others.

const NIGHT = "signalbox.night";

export const system = window.matchMedia("(prefers-color-scheme: dark)");

export function chosen(): boolean | undefined {
  try {
    const kept = window.localStorage.getItem(NIGHT);
    return kept === null ? undefined : kept === "true";
  } catch {
    return undefined;
  }
}

export function choose(dark: boolean) {
  try {
    if (dark === system.matches) window.localStorage.removeItem(NIGHT);
    else window.localStorage.setItem(NIGHT, String(dark));
  } catch {
    // Not kept: the page is as chosen until it is closed.
  }
}
