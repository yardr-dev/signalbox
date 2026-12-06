# Where things are

- `scripts/snapshot.sh` writes `public/snapshot/yard.json` and `events.json`
  beside it from the yard's web view (`npm run snapshot`, with `YARDR_WEB=` to name a
  view that is not at `http://127.0.0.1:8791`: it runs no command of yardr's
  either, so `yardr web serve` has to run; a yard with JWT mode on is read at its
  local-read listener, `YARDR_WEB=http://127.0.0.1:8793`, whose address
  `yardr status` prints), and `quota.json` beside them from `aiquokka --json`
  (`AIQUOKKA=`): the silos' levels. Without `aiquokka` there is no
  `quota.json`, and one from an earlier snapshot is removed. `public/snapshot/`
  is your own yard: it is not tracked, the page plays it before the demo,
  and no release archive holds it. Of an event the file keeps its number,
  time, kind and bead, and a few names from its data; a session is an alias,
  and a close says only whether it was a landing.
- `scripts/demo.mjs` writes the demo (`npm run demo`): `public/yard.json`,
  `events.json`, `layout.json` and `quota.json`, a made-up yard and one day
  of it. They are committed: the page plays them when no yard is behind it,
  with "Demo" on the bar, and the tests read them as their fixture. Nothing
  of a real yard is in them, and none belongs there. The script plays the
  description in `src/demo.ts` with the alias a snapshot gives a session
  (`scripts/yard.mjs`), writes what comes out, and keeps the author's guard:
  no event of the day within a minute of the snapshot. A test holds the
  committed files to what the script writes. The tests name the demo's
  depots, groups and some of its beads, so a change to the description may
  need them brought along.
- `src/demo.ts` holds the demo's yard, described, as one value
  (`DESCRIPTION`: its depots, flows, groups and routes, and each bead with
  the stages it passes on the day), and `play(description, alias)`, which
  plays the day. From the description a small yard is played: sessions take
  the places their group has, wait when there is none, and leave after their
  minutes, whoever they are (a step of a person's group that has none leaves
  at its time), and every step is logged as yardr logs it. The lists and the
  log that come out pass through `src/project.ts` as a real snapshot's do,
  and the layout is made from slot 0: what `play` returns is the four files
  of a snapshot. The day ends with the snapshot: an event that would come
  after it is left out. The same description gives the same day, to the
  byte. Node runs the file as it is, with only its types stripped, so it has
  no enum or parameter property and no import of node's, and the sandbox
  page plays it in the browser, naming a session with `pageAlias`. `START`
  is the yard the sandbox opens on, a value of its own that has nothing of
  the demo in it: one depot, one flow, one track of two platforms, `new` and
  `merged`, no group, crew or peer, and sixteen beads that come in a few
  minutes apart and go straight through, so there are wagons moving from the
  first second and nothing else is drawn.
