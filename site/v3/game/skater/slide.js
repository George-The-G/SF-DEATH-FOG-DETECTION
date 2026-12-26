/* A longboard on wheels that slide, beside the game's drift (sim/drift.js, sim/swing.js). No DOM, deterministic.

   The board has its own direction and the skater's weight has another; the angle between them is the slide. Each truck pushes only across its own wheels:
     rolling      up to the grip of the wheels, so a carve holds until the thumb asks for more than that
     sliding      less than the grip, and less again the faster you go and the slidier the wheels are. Side on, all of it brakes; at a small angle most of it turns
   So a slide never turns harder than a carve at the same speed: it tightens a corner by killing speed, and fast or on slidey wheels it runs wide (ices out).
   The thumb is the push of the hips on the board, not an angle:
     held out     pushes the board round, slowly, against the wheels, until it is well across but short of square, less so out of a hard carve. There it stays: a check
     let go       the thumb lifted while it is out there (TRICK), or a U drawn from there, lets the shoulders go and the board snaps round to a 180; with a flick (BOOST with
                  it) or straight out of a wind-up, to a 360. TRICK with no lean catches it at the half turn it is in. Nothing else goes round, a hard throw neither
     in between   holds the angle it has
     eased back   brings it home
   The body leans back against the slowing board, by as much as the wheels push, and has to come up again as it stops. How far off the board that is depends on
   the hill: the flatter, the further out the thumb has to be to keep the wheels sliding, or they grip up.
     swept        a throw, once, on top. Light wheels (rising out of a crouch) take more of it and hold it back less. Nothing speeds a spin up afterwards */
import { PI, atan, atan2, sin, cos, exp, clamp, wrap } from '../core/dmath.js';
import { persistence } from '../sim/body.js';
import { geometry } from './setups.js';
import { STATE, BTN } from '../core/const.js';

