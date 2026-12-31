/* Real rooms, real clients and real games joined by a pretend network with delay and jitter, for the tests of online play. */
import { createRoom } from '../../server/relay/room.mjs';
import { join } from '../../site/v3/game/net/online.js';
import { rng } from '../../site/v3/game/core/rng.js';

export const IDLE = { steer: 0, thr: 0, btn: 0 }, breathe = () => new Promise((ok) => setImmediate(ok));

/// A pretend world: one clock, messages that take `ms` plus up to `jitter`, in order per direction.
/// city: what the relay has, load(options) -> a city for one device, mode and route: what they do unless told otherwise.
export const labOn = ({ city, load, mode: usual, route }) => ({ ms = 40, jitter = 0, density = 2, seed = 5, checker = null, limit, log, more: about = {} } = {}) => {
  let t = 1000, n = 0; const jobs = [], r = rng(1, 9, 9), devices = [];
  const at = (when, fn) => { const j = { when, n: n++, fn }; let i = jobs.length; while (i > 0 && (jobs[i - 1].when > when || (jobs[i - 1].when === when && jobs[i - 1].n > j.n))) i--; jobs.splice(i, 0, j); };
  const room = createRoom({ city, now: () => t, density, checker, seed, ...about, limit: { hashEvery: 6, ...limit }, log });
  const L = { room, get t() { return t; }, at, down: false, ms, jitter,
    open: (h) => {
      let live = true, me = null, up = 0, dn = 0; const lag = () => L.ms + r.f() * L.jitter, end = () => { if (!live) return; live = false; room.drop(me); at(t, () => h.close()); };
      const conn = { waiting: () => 0, close() { dn = Math.max(dn, t + lag()); at(dn, end); }, send(m) { const c = typeof m === 'string' ? m : m.slice(); dn = Math.max(dn, t + lag()); at(dn, () => { if (live) h.message(c); }); } };
      L.cut = end; if (L.down) { live = false; at(t + 1, () => h.close()); } else at(t + lag(), () => { if (live) h.open(); });
      return { close: end, send(m) { if (!live) return; const c = typeof m === 'string' ? m : m.slice(); up = Math.max(up, t + lag()); at(up, () => { if (!live) return; try { me = room.message(conn, me, c); } catch (e) { L.error = e; end(); } }); } };
    },
    /// Let time pass in 60ths of a second. every(device) runs once a frame.
    async run(sec) {
      for (let k = Math.round(sec * 60); k > 0; k--) {
        const to = t + 1000 / 60; while (jobs.length && jobs[0].when <= to) { const j = jobs.shift(); t = Math.max(t, j.when); j.fn(); } t = to;
        if (k % 3 === 0) room.tick(); for (const d of devices) d.frame(); if (devices.some((d) => d.online.stale)) await new Promise((ok) => setTimeout(ok, 1)); else if (k % 4 === 0) await breathe(); // unpacking a snapshot takes real time
      }
    },
    async join(name, { mode = usual, drive = () => IDLE, more = {}, newSkater = false, sim2 = false, falls = false } = {}) {
      const own = await load({ newSkater, sim2, falls }), d = { name, drive, toasts: [], results: [], log: [], active: true, acc: 0, resets: 0, max: 0, old: 0 };
      const p = join({ open: L.open, F: own.F, data: own.data, world: own.world, weatherId: own.weatherId, name, now: () => t, later: (f, w) => at(t + w, f), onToast: (x) => d.toasts.push(x), onResult: (x) => d.results.push(x), onOld: () => { d.old++; }, onParty: (...m) => d.partied?.(...m), onReset: () => { d.resets++; d.begin(d.mode); }, ...more });
      let o = null, err = null; p.then((x) => { o = x; }, (e) => { err = e; }); for (let i = 0; i < 700 && !o && !err; i++) { await L.run(1 / 60); await new Promise((ok) => setTimeout(ok, 1)); } if (err) throw err; d.online = o;
      d.begin = (m) => { d.mode = m; if (d.game) d.game.dispose(); d.game = o.start({ mode: m, route }); };
      d.frame = () => { const rate = o.pump(d.active); if (!d.active) return; d.acc += rate; while (d.acc >= 1) { d.acc--; d.game.step(d.drive(d.game)); for (const e of d.game.takeEvents()) d.log.push(e); d.max++; } };
      d.begin(mode); devices.push(d); d.of = (type) => d.log.filter((e) => e.type === type); return d;
    }, devices };
  return L;
};
