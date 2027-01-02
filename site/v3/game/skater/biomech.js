/* Direct-Physics 11-DOF Biomechanical Rider Model (60 Hz deterministic, zero inverse-model controller hacks!).
   No DOM, no three.js, deterministic (only + - * / sqrt and core/dmath.js).

   Core Physics Philosophy (direct weight distribution, NOT an inverse controller cancelling out hardware!):
     - Independent front-foot & rear-foot rail roll torques (footRollTorqueF, footRollTorqueR):
       Leaning with front weight loads the soft front truck directly; shifting weight / pressing harder engages
       the stiff rear truck too — so every bushing durometer, washer, rake, and baseplate angle is directly felt!
     - Lateral Board Push-Out DOF (yOut, yOutV) + Back-Foot Shear Kick:
       To initiate a Coleman or stand-up check without spinning shoulders (unlike a 180), the rider aggressively
       unweights (F_leg drops briefly), shifts weight onto the front pivot (xCop forward), plants the glove early,
       and extends their legs to kick the board laterally out from under their COM (exact Newton 3rd-law relative
       velocity yOutV + back-foot yaw couple — zero fake external forces!).
     - Real Inverted-Pendulum Balance coupled directly to board latA, road bank, glove tripod load & push-out reaction.
     - 2-Segment Upper-Body Angular Momentum Conservation (waist/arms twist for 180/360 rotations & slide trimming).
     - Two-Stage S-Curve + T-Pose Aerodynamic Drag CdA(hCom, armSpread, slide, psiUpper, outfit). */
import { PI, sin, cos, atan, exp, clamp } from '../core/dmath.js';
import { persistence } from '../sim/body.js';
import { G, RHO_AIR, LOAD } from './board_sim.js';
import { FLEX } from './deck_ride.js';
import { ARMS, swapArms, freshArms, wantArms, moveArms, stepArms, armTarget, armWork, armPlaces, KEYS as ARM_KEYS } from './arms.js';

const DT = 1 / 60;

// @sec: anthropometry, pose intent & aerodynamic drag
/** Default rider anthropometry & physiological capacity (strength = 1.0 matches trained downhill skater). */
export const RIDER_BODY = Object.freeze({
  mass: 90.7,          // kg default ([MEASURED]; overridden by opts.mass / preset.riderMass)
  hMin: 0.44,          // m deepest tuck / glove-down COM height above deck
  hMid: 0.78,          // m athletic stand-up riding COM height
  hMax: 0.98,          // m full upright T-pose airbrake COM height
  iUpperBase: 0.42,    // kg*m^2 upper torso yaw inertia, upright with the arms in
  iUpperBend: 0.90,    // kg*m^2 more when folded over in a tuck: trunk and head lie across the turning axis [ASSUMED]
  iUpperArms: 1.20,    // kg*m^2 more with both arms straight out [ASSUMED]
  iPelvis: 0.45,       // kg*m^2 hips and thighs [ASSUMED]
  fLegIso: 2750,       // N peak isometric two-leg extension force (~3.1x BW at 90 kg, strength=1)
  vLegMax: 2.5,        // m/s max unloaded vertical leg extension velocity (Hill curve)
  pLegMax: 1650,       // W peak lower-body mechanical power (strength=1)
  tauWaistMax: 58,     // Nm peak core/hip yaw torque on griptape (strength=1; unstrapped feet on deck)
  pWaistMax: 320,      // W peak torso rotational power
  tauLegsMax: 120,     // Nm yaw couple of both feet pushing opposite ways, before the griptape lets go (strength=1) [ASSUMED]
  tauAnkleMax: 38,     // Nm direct ankle inversion/eversion torque beyond foot COP leverage
  armShare: 0.10,      // of his weight is in both arms (body segment tables)
  armReach: 0.36,      // m both arms together can carry their middle to one side when held out wide [ASSUMED]
  maxPelvisYaw: 0.54,  // rad anatomical pelvis-to-board twist limit (~31 deg)
  maxWaistYaw: 0.94,   // rad anatomical torso-to-pelvis twist limit (~54 deg)
  maxLeanNoGlove: 0.80,// rad (~46 deg) max stable lean without hand support
  maxLeanGlove: 1.06,  // rad (~61 deg) max lean when slide glove carries tripod load
  maxPushOut: 0.36,    // m max lateral board extension out from under rider COM during Coleman / check slides
});

/** How he corrects a slide that is off the angle he means to hold: push of both feet against each other (Nm per rad),
    pressure shifted to one foot when his own body starts to turn along (m per rad, and m per rad/s), the hand put down
    further forward or back (m per rad), and rail leverage used against a side that goes light [ASSUMED]. */
const HOLD = { feet: 110, turned: 0.3, spin: 0.15, hand: 2, plant: 3 };
/** Two legs, each with its own load. at: m from the middle of the board to each foot; most: N one leg can push with (strength 1, knee 60 degrees bent
    or less) and what is left of that in a full squat; lag: share of the way a leg's load moves to what he wants of it each tick, about 50 ms; edge: how
    near to standing on one foot alone he may go. place: he also keeps his balance by moving the board under himself, which is light against him: along it
    whenever it rolls, across it only while the wheels slide or are unweighted, because gripping wheels don't give (rad/s^2 of lean) [ASSUMED]. */
export const LEGS = { at: 0.26, most: 1800, squat: 0.65, lag: 0.30, edge: 0.92, place: 14 };
/** Between his middle and the board are hips and two knees with weight of their own, so the rails feel them.
    What he wants of each rail he gets, as before; what his hips and knees do on the way there comes on top, and dies away while he holds still, so a
    steady carve is what it was. A knee (rad its shin leans off its place over the foot, + right of the nose) weighs shin (kg m^2 about the ankle, with
    half a thigh) and is held by stiff and damp (Nm/rad, Nm/(rad/s) of ankle and leg). The hips
    (weight: share of his mass, m to the right of the nose off their place) are pushed about by the board shoved out from under them (feet: how high up
    his leg they are), by the trunk thrown the other way (trunk: m) and by both legs. hold: how fast and how firmly he brings them back; out: m at most;
    first: m they go into a turn before the rest of him; knee: Nm on a rail for each m a hip is out over it; half: m from the middle to each hip, so that
    turning them presses one rail in front and the other behind; high: m between the middle of hips and trunk, which tips him the way his hips are
    thrown; feels: share of a pull he has answered after each tick, about 0.08 s; gently: the same for going there first, or his hips snap back when a slide begins and he falls more often [ASSUMED]. */
export const KNEES = { on: 1, shin: 0.75, stiff: 210, damp: 18, most: 0.4, weight: 0.3, hold: [13, 1.2], out: 0.12, first: 0.02, knee: 150, half: 0.13, high: 0.4, trunk: 0.05, feet: 0.45, feels: 0.2, gently: 0.07 };
/** How fast his ankles and hips can go round while he leans over, rad/s, and how hard they hold back beyond that, Nm for each rad/s [ASSUMED]. Of ordinary riding 1 tick in 500 gets there. */
const JOINTS = { fast: 4, hold: 60 };
const HIPS = 0.32;       // share of his weight times his height he can balance with from hips and waist, without his feet [ASSUMED]
// Speed wobble: the board starts it (board_sim.js) and he can only calm it. The faster he goes, the more weight a good rider keeps on the foot in
// front, and his ankles give with the board and take the swing out of it. A new rider stands in the middle, tenses up and corrects too late,
// which feeds it. A wobble swings four times a second, too fast to answer each swing. from/full: m/s; weight: m forward at full skill; ankles:
// share of the usual damping at skill 0, and how much more at full skill [ASSUMED]. Only at speed: slower, such ankles are too sluggish to catch a
// balance that goes. And with much more weight forward (0.1) hard carves at 16 m/s and up let go of the road by themselves.
// Between slides he steers the board back under him by how far he is off balance and by how fast he is getting there: `ahead` s of the way he is tipping.
// Without it a board on real trucks wove from side to side under him after a slide, ever wider, and threw him (2026-12-29). It comes in between `from` and `full` m/s.
// Not while he kicks, slides or has his hand down: that is a tipping he wants. A beginner doesn't have it yet (`learnt`: the skill from which he does), and nobody has it on
// a board whose steep truck is behind (`leads`: how much the truck in front turns against the one behind): the reflex is learnt on boards that steer in front, so that board still
// wobbles. `most` rad/s. All [ASSUMED]: tried on 4,800 made-up slides; what the reflex is worth to a real rider is not measured.
export const TIPPING = { ahead: 0.35, from: 3, full: 10, most: 12, leads: [0.5, 0.9], learnt: 0.3 };
export const WOBBLE = { from: 12, full: 18, weight: 0.03, ankles: [0.6, 1.8] };
// How far his middle may head away from his balance before he holds back (share of what his feet, legs and waist can catch), and how much further once he
// rolls fast enough to trust the board to come back under him (from and over how many m/s); and how hard he holds back, 1/s^2 a rad [ASSUMED].
export const CATCH = { reach: [0.07, 0.14], pull: 500, trust: [5, 5] };
// Bringing the board the whole way round (a slide into switch, or back out of it): he presses the end that turns it on, straightens up early enough to
// have his weight on the other side when the other end leads, and past square holds the board back while he still leans the old way.
// brake: s ahead he starts to stop the turn, half and full circle; fast: s more of it for a half one at 16 m/s, or the board runs on; shove: m of pressure off his middle; look: rad he looks ahead; wait: rad of the old lean from which he holds it back [ASSUMED, the best of 24 tried]
export const ROUND = { brake: [0.35, 0], fast: 0.6, shove: 0.4, look: 2.4, wait: 0.15 };
const ARC = 0.5;         // share of the way his legs take up the push of that arc each tick, about 30 ms [ASSUMED]
/** A kick. turn: Nm his back foot turns the board with, against his hips; out: m he shoves it out from under himself with a full one. soft: share of his weight he sinks to a stop with afterwards, unless he is nearly as low as he can go. deep: share it may take to stop there before he drops no faster [ASSUMED]. */
export const KICK = { turn: 110, out: 0.14, soft: 0.15, deep: 0.1 };
const FOOT_GRIP = 0.20;  // m, half his stance times the griptape's friction: yaw couple his feet can pass on per newton of weight

/** Pumping: how weaving from side to side gains speed. His middle is not over the board in a turn but inside it. On a way that turns by w rad/s, a weight that moves toward the inside at u m/s is
    carried along faster by w * u m/s2 (the same as a skater who pulls her arms in), and slower when it moves out. Leaning in while the board already turns and coming up when it has nearly stopped turning
    gains; his feet, hips and legs do that work against the push of the turn. Nothing here is tuned: how much it gives comes out of how he moves. Only work that his feet and legs can do counts: `unpaid` is what his balance uses beyond that. In a slow, wide turn he is in balance all the way and it adds up
    to nothing; quick, hard weaves of 0.7 to 1 s there and back make up for what the wheels lose at about 9 mph. Own boards only, ready-made ones ride as they were trained. grips: rad of slide where it begins to fade, and over how much more:
    wheels that slide have nothing to push against [ASSUMED]. */
export const PUMP = { on: 1, grips: [0.12, 0.13] };

/** His trunk, head and arms as a weight on his hips: kg*m^2 about them; how fast he brings it back to the pose he holds, rad/s; how far it can swing, rad [ASSUMED]. */
const TRUNK = { inertia: 6, back: 5, room: 0.6 };

/** What his hips and waist can do in the pose he is in, instead of the same in every pose (George, 2027-01-02: "the potential power factor of a pose, how much force could you really generate at an instant"). on: 0 in the game until he has practised with it.
    Hips: two legs' measured strength by how far the hip is bent and how fast it already moves (Anderson et al. 2007, men of 18 to 25: most of weight times height, wide and best in rad; quick: what is left at v rad/s is (a - b v) / (a + c v)); share: of that
    strength both legs reach together while they carry him [ASSUMED]. bend: how far trunk and thighs are folded in his lowest pose and how much less for each m he stands up (rad, measured on the drawn body), hip: the share of it that is in the hips and not in the back
    [ASSUMED]. hold: share of his weight above the hips, and m it hangs out in front of them folded right over: in a squat part of his back is busy with that. room: rad he can be folded at most, and bent back; side: to either side.
    Waist: short: what is left of its push wound to the end the same way, long: what is added wound the other way [ASSUMED: that people get weaker the further they are wound is measured (Kumar 1995, 1997, 2002), how much we have not read]; both: a hard bend at the same time takes this share of it (15 to 20 %, Sheikhzadeh 2008). spring: a wound waist pushes back by itself, Nm and
    1/rad: a (e^(b turn) - 1), from a stiffness of 0.13 Nm a degree at 2 degrees and 0.64 at 24 (McGill 1994, standing; further round than 24 it is drawn on from there). */
export const POWER = {
  on: 0, tall: 1.78, share: 0.75, flex: { most: 0.113, wide: 0.738, best: -0.214, quick: [17.88, 2.018, 0.154] }, ext: { most: 0.161, wide: 0.958, best: 0.932, quick: [10.07, 1.544, 0.068] },
  bend: [2.62, 4.0], hip: 0.77, hold: [0.62, 0.25], room: [2.9, 0.35, 0.9], side: 0.5, short: 0.6, long: 0.1, both: 0.18, spring: [1.554, 4.15, 0.42],
};
/** A hand that holds the board pulls on it (George, 2027-01-02: tweaks). on: 0 in the game until he has practised with it: there the hand is only drawn and both arms swing for his balance as if they were free.
    On: pulling the rail up, his legs push the board down just as much harder, so the road carries no more than before. But it holds him up: with the rail by his toes in his hand he doesn't go over backward so easily, and what it pulls him to one side it rolls the board to the other. Pulled along or across, the board turns under him where his feet no longer manage,
    and his chest takes the other side of it. It costs: his legs carry it, and that arm can't swing to save him.
    up, side: N one arm pulls with in line with itself and across it, strength 1 (men, bent forward, one hand: 397 and 135 to 170, Das & Wang 2004; less here, he holds an edge and no handle [ASSUMED]). turn: Nm for each rad the board is off the angle he means to hold it at [ASSUMED]. balance, edge: 0 leaves out that it holds him up, and that it rolls the board, to see what each does.
    Pulling an end up also takes load off those wheels, and the road turns the board: he does it last, when feet and trunk no longer hold him.
    Untrained it costs him falls: of 5,000 made-up slides with a grab, half of them in switch, he loses 148 instead of 81 on a board of his own (tools/play/knocks.mjs).
    at: where each grab has the board, as GRABS in render/pose.js: which hand (0 the leading one), m ahead of its middle and m out to his toes. arm: how the holding arm is bent, rad [ASSUMED]. */