- `src/edit.ts`, pure, is what a visitor to the sandbox does to that
  description. `addStage` puts a stage between two neighbouring platforms of
  a track: the stage after the first leads on to it instead of the second,
  and it leads to the second. It has a group of its own, `<depot>-<name>`, run
  by an agent, a person or a script, at most two at once, and the route to
  it; and each bead that went from the first to the second goes by it, and
  stands there four minutes. It refuses, with a reason the page shows, a
  name that is not a stage's, one the depot has already for a stage or a
  group, and two platforms that are not neighbours on the track or between
  which no bead goes. `removeStage` takes one off again: each stage that led
  to it leads on to what it led to, with no repeats and none leading to
  itself, its steps are gone from every plan, a step that names it as the way
  on names what it led to first, and its group goes with the routes to the
  group. `renameStage` calls a stage something else: the stage, each next that
  names it, and each step that stands at it or names it as the way on. Its
  group follows: it takes the new name in the list, in the stage and in each
  route to it, so the building's sign says the new name and the old name is
  free for a stage added next. The route to the stage follows it, or the
  platform would lose its building. Both change only a stage that `addStage`
  put on a track, which is one whose group is the `<depot>-<stage>` it gave.
  Any other stage came with the yard, and its group may be shared with other
  stages and depots, so both refuse it, as they refuse the two ends of the
  track, the stage where it begins and the terminal one. `renameStage` refuses
  a name as `addStage` does, for the stage and for its group. `addLink` gives a
  stage that was added a way back: an outcome, named as a session ends with
  it, that sends a bead to a stage before it on the track, as a review's
  `changes` sends work back to `new`. The stage's `outcomes` map, which a
  stage of the description may have beside its next, gets `outcome: to`, and
  its next gets `to`. Of the beads whose plan passes the stage, those with
  `chance(id + stage)` under a third go back once: their step at the stage
  names the outcome and `to` as the way on, and the steps from `to` up to the
  stage again follow it with the minutes halved, odd ones up, before the rest
  of the plan. The wagon's run back (on the return line, on a track in a row)
  is the picture, and nothing else is drawn. A bead goes back at most once at a stage, so a second
  outcome of a stage takes beads that the outcome's name picks from those the
  first did not take. It refuses the track's two ends and a stage that came
  with the yard, a `to` that does not stand before the stage on the main line,
  an outcome name that is not a stage's kind of name, and an outcome the stage
  has. `removeLink` takes one off, plans included: the copy that followed each
  step that named the outcome goes with it, so that `addLink` and `removeLink`
  of one link give the description back to the byte. `removeStage` takes a
  stage's links first, its own and those that go to it, and `renameStage`
  renames them: a stage keeps its own, and a way back to it goes to its new
  name. `setLimit` sets how many beads an agent stage works at once, from 1
  to 8: its group's limit, which the day plays by (no more sessions of the
  group at once) and a placed track's platform shows as bays. It changes only
  an agent stage that `addStage` put on a track, and refuses the others, a
  stage of people or of a script, which keeps the two it was given, and a
  number that is not a whole one from 1 to 8. `earlier`, `linksOf` and
  `limitOf` are what the card asks: the stages a stage can send wagons back
  to, the ways back it has, and the limit of an agent stage. `between` says
  which two platforms of a track a place on the ground is between, from the
  layout's platform positions: near the track's centre line, between the
  middles of the two, a siding left out. On a placed track (`Track.path`)
  the platforms are in the order the path runs through them, not the order
  of x, which a loop reverses: a gap is shown in the middle, by length, of
  the join between two, and `between` finds one within `REACH` of the join.
  `added` lists the platforms between a track's ends, the ones a visitor may
  rename or take off, and `platformAt` says which platform a place on the
  ground is on: over its slab, which is no part of the track between
  platforms. `pressed` says which mark a press on the page is on, a gap's
  plus or a platform's: a square of 48 CSS px round the mark, whatever the
  zoom, and the nearer middle where two squares meet. `placeAt` says whether
  a platform can stand with its rail's middle at a spot, for the platform a
  visitor drags: no other platform's slab within a unit of its own, and none
  over its bays or its slab over another's, the pieces can join it to the
  platform before it and the one after, and its piece, which is as long as
  its bays make it, its bays, those joins and, for the first platform, its
  headshunt stay on its board, in from its left edge and below its head, for
  a board grows right and down only. A join may cross another track or pass under a platform.
  `placeDrag` is what a drag asks: the spots to set for a platform dragged to
  a spot, its own and those of the platforms after it on its track, or none
  where the pieces cannot serve it. Where `placeAt` accepts the spot it is the
  one; where not, the platform is pushed right to where its piece begins as
  far past the previous exit as `need` says for the offset across, and the
  platforms after it with it, all by as much as the next entry needs, so that
  the joins between them stay as they were. The previous platform never moves.
  The platforms after it are laid from where they stood when the drag began
  (its `from`), not from the layout of the step before, so that a finger that
  goes back has them back. `placeNear` looks outward from a spot, in rings of
  one step of the grid up to 40, for the first spot `placeAt` accepts: where
  a stage added to a placed track stands. `row` puts the platforms of every track level in a row,
  each piece beginning where the one before it ends, as long as its bays make
  it: the spots a page gives `layout` as `placed` until its visitor moves a
  platform by hand. `middleOf` is a platform's rail middle.
- `src/line.ts`, pure, makes the track a visitor built into a yardr line, as
  `yardr docs lines` describes one. `lineOf(description)` reads the
  description's one depot and its flow `default`, and returns a map of paths to
  text for a line named `sandbox`, of `kind: git`. Its `pack.yaml` lists the
  stages, each with the group that works it and a stage file. No group works
  the stage a bead comes in at, so the line gives it `waiting`, a group of
  people. A stage a person works leaves by a manual move to each stage it
  leads to. A stage an agent or a script works reports `done`, to the first
  stage it leads to, and each way back the visitor gave it under the name they
  chose. A stage it leads to that no outcome names is a manual move. So is the
  stage a way back named `done` leads to, because a key twice is no line. The
  stage that ends the track is `{ end: true }` with no file, which yardr
  refuses there. A group is `people: true`, `agent: roles/<group>.md` or
  `run: scripts/<group>.sh`, the last two with the limit the sandbox gave it.
  The stage files, roles and scripts are placeholders for a person to fill, a
  few lines each. The file of a stage a person works ends with the `## Ask`
  that puts a bead in front of its people, and a script is `#!/bin/sh`, a
  comment and `exit 0`. A name YAML would read as a boolean is quoted. The
  file is `pack.yaml`, the name yardr reads. `lineOf` refuses, with a reason, a
  yard that is not one depot with a flow `default`, and a stage whose group
  the yard lacks.
