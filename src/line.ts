// The track a visitor built in the sandbox, as a yardr line: a directory that
// `yardr line check` accepts and `yardr line apply` installs (yardr docs lines).
// Pure: the description (src/demo.ts) goes in, and a map of paths to the text of
// the files comes out, which src/tar.ts packs for the page to give away.
//
// The line is for the description's one depot and its flow `default`. Each stage
// of the flow has the group that works it and a stage file. Each group of agents
// has a role, and each group of scripts a script. All three are placeholders for
// a person to fill: the line is the shape of the track, and none of the work.
// yardr reads the line's file as pack.yaml.

import type { Description, Group } from "./demo";

// The line's name, and the flow of the sandbox's depot it is made from.
const NAME = "sandbox";
const FLOW = "default";

// The group of the stage a bead comes in at. The sandbox's first stage has none,
// so the line gives it a group of people, who move a bead on from it.
const WAITING = "waiting";

// A name or a path as YAML writes it: as it is, unless YAML could read it as
// something other than the text it is (yes, no, on, off, true, false, null, a
// number).
function word(text: string): string {
  return /^[A-Za-z][\w./-]*$/.test(text) && !/^(y|n|yes|no|on|off|true|false|null)$/i.test(text) ? text : JSON.stringify(text);
}

const list = (words: string[]) => `[${words.map(word).join(", ")}]`;
const mapping = (pairs: [string, string | number | boolean][]) => `{ ${pairs.map(([key, value]) => `${word(key)}: ${typeof value === "string" ? word(value) : value}`).join(", ")} }`;

// What works a group: people, or sessions of an agent or runs of a script, so
// many at once.
type Works = { kind: "people" } | { kind: "agent" | "script"; limit: number };

// A group the line declares, and the stages it works.
interface Declared {
  name: string;
  works: Works;
  stages: string[];
}

// What the sandbox's runners are, in the line's words.
const RUNNERS: Record<string, "people" | "agent" | "script"> = { manual: "people", herdr: "agent", exec: "script" };

const role = (group: string) => `roles/${group}.md`;
const program = (group: string) => `scripts/${group}.sh`;
const file = (stage: string) => `flows/${FLOW}/${stage}.md`;

// "the stage lint", "the stages lint and scan".
const stagesOf = (names: string[]) => `the stage${names.length === 1 ? "" : "s"} ${names.join(" and ")}`;

// "scan", "scan or lint", "scan, lint or review".
const or = (names: string[]) => (names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} or ${names.at(-1)}`);

// A stage file says what the stage is and where a bead goes from it. The file of
// a stage a person works ends with the card that puts a bead in front of them
// (yardr docs flows, "The ask template"), or the bead reaches no one's Decide.
// The stage a bead comes in at has no card, as the starter line's has none.
function stageFile(stage: string, kind: Works["kind"], first: boolean, outcomes: [string, string][], manual: string[]): string {
  const works = first && kind === "people" ? "A bead comes in here and waits for a person to move it on." : { people: "A person works a bead here.", agent: "An agent works a bead here.", script: "A script works a bead here." }[kind];
  const lines = [`# ${stage}`, "", `${works} This file is a placeholder the signalbox sandbox wrote. Say what the stage is for and what must be true before a bead leaves it.`, ""];
  if (outcomes.length > 0) {
    lines.push("Outcomes:", "", ...outcomes.map(([name, to]) => `- \`${name}\`: the bead goes to ${to}.`), "");
  }
  if (manual.length > 0) lines.push(`${outcomes.length > 0 ? "A person may also move" : "A person moves"} the bead to ${or(manual)}.`, "");
  if (kind === "people" && !first) {
    lines.push("## Ask", "kind: moves", "question: Where should this bead go next?", "context:", "- The bead waits for a person; what it needs is in its notes.", "");
  }
  return lines.join("\n").replace(/\n+$/, "\n");
}

const roleFile = (group: Declared) =>
  [
    `# ${group.name}`,
    "",
    `You work one bead at a time in ${stagesOf(group.stages)} of the flow ${FLOW}.`,
    "",
    "This role is a placeholder the signalbox sandbox wrote. Replace it with what the agent is to do here: what to read, what to change and what must be true before the bead leaves the stage.",
    "",
    "The stage file says how the stage ends. Report it with `yardr bead done <bead>`, and add `--outcome <name>` for an outcome other than done.",
    "",
  ].join("\n");

