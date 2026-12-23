/* Skaters who ride with or against the player: the crew of a group run and the rivals of a race. No DOM, no three.js, deterministic.
   Unlike the crowd in skaters.js these use the player's own physics (createBody) and are driven by the same input a player gives, so they drift,
   charge bursts, wobble and fall by the same rules. A mode says how fast each should go and where across the street; the driver here does the rest:
     const pack = createPack(ctx, { count })
     pack.grid([[s, lat], ...])                          line them up on the route
     pack.step(tick, ghost, player, (r, k) => { r.want = speed; r.lane = metres right of the line; r.slide = 0 | -1 | 1 })
     pack.actors                                         body states, ready to draw
   Sections: driver, slipstream, createPack. */
import { atan2, cos, sin, clamp, wrap } from '../core/dmath.js';
import { BTN, DT, EV, NET, SLOW_EVERY, STATE, STREAM } from '../core/const.js';
import { hashArray, hashInt } from '../core/hash.js';
import { rng } from '../core/rng.js';
import { wetMinute } from '../core/clock.js';
import { CREW, CREW_ID } from '../traffic/junctions.js';
import { TUNE } from '../sim/rider.js';

export const PACK_ID = CREW_ID;         // junction and drawing id of the first one: PACK_ID + CREW * player + k. Crowd skaters start at 1e6
export const NAMES = ['Juno', 'Mako', 'Pepper', 'Dez', 'Wren', 'Otis', 'Lux', 'Rook'];
const COLORS = [0xff5a4e, 0x39c6ff, 0xffc93c, 0x8cf07a, 0xc58bff, 0xff8fd0, 0xf3f3f3, 0x2fd6b5];
const HALF_L = [2.3, 2.4, 6, 2.8], HALF_W = [0.95, 1, 1.3, 1.05];       // by traffic kind: car, Waymo, bus, van
const CARS = 80, SIGHT = 2.6, SAFE = 210, LOST = 25, STUCK = 360;                                // how far they see cars (m) and ahead in time (s), ticks a fallen skater is left alone by cars, how far off the line is lost (m), ticks without progress before a lift back
const TUCK = 0.77;                                                      // stick for a full tuck, short of a push
const TELL = 1.2, ARMS = 3;                                             // seconds before a junction at which drivers are told; streets that make one

// @sec: slipstream
export const DRAFT = Object.freeze({ min: 1.2, max: 9, side: 1.3, speed: 5, pull: 1.6, fill: 0.09, ready: 60, sling: 40 });
/** Tucked in behind someone: less wind, a filling boost meter, and a slingshot when you pull out after a second of it. */
export function createDraft() {
  let held = 0, amount = 0;
  return {
    /// 0..1, how much of the tow you have.
    get amount() { return amount; },
    get ready() { return held >= DRAFT.ready; },
    /// s: the follower's body state. others: body states. Returns true on the tick a slingshot fires.
    step(s, others) {
      let best = 0; const c = cos(s.h), n = sin(s.h), rolling = s.state === STATE.RIDE || s.state === STATE.SLIDE;
      if (rolling && s.speed > DRAFT.speed) for (const o of others) {
        if (o === s || o.speed < DRAFT.speed || o.state === STATE.BAIL) continue;
        const dx = o.x - s.x, dz = o.z - s.z, ahead = dx * c + dz * n, right = dz * c - dx * n;
        if (ahead < DRAFT.min || ahead > DRAFT.max || Math.abs(right) > DRAFT.side || cos(o.h - s.h) < 0.85) continue;
        best = Math.max(best, 1 - 0.6 * (ahead - DRAFT.min) / (DRAFT.max - DRAFT.min));
      }
      amount += clamp(best - amount, -0.05, 0.05);
      if (best > 0) { held++; s.vx += c * DRAFT.pull * amount * DT; s.vz += n * DRAFT.pull * amount * DT; s.boost = Math.min(1, s.boost + DRAFT.fill * amount * DT); return false; }
      const sling = held >= DRAFT.ready && rolling; held = 0;
      if (sling) s.burst = Math.max(s.burst, DRAFT.sling);
      return sling;
    },
    save: () => [held, amount], load(o) { [held, amount] = o; },
  };
}