- `src/tar.ts`, pure, packs such a map as a ustar archive, which a browser
  cannot make itself. Each file has a 512-byte header, mode 0644, or 0755 when
  the file begins `#!`. A path over 100 bytes is split at a slash into the
  prefix and the name, and a path no header holds is refused. Two empty blocks
  end the archive. The time in the headers is an argument, so the same files
  and time give the same bytes. It writes no entries for directories, because
  tar makes them as it unpacks.
- `scripts/yard.mjs` asks the view, and runs `aiquokka`, for the snapshot and
  the serve script alike, and `src/project.ts` cuts what they answer down to what the
  page reads: the one place that decides which fields are passed on.
- `scripts/serve.mjs` serves `dist/` and the routes a page follows a
  yard by (`npm run live`). It keeps nothing but the slots it has given and
  the quota's last answer. The slots are the yard's own, in a file in its
  home: `$YARDR_HOME/signalbox/layout.json` (`~/.yardr/signalbox/layout.json`
  without `YARDR_HOME`; `--layout <file>` names another, as a yard needs
  whose view `YARDR_WEB` names and whose home `YARDR_HOME` does not: the view
  does not say where its yard's home is). It is written at the
  first snapshot of a yard, laid out from slot 0, and added to when the yard
  grows. A flow's stages are seated again when that flow changes. The
  `layout.json` beside the built page is not read by the script.
  Delete the yard's file, with the script stopped, to have it laid out afresh.
- `scripts/release.sh` builds a release (`npm run release -- v1.2.3`, the
  tag): it writes the version into `package.json` and the lockfile, runs
  what the gate runs, and packs `dist/`, the serve script, what that imports
  (`scripts/yard.mjs`, `src/layout.ts`, `src/pieces.ts`, `src/project.ts`,
  `src/yard.ts`), the README, `INSTALL.md`, `LICENSE` and `NOTICE` under
  `signalbox/` into `release/signalbox_<version>.tar.gz`, with a
  `checksums.txt` beside it. The list is one line of the script, and a test
  fails when the serve script imports a file that is not on it. It needs the
  Node the archive needs, 22.6 or later (`engines`).
- `layout.json` beside a `yard.json` is the layout's memory for it: the
  slot of every depot, flow, stage, peer and provider's silo drawn so far. The
  snapshot script writes it when it is missing and brings it up to date
  otherwise (`scripts/slots.mjs`): a depot, a flow, a peer and a tower keep
  their slot, and a flow's stages are seated again when the flow changes.
  The static page and the tests only read it.
  Delete it to have that yard laid out afresh. The demo's is written with
  the demo, from slot 0.
- `src/yard.ts`: the shape of the snapshot, and of `quota.json`. A stage may
  have `outcomes`, the ways back a visitor to the sandbox gives it: only a
  description has them, for `src/project.ts` keeps of a stage the fields it names.
- `src/layout.ts`: from the structure to positions, one pure function. A
  flow's stages stand in the order a bead travels them, its terminal stage
  last. A depot, a flow, a peer and a tower with a slot in `layout.json` keep
  it, so a yard that grows or is listed in another order keeps what it had
  where it was. A flow's stages keep theirs only while that order is the one
  remembered; when the stages or the transitions change, they are seated
  again and the track closes up. The mapping from yard to railway is
  decided here, down to where a platform's name stands (`nameAt`), which the
  scene draws it at and the sandbox page finds a press on it by. On a placed
  track a platform says where its piece begins and ends (`piece`), and a stage
  that a crew works, whose group the stage names, has a bay for each unit of
  the group's limit, up to four (`Platform.bays`, the front of each, where a
  wagon being worked stands; `Track.bays`, their rails). A bead stands in the
  bay it holds (`Bead.bay`, which only the replay sets: a snapshot's beads
  have none), so one that leaves moves no other; the rest, a session at work
  ahead of one that only stands, take the bays no one holds, lowest first,
  then the two places behind the first, on the rail; a count of bays says
  how many more the limit allows. `bayCount` is the count of bays a stage's
  limit gives, and `forSlots` the order beads take a platform's places in:
  the replay uses both, so it and the layout agree. A session's figure stands
  beside its wagon: on the slab's edge, level with it, for a wagon on the
  rail, and at the right end of a wagon in a bay, on the bay's track, the end
  the camera sees, `STEP_X` further right for each bay behind the first, so
  that the figure of the bay in front does not stand over it. A figure in a
  bay faces its wagon, which lies straight to its left along the track:
  `looks` is the wagon's middle, and one that sat there has its back to it.
  One on the rail has no `looks`: it looks up the page at its wagon, and sits
  with its back to it.