export const PULL = { on: 0, up: 300, side: 130, turn: 120, balance: 1, edge: 1, at: { 10: [1, -0.04, 0.125], 11: [0, 0.05, -0.125], 12: [0, 0.43, 0], 13: [1, -0.43, 0], 14: [1, -0.1, -0.125] }, arm: [0.5, 1.1, 0.25] };
const limb = (k, hip, v) => { const a = clamp(k.wide * (hip - k.best), -1.5, 1.5), q = k.quick, u = clamp(v, 0, q[0] / q[1]); return k.most * cos(a) * (q[0] - q[1] * u) / (q[0] + q[2] * u); };
/** Into o: Nm his trunk can be thrown forward and back with, and the rad it has left that way. h: his middle over the deck, m; v: how fast the trunk swings forward, rad/s. */
export function hipPower(o, h, v, m, str) {
  const P = POWER, fold = clamp(P.bend[0] - P.bend[1] * (h - RIDER_BODY.hMin), 0.3, P.bend[0]), hip = P.hip * fold, body = 2 * P.share * str * m * G * P.tall, hang = P.hold[0] * P.hold[1] * m * G * sin(Math.min(PI / 2, 0.5 * fold));
  o[0] = body * limb(P.flex, hip, v) + hang; o[1] = Math.max(0.2 * hang, body * limb(P.ext, hip, -v) - hang); o[2] = Math.min(P.room[2], P.room[0] - fold); o[3] = Math.min(P.room[2], fold + P.room[1]); return o;
}
/** What is left of the waist's push toward `to` (+1, -1), wound by `turn` rad. */
export const waistPower = (turn, to) => { const a = clamp(turn * to / RIDER_BODY.maxWaistYaw, -1, 1); return a > 0 ? 1 - (1 - POWER.short) * a * a : 1 - POWER.long * a; };
/** Nm a wound waist pushes back with by itself. */
const unwinds = (turn) => { const q = POWER.spring, a = Math.min(Math.abs(turn), 1), m = Math.min(a, q[2]), e = exp(q[1] * m); return -Math.sign(turn) * q[0] * (e - 1 + q[1] * e * (a - m)); }; // measured up to q[2]; from there on it gets no stiffer [ASSUMED]: carried on to the end of his reach the curve gave 97 Nm, more than the muscles there, and he could not finish a 360

/** How he stays over the board in an ordinary carve, wheels gripping [ASSUMED, tuned over all boards so that he leans into his turns]. */
export const CARVE = {
  ahead: 1,     // share of the way he already leans towards the balance point of the turn he means to make
  lead: [0.5, 0.7], // how far the rail he presses may run ahead of how far his body already leans, as a share of a full lean: turning in, his body having to get there first, and coming up out of a turn
  slip: [0.09, 0.16], // rad the board may point off its way before he eases the rail, and over how much more he lets go of it
  feet: [0.1, 0.3], // share of the way his feet ease the rail, and press it again, each tick, so they don't chase every flicker of the road
  felt: 0.1,    // s the least skilled rider feels his balance point late; 0.15 in a slide
  hand: 0.25,   // share of the weight he would put on his hand in a slide that he puts on it in a carve
  reach: 0.3,   // how much more of his weight hips and waist can use to balance (see maxBodyBalT)
};

/** How fast he moves back to where he wants to be, rad/s with no skill and how much more with full skill: across his path in a carve, where the gripping wheels
    give him something to push against, and in a slide, where they don't; back into the hill, with how strongly he stops himself there [ASSUMED, searched]. */
export const QUICK = { carve: [5.6, 6.8], slide: [2.5, 0.8], back: [8, 6, 2.5] };
/** In a slide the wheels push square to the board and nothing pushes along it, so his middle can only stay over it if the board lies across the way he leans.
    under: Nm his feet turn the board with for each rad it is off that, and how much his speed towards an end counts; calm: Nm for each rad/s it turns too
    fast; round: rad/s for each rad it is off the angle he wants; chest: Nm for each rad, and each rad/s, his chest turns away from the road ahead, made by
    pressing beside his middle; hips: Nms/rad his hips go along with the board; stand:
    m further onto the foot in front he stands for each rad the board is short of the angle he wants, at most, and how many s ahead he looks for it; lead: share of a carve's early lean [ASSUMED, searched]. */
export const TURN = { under: [70, 0.3], calm: 60, round: 0.12, chest: [50, 40], hips: 15, lead: 0.35, stand: [0.8, 0.16, 0.3] };

/** Leaning into the hill. When the board slides sideways its wheels brake, which tips him downhill over it; he leans back as far as they brake [ASSUMED]. */
export const HILL = {
  mu: 0.62,     // g the wheels brake with when the board stands square to its path (measured: 0.60 to 0.65 g, spikes/calibration/BASICS.md)
  ready: 0.55,  // share of the lean he takes up before the braking comes, with full skill; a new rider only reacts
  easy: [0.6, 0.16], // rolling along with the wheels gripping he takes his time with it: s he feels it later, and how much slower he answers
};

/** What he sees coming when the thumb sets his body (intent.looks) [ASSUMED, the best of about ten tried each]. In every case his body goes first
    and the board after it: he is where he has to be when the push of the road changes, not a moment late. */
export const AHEAD = {
  round: 0.2,       // s he looks ahead at how far the board is coming round: the further, the less the wheels push him sideways
  across: 1.5,       // share of the way he already leans for that, with full skill
  brake: [0.04, 1.16], // s he looks ahead at how much the wheels are about to brake, and the share of the lean he takes up early, with full skill
  cross: [1.6, 1], // g of lean he aims for while he crosses over for a slide, and how much less for every rad/s he is moving: he arrives slowly, before the board has left
  up: [0.35, 0.25],  // rad he may still lean when he starts letting the board come back, and over how much more he holds it back
  rise: 7,          // rad/s2 he comes up out of the hill with at most while the board is still across: throwing himself up pressed the wheels, which braked harder and tipped him downhill
};

/** A stand-up check, when the thumb sets his body. Wound up against the board he can hold it nearly square to his way without it spinning on, and a square board
    pushes him less to the side, so he drifts straighter; unwinding brings the board back [ASSUMED, tuned]. */
export const CHECK = {
  steep: 1.6,  // rad further round he means to hold the board than he leans for
  most: 1.6,   // rad: and never further than that; the road holds the board some 15 degrees short of it
  calm: 5,     // rad/s: he means less of that, the faster the board is still coming round, or it runs on past square
  twist: 400,  // Nm for each rad short of that his feet turn the board, against his hips: it comes across and his shoulders wind up, instead of all of him swinging round
  stand: 0.5,  // more of his weight he puts on the foot in front for it than in another slide, as a share (TURN.stand)
  hips: 1,     // share of his ordinary strength he keeps in his hips to turn them along with his shoulders, on top of what they have in any slide
  turn: 3,     // times harder he works with his weight, front foot against back foot, to keep his chest toward the road
  shove: 0.2,  // m further he may shove for that
};

/** A slide in his hands: `turn` in the intent, rad/s, + right, says how fast his shoulders go round. The board follows them, and nothing holds an angle for him.
    Without `turn` (keys, old rides) the angle goes by how hard he leans. [ASSUMED, tuned] */
export const CONTROL = {
  lead: 0.2, most: 0.7, // rad his shoulders run ahead of the board for each rad/s, and at most: this shows before the board moves
  quick: 5,             // rad/s: how fast he can start or stop that
  waist: 120,           // Nm for each rad more in his waist while he does it, so that his shoulders go first
  after: 10,            // 1/s: how soon the board is to follow them: a tenth of a second behind
  feet: 250,            // Nm for each rad he is off that angle: he turns the board with his feet, against his hips
  loose: 0.4,           // how much of the board's own turning he lets happen, more for a new rider: bumps, bends and the wheels move the angle, and it is for the player to correct
  give: 0.8,            // share a second by which the angle gives way to where the wheels push the board; more for a new rider, less for a good one
  from: 0.45, max: 1.75, // rad: from this slide on it is in his hands, and as far round as he can mean to hold it
  over: 1.5, fast: [3.5, 5], even: 1.5, // rad/s: going on into a 180, the slowest, the fastest (crouched, standing), and how closely he keeps to that pace
  stop: [0, 1, 0.5], // rad before the board is straight again where he is slowest, over how much he slows down, and the share of his pace he keeps
  palm: 0.4, // rad: as hard as his hand would work against shoulders this far off, it works to bring them round
  see: 0.5, nimble: 2,    // turning his shoulders on he already leans for where the board is going (rad for each rad they lead), and moves his weight across that much quicker than when he holds a slide:
                        // starting only at square he hung over one end of the board, and the wheels swung it back
  past: 3.5,            // rad/s: past square he goes on at least this fast, there is nothing to rest on
  hand: 0.1,            // rad further he may still lean into the hill when the board goes on past square: with his hand on the road it can
};

/** One pair of shoulders (docs/game/SKATING.md): the chest that is drawn is the one that is simulated. on: 0 is the body before 2026-12-30, for comparing. With it psiUpper is where his chest points,
    from the end that leads, and it turns no further than a waist can on hips that stand over his feet: easily toward his toes' side, hardly past the nose toward his back. Angles in rad, from
    the end that leads, + toward his toes. hips: where his hips point over his feet; turned: how far they may turn from there; tall, low: where his chest points rolling along, standing and in a tuck;
    settle: rad/s his feet and hips come round once he rides with the other end in front [ASSUMED, the angles from STYLE in render/pose.js].
    Head first: he looks down the road, his chest goes after his eyes, his hips after his chest (down: how much of its turn they take), and when that is not enough his hips open over his feet as well (open: rad, the most). firm: how much harder his waist turns his chest that way
    in a slide or a kick, Nm a rad; not rolling along, or quick carves from side to side slip. calm: how much steadier, rolling and sliding; kick: the same while he kicks with the wheels still gripping, or short flicks don't slide.
    hips, tall: turned further to his toes (1.1, 0.42) a 180 needs a longer push to one side than to the other, and short flicks slide less often.
    roll: the share his hips take rolling along, where down is for slides. heels: how far round to the road his chest comes on the heel side, of what it could: all the way, he comes home from riding backwards less often. */
export const CHEST = { on: 1, hips: 0.75, tall: 0.3, low: 0.1, settle: 3.5, open: 1, down: 0.45, firm: 30, calm: [3.5, 2], kick: 0.8, roll: 0.2, heels: 0.9 };

/** How tense he is, with CHEST: his style (cfg.damp) is what he falls back to, and he tenses or loosens his legs, waist and arms around it as he sees fit (slide_sense.js), each from -1, limp, to 1, braced.
    A braced joint answers harder and settles sooner, a loose one gives. quick: how much of a new tension his muscles take up in a tick; hard: how much stiffer fully braced; most: and how much more he then damps; least: what is
    left of both when he is limp; effort: W it costs to brace legs, waist and arms, muscles working against each other. Style only damps: stiffer as well, his hands shook more, not less.
    road: share of a sudden bump or dip that his legs, at his style, hand straight on to the rest of him; braced they hand on all of it and hold the board more exactly, loose they fold and the wheels stay evenly loaded; used: how much of the new push of the road he has got used to in a tick [ASSUMED]. */
export const TENSE = { quick: 0.18, hard: 0.9, most: 1.2, least: 0.45, effort: [140, 70, 50], road: 0.55, used: 0.06 };
/** How hard he is to tip, by the pose he is in (George, 2027-01-02: counter motion, the balance beam, wound up and let go). Off: a point at his middle's height and 8 % more, whatever he does with his limbs.
    On: every part of him weighs where it is. Arms held out make him tip more slowly, and so does a long body against a folded one. Pulling in while he is tipping makes it go faster, reaching out or standing up slows it, as with a skater who spins.
    roll, pitch: kg m2 for each kg of him without his arms, about his own middle, over the board's long side and over its ends: a, b, c of a + b h + c h^2, h his middle over the deck (m). up: m from his middle to between his shoulders, the same way; fwd: m they are ahead of it.
    Fitted to 5,474 moments of the drawn body in made-up rides, with the weights of real body parts (de Leva 1996); the sum is within 1.3 kg m2 (about 2 %) of the drawn body, off was within 4 to 6. arms: 0 leaves their place out, to see what they do. turns: 0 leaves out pulling in and reaching out; soon: s it looks ahead for that.
    middle: 1 swings his arms about the middle of the pose he is in. Off, his shoulders are 0.62 m over it always (they are, standing, about 0.5, and in a tuck hardly 0.2), so that reaching out to one side first threw him the wrong way. */
export const HEFT = { on: 0, roll: [0.0644, -0.2367, 0.3568], pitch: [0.0721, -0.1603, 0.2631], up: [0.07, -0.08, 0.56], fwd: 0.05, arms: 1, turns: 0, soon: 0.004, middle: 1 };
const places = new Float64Array(12), by = (a, h) => a[0] + a[1] * h + a[2] * h * h;
/** kg m2 about his own middle into o: against tipping across his path (+ right) and along it. s: the body's state; slide: of the board (rad); toes: +1 or -1, the side his toes are on; m: his weight, kg. */
export function heft(o, s, slide, toes, m) {
  const h = s.hCom, c = cos(slide), n = sin(slide), ix = by(HEFT.roll, h) * m, iz = by(HEFT.pitch, h) * m, chest = slide + s.psiUpper, cg = cos(chest), sg = sin(chest), fold = foldOf(h, slide), cf = cos(fold), sf = sin(fold), top = by(HEFT.up, h);
  o[0] = c * c * ix + n * n * iz; o[1] = n * n * ix + c * c * iz;
  armPlaces(places, s);
  for (let w = 0; w < 4; w++) {
    const k = m * ARMS.share[w & 1], i = w * 3, out = places[i] * toes * HEFT.arms, ahead = HEFT.fwd + (places[i + 1] * sf + places[i + 2] * cf) * HEFT.arms, up = top + (places[i + 1] * cf - places[i + 2] * sf) * HEFT.arms, lon = ahead * cg + out * sg, lat = ahead * sg - out * cg;
    o[0] += k * (lat * lat + up * up); o[1] += k * (lon * lon + up * up);
  }
  return o;
}
/** How far his chest is folded forward, rad. */
const foldOf = (h, slide) => 1.2 * clamp((0.7 - h) / 0.24, 0, 1) * (1 - 0.6 * clamp(Math.abs(slide) * 1.5, 0, 1));
const own = [0, 0], then = {}, middle = [0, 0];
const feel = [1, 1], braced = (t, more) => 1 + t * (t > 0 ? more : 1 - TENSE.least);
/** What the Tension slider (cfg.damp, 1 as he learned it) does to legs, back and arms: how much of it each takes loosened, how much locked, and how much locked is drawn (render/skeleton.js). A person hangs
    loose in the arms first and in the legs next; back and neck keep hold of him. All loosened alike, his limbs swung through each other. A back locked as much as his arms can't throw a short flick any more [ASSUMED] */
