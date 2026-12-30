/* How warm the running surface is when it comes round again: the heat a slide leaves in the wheel, how it soaks in, and how road and air take it back.
   wheel.mjs works out the heat made while a bit of urethane passes through the contact, and takes the temperature it arrives with (T0) as given. This follows that temperature in time, so one slide can be felt in the next.
   The urethane is cut into sectors round the wheel, each with its own temperatures from the surface inward [LIT: heat conduction in one direction, solved with implicit steps; H. S. Carslaw & J. C. Jaeger, Conduction of Heat in Solids]. Heat is laid on the sectors as they leave the contact, so a wheel that hardly turns heats one spot and a rolling one the whole ring.
   Three things move heat:
     the slide: the urethane's share of the friction heat, on the surface (sideForce's `warm`)
     rolling: what the urethane loses each time it is squeezed through the contact, inside it (the rolling resistance times the speed)
     holding: a wheel at a slip angle takes Fy V sin(angle) from the ride, and all of it becomes heat. What is not friction between wheel and road (sideForce's `inside`) left the surface as shear waves, each time the road took hold of it and each time it snapped back, and is lost inside the urethane. Near the limit that is the larger part.
       [GUESS in how deep both sit: they fall off over one contact half length, which is as far as wheel.mjs lets the wave run before it fades]
     cooling: to the road, each time a sector touches it [LIT: two bodies brought together share heat by their effusivities, sqrt(conductivity x heat capacity)], but only over the share of the patch that really touches (friction.mjs works that out: a few percent), and to the air [LIT in form: Hilpert's cylinder in a cross flow. A spinning wheel beside a deck is not that, so its size is a GUESS]
   Left out: heat into the core and bearings and out of the side walls, heat moving round the wheel from sector to sector, the warm urethane being softer (only friction reads the temperature), and the road being warmed by the wheel in front.
   SI units, temperatures in C. */
import { HEAT, T_REF } from './urethane.mjs';
import { ROAD_HEAT, frictionAt } from './friction.mjs';
import { sideForce, press, rolling } from './wheel.mjs';
const { PI, sqrt, cos, abs, max, min, floor, exp } = Math;

const AIR = { k: 0.026, nu: 1.5e-5, still: 5 }; // W/mK, m2/s; W/m2K with no wind
const EFF = (h) => sqrt(h.lambda * h.rhoC), SHARED = EFF(HEAT) * EFF(ROAD_HEAT) / (EFF(HEAT) + EFF(ROAD_HEAT));
export const LOSE = { air: 1, road: 1 }; // both ways of cooling as worked out; other numbers to see what hangs on them
export const REACH = 1; // the heat made inside falls off over this many contact half lengths [GUESS]
export const CREEP = 0.02; // a wheel square to its path still turns this much of its speed, as in wheel.mjs

/** W/m2K the air takes from a wheel of diameter dia (m) moving at V (m/s). */
export function airTakes(V, dia) { const Re = V * dia / AIR.nu, [c, m] = Re < 40 ? [0.911, 0.385] : Re < 4e3 ? [0.683, 0.466] : Re < 4e4 ? [0.193, 0.618] : [0.027, 0.805]; return max(AIR.still, c * Re ** m * 0.89 * AIR.k / dia); }

/** A wheel's urethane as it warms and cools. w: from wheelOf. air, road: their temperatures (C). sectors: pieces round the wheel. first: thickness of the outermost layer (m); each layer below is `grow` times thicker, down to the core. lose: { air, road }, factors on the two ways of cooling. reach: how deep the heat made inside sits, in contact half lengths.
    Returns { step(dt, what), entering(), surface(), hottest(), at(depth), heat(), T, depths }.
      step: dt seconds at speed V (m/s) and slip angle alpha (rad). warm: W into the surface (sideForce gives it); bulk: W into the inside (rolling and sideForce's `inside`); over a contact `wide` across and 2 `a` long (m), of which the share `touch` really touches the road
      entering: temperature of the surface that comes into the contact next; surface: the mean round the wheel; at(depth): the mean that deep (m); heat: J held above the air's temperature, per metre of width */