- `src/pieces.ts`: the track pieces on a grid of 1.5, pure, with no three.js:
  a straight under each platform, and quarter turns of one radius, 4.5. The
  rule says which offsets between two platforms they can join: level (a
  straight), under two turns across and ahead by twice as much as across (a
  shift: one S-curve, `curve`, a step across for two along at the least),
  two turns or more across and two ahead (an S), four across and not ahead
  (a loop), and no other. `need` says how far ahead of an exit an entry to its
  right has to lie for a join at an offset across. `layout` takes where a page has put platforms
  (`placed`, by platform key) and lays the main line of such a flow through
  them as `Track.path`, which `draw` lays as tiles and swept turns. The
  sandbox page puts them, as a visitor drags a stage; the yard page puts
  none. A flow with a siding stage is laid as it was. A platform that works
  more than one bead at once has bays: straights a step of the grid apart, the
  rail the first, each left by an S, `curve`, which is this file's and which
  `motion.ts` has as it had, and rejoined by its mirror, the turnouts of one
  scaled by the bay's number so they nest and never cross. `bays` gives
  their polylines, `half` how far its piece then reaches either side of its
  middle, 6 for one bay and 3 more for each other, and `bayed` the path of a
  placed track as a wagon in one bay has it, with the bay in the place of the
  piece.
- `src/kit.ts`: the models, behind `loadKit`, all Kenney's and CC0, each
  pack's subset with its licence in `public/kit/`: the Train Kit (rails,
  wagons, locomotives), City Kit Industrial in `city/` (the hut is
  `building-i`, the office `building-p`, the works `building-m`, the station
  `building-s`, a provider's silo `detail-tank-large`) and Mini Characters in `people/` (builders `character-male-e`
  and `character-female-f`, reviewers `character-male-a`, crew members
  `character-male-c`; the clips `idle`, `walk` and, for work,
  `interact-right`). A hard hat is two boxes on the head bone. A model that
  does not load is a box, a figure two. A works says where its chimney's
  mouth is: the middle one of `building-m`'s three, a stub on its box. A silo's band
  is a material of its own (`TINT`), cut from the faces that lie on the
  palette texture's orange, since the pack's models share the texture: the
  scene puts the provider's colour there, and on the band of a silo's box.
  A model keeps the pack's texture, and of a building the faces the pack had
  coloured are sorted out of it the same way (`accented`): the texture is
  read where the face lies on it, and a face more saturated than `COLOUR` is
  painted again, in its kind's accents, the lightest hue its walls' and
  another its roof's. The steam locomotive is sorted the same way, into its
  livery (`steam` in `src/palette.ts`): brass where the pack's lightest hue
  is, the yellow and the red of its beams and wheels, navy where its green.
  A wagon and a shunter are the pack's own, colours and all. The wagons a bead rides in (`wagon`) are the kinds the
  pack painted a colour, a peer's goods (`van`) the two it left iron; an
  image with a peer's mail rides the load of logs. A
  wagon's box, when its model does not load, is the blue of the kit's blue
  container (`0x658dd6`), a locomotive's its livery's navy
  (`0x1f4f95`): `stand` in `src/palette.ts`. The rail tile is painted
  flat (`flat`) in slate, as a curve's rails are. `unsleepered` takes the
  pack's sleepers off it, and the scene lays a straight's as it lays a
  curve's. A figure keeps the pack's texture.
  Platforms, signals and the silos' indicators are boxes in the palette's
  tones, a signal box, the telegraph's poles and a peer's board in their
  accents. The kit's diesel is a track's shunter, and its steam locomotive
  the engine of a peer's line, each way.
- `src/palette.ts`: every colour of the picture (see [Look](look.md)): the tones by day
  and by night, Catppuccin's accents by day and by night, which building
  wears which (`building`), the steam locomotive's livery (`engine`), the colours
  that mean something of their own, the drawings' grid tone for the beds
  (`gridTone`), and `paint`, the one flat material of
  each. `dress` changes day to night on the paint that is worn.
- `src/replay.ts`: the yard at a moment of the window, one pure reducer over
  the events: `state(yard, log, n)` is the open beads after the first `n`.
  The window's start is read off the window itself: a bead made in it is not
  there yet, any other stands where its first advance left.
  It keeps by works the runs open on it and how its last one ended.
  It also keeps the bay each bead holds at a platform that has bays, since
  `layout` is of one moment and a bay is a thing of the whole stay: the beads
  at the window's start take a platform's bays in the order of its places, a
  bead that arrives takes the lowest bay no one holds, else it waits on the
  rail, and the bay a bead leaves goes to the first one waiting, a session at
  work first. So the same bays are there at any clock, scrubbed either way.
  A feed's event goes through the same reducer; `outgrown` says when one
  names what the snapshot does not hold, and the page takes a new one.
  `trains` is which of some events are a train on a peer's line, and how
  many files each mail has behind it.