const G = 9.81, SUB = 2, H = 1 / 60 / SUB, STOCK = 0.3; // STOCK: opt.trucks of the board as it comes
export const BOARD = {
  base: 0.7, front: 0.55,                 // metres between the trucks, share of the weight on the leading one
  grip: 1.12, slips: 0.14,                // sideways grip of ordinary wheels (g), and the angle (rad) at which they have all of it
  slide: 0.8, fast: 34,                  // the same once they slide, ordinary wheels at a crawl; speed (m/s) at which half of that is left
  ask: 12.4,                              // sideways m/s2 a full thumb asks for in a carve, once the wheels can be turned that sharply (see bend)
  steer: 45, tilt: [22, 10],              // degrees: the pivots of the plain board's trucks, and how far the deck leans over on the loosest bushings and on the tightest before it will go no further. Estimates: makers state no limit
  biteFrom: 0.10, biteTo: 0.30,           // slide angle (rad) up to which the wheels steer the board, and from which only the rider does
  carve: 14, home: 26,                    // how firmly rolling wheels turn the board to the carve (1/s) and back in line (1/s2)
  hold: 0.55, lean: 1.5, back: 1.5,       // thumb that just holds an angle; rad/s a full thumb pushes the board round, and brings it back
  side: 1.17, carved: 0.2, wall: 90,      // the angle a lean or a throw can reach on its own (rad), how much less out of a hard carve, and how firmly the hips stop it there (1/s2). Well short of square: square on, the wheels stop turning and wear flat
  twist: 3,                               // the most two axles turned differently may twist a sliding board (rad/s2), less than the rider's own push
  rebound: 0.13,                          // how much further out the thumb must be to hold a slide on the liveliest bushings, and less on dead ones
  quickest: 40, slowest: 10,              // how quickly the deck leans over on the loosest bushings and on the tightest (1/s)
  snapEasy: 2.6, easyAt: 75, windT: 45, round: 10.5, hookAt: 0.4, // rad/s a board is let round at by a hook that comes this many ticks into a slide: a long slow 180, the body going along, but quick enough to be round before the board stops; the ticks into a slide in which a wind-up still counts, and rad/s of a 360; the slide angle a hook needs when a slow carve broke loose by itself; the quicker it was leant into, the less
  snap: 7.5, snapUp: 0.35,                // rad/s the board is driven round at after a hook, and more for each tick the stroke lasts
  flat: 1.3, soft: 3, tail: 0.45, lift: 8, // how much further out the thumb must be per unit of grade below 8%; m/s from which the wheels ease off to a stop; s before the stop in which the body comes up; how quickly it leans (1/s)
  drag: 3.4,                              // how quickly the wheels take a spin away (1/s): a throw of r rad/s carries r / drag rad on its own
  slowly: 0.5,                            // share of the push a carve that was leant into slowly is brought round with when it lets go by itself; one swept into quickly gets more, and a little turn of its own. Otherwise nothing turns it: the kick the rider gives it is only drawn
  kick: 2.3, sweep: 1.5, wound: 6, max: 12,         // rad/s from letting the wheels go, for each whole thumb swept, and as much more for one swept from a wind-up on light wheels; the most
  light: 0.55, from: 11, keep: 0.94,      // what a full rise takes off the wheels, and how it comes and goes (as TUNE.lightFrom in rider.js)
  save: 16, saveLow: 12, room: 0.6, roomLow: 0.3, // rad/s2 a rider can swing the weight back under with, standing, and as much more in a full crouch; rad off balance that can still be saved, the same way
fastFrom: 9, fastTo: 20, gripLoss: 0.17, slipsAt: 0.25, coast: 2, // with opt.touchy, what speed (m/s) does by itself: how much of the grip is gone at the higher one, how much less thumb a carve needs to let go there, and the most times easier a sliding board may turn (see loosened)
  tall: 0.42, spring: 9, legs: 11, fall: 8.8, bed: 0.07, // with opt.weigh, the body as a weight on legs: m the hips travel from a tuck to standing; how firmly it goes where the thumb says (1/s); m/s2 legs can push it up at, and it can drop at (it falls, nothing pulls it, so the wheels never quite leave the road); s the wheels take to feel it
  pivot: 34, hinge: 0.29, scrub: 0.4,     // on the back wheels alone: how quickly the legs and shoulders get the board swinging, and stop it (rad/s2); m from its middle to that axle; m/s2 the turning wheels cost
  // with opt.body, what a person can do. No stamina: only how hard and how fast. Estimates, but for the twist and the power, which are the most that was measured in standing jumps with a turn
  twistMost: 78, watts: 242, turns: 1.3,  // Nm of twist between shoulders and board, W behind it, and kg m2 of the rider and board it has to turn
  throwMost: 14, throwLow: 6,             // as save and saveLow, for the weight thrown across: a little more than the 1 g wheels can push him with, as the board also slips across under him
  stopAt: [0.5, 1.35], stopBy: 0.45,      // rad of slide, going round the second time, between which he can still stop the board side on; how much of its turning is left as he digs in
  strong: 0.4,                            // how much of a difference in strength shows in that throw: the wheels' grip sets most of it
  behind: [0.6, 1.0],                     // rad his weight may be behind the push of a new slide before he pushes the board round less, and at which he holds it back
  follow: 1,                              // the same for carves: how far (rad) the lean asked of the deck may be ahead of the weight
  // with opt.press, his weight tilts the deck and the bushings push back. All of it is counted from the stock trucks (STOCK), where a rider standing still in his knees gets just what he asks for
  gives: 0.32, sink: 0.7,                 // how much more a half-hearted lean tilts the deck on the loosest bushings, and less on the tightest; how much of that difference a full crouch makes up. Leaning all the way tilts any deck all the way
  loaded: 0.5, loadedLess: 0.2,           // how much of the weight coming and going on the board the ankles let through to the deck, and how much less of it the tightest bushings do (more on the loosest)
  hang: 0.1, props: 0.25,                 // on the tightest bushings: rad he leans further off the board to tilt it, which they hold up; less far off it on loose ones; and how much more off balance he can be in a carve on a deck that pushes back. Loose ones take nothing away there, or he would fall coming out of a slide
  sooner: 0.05, later: 0.03, edge: 0.1, kicks: 0.15, // the thumb a carve lets go at, less on the tightest and more on the loosest; how much less of the wheels' slip it needs there, and how much harder a throw lands: weight that does not tilt the deck goes into the wheels
  first: 0.7,                             // rad: the lean of the slide that is coming, which the weight sets off for as soon as the thumb asks
  // falling out of a slide. Every tick the weight has to be somewhere (push), and getting it there against gravity and the push of the wheels takes a force. A body has only so much: what ankles, hips and arms can do. What is missing lets him tip, and a tipped body falls on by itself. See tips()
  height: 0.95, sinks: 0.3, ankles: 0.03, hips: 0.8, arms: 1.4, squats: 1.5, // m his weight stands above the board with knees half bent, and m lower in a full crouch; what he can hold against, m/s2: for each m/s2 of weight on his feet, hips, arms thrown about; how much more in a full crouch
  soaks: [0.02, 0.08], rests1: 0.15, whirls: [0.55, 0.78], // s over which his legs spread a jolt, straight and in a full crouch: this is absorbing it; share of it that counts while the wheels roll; how much less of the push he feels in a fast spin, as it comes from all sides in turn, standing and in a full crouch
  tips: [50, 12], tipRoom: 0.6, tipLow: 0.3, // 1/s2 and 1/s: how firmly he rights himself, as far as he has the force; rad past which he is off, standing, and as much more in a full crouch
  // his shoes: grip tape holds so much of the weight on the board. Asked for more they slide across it, and past its edge he is off
  soles: 1, solesRoll: 1.7, twists: 0.1, braced: 0.62, light1: 0.45, firms: 0.06, stops: 12, deckHalf: 0.12, resets: 0.15, // friction; how much more he gets rolling, where the deck leans along with him; m/s2 of it used up for each rad/s2 the board is spun by; share of the force it takes to throw his weight about that goes through his shoes; how light his feet get at the least, as they follow the board down; how soon his weight is back on them each tick, until then he floats and nothing throws him; m/s2 that ends a slip at most; m of slip that takes a foot off the edge; m/s he shuffles back by
  // no fall without a warning: this near to one he totters, arms going, and sinking down saves him. See totters()
  totterV: 1.5, brink: [1, 1], waits: [26, 42, 60], sinksBy: [[0.6, 0.3, 0.75], [0.4, 0.15, 0.5], [0.25, 0, 0.35]], steadies: [40, 24, 12], shaky: [1, 0, 0], shaken: [1.5, 5], shakes: [0.42, 0.14, 0.17, 14], leans: 0.6, // m/s, slower than this he just steps it off; how far tipped and how far off the edge of the board (1 is gone) it begins at; for a new rider, a good one (opt.skill 0.6) and an expert: ticks he can hold out; how much lower he has to get than he was when it began, and the least and the most height that is ever asked for (0 knees bent, 1 a full crouch); ticks to shake it off; how much sooner a new rider totters again after each save, at most, and s until that has worn off; rad he is tipped at first, more by the end, and to and fro, at rad/s; how much of it the body is drawn leaning, the rest is his arms and waist
  // the gut feeling before that: his feet or his balance start to go all at once, and he drops before he has thought about it. See feels()
  gutAt: 0.5, gutRise: 0.012, gutIn: [18, 9, 3], gutHelps: [0, 0.12, 0.6], gutLasts: 36, gutDraws: [0.7, 0.45], // how near to a wobble (1 is there), and how much nearer each tick, he feels it at; by skill: ticks until his body answers, and how much lower that is as good as; ticks he stays down; how much lower he is drawn, and no lower than this by it
  // energy: legs and shoulders hold only so much for quick moves. It comes back in a second or two, sooner with bent knees. With too little left the weight comes over late and a spin stops half way, side on
  costs: 0.05, half: 0.32, slowly1: 5, wound1: 0.25, rests: [0.22, 0.5], tired: 0.3, weak: 0.45, stuck: 6, // of all he has: for each rad/s he throws the board round by, for half a turn; m/s below which a spin costs more, as the wheels drag; how much a wind-up gives to a spin; back in a second on straight legs and on bent ones; what is left when he begins to weaken, and how strong he still is with nothing; rad/s his turning body is carried on with over a board that stopped half a turn short
  vMin: 2.2, air: 0.0038, roll: 0.12,
};

const fresh = () => ({
  x: 0, y: 0, z: 0, vx: 0, vz: 0, h: 0, speed: 0, psi: 0, r: 0, slide: 0, slideV: 0, fakie: false, btn: 0, was: 0, hand: 0, low: 0, light: 0, on: false, edge: false, dir: 1, snapV: 0, spent: false, lat: 0, turned: 0, holdT: 0, wt: 0, sh: 0, shV: 0, press: 0, path: 0,
  top: 0, v0: 0, h0: 0, peak: 0, held: 0, coil: 0, coilT: 0, open: 0, openT: 0, wind: 0, hook: 0, back: 0, backV: 0, push: 0, pushV: 0, astray: 0, astrayV: 0, risk: 0, turn: 0, power: 1, pop: 0, rush: 0, up: 0, upV: 0, load: 1, bears: 1, bank: 0, swing: 0, hung: 0, owed: 0, side: 1.17, tip: 0, tipV: 0, over: 0, overV: 0, fuel: 1, gave: 0, off: 0, offV: 0, jolt: 0, twist: 0, heave: 0, firm: 1, whirl: 1, pushV0: 0, turn0: 0, skid: 0, skidV: 0, strain: 0, slips: 0, totter: 0, why: 0, sinkTo: 0, sway: 1, tips0: 1, saved: 0, shaky: 0, near0: 0, gutT: 0, gut: 0,
});

