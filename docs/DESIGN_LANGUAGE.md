# Design language: Bare view

Purpose: How every 2D control in the weather app and the game looks, and the rules for adding new ones.
Status: current
Last verified: 2027-01-02

George chose Bare view on 2026-12-22 from three samples. Decisions marked (G) are George's; the rest are working choices.

## The idea

- The 3D city takes centre stage (G). Lettering and thin lines sit straight on it. There are no boxes.
- Real-time weather, bus routes and skater information are always one tap away or closer (G).
- The game is found through the city: pins, places and people on the map, and one clear "Start skating" button beside the weather. Clearly the main action, never a giant or glowing play button (G).
- The weather app and the game are one product. They share every value and part below.

## Where it lives

| File | Holds |
| --- | --- |
| `site/v3/ui/tokens.css` | Colours, type, spacing, lines and halos, as `--ui-*` properties |
| `site/v3/ui/bare.css` | The weather app: top row, list of runs, bottom bar, switches, settings, notices |
| `site/v3/city/city.css` | Pins, Drop in and the small card, seen from above |
| `site/v3/game/ui/game.css` | The on-street display, touch controls and game menus |
| `site/v3/ui/parts.js`, `parts.css` | The parts of every menu (`.pt-`): panel, row, switch, choice, slider, tabs, fold, strip |
| `site/v3/ui/mapview.js`, `mapview.css` | View and the list of runs, on San Francisco's map and every level's |
| `site/v3/icons.js` | Line icons |

`style.css` still holds the page's basic layout and the old look behind `?ui=1`.

## Colour

- Controls and lettering are white (`--ui-ink`); second lines are `--ui-soft`.
- Colour is only for data and identity: the wetness scale, a run's own colour, and the kind of place a pin marks. A button is never coloured to attract attention; the one exception is the button a controller is on (below).
- In the 3D city, the place you are being guided to and the arrows on the road share one colour, `0x5ef2ff` (`GOAL` and the arrows in `game/render/places.js`). Change them together. Light in the city is blended, not added: added light turns solid white by day.
- `--ui-warn` marks a notice, `--ui-bad` a failure or a danger while skating.
- Never put wetness colours on numbers or words. The dark reds cannot be read; show them as a line beside white lettering.
- On the street, a drift's charge is the one coloured reading, because it says when to let go.

## Type

Barlow Semi Condensed, served from `site/v3/ui/fonts/` (SIL Open Font License). Figures are tabular, so running numbers do not jump.

| Token | Size | Use |
| --- | --- | --- |
| `--ui-t1` | 13 px | Small print; nothing is smaller |
| `--ui-t2` | 15 px | Second lines, readings |
| `--ui-t3` | 17 px | Buttons, rows, pins |
| `--ui-t4` | 20 px | Titles |
| `--ui-t5` | 28 px | Clock |
| `--ui-t6` | 42 px | Temperature |
| `--ui-t7` | 64 px | Speed |

Big figures are light (400 or 500); names and buttons are 600. Use sentence case everywhere. No capitals, italics or letter spacing for effect.

## Readability over fog

This is the weak side of the style, so it has fixed rules:

1. Lettering on the city always carries `--ui-halo`; icons carry `--ui-halo-icon`.
2. The top row and bottom bar stand on shaded bands drawn by `#stage::after`. Permanent controls go inside those bands or beside the right edge, which has its own shade.
3. Anything longer than two lines goes on `--ui-panel`, and only after somebody opened it.
4. Check every new part over daytime fog and over a dark street before it ships.
5. No `backdrop-filter`: blurring a moving 3D picture costs a phone heat and frames.

## Menus: one set of parts

Every menu is made of the same parts (`ui/parts.js`) on the same panel. A page says what stands on it, never how it looks.