- `src/player.ts`: the replay's clock and speed, and, live, a window that
  grows at its end. `src/motion.ts`: the way a wagon takes between two
  places, and how long it takes (a second at most, at any speed; a peer's goods four at
1x and never under two), a figure's way between its place and its wagon, how
  long it takes at a speed of the replay, and what it does there. On a placed
  track a stop holds the track's `path`, and the way between two of its stops
  is the stretch of it between them (`stretch`, by `station`, a place's length
  along the path, and `point`, the pose at a length), forward or back; `along`
  turns a pose with the rail round a turn and never by a half circle. A wagon
  in one of a platform's bays has the bay's path, so a way between two paths
  that are the same where they run together is along the one that holds the
  other's place, and otherwise back along the first to where the two part,
  which for the bays of a platform is its entry, and on along the second.
- `src/sound.ts`: which sound an event is (`cueOf`), and the three sounds,
  made with the Web Audio API when they are asked for: no file is played.
- `src/shunt.ts`: the shunters, pure as `motion.ts` is. An engine is
  transport and no part of the yard's state. An order is the wagons that go
  together, a job the shunter's ways for it (fetch, pull, release, return),
  `Shunter` the queue of one engine. The planner checks each way of the
  shunter against the wagons that stand, and takes the return line where the
  main line would put it on one. A quieter return line is laid as rail beside
  every track, from the headshunt's points to the buffer: one track past the
  parked shunter, then the points out to it. A siding's points cross it by
  lying over it. The points are S-curves (`curve`, in `src/pieces.ts`), each
  rail swept along the bezier and run on as waypoints. Their sleepers are
  the straights' sleepers: one box, laid by `sleepers` in `src/scene.ts`,
  `SLEEPER_THICK` thick and `SLEEPER_SPACING` apart by arc length. On a placed
  track a place along it is a length of its `path` (`coord`, `moved`) and not
  x, which a loop turns back: the shunter is a coupling before its wagons
  along the rail, and there is no return line to run round them on.
