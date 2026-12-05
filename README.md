# signalbox

Watch a yardr yard as a railway. A depot is a station yard, a flow its track,
each stage a platform; a bead is a wagon that the track's shunter takes on
when it advances, a train is a row of coupled wagons, a session is a figure
who walks out of its group's hut to work on its wagon, a review is a signal,
decide and held are sidings, a peer is a line to another yard with mail
riding as goods. The picture is drawn from the yard's structure and moves on
its events, both read from the yard's web view (`yardr web serve`): its JSON
and its stream.

![The demo yard as a railway: four depots, their flows as tracks](docs/yard.png)

Built as a web page: TypeScript, Three.js, Vite, with Kenney's CC0 kits: the
Train Kit, City Kit Industrial and Mini Characters.

Developed in a yardr yard; `.yardr/` holds its flow, roles and merge gate.
[CONTRIBUTING.md](CONTRIBUTING.md) says how to file an issue or open a pull request.

## Running it

    npm ci
    npm run dev        # the page, on a local port
    npm run build      # the page as static files in dist/, for any static server
    npm run live       # the page following the yard this machine runs
    npm run check      # types
    npm test           # the tests of the layout, the replay, the motion, the shunters, the scene, the drawings, the demo, the edits to it, the line a visitor takes from it, the serve script and the release script
    npm run release -- v1.2.3   # the release archive of that tag, in release/

The page replays a day of one yard from its event log, and follows a yard as
it runs when the serve script serves it. With no yard behind it, it plays
the demo: a made-up yard, and the bar says "Demo".

