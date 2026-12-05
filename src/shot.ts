// A shot of the sandbox: ?yard=<file>.json&at=HH:MM opens the page on a yard
// description served beside it, stood at that time of its day and paused. The
// edited yard is written to a file in dist/, one address is opened and shot
// (.yardr/depot.md says how), and no driver script clicks its way there. The
// page is exactly as it was without either; what the address names that is not
// here is ignored, as ?theme= is (src/theme.ts).

import type { Description } from "./demo";

// What the address asks for: the file of a yard, and a time of its day.
export interface Shot {
  yard?: string;
  at?: string;
}

// A bare file name: it names a file of the page's own folder and no other, so
// the page fetches nothing beyond it. No path, no drive and no address, and no
// step up.
const bare = (name: string) => name.endsWith(".json") && !/[/\\:]/.test(name) && !name.includes("..");
// A time of the day, as the description writes them: hours and minutes, UTC.
// Two digits alone would let 99:99 through, which is no time: the clock would
// be NaN, and the bar's time format throws on that.
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

// The yard and the time the address asks for, each only if it is one the page
// takes.
export function shotOf(search: string): Shot {
  const query = new URLSearchParams(search);
  const yard = query.get("yard");
  const at = query.get("at");
  return {
    ...(yard !== null && bare(yard) ? { yard } : {}),
    ...(at !== null && TIME.test(at) ? { at } : {}),
  };
}

// The yard the address names, from the page's own folder (`base` is the
// page's, as for the kit). Without one nothing is asked for; one that cannot
// be had is no yard: the page keeps its own and says so once, in the console,
// as a logo that does not load does (src/theme.ts). The name is encoded, so
// whatever a bare name holds is part of the file's name and never of the
// address. A file that parses but is no description is play()'s to refuse,
// and the page's failure note says how.
export async function loadYard(base: string, file: string | undefined): Promise<Description | undefined> {
  if (file === undefined) return undefined;
  try {
    const answer = await fetch(`${base}${encodeURIComponent(file)}`);
    if (!answer.ok) throw new Error(`${answer.status} ${answer.statusText}`);
    return (await answer.json()) as Description;
  } catch (err) {
    console.warn(`shot: ${file} did not load, the sandbox opens on its own yard`, err);
    return undefined;
  }
}