- `src/scene.ts` draws a layout: `draw` what stands still, `refuel` the coal
  in the silos' indicators from a quota, `Stock` the wagons
  and figures, which it moves from one state to the next, each figure with a
  mixer of its own: one clip at a time, faded into the next. `release` gives
  back what a picture that is drawn again held on the graphics card, but for
  the geometries the picture that replaces it and the stock still have, which
  are the kit's. `Grid` is the faint grid on the depots' ground: a line along
  x and along z at every step of `GRID` (1.5) over each board, one
  `LineSegments` in the drawings' grid tone (`--grid` in `src/chrome.css`),
  a hair over the bed and under the rails. Both pages draw it, so it is one
  piece of code in one tone. It stands in the scene beside the picture and
  not in it, since `draw` makes the picture's root anew and `release` frees
  meshes only. `SlabMark` is the sandbox's frame for a platform's slab: one
  flat mesh, `PLATFORM_LENGTH` by `PLATFORM_WIDTH` outside and 0.15 wide, a
  hair over the slab's top, in the accent blue of the hour (`accentAt` in
  `src/palette.ts`) and not lit; `show(at, true)` is a refusal, in the
  chocks' orange (`fault.chock`), and the next plain `show` gives the blue
  back. The page holds it as it does `Grid`.
  `src/view.ts` is
  how a yard is looked at, for both pages: the scene with its ground, the
  light of the sky and the sun with its shadows, the camera that looks down
  at it, orthographic and turned a little off the tracks, the controls that
  pan and zoom it, the first view that holds the whole yard above the note
  and the bar, and the two numbers the page asks of the GPU. `src/main.ts` is the
  page: labels, the bead under the pointer, the card
  of the bead that was clicked, the arrivals board: the beads in
  progress and when they are expected, over the yard. Every depot's bed has
  the sandbox's grid, shown and not dragged: laid again where the yard's
  structure changed, and in the tone of the hour. Its head, note and bar
  are the drawings' (`src/head.ts`, `src/chrome.css`). The head runs along the
  top and the canvas starts under it. A narrow page wraps the head onto more
  lines, its four counts too, each count whole, so the page reads its height
  and gives it to the stylesheet as
  `--head-h`. The star card, the bead's card and the board open under the
  head. The note and the bar run along the bottom, and the first view holds
  the yard above them. On a phone or a touch screen the bar's buttons are
  48 px each way, the design system's phone rule, as the sandbox's form has
  it. Above 599 px wide the bar is one row, 53 px tall with a mouse and 66 px
  on a touch screen, that scrolls sideways where it must. At 599 px or less
  it is two rows and 114 px tall: the views (Yard, Plan, Graph) alone on the
  top row, each link 28 px tall with 48 px to tap, and the controls, which are
  the page's `#controls`, on the row below, scrolling sideways there. The
  note, the card and the board stand clear of it.
  `sandbox.html` and `src/sandbox.ts` are the sandbox page: `START` played
  in the browser and drawn as the main page draws it, looked at through the
  same view, with a bar of its own that says the yard is made up and nothing
  is saved. Above 640 px wide the bar is one row: 42 px tall with a mouse, 66 px
  on a touch screen. Only the line of the last event and the scrubber give way,
  and up to 720 px the label says only "Made up", for the whole of it does not
  fit beside the rest. At 640 px or less the bar wraps so its controls stay on
  screen. At 390 px, Play, the
  label and the speeds share the top row, with the scrubber and the clock
  below, and the line of the last event is left out. At 385 px or less the
  label moves to the second row, beside the scrubber and the clock, so the bar
  stays two rows down to 320 px. The page stands the note above the bar by the
  bar's height, at any width.
  It opens playing, unless its address asks for a shot (`src/shot.ts`):
  `?yard=<file>.json` names a yard description served beside the page, a bare
  `.json` file name of the page's own folder, which the page opens on in place
  of `START`, and `?at=HH:MM` a time of that description's day (UTC) at which
  the replay stands, paused, held between the day's first event and its last
  as a scrub is. What the address names that is not so is ignored, and a file
  that cannot be read leaves `START` and one warning in the console. An edit
  plays the day again from its start, as it does without a shot.
  `src/fixtures.ts` builds the yards a shot is for, each committed as JSON in
  `public/`, where the build copies it beside the page. `fourAtWork` is `START`
  with an agent stage `work` that works four beads at once, and one bead more,
  so that four sessions are at work on it at 09:12 UTC, which
  `?yard=shot-four-at-work.json&at=09:12` opens. `test/fixtures.test.ts` holds
  each file to its function.
  `WRITE_FIXTURES=1 npx vitest run test/fixtures.test.ts` writes them.
  `.yardr/depot.md` says how a builder shoots it. A plus stands on every gap
  of the track all the
  time, held up on a stem above the rail so that it lies over no platform or
  wagon, and the track that has had nothing added says what to do. A tap or a
  click on a plus (the press is a square of 48 px round it, tested on the
  page, so it is as easy to hit at any zoom) or on the track between two
  platforms opens a form: agent, person or script, and a name. A tap or a
  click on a platform that was added opens the same form as a stage's card,
  with its name, Rename and Remove, and the stage's ways back above its
  buttons: each it has, with Remove, then "Send back to", a choice of the stages
  before it, an outcome's name (`changes` to begin with) and Add. Enter in the
  outcome's name is that Add, not Rename. An agent stage's card has, under its
  name, "At once", a number from 1 to 8 with Set beside it, and says in
  place of its help line why a number is refused; Enter in it is that Set.
  A stage of people or of a script has no such field. A platform is pressed at its middle and at
  its name, a square of 48 px round each, and anywhere on its slab, found
  where the press meets the slab's top. A plus is tried first, so a press on a
  plus never opens a platform. A platform is tried before the track, so a
  press on a slab opens the card of one that was added, and opens nothing on
  one of the track's two ends, which have no card. A tap is one finger up
  where it went down, so a drag or a pinch opens nothing. Under 600 px wide
  the form is a sheet along the bottom edge, above the bar, and above the
  on-screen keyboard where the visual viewport says there is one. On Add the
  stage is added to the description, the day is played again, the picture is
  drawn again as the main page does for a yard that grew, and the replay
  starts from the window's start, playing; a name the edit refuses is said in
  the form. Rename and Remove do the same with their edit, at the speed the
  visitor chose; a way back given or taken off is the same, and the card
  closes after it. The track is fitted again, and where all of it would be
  smaller than a wagon can be told apart at, the view holds the platform at
  the change at that zoom instead: the new one, the renamed one, or the one
  that closed up into the place of a platform taken off. A faint grid lies
  on every board, at the step platforms snap to (`GRID`, 1.5): the `Grid`
  of `src/scene.ts`, in the drawings' grid tone as the main page's is, laid
  again where a board grew, and drawn under the rails. A press on the slab of a
  platform of the main line, not on a plus, is a drag of it once the pointer
  is past the slop, 5 px with a mouse and 10 with a finger: the controls stop
  panning, the card closes, and the platform follows the pointer in steps of
  the grid to the spots `placeDrag` gives: off its line by a shift or an S,
  with the platforms after it pushed right where the pieces need room, each
  step laid from where the drag began so that a finger that goes back has
  them back, and the platforms stay where the drag leaves them. Where the
  pieces cannot serve the spot, the platform stays at the last one it was
  given and the same `SlabMark` shows the spot under the finger, refused, in
  the chocks' orange, until the finger is at a spot that can be served; the
  mark is blue on the platform again then. A second finger does not move it. The press shows the platform it
  caught at once, with no hold, by a `SlabMark` on its slab, in the hour's
  blue: it follows the platform as it moves, and goes on release or cancel;
  a press that caught none, or a second finger, shows none. A mouse over a
  slab that a press would take, one that was added too, shows the open hand
  (`grab`), and the closed one (`grabbing`) while it moves; over a plus, the
  track between two platforms or the name of a platform that was added it
  shows the pointer. Every platform of the track is
  put where the page starts, on the grid (the rows are half a unit off it, all
  alike), as the `placed` that `layout` takes, so the track is laid from
  the pieces at once and a stage that works several beads at once has its
  bays on it. Until a platform has been moved by hand the track is a `row`
  that an edit lays anew;
  each step of a drag draws the yard again, the picture it replaces giving back what it held
  (`release`), and stands the stock where the replay's clock has it, and the
  replay goes on. `placed` stays in the page: nothing is saved, and
  the line that is taken has none. A tap that does not move still opens the
  card, and a drag on empty ground still pans. An edit keeps the spots: a
  stage renamed keeps its own, one taken off drops it, and one added takes
  the first spot `placeNear` finds from the middle between its neighbours,
  or stands in its slot where there is none; one whose limit is set, and so
  whose piece changes length, keeps its spot where the pieces still serve it
  and else takes the first they do near it. Once a platform has been moved by
  hand, an edit does not fit the track to the window again, and holds the
  platform at the change only where the view is too small to read. From the first stage
  added to the track, the bar has a row under the player's with a "Take this
  line" button. The button saves `sandbox.tar`, the track as a line
  (`src/line.ts`, `src/tar.ts`), and then shows the three lines that unpack,
  check and install it: `mkdir sandbox && tar -xf sandbox.tar -C sandbox`,
  `yardr line check ./sandbox --depot <depot>` and
  `yardr line apply ./sandbox --depot <depot>`. A tap selects a line whole, for
  copying, and on a phone a line wraps. yardr checks and installs a line that
  has flows against a depot, so the visitor names theirs. Beside the button, a
  "Get yardr" link opens https://yardr.dev/#install, where yardr is installed,
  in a tab of its own: the sandbox keeps nothing, so leaving the page would lose
  the track. It shows with the row, stands in the button's line, so that it adds
  no height on a phone, and is 48 px tall on a phone or a touch screen, as the
  button is. The row belongs to the bar, so the note and the form stand above it
  by the bar's height, as they stand above the player. While the row shows, the
  bar wraps at any width. The button is the bar's own, 48 px on a phone or a
  touch screen. The row goes when the track has no stage added again. It has no
  sound, no bead card and no board, and it is day or night as the system says.
  `src/card.ts` builds the card's text, pure: from the yard's answer, or
  from the snapshot's bead alone. `src/board.ts` builds the board's rows,
  pure: what is in progress, ordered by expected arrival where the yard
  serves one, with its remark.
