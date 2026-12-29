/* Somebody to skate with on a level: a computer rider who comes down the same road by the player's own rules (rider.js). He thinks in the background
   (worker.js), some seconds ahead; here his ticks are only put into a body of the player's kind and drawn. He is not part of the game: nothing is
   scored, nobody bumps into him, and a ride's hash knows nothing of him.
     const p = createPartner({ body, base, dir, road })
     p.step(me, live)   once a game tick. me: the player's body.s, live: the player has a skateboard and may ride
     p.look(alpha)      him between two ticks, ready to draw, or null */
export const START = { ahead: 5, speed: 2, moving: 1.2, jump: 25 }; // m ahead of the player he waits; m/s he rolls off with, and the player's speed that sets him off; m the player moves in one tick when put somewhere else

/** The way down at a spot, for roadAt: the run one is on (its id) if it passes here, else the one with the most left to ride. runs: makeRoute's, whole ones. */
export function wayAt(runs, x, z, id = null) {
  let best = null; const q = {};
  for (const r of runs) if (r.project(x, z, 0, r.length, q).d < 12) { const left = r.length - q.s + (r.id === id ? 1e6 : 0); if (!best || left > best.left) best = { id: r.id, s: q.s, length: r.length, left }; }
  return best;
}

/** body: createPlayerBody(world, 'skater'). base: address of site/v3/. dir: folder of the level. roadAt(x, z): the way down from there, { id, s: m along it, length }, or null when on none. blend: { keep(s, prev), mix(s, alpha, prev, out) } between two ticks. */
export function createPartner({ body, base, dir, roadAt, blend, make = () => new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }) }) {
  const s = body.s, from = {}, rows = new Map(), stats = { late: 0, rides: 0, fail: '' };
  let worker = null, go = 0, k = 0, end = Infinity, off = false, rolling = false, was = false, px = NaN, pz = NaN, told = 0;
  body.sim.stepIntent = () => { const r = rows.get(k); if (r) body.sim.load(r); }; // his body does what was ridden in the background

  function ask(me, way) {
    try { worker ||= listen(make()); } catch (e) { stats.fail = String(e); return; }
    go++; rows.clear(); k = 0; told = 0; end = Infinity; off = rolling = false; stats.rides++;
    worker.postMessage({ go, base, dir, route: way.id, x: me.x, z: me.z, ahead: START.ahead, speed: START.speed, seed: go * 7 + Math.floor(way.s) });
  }
  function listen(w) {
    w.onmessage = ({ data: m }) => {
      if (m.go !== go) return; if (m.fail) { stats.fail = m.fail; off = true; return; } // better nobody than one who stands still
      for (let i = 0; i < m.n; i++) rows.set(m.from + i, m.rows.subarray(i * m.width, (i + 1) * m.width)); if (m.over) end = m.from + m.n - 1;
      if (m.from === 1) { k = 1; const r = rows.get(1); body.sim.load(r); const q = body.sim.s; body.place(q.x, q.z, q.h, q.speed); body.sim.load(r); tick(); keep(); }
    };
    w.onerror = (e) => { stats.fail = e.message || 'no background'; w.terminate(); if (worker === w) worker = null; rows.clear(); k = 0; };
    return w;
  }
  const IDLE = { steer: 0, thr: 0, btn: 0, intent: { leanTarget: 0, heightTarget: 0.5, foreAftTarget: 0, twistTarget: 0, gloveIntent: 0, grabIntent: 0, kickUrgency: 0, push: 0 } };
  const tick = () => { s.stance = 1; body.step(IDLE, {}, () => {}); }, keep = () => blend.keep(s, from);
  return {
    s, stats, get here() { return k > 0 && !off; }, get ahead() { return rows.size; },
    step(me, live) {
      const jumped = !(Math.abs(me.x - px) + Math.abs(me.z - pz) < START.jump); px = me.x; pz = me.z;
      if (live && (jumped || !was)) { const way = roadAt(me.x, me.z); if (way && way.s < way.length - 200) ask(me, way); else { off = true; go++; } } was = live; // the player starts here: so does he
      if (!k || off || !live) return; keep();
      if (!rolling) { if (me.speed < START.moving) return; rolling = true; }
      if (k >= end) { off = true; return; }
      if (!rows.has(k + 1)) { stats.late++; return; }
      rows.delete(k); k++; tick(); if (k - told >= 15) { told = k; worker.postMessage({ go, shown: k }); }
    },
    look(alpha, out) { return k > 0 && !off && was ? blend.mix(s, alpha, from, out) : null; },
    dispose() { go++; worker?.terminate(); worker = null; rows.clear(); k = 0; },
  };
}