const scriptFile = (group: Declared) => ["#!/bin/sh", `# The work of ${stagesOf(group.stages)} goes here. The yard runs this script for a bead that stands in it.`, "# This file is a placeholder the signalbox sandbox wrote.", "exit 0", ""].join("\n");

// The line for the description's one depot: pack.yaml, a stage file for each
// stage but the one that ends the track, a role for each group of agents and a
// script for each group of scripts.
//
// A stage with no group is worked by `waiting`, a group of people. A stage a
// person works leaves by a manual move to each stage it leads to. A stage an
// agent or a script works leaves by `done`, to the first stage it leads to, and
// by each way back it was given, under that way's name. A stage it leads to that
// no outcome names is a manual move too. So is the stage of a way back named
// `done`: the stage already has a `done`, and a key twice is no line.
export function lineOf(description: Description): Record<string, string> {
  const [depot, ...more] = description.depots;
  if (depot === undefined || more.length > 0) throw new Error(`A line is made of one depot's track, and this yard has ${description.depots.length} depots`);
  const track = (description.flows[depot] ?? []).find((f) => f.name === FLOW);
  if (track === undefined) throw new Error(`${depot} has no flow named ${FLOW}`);
  const groups = new Map(description.groups.map((g): [string, Group] => [g.name, g]));

  // The groups the stages use, in the order they first use them.
  const declared = new Map<string, Declared>();
  const declare = (name: string, works: Works, stage: string) => {
    const have = declared.get(name) ?? { name, works, stages: [] };
    have.stages.push(stage);
    declared.set(name, have);
  };

  const files: Record<string, string> = {};
  const stages: string[] = [];
  track.stages.forEach((s, at) => {
    const name = word(s.stage);
    if (s.terminal === true) {
      stages.push(`      ${name}: ${mapping([["end", true]])}`);
      return;
    }
    const next = s.next ?? [];
    if (next.length === 0) throw new Error(`${s.stage} leads nowhere, and a line's stage leads on`);

    let group = WAITING;
    let works: Works = { kind: "people" };
    if (s.group) {
      const found = groups.get(s.group);
      if (found === undefined) throw new Error(`${s.stage} is worked by ${s.group}, which the yard does not have`);
      const kind = RUNNERS[found.runner];
      if (kind === undefined) throw new Error(`${s.group} runs by ${found.runner}, and a line has people, agents and scripts`);
      group = found.name;
      works = kind === "people" ? { kind } : { kind, limit: found.limit };
    }
    declare(group, works, s.stage);

    // The outcomes the stage reports, and the moves a person makes by hand.
    const outcomes: [string, string][] = [];
    if (works.kind !== "people") {
      outcomes.push(["done", next[0]!]);
      for (const [outcome, to] of Object.entries(s.outcomes ?? {})) if (outcome !== "done") outcomes.push([outcome, to]);
    }
    const covered = new Set(outcomes.map(([, to]) => to));
    const manual = next.filter((to) => !covered.has(to));

    const parts = [`group: ${word(group)}`, `file: ${word(file(s.stage))}`];
    if (outcomes.length > 0) parts.push(`outcomes: ${mapping(outcomes)}`);
    if (manual.length > 0) parts.push(`manual: ${list(manual)}`);
    stages.push(`      ${name}: { ${parts.join(", ")} }`);
    files[file(s.stage)] = stageFile(s.stage, works.kind, at === 0, outcomes, manual);
  });

  const lines = [
    "# The track a visitor built in the signalbox sandbox, as a line. Its stage files, roles and scripts are placeholders.",
    `name: ${NAME}`,
    "kind: git",
    "",
    "flows:",
    `  ${FLOW}:`,
    "    stages:",
    ...stages,
    "",
    "groups:",
    ...[...declared.values()].map(({ name, works }) => {
      const how = works.kind === "people" ? mapping([["people", true]]) : mapping([works.kind === "agent" ? ["agent", role(name)] : ["run", program(name)], ["limit", works.limit]]);
      return `  ${word(name)}: ${how}`;
    }),
  ];
  const out: Record<string, string> = { "pack.yaml": `${lines.join("\n")}\n`, ...files };
  for (const g of declared.values()) {
    if (g.works.kind === "agent") out[role(g.name)] = roleFile(g);
    if (g.works.kind === "script") out[program(g.name)] = scriptFile(g);
  }
  return out;
}