The same yard has two drawings beside the picture, in yardr's own colours
and type, and the bar's Yard, Plan and Graph go from one to the other.
`?view=plan` is the yard as a plan of its tracks: a line for each flow, a
chip for each bead, a siding where a bead waits on you. `?view=graph` is its
day as a graph: time to the right, a bead's line through its stages. Both
play the same replay and follow the same yard, and ask the browser for no 3D
picture. [docs/look.md](docs/look.md#the-drawings) says how they look.

![The demo yard as a plan of its tracks: a line for each flow, a chip for each bead, a siding off each line, two beads at work](docs/plan.png)

![The demo yard's day as a graph: every bead's line through its stages, the clock at four in the afternoon](docs/graph.png)

Beside it, `sandbox.html` is a made-up yard of its own: one track of two
platforms, with wagons running through it. A plus stands on every gap of the
track, and a tap or a click on one opens a form. Say whether an agent, a person
or a script runs the new stage, and name it. The day plays again from the start
and the wagons stop at the new platform. A tap or a click on a platform you
added opens a card to rename the stage or take it off, or to send wagons back
from it: choose an earlier stage and name the outcome, and about a third of the
wagons that reach the stage take it, run back along the track and go through
the stages again. The card lists the ways back a stage has, each with Remove.
An agent stage's card also sets how many beads it works at once, one to eight,
and a new stage works two: its platform has a bay for each, up to four, a
straight beside the rail that leaves it by a turnout before the platform and
joins it again after, so a wagon that is being worked stands in a bay of its
own and keeps it while it stays at the stage, and a count says how many more
the stage could work. The day plays again
on the changed track. The two ends of the track stay as
they are. A faint grid lies on the ground. A press on a platform outlines it at
once, and a mouse over one shows an open hand; a drag moves it a step of the
grid at a time, to the places the track's straights, short S-curves and quarter
turns can reach: the track lays itself round it, the stages after it move
along where the track needs room, and a place that no piece can serve shows
an orange frame under the finger instead. A stage keeps its place when
you rename it, add one or take one off, and a drag on empty ground still pans.
Once you have added a stage, the bar has a "Take this line" button.
It saves the track as a yardr line, `sandbox.tar`, and shows the three commands
that unpack it, check it and install it (`yardr line apply`). A "Get yardr" link
beside the button opens https://yardr.dev/#install in a new tab, for a visitor
who has no yardr. It works with a finger as well as a mouse. Nothing is saved; a
reload gives the bare track back.

## Following a yard as it runs

`npm run live` builds the page and starts `scripts/serve.mjs`, which follows
the yard through its web view. [INSTALL.md](INSTALL.md) says how to install
it beside a yard and how to put it before the public.

## Replaying a day

The page replays a day of one yard from its event log. `npm run snapshot`
writes `yard.json` and the newest 2000 events in `events.json` to
`public/snapshot/`; the page opens at the window's start, paused. That
directory is your own yard and is not tracked: do not commit a snapshot.
What the repository holds in `public/` is the demo, written by
`npm run demo`. What moves and what a fault looks like are in
[docs/replay.md](docs/replay.md).

## Where things are

Three pages have the reference: [docs/look.md](docs/look.md) the colours and
the light picture, [docs/replay.md](docs/replay.md) the replay and the live
page, [docs/code.md](docs/code.md) each of these files at length.

- `scripts/snapshot.sh`: writes the snapshot from the yard's web view to `public/snapshot/` (`npm run snapshot`).
- `scripts/snapshot.mjs`: writes `yard.json`, `events.json` and `quota.json` for it.
- `scripts/slots.mjs`: writes the layout's memory beside a snapshot.
- `scripts/yard.mjs`: asks the view, and runs `aiquokka`, for the snapshot and the serve script alike.
- `scripts/serve.mjs`: serves `dist/` and the routes a page follows a yard by (`npm run live`).
- `scripts/release.sh`: builds a release (`npm run release -- v1.2.3`, the tag).
- `scripts/demo.mjs`: writes the demo, a made-up yard and its day (`npm run demo`), from `src/demo.ts`.
- `public/yard.json`, `public/events.json`, `public/quota.json`: the demo, and the tests' fixture.
- `public/layout.json`: the layout's memory for the demo.
- `public/kit/`: the models, each pack's subset with its licence.
- `src/yard.ts`: the shape of the snapshot, and of `quota.json`.
- `src/project.ts`: the one place that decides which fields are passed on.
- `src/layout.ts`: from the structure to positions, one pure function.
- `src/kit.ts`: the models, behind `loadKit`.
- `src/palette.ts`: every colour of the picture.
- `src/replay.ts`: the yard at a moment of the window, one pure reducer over the events.
- `src/player.ts`: the replay's clock and speed, and, live, a window that grows at its end.
- `src/motion.ts`: the way a wagon takes between two places, and a figure's.
- `src/pieces.ts`: the track pieces on the grid, and which offsets between two platforms they can join, pure.
- `src/shunt.ts`: the shunters, pure as `motion.ts` is.
- `src/sound.ts`: which sound an event is, and the three sounds.
- `src/scene.ts`: draws a layout, and moves the wagons and figures from one state to the next.
- `src/canvas.ts`: the canvas, and the light picture a browser gets that refuses the full one.
- `src/card.ts`: builds the text of a bead's card, pure.
- `src/board.ts`: builds the arrivals board's rows, the beads in progress and when they are expected, pure.
- `src/fault.ts`: reports the live page's faults to the script's log.
- `src/view.ts`: how a yard is looked at: the scene's sun, the camera, pan and zoom, the first view. Both pages look through it.
- `src/main.ts`: the page: labels, the card, the bar, the board.
- `src/boot.ts`: the page's first step: the picture, or the drawing `?view=` names.
- `src/source.ts`: where a page gets its yard: the serve script, a snapshot's files, or the demo.
- `src/flat.ts`: a drawing's page: the head, the bar, the card, the feed.
- `src/head.ts`: builds the head of a page for the picture and both drawings: its name, a line on it and the yard in four counts.
- `src/plan.ts`: the plan, pure: a band for each depot with its own columns, the lines, the sidings, a chip for each bead.
- `src/planview.ts`: draws a plan, and moves its chips from one to the next.
- `src/graph.ts`: the graph of the day, pure: a band of rows for each depot, and every bead's line through them.
- `src/graphview.ts`: draws a graph, the clock on it, and the drag that moves the clock.
- `src/spring.ts`: the spring a chip rides to its place.
- `src/night.ts`: day or night, as the system or the bar's switch says.
- `src/chrome.css`: the colours and type of the head, the note and the bar on all three views, yardr's own, by night and by day.
- `src/dusk.css`: the drawings' own rules, in those colours.
- `src/demo.ts`: the demo's yard, described, and the bare yard the sandbox opens on, and a day played from either; no node in it, so the sandbox plays it in the browser.
- `src/edit.ts`: adds, renames or takes off a stage of a track of such a description, and says which gap or platform a place on the ground is on, which plus or platform a press on the page is on, and where a platform can stand, pure.
- `src/line.ts`, `src/tar.ts`: make the sandbox's track into a yardr line, and pack it as a tar file for the page to give away, pure.
- `sandbox.html`, `src/sandbox.ts`: the sandbox page: a bare track, the stages a visitor adds to it, and where they put them.
- `src/shot.ts`: what the sandbox's address asks for a shot of it, `?yard=<file>.json&at=HH:MM`: a yard description served beside the page, and a time of its day to stand at, pure but for the fetch.
- `src/fixtures.ts`, `public/shot-four-at-work.json`: the yard a shot of four bays at work opens on, built in code and committed as a file that a test holds to the code, pure.
- `test/`: the tests, one file for each of these it tests.

## Licence

Source-available under the Functional Source License, FSL-1.1-ALv2
([LICENSE](LICENSE), [NOTICE](NOTICE)): use, change and run it for anything
except a competing product or service; each release becomes Apache 2.0 two
years after it was made available. The kits are Kenney's, CC0, each with
its licence in `public/kit/`.

The licence covers the code. It does not cover the names yardr and signalbox
or the ram, which are the project's marks (the FSL's Trademarks clause): a
fork takes a name and a mark of its own.
