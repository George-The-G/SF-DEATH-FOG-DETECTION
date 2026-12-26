/* The rides to watch on index.html, as strokes of a thumb (site/v3/game/ui/hand.js): what the page draws is what makes the move. No DOM, so that the tests can ride them.
   v: mph at the start, ticks: how long to watch, slick: the wheels, grab: which hand goes for the board, HOW: what to do, step by step, as in watch.js. */
import { swirl } from '../../site/v3/game/ui/lessons.js';
const PACE = 100 / 78; // pathOf() in lessons.js gives a short stretch this much longer, for the wider reach of this thumb; taken off again here, so that the ticks below are the ticks it takes
/** One touch: [tick, x, y] from where it lands to where it lifts. x 1 is a full lean to the right, y 1 the white line, -1 the foot of the screen. */
export const touch = (...at) => ({ from: (at[0][0] * 1000) / 60, at: 'deck', path: at.map(([t, x, y], i) => { const ms = i ? ((t - at[i - 1][0]) * 1000) / 60 : 0; return [x, y, ms / PACE < 200 ? ms / PACE : ms]; }) });

/* get low, come up while sweeping out, hold it, ease off. Right is heelside for a goofy rider, left is toeside. A slide wants a quick swipe: across first, then back */
const stood = (d, low = 0.92, up = -0.35) => touch([6, 0, 0], [22, 0, low], [44, 0, low], [51, 0.95 * d, low - 0.12], [62, 1.1 * d, up], [146, 1.1 * d, up], [164, 0, up], [176, 0, 0], [196, 0, 0]);
const squat = (d, low, off = 150) => touch([6, 0, 0], [26, 0, low], [44, 0, low], [51, 1.05 * d, low], [off, 1.05 * d, low], [off + 18, 0, low], [off + 42, 0, 0], [off + 52, 0, 0]);
/* a squat slide with a hand on the board: the other thumb rests on the screen before the slide, and to: [x, y] px is where it is moved to in the slide. g: which grab the body draws, as the game reads it from that thumb */
const held = (g, d = 1, low = 0.8, to = null) => ({ v: 30, ticks: 240, slick: 0.4, grab: (t) => (t > 62 && t < 150 ? g : 0), strokes: [squat(d, low, 154), { from: 560, at: 'other', side: d, path: [[0, 0], [0, 0, 400], ...(to ? [[...to, 150]] : [])], hold: to ? 1390 : 1540 }] });
const slow = { v: 30, ticks: 230, slick: 0.4 };
/** What the slide alone is told: the hand on the board is drawn from grab, the ride knows nothing of it. */
export const alone = (i) => { if (i.btn & 128) i.btn &= 4; return i; };
const round = (turn, ticks, { v = 26, hold = 0 } = {}) => ({ v, ticks, strokes: [{ from: 200, at: 'deck', path: swirl(turn), hold }] });
export const RIDES = {
  // lean out and hold: a check, down to a stop
  check: { v: 26, ticks: 210, strokes: [touch([12, 0, 0], [28, 0, 0.7], [40, 0, 0.7], [48, 1.1, 0.7], [205, 1.1, 0.7])] },
  // one gesture for every spin: a quick swipe and round like a U is a 180, on round a full circle a 360, and three quarters of one, held there, a 270.
  hook: round(120, 170), three: round(390, 200, { v: 28 }), part: round(265, 240, { v: 28, hold: 1500 }),
  corner: { v: 29, ticks: 230, slick: 0.4, strokes: [touch([12, 0, 0], [28, 0, 0.5], [40, 0, 0.5], [47, 0.85, 0.5], [92, 0.85, 0.5], [102, 0.2, 0.5], [138, 0.82, 0.5], [212, 0.82, 0.5], [226, 0, 0.5])] },
  // leaning all the while, up and down through every height; and the tightest circle the trucks allow, slowly
  heights: { v: 17, ticks: 330, strokes: [touch([12, 0, 0], [40, 0.6, 0], [60, 0.6, -0.9], [180, 0.6, 0.95], [200, 0.6, 0.95], [320, 0.6, -0.9])] },
  tight: { v: 6, ticks: 200, strokes: [touch([12, 0, 0], [45, 1.05, 0.2], [195, 1.05, 0.2])] },
  heel: { ...slow, strokes: [stood(1)] }, toe: { ...slow, strokes: [stood(-1)] },
  // leaning on a carve until the wheels let go by themselves: he sees it coming, gets low and kicks the board out. Then a quick swipe, and a quicker kick
  kick: { ...slow, v: 28, ticks: 260, strokes: [touch([15, 0, 0], [25, 0, 0], [65, 1, 0], [95, 1, 0], [113, 0, 0], [165, 0, 0], [171, 1.05, 0], [215, 1.05, 0], [229, 0, 0], [240, 0, 0])] },
  // a long toeside, then the second half of a U: nothing catches the turn, the shoulders go round with the board
  long: { ...slow, strokes: [touch([6, 0, 0], [22, 0, 0.92], [44, 0, 0.92], [51, -0.95, 0.8], [62, -1.1, -0.35], [120, -1.1, -0.35], [130, -1.1, 0.55])] },
  // a full tuck, straight and then leaned into a turn each way
  tuck: { ...slow, v: 34, ticks: 270, strokes: [touch([18, 0, 0], [55, 0, 1], [90, 0, 1], [115, 0.52, 1], [165, 0.52, 1], [200, -0.52, 1], [262, -0.52, 1])] },
  // three turns with the height going its own way. Nothing between the ends is a stance of its own
  flow: { ...slow, v: 28, slick: 0.1, ticks: 480, strokes: [touch([4, 0, 0], [30, 0, 1], [36, 0, 1], [62, 0.73, 1], [70, 0.73, 1], [105, 0.73, -0.1], [145, -0.73, -0.25], [160, -0.73, -0.25], [210, -0.73, 1], [250, -0.73, 1], [300, -0.73, -0.25], [320, -0.73, -0.25], [360, 0.73, -0.25], [370, 0.73, -0.25], [415, 0.73, 1], [430, 0.73, 1], [455, 0, 1], [470, 0, 1])] },
  // tucked through a corner each way on grippy wheels: the glove goes down for balance and the wheels never let go
  puck: { ...slow, slick: 0.1, ticks: 300, strokes: [touch([13, 0, 0], [45, 0, 1], [60, 0, 1], [95, 0.8, 1], [150, 0.8, 1], [200, -0.8, 1], [290, -0.8, 1])] },
  squat: { ...slow, strokes: [squat(1, 0.75, 146)] }, gheel: { ...slow, ticks: 240, strokes: [squat(1, 1)] }, gtoe: { ...slow, ticks: 240, strokes: [squat(-1, 1)] },
  // squat slides with a hand on the board, numbered as GRABS in render/pose.js. Melon, stalefish and tail on the heels; Indy and nose on the toes, where the hand is on the side he leans to or reaches the road beside it
  melon: held(11), stale: held(14, 1, 0.96, [45, 0]), indy: held(10, -1, 0.8, [-45, 0]), nose: held(12, -1, 0.96, [0, 60]), tail: held(13, 1, 0.8, [0, -60]),
  // a heelside check thrown too hard: it swings past where it was wanted and is pulled back, not let round into a 180
  save: { ...slow, ticks: 215, strokes: [touch([4, 0, 0], [16, 0, 0.92], [24, 0, 0.92], [42, -0.45, 0.92], [49, -0.45, 0.92], [57, 1.1, 0.5], [66, 1.2, -0.35], [84, 1.05, -0.35], [135, 1.05, -0.35], [153, 0, -0.35], [170, 0, 0], [190, 0, 0])] },
};
/* falls out of a slide, each from asking for more than he can hold. high: he throws it standing tall, the wheels grip and there is nothing low to hold against; He totters first, as before every fall. sink: the same, but at the wobble the thumb goes forward and he has saved it. low: out of a crouch he shoots up tall in the slide, and leans on a push that is gone.
   feet: leaning to his toes he jerks the board to the other side, more than his shoes can hold. spent: one 360 after another, until he has not enough left to finish one */