// @sec: createPack
const OWN = ['s', 'off', 'want', 'lane', 'slide', 'cut', 'line', 'cap', 'safe', 'sliding', 'dir', 'stuck', 'mark', 'told', 'boosting', 'lifts', 'falls', 'end', 'fun'];
/** ctx as for a mode, with a route. count up to 8. */
export function createPack(ctx, { count = 5 } = {}) {
  const { world, graph, traffic, net, session, route } = ctx, base = PACK_ID + CREW * (net.player || 0), pt = {}, pr = {}, v = {}, inp = { steer: 0, thr: 0, btn: 0 }, u = {};
  const cars = { n: 0, id: [], x: [], z: [], h: [], speed: [], halfL: [], halfW: [] }, env = { tick: 0, wetMinute: 0, cars };
  const riders = [], near = [];
  for (let k = 0; k < count; k++) {
    const body = ctx.createBody(world, 'skater'), r = rng(session.seed, STREAM.MODE, 64 + k);
    body.s.id = base + k; body.s.color = COLORS[k % COLORS.length];
    riders.push({ k, body, name: NAMES[k % NAMES.length], draft: createDraft(), ids: [], nerve: r.f(), beat: 240 + r.int(200), // nerve 0..1: how late they brake; beat: ticks between slides for the fun of it
      s: 0, off: 0, want: 0, lane: 0, slide: 0, cut: 0, line: 0, cap: 60, safe: 0, sliding: 0, dir: 1, stuck: 0, mark: 0, told: -1, boosting: 0, lifts: 0, falls: 0, end: 0, fun: r.int(200) });
  }
  const actors = riders.map((r) => r.body.s);
  /* the junctions along the route: [node, in, out] */
  const juncs = [];
  for (let d = 0; d <= route.length; d += 2) {
    route.at(d, pt); world.surface(pt.x, pt.z, pt.tx, pt.tz, u); const n = u.node, last = juncs[juncs.length - 1];
    if (!(n >= 0) || (graph.nodeOff && graph.nodeOff[n + 1] - graph.nodeOff[n] < ARMS)) continue;
    if (last && last[0] === n && d - last[2] < 8) last[2] = d; else juncs.push([n, d, d]);
  }

  /** Put rider r on the line at distance s, lat metres to the right. */
  function put(r, s, lat, speed) { route.at(s, pt); r.body.place(pt.x - pt.tz * lat, pt.z + pt.tx * lat, atan2(pt.tz, pt.tx), speed); r.s = r.mark = clamp(s, 0, route.length); r.off = r.lane = r.cut = r.line = lat; r.cap = 60; r.stuck = r.sliding = 0; }

  // @sec: driver
  /** Ten times a second: pick the clearest lane across the street, given where every car will be when they get there. Sets r.line and r.cap. */
  function pick(r, player, halfW) {
    const s = r.body.s, v = Math.max(s.speed, 3), lim = halfW + 0.4, home = clamp(r.lane, 0.7 - halfW, halfW - 0.7); near.length = 0; r.cap = 60;
    for (let i = 0; i < cars.n; i++) {
      route.project(cars.x[i], cars.z[i], Math.max(0, r.s - 4), r.s + CARS, pr); if (pr.d > 24) continue;
      const dx = cars.x[i] - route.at(pr.s, pt).x, dz = cars.z[i] - pt.z, c = cos(cars.h[i]), n = sin(cars.h[i]), vs = cars.speed[i] * (c * pr.tx + n * pr.tz), vl = cars.speed[i] * (n * pr.tx - c * pr.tz);
      const turned = Math.abs(n * pr.tx - c * pr.tz), long = cars.halfL[i] * (1 - turned) + cars.halfW[i] * turned, wide = cars.halfW[i] * (1 - turned) + cars.halfL[i] * turned;
      const gap = pr.s - r.s, close = v - vs; if (gap < -long - 1 || (close < 0.5 && gap > long + 2)) continue;
      const t = clamp((gap - long) / Math.max(close, 0.5), 0, 4), out = clamp((gap + long) / Math.max(close, 0.5), 0, 4); if (t > SIGHT) continue;
      const l = pr.d < 0.01 ? 0 : dz * pr.tx - dx * pr.tz, a = l + vl * t, b = l + vl * out, room = cars.speed[i] < 1 ? 0.6 : vs < 0 ? 1.1 : 0.8; near.push([Math.min(a, b) - wide - room, Math.max(a, b) + wide + room, t, gap - long, vs, 0]);
    }
    for (let i = -1; i < actors.length; i++) {
      const o = i < 0 ? player : actors[i]; if (o === s) continue; const os = i < 0 ? r.s + (o.x - s.x) * cos(s.h) + (o.z - s.z) * sin(s.h) : riders[i].s, gap = os - r.s, close = s.speed - o.speed;
      if (gap < 0.3 || gap > 1.5 + Math.max(0, close) * 1.5) continue; const l = r.off + (o.z - s.z) * cos(s.h) - (o.x - s.x) * sin(s.h); near.push([l - 0.8, l + 0.8, 2, gap, o.speed, 1]);
    }
    let best = 1e9; r.line = home;
    for (let k = 0; k <= 12; k++) { // straight on first, then further and further to each side
      const lane = clamp(home + (k & 1 ? 1 : -1) * Math.ceil(k / 2) * 0.7, -lim, lim); let cost = Math.abs(lane - home) * 0.3 + Math.abs(lane - r.off) * 0.25;
      for (const n of near) if (lane > n[0] && lane < n[1]) cost += n[5] ? 2 : 14 - 2.5 * n[2]; // brushing a friend beats meeting a car
        else if (n[2] < 1.2 && (r.off - n[0]) * (lane - n[0]) < 0 && (r.off - n[1]) * (lane - n[1]) < 0) cost += 6; // would have to cross in front of it
      if (cost < best - 1e-9) { best = cost; r.line = lane; }
    }
    for (const n of near) if (!n[5] && ((r.line > n[0] && r.line < n[1]) || (n[2] < 0.8 && r.off > n[0] && r.off < n[1]))) r.cap = Math.min(r.cap, Math.max(n[4], 2.5, (n[3] - 2) * 0.9)); // no way past yet: follow, or squeeze by at walking pace
  }
  /** The buttons and stick for this tick. */
  function drive(r, player) {
    const s = r.body.s, go = s.speed; inp.steer = 0; inp.thr = -127; inp.btn = 0;
    if (s.state === STATE.BAIL) { inp.thr = 0; r.sliding = 0; if (s.downT > 60 && r.fun % 9 === 0) inp.btn = BTN.JUMP; return; } // up again quicker than lying it out
    route.at(r.s, pt); world.surface(pt.x, pt.z, pt.tx, pt.tz, u); const halfW = u.halfW || 4, here = atan2(pt.tz, pt.tx);
    if (env.tick % SLOW_EVERY === 0) pick(r, player, halfW);
    r.cut += clamp(r.line - r.cut, -0.07, 0.07); const cap = Math.min(r.want, r.cap), lat = r.cut;
    const look = r.s + 5 + go * 0.55; route.at(look, pt); const ax = pt.x - pt.tz * lat, az = pt.z + pt.tx * lat, dir = go > 1 ? atan2(s.vz, s.vx) : s.h;
    const err = wrap(atan2(az - s.z, ax - s.x) - dir); route.at(r.s + 6 + go * 0.9, pt); const soon = Math.abs(wrap(atan2(pt.tz, pt.tx) - here)) > 0.6;
    if (cap < 0.3 && go < 0.5) return; // waiting
    if (r.want < 0.3) { if (go > 4) { inp.btn = BTN.SLIDE; inp.steer = r.k % 2 ? 60 : -60; } r.sliding = 0; return; } // stop with a slide
    let steer = r.s > route.length - 8 ? 0 : clamp(err * 2.2 + (r.sliding ? 0 : clamp((lat - r.off) * 0.12, -0.25, 0.25)), -1, 1), thr = clamp((cap - go) * 0.8, -1, 1); if (cap >= go) thr = Math.max(thr, 0.4);
    if (soon && go > 11.5 + 2.5 * r.nerve) thr = -0.6;
    // slides: every hard corner, and along the street when the mode or the mood asks
    const fancy = r.slide || (r.fun % r.beat < 45 && r.want > 6 ? (Math.floor(r.fun / r.beat) % 2 ? 1 : -1) : 0);
    if (!r.sliding) {
      if (go > 5 && Math.abs(err) > 0.3) { r.sliding = 1; r.dir = err > 0 ? 1 : -1; }
      else if (fancy && go > 5.5 && !soon && Math.abs(err) < 0.2 && cap > go - 3 && s.linkT === 0) { r.sliding = 2; r.dir = fancy; }
    } else if (go < 3 || cap < 2) r.sliding = 0;
    else if (r.sliding === 1 ? Math.abs(err) < 0.12 : !fancy || soon || err * r.dir < -0.35) r.sliding = 0;
    if (s.spent) r.sliding = 0; // spun right round: let go before the next slide
    if (r.sliding) { inp.btn |= BTN.SLIDE; if (r.sliding === 2 && s.state !== STATE.SLIDE) steer = r.dir * 0.5; steer = clamp(steer, -0.68, 0.68); if (thr < 0 && thr > -0.6) thr = 0; } // pulling back turns a slide into a stop; held right over, a slide would come all the way round
    r.boosting = !r.sliding && !soon && cap > go + (r.boosting ? 0.2 : 1.5) && s.boost > (r.boosting ? 0.02 : 0.25) ? 1 : 0; if (r.boosting) inp.btn |= BTN.BOOST;
    if (!r.sliding) { if (thr < 0) thr = -TUNE.tall + thr * (1 - TUNE.tall); else if (thr > 0.2 && thr < TUCK) thr = TUCK; } // the brake begins past standing tall, and a tuck is right down
    inp.steer = Math.round(steer * 127); inp.thr = Math.round(thr * 127);
  }
  /** Drivers hear about a rider a little before the junction, as they do for the player. */
  function tell(r) {
    let node = -1; if (r.want >= 0.3 || r.body.s.speed > 0.3) for (const j of juncs) if (r.s + r.body.s.speed * TELL + 1 >= j[1] && r.s <= j[2] + 1 && (r.body.s.speed > 3 || r.s >= j[1])) { node = j[0]; break; }
    if (node === r.told) return; if (node >= 0) net.send(NET.OCCUPY, { node, player: base + r.k }); else net.send(NET.VACATE, { node: r.told, player: base + r.k });
    r.told = node;
  }
  function look(r, tick) {
    const s = r.body.s; if (tick % SLOW_EVERY === 0) traffic.near(s.x, s.z, CARS, r.ids);
    for (const id of r.ids) { traffic.view(id, (tick % SLOW_EVERY) / SLOW_EVERY, v); const n = cars.n++; cars.id[n] = id; cars.x[n] = v.x; cars.z[n] = v.z; cars.h[n] = v.h; cars.speed[n] = v.speed; cars.halfL[n] = HALF_L[v.kind]; cars.halfW[n] = HALF_W[v.kind]; }
  }

  return {
    riders, actors, juncs, put,
    grid(spots) { riders.forEach((r, k) => put(r, spots[k][0], spots[k][1], 0)); },
    /// One tick. ghost: cars pass through, as before a start. player: their body state. plan(r, k) sets want, lane and slide.
    step(tick, ghost, player, plan) {
      env.tick = tick; env.wetMinute = wetMinute(world, session, tick);
      for (const r of riders) {
        const s = r.body.s; plan(r, r.k); r.fun++; cars.n = 0; if (r.safe > 0) r.safe--; if (ghost) r.ids.length = 0; else look(r, tick);
        drive(r, player); if (r.safe > 0) cars.n = 0; r.body.step(inp, env, (type) => { if (type === EV.BAIL) { r.falls++; r.safe = SAFE; } });
        for (let i = -1; i < actors.length; i++) { // never two in the same place: riders give way to each other, and always to the player
          const o = i < 0 ? player : actors[i]; if (i >= r.k) break; const dx = s.x - o.x, dz = s.z - o.z, d = Math.sqrt(dx * dx + dz * dz); if (d > 0.8 || s.state === STATE.STOPPED) continue;
          const side = dz * cos(s.h) - dx * sin(s.h) < 0 ? -1 : 1; s.x -= sin(s.h) * side * 0.03; s.z += cos(s.h) * side * 0.03;
        }
        route.project(s.x, s.z, Math.max(0, r.s - 25), Math.min(route.length, r.s + 60), pr); if (pr.d < LOST && pr.s > r.s) r.s = pr.s;
        route.at(pr.s, pt); r.off = (s.z - pt.z) * pr.tx - (s.x - pt.x) * pr.tz;
        r.draft.step(s, i0(player));
        if (r.s > r.mark + 1 || r.want < 1) { r.mark = r.s; r.stuck = 0; } else r.stuck++;
        if (r.stuck > STUCK || pr.d > LOST) { put(r, r.s, clamp(r.lane, -1.5, 1.5), 4); r.lifts++; }
        tell(r);
      }
    },
    /// The crowd (ctx.npc) with this pack added, for modes/block.js: holding a crossing for the pack counts like any other skater.
    withCrowd(npc) {
      const more = 4096;
      return { get n() { return npc.n + riders.length; },
        near(x, z, d, out) { npc.near(x, z, d, out); riders.forEach((r, k) => { const s = r.body.s, dx = s.x - x, dz = s.z - z; if (dx * dx + dz * dz <= d * d) out.push(more + k); }); return out; },
        view(i, a, out) { if (i < more) return npc.view(i, a, out); const s = riders[i - more].body.s; out.x = s.x; out.y = s.y; out.z = s.z; out.h = s.h; out.speed = s.speed; out.state = s.state; out.riding = false; return out; } };
    },
    save: () => riders.map((r) => ({ body: Array.from(r.body.save()), own: OWN.map((f) => r[f]), ids: [...r.ids], draft: r.draft.save() })),
    load(o) { riders.forEach((r, k) => { r.body.load(Float64Array.from(o[k].body)); OWN.forEach((f, i) => { r[f] = o[k].own[i]; }); r.ids = [...o[k].ids]; r.draft.load(o[k].draft); }); },
    hash(h) { for (const r of riders) { h = hashInt(h, r.body.hash()); h = hashArray(h, OWN.map((f) => r[f])); h = hashArray(h, r.draft.save()); } return h; },
  };
  function i0(player) { return [player, ...actors]; }
}
