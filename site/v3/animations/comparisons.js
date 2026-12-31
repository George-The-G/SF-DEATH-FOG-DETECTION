/* What the Compare tab of the animations playground offers ready made. Data only: put a line here to show George something, nothing else has to be written. The first one opens with the page.
     id, name      for the list. One setting from low to high needs no entry: the list has every setting by itself
     ask           the question he should answer, while it is open. Take it out when he has answered
     look          what to look at, one or two sentences
     ride, road    what he does and on what (RIDES and ROADS in compare.js); mph, lb, shape: how fast, his weight, the board everyone starts from
     watch         the number that matters (MEASURES), if not the one the ride usually shows
     wide, every, up, hold, steep   finer: the thumb, the slide and the hill (RIDES)
     keep          every slide begins at the same speed, so that slides in a row can be compared
     sides         up to four: { name, set, worn, shape, lb, tune, old }; worn: what is gone of all four wheels in mm, { in, out, flat }, described in compare.js. `old` is beta's code, on the start board unless it has a `set` too
   Try one first: node tools/play/compare.mjs run <id>. An entry whose settings or numbers this checkout doesn't have is left out, so one for a branch that isn't merged does no harm. */
const OLD = { name: 'Old', old: true };
export const COMPARISONS = [
  { id: 'camber', name: 'Camber: pop out of carves', ask: 'Does the cambered board pop you out of the turns enough?', look: 'All four decks are equally flexy. Watch his hips as one carve ends and the next begins: with camber he comes up highest, with rocker hardly at all. Old is a cambered deck before this change.', ride: 'carves', watch: 'rise', wide: 80,
    sides: [{ name: 'Camber', set: { 'deck.flex': 35, 'deck.rocker': -12 } }, { name: 'Flat', set: { 'deck.flex': 35 } }, { name: 'Rocker', set: { 'deck.flex': 35, 'deck.rocker': 10 } }, { name: 'Old', old: true, set: { 'deck.flex': 35, 'deck.rocker': -12 } }] },
  { id: 'bottom', name: 'Camber: room before the deck bottoms out', ask: 'Does camber keep the deck off the road the way you know it?', look: 'A very flexy, low deck under 270 lb. The number is the least room left under the middle of the deck in the last carves: 0 is on the road. Bottomed out, the wood drags and the wheels carry less. Give it ten seconds.', ride: 'carves', watch: 'room', wide: 90, every: 2.2, steep: 0.08, lb: 270, shape: 'none',
    sides: [['Camber', -12], ['Flat', 0], ['Rocker', 10]].map(([name, mm]) => ({ name, set: { 'deck.flex': 60, 'deck.flush': 8, 'deck.micro': 8, 'deck.footF': 4, 'deck.footR': 4, 'deck.rocker': mm } })) },
  { id: 'lips', name: 'Wheel lips, from the model', look: 'The same slides on the same wheels with other lips. Round, thin and thick ride nearly alike now, because simulated whole wheels do. Before, square lips slowed him clearly more. Tap All numbers.', ride: 'slides', watch: 'brake', lb: 200, shape: 'single', steep: 0.08, keep: true,
    sides: [{ name: 'Round', set: { 'wheels.lip': 'round' } }, { name: 'Thin square', set: { 'wheels.lip': 'thin_square' } }, { name: 'Square', set: { 'wheels.lip': 'square' } }, { name: 'Square, before', set: { 'wheels.lip': 'square' }, old: true }] },
  { id: 'core', name: 'Wheels: close to the core', ask: 'Do the last few mm of urethane feel icy enough?', look: 'The same slides from 25 mph. The less urethane is left, the less a slide slows him and the wider he goes. With 5 mm left it slows him a fifth less, with 2 mm not half as much.', ride: 'slides', watch: 'brake', lb: 200, shape: 'single', steep: 0.08, keep: true,
    sides: [{ name: 'New', set: { 'wheels.lip': 'round' } }, ...[[5, '5 mm left'], [2, '2 mm left'], [-3, 'Cored']].map(([mm, name]) => ({ name, set: { 'wheels.lip': 'round' }, worn: { in: 19 - mm, out: 19 - mm, grit: 0.22 } }))] },
  { id: 'worn', name: 'Wheels: new, lippy, flat spotted, cored', ask: 'Do lippy, flat spotted and cored wheels ride the way they should?', look: 'Slides from 25 mph. Lippy wheels slow him about as much as new ones. Flat spotted ones stop turning and get flatter. Cored ones hardly slow him.', ride: 'slides', watch: 'brake', lb: 200, shape: 'single', steep: 0.08, keep: true,
    sides: [{ name: 'New', set: { 'wheels.lip': 'round' } }, { name: 'Lippy', set: { 'wheels.lip': 'round' }, worn: { in: 11, out: 11 } }, { name: 'Flat spotted', set: { 'wheels.lip': 'round' }, worn: { in: 3, out: 3, flat: 2.5 } }, { name: 'Cored', set: { 'wheels.lip': 'round' }, worn: { in: 22, out: 22 } }] },
  { id: 'warm', name: 'Wheels: fresh, worn in and warm', look: 'Five slides in a row, each from 25 mph. New skin grabs more at first and is gone after about four. Then tap All numbers: the last slide slows everyone less than the first did, as the wheels get warm. The old wheels hardly change.', ride: 'slides', watch: 'warm', lb: 200, shape: 'single', steep: 0.08, keep: true,
    sides: [{ name: 'Stone ground', set: { 'wheels.skin': 'stone' } }, { name: 'New skin', set: { 'wheels.skin': 'mold' } }, { name: 'Low rebound', set: { 'wheels.reb': 50 } }, OLD] },
  { id: 'flex', name: 'Deck flex: stiff or flexy', look: 'Watch his hips as he comes out of each carve: on the flexy board he should rise more. On Straight and Bad pavement you see what flex costs.', ride: 'carves', watch: 'rise',
    sides: [{ name: 'Stiff board', set: { 'deck.flex': 0 } }, { name: 'Flexy board', set: { 'deck.flex': 40 } }, OLD] },
  { id: 'shoulders', name: 'Shoulders in a carve', ask: 'Should he hold his shoulders squarer to the road?', look: 'Look at the line from shoulder to shoulder: before, it tips over with the board.', ride: 'carves', watch: 'tilt', mph: 22, lb: 180, shape: 'none', wide: 70, every: 3.6, steep: 0.035,
    sides: [{ name: 'Before', tune: { 'pose.STYLE.square': 0 } }, { name: 'Squarer', tune: { 'pose.STYLE.square': 1 } }] },
  { id: 'bracing', name: 'Bracing before the wheels grip', look: 'As a slide ends he sinks and tenses his legs just before the wheels hold again. Easiest to see slowed down.', ride: 'slides', watch: 'legs', mph: 27, lb: 180, shape: 'none', hold: 550, steep: 0.09, pace: 0.5,
    sides: [{ name: 'No bracing', tune: { 'slide_sense.BRACE.on': false } }, { name: 'Bracing' }] },
  { id: 'wheels', name: 'Wheels on bad pavement', look: 'Watch his knees and the graph: hard, small wheels pass every bump on to him.', ride: 'straight', road: 'bad', lb: 180, shape: 'single',
    sides: [{ name: 'Big and soft', set: { 'wheels.dia': 80, 'wheels.duro': 75 } }, { name: 'Small and hard', set: { 'wheels.dia': 60, 'wheels.duro': 90 } }, OLD] },
  { id: 'wobble', name: 'Speed wobble by rear truck', look: 'Everyone gets the same small knock every four seconds. See whose board calms down.', ride: 'fast',
    sides: [{ name: 'Rear 12\u00b0 less', set: { 'truck.angle.rear': '-12' } }, { name: 'Rear 8\u00b0 more', set: { 'truck.angle.rear': '+8' } }, OLD] },
];