const thrown = (then) => [touch([10, 0, 0], [20, 0, -0.6], [34, 0, -0.6], [40, 1.1, then < 0 ? then : 0], [50, 1.1, then], [130, 1.1, then], [148, 0, Math.min(0, then)])];
RIDES.high = { v: 26, ticks: 300, slick: 0.4, fall: 'High side', strokes: thrown(-0.6) }; RIDES.sink = { v: 26, ticks: 210, slick: 0.4, save: true, strokes: [touch([10, 0, 0], [20, 0, -0.6], [34, 0, -0.6], [40, 1.1, -0.6], [100, 1.1, -0.6], [108, 1.1, 0.7], [146, 1.1, 0.7], [164, 0, 0.7])] };
RIDES.reflex = { ...RIDES.high, ticks: 210, skill: 1, fall: undefined }; /* and once more, an expert: he feels his feet go and drops by himself */ RIDES.low = { v: 34, ticks: 340, slick: 0.4, fall: 'Low side', strokes: [touch([10, 0, 0], [28, 0, 1], [44, 0, 1], [50, 1.1, 1], [60, 1.1, 1], [66, 1.1, -0.8], [150, 1.1, -0.8])] };
RIDES.feet = { v: 26, ticks: 300, slick: 0.4, fall: 'Feet slid off', strokes: [touch([10, 0, 0], [24, 0, 0], [42, -0.8, -0.2], [50, -0.8, -0.2], [58, 1.1, -0.2], [140, 1.1, -0.2])] };
RIDES.spent = { v: 38, ticks: 500, slick: 0.4, fall: 'Out of energy', strokes: [200, 1600, 3000].map((from) => ({ from, at: 'deck', path: swirl(390), hold: 0 })) };
RIDES.ice = { ...RIDES.corner, slick: 1, ticks: 260 };

