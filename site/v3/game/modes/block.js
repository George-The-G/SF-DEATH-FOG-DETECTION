/* Intersection blocking (docs/game/CONTRACTS.md section 8). A skater who stops in a junction with a car coming raises a hand by themselves:
   a palm for a driver, a finger for a Waymo. Cars hold, and it pays only when another skater gets through behind them.
   A mode adds it to a skater made by createPlayer:
     const block = createBlock(ctx, p);     // in create()
     block.step(tick, input);                  // every tick after p.step, also after the finish, so the junction is let go
     block.fill(status);                       // after fillStatus: what is being held, in the goal line when that is free
     save, load and hash like the other parts.
   Who scores is settled by ordered events: the passer's device sends PASS, and every device judges it by the same rules at the same tick.
   NPC skaters move the same way everywhere, so the blocker's device watches them directly. No DOM, no three.js, deterministic. */
import { atan2, cos, sin } from '../core/dmath.js';
import { TICK_HZ, SLOW_EVERY, STATE, KIND, EV, NET } from '../core/const.js';
import { hashFields } from './util.js';
import { BLOCKED } from '../traffic/junctions.js';
import { BLOCK } from '../sim/points.js';

export const PALM = 1, FINGER = 2;
export const RULE = Object.freeze({
  still: 18, stillV: 0.3,        // ticks at a standstill before the hand goes up, and the speed that counts as one
  dist: 40, eta: 4,              // a car this near, in metres or seconds, starts it
  passV: 3, again: 20 * TICK_HZ, // slowest speed into the junction for a pass, and how long before the same skater counts there again
  ...BLOCK, // points, passer, multMax, waymo, chain: sim/points.js
});
const LINGER = 3 * TICK_HZ, SWAP = 30;  // ticks the hand stays up with nobody coming, and how long another kind of car must be nearest before the gesture changes
const SOON = 1.1, KEEP = 2;             // seconds before a junction at which cars are told, and at which they are told to forget it
const WATCH = 45, JUMP = 5;             // NPCs are watched within this distance; a bigger step than JUMP in one go is a respawn, not riding
const LONGEST = 60 * TICK_HZ;           // a pass that claims to have taken longer is ignored
const ARMS = 3;                         // streets that make a junction worth blocking; two is only a bend

/// Multiplier for the n-th skater let through in one block.
export const multiplier = (n, waymos) => Math.min(RULE.multMax, 1 + (waymos > 0 ? RULE.waymo : 0) + RULE.chain * (n - 1));

