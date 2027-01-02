/* What throws a rider off in the real world, for trying his balance: on the Compare tab (the ride "Everything at once") and by the thousand (tools/play/knocks.mjs). Nothing of it is in the game.
   The ones of the road are real places in it, met wheel by wheel; wind and shoves act on him; the thumb slips as a thumb does. How big they are is our own judgement [ASSUMED]: what a good rider meets on a street and mostly rides away from.
     createKnocks(world)    gives a world of the same kind, with the places in it
       .begin(kind, body, { hard, way, turn })   now. hard 0..1, mild to rough; way +1 or -1, which side; turn: rad, where a shove or a gust comes from, 0 from behind, + from his left
       .clear()             the road is as it was
       .tick(body, dt)      every tick, before the body's own
       .thumb(dt)           px the thumb is off by now */
const mix = (a, b, k) => a + (b - a) * k;
export const KNOCKS = {
  crack: 'A crack across the road', rough: 'Bad pavement', dust: 'Dust', sticky: 'Sticky patch', dip: 'A dip or a roller', side: 'The road tilts sideways', gust: 'A gust', thumb: 'The thumb slips', shove: 'A shove',
};
/** How often he meets each in 100 slides on a street. Nobody has counted: our own guess, to be set by someone who skates there [ASSUMED]. */
export const OFTEN = { rough: 30, crack: 25, dust: 15, dip: 10, side: 8, sticky: 5, gust: 5, shove: 2 };
const WAVES = [[2.7, 0.3, 0.45], [1.7, 1.9, 0.33], [1.1, 2.7, 0.22]].map(([l, a, h], i) => [2 * Math.PI / l * Math.cos(a), 2 * Math.PI / l * Math.sin(a), h, i * 1.7]);
/** 0 outside, 1 inside, over `soft` m at each end; and how fast it changes. */
function within(d, long, soft, o) { const a = Math.min(d, long - d) / soft; if (a <= 0) { o[0] = o[1] = 0; } else if (a >= 1) { o[0] = 1; o[1] = 0; } else { o[0] = a * a * (3 - 2 * a); o[1] = 6 * a * (1 - a) / soft * (d < long - d ? 1 : -1); } return o; }