const at = (tick) => Math.round((tick * 1000) / 60), RIGHT = 'to the right, his heelside', LEFT = 'to the left, his toeside';
const slideHow = (way, low, end = 'Ease back to the middle') => [[at(6), low], [at(44), `Quick swipe ${way}`], [at(62), 'Stay out there to hold it'], [at(146), end]];
const stoodHow = (way) => [[at(6), 'Thumb forward, low'], [at(44), `Quick swipe ${way}, coming back as you go: he stands up into it`], [at(62), 'Stay out there to hold it'], [at(146), 'Ease back to the middle']];
const heldHow = (way, move) => [[at(6), 'Thumb forward, so he is low'], [560, 'Rest your other thumb anywhere on the screen'], [at(44), `Quick swipe ${way}, and stay`], [960, move || 'Keep it still'], [at(150), 'Lift the other thumb and ease back']];
export const HOW = {
  check: [[at(12), 'Thumb forward a little'], [at(40), `Quick swipe ${RIGHT}`], [at(50), 'Stay out there until he has slowed down']],
  hook: [[at(12), 'Thumb forward'], [at(32), 'Quick swipe to a side'], [at(38), 'Curve round, like drawing a U, and lift: he goes round']],
  three: [[at(12), 'Thumb forward'], [at(32), 'Quick swipe to a side'], [at(38), 'Round like a U, and keep going: a full circle is a 360']],
  part: [[at(12), 'Thumb forward'], [at(32), 'Quick swipe to a side'], [at(38), 'Round like a U and on, but stop before the circle closes'], [at(75), 'Stay there: he holds a check at 270'], [at(158), 'Lift to let it go']],
  corner: [[at(12), 'Thumb forward a little'], [at(40), 'Quick swipe to a side'], [at(92), 'Ease in until the wheels grip'], [at(110), 'Lean out again, slowly: a carve']],
  heights: [[at(12), 'Lean a little to a side, slowly'], [at(60), 'Slide your thumb forward and he sinks'], [at(200), 'Slide it back and he stands up, still leaning']],
  tight: [[at(12), 'Roll slowly, thumb all the way to a side and hold']],
  heel: stoodHow(RIGHT), toe: stoodHow(LEFT),
  kick: [[at(15), 'Lean out slowly and keep leaning until the wheels let go'], [at(95), 'Come back to the middle'], [at(160), 'Now a quick swipe: a quicker kick']],
  long: [[at(6), 'Thumb forward, low'], [at(44), `Quick swipe ${LEFT}, coming back as you go`], [at(118), 'Quickly forward again and lift: his shoulders go round with the board']],
  tuck: [[at(18), 'Thumb all the way up to the line'], [at(90), 'Stay up there and lean to a side'], [at(165), 'And over to the other side']],
  flow: [[at(4), 'Thumb up to the line'], [at(36), 'Lean out while you are up there'], [at(70), 'Come back as you lean over to the other side: he rises'], [at(160), 'And forward again: he sinks']],
  puck: [[at(13), 'Thumb all the way up to the line'], [at(60), 'Lean far out, slowly: the glove goes down'], [at(150), 'Over to the other side']],
  squat: slideHow(RIGHT, 'Thumb forward, not all the way'), gheel: slideHow(RIGHT, 'Thumb all the way up to the line'), gtoe: slideHow(LEFT, 'Thumb all the way up to the line'),
  melon: heldHow(RIGHT), stale: heldHow(RIGHT, 'Move the other thumb right'), indy: heldHow(LEFT, 'Move the other thumb left'), nose: heldHow(LEFT, 'Move the other thumb up'), tail: heldHow(RIGHT, 'Move the other thumb down'),
  save: [[at(4), 'Thumb forward, then lean to the left'], [at(47), 'Throw it hard to the right, coming back as you go'], [at(66), 'Hold it there: he pulls the board back'], [at(135), 'Ease back to the middle']],
};
HOW.high = [[at(10), 'Thumb back a little: he stands up tall'], [at(34), `Quick swipe ${RIGHT}, still standing tall`], [at(55), 'The wheels grip and push harder than he can hold: he wobbles'], [at(100), 'Nobody sinks down, so over the board he goes']];
HOW.sink = [[at(10), 'The same: he stands up tall'], [at(34), `Quick swipe ${RIGHT}, still standing tall`], [at(80), 'He wobbles'], [at(100), 'Thumb forward: he sinks down and has saved it'], [at(146), 'Ease back to the middle']];
HOW.reflex = [[at(10), 'The same slide, thumb back all the way through'], [at(34), `Quick swipe ${RIGHT}`], [at(47), 'His feet start to go: he feels it, drops and gets his hands out by himself'], [at(80), 'An expert is quick enough, so there is no wobble at all']];
HOW.low = [[at(10), 'Thumb all the way up to the line'], [at(44), `Quick swipe ${RIGHT}, and stay low`], [at(60), 'Now all the way back at once'], [at(75), 'He shoots up, leaning on a push that is gone: a wobble, and down he goes']];
HOW.feet = [[at(24), 'Lean to the left'], [at(50), 'Jerk it all the way to the right at once'], [at(60), 'The board goes, and his shoes cannot hold on: watch them slide to the edge and off']];
HOW.spent = [[200, 'A 360: swipe and draw a full circle'], [1600, 'Another at once: it takes most of what he has left'], [3000, 'And another: he cannot finish it, wobbles and falls']];
HOW.ice = HOW.corner;