export function wheelWarmth(w, { air = 20, road = air, sectors = 36, first = 1e-5, grow = 1.25, lose = LOSE, reach = REACH } = {}) {
  const thick = w.R - w.coreDia / 2, dz = []; for (let h = first, z = 0; z < thick - 1e-12; z += h, h *= grow) dz.push(min(h, thick - z)); const nz = dz.length, round = 2 * PI * w.R, ds = round / sectors;
  const T = Array.from({ length: sectors }, () => new Float64Array(nz).fill(air)), mid = dz.map((h, k) => dz.slice(0, k).reduce((n, v) => n + v, 0) + h / 2), link = dz.map((h, k) => (k < nz - 1 ? HEAT.lambda / ((h + dz[k + 1]) / 2) : 0)); // W/m2K between a layer and the next; nothing leaves into the core
  let pos = 0, half = 0.004; const lo = new Float64Array(nz), di = new Float64Array(nz), up = new Float64Array(nz), rhs = new Float64Array(nz), deep = new Float64Array(nz);
  /* how much of each sector the stretch from s0 on, `len` long, covers: 1 is the whole sector once */
  const cover = (s0, len) => {
    const c = new Float64Array(sectors), whole = floor(len / round); if (whole) c.fill(whole);
    let left = len - whole * round, s = ((s0 % round) + round) % round, i = min(sectors - 1, floor(s / ds));
    for (let n = 0; left > 1e-12 && n <= sectors; n++) { const take = min(left, max(0, (i + 1) * ds - s)); c[i] += take / ds; left -= take; i = (i + 1) % sectors; s = i * ds; }
    return c;
  };
  const sectorAt = (s) => min(sectors - 1, floor((((s % round) + round) % round) / ds));
  function step(dt, { V = 0, alpha = 0, warm = 0, bulk = 0, wide = w.patch, a = half, touch = 0.05 } = {}) {
    half = a; const roll = V * max(abs(cos(alpha)), CREEP), run = roll * dt, toAir = lose.air * airTakes(V, 2 * w.R); if (!(run > 0)) { for (const t of T) solve(t, dt, 0, 0, toAir, 0); return; }
    const left = cover(pos - a, run), perPass = lose.road * 2 * SHARED * touch * sqrt(2 * a / roll / PI); // J/m2K a sector gives the road each time it goes through the contact
    let sum = 0; for (let k = 0; k < nz; k++) sum += deep[k] = dz[k] * exp(-mid[k] / (reach * a));
    for (let i = 0; i < sectors; i++) solve(T[i], dt, warm / (run * wide) * left[i], bulk / (run * wide) * left[i] / sum, toAir, perPass * left[i] / dt);
    pos = (pos + run) % round;
  }
  function solve(t, dt, q, inside, toAir, toRoad) { // one sector, one step: q W/m2 on the surface, `inside` W/m2 handed out by `deep`
    for (let k = 0; k < nz; k++) { const c = HEAT.rhoC * dz[k] / dt, below = link[k], above = k ? link[k - 1] : 0; lo[k] = -above; up[k] = -below; di[k] = c + above + below; rhs[k] = c * t[k] + inside * deep[k]; }
    di[0] += toAir + toRoad; rhs[0] += q + toAir * air + toRoad * road;
    for (let k = 1; k < nz; k++) { const m = lo[k] / di[k - 1]; di[k] -= m * up[k - 1]; rhs[k] -= m * rhs[k - 1]; } t[nz - 1] = rhs[nz - 1] / di[nz - 1]; for (let k = nz - 2; k >= 0; k--) t[k] = (rhs[k] - up[k] * t[k + 1]) / di[k];
  }
  const entering = () => { let i = sectorAt(pos + half); if (i === sectorAt(pos - half)) i = (i + 1) % sectors; return T[i][0]; };
  const surface = () => T.reduce((n, t) => n + t[0], 0) / sectors, hottest = () => max(...T.map((t) => t[0]));
  const at = (depth) => { let k = 0; while (k < nz - 1 && mid[k] < depth) k++; return T.reduce((n, t) => n + t[k], 0) / sectors; };
  const heat = () => T.reduce((n, t) => n + t.reduce((m, v, k) => m + (v - air) * dz[k], 0), 0) * HEAT.rhoC * ds;
  return { step, entering, surface, hottest, at, heat, T, depths: mid };
}

/** A wheel ridden through `legs`: [{ secs, V, deg (slip angle), Fz }], each held for its time. built: from summary.mjs build(). The side force is worked out again every `every` seconds with the surface as warm as it then is; the warmth is stepped every `dt`. start: a wheelWarmth to go on from.
    Returns rows [{ t, V, deg, T0 (surface coming into the contact, C), around (mean round the wheel), deep (1 mm down), muY, hot (hottest in the contact), warm (W into the surface), work (W made between wheel and road), inside (W the holding and snapping leaves inside), bulk (W into the inside: that and rolling) }], one more at the end, and .wheel (the wheelWarmth). */