export const LOOSENS = [[0.5, 0.25, 1], [0.3, 0.1, 1], [0.6, 1, 1]];
export const styleOn = (limb, damp, drawn = false) => 1 + (damp - 1) * LOOSENS[limb][damp < 1 ? 0 : drawn ? 2 : 1];
/** How hard joints hold (o[0]) and how they settle (o[1]) at this style and tension. */
export function braceAt(o, damp, t) { o[0] = braced(t, TENSE.hard); o[1] = damp * braced(t, TENSE.most); return o; }

/** Default continuous Pose Intent (from phone thumb.intent(), keyboard/gamepad, or calibration spline). */
export const ZERO_INTENT = Object.freeze({
  leanTarget: 0,       // -1..+1 lateral lean / rail weight shift (+ right of travel)
  heightTarget: 0.65,  // 0..1 stance height (0=deep tuck/glove squat, 0.65=athletic, 1=upright T-pose airbrake)
  foreAftTarget: 0.14, // -1..+1 fore/aft foot weight bias (-1 tail, +1 front truck)
  twistTarget: 0,      // -1..+1 active torso yaw rotation (used for 180/360 spins & slide trimming)
  gloveIntent: 0,      // 0..1 variable slide-glove hand pressure (0=off, 0.2=feather touch, 1=full tripod offload)
  grabIntent: 0,       // 0..1 rail grab intent during low slide
  grab: 0,             // which grab his hand has the board with (PULL.at), 0 none
  grabbed: 1,          // 0..1 how far that hand has hold of it
  kickUrgency: 0,      // 0..1 dynamic unweight + lateral board push-out kick intensity (zero shoulder spin needed!)
  wish: 0,             // side of the slide the player asked for, 0 none
  looks: 0,            // 1: he goes by what he sees coming (AHEAD) instead of by a slide angle he means to hold
  // lead: how far the rail may run ahead of his lean, as CARVE.lead; 0 is right along with it
  leanBack: 0,         // -1..1, further back into the hill (-) or over it (+) than the braking asks for
  turn: undefined,     // rad/s, how fast he turns his shoulders during a slide (+ right); undefined = the angle goes by his lean
  slideTarget: 0,      // rad, slide angle he means to hold (+ nose right); 0 = go by how hard he leans and kicks
  press: 0,            // -1..1 extra shove on one foot, + towards the leading end; a learned controller uses it
  push: 0,             // 0..1 foot push effort at low speed
  footBrake: 0,        // 0..1 trailing-shoe asphalt footbrake (upright & straight)
});

const fresh = () => ({
  // Vertical COM dynamics
  hCom: 0.78, hComV: 0, arc: 0, // arc: m/s2 his middle goes up (+) or down because his lean changes
  // Lateral inverted-pendulum body lean relative to road normal (+ right of travel)
  thetaLat: 0, thetaLatV: 0,
  // Lean along the way he travels, relative to the road's normal (+ downhill, - back into the hill), the balance point as he feels it, how far he
  // is from it, and how near to tipping past what he can catch: beyond 1 he goes over the front (high side), beyond -1 back into the hill
  thetaLon: 0, thetaLonV: 0, lonFelt: 0, lonErr: 0, tipLon: 0,
  tipLat: 0, // the same across his path: beyond 1 or -1 nothing he can do brings him back over the board
  // Lateral board push-out relative to COM (+ board pushed right of COM; in a right slide, board kicks LEFT -> yOut < 0!)
  yOut: 0, yOutV: 0,
  // Longitudinal foot Center of Pressure along board (+ toward nose)
  xCop: 0.06, end: 1,
  // His middle along the board, off the place where it would balance (m, + towards the leading end), and how fast it moves there: the same lean as
  // thetaLat and thetaLon, seen along the board. He has one middle, not one for each direction.
  xCom: 0.06, xComV: 0,
  swingA: 0, swingAV: 0, swingS: 0, swingSV: 0, // rad his trunk has swung off the pose he holds, to keep his balance: along the board (+ to the leading end) and across it (+ right)
  hipX: 0, hipXV: 0, hipGo: 0, kneeF: 0, kneeFV: 0, kneeR: 0, kneeRV: 0, hipT: 0, hipOff: 0, feltF: 0, feltR: 0, // KNEES: hips off their place and shins over the feet of nose and tail (+ right of the nose), and what the hips' weight gives his lean, Nm (+ right)
  legF0: 445, legF1: 445, share: 0.5, // N each leg pushes down with, the leading foot's first, and the share of the load he keeps on it
  // Pelvis & upper-torso yaw relative to the board, and their own yaw rates against the ground (+ clockwise / right)
  psiPelvis: 0, wPelvis: 0,
  psiUpper: 0, wUpper: 0,
  roadG: G, tenseLegs: 0, tenseWaist: 0, tenseArms: 0, // TENSE: how far he has tensed (+) or loosened (-) them from his style just now
  hipsAt: 0, chestSeen: 0, // CHEST: where his hips point, and how far his chest is wound up against the slide, as the trained controller learned to see it
  // Arm spread (0 tucked behind back, 1 wide balance pole / T-pose airbrake)
  armSpread: 0.22, armSpreadV: 0,
  // Middle of both arms' weight to one side of him (m, + right), and the balance point as he feels it (rad)
  armSide: 0, armSideV: 0, balFelt: 0,
  ...freshArms(), // the joints of both arms (arms.js)
  ease: 1, // how much of the rail he presses in a carve: less while the board drifts
  // Slide glove variable normal support force (N) & board-frame puck position
  gloveLoad: 0, gloveSide: 0, gloveX: 0.12, gloveY: 0, holdErr: 0, will: 0, lead: 0, follow: 0, hold: 0, holding: 0,
  // Short-term anaerobic muscle reserve (0..1) & mechanical power (W)
  energy: 1.0, powerW: 0,
  // Direct mechanical wrenches persisted for deterministic replay & telemetry
  legForceN: 90.7 * G,
  footRollTorque: 0,
  footRollTorqueF: 0,
  footRollTorqueR: 0,
  footYawTorque: 0,
  cda: 0.46,
  // Filtered neuromuscular intent & diagnostics
  leanFilt: 0,
  kickPulse: 0,
  balanceErr: 0,
  risk: 0,
  unweight: 0,
  latDes: 0,
});

/** Compute dynamic aerodynamic drag area Cd*A (m^2) from physical 3D pose geometry & outfit drag envelope.
    Two-stage monotonic physics curve (derived from occluded 3D skater silhouette + streamlined-to-bluff wake break):
      1. Tuck -> Stand (torso pitch & wake separation): flat deep-tuck floor (hNorm < 0.18), steep S-curve surge
         through hNorm 0.20..0.65 as chest lifts off front thigh & wake separates, flattening to casual standing plateau.
      2. Stand -> Full T-Pose Airbrake: arm abduction (armSpread -> 1.0) + chest squaring to relative wind adds
         a second steep ramp from casual sideways stand (~52% of span) up to full T-pose parachute (~100% standCdA). */
export function computeCdA(hCom, armSpread, slideRad, psiUpper, tuckCdA = 0.21, standCdA = 0.96) {
  const hNorm = clamp((hCom - RIDER_BODY.hMin) / (RIDER_BODY.hMax - RIDER_BODY.hMin), 0, 1);
  const span = Math.max(0.25, standCdA - tuckCdA);
  const s = clamp((hNorm - 0.12) / 0.56, 0, 1);
  const torsoBreak = 0.06 * hNorm + 0.94 * (s * s * (3 - 2 * s));
  const aSp = clamp(armSpread, 0, 1);
  const armCurve = aSp * aSp * (1.35 - 0.35 * aSp);
  const armFrac = (0.04 + 0.36 * (0.25 + 0.75 * hNorm)) * armCurve;
  const chestBroad = Math.abs(sin(slideRad + psiUpper * 0.7));
  const broadFrac = (0.02 + 0.12 * hNorm) * chestBroad;
  return clamp(tuckCdA + span * (0.50 * torsoBreak + armFrac + broadFrac), 0.14, 1.65);
}

/** Which of an axle's two wheels carries more, -1 all left to 1 all right; 0 until it is clearly uneven. */
function lightSide(left, right) {
  const x = (right - left) / Math.max(60, left + right);
  return x > 0 ? Math.max(0, x - 0.2) : Math.min(0, x + 0.2);
}

/** Torque that stops a joint past `lim` (rad), like ligaments: stiff, and only ever pushing back. */
function jointEnd(at, rate, lim) {
  const over = Math.abs(at) - lim;
  if (over <= 0) return 0;
  const side = at < 0 ? -1 : 1;
  return -side * clamp(420 * over + 14 * rate * side, 0, 200);
}

/** Hill-type leg force cap: concentric extension loses force with speed; eccentric absorption handles up to 1.35x isometric. */
function hillLegForce(fCmd, vUp, strength, massScale) {
  const fIso = RIDER_BODY.fLegIso * strength * massScale;
  const pMax = RIDER_BODY.pLegMax * strength * massScale;
  let fLim = fIso;
  if (vUp > 0.02) {
    const hill = clamp((1 - vUp / RIDER_BODY.vLegMax) / (1 + 2.2 * vUp / RIDER_BODY.vLegMax), 0.08, 1);
    fLim = Math.min(fIso * hill, pMax / vUp);
  } else if (vUp < -0.02) {
    fLim = fIso * 1.35;
  }
  return clamp(fCmd, 0, fLim); // Unilateral: feet are unstrapped -> cannot pull down (F_leg >= 0)!
}

