# Look

The ground and the labels are the drawings' own (see [The
drawings](#the-drawings)): yardr's dusk greys by night, and by day the paper
tones signalbox made from them. A ground with nothing behind it, the depots
as beds a step off it (lighter by night, darker by day) with a faint grid on
each, a track as a grey ribbon, thin labels in the drawings' ink on pills,
one sun and one soft shadow. On that stand the kit's own models, in the
texture the packs paint them from: their iron, white, glass and dark as they
came. What rolls keeps the kit's colours too, but the steam locomotive. On a
building, where a pack had painted a face in a colour, one of Catppuccin's
accents (https://github.com/catppuccin/palette) goes instead, and on the
steam locomotive footplate's navy and brass.

What a colour of the kit's is, is one rule (`COLOUR` in `src/kit.ts`): the
saturation of the texture where the face lies on it, over 0.45. The packs'
texture is swatches, and they lie well apart on that: white, the irons, the
darks, the pale glass and the creams are 0.38 at most, and the reds, oranges,
yellow, green, blues, purple and pink 0.48 at least. So do the browns of
wood and brick: no saturation parts them from a blue. A test reads both
textures and names the swatches on each side.

A building has its kind's two accents. The lightest of the colours the pack
gave it goes in the first, its walls', and any colour of another hue in the
second, its roof's. The pack's buildings are iron and white with a little
yellow, so that is a trim: the row of doors in a station's front in teal, a
works' doors and the bands of its chimneys in lavender, a hut's door in
yellow and an office's in sky, and the bush that stands by each of those two
in peach and in sapphire. A silo has no colour but its band, which is
its provider's. The scene's own buildings, which are boxes, are their accents
all over: a signal box, the telegraph's poles, a peer's board. The colour
says nothing: a hut is a hut's in every depot.

| building | walls | roof |
| --- | --- | --- |
| a people's station | teal | green |
| a builders' hut | yellow | peach |
| a reviewers' office | sky | sapphire |
| a works | lavender | mauve |
| a signal box | rosewater | flamingo |
| a silo | pink | pink |
| the telegraph's poles | yellow | yellow |
| a peer's board | sapphire | sapphire |

A wagon is the kit's, in the colours the pack painted it: a blue, a green or
a red container, a tank with red ends, a load of logs, by the bead's id, so a
bead keeps its wagon. A train's locomotive is the pack's steam engine in the
colours of footplate's icon, a navy tank engine with brass fittings, so the
map and the app's icon are one family: navy (`0x1f4f95`) where the pack had
painted it green, the boiler barrel, the cab and the tanks, and brass
(`0xe8b355`) where red and yellow, the beams, the running board and the
wheels (`engine` and `steam` in `src/palette.ts`), the same by day and by
night. Brass is read from the icon where the light is on it; navy is the
icon's own, lifted for the dark map, where the icon's reads as nearly black.
The model has no headlamp to light. A shunter
is the pack's yellow diesel as it came, and a peer's line is
worked by the locomotive too: its goods ride behind one, in the two kinds
the pack left iron all over, the box van and the coal wagon. Beside every
track a quieter return line is laid as rail beside the main line, the same
gauge in lower contrast sleepers and rails from the headshunt's points to
the buffer, so a shunter running round a wagon is on rail; where a siding's
points cross it the rails only lie over each other. The points are S-curves
of swept rails, with single sleepers, each turned to the curve's tangent: a
siding's from the main line into its stub, the headshunt's from the single
track, where the shunter is parked, out to the return line. A sleeper is
one box, on a straight as on a curve. On a placed track a platform that works
more than one bead at once has bays, a straight for each beside the rail, away
from the slab and a step of the grid apart, up to four: each leaves the rail by
the same S as the points, before the platform, and rejoins it by its mirror
after, the turnouts nested so that none crosses another, and a count of "+2 bays"
says how many more it could work. It is 0.15 thick and 0.475 from the
next along the track, as near as a stretch's length allows, and it wears the
track's tone, or the return line's. Nobody can tell by the sleepers where a
straight ends and a curve begins. A straight's rails are the same slate as a
curve's. The paint says
nothing of the bead:
its type is read from its label and its card, not from its wagon. Red and
maroon are no building's: red is a fault's and a stop lamp's.

What means something is put on the kit's paint, and a test measures how far
each is from every colour of every wagon, fresh, dull and rusted, in the sun
and in the shade (`test/scene.test.ts`, the distance in Oklab, where 0.1 is
told at a glance):

| on | clear lamp | amber lamp | stop lamp / fault red | flag | chocks |
| --- | --- | --- | --- | --- | --- |
| the blue container | 0.39 | 0.33 | 0.11 | 0.05 | 0.18 |
| the green container | 0.18 | 0.21 | 0.29 | 0.26 | 0.21 |
| the red container | 0.44 | 0.24 | 0.02 | 0.01 | 0.11 |
| the tank | 0.44 | 0.24 | 0.02 | 0.01 | 0.11 |
| the logs | 0.31 | 0.11 | 0.09 | 0.08 | 0.05 |
| the locomotive | 0.23 | 0.04 | 0.13 | 0.09 | 0.07 |

The clear lamp is a brighter green (`0x55f744`) so it reads even on the kit's
green container. The amber of a wait lies on the roof and
reads on all of them: a locomotive's brass alone is near it, and that lies
low, on the beams and the wheels, while its roof is navy and iron (0.48 from
the navy). The kit's red is a fault's red (the blue container has
it too, at its darkest), and its logs are near the chocks' orange: by colour
alone a red lamp and a flag are not told from a red container. They stand on
a post over the roof, and chocks lie on the rail, so what they are seen
against is the ground, the platform and the track, and the iron of frame and
wheels: there each is 0.13 or more, by day and by night. The weather tints the whole wagon, the kit's texture
with it: dull is 0.14 or more from fresh on every colour and iron (0.09 on
the darks of a frame, which have little to lose), and rust
goes on from dull on the blue, the green and the iron (0.08 to 0.13), while
on the kit's red and on the logs rust is their own hue (0.03 to 0.05) and
the iron beside them says it. Moss is 0.16 or more from the rust it lies on.

The people are the kit's own, in its texture as it came; a hard hat is ours,
hi-vis yellow for a builder and white for a reviewer.

`src/palette.ts` is the one place that names a colour of the picture, the
labels' ink and pill too. Its tones are the greys of the ground, the track
and the platforms, one set by day and one by night. The ground, the depots'
beds and the labels are the drawings' greys, written there as numbers beside
the names `src/chrome.css` gives them, and `test/dusk.test.ts` holds the two
together. The grid on the beds is the drawings' too, white at 0.022 by night
and black at 0.035 by day, as `--grid` has it: `gridTone` keeps the numbers,
`Grid` in `src/scene.ts` draws them, and the same test holds them. By night
the other tones are neutral greys, as light as they were when the night was
blue, so each keeps its place among the others. Its accents are Latte's by
day and Mocha's by night under the same names, so what is mauve is mauve in
both. A lamp, a fault and the weather are the same in both, and so is the
kit's texture, a wagon's colours with it: it is lit as the people are and
not recoloured. Night is the same picture on the drawings' dusk with the
labels turned round. The page takes it when the reader's system is dark;
Night on the bar says otherwise, and the browser
remembers that until it is what the system says anyway. The camera looks down
at an angle and is orthographic, as it was: nothing grows smaller with
distance, so the yard reads as a map. Far out, under 14 pixels to a unit
of ground (`FAR` in `src/view.ts`), the page hides the buildings' signs and the
towers' small print, and in a window 599px wide or less, a phone's, it hides
every label but the depots' names and a tower that is out, which says whose,
until you zoom in.

A browser that refuses or drops the picture gets a light one (`src/canvas.ts`):
no shadow, no antialiasing and one pixel to one of the page's, with the yard,
its labels, the replay and the controls as they were. `?light` on the page's
address asks for it outright, and the note then says "light picture".

The page takes it on its own at three moments, and the note says which.
Refused at the start, it asks once more for the light one ("the browser
refused the picture; drawing it lighter"), and only that refused too is the
note of what helps. Lost once, it waits three seconds for the browser to give
the picture back, and draws it light when it does not; lost a second time, it
draws it light at once ("the browser dropped the picture; drawing it
lighter"). After any of these the browser remembers, and the page starts
light there until `?full` is on the address.

A phone or a tablet starts light, as its browser drops the full picture: a
coarse pointer and a viewport whose shorter side is under 900 CSS px
(`handheld`), with the note "light picture on a phone: ?full asks for the
full one", and `?full` draws the full one there too.

## The drawings

`?view=plan` and `?view=graph` are not of the picture: they are drawings in
yardr's own look, as its site and footplate have it. By night they are
yardr's dusk. By day, with the bar's Night off or a system that is light,
the same names are given paper's values: the greys run the other way and
the orange, the brass and the signals are a step deeper. yardr's own pages
are dusk only, so the day is signalbox's, made from yardr's tones.
At either hour what is written stands 4.5 to 1 or more from the ground it
is written on, and `test/dusk.test.ts` holds the stylesheet to that.
`src/chrome.css` is the one place that names their colours, under the names
yardr's stylesheet gives them: the dusk greys of the ground and the rails
(`--dusk-950` to `--dusk-500`), the inks of what is written, the yard's
orange (`--yard-700` to `--yard-300`), brass, and the two signals, green and
red. The type is yardr's mono stack, IBM Plex Mono first. No face is loaded
or bundled: a reader without Plex gets the system's mono.

The picture has the drawings' head along its top and their bar along its
bottom. `src/head.ts` builds the head, and `src/chrome.css` styles it, the
note and the bar, by day and by night, for the picture and both drawings. The
head says `signalbox / yard` on the picture and `signalbox / plan` or
`signalbox / graph` on a drawing, and shows the yard in four counts on all
three. The bar is the same on all three, and the picture's also has an
Arrivals button. The picture's Night turns the head and the bar with the
scene. The 3D picture between them keeps the colours described above. The
sandbox is none of these, and its bar is its own.

The plan and the graph draw a band for each depot, one under the other,
each with only its own stages and under its depot's name in a heavier ink.
On the plan a band's stages' names are part of the drawing until it is
scrolled down; then the names of the band at the top stay at the top of the
sheet, and the plan goes under them. On the graph the hours and the clock's
time stay at the top over everything, and with them the name of the depot
whose band is scrolled.
A column is a row of round dots a step lighter than the grid, and the
pointer on a stage's name or a station brightens its name, dots and
platforms together: brighter, not orange, as orange is a bead that waits on
you. The grid behind a drawing is drawn on the drawing's own steps, so a
column, a rail or an hour stands on a line of it.
The bar's switch between the three views is held at its right end, where a
narrow page still shows it.

A rail is yardr's hollow one: a stroke of 8 with a darker stroke of 4 in it,
sleepers under the straight of it, a platform as a short bar under each
stage. Orange means a session is at work on a bead, or the bead waits on
you: a chip in that state is filled, a chip that stands in its queue is a
quiet outline. Brass is a hold, red a fault, green a signal that is clear
and a landing. A siding's bar and words turn orange while a bead waits
there, and say on whom.

What moves, moves on a spring with no overshoot (`src/spring.ts`), so a chip
that is sent on before it arrived turns from where it is: the replay runs at
up to 600x. What only changes its look does so in yardr's own times and
curve (`--dur-fast`, `--dur-med`, `--ease-out`). A reader who asked for less
motion sees every chip in its new place at once; colours still fade, and
nothing grows, slides or pulses.
