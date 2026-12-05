// The shape of a snapshot's yard.json, as scripts/snapshot.sh writes it and
// scripts/demo.mjs writes the demo's: the structure of one yard, cut down to
// what the picture needs. A field yardr leaves out when unset is optional
// here.

export interface Yard {
  taken_at: string;
  depots: Depot[];
  // In the order of depots, one entry per depot.
  flows: DepotFlows[];
  groups: Group[];
  // In match order, as yardr route list prints them.
  routes: Route[];
  crew: CrewMember[];
  peers: Peer[];
  // The open beads.
  beads: Bead[];
  // The blocks edges that touch an open bead. A snapshot taken before the
  // page drew them has none.
  edges?: Edge[];
}

export interface Depot {
  name: string;
  kind: string;
  base?: string;
}

export interface DepotFlows {
  depot: string;
  flows: Flow[];
}

export interface Flow {
  name: string;
  // The bead type the flow is for; the depot's default flow has none.
  type?: string;
  stages: Stage[];
}

export interface Stage {
  stage: string;
  // The group the stage is routed to, as flow show resolved it.
  group?: string;
  // The stages a bead can move to from here, as the flow's transitions say.
  next?: string[];
  // The ways back a visitor to the sandbox gave the stage (src/edit.ts): an
  // outcome's name, and the earlier stage a bead that ends with it goes to,
  // which is in next as well. Only a description has them: a snapshot's stage
  // is cut down to the fields src/project.ts names, so a yard played from a
  // description has none.
  outcomes?: Record<string, string>;
  // Only a person moves a bead on from here.
  human?: boolean;
  terminal?: boolean;
}

export interface Group {
  name: string;
  // manual is people; any other runner starts sessions.
  runner: string;
  // The agent its sessions are (claude, codex, kimi).
  kind?: string;
  // The subscription they burn, as the web resolved it: the provider setting
  // where set, else the kinds table's word for the kind. None where neither
  // answers, and none for people or scripts.
  provider?: string;
  limit: number;
  members?: string[];
}

export interface Route {
  stage: string;
  type?: string;
  depot?: string;
  label?: string;
  group: string;
  priority: number;
}

export interface CrewMember {
  name: string;
  // The agent it is, as a group's kind.
  kind?: string;
  // The subscription it burns, as a group's provider.
  provider?: string;
  state?: string;
  status?: string;
}

export interface Peer {
  name: string;
  send?: string[];
  receive?: string[];
}

export interface Bead {
  id: string;
  // Absent on a page that hides titles (--hide title): wagons alone.
  title?: string;
  type: string;
  stage: string;
  depot: string;
  group?: string;
  // The yard's expected arrival (design yardr-hrah): a range of durations,
  // never a promised time. Absent below the sample floor, and where the yard
  // does not serve one yet: the board then shows no time.
  eta?: Eta;
  // Past its usual time in a machine stage: present only while it is late.
  late?: Late;
  // Whether a running session is working the bead now.
  working?: boolean;
  // Held: set aside until someone lets it go on.
  hold?: boolean;
  // What went wrong with it last and nothing has put right since.
  fault?: Fault;
  // The train a wagon belongs to.
  train?: string;
  labels?: string[];
  priority: number;
  created_at: string;
  // When it last moved to another stage, where that is known: a bead that
  // never moved, or moved before the window of the log, has none.
  moved_at?: string;
  // The bay it holds at its stage, set by the replay (src/replay.ts) so a wagon
  // stays in the bay it took while it stays at the stage. A snapshot has none,
  // and neither has a bead waiting for a bay: it stands where the layout puts it.
  bay?: number;
}

// A blocks edge between two beads: from must close before to is ready, so to
// waits for from. An edge stays when its blocker has closed: a bead waits
// only for one that is still open.
export interface Edge {
  from: string;
  to: string;
}

// A fault on a bead. Its kind is how the bead's session ended when that was
// not well (stalled, blocked, harness_error, prompt_gave_up, gave_up, a
// session's last state such as died or failed, ended_<outcome> for an
// advance with another outcome than done), or what
// the yard said of the bead itself: move_refused, stranded, unrouted. A hold
// is no fault of this kind: hold says it.
export interface Fault {
  kind: string;
  at: string;
}

// A bead's expected arrival, as the yard serves it (design yardr-hrah): the
// range low to high, both spans like "2h" or "30m", with what it is made of.
// People's stages are named in unclocked and cost no time.
export interface Eta {
  low: string;
  high: string;
  queue?: string;
  ahead?: number;
  stages?: { stage: string; median: string }[];
  unclocked?: string[];
  samples?: number;
}

// A bead past its usual time in a machine stage: how long it has stood
// there, against the p90 it is past, both spans like "6h" and "2h".
export interface Late {
  stage: string;
  in_stage: string;
  p90: string;
}

// The shape of public/quota.json, beside yard.json: what is left of each
// provider's quota, as aiquokka --json said when the snapshot was taken.
export interface Quota {
  taken_at: string;
  // The providers that have a window of a week or of five hours.
  providers: Provider[];
}

export interface Provider {
  // As a tower names it: claude, codex, kimi.
  key: string;
  // As it is written: Claude.
  name: string;
  plan?: string;
  // The window of a week, and the one of five hours: the first of each the
  // provider has.
  weekly?: Allowance;
  short?: Allowance;
}

export interface Allowance {
  used_percent: number;
  // When the window starts again, where the provider says.
  resets_at?: string;
}