export function ride(built, legs, { air = 20, road = air, dt = 0.002, every = 0.05, sectors = 36, first = 1e-5, lose = LOSE, reach = REACH, start = null } = {}) {
  const { w, st, mu, m } = built, heat = start ?? wheelWarmth(w, { air, road, sectors, first, lose, reach }), rows = []; let t = 0;
  const row = (leg, q, bulk) => rows.push({ t, V: leg.V, deg: leg.deg ?? 0, T0: heat.entering(), around: heat.surface(), deep: heat.at(1e-3), muY: q.muY, hot: q.hot, warm: q.warm, work: q.work, inside: q.inside, bulk });
  for (const leg of legs) {
    const al = (leg.deg ?? 0) * PI / 180, Fz = leg.Fz ?? 233, c = press(w, st, Fz), n = c.a.filter((v) => v > 0).length, a = n ? c.a.reduce((s, v) => s + v, 0) / n : 0.004, touch = frictionAt(m, mu.road, Fz / c.area, 1e-3, road).area;
    for (let done = 0; done < leg.secs - 1e-9; done += every) {
      const T0 = heat.entering(), q = al ? sideForce(w, st, mu, Fz, al, leg.V, 1, T0) : { muY: 0, hot: T0, warm: 0, work: 0, inside: 0 }, bulk = q.inside + rolling(w, st, m, Fz, leg.V, max(T_REF - 40, heat.at(a))) * Fz * leg.V * abs(cos(al));
      row(leg, q, bulk); for (let s = 0; s < every - 1e-9; s += dt) heat.step(dt, { V: leg.V, alpha: al, warm: q.warm, bulk, wide: c.wide || w.patch, a, touch }); t += every;
    }
  }
  row(legs.at(-1), { muY: 0, hot: heat.entering(), warm: 0, work: 0, inside: 0 }, 0); rows.wheel = heat; return rows;
}

/** The loop of one slide: the slip angle is taken up to `top` degrees in `into` seconds, held for `hold`, and brought back in `out`, with the wheel warming all the while. built: from summary.mjs build().
    Returns { breaks, slideStart, slideEnd, hooks, rows }: the rows of ride() where the side force is highest on the way in (breaking loose), at both ends of the hold, and highest on the way out (hooking up). A wheel hooks up with less than it took to break it loose, because it comes back warm. */
export function slideLoop(built, { top = 50, into = 0.3, hold = 1, out = 0.5, V = 10, Fz = 233, step = 0.02, ...opt } = {}) {
  const legs = [], nIn = Math.round(into / step), nHold = Math.round(hold / step), nOut = Math.round(out / step);
  for (let i = 1; i <= nIn; i++) legs.push({ secs: step, V, Fz, deg: top * i / nIn }); for (let i = 0; i < nHold; i++) legs.push({ secs: step, V, Fz, deg: top }); for (let i = 1; i <= nOut; i++) legs.push({ secs: step, V, Fz, deg: top * (1 - i / nOut) });
  const rows = ride(built, legs, { ...opt, every: step }), most = (list) => list.reduce((p, q) => (q.muY > p.muY ? q : p), list[0]);
  return { breaks: most(rows.slice(0, nIn)), slideStart: rows[nIn], slideEnd: rows[nIn + nHold - 1], hooks: most(rows.slice(nIn + nHold, -1)), rows };
}

/* The live game's wheel heat, written out again so the two can be set side by side (site/v3/game/skater/board_sim.js; a test keeps these numbers in step with it). A thin skin and a core, in degrees above the air. */
export const GAME = { SKIN_J: 1240, SKIN_SHARE: 0.20, SKIN_TO_CORE: 0.35, patchLen: 0.022, cool: [0.08, 0.032], core: [0.1, 0.004], soft: 0.16, per: 40, peakPart: 0.45 };
/** The game's skin temperature through the same legs, given the heat each slide makes. rows: from ride() (their t, V, deg, work and inside are read: the game heats the skin with all of side force times sliding speed). w: the wheel. Returns [{ t, skin, core }] in C. */
export function gameWarmth(w, rows, { air = 20, dt = 1 / 240 } = {}) {
  let skin = 0, core = 0; const out = [], roundLen = 2 * PI * w.R;
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i]; out.push({ t: r.t, skin: air + skin, core: air + core }); if (i === rows.length - 1) break;
    const vRoll = r.V * abs(cos(r.deg * PI / 180)), heated = w.patch * (GAME.patchLen + min(roundLen - GAME.patchLen, vRoll * 0.25));
    for (let s = r.t; s < rows[i + 1].t - 1e-9; s += dt) { const soak = GAME.SKIN_TO_CORE * (skin - core), cool = (GAME.cool[0] + GAME.cool[1] * r.V) * skin; skin = min(130, max(0, skin + (GAME.SKIN_SHARE * (r.work + r.inside) / (heated * GAME.SKIN_J) - soak - cool) * dt)); core = min(80, max(0, core + (GAME.core[0] * soak - GAME.core[1] * core) * dt)); }
  }
  return out;
}