export function createKnocks(under) {
  const places = [], w = [0, 0], forces = []; let slip = null;
  const surface = (x, z, hx = 0, hz = 0, out = {}, hint = undefined) => {
    under.surface(x, z, hx, hz, out, hint); if (!under.pave) { out.grip = 1; out.drag = out.rough = 0; }
    let gx = 0, gz = 0;
    for (const p of places) {
      const d = (x - p.x) * p.c + (z - p.z) * p.n; if (d <= 0 || d >= p.long) continue;
      if (p.kind === 'crack') { const k = 2 * Math.PI / p.long, up = p.high * 0.5 * (1 - Math.cos(k * d)), s = p.high * 0.5 * k * Math.sin(k * d); out.y += up; out.bump = (out.bump || 0) + s * (p.c * hx + p.n * hz); out.rough = 0.5; }
      else if (p.kind === 'rough') { within(d, p.long, 1.5, w); let y = 0, s = 0; for (const [a, b, h, q] of WAVES) { const t = a * x + b * z + q; y += h * Math.sin(t); s += h * Math.cos(t) * (a * hx + b * hz); } out.y += p.high * w[0] * y; out.shake = (out.shake || 0) + p.high * w[0] * s; out.rough = 0.5; out.fine = p.fine * w[0]; out.grip *= 1 - 0.1 * w[0]; }
      else if (p.kind === 'dust' || p.kind === 'sticky') { within(d, p.long, 0.4, w); out.grip *= 1 + (p.grip - 1) * w[0]; }
      else if (p.kind === 'dip') { const k = 2 * Math.PI / p.long; out.y += p.high * 0.5 * (1 - Math.cos(k * d)); gx += p.high * 0.5 * k * Math.sin(k * d); }
      else if (p.kind === 'side') { within(d, p.long, 4, w); out.y += p.tilt * (z - p.z) * w[0]; gz += p.tilt * w[0]; gx += p.tilt * (z - p.z) * w[1]; }
    }
    if (gx || gz) { gx -= out.nx / out.ny; gz -= out.nz / out.ny; out.ny = 1 / Math.sqrt(1 + gx * gx + gz * gz); out.nx = -gx * out.ny; out.nz = -gz * out.ny; }
    return out;
  };
  const world = { ...under, surface };
  const K = { world, last: null,
    /** Everything out of the way again, for the next try. */
    clear() { places.length = forces.length = 0; slip = null; },
    begin(kind, body, { hard = 0.5, way = 1, turn = 0 } = {}) {
      if (!KNOCKS[kind]) throw new Error(`no knock "${kind}"`); const s = body.sim.s, v = Math.max(1, s.speed); K.last = kind;
      if (kind === 'shove') { forces.push({ for: 0.1, push: mix(25, 75, hard) / 0.1, turn }); return; } // kg m/s, over a tenth of a second
      if (kind === 'gust') { forces.push({ for: mix(0.5, 1.5, hard), wind: mix(6, 15, hard), turn, at: 0 }); return; } // m/s of wind: 13 to 34 mph
      if (kind === 'thumb') { slip = { for: mix(0.12, 0.25, hard), x: way * mix(20, 55, hard), y: mix(-25, 25, (turn / Math.PI + 1) / 2) }; return; }
      const h = Math.atan2(s.vz, s.vx), a = h + (kind === 'crack' ? way * mix(0, 0.6, Math.abs(turn) / Math.PI) : 0), c = Math.cos(a), n = Math.sin(a), ahead = 0.8; // just in front of his wheels
      places.push({ kind, c: kind === 'dip' || kind === 'side' ? 1 : c, n: kind === 'dip' || kind === 'side' ? 0 : n, x: s.x + c * ahead, z: s.z + n * ahead, ...{
        crack: { long: 0.7, high: mix(0.008, 0.02, hard), stops: mix(0.15, 0.5, hard) }, rough: { long: v * 0.9, high: mix(0.005, 0.012, hard), fine: mix(0.4, 1.2, hard) }, dust: { long: v * mix(0.2, 0.5, hard), grip: mix(0.85, 0.6, hard) }, sticky: { long: v * mix(0.2, 0.5, hard), grip: mix(1.1, 1.35, hard) },
        dip: { long: 14, high: way * mix(0.15, 0.4, hard) }, side: { long: 18, tilt: way * mix(0.03, 0.09, hard) } }[kind] });
      if (places.length > 4) places.shift();
    },
    tick(body, dt) {
      const r = body.sim.bio.s, bs = body.sim.s, m = body.sim.bio.cfg.mass, I = body.sim.bio.heavy || [1.08 * m * r.hCom * r.hCom, 1.08 * m * r.hCom * r.hCom];
      for (const p of places) if (p.stops && (bs.x - p.x) * p.c + (bs.z - p.z) * p.n > p.long / 2) { const k = Math.max(0, 1 - p.stops / Math.max(1, bs.speed)); bs.vx *= k; bs.vz *= k; bs.speed *= k; r.thetaLonV += p.stops / r.hCom * (1.08 * m * r.hCom * r.hCom) / I[1]; p.stops = 0; } // it holds the board back for a moment (m/s), and his body goes on
      for (let i = forces.length - 1; i >= 0; i--) { const f = forces[i]; let lat = Math.sin(f.turn), lon = Math.cos(f.turn), F = f.push;
        if (f.wind) { f.at += dt; const g = f.wind * Math.min(1, f.at / 0.25, Math.max(0, (f.for) / 0.25)), a = bs.speed - g * lon, b = -g * lat, all = Math.sqrt(a * a + b * b), k = 0.6 * (0.35 + 0.35 * r.hCom), still = bs.speed * bs.speed; lon = -k * (all * a - still); lat = -k * all * b; F = 1; } // what the wind pushes more than the air he rides through does anyway
        r.thetaLatV += F * lat * r.hCom / I[0] * dt; r.thetaLonV += F * lon * r.hCom / I[1] * dt; f.for -= dt; if (f.for <= 1e-9) forces.splice(i, 1); }
    },
    thumb(dt) { if (!slip) return [0, 0]; slip.for -= dt; const o = [slip.x, slip.y]; if (slip.for <= 0) slip = null; return o; },
  };
  return K;
}