/** createBiomech(opts): direct weight-distribution 11-DOF biomechanical rider model. */
export function createBiomech(opts = {}) {
  const s = fresh(), KEYS = Object.keys(s);
  const persist = persistence(s, KEYS), heavy = [0, 0], hips = [0, 0, 0, 0], can = [1, 1, 1, 0, 0, 0, 0, 0, 1, 1, 1, 0];
  const cfg = {
    mass: opts.mass ?? RIDER_BODY.mass,
    strength: opts.strength ?? 1.0,
    skill: clamp(opts.skill ?? 1.0, 0, 1),
    damp: opts.damp ?? 1, // his style, with CHEST and ARMS: how far his chest and arms swing past before they settle. Less than 1 is loose, more is held
    arms: clamp(opts.arms ?? 0.5, 0, 1), // how much he moves his arms about, 0 quiet to 1 wild
    stance: opts.stance ?? 1,
    gloveMaxFrac: clamp(opts.gloveMaxFrac ?? 0.24, 0.06, 0.45), // max tripod weight share through slide glove
    gloveMu: clamp(opts.gloveMu ?? 0.18, 0.08, 0.42),           // oil-infused / plain UHMW puck kinetic friction [ASSUMED]
    tuckCdA: clamp(opts.tuckCdA ?? 0.21, 0.14, 0.38),           // deep curled tuck Cd*A (m^2)
    standCdA: clamp(opts.standCdA ?? 0.98, 0.62, 1.55),         // upright T-pose airbrake Cd*A (m^2)
  };
  const wrenchOut = {
    kick: 0,
    riderMass: cfg.mass,
    comHeight: s.hCom,
    footRollTorque: 0,
    footRollTorqueF: 0,
    footRollTorqueR: 0,
    footRollDamp: 16,
    frontRollShare: 0.60,
    footYawTorque: 0,
    yOutVel: 0,
    xCop: 0.06,
    yCop: 0,
    legForceN: cfg.mass * G,
    gloveLoadN: 0,
    gloveX: 0.12,
    gloveY: 0,
    gloveMu: cfg.gloveMu,
    cda: 0.46,
    rhoAir: RHO_AIR,
    windX: 0,
    windZ: 0,
    wet: 0,
    offRoad: false,
    pushAx: 0,
  };

  const told = { legs: 0, waist: 0, feet: 0, arms: 0, pull: 0, turn: 0, hand: 0 }; // the share of what they could do at that moment that his harder worked leg, his waist, his feet against each other and his arms used in the last tick. Only for looking at (core/why.js): nothing rides by it, so no save holds it
  const flex = { z: 0, v: 0 }; // m his feet have pressed a flexy deck down, and how fast (springOf in deck_ride.js). player2.js saves it with the board it belongs to
  function reset(hCom = 0.78) {
    flex.z = flex.v = 0;
    Object.assign(s, fresh());
    s.hCom = clamp(hCom, RIDER_BODY.hMin, RIDER_BODY.hMax);
    s.legForceN = cfg.mass * G;
  }

  /** His trunk swings against what his hips push with, and comes back up. k: which way (see fresh). most, less: Nm he can throw it with to the minus and to the plus side; low, high: how far it can go. Returns the push that is left for the rest of him, Nm. */
  function swing(k, push, most, less = most, low = -TRUNK.room, high = TRUNK.room) {
    const v = k + 'V', i = TRUNK.inertia * cfg.mass / 90.7, back = TRUNK.back * TRUNK.back * s[k] + 1.6 * TRUNK.back * s[v] + 200 * (s[k] - clamp(s[k], low, high));
    const got = clamp(push + i * back, -1.5 * less, 1.5 * most);
    s[v] = clamp(s[v] - (got / i) * DT, -8, 8); s[k] += s[v] * DT;
    return got;
  }

  /** Step one 60 Hz biomechanical tick from board state `bs`, mounted hardware `hw`, continuous `intent`, and `env`. */
  function step(bs, hw, intent = ZERO_INTENT, env = {}) {
    const m = cfg.mass;
    const massScale = Math.max(m / 90.7, 0.65); // no upper end: whoever weighs more has the muscles for it (George, 2026-12-29)
    const str = clamp(cfg.strength * (0.65 + 0.35 * s.energy), 0.35, 2.2);
    const leanRaw = clamp(intent.leanTarget ?? 0, -1, 1);
    s.leanFilt += (leanRaw - s.leanFilt) * 0.18;
    const leanIn = s.leanFilt;
    const heightIn = clamp(intent.heightTarget ?? 0.65, 0, 1);
    const foreAftIn = clamp(intent.foreAftTarget ?? 0.14, -1, 1);
    const twistIn = clamp(intent.twistTarget ?? 0, -1, 1);
    const gloveIn = clamp(intent.gloveIntent ?? 0, 0, 1);
    const kickIn = clamp(intent.kickUrgency ?? 0, 0, 1);
    const pushIn = clamp(intent.push ?? 0, 0, 1);
    const footBrakeIn = clamp(intent.footBrake ?? 0, 0, 1);

    const sp = bs.speed;
    const fSign = bs.fakie ? -1 : 1;
    const slide = bs.slide;
    const absSlide = Math.abs(slide);
    const tiltTravel = bs.tilt * fSign;
    const phiVelTravel = 0.5 * (bs.phiFV + bs.phiRV) * fSign;
    const wheelUtilF = 0.5 * (bs.uFL + bs.uFR);
    const wheelUtilR = 0.5 * (bs.uRL + bs.uRR);
    const wheelUtil = 0.5 * (wheelUtilF + wheelUtilR);
    const sliding = clamp((Math.max(wheelUtilR, wheelUtil) - 0.85) / 0.55, 0, 1);
    const roadBank = bs.bank || 0;
    const gEff = G * clamp(bs.bears || 1, 0.2, 2.2);

    // Track rising kick transient (aggressive unweight dip lasts ~150 ms at slide entry, not forever!)
    const kickRise = Math.max(0, kickIn - s.kickPulse);
    s.kickPulse += (kickIn - s.kickPulse) * (kickIn > s.kickPulse ? 0.18 : 0.30);

    // 1. Vertical COM dynamics & REAL AGGRESSIVE UNWEIGHTING at slide entry!
    // Normal tucking/standing keeps wheels planted (>= 0.78 g); ONLY active kickIn drops normal load down to ~0.32-0.48 g!
    const hDesBase = RIDER_BODY.hMin + heightIn * (RIDER_BODY.hMax - RIDER_BODY.hMin);
    const unweightDip = clamp(kickIn * 0.20 + kickRise * 0.22, 0, 0.28) * (1 - 0.65 * sliding);
    const spring = hw.ride ? hw.ride.spring : null, firm = spring ? clamp(m * G / spring.k / FLEX.full, 0, 1) * (1 - kickIn) * (1 - sliding * clamp((absSlide - 0.17) / 0.2, 0, 1)) : 0; // on a deck that gives he lets the deck work, not his knees
    const arched = spring ? 1 + FLEX.arch * clamp(spring.arch / (m * G), -1, 1) : 1; // camber: a deck that doesn't hang through under him he works further
    const crosses = clamp((Math.abs(s.thetaLatV) - FLEX.cross[0]) / FLEX.cross[1], 0, 1) * clamp((FLEX.until[1] - sp) / (FLEX.until[1] - FLEX.until[0]), 0, 1); // from one turn into the next he sinks, and presses himself up again through the turn
    const play = firm * FLEX.work * arched * crosses * (1 + FLEX.early * clamp(-4 * s.thetaLat * s.thetaLatV, -1, 1));
    const hDes = clamp(hDesBase - unweightDip - play, RIDER_BODY.hMin, RIDER_BODY.hMax);
    const loose = env.loose || 0, wnV = (8.0 + 7.0 * kickIn) * (1 - 0.5 * loose) * (1 + (FLEX.legs - 1) * firm); // loose: 0..1, over a bump he lets his knees go: they take it up, and he comes down behind it instead of being pushed off
    let kLegs = 1, cLegs = 1, kWaist = 1, cWaist = 1, kArms = 1, cArms = 1;
    if (CHEST.on) {
      const to = intent.tense;
      s.tenseLegs += (clamp(to ? to[0] : 0, -1, 1) - s.tenseLegs) * TENSE.quick; s.tenseWaist += (clamp(to ? to[1] : 0, -1, 1) - s.tenseWaist) * TENSE.quick; s.tenseArms += (clamp(to ? to[2] : 0, -1, 1) - s.tenseArms) * TENSE.quick;
      braceAt(feel, styleOn(0, cfg.damp), s.tenseLegs); kLegs = feel[0]; cLegs = feel[1]; // his legs carry him, so his style shows half as much in them
      braceAt(feel, styleOn(1, cfg.damp), s.tenseWaist); kWaist = feel[0]; cWaist = feel[1]; braceAt(feel, styleOn(2, cfg.damp), s.tenseArms); kArms = feel[0]; cArms = feel[1];
    }
    s.roadG = CHEST.on ? s.roadG + (gEff - s.roadG) * TENSE.used : gEff; const gLegs = CHEST.on ? s.roadG + (gEff - s.roadG) * clamp(TENSE.road * kLegs, 0.2, 1) : gEff; // what his legs hold up: a bump comes before he has answered it
    let azCmd = wnV * wnV * kLegs * (hDes - s.hCom) - (2 * 0.88 * wnV) * (1 - (1 - FLEX.calm) * firm) * cLegs * s.hComV;
    // The kick: he pulls his knees up and is light (feet stay on the board). He drops only as fast as he can still stop gently above his lowest crouch: `stop` is what that takes.
    // Afterwards he stays low and light until the board has come round. Catching himself hard pressed the wheels with 1.6 times his weight: they gripped, threw him out of the turn, and the light tail whipped round past him. This holds too when the light wheels already slip.
    const stop = s.hComV < 0 ? s.hComV * s.hComV / (2 * Math.max(0.01, s.hCom - RIDER_BODY.hMin)) : 0, comes = intent.wish && !kickIn && absSlide < 0.7;
    if (kickIn > 0 && !sliding && stop < KICK.deep * gEff && s.hCom > RIDER_BODY.hMin + 0.01) azCmd = Math.min(azCmd, -gEff * clamp(0.28 + 0.30 * kickIn, 0, 0.60));
    else if (s.hComV < 0 && !intent.round && (comes || kickIn > 0)) azCmd = Math.min(azCmd, Math.max(gEff * KICK.soft, stop));
    const minLoadFrac = (0.78 - 0.50 * clamp(kickIn * 1.4, 0, 1)) * (1 - 0.85 * loose);
    // His middle swings on an arc over the board. Coming up out of a lean and over to the other side it goes over the top, and at the top he is light, the
    // lighter the quicker he crosses; caught on the other side he is heavy. That is what a short carve the other way does for a slide.
    const swung = s.arc;
    const fUpReq = Math.max(m * gLegs * minLoadFrac, m * (gLegs + azCmd)) + m * swung;

    // 2. Slide glove contact & variable tripod load sharing (EARLY reach at corner entry — no artificial 22 deg lean lockout!)
    const lowEnough = clamp((0.76 - s.hCom * cos(s.thetaLat)) / 0.24, 0, 1);
    const leanMag = Math.abs(s.thetaLat);
    // Allow touching down early (~4 deg lean or active turn/slide intent) so Coleman / toeside skaters can lean INTO the puck!
    const entryGate = clamp((Math.max(leanMag, Math.abs(leanIn) * 0.65, absSlide * 0.85, kickIn * 0.55) - 0.05) / 0.15, 0, 1);
    const reachGate = lowEnough * entryGate * clamp((sp - 1.8) / 2.2, 0, 1);
    const tipSide = (leanIn !== 0 && leanMag < 0.18 && !intent.led) ? (leanIn > 0 ? 1 : -1) : (s.thetaLat >= 0 ? 1 : -1); // the way he leans across his path, and
    // the side of the board he hangs over, where his hand is. Up to square they are the same; past it he still hangs up the hill, and the hand stays where it is; `edge` from slide_sense.js says which side that is while the slide is in his hands.
    const gloveSide = intent.edge ? intent.edge : intent.led || sliding && absSlide > 0.5 ? ((s.thetaLat * cos(bs.psi - bs.h) - s.thetaLon * sin(bs.psi - bs.h)) * fSign >= 0 ? 1 : -1) : tipSide;
    const pressCurve = gloveIn * (0.28 + 0.72 * gloveIn);
    // Only weight that hangs over the hand can rest on it: while he is still falling away from it, pushing would throw him over.
    const over = clamp(1 + ((intent.edge || tipSide) * s.balanceErr) / 0.4, 0, 1);
    // In a carve the hand only skims the road: weight on it is taken off the wheels just when they need all their grip. Riding on backwards after a slide he keeps resting on it, or he straightens up and it leaves the road.
    const rest = intent.wish || intent.edge ? 1 : CARVE.hand + (1 - CARVE.hand) * Math.max(s.will, clamp((absSlide - 0.25) / 0.2, 0, 1));
    const gloveTargetN = rest * reachGate * pressCurve * over * m * gEff * cfg.gloveMaxFrac;
    // Asymmetric human arm press: smooth press-in (+1200 N/s), crisp release back onto wheels (-1800 N/s)
    s.gloveLoad += clamp(gloveTargetN - s.gloveLoad, -1800 * DT, 1200 * DT);
    s.gloveLoad = Math.max(0, ARMS.on ? Math.min(s.gloveLoad, ARMS.press * str) : s.gloveLoad);
    s.gloveSide = s.gloveLoad > 5 ? gloveSide : 0;
    const chestOff0 = intent.led && intent.round ? -intent.round * CONTROL.palm : clamp(slide + (CHEST.on ? s.chestSeen : s.psiUpper) - s.lead, -1, 1); // going on round, the hand helps his shoulders round instead of holding them back
    const handDes = 0.06 + 0.12 * clamp(absSlide, 0, 0.9) + clamp(-chestOff0 * (bs.gloveFy > 0 || !bs.gloveFy && tipSide < 0 ? 1 : -1) * HOLD.hand, -0.75, 0.40);
    s.gloveX += clamp(handDes - s.gloveX, -2.5 * DT, 2.5 * DT);
    s.gloveY = s.gloveSide * (0.50 + 0.16 * clamp(leanMag, 0, 0.95));
    const gloveWanted = reachGate * gloveIn;

    const fLegCmd = Math.max(0, fUpReq - s.gloveLoad);
    // Each leg pushes for itself and has its own limit, lower the deeper it is bent. What one can't carry is missing under that foot.
    const legTop = LEGS.most / RIDER_BODY.fLegIso * (LEGS.squat + (1 - LEGS.squat) * clamp((s.hCom - RIDER_BODY.hMin) / 0.3, 0, 1));
    const both = hillLegForce(fLegCmd, s.hComV, str, massScale), oneMost = hillLegForce(9e9, s.hComV, str * legTop, massScale);
    s.legF0 = Math.min(both * s.share, oneMost); s.legF1 = Math.min(both * (1 - s.share), oneMost); told.legs = Math.max(s.legF0, s.legF1) / Math.max(1, oneMost);
    if (spring) { // The deck sinks by what his legs press it with along his lean, and his legs give way as it comes back. Solved for the end of the tick, or so light a thing between his feet and the road would shake.
      const F = s.legF0 + s.legF1, a = (m * (bs.latA || 0)) / Math.max(50, F), slant = Math.sqrt(1 + clamp(a * a, 0, 1.5)), D = m * 2 * 0.88 * wnV * (1 - (1 - FLEX.calm) * firm) * cLegs * slant, c = 2 * FLEX.loss * Math.sqrt(spring.k * m);
      const room = hw.ride.room(0.5 * (bs.phiF + bs.phiR)), hit = spring.stop * spring.over, moved = (k, up) => clamp((F * slant + D * flex.v + up - k * flex.z) / (c + D + k * DT), -1.5, 1.5);
      let v = moved(spring.k, 0), road = 0; if (spring.over * (flex.z + v * DT) > room) { v = moved(spring.k + hit * spring.over, hit * room); road = Math.max(0, spring.stop * (spring.over * (flex.z + v * DT) - room)); } // bottomed out: the road holds the middle of the deck up
      const z = Math.max(0, flex.z + v * DT), by = z > 0 ? clamp((spring.k * z + spring.over * road + c * v) / slant / Math.max(1, F), 0, 2.5) : 0;
      s.hComV += v - flex.v; flex.v = v; flex.z = z; hw.ride.bent = z; s.legF0 *= by; s.legF1 *= by; hw.ride.road = Math.min(road, s.legF0 + s.legF1);
    } else flex.z = flex.v = 0;
    const fLeg = s.legF0 + s.legF1;
    s.legForceN = fLeg;
    const azActual = (fLeg + s.gloveLoad) / m - gEff - swung;
    s.hComV = clamp(s.hComV + azActual * DT, -3.5, 3.5);
    s.hCom = clamp(s.hCom + s.hComV * DT, RIDER_BODY.hMin, RIDER_BODY.hMax);
    if ((s.hCom <= RIDER_BODY.hMin && s.hComV < 0) || (s.hCom >= RIDER_BODY.hMax && s.hComV > 0)) s.hComV = 0;
    s.unweight = clamp(1 - fLeg / Math.max(50, m * gEff), -0.6, 1.0);

    // 3. Weight nose to tail: further forward in a tuck, over the middle of the board in a slide.
    const tuckFwd = (1 - heightIn) * 0.075;
    // How far round he means to hold the board, and how far off it is about to be. A better rider sees it coming sooner.
    // A slide he started he goes on holding for as long as he leans into it; one he did not ask for he tries to straighten out.
    // Low in a carve he has a hand on the road too, so the hand alone doesn't mean he wants a slide.
    const asked = clamp(Math.max(kickIn, intent.wish ? gloveWanted : 0), 0, 1);
    s.will = asked > s.will ? asked : absSlide < 0.12 || Math.abs(leanIn) < 0.12 || leanIn * slide < 0 ? Math.max(asked, s.will - 0.08) : s.will;
    const wantsSlide = s.will;
    const drift = sliding * Math.max(wantsSlide, clamp((absSlide - 0.17) / 0.20, 0, 1)); // 0 in a clean carve, however hard the wheels work
    const leanSide = Math.abs(leanIn) > 0.04 ? (leanIn > 0 ? 1 : -1) : (absSlide > 0.05 ? (slide > 0 ? 1 : -1) : 0);
    // Standing up in a held check he turns his shoulders and hips back against the board, toward the road ahead (George, 2026-12-28).
    const leanSlide = absSlide > 0.1 ? (slide > 0 ? 1 : -1) : leanIn < 0 ? -1 : 1;
    const round = intent.round || 0; // bringing the board the whole way round he goes with it, his shoulders first, and nothing in him holds it back
    const turned = !round ? 0 : Math.abs(intent.turnTo) > 1 ? slide * round : PI + slide * round; // how far round it is, 0 to PI
    const check = round ? 0 : intent.looks && intent.wish ? clamp((heightIn - 0.34) / 0.2, 0, 1) * clamp((Math.abs(leanIn) - 0.4) / 0.4, 0, 1) : 0;
    const slideRate = bs.r - (bs.latA || 0) / Math.max(3, sp);
    const C = CONTROL, held = intent.turn !== undefined && !round;
    // In his hands: his shoulders go round at `turn`, and the angle he means to hold the board at goes with them a moment later. Left alone it slowly gives way to where the wheels push the board.
    s.lead += clamp((held && drift > 0 ? clamp(intent.turn * C.lead, -C.most, C.most) * drift : 0) - s.lead, -C.quick * DT, C.quick * DT);
    const start = wantsSlide * leanSide * (0.25 + 0.80 * Math.max(kickIn, Math.abs(leanIn)));
    s.follow += (s.lead - s.follow) * C.after * DT;
    const mySide = slide < 0 ? -1 : 1;
    if (!held || kickIn > 0.05 || !drift || !s.holding && (absSlide < C.from || start * mySide <= 0)) { s.hold = start; s.holding = 0; }
    else if (!s.holding) { s.hold = slide + clamp(start - slide, -0.35, 0.35); s.holding = 1; }
    else s.hold = mySide * clamp(mySide * (s.hold + (s.follow / C.lead + (slide - s.hold) * C.give * (1.3 - cfg.skill) + slideRate * clamp(C.loose * (1.3 - cfg.skill), 0, 1.2)) * DT), 0, C.max);
    const slideWant = held ? s.hold : round ? intent.turnTo : intent.slideTarget ? clamp(intent.slideTarget, -1.6, 1.6)
      : wantsSlide * leanSide * Math.min(CHECK.most, 0.25 + 0.80 * Math.max(kickIn, Math.abs(leanIn)) + CHECK.steep * check * clamp(1.3 - Math.max(0, slideRate * leanSide) / CHECK.calm, 0, 1));
    // Coming back to the middle he lets the slide go, and so he does when he throws himself over to the other side for the next one.
    const lettingGo = (1 - clamp(leanIn * leanSlide / 0.25, 0, 1)) * (1 - kickIn) * (intent.slideTarget || round ? 0 : 1);
    const holdErr = drift * (1 - lettingGo) * clamp(slideWant - slide - (0.10 + 0.08 * cfg.skill) * slideRate, -1, 1);
    s.holdErr = holdErr;
    const brakeBack = clamp((bs.lonA || 0) / G, -1.2, 0.2) * 0.035;
    const xMaxF = hw.lf * 0.66, xMaxR = -hw.lr * 0.65;
    const fast = clamp((sp - WOBBLE.from) / (WOBBLE.full - WOBBLE.from), 0, 1);
    const xCopDes = clamp((foreAftIn * 0.14 + tuckFwd + WOBBLE.weight * cfg.skill * fast) * (1 - Math.max(drift, wantsSlide)) + brakeBack, xMaxR, xMaxF);
    // His middle is not always above the middle of the pressure under his feet. Pressing harder on one foot turns him at once,
    // because the road then pushes sideways ahead of or behind him, and it also starts to tip him over the other end, so he
    // can only do it in short shoves. That is what stops or starts the turning of a slide.
    const joined = CHEST.on, toes = -(cfg.stance === -1 ? -1 : 1) * fSign, tuck = clamp((RIDER_BODY.hMax - 0.2 - s.hCom) / (RIDER_BODY.hMax - 0.2 - RIDER_BODY.hMin - 0.08), 0, 1), restAt = toes * (CHEST.tall + (CHEST.low - CHEST.tall) * tuck);
    if (joined) {
      if (s.end !== fSign && absSlide > 0.5) { const over = s.hipsAt * toes < 0 ? toes * PI : 0; s.psiUpper += over; s.hipsAt += over; } // counted from the other end now
      else if (s.end !== fSign || !s.hipsAt) { s.hipsAt = toes * CHEST.hips; s.psiUpper = restAt; s.psiPelvis = (restAt - s.hipsAt) * CHEST.roll; }
      const onRound = Math.max(clamp(3 * s.lead * (slide < 0 ? -1 : 1), 0, 1), clamp((absSlide - 1.35) * 5, 0, 1)) * drift; // going on round to square and past it his hips close again: open to the road they hold the board back
      const back = clamp(toes * CHEST.hips - drift * clamp(clamp(slide + toes * CHEST.hips, -2.2, 2.2) - toes * 0.35, -CHEST.open, CHEST.open) * (round ? 0 : 1 - onRound) - s.hipsAt, -CHEST.settle * DT, CHEST.settle * DT) * (absSlide < 1 ? 1 : onRound); s.hipsAt += back;
    }
    if (s.end !== fSign) { // the other end leads now: slid round he hasn't moved, but put down riding switch he already stands that way
      s.end = fSign;
      if (absSlide > 0.5) { s.xCop = -s.xCop; s.share = 1 - s.share; const f = s.legF0; s.legF0 = s.legF1; s.legF1 = f; if (ARMS.on) swapArms(s); }
    }
    const tyreFy = fSign * ((bs.fyBoard || 0) - (bs.gloveFy || 0));
    const roadAt = -clamp(slide, -RIDER_BODY.maxWaistYaw - RIDER_BODY.maxPelvisYaw, RIDER_BODY.maxWaistYaw + RIDER_BODY.maxPelvisYaw);
    // Where he means his chest to point, left alone: down the road as far as his hips and waist let it, and rolling along as he stands.
    const chestTo = joined ? s.hipsAt + clamp((1 - drift) * restAt + drift * roadAt * (slide * toes < 0 ? CHEST.heels : 1) - s.hipsAt, -1.4, 1.4) : 0;
    if (joined) s.chestSeen = s.psiUpper - chestTo + drift * roadAt;
    const chestOff = clamp(joined ? s.psiUpper - chestTo - s.lead : slide + s.psiUpper - s.lead, -1, 1), chestSpin = s.wUpper - (bs.latA || 0) / Math.max(3, sp);
    const shove = round ? round * ROUND.shove * clamp(intent.led ? (clamp((intent.turn || 0) * round, turned > PI / 2 ? C.past : C.over, C.fast[0] + (C.fast[1] - C.fast[0]) * clamp((s.hCom - 0.5) / 0.3, 0, 1)) * clamp((PI - turned - C.stop[0]) / C.stop[1], C.stop[2], 1) - slideRate * round) / C.even : ((intent.turnTo - slide) * round - (ROUND.brake[intent.more ? 1 : 0] + (intent.more ? 0 : ROUND.fast * clamp((sp - 8) / 8, 0, 1))) * slideRate * round) / 0.6, -1, 1) * clamp(1 - (s.thetaLat * round - ROUND.wait - (intent.led ? C.hand * clamp((0.62 - s.hCom) / 0.12, 0, 1) : 0)) * clamp((turned - 1) * 2, 0, 1) / 0.2, -1, 1) * clamp(tyreFy / 200, -1, 1) : clamp(-Math.max(drift, kickIn) * (1 - Math.abs(twistIn)) * (1 + (CHECK.turn - 1) * check) * (chestOff * HOLD.turned + chestSpin * HOLD.spin) * clamp(tyreFy / 200, -1, 1) + 0.3 * clamp(intent.press ?? 0, -1, 1), -0.3 - CHECK.shove * check, 0.3 + CHECK.shove * check);
    // 3b. Where he balances, across his path and along it: the lean at which the push of the road goes through his middle.
    const hEff = Math.max(0.42, s.hCom), weightT = m * gEff * hEff;
    const gloveRestT = -(s.gloveSide ? tipSide : 0) * s.gloveLoad * Math.abs(s.gloveY);
    const eqA = G * cos(roadBank), balB = (bs.latA || 0) + G * sin(roadBank), balR = Math.sqrt(eqA * eqA + balB * balB);
    const balSin = clamp(-gloveRestT / (m * hEff) / Math.max(1, balR), -0.82, 0.82);
    const handLean = atan(balSin / Math.sqrt(Math.max(0.05, 1 - balSin * balSin))), thetaBalNow = atan(balB / Math.max(1, eqA)) + handLean;
    const tipping = clamp((s.thetaLat - thetaBalNow - s.balanceErr) / DT, -TIPPING.most, TIPPING.most); // rad/s, how fast he goes off balance
    s.balanceErr = s.thetaLat - thetaBalNow;
    const cr = cos(bs.psi - bs.h), sr = sin(bs.psi - bs.h);
    const brakeA = (bs.fxBoard * cr - bs.fyBoard * sr) / (m + (hw.mass || 0)); // m/s2 along his path, + forward
    const handAt = (s.gloveX * fSign) * cr - (s.gloveY * fSign) * sr; // m the hand is ahead of his feet, along his path
    const handLonT = -s.gloveLoad * handAt;
    const lonBal = atan(brakeA / gEff) - clamp(handLonT / weightT, -0.5, 0.5);
    s.lonErr = s.thetaLon - lonBal;
    // The board's own two directions: along it he has the whole stance to stand on, across it only the width of his feet.
    const alongLon = cr * fSign, alongLat = sr * fSign, off = (lon, lat) => hEff * (lon * alongLon + lat * alongLat);
    s.xCom = off(s.lonErr, s.balanceErr); s.xComV = off(s.thetaLonV, s.thetaLatV);
    // Each shove tips him towards the other end, so in the last third of the way to that end he can shove less and less.
    const room = shove < 0 ? (xMaxF - s.xCom) / (xMaxF - xCopDes + 0.01) : (s.xCom - xMaxR) / (xCopDes - xMaxR + 0.01);
    const turnShove = shove * clamp(3 * room, 0, 1) * (round ? 1 : 1 - drift);
    // In a slide the wheels push square to the board and nothing pushes along it, so the board has to lie across the way he leans. If his middle is off
    // towards one end, or on its way there, he turns the board under it with his feet; a little too far to stop it, or to go round to the angle he wants.
    const way = slide < 0 ? -1 : 1, leanOut = hEff * Math.max(0.3, Math.sqrt(s.thetaLon * s.thetaLon + s.thetaLat * s.thetaLat)), turnWay = (bs.latA || 0) / Math.max(3, sp);
    const goTo = -way * TURN.round * leanOut * clamp(slideWant - slide, -0.6, 0.6) * (1 - lettingGo);
    const under = round ? 0 : -way * TURN.under[0] * clamp((s.xCom + hEff * TURN.under[1] / G * (s.xComV - goTo)) / leanOut, -1, 1) - TURN.calm * (bs.r - turnWay + way * s.xComV / leanOut);
    // Pressing a little to one side of his middle turns all of him: that is for his chest, to keep it where he looks.
    const bodyTurn = -massScale * (TURN.chest[0] * chestOff + TURN.chest[1] * chestSpin), side = Math.abs(tyreFy) < 150 ? (tyreFy < 0 ? -150 : 150) : tyreFy;
    const pressSide = clamp(bodyTurn / side, -0.12, 0.12);
    const footTurn = (s.xCop - s.xCom) * tyreFy;

    // 4. Lateral Board Push-Out DOF (yOut, yOutV) — THE real Coleman / stand-up slide kick without spinning shoulders!
    // In a RIGHT turn/slide (steerDir = +1), rider's legs kick the board OUTSIDE LEFT (yOut < 0) underneath their COM.
    // Exact kinematics: board wheel velocity gets +yOutV -> immediately increases slip angle alpha past alphaPeak!
    const steerDir = leanSide;
    const pushOutAmp = clamp(kickIn * KICK.out, 0, RIDER_BODY.maxPushOut);
    const yOutDes = -steerDir * pushOutAmp * clamp((sp - 1.5) / 2, 0, 1);
    const wnOut = 11.0 + 7.0 * kickIn;
    const yOutAcc = clamp(wnOut * wnOut * (yOutDes - s.yOut) - (2 * 0.85 * wnOut) * s.yOutV, -22, 22);
    s.yOutV = clamp(s.yOutV + yOutAcc * DT, -3.2, 3.2);
    s.yOut = clamp(s.yOut + s.yOutV * DT, -RIDER_BODY.maxPushOut, RIDER_BODY.maxPushOut);
    if (Math.abs(s.yOut) >= RIDER_BODY.maxPushOut - 1e-4) s.yOutV *= 0.25;

    // 5. Inverted-Pendulum Lateral Balance (coupled to ACTUAL board latA, road bank, glove tripod & push-out!)
    // Real skaters lean in step with the turn's true centrifugal support `thetaBalNow` plus a bounded lead-in lean
    // (you cannot lean 45 deg before the trucks actually build lateral G, or gravity instantly drops you!).
    // The hand lets him lean further and ask for more in a slide. In a carve the wheels must carry the turn: leaning past that only tips him in.
    const carving = intent.wish ? 0 : 1 - drift, hand = gloveWanted * (1 - carving);
    const maxLatG = (1.05 + 0.35 * hand) * clamp((hw.holds ? hw.holds() : hw.wheel.muPeak) / 1.25, 0.72, 1.25);
    const maxTurnLatG = clamp((sp * sp * hw.turnGain * 0.30) / G, 0.14, maxLatG);
    const targetLatA = leanIn * Math.min(maxLatG, maxTurnLatG) * G;
    s.latDes = targetLatA;

    const maxLeanLim = s.gloveLoad > 10 && carving === 0 ? RIDER_BODY.maxLeanGlove : RIDER_BODY.maxLeanNoGlove;

    // Lead-in lean target: rider's body dynamically tracks the true centrifugal+bank+glove equilibrium `thetaBalNow`
    // plus a small physical hip-initiation lean (never runs away ahead of the board's real bushing grip!)
    // He feels where his balance point is a moment late; the less skilled he is, the later (up to 150 ms in a slide) [ASSUMED].
    const grip = intent.slideTarget ? 0 : 1 - drift; // 1 in a clean carve, 0 in a slide and from the moment he is asked for one
    const leadInRad = (1 + (TURN.lead - 1) * (1 - grip)) * clamp(leanIn * 0.10 + kickIn * steerDir * 0.14 + gloveWanted * steerDir * 0.16 * (intent.slideTarget ? 1 : drift), -0.32, 0.32);
    s.balFelt += (thetaBalNow - s.balFelt) / (1 + (0.15 + (CARVE.felt - 0.15) * grip) * (1 - cfg.skill) / DT);
    // In a carve he knows the turn he is about to make and goes there with his body first.
    // Crossing over for a slide he aims lower the faster he is moving, or he is past his balance before the board has come round.
    const crossTo = intent.lead === undefined ? 9 : clamp(AHEAD.cross[0] - AHEAD.cross[1] * Math.max(0, targetLatA < 0 ? -s.thetaLatV : s.thetaLatV), 0, 9);
    const planned = clamp((atan(clamp(targetLatA / G, -crossTo, crossTo)) - s.balFelt) * CARVE.ahead, -0.5, 0.5) * grip;
    // The further round the board comes, the more its wheels brake and the less they push him sideways. He knows that is coming, and doesn't lean out
    // for the shove at the start of a slide as if it would last.
    const roundTo = round ? clamp(turned + ROUND.look, 0, PI) : clamp(Math.abs(slide + slideRate * AHEAD.round) + Math.max(0, s.lead * (slide < 0 ? -1 : 1)) * C.see, 0, s.lead * slide > 0 ? 2.4 : 1.4), roundSide = round || (slide < 0 ? -1 : 1);
    const soonLat = (intent.looks && intent.wish ? drift : 0) * (round ? 1 : AHEAD.across) * (0.4 + 0.6 * cfg.skill) * (roundSide * atan(HILL.mu * cos(roundTo)) + handLean - s.balFelt);
    const thetaDes = clamp(s.balFelt + leadInRad + planned + soonLat + xCopDes * alongLat / hEff, -maxLeanLim, maxLeanLim);

    const iPend = m * hEff * hEff * 1.08;
    // What tipping him takes, across his path and along it, and how fast that changes: the spin he has stays when he pulls in or reaches out, so he tips faster or slower for it.
    let iLat = iPend, iLon = iPend, grewLat = 0, grewLon = 0;
    if (HEFT.on) {
      heft(own, s, slide, toes, m); iLat = m * hEff * hEff + own[0]; iLon = m * hEff * hEff + own[1];
      if (HEFT.turns) { // where his limbs go in the next moment says how fast it changes, so nothing of it has to be kept in a save
        const soon = HEFT.soon; then.hCom = s.hCom + s.hComV * soon; then.psiUpper = s.psiUpper + (s.wUpper - bs.r) * soon; for (const k of ARM_KEYS) then[k] = s[k] + s[k + 'V'] * soon;
        heft(own, then, slide + slideRate * soon, toes, m); const grow = m * (then.hCom * then.hCom - s.hCom * s.hCom);
        grewLat = clamp((m * hEff * hEff + grow + own[0] - iLat) / soon, -9 * iLat, 9 * iLat) * s.thetaLatV; grewLon = clamp((m * hEff * hEff + grow + own[1] - iLon) / soon, -9 * iLon, 9 * iLon) * s.thetaLonV;
      }
    }
    heavy[0] = iLat; heavy[1] = iLon; middle[0] = by(HEFT.up, hEff); middle[1] = HEFT.fwd;
    const knows = ARMS.expects[0] + ARMS.expects[1] * cfg.skill, slowLat = HEFT.on ? Math.sqrt(iLat / (m * G * hEff)) : Math.sqrt(hEff / G); // s, how slowly he tips by himself
    const gravLeanT = m * G * hEff * sin(s.thetaLat - roadBank);
    const centripT = -m * (bs.latA || 0) * hEff * cos(s.thetaLat);
    // Shoving the board out to one side leaves his middle where it was, so he leans the other way by just as much.
    const pushReactT = -m * yOutAcc * hEff;
    const deckHalfW = (hw.deck.widthMid || 0.22) * 0.48;
    const maxFootRollT = fLeg * deckHalfW + RIDER_BODY.tauAnkleMax * str;
    // His hand on the board: N it can pull up with, as far as his legs can still push against it, and what that is worth across the board (+ right) and along it (+ to the leading end), Nm
    const hold = PULL.on && !footBrakeIn ? PULL.at[intent.grab] : null, has = hold ? clamp(intent.grabbed ?? 1, 0, 1) : 0, pullMost = hold ? Math.min(PULL.up * has * str * massScale, Math.max(0, 2 * oneMost - fLeg)) : 0;
    const pullX = hold ? hold[1] : 0, pullY = hold ? hold[2] * toes : 0, reachY = pullY ? Math.abs(pullY) + deckHalfW : 0, reachX = Math.abs(pullX) > 0.2 ? Math.abs(pullX) : 0; let pullN = 0;
    const handR = PULL.balance * (pullY > 0 ? pullMost * reachY : 0), handL = PULL.balance * (pullY < 0 ? pullMost * reachY : 0);
    // Multi-segment human hip-hinge + waist balance authority (tightrope reflex beyond pure ankle leverage,
    // bounded by rider strength so extreme slide/bump errors still create genuine balance risk!)
    const hipsT = m * G * hEff * HIPS * str, acrossT = maxFootRollT + m * G * hEff * CARVE.reach * grip * str + hipsT, alongT = fLeg * (hw.feet ? hw.feet.half : LEGS.at) * LEGS.edge + hipsT;
    let hipR = hipsT, hipL = hipsT; const bend = POWER.on ? hipPower(hips, s.hCom, s.swingSV * toes, m, str) : null; // Nm with which he can hold himself when he goes over to the right, and to the left: his trunk goes on that way
    if (bend) { hipR = toes > 0 ? bend[0] : bend[1]; hipL = toes > 0 ? bend[1] : bend[0]; }
    const acrossR = acrossT - hipsT + hipR + handL, acrossL = acrossT - hipsT + hipL + handR; can[0] = acrossR; can[1] = acrossL; can[2] = alongT;
    const maxBodyBalT = Math.min((bend ? Math.min(acrossR, acrossL) : acrossT) / Math.max(0.05, Math.abs(cr)), alongT / Math.max(0.05, Math.abs(sr))); // the most he can do straight across his path

    const wnBal = (QUICK.slide[0] + QUICK.slide[1] * cfg.skill) * (1 + C.nimble * (intent.led ? 1 : clamp(s.lead * slide * 4, 0, 1))) * (1 - grip) + (QUICK.carve[0] + QUICK.carve[1] * cfg.skill) * grip;
    const zetaBal = 0.96;
    const toLean = clamp(wnBal * wnBal * (thetaDes - s.thetaLat) - 2 * zetaBal * wnBal * s.thetaLatV, -14, 14);
    // He throws himself into a turn only as hard as he can still catch: where his middle is heading stays within reach of his balance, now or in the
    // turn he is about to make. At walking pace the board hardly turns, so there he may lean only a little.
    const heading = s.thetaLat + s.thetaLatV * slowLat, turnBal = atan(targetLatA / G) * grip, reachLat = (CATCH.reach[0] + CATCH.reach[1] * clamp((sp - CATCH.trust[0]) / CATCH.trust[1], 0, 1)) * maxBodyBalT / (m * G * hEff);
    const tooFar = heading - clamp(heading, Math.min(s.balFelt, turnBal) - reachLat, Math.max(s.balFelt, turnBal) + reachLat);
    const thetaDDDes = clamp(toLean - CATCH.pull * tooFar, -14, 14);
    const tauNeed = iLat * thetaDDDes - (gravLeanT + centripT + gloveRestT + pushReactT - knows * grewLat);
    // His arms help: held to one side their weight pulls him that way, and throwing them there pushes the rest of him the other way.
    // Close to the body they can do little of either. A new rider moves them later and slower.
    const armM = m * RIDER_BODY.armShare, reach = RIDER_BODY.armReach * (0.2 + 0.8 * s.armSpread), wnArm = 6 + 8 * cfg.skill;
    const armWant = reach * clamp((thetaDes - s.thetaLat) / 0.25, -1, 1);
    const armAcc = clamp(wnArm * wnArm * (armWant - s.armSide) - 1.8 * wnArm * s.armSideV, -12, 12);
    s.armSideV += armAcc * DT;
    s.armSide = clamp(s.armSide + s.armSideV * DT, -RIDER_BODY.armReach, RIDER_BODY.armReach);
    const armT = (KNEES.on ? s.hipT : 0) + (ARMS.on ? s.armLat : armM * (G * s.armSide - armAcc * hEff)); // with real joints: what swinging them has just given him
    const most = (across) => Math.min(across / Math.max(0.05, Math.abs(cr)), alongT / Math.max(0.05, Math.abs(sr))); // with the hand he can do more to one side than to the other
    const tauWant = hold ? clamp(tauNeed - armT, -most(alongLon > 0 ? acrossR : acrossL), most(alongLon > 0 ? acrossL : acrossR)) : clamp(tauNeed - armT, -maxBodyBalT, maxBodyBalT);

    // 5b. The same pendulum along his path. Only forces at the road tip him (the wind pushes on his middle); one on the hand has its own arm.
    s.lonFelt += (lonBal - s.lonFelt) / (1 + (0.03 + 0.12 * (1 - cfg.skill) + HILL.easy[0] * grip) / DT);
    // Letting go, he comes up first: the braking is about to end.
    const soonLon = intent.looks ? (intent.wish ? -atan(HILL.mu * Math.abs(sin(clamp(slide + slideRate * AHEAD.brake[0], -1.4, 1.4)))) : 0)
      : -atan(HILL.mu * Math.abs(sin(slideWant))) * clamp(Math.max(wantsSlide, intent.slideTarget ? 1 : 0), 0, 1);
    const lonDes = clamp(s.lonFelt + (intent.looks ? AHEAD.brake[1] : HILL.ready) * cfg.skill * (soonLon - s.lonFelt) + 0.3 * clamp(intent.leanBack ?? 0, -1, 1) + xCopDes * alongLon / hEff, -maxLeanLim, 0.35);
    const wnLon = (QUICK.back[0] + QUICK.back[1] * cfg.skill) * (1 - HILL.easy[1] * grip);
    const lonFree = (m * gEff * hEff * sin(s.thetaLon) - m * brakeA * hEff * cos(s.thetaLon) + handLonT + (ARMS.on ? s.armLon : 0) - grewLon) / iLon;
    const lonWant = clamp(wnLon * wnLon * (lonDes - s.thetaLon) - (1.9 * grip + QUICK.back[2] * (1 - grip)) * wnLon * s.thetaLonV, -14, intent.looks && !intent.wish && absSlide > 0.3 ? AHEAD.rise : 14), needLon = (lonWant - lonFree) * iLon - (1 - knows) * grewLon;

    // 5c. What his feet, hips and waist make of it. Along the board he shifts the load from leg to leg, which takes a moment, and across it he has the
    // width of his feet and his ankles. A shove on one foot that is to turn the board tips him as well, and his hips have to make up for it.
    const wantAlong = needLon * alongLon + tauWant * alongLat, wantAcross = tauWant * alongLon - needLon * alongLat;
    const swingWas = s.swingSV;
    // First his feet and ankles, then the board moved under him, and what is still missing his trunk does: pushed one way at the hips it swings the other
    // way, which holds him only as long as it still has room to swing.
    const place = iPend * LEGS.place * str, placeAcross = place * clamp(Math.max(sliding, 1.4 * s.unweight), 0, 1);
    const feetAlong = -fLeg * s.xCop, feetAcross = clamp(wantAcross, hipsT - acrossT, acrossT - hipsT), restAlong = wantAlong - feetAlong, restAcross = wantAcross - feetAcross;
    const movedAlong = clamp(restAlong, -place, place), movedAcross = clamp(restAcross, -placeAcross, placeAcross);
    const footAt = hw.feet ? hw.feet.half : LEGS.at, footMid = hw.feet ? hw.feet.mid : 0; // he balances over the middle between his feet, wherever on the board that is (hw.feet: half his stance and its middle, m, + to the nose; none: LEGS.at either side)
    const ownAlong = feetAlong + movedAlong + swing('swingA', clamp(restAlong - movedAlong, -hipsT, hipsT), hipsT, hipsT, bend ? -POWER.side : -TRUNK.room, bend ? POWER.side : TRUNK.room);
    // An end of the board pulled up holds him too, but it takes load off those wheels and the road then turns the board. So that is the last thing he does, and only as far as the board feels it: no more than board_sim.js lets the load shift
    const deckN = fLeg + hw.mass * G * (bs.bears ?? 1), loadAt = s.xCop * fSign + footMid, tip = pullX < 0 ? -1 : 1;
    const lift = hold && reachX && !reachY ? clamp(-PULL.balance * clamp((wantAlong - ownAlong) * tip, 0, pullMost * reachX) * tip * fSign / Math.max(60, deckN), Math.min(0, LOAD[0] * hw.wheelbaseAxle - hw.lr - loadAt), Math.max(0, LOAD[1] * hw.wheelbaseAxle - hw.lr - loadAt)) : 0; // m the load moves, + to the nose
    const handAlong = lift ? -lift * fSign * deckN : 0, gotAlong = ownAlong + handAlong;
    const ownAcross = feetAcross + movedAcross + (bend ? swing('swingS', clamp(restAcross - movedAcross, -hipR, hipL), hipL, hipR, toes > 0 ? -bend[3] : -bend[2], toes > 0 ? bend[2] : bend[3]) : swing('swingS', clamp(restAcross - movedAcross, -hipsT, hipsT), hipsT));
    const handAcross = hold ? clamp(wantAcross - ownAcross, -handL, handR) : 0, gotAcross = ownAcross + handAcross; // the rail too holds him up only when nothing else does: what it holds rolls the board under him
    if (hold) { pullN = reachY ? Math.abs(handAcross) / reachY : reachX ? Math.abs(handAlong) / reachX : 0; told.legs = (Math.max(s.legF0, s.legF1) + pullN / 2) / Math.max(1, oneMost); }
    // Where he presses: over his middle, and off it to turn. More weight on the foot in front holds the board further round.
    const stand = round ? 0 : (1 - lettingGo) * (1 + CHECK.stand * check) * clamp(TURN.stand[0] * (Math.abs(slideWant) - Math.abs(slide + TURN.stand[2] * slideRate)), -TURN.stand[1], TURN.stand[1]);
    const pressAt = s.xCom + turnShove + (pressSide + stand + 0.3 * clamp(intent.press ?? 0, -1, 1)) * drift;
    s.share += (clamp(0.5 + pressAt / (2 * footAt), 0.5 - 0.5 * LEGS.edge, 0.5 + 0.5 * LEGS.edge) - s.share) * LEGS.lag;
    s.xCop = footAt * (s.legF0 - s.legF1) / Math.max(60, fLeg);
    const tauBody = gotAlong * alongLat + gotAcross * alongLon, tauLeanCtrl = tauBody + armT;
    const thetaDD = (gravLeanT + centripT + gloveRestT + pushReactT + tauLeanCtrl - grewLat) / iLat;
    // W: what his balance takes for granted beyond what feet can press on a deck this wide (CARVE.reach). It holds him up, but nothing pays for it, so it may not drive the board (PUMP)
    const feetLat = feetAcross * alongLon + feetAlong * alongLat, unpaid = (feetLat - clamp(feetLat, -maxFootRollT, maxFootRollT)) * s.thetaLatV;
    s.thetaLatV = clamp(s.thetaLatV + thetaDD * DT, -5.5, 5.5);
    s.thetaLat = clamp(s.thetaLat + s.thetaLatV * DT, -maxLeanLim, maxLeanLim);
    if (Math.abs(s.thetaLat) >= maxLeanLim - 1e-4) s.thetaLatV *= 0.5;
    const gotLon = gotAlong * alongLon - gotAcross * alongLat;
    s.thetaLonV = clamp(s.thetaLonV + (lonFree + gotLon / iLon) * DT, -5.5, 5.5);
    s.thetaLon = clamp(s.thetaLon + s.thetaLonV * DT, -1.2, 1.2);
    if (Math.abs(s.thetaLon) >= 1.2 - 1e-4) s.thetaLonV = 0;
    s.arc += ARC * (clamp(-hEff * (s.thetaLatV * s.thetaLatV * cos(s.thetaLat) + thetaDD * sin(s.thetaLat) + s.thetaLonV * s.thetaLonV * cos(s.thetaLon) + (lonFree + gotLon / iLon) * sin(s.thetaLon)), -0.8 * G, 0.8 * G) - s.arc);
    // Where his middle is heading (lean plus speed over the pendulum's own rate) against the farthest he can still push from, along the board and across it.
    const fall = Math.sqrt(hEff / gEff), goLat = s.thetaLat - thetaBalNow + s.thetaLatV * (HEFT.on ? Math.sqrt(iLat / (m * gEff * hEff)) : fall), goLon = s.thetaLon - lonBal + s.thetaLonV * (HEFT.on ? Math.sqrt(iLon / (m * gEff * hEff)) : fall);
    const gone = weightT * Math.max(Math.abs(goLon * alongLon + goLat * alongLat) / alongT, Math.abs(goLat * alongLon - goLon * alongLat) / (bend || hold ? (goLat * alongLon > goLon * alongLat ? acrossR : acrossL) : acrossT)) / Math.max(1e-6, Math.abs(goLat), Math.abs(goLon));
    can[5] = goLat * alongLon - goLon * alongLat; can[6] = goLon * alongLon + goLat * alongLat; can[7] = weightT; can[8] = iLat; can[9] = iLon; can[10] = alongLon; can[11] = alongLat;
    s.tipLat = clamp(goLat * gone, -9, 9); s.tipLon = clamp(goLon * gone, -9, 9);

    // 6. DIRECT PHYSICAL WEIGHT-DISTRIBUTION RAIL TORQUES (front & rear independent! ZERO inverse kBush cancellation!)
    // Exact Newtonian statics: in steady balanced cornering (theta == thetaBalNow), gravity and centrifugal force cancel
    // along the body axis, so static theta applies ZERO runaway torque! Rail torque comes strictly from:
    //   - `footPress`: conscious foot COP rail pressure (gentle Newtonian taper: ~62 Nm @ 4.5 m/s -> ~44 Nm @ 15 m/s)
    //   - `balCatch`: pure negative-feedback stabilization on `balanceErr = theta - thetaBalNow` (prevents highside & lowside!)
    //   - NEVER divides by or cancels `hw.front.bush.k1` / `hw.turnGain` — bushing durometer & split geometry stay 100% real!
    const vSafe = Math.max(2.5, sp);
    const railLeverage = m * G * deckHalfW; // ~93 Nm for 90.7 kg rider
    const speedSens = clamp(11.8 / (vSafe + 10.2), 0.50, 0.80);
    // Nobody turns in, or out again, faster than his body gets there: the rail only runs a little ahead of how far he leans.
    const leans = clamp((s.thetaLat - roadBank) / Math.max(0.15, atan(Math.min(maxLatG, maxTurnLatG))), -1, 1);
    // Crossing over for a slide he holds the rail back: the board carves out from under him and takes his body across.
    // (He keeps the old rail then until he is over: the harder he carved, the more it throws him across.)
    const lead = intent.lead ?? CARVE.lead[0], out = intent.lead ?? CARVE.lead[1], first = leanIn > leans ? Math.min(leanIn, leans + (leans < 0 ? out : lead)) : Math.max(leanIn, leans - (leans > 0 ? out : lead));
    const rail = leanIn + (first - leanIn) * grip;
    // When the board starts to drift though nobody asked for a slide, he lets go of it.
    const easeTo = 1 - clamp((absSlide - CARVE.slip[0]) / CARVE.slip[1], 0, 1);
    s.ease += (easeTo - s.ease) * (grip > 0 ? CARVE.feet[easeTo > s.ease ? 1 : 0] : 1);
    const footPress = rail * (1 - grip + s.ease * grip) * (railLeverage * 0.94 * speedSens);
    const ahead = (1 - Math.max(wantsSlide, sliding, gloveWanted, clamp(3 * kickIn, 0, 1))) * TIPPING.ahead * clamp(cfg.skill / TIPPING.learnt, 0, 1) * clamp((sp - TIPPING.from) / (TIPPING.full - TIPPING.from), 0, 1)
      * clamp(((bs.fakie ? hw.rear.tanTheta / hw.front.tanTheta : hw.front.tanTheta / hw.rear.tanTheta) - TIPPING.leads[0]) / (TIPPING.leads[1] - TIPPING.leads[0]), 0, 1);
    const balCatch = (s.balanceErr + ahead * tipping) * (railLeverage * 0.38 * speedSens) * (1 - 0.65 * sliding);
    // During slide kick/entry or active glove/deep slide, dig the turning rail to hold breakaway;
    // when releasing lean after a slide, steer front truck toward travel vector to hook up crisply!
    const activeSlideIntent = wantsSlide;
    const upAgain = intent.looks && !intent.wish ? clamp(1 - (Math.max(-s.thetaLon, Math.abs(s.thetaLat)) - AHEAD.up[0]) / AHEAD.up[1], 0, 1) : 1; // body first, then the board
    const hookupSteer = upAgain * lettingGo * clamp((absSlide - 0.04) / 0.15, 0, 1);
    const kickMore = clamp((slideWant - slide) * steerDir / 0.35, 0, 1); // he stops kicking once it is round far enough
    // On a board that stands up more against a turn the same kick would do less: he knows his board and digs in harder.
    const dig = 1 + 1.5 * (clamp(0.5 * (hw.front.leverArm + hw.rear.leverArm) / 0.048, 1, 2) - 1); // 48 mm: the arm of the race board he learnt on
    const railDigT = kickIn * (1 - 0.55 * sliding) * (railLeverage * 0.40) * dig * steerDir
                   + sliding * activeSlideIntent * leanIn * (16.0 + 12.0 * gloveWanted) * massScale
                   - hookupSteer * clamp(slide * 46.0, -48, 48);
    // Passive human ankle roll damping (prevents high-frequency flutter without erasing bushing feel)
    const ankles = 1 + (WOBBLE.ankles[0] + WOBBLE.ankles[1] * cfg.skill - 1) * grip * fast;
    const tauAnkleDamp = -12.0 * ankles * phiVelTravel;
    const footRollTot = clamp(footPress + balCatch + railDigT + tauAnkleDamp, -maxFootRollT, maxFootRollT);

    // Exact linear weight distribution split between FRONT foot and REAR foot!
    // Front weight share comes physically from xCop along wheelbase; pressing harder (|leanIn| > 0.55) engages rear rail too!
    const frontWeightShare = clamp((hw.lr + s.xCop * fSign + footMid) / hw.wheelbaseAxle, 0.22, 0.82);
    // Active rear engagement rises when rider presses deep into a carve or shifts weight back
    const rearEngage = clamp(1 - frontWeightShare + 0.14 * Math.max(0, Math.abs(leanIn) - 0.45), 0.18, 0.78);
    const frontEngage = 1 - rearEngage;
    // Each foot feels its own two wheels: when one goes light he presses that rail, so all four stay down while he can manage it.
    const plantF = lightSide(bs.nFL, bs.nFR) * frontWeightShare, plantR = lightSide(bs.nRL, bs.nRR) * (1 - frontWeightShare);
    const plant = drift * fSign * HOLD.plant * railLeverage;
    let tauFootF = footRollTot * frontEngage - plantF * plant;
    let tauFootR = footRollTot * rearEngage - plantR * plant;
    const legDamp = (11 + 14 * clamp(fLeg / (m * G), 0.2, 1.5)) * ankles * (0.5 + 0.5 * cLegs);
    if (KNEES.on) { // all of it seen from the nose, so that nothing jumps when the other end leads
      const K = KNEES, load = clamp(fLeg / (0.5 * m * G), 0, 1), turned = clamp(s.hipOff, -0.5, 0.5) * K.half, w = K.hold[0] * Math.sqrt(kLegs), across = (s.swingSV - swingWas) / DT;
      s.hipGo += (K.first * clamp(1.6 * (rail - leans), -1, 1) * grip * fSign - s.hipGo) * K.gently; const go = s.hipGo;
      const outF = s.hipX + turned, outR = s.hipX - turned, pullF = K.knee * outF * frontEngage * 2, pullR = K.knee * outR * rearEngage * 2; // N m the hips put on each shin
      s.feltF += (pullF - s.feltF) * K.feels; s.feltR += (pullR - s.feltR) * K.feels; // he feels them pull and holds against it, a moment late
      const hipA = clamp(w * w * (go - s.hipX) - 2 * K.hold[1] * w * cLegs * s.hipXV - (1 - K.feet) * yOutAcc * fSign - K.trunk * across * fSign - (pullF + pullR) / (0.85 * m * K.weight), -40, 40);
      s.hipXV = clamp(s.hipXV + hipA * DT, -2, 2); s.hipX += s.hipXV * DT; if (Math.abs(s.hipX) > K.out) { s.hipX = clamp(s.hipX, -K.out, K.out); s.hipXV *= 0.4; }
      s.hipT = m * K.weight * K.high * hipA * fSign;
      const leg = (k, pull) => { // the knee off the place his foot and his muscles have for it. A deck that snaps away under it is in the board already (footRollDamp)
        const v = s[k + 'V'];
        s[k + 'V'] = clamp(v + ((pull - K.stiff * kLegs * massScale * s[k] - K.damp * cLegs * massScale * v) / (K.shin * massScale)) * DT, -6, 6);
        s[k] = clamp(s[k] + s[k + 'V'] * DT, -K.most, K.most);
        return (K.stiff * kLegs * s[k] + K.damp * cLegs * s[k + 'V']) * massScale * load;
      };
      tauFootF = clamp(tauFootF + leg('kneeF', pullF - s.feltF) * fSign, -maxFootRollT, maxFootRollT); tauFootR = clamp(tauFootR + leg('kneeR', pullR - s.feltR) * fSign, -maxFootRollT, maxFootRollT);
    }
    if (handAcross) { tauFootF -= PULL.edge * handAcross * frontEngage; tauFootR -= PULL.edge * handAcross * rearEngage; } // what pulls him to one side rolls the board to the other
    s.footRollTorque = footRollTot;
    s.footRollTorqueF = tauFootF;
    s.footRollTorqueR = tauFootR;

    // 7. Linear Superposition of Board Yaw Torques:
    //    (A) Direct Back-Foot Lateral Kick Couple (NO shoulder spinning required for Coleman / checks!)
    //    (B) 2-Segment Upper-Body Angular Momentum Conservation (for explicit twistTarget / 180s / slide stabilization!)
    // (A) Back-foot lateral kick force on the unloaded tail: pushing tail outward (-steerDir) yields +steerDir yaw torque!
    //     Physically speed-limited by leg kick velocity (~4.0 rad/s) so board NEVER helicopters 540 deg under your feet!
    const kickSnap = clamp(kickIn * 1.15 + Math.max(0, -yOutAcc * steerDir) * 0.045, 0, 1.35);
    const kickSpeedCap = clamp(1 - (bs.r * steerDir) / 3.4, 0, 1);
    const kickShare = 1 - 0.55 * Math.abs(twistIn); // avoids double-counting when torso twist is already driving board yaw
    const tauBackFootKick = steerDir * kickSnap * kickSpeedCap * kickMore * kickShare * (KICK.turn * massScale * str) * clamp((sp - 2) / 2, 0, 1);
    // While holding a slide with glove/lean, gentle back-foot push trims the drift angle; releasing lean pulls tail back cleanly!
    const tauSlideTrim = sliding * activeSlideIntent * (
      steerDir * Math.abs(leanIn) * (18.0 + 16.0 * gloveWanted) * massScale * kickMore * kickSpeedCap
    ) - hookupSteer * clamp(slide * 65.0 * massScale, -75 * massScale, 75 * massScale);

    // (B) Upper-body & pelvis yaw angular momentum conservation (explicit twistTarget for 180/360 + natural downhill chest facing!)
    // Notice: when twistIn === 0 during a check/Coleman, shoulders stay calm facing downhill (-slide * 0.55) instead of forced spinning!
    const facing = -clamp(slide, -RIDER_BODY.maxWaistYaw - RIDER_BODY.maxPelvisYaw, RIDER_BODY.maxWaistYaw + RIDER_BODY.maxPelvisYaw);
    // Going round: his chest straight over his hips while the thumb leads the board, or it swings on past backwards and he can't come home; for a full spin straight along the board, or it comes round to one side only.
    const psiUpperDes = joined ? clamp(twistIn * RIDER_BODY.maxWaistYaw + (round ? (intent.led ? s.hipsAt : 0) : chestTo) - s.hipsAt + s.lead, -1.4, 1.4) : clamp(twistIn * RIDER_BODY.maxWaistYaw + (round ? 0 : 1) * drift * facing + s.lead, -1.4, 1.4); // joined: from his hips
    // goes: while his shoulders turn the board back, or near square, hips and waist go with where the shoulders mean to be, not with where they are, or he has no swing left to come home from riding backwards
    const goes = drift * Math.max(clamp(3 * Math.abs(s.lead), 0, 1) * (s.lead * slide < 0 ? 1 : clamp((absSlide - 1) * 4, 0, 1)), clamp((absSlide - 1.35) * 5, 0, 1)); const psiPelvisDes = clamp(joined ? (s.psiUpper - s.hipsAt) * (CHEST.roll + (CHEST.down - CHEST.roll) * drift) * (1 - goes) + goes * psiUpperDes * 0.38 : psiUpperDes * 0.38, -RIDER_BODY.maxPelvisYaw, RIDER_BODY.maxPelvisYaw);

    // Arm spread: tight behind back in tuck, wide balance pole in slides/kicks, full T-pose upright airbrake!
    const airbrakeSpread = clamp((heightIn - 0.72) / 0.28, 0, 1) * clamp((sp - 5) / 8, 0, 1);
    const balSpread = clamp(Math.abs(s.balanceErr) / 0.28 + sliding * 0.72 + kickIn * 0.70, 0, 1);
    const tuckCalm = clamp((0.35 - heightIn) / 0.35, 0, 1) * (1 - balSpread);
    const unsure = 0.45 * (1 - cfg.skill) * clamp(sp / 10, 0, 1); // a new rider keeps his arms out at speed, even in a tuck
    const armDes = clamp(Math.max(airbrakeSpread, balSpread * 0.85 * (0.6 + 0.8 * cfg.arms), 0.22 * heightIn, unsure) * (1 - 0.85 * tuckCalm * cfg.skill), 0.04, 1.0);
    const armA = 42 * (armDes - s.armSpread) - 10 * s.armSpreadV;
    s.armSpreadV = clamp(s.armSpreadV + armA * DT, -5, 5);
    s.armSpread = clamp(s.armSpread + s.armSpreadV * DT, 0, 1);

    const iUpper = (RIDER_BODY.iUpperBase + RIDER_BODY.iUpperBend * clamp((RIDER_BODY.hMax - s.hCom) / (RIDER_BODY.hMax - RIDER_BODY.hMin), 0, 1) + RIDER_BODY.iUpperArms * s.armSpread) * massScale;
    const iPelvis = RIDER_BODY.iPelvis * massScale;
    const tauWaistMax = RIDER_BODY.tauWaistMax * str * massScale;
    const pWaistMax = RIDER_BODY.pWaistMax * str * massScale;

    // The board turns under him. His hips and chest have their own spin and only follow through his muscles, or when a joint
    // reaches its end. Whatever his feet do to the board, they do the other way round to his hips.
    const feetHold = hw.ride ? hw.ride.turns(bs.fakie ? s.legF1 : s.legF0, bs.fakie ? s.legF0 : s.legF1, (bs.fyBoard * m) / (m + hw.mass)) : null, gripL = feetHold ? feetHold[0] : FOOT_GRIP * fLeg, gripR = feetHold ? feetHold[1] : gripL; // what the griptape passes on, nose to the left and to the right; on a workshop board by the deck's shape (deck_ride.js)
    const legsMost = RIDER_BODY.tauLegsMax * str * massScale, legsL = Math.min(legsMost, gripL), legsR = Math.min(legsMost, gripR);
    const feetWant = tauBackFootKick + tauSlideTrim * (1 - drift * (1 - lettingGo)) + holdErr * HOLD.feet * kLegs * massScale * (1 - drift) + (under + CHECK.twist * check * massScale * clamp(slideWant - slide, -0.6, 0.6) + (s.holding ? C.feet * kLegs * massScale * clamp(slideWant - slide, -0.6, 0.6) : 0)) * drift * (1 - lettingGo), feetPush = clamp(feetWant, -legsL, legsR);
    const used = pullN / Math.max(1, pullMost), lever = Math.max(0.05, Math.sqrt(pullX * pullX + pullY * pullY)), pullTurn = hold ? PULL.side * has * str * massScale * Math.sqrt(Math.max(0, 1 - used * used)) * lever : 0, handTurn = hold ? clamp(feetWant - feetPush + PULL.turn * holdErr, -pullTurn, pullTurn) : 0; told.hand = Math.sqrt(pullN * pullN + handTurn * handTurn / (lever * lever)); told.pull = pullN; told.turn = handTurn; // his hand turns the board against his chest, past his hips and feet
    const gloveTurn = -handTurn + (s.gloveX - s.xCom) * (bs.gloveFy || 0) - s.gloveY * (bs.gloveFx || 0); // the hand on the road turns his shoulders, not the board
    // Leaning over while the board turns under him, his ankles and hips have to go right round with every turn, the faster the further he leans. They can do that only so fast: then they
    // hold his hips back, and his weight is dragged round with them. Without it he lay over sideways and span five or six times under himself.
    const leanOver = Math.sqrt(sin(s.thetaLat) * sin(s.thetaLat) + sin(s.thetaLon) * sin(s.thetaLon));
    const YAW_SUB = 4, dtYaw = DT / YAW_SUB, gamma = slide + s.psiUpper, cg = cos(gamma), sg = sin(gamma), iChest = iUpper - RIDER_BODY.iUpperArms * s.armSpread * massScale, fold = foldOf(s.hCom, slide);
    if (ARMS.on) { // where he wants his arms, with how far he is off his balance seen from his chest
      const eLat = thetaDes - s.thetaLat - ARMS.save[2] * s.thetaLatV, eLon = lonDes - s.thetaLon - ARMS.save[2] * s.thetaLonV;
      wantArms(armTarget, { spread: s.armSpread, low: clamp((0.78 - s.hCom) / 0.26, 0, 1), slid: clamp(absSlide * 1.5, 0, 1), turn: clamp((s.chestSeen / RIDER_BODY.maxWaistYaw) * toes, -1, 1), road: gamma * toes, out: (eLon * sg - eLat * cg) * toes, on: eLon * cg + eLat * sg, hand: clamp(s.gloveLoad / 65, 0, 1), heels: clamp((-(s.thetaLat * cos(slide) - s.thetaLon * sin(slide)) * toes - 0.1) / 0.3, 0, 1) });
      if (hold) for (let k = 0; k < 3; k++) armTarget[hold[0] * 3 + k] += (PULL.arm[k] - armTarget[hold[0] * 3 + k]) * has; // it has hold of the board and can't swing
      if (intent.arms) moveArms(armTarget, intent.arms); // for trials (animations/chaos.js): the game never asks for it
    }
    const outWas = s.swingOut, onWas = s.swingOn;
    const busy = bend ? clamp(Math.abs(gotAcross - feetAcross - handAcross - movedAcross) / Math.max(1, gotAcross > 0 ? hipL : hipR), 0, 1) : 0; // how hard his back is bending him at the moment
    let tauWaist = 0, footYawT = 0; told.waist = told.feet = told.arms = 0;
    for (let i = 0; i < YAW_SUB; i++) {
      const wRel = s.wUpper - s.wPelvis, turn = s.psiUpper - s.hipsAt - s.psiPelvis; // hipsAt is 0 without CHEST
      const pCapT = Math.abs(wRel) > 0.1 ? pWaistMax / Math.abs(wRel) : tauWaistMax;
      const cap = Math.min(tauWaistMax, pCapT), full = bend ? cap * (1 - POWER.both * busy) : cap, capL = bend ? full * waistPower(turn, -1) : cap, capR = bend ? full * waistPower(turn, 1) : cap, spring = bend ? unwinds(turn) * massScale : 0;
      const waist = clamp((40 + 42 * Math.abs(twistIn) + C.waist * clamp(Math.abs(s.lead) / 0.2, 0, 1) + (joined ? CHEST.firm * Math.max(drift, clamp(3 * kickIn, 0, 1)) : 0)) * kWaist * (joined ? psiUpperDes - turn - s.psiPelvis - goes * (psiPelvisDes - s.psiPelvis) : psiUpperDes - psiPelvisDes - turn) - (8.5 + 2.5 * kickIn) * (joined ? (CHEST.calm[1] + (CHEST.calm[0] + (CHEST.kick - CHEST.calm[0]) * clamp(3 * kickIn, 0, 1) - CHEST.calm[1]) * (1 - drift)) * cWaist * wRel : wRel), -capL, capR) + spring
        + jointEnd(turn, wRel, RIDER_BODY.maxWaistYaw);
      const hipRel = s.wPelvis - bs.r;
      const hip = clamp(46 * (1 - 0.75 * drift * (1 - CHECK.hips * check)) * (psiPelvisDes - s.psiPelvis) - (10 + TURN.hips * drift) * hipRel - feetPush, -legsR, legsL)
        + jointEnd(s.psiPelvis, hipRel, RIDER_BODY.maxPelvisYaw);
      s.wUpper = clamp(ARMS.on ? toes * stepArms(s, dtYaw, iChest, toes * s.wUpper, toes * (waist + gloveTurn), fold, azActual, m, str, cfg.skill, armTarget, toes * waist, cArms, kArms, HEFT.on && HEFT.middle ? middle : null) : s.wUpper + ((waist + gloveTurn) / iUpper) * dtYaw, -14, 14);
      s.hipOff = s.psiPelvis - psiPelvisDes;
      const goRound = (s.wPelvis - turnWay) * leanOver, joints = -JOINTS.hold * massScale * leanOver * (goRound - clamp(goRound, -JOINTS.fast, JOINTS.fast));
      if (joints) { const q = -joints / Math.max(0.04, leanOver * leanOver); s.thetaLatV += q / iLat * dtYaw * sin(s.thetaLon); s.thetaLonV -= q / iLon * dtYaw * sin(s.thetaLat); }
      s.wPelvis = clamp(s.wPelvis + ((hip - waist + footTurn + joints) / iPelvis) * dtYaw, -14, 14);
      s.psiPelvis += (s.wPelvis - bs.r) * dtYaw;
      s.psiUpper += (s.wUpper - bs.r) * dtYaw;
      tauWaist += waist / YAW_SUB; told.waist += Math.min(1, Math.abs(waist) / cap) / YAW_SUB; told.feet += Math.min(1, Math.abs(hip) / Math.max(1, hip < 0 ? legsR : legsL)) / YAW_SUB; if (ARMS.on) told.arms += armWork(str) / YAW_SUB;
      footYawT -= hip / YAW_SUB; can[3] = capR; can[4] = capL;
    }
    if (ARMS.on) { // swinging his arms one way tips the rest of him the other way
      const o = clamp((outWas - s.swingOut) / DT, -150, 150), a = clamp((onWas - s.swingOn) / DT, -150, 150); s.armLat = a * sg - o * toes * cg; s.armLon = o * toes * sg + a * cg;
    }
    const wRel = s.wUpper - s.wPelvis;
    footYawT = clamp(footYawT, -gripL, gripR) + handTurn;
    s.footYawTorque = footYawT;

    // 8. Two-Stage Pose Aerodynamic Drag & Metabolic Energy Accounting
    s.cda = computeCdA(s.hCom, s.armSpread, slide, joined ? s.chestSeen : s.psiUpper, cfg.tuckCdA, cfg.standCdA);
    const legWorkW = Math.abs(fLeg * s.hComV) + Math.abs(m * yOutAcc * 0.2 * s.yOutV);
    const squatHoldW = Math.max(0, 0.72 - s.hCom) * fLeg * 0.32;
    const waistWorkW = Math.abs(tauWaist * wRel);
    const pushWorkW = pushIn * 400;
    const armWorkW = 40 * massScale * s.armSpread + Math.abs(armM * armAcc * s.armSideV); // holding them out, and throwing them [ASSUMED]
    const balanceW = Math.abs(tauBody * s.thetaLatV) * (2 - cfg.skill); // feet, legs and waist keeping him over the board; a new rider fights himself [ASSUMED]
    const tenseW = 80 * massScale * (1 - cfg.skill) * clamp(sp / 10, 0, 1); // muscles working against each other [ASSUMED]
    s.powerW = legWorkW + squatHoldW + waistWorkW + pushWorkW + armWorkW + balanceW + tenseW + massScale * (TENSE.effort[0] * Math.max(0, s.tenseLegs) + TENSE.effort[1] * Math.max(0, s.tenseWaist) + TENSE.effort[2] * Math.max(0, s.tenseArms));
    const dEnergy = ((290 * cfg.strength * massScale - s.powerW) / (7200 * massScale)) * DT;
    s.energy = clamp(s.energy + dEnergy, 0.12, 1.0);
    s.risk = clamp(Math.abs(s.balanceErr) / 0.34 + Math.max(0, wheelUtil - 1.6) * 0.10, 0, 1.5);

    // 9. Low-speed foot push & upright asphalt footbrake
    const pushAx = pushIn > 0.05 && sp < 8.5 && absSlide < 0.25
      ? pushIn * (3.6 * str) * clamp(1 - sp / 8.5, 0, 1)
      : 0;
    const canBrake = footBrakeIn > 0.05 && sp > 0.15 && absSlide < 0.25 && s.hCom > 0.62;
    // Pumping (PUMP): his middle moves toward the inside of the turn at this many m/s, times how fast the way he goes turns
    const pumpAx = hw.ride && PUMP.on ? m / (m + hw.mass) * (1 - kickIn) * (1 - clamp((absSlide - PUMP.grips[0]) / PUMP.grips[1], 0, 1)) * ((bs.latA || 0) * (s.hComV * sin(s.thetaLat) + hEff * cos(s.thetaLat) * s.thetaLatV) - unpaid / m) / Math.max(1, sp) : 0;
    const brakeAx = canBrake ? -footBrakeIn * 0.38 * 0.78 * gEff * clamp(sp / 0.8, 0, 1) : 0;

    // Populate wrench for board_sim.step() (convert travel-frame roll/COP/push-out/glove to board-nose frame via fSign!)
    wrenchOut.riderMass = m;
    wrenchOut.comHeight = s.hCom;
    wrenchOut.footRollTorque = footRollTot * fSign;
    wrenchOut.footRollTorqueF = tauFootF * fSign;
    wrenchOut.footRollTorqueR = tauFootR * fSign;
    wrenchOut.kick = clamp(3 * kickIn, 0, 1); // his ankles let the board go for the kick (CALM in board_sim.js)
    wrenchOut.footRollDamp = legDamp;
    wrenchOut.frontRollShare = frontEngage;
    wrenchOut.footYawTorque = footYawT;
    wrenchOut.yOutVel = s.yOutV * fSign;
    wrenchOut.xCop = s.xCop * fSign + footMid; wrenchOut.lift = lift;
    wrenchOut.yCop = clamp((footRollTot * fSign) / Math.max(120, fLeg), -deckHalfW, deckHalfW);
    const road = hw.ride ? hw.ride.road : 0; // N of him that a bottomed out deck puts on the road, not on the wheels
    wrenchOut.legForceN = (canBrake ? fLeg * (1 - 0.35 * footBrakeIn) : fLeg) - road;
    wrenchOut.gloveLoadN = s.gloveLoad;
    wrenchOut.gloveX = s.gloveX * fSign + footMid;
    wrenchOut.gloveY = s.gloveY * fSign;
    wrenchOut.gloveMu = env.gloveMu ?? cfg.gloveMu;
    wrenchOut.cda = s.cda;
    wrenchOut.rhoAir = env.rhoAir ?? RHO_AIR;
    wrenchOut.airC = env.airC ?? 20;
    wrenchOut.windX = env.windX ?? 0;
    wrenchOut.windZ = env.windZ ?? 0;
    wrenchOut.wet = env.wet ?? 0;
    wrenchOut.grip = env.grip ?? 1;
    wrenchOut.drag = env.drag ?? 0;
    wrenchOut.uneven = !!env.uneven;
    wrenchOut.fine = env.fine ?? 0;
    wrenchOut.offRoad = !!env.offRoad;
    wrenchOut.pushAx = pushAx + pumpAx + brakeAx - (road > 0 ? FLEX.scrape * road / (m + hw.mass) * clamp(sp / 0.8, 0, 1) : 0);
    wrenchOut.grooves = env.grooves || null;
    return wrenchOut;
  }

  /** What he has left at this moment, for trials and for looking at; no ride uses it. o[0..7]: the hardest shove, kg m/s, he could still take from each side and not go past catching himself (0 from behind, then to his right: the order of animations/chaos.js);
      o[8], o[9]: Nm his waist can turn with to the right and to the left. o[10]: kg m/s his legs can still push him up with before they are straight. */
  function spare(o = []) {
    if (!can[7]) { for (let k = 0; k < 11; k++) o[k] = 0; return o; } // before his first moment
    const [R, L, A, , , over, on, w, iLat, iLon, c, n] = can, h = s.hCom, slow = Math.sqrt(1 / w);
    for (let k = 0; k < 8; k++) { const a = PI * k / 4, lat = sin(a) * h / Math.sqrt(iLat) * slow, lon = cos(a) * h / Math.sqrt(iLon) * slow, x = lat * c - lon * n, y = lon * c + lat * n; // rad his middle then heads further for each kg m/s
      const across = Math.abs(x) > 1e-9 ? ((x > 0 ? R : L) / w - over * Math.sign(x)) / Math.abs(x) : 1e9, along = Math.abs(y) > 1e-9 ? (A / w - on * Math.sign(y)) / Math.abs(y) : 1e9; o[k] = Math.max(0, Math.min(across, along)); }
    o[8] = can[3]; o[9] = can[4]; const m = cfg.mass, legs = RIDER_BODY.fLegIso * cfg.strength * (LEGS.squat + (1 - LEGS.squat) * clamp((h - RIDER_BODY.hMin) / 0.3, 0, 1)) * Math.max(m / 90.7, 0.65);
    o[10] = Math.sqrt(2 * m * Math.max(0, legs - m * G) * Math.max(0, RIDER_BODY.hMax - h)); return o;
  }

  return {
    s,
    spare,
    heavy, // kg m2: what tipping him took in this tick, across his path and along it. Worked out anew each time, not part of a save
    told,
    flex,
    cfg,
    reset,
    step,
    ...persist,
  };
}
