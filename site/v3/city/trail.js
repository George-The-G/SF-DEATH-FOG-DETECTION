/* What happened last time, kept on this device only: a small record of where the player is and how the page is doing, written every few seconds, so that
   the next visit can tell a normal exit from a crash or an update of the page, and can put the player back on the same street.
   Nothing here is sent anywhere. It leaves the phone only inside a ride file the player saves (report()). No three.js. */
const KEY = 'deathfog.trail', EVERY = 5000, KEEP = 120, EXITS = 8, ERRORS = 6;
const FRESH = 30 * 60e3;            // a ride left longer ago than this is not picked up again
const SHORT = 60e3, TRIES = 2;      // after this many visits in a row that died within SHORT of coming back, stop putting the player back: it may be the place that breaks the page
const RELOADS = 'deathfog.reloads', RELOADS_IN = 5 * 60e3;
const RIDE_EVERY = 15000, RIDE_KEY = 'ride';
const num = (v, d = 1) => (Number.isFinite(v) ? +v.toFixed(d) : 0);
const spot = (p) => (p && [p.x, p.z, p.h].every(Number.isFinite) ? { x: num(p.x, 2), z: num(p.z, 2), h: num(p.h, 3), mode: String(p.mode || ''), goal: String(p.goal || '') } : null);

/// Why the visit before this one ended. last: its record. page: the version of the page now. updated: the host says that it changed the page.
///   first | update | left (closed, reloaded or navigated away) | background (dropped by the phone while out of sight) | graphics (the picture was lost) | crash (gone without a goodbye while in view: most often out of memory)
export function whyEnded(last, page = '', updated = false) {
  if (!last) return 'first';
  if (updated || (last.page && page && last.page !== page)) return 'update';
  if (last.lost) return 'graphics';
  if (last.bye) return 'left';
  return last.hidden ? 'background' : 'crash';
}

/// May a page that lost its picture load itself again? Twice in RELOADS_IN, so a phone that cannot hold the picture does not go round for ever; never when that cannot be counted. box() -> localStorage.
export function mayReload(box, t = Date.now()) {
  try {
    const storage = box(), was = (JSON.parse(storage.getItem(RELOADS)) || []).filter((q) => q <= t && t - q < RELOADS_IN); if (was.length >= 2) return false;
    storage.setItem(RELOADS, JSON.stringify([...was, t])); return true;
  } catch { return false; }
}

/// Keep the newest samples in full and thin out the older half, so a long ride stays readable from its first minute on.
export function thin(list, keep = KEEP) { if (list.length <= keep) return list; const half = list.length >> 1; return list.filter((_, i) => i === 0 || i >= half || i % 2 === 0); }