- `src/boot.ts` is the page's first step: without `?view=` it loads
  `src/main.ts`, the picture, as it was; `?view=plan` and `?view=graph` load
  `src/flat.ts`, a drawing's page, and none of the picture's code. What the
  address names that is no view is the picture too. The bar's Yard, Plan and
  Graph are links to the three.
- `src/source.ts` is where a page gets its yard from: the serve script's
  `api/snapshot`, else the files of a snapshot of one's own, else the demo.
  The picture and the drawings ask here, so all of them play the same yard.
- `src/head.ts` builds the head of a page: `signalbox /` and the page's name,
  a line on it, and the yard in four counts. The counts are at work, wait on
  you, stopped and standing, and a held bead counts as waiting on you. The
  picture and both drawings build their head here. `tell` counts a yard's
  beads for it with `tally` of `src/plan.ts`.
- `src/flat.ts` is the page of a drawing: the head (`src/head.ts`), the bar,
  the card, the frames, and, served by the script, the feed and a new
  snapshot when the yard outgrows the one it has. It is `src/main.ts` without
  the picture: the
  same `Player`, the same card from `src/card.ts`, the same sounds. A view
  (`View`) is told the yard (`lay`), the window's events (`log`), a state
  and how to come to it (`show`: moved to, or put there after a scrub), and
  every frame (`frame`).