- **The world stays in the picture** (George, 2027-01-02: the 3D scene grounds the UI, content front and centre). A panel stands at the foot of an upright phone, at most about two thirds high, or as a column at the right of a wide screen or a phone on its side. Its shade fades out into the picture; it has no edge and no box.
- **The camera makes room** (`game/render/hero.js`): while the game is paused the camera comes round to the skater's side and drifts slowly, with the skater in the part the panel leaves free. It stands further off for a car or bus (`BIG` in `game/app.js`), and keeps clear of houses, parked cars and people. With reduced motion it stands still. On a map the camera leans aside by the width or height of the panel (`camera.setViewOffset` in `ui/mapview.js`).
- **Panel** (`.pt-panel`): a small line over the title if it says where one is, the title, what scrolls, and a foot with the one solid button. The way out stands beside the title and is the word Back, or Done where choices took effect at once. Cancel only where something is thrown away. Never a cross.
- **Row** (`row`): an icon, a name, and at the right how it stands now. The whole line is pressed. A second line only where the name does not explain itself.
- **Switch** (`toggle`): on is filled white. **Choice** (`pick`): words side by side, the chosen one white and underlined. **Slider** (`slide`): a thin line with a round handle, the value at the right of its name. **Tabs** (`tabs`): at most four.
- **Fold:** label, value, and the word Edit. What opens below the edge scrolls up into view.
- **Strip** (`strip`): three to five icons with a word under each, for what is done at once.

## The map

San Francisco and every level have one map screen: the run and its list at the top left, World and View at the right, the solid button with Modes at the lower left, weather and time at the foot.

- **View** (`ui/mapview.js`) holds everything that is switched or chosen on a map, in this order: weather or fog, street colour, time, what is on the map, More. A new switch for the map goes in there, through `parts` of `menus.js` (San Francisco) or `mapframe.js` (levels), never as another button on the map.
- **Where to start** is chosen in one kind of list (`runRows`): on the map, or in Pause under Start from. Weather and time are chosen in View and at the top of a hill. The Overworld asks for neither: it is a list of places, and a tap goes there.
- **Settings** is one page (`game/ui/settings.js`) with Game, Camera and Picture, opened from Pause and from More in View. A tab with nothing behind it in a place is left out.

## On the street

- At the upper right stand Pause, Rewind beside it and the map under it, as icons; a saved spot joins them. Walk or Get out comes under these. Without a touch screen Pause is a key, and the map takes its place.
- An offer (`.df-ask`) stands in one place: low in the middle with a keyboard, above the push swipe on an upright phone, at the right on a phone on its side. It never lies over the skater or a touch control.

## Parts