/* the ride is too big for localStorage to write often, so it goes into a small database */
function rideStore(idb) {
  const open = () => new Promise((ok, no) => { const r = idb.open('deathfog', 1); r.onupgradeneeded = () => r.result.createObjectStore('trail'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  let db = null; const at = async (how, f) => { try { if (!idb) return null; const s = (await (db || (db = open()))).transaction('trail', how).objectStore('trail'), r = f(s); return await new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); } catch { return null; } };
  return { get: (k) => at('readonly', (s) => s.get(k)), put: (k, v) => at('readwrite', (s) => s.put(v, k)) };
}

/// page: a string that changes with the version of the page. now(): ms since 1970.
export function createTrail({ win = window, page = '', now = Date.now, idb } = {}) {
  const doc = win.document, hot = win.claude && win.claude.hot; let storage = null, read = () => null, ride = () => null; try { storage = win.localStorage; if (idb === undefined) idb = win.indexedDB; } catch { /* blocked */ }
  let last = null; try { last = JSON.parse(storage.getItem(KEY)); } catch { /* none, blocked or damaged */ }
  if (!last || last.v !== 1) last = null;
  const born = now(), rides = rideStore(idb); let updated = !!(hot && hot.data && hot.data.deathfog), before = null, rideAt = born, timer = 0, frames = 0, seen = born;
  const age = last ? born - last.at : Infinity;
  const died = last && last.back && last.at - last.born < SHORT && whyEnded(last, page, updated) !== 'update', tries = died ? (last.tries || 0) + 1 : 0;
  let back = last && last.place && age < FRESH && tries < TRIES ? last.place : null;
  /* until the player is back on the street this visit still owes them the place, also if it ends early */
  const rec = { v: 1, page, born, at: born, back: !!back, tries, place: back, hidden: false, bye: false, lost: false, errors: [], samples: [], exits: (last && last.exits) || [] };
  let exit = null;
  const conclude = () => { if (!last) return; const { samples, errors } = last; exit = { why: whyEnded(last, page, updated), at: last.at, secs: Math.round((last.at - last.born) / 1000), away: Math.round(age / 1000), page: last.page, place: last.place, errors, samples }; rec.exits = [...((last && last.exits) || []).map((e, i, a) => (i < a.length - 2 ? { ...e, samples: e.samples.slice(-2) } : e)), exit].slice(-EXITS); };
  conclude();
  const write = () => { rec.at = now(); try { storage.setItem(KEY, JSON.stringify(rec)); } catch { /* full or private */ } };
  const place = () => { const o = read(); if (o) { rec.place = o.riding ? spot(o.place) || rec.place : back; } return o; };
  function mark() {
    const o = place(), t = now(), m = win.performance && win.performance.memory;
    if (o) rec.samples = thin([...rec.samples, [Math.round((t - born) / 1000), o.riding ? 1 : 0, Math.round(o.place ? o.place.x : 0), Math.round(o.place ? o.place.z : 0), num(o.place ? o.place.speed : 0), ...(o.counts || []), m ? Math.round(m.usedJSHeapSize / 1048576) : 0, num(frames * 1000 / Math.max(1, t - seen), 0)]]);
    frames = 0; seen = t; rec.hidden = !!doc.hidden; write();
    if (o && o.riding && t - rideAt >= RIDE_EVERY) { rideAt = t; const f = ride(); if (f) rides.put(RIDE_KEY, f); }
  }
  const fail = (text) => { const said = String(text).slice(0, 300); if (rec.errors.some((e) => e[1] === said)) return; // an error on every frame is told once
    rec.errors = [...rec.errors, [Math.round((now() - born) / 1000), said]].slice(-ERRORS); mark(); };
  const on = (t, type, f) => t.addEventListener(type, f);
  on(win, 'error', (e) => { if (e.message && !/ResizeObserver loop/.test(e.message)) fail(`${e.message} ${String(e.filename || '').split('/').pop()}:${e.lineno || 0}`); });
  on(win, 'unhandledrejection', (e) => fail(`promise: ${(e.reason && (e.reason.stack || e.reason.message)) || e.reason}`));
  on(win, 'pagehide', () => { rec.bye = true; mark(); }); on(win, 'pageshow', (e) => { if (e.persisted) { rec.bye = false; mark(); } });
  on(doc, 'visibilitychange', () => mark());
  if (hot) {
    try {
      if (hot.snapshot) hot.snapshot(() => { place(); return { deathfog: 1, place: rec.place }; });
      if (hot.ready) hot.ready((d) => { if (!d || !d.deathfog) return; updated = true; if (!back && !died && spot(d.place)) back = rec.place = spot(d.place); conclude(); write(); });
    } catch (e) { console.warn('trail:', e); }
  }
  rides.get(RIDE_KEY).then((f) => { if (f && exit && exit.why !== 'first') before = f; });
  write();
  return {
    /// The place to go back to, or null: only when the last visit ended while the player was on the street.
    get back() { return back; },
    /// How the last visit ended, or null on the first.
    get exit() { return exit; },
    /// The page is a newer version than the last time this device played, as far as can be told.
    get isNew() { let old = false; try { old = !!storage.getItem('deathfog.me'); } catch { /* blocked */ } return exit ? exit.why === 'update' : old; },
    /// The player is back, or is not going to be: from now on the record says where they really are.
    settled() { back = null; if (!read() || !read().riding) rec.place = null; mark(); },
    /// look() -> { riding, place: { x, z, h, speed, mode, goal }, counts: [numbers] }. recent() -> the ride so far as plain JSON, or null.
    start(look, recent = () => null) { read = look; ride = recent; clearInterval(timer); timer = setInterval(mark, EVERY); mark(); },
    /// Once a drawn frame, for the frame rate.
    frame() { frames++; },
    lost(v) { rec.lost = v; mark(); }, fail,
    /// May the page load itself again?
    mayReload: () => mayReload(() => storage, now()),
    /// For a ride file: this visit and the ones before it. columns names the numbers in a sample.
    report() { mark(); const { exits, ...me } = rec; return { columns: ['s', 'riding', 'x', 'z', 'speed', 'geometries', 'textures', 'programs', 'mpix', 'heapMB', 'fps'], now: me, exits }; },
    /// The ride that was going on when the last visit ended, as far as it was kept.
    get ride() { return before; },
    stop() { clearInterval(timer); },
  };
}

/// What to tell a player who was put back. exit: how the last visit ended.
export function backWords(exit) {
  const why = exit && exit.why, here = 'You are back where you were.';
  return why === 'update' ? `New version. ${here}` : why === 'graphics' || why === 'crash' ? `The page had to restart. ${here}` : here;
}