export function createBlock(ctx, p) {
  const { traffic, npc, net, graph, world } = ctx, s = p.body.s, me = net.player || 0, city = traffic.net, J = traffic.junctions;
  if (!city || !J) return { gesture: 0, stats: { let: 0, passes: 0, points: 0 }, step() {}, clear() {}, fill() {}, save: () => null, load() {}, hash: (h) => h }; // stand-in traffic
  const { boxOf, inner } = city, arms = new Uint8Array(graph.nNodes);
  for (let e = 0; e < graph.nEdges; e++) if (!inner[e]) { arms[boxOf[graph.edgeA[e]]]++; arms[boxOf[graph.edgeB[e]]]++; }

  const stats = { let: 0, passes: 0, points: 0 }; // skaters let through, junctions passed behind a blocker, points from both
  let still = 0, gesture = 0, sameAt = 0, lastCar = 0, toldNode = -1, toldBlock = 0, line = '';
  let blocks = [];  // everyone blocking now: { who, box, since, n, held, waymo }: n = skaters let through so far, held and waymo = last tick a car, or a Waymo, was seen waiting
  let counted = []; // passes of the last 20 s: { who, box, tick }
  let watched = []; // NPCs near this player's block, as tracks with an id
  const self = track(-1), inbox = [], ids = [], held = { cars: 0, waymos: 0 }, sf = {}, v = {};
  net.onOrdered((e) => { if (e.type === NET.PASS) inbox.push(e); }); // emptied in the same tick

  /// The junction box a point of the street belongs to, or -1. Short links inside a wide junction count as part of it.
  function boxAt(node, edge) { const b = node >= 0 ? boxOf[node] : edge >= 0 && inner[edge] ? boxOf[graph.edgeA[edge]] : -1; return b >= 0 && arms[b] >= ARMS ? b : -1; }

  // @sec: passes. at = tick of a valid entry or -1, from = the street they came in on, last = the street they are on.
  function track(id) { return { id, box: -1, from: -1, at: -1, last: -1, x: 0, z: 0, fresh: 1 }; }
  /// Follow a skater one step. Returns the box they have just ridden through, with the entry tick in passAt, or -1.
  let passAt = 0;
  function follow(o, x, z, node, edge, speed, down, tick) {
    const box = boxAt(node, edge), dx = x - o.x, dz = z - o.z, jumped = o.fresh || dx * dx + dz * dz > JUMP * JUMP; let through = -1; o.x = x; o.z = z; o.fresh = 0;
    if (jumped) { o.box = box; o.at = o.from = -1; o.last = box < 0 ? edge : -1; return -1; }
    if (down) o.at = -1;
    if (box !== o.box) {
      if (o.box >= 0 && o.at >= 0 && edge >= 0 && edge !== o.from) { through = o.box; passAt = o.at; }
      o.box = box; o.from = o.last; o.at = box >= 0 && o.last >= 0 && speed > RULE.passV && !down ? tick : -1;
    }
    if (box < 0) o.last = edge;
    return through;
  }
  const blocking = (box, who, at) => blocks.some((b) => b.box === box && b.who !== who && b.since <= at);
  /// Someone rode through a box they entered at tick `at`. Pays whoever this device plays for.
  function judge(who, box, at, tick) {
    counted = counted.filter((c) => tick - c.tick < RULE.again);
    if (!blocking(box, who, at) || counted.some((c) => c.who === who && c.box === box)) return;
    const b0 = blocks.find((b) => b.box === box), from = at - SLOW_EVERY; if (b0.held < from) return; // a car must have waited at some moment of the ride through; all blocks of a box see the same cars
    counted.push({ who, box, tick });
    for (const b of blocks) if (b.box === box && b.who !== who && b.since <= at) { b.n++; if (b.who === me) { const m = multiplier(b.n, b.waymo >= from ? 1 : 0), pts = Math.round(RULE.points * m); stats.let++; pay(pts); p.emit(EV.BLOCK_SCORE, pts, m); } }
    if (who === me) { stats.passes++; pay(RULE.passer); p.emit(EV.PASS_SCORE, RULE.passer); }
  }
  const pay = (pts) => { stats.points += pts; p.score.add(pts); };
  function arrived(e, tick) {
    const { node, at } = e.payload || {}, who = e.from; // the relay's word for who sent it, never the payload's
    if (!Number.isFinite(who) || !Number.isInteger(node) || node < 0 || node >= graph.nNodes || !Number.isInteger(at) || at > tick || tick - at > LONGEST) return;
    judge(who, boxOf[node], at, tick);
  }
  /// Who is blocking, as traffic knows it. A block that carries on keeps its start and its count.
  function refresh(tick) {
    const now = []; for (const q of J.people()) if (q.mode === BLOCKED) { const box = boxOf[q.node]; now.push(blocks.find((b) => b.who === q.who && b.box === box) || { who: q.who, box, since: tick, n: 0, held: -1e6, waymo: -1e6 }); }
    blocks = now; for (const b of blocks) { traffic.heldAt(b.box, held); if (held.cars + held.waymos) b.held = tick; if (held.waymos) b.waymo = tick; }
  }
  function watch(tick) {
    if (!gesture || !npc.n) { watched = []; return; }
    npc.near(s.x, s.z, WATCH, ids); const next = [];
    for (const i of ids) {
      v.riding = false; npc.view(i, 1, v); if (v.riding) continue;
      world.surface(v.x, v.z, cos(v.h), sin(v.h), sf); const o = watched.find((w) => w.id === i) || track(i); next.push(o);
      const box = follow(o, v.x, v.z, sf.node, sf.edge, v.speed, v.state === STATE.BAIL, tick); if (box >= 0) judge(NPC_ID + i, box, passAt, tick);
    }
    watched = next;
  }

  // @sec: the gesture
  function raise(g, tick, node) { gesture = g; sameAt = tick; p.body.block(g); p.emit(EV.BLOCK_ON, node, g); }
  function lower(node) { p.body.block(0); gesture = 0; still = 0; s.aim = undefined; p.emit(EV.BLOCK_OFF, node); }
  function hands(tick, input, node, slow) {
    if (gesture && (s.state !== STATE.BLOCKING || node < 0)) lower(node < 0 ? toldNode : node); // pushed off, turned, or was knocked over
    still = s.speed < RULE.stillV && !input.steer && (s.state === STATE.STOPPED || s.state === STATE.BLOCKING) ? still + 1 : 0;
    if (node < 0 || still < RULE.still || !slow) return -1;
    const c = traffic.approaching(node, RULE.dist, RULE.eta);
    if (!c) { if (gesture && tick - lastCar >= LINGER) lower(node); return -1; }
    const g = c.kind === KIND.WAYMO ? FINGER : PALM; lastCar = tick; if (g === gesture) sameAt = tick;
    if (!gesture || (g !== gesture && tick - sameAt >= SWAP)) raise(g, tick, node);
    s.aim = atan2(c.z - s.z, c.x - s.x); return c.edge; // aim is for drawing only
  }

  // @sec: telling traffic
  /// The junction this skater rolls into within SOON seconds, so drivers get a fair chance to stop, or -1.
  function soon() {
    if (s.edge < 0 || s.speed < 1) return -1; let best = -1, t = KEEP;
    for (const n of [graph.edgeA[s.edge], graph.edgeB[s.edge]]) {
      const dx = graph.nodeX[n] - s.x, dz = graph.nodeZ[n] - s.z, d = Math.sqrt(dx * dx + dz * dz), v1 = (s.vx * dx + s.vz * dz) / (d || 1); if (v1 <= 0.5 || arms[boxOf[n]] < ARMS) continue;
      const eta = (d - graph.nodeR[n]) / v1; if (eta < t && (eta < SOON || (toldNode >= 0 && boxOf[toldNode] === boxOf[n]))) { t = eta; best = n; }
    }
    return best;
  }
  function tell(node, edge) {
    const block = gesture ? 1 : 0;
    if (node < 0) { if (toldNode >= 0) net.send(NET.VACATE, { node: toldNode, player: me }); toldNode = -1; toldBlock = 0; return; }
    const same = toldNode >= 0 && boxOf[toldNode] === boxOf[node]; if (same && block === toldBlock) return;
    if (same) node = toldNode; // one name for a wide junction, so traffic sees one person who stays put
    if (block) net.send(NET.BLOCK_ON, { node, player: me, edge, x: s.x, z: s.z }); else net.send(same ? NET.BLOCK_OFF : NET.OCCUPY, { node, player: me });
    toldNode = node; toldBlock = block;
  }

  const api = {
    /// 0, PALM or FINGER.
    get gesture() { return gesture; },
    stats,
    step(tick, input) {
      const slow = tick % SLOW_EVERY === 0; if (slow) refresh(tick); // traffic has just moved
      for (const e of inbox) arrived(e, tick); inbox.length = 0;
      const box = boxAt(s.node, s.edge), node = box < 0 ? -1 : s.node >= 0 ? s.node : box;
      const through = follow(self, s.x, s.z, s.node, s.edge, s.speed, s.state === STATE.BAIL, tick);
      if (through >= 0 && blocking(through, me, passAt)) net.send(NET.PASS, { node: through, at: passAt });
      const edge = hands(tick, input, node, slow); if (slow) watch(tick);
      tell(node >= 0 ? node : soon(), edge);
    },
    /// Leave the junction at once: the skater is being taken off the street, for example onto a bus.
    clear() { if (gesture) lower(toldNode); tell(-1); watched = []; self.fresh = 1; self.box = -1; },
    /// Adds what is being held and what the next skater is worth to a mode's HUD status, when its goal line is free.
    fill(status) {
      if (status.goal && status.goal !== line) return; // the mode has something to say
      if (!gesture || toldNode < 0) { status.goal = line = ''; return; }
      traffic.heldAt(toldNode, held); const n = held.cars + held.waymos, b = blocks.find((k) => k.who === me);
      status.goal = line = n ? `Holding ${n} ${held.cars === 0 ? 'Waymo' : 'car'}${n > 1 ? 's' : ''}, next skater ×${multiplier((b ? b.n : 0) + 1, held.waymos)}` : 'Blocking';
    },
    save: () => ({ own: [still, gesture, sameAt, lastCar, toldNode, toldBlock], blocks: blocks.map((b) => ({ ...b })), counted: counted.map((c) => ({ ...c })), watched: watched.map((o) => ({ ...o })), self: { ...self }, stats: { ...stats } }),
    load(o) { if (!o) return; [still, gesture, sameAt, lastCar, toldNode, toldBlock] = o.own; blocks = o.blocks.map((b) => ({ ...b })); counted = o.counted.map((c) => ({ ...c })); watched = o.watched.map((w) => ({ ...w })); Object.assign(self, o.self); Object.assign(stats, o.stats); inbox.length = 0; },
    hash(h) {
      h = hashFields(h, still, gesture, sameAt, lastCar, toldNode, toldBlock, stats.let, stats.passes, stats.points);
      for (const b of blocks) h = hashFields(h, b.who, b.box, b.since, b.n, b.held, b.waymo); for (const c of counted) h = hashFields(h, c.who, c.box, c.tick);
      for (const o of [self, ...watched]) h = hashFields(h, o.id, o.box, o.from, o.at, o.last, o.x, o.z, o.fresh);
      return h;
    },
  };
  return api;
}
const NPC_ID = 1e6; // NPC skater i is person 1e6 + i in junctions