- **What folds open:** a small underlined word at the right of the row, after the value: Edit while shut, Done while open (George's choice, 2027-01-01; arrows only point somewhere). Where there is only something to read it says Show and Hide (`data-read` on the `details`). The whole row is pressed. One rule for every page, at the end of `ui/tokens.css`; a new fold is one more name there. A ▾ after a word (the run, the clock) is something else: it opens a list or a panel.
- **Solid button:** white with dark lettering, 48 px. The one main action of a screen: Start skating on the map, Resume, the first choice of a card. Never two on one screen. On the map there is one way down: what is tapped changes where the button leads, and the line under it says from where. It never opens a second set of buttons.
- **Text button:** 600 weight, with a line under it (`--ui-rule`) when it is something to do right now, such as joining a place on the street.
- **Quiet offer:** a text button one size down, 500 weight, a thinner line, at the left edge (`.df-ask.film`): filming a skater nearby. It waits while joining a place is on offer.
- **Name of a friend** (`ui/mates.js`, `.df-name-tag.mate`): the name over a player, underlined in the colour of the place you are guided to, at full strength from any distance with the metres under it. Out of the picture it stands at the left or right edge, nearest first and two at most on each side, with an arrow that turns to where they are. From 60 m on a short tap goes to them, while you roam; a swipe over a name steers as if it were not there. On the map they have a pin (`.cl-mate`) in the same colour, with an arrow at the edge when they are off it. "Regroup" (`.df-regroup`) above the right ones appears when someone is that far off. Other players' names shrink and fade.
- **An event with friends** has no screen of its own: one question before it (`.df-panel` with "With your crew", "Alone"), the line at the top for joining and for the result (`.df-done`), and the street's own button for "Start now". How the others are doing stands in the goal line, or under it when the event needs that itself.
- **Outlined button:** `--ui-ring`, only on the work pages (board workshop, skater page, editor). Elsewhere the other choices are words.
- **Buttons at the right of a map:** an icon over a word, World and View only.
- **Slider:** a thin line with a round white handle; its name and both ends in words on the same row.
- **Slider in a panel** (`slide` in `menu.showPanel`): a section of its own, a word or number at each end, and under the line what it stands at, in words ("20 cars in 5 minutes, about one every 15 seconds").
- **Tricks page** (`tricks()` in `game/ui/menu.js`, George, 2027-01-02: no tabs, one continuous scroll): headings with "x of y" at the right, small yellow capitals for a block under a shared heading. A bar with the title and "Jump to" stays on top, Practise and Back in one row at the foot. Jump to opens a short list and shuts when the press or the ring goes elsewhere. With a controller each block of cards is a section for LB and RB. The headings are `CATEGORIES` in `game/ui/lessons.js`.
- **Top of a level** (`game/open/hilltop.js`): the button of the place carries the current choice as a small second line. Its panel has the events first, one line each with an icon and at most four words (`SHORT`, `SIGN` in `game/open/street.js`), then Start from, Ride down to and Conditions folded; the one solid button is Drop in.
- **Toggle:** the switch of `ui/parts.js`; filled white when on.
- **Row:** name, second line, a 3 px data line, a figure. The chosen row's name is underlined.
- **Pin:** a word on a coloured line. Its touch area is larger than the word. Pins that would cover each other become one with a count ("Ride +2") and all their colours in its line, and tapping it lists them (`city/cluster.js`). On the street, names are set above each other and read through trees, houses and fog. A marker never disappears because another is near.
- **Ring on the road** (`.cl-ring`): where the button would put you down. One on the map, white, flat on the road. The chosen pin has the heavier line and larger lettering (`.cl-pin.on`).
- **Map of a level** (`game/open/aloft.js`, `mapframe.js`): the bar, pins and cards of San Francisco's map. Keep skating leads back to your skater. Checkpoints carry their names, parked cars the word Cars, and every road is a line in its run's colour.
- **One pause screen** (`game/ui/pause.js`, put up by `pause()` in `game/open/street.js`): San Francisco and every level, skating freely, on a run and in a vehicle, have the same screen. `pauseItems` holds all of it in one order and says where each stands: `main` (Resume, the solid button at the foot), `row` (what leads somewhere, with how it stands at the right) or `tile` (what is done at once, in the strip). What a place or moment lacks is left out, and the rest keeps its order. Going online is a switch inside Friends. The way to the Overworld is Map, then World, everywhere. Something new goes into `pauseItems`, never into a screen of its own.
- **The list of runs** (`.mv-run`): name, length and drop, its wetness line and figure where there is one. It fades out below and to the side.
- **A place on the Overworld:** one line, its name and how long and high it is. A tap goes there.
- **Panel of a desk page** (Overworld, editor): a shade that fades into the map.
- **What becomes of a build** (`overworld_builds.js`, `.bd`, only in George's level tool): over the list, the same on every page. A heading says the state, a sentence the step in words and numbers, and a row of thin lines repeats it, so nothing depends on motion. Each end names the next step and has one outlined button for it; the solid button belongs to the page below.
- **Time ruler:** ticks for all of the time, a solid line up to now.
- **Run guide:** a line on the street in the run's own colour with a dark edge, arrow heads at corners, and an arrow with the street's name beside the score. It never moves other lettering.
- **Touch control:** outlined circle with the road showing through; Drift has the heaviest line. With two sticks, both rest where their thumbs do and Push sits above the right one.
- **Thumb deck:** the bottom 20% of the screen while riding your own skater, marked by one thin arc. A ring sits under the thumb, and a filled ball shows the skater's weight, trailing it on a thin line; the ball opens to an outline while the wheels slide and gets a heavy rim in a tuck, with the word Tuck or Brake just above the arc. At both sides, above the arc, the sole of a shoe slides down under the word Push to show the swipe that pushes. It goes away after a few pushes and comes back when the skater has nearly stopped. Lines get a wider dark line under them, not a filter, because they move every frame. Nothing else goes in this area while riding.

- **The large message** (`game/ui/message.js`, `.df-say`): the one thing the street says without being asked, and the only part for it (George, 2026-12-28: "just share one UI"). Two short lines on a soft shade that fades out to both sides, about an eighth of the screen, under the score and above the skater. Off the road of a level (after 3 seconds), stuck in a vehicle, and for 3 seconds what to do as you get into one. A warning goes the moment it is no longer so; the driving hint obeys the Hints switch. Never a touch target. A new warning is one entry in that file.
- **Way out** (`.df-feet`): an icon and a word at the right, under Pause, in the place where Walk stands on foot: Get out of what you drive, Get off a bus you ride on. Getting out ends the round and its points count.
- **Menu buttons:** one or two words with an icon in front (`MENU_ICONS` in `icons.js`), never a sentence (George, 2026-12-28: "I prefer short verbiage"). The same word means the same everywhere: Reset puts you back on the street, Restart begins again, Get out leaves a vehicle, Quit an event on your board.
- **Result line** (`.df-done`): how it went, for 12 seconds. A › after the title: tap it for everything there is to say, with Resume and Again.
- **Clocks:** whole seconds when they count down or in a bus; hundredths only where the time is the score.
- **Your name:** on the skater page, and while you are online also a button on Pause beside Online, which opens it on a screen of its own. Someone who rides online without one is told once a visit, in the line at the top.
- **Skater page** (beta, `game/open/wardrobe.js`, `.df-ward`): a picture on one side, and what can be changed on the other, under three tabs: Look, Board, Skater. The picture shows only what the tab is about: on Look you, off your board; on Board the board alone, hovering, near the truck or bushings you work on; on Skater you, riding. The setting you touch there picks the moves it shows in, and the line under the title names them ("Arms: carving"). A finger on the picture turns it; with reduced motion the board keeps still. Moves and views are two tables at the top of `game/open/studio.js`; a new setting needs an entry in `SHOWS`. Height is his body height, 4'10" to 6'6": the finished skeleton is scaled (`game/render/tall.js`) while the board and the road keep their size, and the ride does not change. Upright, the choices take the lower half; sideways and on a computer, the right side. Look begins with your name, as others see it online. A row is a name with its choices under it: words in outlined boxes, colours as round patches of 48 px with a ring round the chosen one, or a slider with a word at each end. The rows stand in groups under headings: on Look head, clothes, gloves and pads; on Board the boards and their colours; on Skater the body (height, weight, strength, skill, push), feet and style. On Board and Skater one quiet sentence says what a setting is, and a white one what it was measured to do. A row that means nothing now is left out, such as hair under a helmet. The arrows beside the tabs put the picture away, and the choices take the whole page, in columns where it is wide; remembered on the device. The table is `game/open/gear.js`. The one solid button is Done.
- **Clothes editor** (beta, `game/open/rack.js`, `.df-rack`; the Look tab where clothes are cloth, and the clothes playground): a bar of garments with a picture each, Outfits, Top, Bottoms, Head, Shoes and pads, stays at the top; under it only that garment, its settings under Kind and colour, Shape, Edges. He is the menu too: a tap on a part of him opens its setting, a mouse over him names the part and lights it up; touching a setting lights up what it changes for a second and brings the picture there, Outfits shows all of him. The row in hand has a quiet ground. A slider shows how the garment is cut until it is moved; As cut takes it back. Outfits: his own (name, wear, delete), Surprise me, a code to copy or paste, and ready-made ones as cards with the two colours. Light is the only mark on him, never an outline.
- **Board workshop** (beta, `game/open/bench.js`, `.df-bench`; the Board tab): your saved boards, New board, ready-made boards. Your weight is on the Skater tab, beside your height. New board asks for the shape of the deck and puts it on the bench: the board itself in 3D, open at Deck with the wheelbase first (George, 2026-12-29: he was sent to the trucks before he could choose it). While a board is on the bench, its parts take the place of the page's tabs, so that there is one row of tabs, not two alike: a bar from edge to edge, Deck, Trucks, Bushings, Wheels, Ride, each with its picture and how it stands now, the open one white. Each part ends with a button to the next. Over the foot of the picture stand four small drawings of what the board does, whatever part is open: Turn (always the same slow turn), Lean, Slide, Wobble; solid is now, dashed is before you began, and "was" stands there only where the difference is one a rider would notice. A tap opens Ride, which has them large and lets you try the turn with a lean, a speed, the weight on your front foot and where you stand. Each drawing keeps to one view: Turn, Slide and Wobble from above, Lean from the front, where wheels are blocks and not circles (George, 2026-12-29). The turn is worked out by the ride's own board (`game/skater/turning.js`), the other three are ridden in the background (`open/tryout.js`, the rides of the gear test in `open/rides.js`); the lines are in `open/drawings.js`. One sum stands at the top of the part it belongs to: axle to axle, how much the front steers, how firmly the bushings hold you. A number is a slider with minus and plus for one step, but your weight is typed and has no upper end (George, 2026-12-29). **Simple first, all of it one tap further** (George, 2027-01-01: "retain the depth just make it not right in your face first thing"): a part opens with the part itself and the two or three numbers changed most; everything else is under Fine tuning, in groups, and whoever opens that finds it open on every part and next time. The part itself is a card with its name, tapped open a shelf: Yours, then Ready-made. Save truck (deck, bushings, wheels) keeps the one that is on under a name of his own, for any board; the same name again replaces it, and the button then says Replace; × asks once more. What a part is, and the ready-made ones: `game/open/parts.js`; a real product would be one more line in its `READY`. The name of a setting with a small i opens what there is to say about it: a quiet line says what it is, and a white one what it does to the ride, once that was measured (`game/open/effects.js`); no effect is written that nobody measured. A setting that is drawn but that the ride doesn't know yet (`soon` in the tables of `skater/workshop.js`) says "Not in the ride yet" there (where you stand counts in the drawn turn and says that the game does not know it); take `soon` away once the simulation uses it, and the gear test then asks for its measurement. The groups are `MORE` in `bench.js`, each with a line that says how it stands, and a group stays as he left it. Weights under the deck (George, 2026-12-29) are a list of up to four, each with how heavy, how far behind the front truck's closest bolts, and how low; what the three mean is said under the first only. There is no choice of mounting holes: the wheelbase goes in steps of an eighth of an inch (George, 2026-12-29). Length and wheelbase are separate (George, 2026-12-30): length makes nose and tail longer and leaves the trucks where they are, and each slider ends where the other leaves no room (`deckFields` in `skater/workshop.js`). Rocker or camber and the micro drop have groups of their own, each with how deep, how long and where; the picture draws the curve beside the rail, and the drop with your feet in it; there is no flat drawing (George, 2026-12-29: "as 3-D as possible"). In the picture a tap on a part takes it in hand, a finger turns it, two zoom. The setting that was touched last is shown on the board: the view goes to where it is seen best, unless the picture was turned by hand, and a white line with its number lies along it; the wheel in the way turns to glass. Bushings come off the kingpin. On Ride the board rolls round its circle, with both axles' lines to the middle and the old circle dashed; when the wheels let go there is no circle. The three shapes of New board float there too. Save board is the solid button there. A board that would throw you says so in one line, and may be built all the same. The trucks are reverse kingpin ones: seen from the side, the line they turn about runs from the axle up through the bushings to the pivot, which sits in the baseplate at the end toward the nose or tail. Where each part sits comes from `skater/truck_points.js` and nowhere else; a test holds its axle to the one that is ridden.
- **Swipe path:** a lesson drawn where the thumb should go, at real size (`game/ui/lessons.js`). White 3 px line over a dark 9 px one, an open ring where the thumb starts, an arrow head at the end, and a filled ball that runs along it as fast as the thumb should, then rests. The only word is the trick's name. It pales while a thumb is there, turns heavy for a moment on a hit, and stands still with reduced motion. White only.
- **Going back in time** (`game/ui/rewind.js`, `.df-time-back`): a bar over the buttons chooses the moment, long ago at the left and now at the right, with an arrow at each end for a tenth of a second (George, 2027-01-01: easier to use; before, the way itself was the only scrubber). Copies of you stand along your way, blended and never added light, from the color of now to that of long ago (`tintOf` in `game/render/echoes.js`); these are the only colors, and the seconds carry the one of the chosen moment. A finger on the road moves the picture, two zoom and turn it; Whole path shows all of it from above and then says Back to you. On the screen only the bar, the seconds, Whole path, Cancel, Save spot (beta) and one solid button, Skate from here. A saved spot puts a flag to the left of the arrow; there is none without a spot.
- **Clip screen:** the clip fills the screen (`game/ui/clip.js`). It is for looking, so a finger on the picture turns the camera around the skater, two zoom, and a tap takes all controls away and brings them back; the skater stands in the middle of what the controls leave free, in the video in the middle of the picture. The time bar is the one of going back in time (`game/ui/timebar.js`): here the stretch that goes into the video is the heavy part of the line, its two upright handles stand outside the knob. Over it Play, the time, and Camera as an underlined word where the other screen has Whole path. View picks Film, Third person or Orbit; choices are a row of toggles, the rest are sliders with their value at the end. One solid button: Make video, then Share. A phone on its side has the bar and the button in one row.

Everything that can be tapped is at least 44 px high, or has a target that size around it.

## Lines of choices

- **No line with a single leftover** (George, 2027-01-01: "having just one item on a new line looks bad for vertical spacing inside the game UI"). Choices that wrap first try to stand in one line, a little closer together; if they don't fit, the lines share them out (3 + 2, not 4 + 1), and cards in columns end in a line of three. A main button may have the first line to itself, and a last button may take a whole line.
- `game/ui/rows.js` does this by measuring: `keepRows(root)` for a page or panel that draws itself again. The skater page, the riding menus, the map's settings, the card on the map, the Overworld's panel and the split screen page have it. Buttons with words that cannot be shared out evenly fill their lines from edge to edge instead (`FILL`). A new kind of list that wraps is one more name in its `WRAPS` or `CARDS`. Look at it at 320, 375, 390 and 430 px.
- **A choice never costs him his place** (George, same day: "It should save my place"). What he pressed stays where it was on the screen while the page is drawn again, also when lines above it change. Only going to another page or part starts at the top.

## With a controller

One navigation for every page: `site/v3/ui/padnav.js`. A menu calls `padNav(window).layer({ el, zones, back })` and gets all of this; no menu reads a gamepad itself.

- What one is on is filled with `--ui-at`, a yellow nothing else has (George, 2027-01-01: a white frame looked too much like a button's own outline). Sliders and text fields get a thick frame of it instead, and so does what the keyboard's focus is on. What is switched on or chosen has a dark line along its foot while one is on it, and its own white look otherwise. The D-pad and the left stick move it by where things stand on the screen, first within the section, then to the next one. A presses, B goes back, the right stick reads on.
- LB and RB jump from section to section (`zones`) and come back to where one was in it. On a page with tabs they turn the tabs, and LT and RT jump.
- Over a map the left stick moves the map, the right one turns it, the triggers zoom, and A takes what is under the mark in the middle. The D-pad, LB or RB lead to the buttons around it, B back to the map.
- A bar that sticks to the foot of a panel comes after everything that scrolls under it, wherever the panel is scrolled to. A panel begins at what was asked for: at a parked car, at where to drive.
- X and Y are for the one or two things done most on that page, never the only way to them.
- The line at the lower right names what works here. It goes away when the mouse is really moved, and so does the ring.
- Steam can send a controller's presses a second time, as mouse and keys (the right pad of a Steam Controller moves the pointer). While a controller is in use, and 0.4 s after, mouse and keys are taken for that echo and dropped (`noEcho` in `game/ui/pad.js`; on the split screen's own page only beside a press, for somebody may be at the keys), and the pointer is hidden. Call `noEcho(window)` before adding listeners of your own.
- While one rides, D-pad up leads to what stands on the screen.
- What can be pressed is a `button`, a link or an input, or is named in the layer's `items`: a `div` with a click handler is out of reach. Text fields and lists get letters and choices of their own.

## Adding something

1. Look for a part above that already does the job.
2. Use `--ui-*` values; do not write new colours, sizes or shadows.
3. Put it where its kind already is. The bottom bar is for weather and time, the right side for what the map shows, the top for which run.
4. If it needs a new part, add the part here in the same pull request.
