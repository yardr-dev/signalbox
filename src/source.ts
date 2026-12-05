// Where a page gets its yard from: the serve script's api/snapshot when one
// serves the page, else the files of a snapshot of one's own, else the demo
// the page is committed with. The yard's picture (main.ts) and its drawings
// (flat.ts) ask here, so all of them play the same yard.

import type { Slots } from "./layout";
import type { Log } from "./replay";
import type { Quota, Yard } from "./yard";

const base = import.meta.env.BASE_URL;

// Where a snapshot of one's own yard lies (npm run snapshot), beside the
// demo the page is committed with: it is played before the demo.
export const OWN = `${base}snapshot/`;

// Whether a file is there and is JSON. A static server may answer the page
// itself for a path it does not have.
const json = (response: Response) => response.ok && response.headers.get("content-type")?.startsWith("application/json") === true;

// The yard's events, when the snapshot came with them. Without the file the
// page is the still picture.
export async function events(dir: string): Promise<Log | undefined> {
  try {
    const response = await fetch(`${dir}events.json`);
    const log = response.ok ? ((await response.json()) as Log) : undefined;
    return log && log.events.length > 0 ? log : undefined;
  } catch {
    return undefined;
  }
}

// What is left of the providers' quota, when the snapshot came with it.
export async function fuel(dir: string): Promise<Quota | undefined> {
  try {
    const response = await fetch(`${dir}quota.json`);
    const quota = response.ok ? ((await response.json()) as Quota) : undefined;
    return Array.isArray(quota?.providers) ? quota : undefined;
  } catch {
    return undefined;
  }
}

// What the serve script answers on api/snapshot: the four files of a
// snapshot in one, taken now. The quota is null when nobody could say.
export interface Snapshot {
  yard: Yard;
  layout: Partial<Slots>;
  log: Log;
  quota?: Quota | null;
}

// The yard as it is now, where the serve script serves the page. A static
// server has no such path: it answers that, or the page itself, and the page
// is then a snapshot's files. A yard that does not answer is an error.
export async function snapshot(): Promise<Snapshot | undefined> {
  let response: Response;
  try {
    response = await fetch(`${base}api/snapshot`);
  } catch {
    return undefined;
  }
  if (response.status === 404 || response.headers.get("content-type")?.startsWith("application/json") !== true) return undefined;
  const body = (await response.json()) as Snapshot & { error?: string };
  if (!response.ok) throw new Error(body.error ?? `api/snapshot: ${response.status}`);
  return body;
}

// A snapshot's files in a directory: the yard and the slots given so far.
// Nothing for a snapshot of one's own that nobody took.
export async function files(dir: string): Promise<Snapshot | undefined> {
  const response = await fetch(`${dir}yard.json`).catch(() => undefined);
  // Nobody took a snapshot of their own: most pages have none.
  if (dir === OWN && (response === undefined || !json(response))) return undefined;
  if (!response?.ok) throw new Error(`yard.json: ${response?.status ?? "no answer"}`);
  // The slots given so far. The page only reads them. A depot, a flow, a
  // peer and a tower keep the slot the file gave them. A flow's stages are
  // seated again when the file's are not the order a bead travels.
  const remembered = await fetch(`${dir}layout.json`);
  return {
    yard: (await response.json()) as Yard,
    layout: remembered.ok && (dir === base || json(remembered)) ? ((await remembered.json()) as Partial<Slots>) : {},
    log: { taken_at: "", beads: [], events: [] },
  };
}