- `src/plan.ts` is the plan, pure: `plan(yard, beads, width, depot?)`. Each
  depot is a band (`Band`), one under the other, as a depot never runs into
  another. A band's columns are its own depot's stages in one order
  (`stages(yard, depot)`): each flow's in the order a bead travels them, a
  stage a flow adds after the one before it there. A band is as wide as the
  page, or as its columns need where that is wider; the plan is as wide as
  its widest band. Given a depot, the plan is that depot's band alone. A
  line is a flow of a depot. A depot's first line runs to its band's last
  column, the depot's base (`landing(yard, depot)`); a flow that ends at the
  same stage runs into that line, and one that ends at another stops short
  at a buffer and says where. A siding is `layout.ts`'s
  (`isSiding`): it hangs under its line, past the stage before it, on the
  first row down that no siding before it refuses: one that covers any of
  its span, from where it leaves to where its stub or its words end
  (`WAITS_LETTER` a letter), or one in the next row up or down where the
  words of the upper would lie over the stub of the lower, for the chips
  on a stub reach up into the words above it. A held bead stands there
  (`holdStage`). A chip is a bead on its line, the
  oldest at a stage the furthest along; what has no room is a count behind
  the last. Its tone (`tone`) is held, a fault, waiting on a person, a
  session at work, or standing: people's groups are no session at work. A
  signal stands at a stage a machine works. `tally` counts the tones for
  the head, and `said` is the tip.
- `src/planview.ts` draws a plan as SVG, each band under its depot's name
  and its stages' names. Scrolled down, the strip at the sheet's top shows
  the names of the band it is over (`heldOver`, which the graph has too). A
  stage's name or a station under the pointer lights its column: the names,
  the dots and the platforms. The depots over the plan draw one alone
  (`depotButtons`, which the graph has too). Each band draws its own grid
  (`grid`): a line on every column, the gap split into the fewest equal
  steps no wider than `GRID_MAX` (`gridStep`), and every `SIDING_DROP` down
  from its first line, so every rail and siding stands on one. A siding's
  words are a group of their own, drawn after every rail of the band and
  stroked in the page's ground, so a lower siding's points that run through
  them leave the letters whole. What stands still is drawn once
  for a yard and a width; a chip is kept by its bead and rides two springs
  to where the next plan has it, so one that is sent on mid-run turns from
  where it is. A bead that lands runs out along its line and goes at the
  end, where a ring opens. After a scrub, and for a reader who asked for
  less motion, everything is put in its place.
- `src/graph.ts` is the graph of the day, pure: `graph(yard, cast, events)`
  runs `src/replay.ts`'s reducer over the window once and keeps, by bead,
  where it stood from when to when and in which tone (`Span`). The rows are
  a band for each depot, each where its beads land (its base), its own
  stages from the last to the first, and its sidings; a row's key is its
  depot's and its stage's, so two depots' "review" are two rows. A bead
  that has stood in one row since it came, and stands there at the end, is
  `still`; the still beads of a row take its last lanes, one each. A bead keeps a lane of its row while it stands there, the first
  that is free when it comes. `rule` is the step the hours are ruled in.
- `src/graphview.ts` draws a graph as SVG: every bead's line, level where
  it stood and stepping where it moved, thicker in its tone where it is not
  just standing, a dot on the top rail where it landed. The clock is a line
  down the page, the open beads' chips ride it, and what it has not reached
  lies under a veil. A drag across the graph seeks the replay; a click on a
  line opens its bead. Every band is on the same hours, under its depot's
  name. A strip held at the sheet's top carries the hours, the clock's
  plate with its time, and the name of the depot whose band is scrolled. A row
  with three or more still beads folds them into one dotted lane with a
  button that opens it. The grid is on the hour marks, split as the plan's.
  The depots over it draw one depot's band alone.
  A window that grows, on the live page, is drawn again every two seconds.
- `src/spring.ts` is the spring a chip rides: critically damped, stepped in
  120ths of a second, at rest when it is at its place.
- `src/night.ts` is day or night: what the reader's system says, until the
  bar's Night says otherwise, kept for the next visit. The picture and the
  drawings both ask it, so a choice holds across the three.
- `src/chrome.css` styles the head, the note and the bar, which the picture
  and both drawings share. It is the one place that names their colours (see
  [Look](look.md#the-drawings)). A page asks for it with `data-chrome` on the
  root, and `data-day` gives the day's values. The picture's switch and the
  drawings' both turn `data-day`. The sandbox sets neither, so its bar stays
  `src/style.css`'s. Every rule stands under `html[data-chrome]`, because the
  picture has classes of its own, such as a label's `.count`.
- `src/dusk.css` is the drawings' own stylesheet: the yard's column, the
  sheet, the plan, the graph, the chips and the card. It uses the colours
  `src/chrome.css` names.