/** createSlider(course, { slick }): slick 0 grippy to 1 slidy, 0.4 ordinary, as the Wheels slider in the game. */
export function createSlider(course, { slick = 0.4 } = {}) {
  const s = fresh(), KEYS = Object.keys(s), opt = { slick, board: null, trucks: 0.3, rebound: 0.5, touchy: 0, weigh: 0, body: 0, press: 0, falls: 0, skill: 0.6 }; // trucks: 0 loose to 1 tight, how hard the bushings are; rebound: 0 dead to 1 lively, how much they want back to straight, whatever their hardness; body: his strength, 1 the most measured in people, sensible from 0.5 to 2; 0 no limit at all; press: 1 when his weight tilts the deck, 0 when the thumb does
  // board: one of SETUPS, or null for the plain one, which has no trucks of its own
  let geo = null, geoOf = null; const trucks = () => { if (geoOf !== opt.board) { geoOf = opt.board; geo = geoOf ? { ...geometry(geoOf), base: geoOf.base, quick: BOARD.base / geoOf.base } : null; } return geo; };
  const place = (x, z, h, v) => { Object.assign(s, fresh()); s.x = x; s.z = z; s.h = s.psi = h; s.vx = cos(h) * v; s.vz = sin(h) * v; s.speed = v; s.y = course.y(x, z); };

  /** The sharpest the wheels can be turned, 1/m: one over the radius of the tightest circle this board rolls. A deck leant by m turns an axle by tan(o) = sin(m) tan(pivot), see setups.js. */
  const tilts = () => (BOARD.tilt[0] + (BOARD.tilt[1] - BOARD.tilt[0]) * clamp(opt.trucks, 0, 1)) * (PI / 180), bend = () => { const g = trucks(), n = (BOARD.steer * PI) / 180; return (sin(tilts()) * (g ? g.f + g.r : (2 * sin(n)) / cos(n))) / (g ? g.base : BOARD.base); };
  /** How hard the bushings are beside the stock ones: -1 the loosest, 0 stock, 1 the tightest. Always 0 without opt.press. */
  const hard = () => { const T = clamp(opt.trucks, 0, 1); return opt.press ? (T < STOCK ? T / STOCK - 1 : (T - STOCK) / (1 - STOCK)) : 0; };
  /** How much of what the bushings change is left to feel: all of it standing, little in a full crouch. */
  const upright = () => 1 - BOARD.sink * clamp(s.low, 0, 1);
  /** How far a lean of the weight (-1..1) tilts the deck, of all it can, when nothing moves up or down: more than asked on loose bushings, less on tight ones, and the lower he is the nearer to what he asked. */
  const answers = (lean) => { const g = -hard() * BOARD.gives * upright(); return lean * (1 + g * (1 - Math.abs(lean))); };
  /** How fast a lean of the thumb (-1..1) turns a rolling board, rad/s. Fast, the pull to the side is what limits it; slow, how far the trucks turn. Anything tighter is not rolling any more: a slide, or a pivot on the back wheels. */
  const turning = (curve, v) => curve * Math.min(BOARD.ask / v, bend() * v, 2.8);

  /** Sideways push of one truck, in g, for a slip angle a (rad) at speed v: climbs to the grip, then falls to what sliding wheels give. */
  function tyre(a, v) {
    const k = BOARD.grip * (1.2 - 0.5 * opt.slick) * (1 - BOARD.gripLoss * fast(v)), low = Math.min(1, 0.35 + (0.65 * v) / BOARD.soft) * (BOARD.slide * (1.3 - 0.75 * opt.slick)) / (1 + v / (BOARD.fast * (1.4 - opt.slick))), u = Math.abs(a) / BOARD.slips, top = u < 1 ? k * u : low + (k - low) / (1 + (u - 1) * (u - 1) * 4);
    return a < 0 ? -top : top;
  }

  /** The body going up and down, and what the wheels feel of it. How low it is weighs nothing extra: only speeding up and slowing down does. Rising presses the wheels into the road first and
      takes weight off them as it slows at the top; dropping takes weight off first and lands it at the bottom. Small moves of the thumb hardly move the body, so they hardly weigh. */
  function stand(asked) {
    const B = BOARD, w = B.spring, a = clamp((-asked * B.tall - s.up) * w * w - 1.5 * w * s.upV, -B.fall, B.legs); // up: height of the hips above the riding stance, m
    s.upV += a / 60; s.up += s.upV / 60; s.low = -s.up / B.tall; s.load += (1 + a / G - s.load) * (1 - exp(-1 / 60 / B.bed)); s.light = clamp((1 - s.load) * 1.6, 0, 1);
  }
  /** The rider throws the board round by dr rad/s: at once, or with opt.body as fast as a person can (see effort). */
  const shove = (dr) => { if (opt.body) s.owed = clamp(s.owed + dr, -BOARD.max, BOARD.max); else s.r += dr; };
  /** What is still owed of a throw, paid out no faster than muscles can turn him and the board. From one slide to the other the weight has to come across first: the board comes home at once, and is held back there until his weight can follow. */
  function effort() {
    const B = BOARD, d = s.owed || s.r - s.path, way = d < 0 ? -1 : 1, spin = Math.abs(s.r - s.path), most = (Math.min(B.twistMost, B.watts / Math.max(0.5, spin)) * opt.body) / B.turns;
    const lag = (atan(s.lat / (G * s.bears)) - s.push) * way, f = s.open > Math.abs(s.turned) ? 1 : clamp((B.behind[1] - lag) / (B.behind[1] - B.behind[0]), -1, 1);
    const pay = clamp(s.owed, -most * H, most * H) * Math.max(0, f); s.r += pay; s.owed -= pay; if (opt.falls) s.fuel = Math.max(0, s.fuel - (Math.abs(pay) * B.costs) / opt.body); s.owed *= 1 - B.drag * H * (f > 0 ? f : 0.1); if (Math.abs(s.owed) < 1e-3) s.owed = 0;
    if (f < 0 && (s.r - s.path) * way > 0) s.r -= way * Math.min(spin, (-f * most * H) / Math.max(1, opt.body)); // more strength is for going, not for holding back harder, or he would be the slower for it
  }
  const fast = (v) => (opt.touchy ? opt.touchy * clamp((v - BOARD.fastFrom) / (BOARD.fastTo - BOARD.fastFrom), 0, 1.2) : 0);
  /** What resists the turning of a sliding board is the wheels being dragged round, and that gets weaker in step with speed, and with the grip that is left. So the same push turns it faster, and once turning it runs on for longer. How many times easier than at fastFrom. */
  const loosened = (v) => (opt.touchy && v > BOARD.fastFrom ? 1 + opt.touchy * (Math.min(BOARD.coast, (v * tyre(1.5, BOARD.fastFrom)) / (BOARD.fastFrom * tyre(1.5, v))) - 1) : 1);

  function step(input, say = null) {
    const steer = clamp(input.steer, -127, 127) / 127, thr = clamp(input.thr, -127, 127) / 127, pushed = input.btn & ~s.btn & BTN.GRAB; s.btn = input.btn;
    const asked = input.btn & BTN.GRAB ? 0 : clamp(thr * 1.25, -1, 1);
    if (opt.weigh) stand(asked); else { const low0 = s.low; s.low += (asked - s.low) * 0.12; s.light = Math.max(s.light * BOARD.keep, clamp((Math.max(low0, 0) - Math.max(s.low, 0)) * BOARD.from, 0, 1)); }
    if (pushed && !s.on && s.speed < 7.2) { s.vx += cos(s.h) * 1.5; s.vz += sin(s.h) * 1.5; }
    s.pop *= 0.88; s.rush = Math.max(s.rush * 0.97, Math.abs(s.tipV)); if (s.on && s.holdT < 8 && !s.open) s.pop = Math.max(s.pop, clamp(0.2 + (s.rush - 2) * 0.09 + s.light * 0.3, 0.2, 1)); // the quicker the body went over, the harder the kick
    let slideBtn = (input.btn & BTN.SLIDE) !== 0; if (!slideBtn && Math.abs(steer) < 0.6) s.spent = false;
    if (s.on && s.edge && slideBtn && steer * s.dir < -0.15 && s.turned === 0 && s.open === 0) { s.on = s.edge = s.spent = false; s.coil = s.dir; } // the wind-up had let go a little: this is the throw
    if (s.on && s.edge) { if (slideBtn) s.edge = false; else slideBtn = steer * s.dir > 0.5; } // a carve that broke loose is held by leaning on it, with no swipe
    if (!s.on && !slideBtn && !s.spent && Math.abs(steer) > 0.9 - (hard() > 0 ? BOARD.sooner : BOARD.later) * hard() * upright() - BOARD.slipsAt * fast(s.speed) - (opt.weigh ? 0.7 * clamp(1 - s.load, 0, 0.6) : 0) && Math.abs(s.slide) > BOARD.slips * 0.8 * (1 - BOARD.edge * hard() * upright()) && s.slide * steer > 0 && s.speed > 5) { begin(steer < 0 ? -1 : 1); const q = clamp((s.rush - 2) / 3, 0, 1); shove(-s.dir * BOARD.kick * (trucks()?.quick ?? 1) * (1 - 0.5 * q)); s.power = BOARD.slowly + (1 - BOARD.slowly) * q; s.edge = slideBtn = true; }
    if (!s.on) s.coil = Math.abs(steer) > Math.abs(s.coil) || steer * s.coil < 0 && Math.abs(steer) > 0.3 && s.coilT++ > 12 ? (s.coilT = 0, steer) : s.coil * 0.985;
    if (!s.on && slideBtn && !s.spent && Math.abs(steer) > 0.15 && s.speed > BOARD.vMin) begin(steer < 0 ? -1 : 1);
    if (s.on && !(input.btn & BTN.TRICK) && s.open <= Math.abs(s.turned)) { const swept = steer - s.hand; shove(swept * (BOARD.sweep + BOARD.wound * Math.max(s.light, 0.25) * clamp(-s.coil * s.dir, 0, 1)) * (Math.abs(swept) > 0.05 ? 1 : 0)); s.r = clamp(s.r, -BOARD.max, BOARD.max); } // a slow lean is not a throw
    const letGo = s.on && input.btn & BTN.TRICK && (s.hook || !s.edge || Math.abs(s.slide) > BOARD.hookAt * Math.min(1, (1 - s.power) * 2.5));
    if (letGo && Math.abs(steer) < 0.3 && (s.open > Math.abs(s.turned) || (s.turned !== 0 && !s.hook))) s.open = Math.min(s.open, Math.abs(s.turned) + 1); // caught: no further than the half turn it is in, and none more if that one is done
    else if (letGo) { if (!s.hook) { s.open = Math.abs(s.turned) + (input.btn & BTN.BOOST || (s.wind > 0.5 && s.holdT < BOARD.windT && Math.abs(steer) > 0.8) ? 2 : 1); if (!s.openT) s.openT = s.holdT + 1; if (s.open > 1) s.pop = 1; } s.hook++; } else s.hook = 0; // one stroke, one half turn; two with a flick as it goes, or straight out of a wind-up unless the steer says less: a U is one
    if (s.on && slideBtn && steer * s.dir > 0.3 && s.open === 2 && s.turned === s.dir && s.slide * s.dir > BOARD.stopAt[0] && s.slide * s.dir < BOARD.stopAt[1]) { s.open = 1; s.hung = 1; s.owed = 0; s.r = s.path + (s.r - s.path) * BOARD.stopBy; } // on his way through a 360 he digs in as the board comes side on again: a 270, held like any check
    s.hand = steer; const curve = steer * (0.45 + 0.55 * Math.abs(steer));
    const psi0 = s.psi, dir0 = s.dir; for (let i = 0; i < SUB; i++) sub(curve, steer, slideBtn); effortLeft(s.dir === dir0 ? wrap(s.psi - psi0) : 0);
    // how far the body leans off the board, from square to the street: what holds it up against the wheels' push, less in the last moment before a stop
    { const a = Math.abs(sin(s.slide)), mu = s.on ? tyre(1.5, s.speed) * a : 0, want = atan(mu) * clamp(s.speed / Math.max(0.5, mu * G) / BOARD.tail, 0, 1), w = BOARD.lift; s.backV += ((want - s.back) * w * w - 2 * w * s.backV) / 60; s.back += s.backV / 60; }
    // where the weight has to be for the feet to hold it, + to the right of the nose: along the push of the wheels. A rider leans for the turn asked for before the wheels answer, and into the push of a slide as it comes
    { const v = Math.max(0.3, s.speed), hang = s.on || s.swing ? 0 : BOARD.hang * hard() * s.tip * (s.fakie ? -1 : 1), ask = (s.swing ? s.r : turning(answers(curve), v)) * v, want0 = s.on ? atan(s.lat / (G * s.bears)) * clamp(s.speed / Math.max(0.5, Math.abs(s.lat)) / BOARD.tail, 0, 1) : atan(ask / G) * (s.fakie ? -1 : 1) + hang, coming = opt.body ? clamp(Math.abs(s.owed) / BOARD.kick, 0, 1) * clamp(s.speed / 5, 0, 1) : 0, want = want0 + ((s.owed < 0 ? -1 : 1) * BOARD.first - want0) * coming, w = s.on ? 9 : 11, most = opt.body ? (BOARD.throwMost + BOARD.throwLow * clamp(s.low, 0, 1)) * (1 + BOARD.strong * (opt.body - 1)) * fresh1() : BOARD.save + BOARD.saveLow * clamp(s.low, 0, 1);
      s.pushV += clamp((want - s.push) * w * w - 2 * w * s.pushV, -most, most) / 60; s.push += s.pushV / 60; // legs and hips can only throw the weight about so hard, harder from a crouch: asked for more, the body comes late
      /* how far the weight is from where the wheels hold it up, + too far to the right. This is the rider's balance, and it belongs to the ride, not to the drawing: a fall would start here. risk: how much of what can be saved is used up, counting the speed he is falling at; past 1 no pose would save it. rider.js takes him off when it stays far past that. The falls of an ordinary slide are in tips() */
      const e = s.push - hang - atan(s.lat / (G * s.bears)) * clamp(s.speed / 3, 0, 1); s.astrayV = (e - s.astray) * 60; s.astray = e; const room = (BOARD.room + BOARD.roomLow * clamp(s.low, 0, 1)) * (1 + (s.on ? 0 : BOARD.props * Math.max(0, hard()))), on = e * s.astrayV > 0 ? Math.min(0.3, (s.astrayV * s.astrayV) / (2 * most)) : 0; s.risk += ((Math.abs(e) + on) / room - s.risk) * 0.3; }
    feels(); if (!totters(asked)) tips(); s.turn += (shoulders(steer) - s.turn) * 0.3;
    if (s.on) { s.holdT++; s.peak = Math.max(s.peak, Math.abs(s.r)); s.held += steer * s.dir > 0.75 ? 1 : 0; finish(slideBtn, say); }
  }

  /** How strong he still is, 1 until he is nearly spent. */
  const fresh1 = () => (opt.falls ? 1 - (1 - BOARD.weak) * clamp(1 - s.fuel / BOARD.tired, 0, 1) : 1);
  /** What his moves take out of him, and a spin he has not enough left for. Called once a tick, after the board has moved. */
  function effortLeft(turnedBy) {
    const B = BOARD; if (!opt.falls) return; const strong = opt.body || 1, going = s.on && s.open > Math.abs(s.turned);
    if (going && !s.gave) { s.gave = 1; if (s.holdT < B.windT) s.fuel = Math.min(1.25, s.fuel + B.wound1 * clamp(s.wind, 0, 1)); } if (!going) s.gave = 0;
    if (going) s.fuel -= (Math.max(0, turnedBy * s.dir) / PI) * (B.half / strong) * Math.max(1, B.slowly1 / Math.max(1, s.speed)); else if (s.fuel < 1) s.fuel = Math.min(1, s.fuel + (B.rests[1] + (B.rests[0] - B.rests[1]) * clamp(-0.4 - s.low, 0, 0.5) * 2) / 60); else s.fuel = Math.max(1, s.fuel - 0.01);
    if (s.fuel <= 0) { s.fuel = 0; const side = s.slide * s.dir; if (going && side > 0.5) { s.offV -= (s.lat < 0 ? -1 : 1) * B.stuck * clamp((1.75 - side + 0.6) / 1.2, 0.3, 1) * clamp(s.speed / 8, 0.6, 1.4) * (1 - 0.4 * clamp(s.low, 0, 1)); s.open = Math.abs(s.turned); s.r = s.path; } } // the board stays side on; he does not
  }
  /** Can he hold it? The ride says where his weight has to be (push); this works out what force that takes, what he has, and lets him tip by what is missing.
      over: how far he is tipped, rad: + thrown over the board, the way it slides (a high side), - down on the side he leans to, the board gone from under him (a low side). off: the same, + to the right.
      skid: how far his shoes have slid across the deck, m, + to the right. strain and slips: how much of his force and of the grip of his shoes is in use, 1 is all of it.
      It only reads the ride. Well on the way to a fall (spilt) or to the edge (skidded) he begins to totter, see below. opt.falls: 0 never, 1 as he is, more and he falls sooner. opt.skill: 0 new, 0.6 good, 1 an expert, how well he copes with a wobble. */
  function tips() {
    const B = BOARD; if (!opt.falls) return; const low = clamp(s.low + s.gut * bySkill(BOARD.gutHelps), Math.min(-1, s.low), Math.max(s.low, 0.6)), bent = clamp((low + 1) / 1.6, 0, 1), k = 1 / (1 + 60 * (B.soaks[0] + B.soaks[1] * bent)), rolling = clamp(s.speed / 3, 0, 1), rolls = !s.on && Math.abs(s.slide) < 0.35, h = B.height - B.sinks * low, spin = s.r - s.path, whirl = 1 - (B.whirls[0] + (B.whirls[1] - B.whirls[0]) * clamp(low, 0, 1)) * clamp((Math.abs(spin) - 5) / 4, 0, 1); s.whirl += (whirl - s.whirl) * (whirl < s.whirl ? 0.4 : 0.04);
    // what his body is put through: thrown about by himself, and twisted by the board
    const a = clamp((s.pushV - s.pushV0) * 60, -25, 25), al = clamp((spin - s.turn0) * 60, -90, 90); s.pushV0 = s.pushV; s.turn0 = spin; s.twist += (al - s.twist) * k; { const f = clamp(s.load / B.light1 - 0.2, 0.2, 1); s.firm += (f - s.firm) * (f < s.firm ? 0.3 : B.firms); } s.heave += (a * s.firm - s.heave) * k;
    const weight = G * s.bears * clamp(s.load, 0.2, 2), lean = s.push + s.off, going = rolling * s.whirl, need = (h * a - weight * sin(lean) + s.lat * cos(lean)) * going * s.firm * (rolls ? B.rests1 : 1); s.jolt += (need - s.jolt) * k;
    const most = ((B.ankles * weight + B.hips + B.arms * (opt.body ? 1 + B.strong * (opt.body - 1) : 1)) * (1 + B.squats * bent) * fresh1()) / (opt.falls * (1 + s.shaky)), does = clamp(s.jolt - h * (B.tips[0] * s.off + B.tips[1] * s.offV), -most, most); s.strain = Math.abs(s.jolt) / most;
    s.offV += (does - s.jolt) / h / 60; if (Math.abs(s.off) < 0.002 && Math.abs(does - s.jolt) < 0.01) s.offV *= 0.9; { const far = s.speed < 1.6 ? 0.5 : 1.3; s.off = clamp(s.off + s.offV / 60, -far, far); } if (Math.abs(s.off) < 1e-4 && Math.abs(s.offV) < 1e-3) s.off = s.offV = 0; const side = s.lat < 0 ? -1 : 1; s.over = -side * s.off; s.overV = -side * s.offV;
    // his shoes: the wheels push the board, and only friction takes him along
    const grip = (B.soles * (rolls ? B.solesRoll : 1) * G * s.bears * clamp(s.load, B.light1, 2)) / (opt.falls * (1 + s.shaky)), tw = s.twist * B.twists * going, across = (s.lat + B.braced * h * s.heave) * going, asks = Math.sqrt(across * across + tw * tw), more = asks - grip; s.slips = asks / grip;
    if (more > 0 || s.skidV > 0) s.skidV = Math.max(0, s.skidV + Math.max(more, -B.stops) / 60); if (s.skidV > 0) s.skid -= (side * s.skidV) / 60; else s.skid -= clamp(s.skid, -B.resets / 60, B.resets / 60);
  }
  /** Too much for him, but not gone yet. For as long as he can hold out (waits) he sways where he is, further over all the time; a player who sinks down in that time has saved it, whatever began it, and one who was low already saves it by himself. Otherwise he goes (gone).
      totter: ticks since it began, minus while he shakes it off, 0 when all is well. why: 1 going over the board, 2 the board going from under him, 3 out of energy, 4 his feet slipping off. sinkTo: how low the thumb has to go. saved: how often he has been. True while it runs: tips() waits. */
  const bySkill = (a, i = -1) => { const v = (n) => (i < 0 ? a[n] : a[n][i]), k = clamp(opt.skill, 0, 1); return k < 0.6 ? v(0) + (v(1) - v(0)) * (k / 0.6) : v(1) + (v(2) - v(1)) * ((k - 0.6) / 0.4); };
  function totters(asked) {
    const B = BOARD; if (s.shaky > 0) s.shaky = Math.max(0, s.shaky - B.shaken[0] / B.shaken[1] / 60); if (!opt.falls) { if (s.totter) steady(); return false; }
    if (!s.totter) {
      if (s.speed < B.totterV || Math.max(spilt() / B.brink[0], skidded() / B.brink[1]) < 1) return false;
      const feet = skidded() / B.brink[1] > spilt() / B.brink[0]; s.why = s.fuel < B.tired ? 3 : feet ? 4 : s.over > 0 ? 1 : 2; s.totter = 1; s.sway = (feet ? s.skid : s.off) < 0 ? -1 : 1; s.tips0 = s.over < 0 ? -1 : 1; s.sinkTo = clamp(s.low + bySkill(B.sinksBy, 0), bySkill(B.sinksBy, 1), bySkill(B.sinksBy, 2));
    }
    if (s.totter > 0) {
      if (asked >= s.sinkTo || s.speed < B.totterV) { s.saved++; s.shaky = Math.min(B.shaken[0], s.shaky + bySkill(B.shaky)); s.totter = -Math.round(bySkill(B.steadies)); return true; }
      const k = Math.min(1, s.totter / bySkill(B.waits)), feet = s.why === 4, far = s.sway * ((feet ? 0.4 : 1) * (B.shakes[0] + B.shakes[1] * k) + B.shakes[2] * sin((s.totter * B.shakes[3]) / 60)); s.off += (far - s.off) * 0.35; s.over = s.tips0 * Math.abs(s.off); if (feet) s.skid += (s.sway * B.deckHalf * (0.75 + 0.25 * k + 0.12 * sin((s.totter * B.shakes[3]) / 60)) - s.skid) * 0.2; s.totter++; return true;
    }
    s.off *= 0.86; s.over *= 0.86; s.skid *= 0.88; if (++s.totter === 0) steady(); return true;
  }
  const gone = () => s.totter > bySkill(BOARD.waits);
  /** gut: 0 to 1, how far he has dropped by himself, because his feet or his balance suddenly went. It makes him stronger in tips(), a good rider a lot and a new one hardly, so that the better one often never gets as far as a wobble. The ride and the height the thumb asks for are not touched. */
  function feels() {
    const B = BOARD, near = opt.falls && s.speed > B.totterV ? Math.max(spilt(), skidded()) : 0;
    if (s.gutT) s.gutT = s.gutT > bySkill(B.gutIn) + B.gutLasts ? 0 : s.gutT + 1; else if (near > B.gutAt && near - s.near0 > B.gutRise && s.totter <= 0) s.gutT = 1;
    s.near0 = near; const on = s.gutT > bySkill(B.gutIn) ? 1 : 0; s.gut += (on - s.gut) * (on ? 0.3 : 0.08); if (s.gut < 1e-3) s.gut = 0;
  }
  /** On his feet again, square on the board: after a landing, a fall or a stand. */
  function steady() { s.totter = s.over = s.overV = s.off = s.offV = s.jolt = s.twist = s.heave = s.skid = s.skidV = s.strain = s.slips = 0; s.firm = s.whirl = 1; s.pushV0 = s.pushV; s.turn0 = s.r - s.path; }
  /** How much of what he can save he is tipped by, and how far his feet are to the edge: 1 and he is off. */
  const spilt = () => Math.abs(s.over) / (BOARD.tipRoom + BOARD.tipLow * clamp(s.low, 0, 1)), skidded = () => Math.abs(s.skid) / BOARD.deckHalf;

  /** What the rider asks of the shoulders, -1..1, + to the right: they go first, stop, and hold the angle; to keep a check from going round, or to bring the board home, they turn back against it. Only drawn. */
  function shoulders(steer) {
    if (!s.on) return 0.4 * steer; const a = clamp(s.slide * s.dir / s.side, 0, 1.2), out = (s.r - s.path) * s.dir, step = (x, y, a1 = a) => { const t = clamp((a1 - x) / (y - x), 0, 1); return t * t * (3 - 2 * t); };
    if (s.open > Math.abs(s.turned)) return s.openT > BOARD.easyAt ? 0 : s.dir; if (s.turned !== 0) return -s.dir * clamp(out * 0.15, 0, 0.8); // thrown on through, then caught
    const hand = steer * s.dir, back = clamp((0.45 - hand) / 0.45, 0, 1);
    return s.dir * clamp((1 - back) * (1 - step(0.25, 0.7)) - step(0.7, 1, a + Math.max(0, out - 2.5) * 0.09) * (0.35 + clamp(out * 0.25, 0, 0.65)) - back * step(0.05, 0.4), -1, 1);
  }

  function begin(dir) {
    s.on = true; s.edge = false; s.power = 1; s.pop = 0.2; s.open = 0; s.openT = 0; s.hook = s.hung = 0; s.dir = dir; s.side = BOARD.side - BOARD.carved * clamp((s.lat / (G * s.bears)) * dir / 0.8, 0, 1); s.wind = -s.coil * dir; s.turned = 0; s.holdT = 0; s.v0 = s.speed; s.h0 = s.h; s.peak = 0; s.held = 0; s.top = 0;
    shove(dir * (trucks()?.quick ?? 1) * (1 + BOARD.kicks * hard()) * (BOARD.kick + Math.max(0, -s.coil * dir) * 2 * s.light)); // the shoulders were wound the other way
  }

  /** Nose up, the board swings about its back wheels, at s.swing rad/s (skater/rider.js says when). They still roll, and only where they point, so he goes where the board goes. */
  function swing() {
    const B = BOARD, way = s.fakie ? -1 : 1, c0 = cos(s.psi), n0 = sin(s.psi), v = s.speed; s.r += clamp(s.swing - s.r, -B.pivot * H, B.pivot * H); s.psi = wrap(s.psi + s.r * H); s.tip *= 0.9; s.tipV = 0; s.path = 0;
    const c = cos(s.psi), n = sin(s.psi), on = Math.max(0, v - B.scrub * H) * way; s.x += B.hinge * way * (c - c0); s.z += B.hinge * way * (n - n0); s.vx = c * on; s.vz = n * on; s.lat = v * s.r; go(c, n); s.h = wrap(s.psi - (s.fakie ? PI : 0)); s.slide = 0; // even as good as standing, he faces where the board does
  }

  function sub(curve, steer, held) {
    if (s.swing) { swing(); return; }
    // bushings: the deck leans over like a weight on a spring in thick rubber. Loose, it dives in at once; tight, it comes slowly and pushes back, so the same thumb turns less. Never past where it is asked to go: no wobble here
    // rebound is only the way back: lively rubber stands the deck up sooner, and in a slide the thumb has to work harder against it
    const lively = clamp(opt.rebound, 0, 1) * 2 - 1;
    if (opt.body && !s.on && curve) { // from one carve into the other: the feet do not tip the deck further over than the weight can follow
      const d = curve < 0 ? -1 : 1, x = clamp(s.push * d * (s.fakie ? -1 : 1) + BOARD.follow, 0, 1.35), v = Math.max(0.3, s.speed); curve = d * Math.min(Math.abs(curve), ((sin(x) / cos(x)) * G) / v / Math.max(1e-6, turning(1, v))); }
    { const T = clamp(opt.trucks, 0, 1), back = curve * s.tip < 0 || Math.abs(curve) < Math.abs(s.tip) ? 1 + 0.6 * lively : 1, w = (BOARD.quickest * (1 - T) * (1 - T) + BOARD.slowest * T * (2 - T)) * back, much = 1.06 - 0.2 * (opt.press ? STOCK : T) * (1 - 0.5 * Math.abs(curve));
      // with opt.press the deck goes over as far as his weight gets it against the bushings: heavy as he lands low it digs in, light as he drops or comes up tall it stands up a little. Never further than it can go
      const to = opt.press ? clamp(answers(curve) * much * (1 + BOARD.loaded * (1 - BOARD.loadedLess * hard()) * (s.load - 1)), -1.06, 1.06) : curve * much; s.tipV += ((to - s.tip) * w * w - 2 * w * s.tipV) * H; s.tip += s.tipV * H; curve = clamp(s.tip, -1, 1); }
    const g = trucks(), nose = g ? (s.fakie ? g.r : g.f) : 0, tail = g ? (s.fakie ? g.f : g.r) : 0, quick = g ? g.quick : 1, sharp = g ? 0.6 + 0.8 * (nose / (nose + tail)) : 1; // a shorter board comes round more easily; one that steers from the front answers sooner, from the back later
    const B = BOARD, v = Math.max(0.3, s.speed), ends = s.fakie ? PI : 0, off = wrap(s.psi - s.h - ends), a = Math.abs(off); // off: the slide angle, 0 rolling
    const still = s.turned === 0 || s.hung, into = steer * s.dir, weight = opt.weigh ? s.load : 1 - B.light * s.light, t = clamp((a - B.biteFrom) / (B.biteTo - B.biteFrom), 0, 1), loose = s.on ? Math.max(t * t * (3 - 2 * t), s.holdT < 14 || s.open - Math.abs(s.turned) > 0 && s.open > 1 ? 0.95 : held && still && into > 0.3 ? 0.8 : 0) : t * t * (3 - 2 * t);
    // the turn of the board: rolling wheels steer it, a sliding one is pushed round by the hips
    const far = clamp(B.hold + (0.08 + course.slope(s.x, s) * (course.at ? 1 : cos(s.h))) * B.flat, 0.35, 0.7) + B.rebound * lively; // thumb that just holds an angle on this hill
    const easier = held && s.on && still && (s.open === 0 || s.hung) ? loosened(v) : 1, goal = turning(curve, v), push = !s.on ? 0 : into > far ? ((into - far) / (1 - far)) * B.lean * easier * (1 - 0.35 * lively) * clamp((s.side - s.slide * s.dir) / 0.35, 0, 1) : ((into - far) / (1 - far)) * B.back * easier * (1 + 0.5 * lively);
    const e0 = s.slide * s.dir, going = s.on && s.open > Math.abs(s.turned); if (going) s.snapV = Math.max(s.snapV, s.open - Math.abs(s.turned) > 1 || s.snapV >= B.round ? B.round : s.openT > B.easyAt ? clamp((2.9 - Math.abs(s.slide)) * 8 / v, B.snapEasy, B.snap) : B.snap + B.snapUp * s.hook); else s.snapV = 0;
    const free = going ? s.path + s.dir * s.snapV : !still ? -clamp(off * 7, -5, 5) : held && s.on ? s.path + s.dir * push * (push > 0 ? s.power : 1) * quick * (0.75 + 0.6 * opt.slick) : -clamp(off * 7, -5, 5), keep = (B.drag / quick / easier) * weight * (1.2 - 0.5 * opt.slick);
    s.r += ((1 - loose) * ((goal - s.r) * B.carve * sharp - off * B.home * (1 - 0.9 * Math.min(1, Math.abs(curve) * 1.3))) + loose * (free - s.r) * keep) * H;
    if (s.on && !going && still && e0 > s.side - 0.12) { const over = e0 - s.side + 0.12, out = (s.r - s.path) * s.dir; s.r -= s.dir * (over * B.wall + Math.max(0, out) * 28) * H; if (e0 > 1.55 && out > 0) s.r = s.path; } // the hips stop it side on
    if (opt.body && (s.on || s.owed)) effort();
    s.psi = wrap(s.psi + s.r * H);
    // the push of each truck, square to the board
    const c = cos(s.psi), n = sin(s.psi), along = s.vx * c + s.vz * n, across = -s.vx * n + s.vz * c, spin = (s.r * (g ? g.base : B.base)) / 2, lead = s.fakie ? 1 - B.front : B.front, turnIn = goal * (1 - loose) * B.base / 2 / Math.max(1, Math.abs(along)) * Math.abs(along);
    const A = Math.abs(along) + 0.4, f = G * s.bears * weight * (lead * tyre(atan2(across + spin - turnIn, A), v) + (1 - lead) * tyre(atan2(across - spin + turnIn, A), v));
    let c1 = c, n1 = n; if (g && s.on) { // leaning back in a slide turns the axles: they push a little to one side of straight across, and not quite the same, which twists the board
      // only once the wheels slide: below that the grip climbs so steeply with the angle that a twist would throw the board from side to side. The turning of the board itself counts too, and that is what calms it
      const deck = sin(0.14 * clamp(s.tip * s.dir, 0, 1)) * s.dir * t * t * (3 - 2 * t), sf = atan(deck * nose), sr = -atan(deck * tail); s.r += clamp(((tyre(atan2(across + spin, A) - sf, v) - tyre(atan2(across - spin, A) - sr, v)) * 75 * G * s.bears * g.base * 0.25 * weight) / 0.9 * -1, -B.twist, B.twist) * H; c1 = cos(s.psi + (sf + sr) / 2); n1 = sin(s.psi + (sf + sr) / 2); }
    const most = Math.abs(across) / H, F = clamp(f, -most, most); s.lat = -F;
    const dv = -F * H; s.path = clamp((dv * (c * s.vx + n * s.vz)) / (H * v * v), -3, 3) * loose; s.vx += -n1 * dv; s.vz += c1 * dv; // path: how fast the way of travel turns. The rider turns with it, so an angle held is held against the road
    go(c, n);
  }

  /** The hill, what the wheels lose, and the way travelled. c, n: where the board points. */
  function go(c, n) {
    const B = BOARD;
    let px = 0, pz = 0; if (course.at) { // a road that also tilts to the side. What presses the board to the ground is gravity and the ground curving up under the way it goes, square to the surface; the same pull along the surface is taken by the wheels like any other push, as far as they grip
      const q = course.at(s.x, s.z, s.vx, s.vz), l2 = 1 + q.gx * q.gx + q.gz * q.gz, up = Math.max(0, (G + q.lift) / l2); s.bears = Math.max(0.05, up * Math.sqrt(l2) / G); s.bank = atan(-q.gx * sin(s.h) + q.gz * cos(s.h)); px = -q.gx * up; pz = -q.gz * up; }
    const hill = course.at ? 0 : -G * course.slope(s.x, s), sp = Math.sqrt(s.vx * s.vx + s.vz * s.vz) || 1, slow = B.roll + B.air * sp * sp, k = Math.max(0, 1 - slow * H / sp); s.vx = s.vx * k + hill * H * c * c + px * H; s.vz = s.vz * k + hill * H * c * n + pz * H; // the hill pulls along the wheels; across them they hold
    s.x += s.vx * H; s.z += s.vz * H; if (course.keep) course.keep(s); s.y = course.y(s.x, s.z); s.speed = Math.sqrt(s.vx * s.vx + s.vz * s.vz); if (s.speed > 0.4) s.h = atan2(s.vz, s.vx);
    let e = wrap(s.psi - s.h - (s.fakie ? PI : 0)); if (Math.abs(e) > 1.75) { const side = e < 0 ? -1 : 1; e -= side * PI; s.fakie = !s.fakie; s.turned += side; }
    s.slide = e; s.slideV = s.r; s.top = Math.max(s.top, Math.abs(e) + Math.abs(s.turned) * PI);
    if (!course.keep && Math.abs(s.z) > course.halfW) { s.z = clamp(s.z, -course.halfW, course.halfW); s.vz *= -0.2; }
  }

  function finish(held, say) {
    const home = Math.abs(s.slide) < 0.16 && s.holdT > 12 && s.open <= Math.abs(s.turned), stopped = s.speed < 1.2; if (!(home && (!held || (s.turned !== 0 && !s.hung) || s.hand * s.dir < 0.3 || s.holdT > 40) && Math.abs(s.r) < 5) && !stopped) return;
    s.on = false; s.spent = held; const half = Math.abs(s.turned), lost = (s.v0 - s.speed) * 2.237, turned = Math.abs(wrap(s.h - s.h0)) * 57.3, secs = s.holdT / 60; s.wt = 0;
    if (!say || s.holdT < 14) return; const thrown0 = s.openT < 40, wound = s.wind > 0.3, grips = half === 0 && held && s.hand * s.dir > 0.3 && !stopped, thrown = s.peak > 4.6, tried = grips ? 'a lean too small for this hill' : s.openT ? (wound ? 'a wind-up, then letting go' : 'a lean, then letting go') : thrown ? (s.peak > 7.5 ? 'a hard throw' : 'a throw') : s.held > 25 ? 'leaning on it' : 'a check';
    say({ name: grips ? 'Gripped up' : stopped ? 'Stopped' : half >= 2 ? '360' : half === 1 ? s.hung ? '270 check' : (thrown0 ? '180' : 'Slow 180') : s.top > 0.9 ? 'Check' : 'Drift', tried, got: `${secs.toFixed(1)} s, ${Math.max(0, lost).toFixed(0)} mph lost, ${turned.toFixed(0)}° of turn`, secs, lost, turned, half });
  }

  /** The fields the game's drawing reads. */
  function show(out) {
    const slid = s.on || Math.abs(s.slide) > 0.2; out.x = s.x; out.y = s.y; out.z = s.z; out.air = 0; out.vx = s.vx; out.vz = s.vz; out.h = s.h; out.slide = s.slide; out.yaw = s.psi; out.speed = s.speed; out.fakie = s.fakie; out.state = slid ? STATE.SLIDE : STATE.RIDE;
    const side = s.slide < 0 ? -1 : 1; out.lean = slid ? 0 : atan(s.lat / (G * s.bears)) * (s.fakie ? -1 : 1); /* right of the way it goes, not of the nose */ out.pitch = atan(course.slope(s.x, s) * (course.at ? 1 : cos(s.h))); out.bank = s.bank; const low = Math.max(s.low, Math.min(BOARD.gutDraws[1], s.low + BOARD.gutDraws[0] * s.gut)); out.low = low; out.gut = s.gut; out.light = s.light; out.deep = clamp(low / 0.95, -1, 1); { const d = Math.max(0, out.deep); out.sit = !s.on ? 0 : d < 0.75 ? d / 0.75 : 1 + (d - 0.75) * 4; } out.style = out.sit > 1.5 ? 2 : out.sit > 0.5 ? 1 : 0; out.astray = s.astray + s.off; out.skid = s.skid; out.risk = Math.max(s.risk, 2.1 * spilt(), 1.6 * skidded(), s.totter > 0 ? 2.1 : 0); out.totter = Math.max(0, s.totter) / bySkill(BOARD.waits); /* arms and hands try to save him, and the screen wobbles, before he is gone */ out.slideV = s.r; out.holdT = s.on ? s.holdT : 0; out.turned = s.on ? s.turned : 0; out.more = false; out.hung = false; out.creep = 0; out.press = 0; out.tuck = clamp((s.low - 0.6) / 0.35, 0, 1) * (slid ? 0 : 1); out.kick = 0; out.stance = 1;
    { const v = Math.max(0.3, s.speed), k = clamp((0.3 - Math.abs(s.slide)) / 0.2, 0, 1), m = (turning(clamp(s.tip, -1, 1), v) / v / bend()) * sin(tilts()); out.tilt = s.on ? 0 : atan(m / Math.sqrt(1 - m * m)) * k; } // how far the deck leans over for the turn it makes, + to the right of the way it goes
    out.wt = slid ? 0.7 * side : 0.6 * s.hand; out.brace = Math.abs(s.r) < 2.5 ? 1 : 0; out.sh = slid ? s.slide * (Math.abs(s.r) < 2.5 ? 0.5 : 1) + clamp(s.r * 0.07, -0.6, 0.6) : s.hand * 0.5; out.shV = slid ? s.r : 0; out.hips = null; out.off = s.back; out.push = s.push + BOARD.leans * s.off; out.turn = s.turn; out.pop = s.pop; out.near = s.on ? 0 : clamp((Math.abs(s.slide) / BOARD.slips - 0.45) / 0.35, 0, 1) * clamp((s.speed - 4) / 3, 0, 1); // how near a carve is to letting go
    return out;
  }
  return { s, opt, place, step, show, tyre, spilt, skidded, gone, steady, ...persistence(s, KEYS) };
}
