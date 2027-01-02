/* Teaches the one-thumb controls without words: a path is drawn where the thumb should go, and a ball runs along it as fast as the thumb should.
   The lessons come in order, but any one can be picked under Pause, Tricks. Doing the trick counts whenever it happens, shown or not.
   LESSONS, pathOf() and createProgress() have no DOM and are tested by tests_js/game/lessons.test.mjs (lessons_real.test.mjs for the realistic skater), which rides every path as drawn. */
import { T } from '../sim/tricks.js';
import { padInUse } from './pad.js';

const SIDE = 46; // px from the side of the screen to a push, as in thumb_ui.js
/* at: where the path begins. 'side' = by the foot, 'above' = over the line, 'deck' = in the steering area, under the thumb if one is there.
   path: [x, y, ms] from there. On the deck 1 is a full lean across or a full crouch up; elsewhere px. The first point is the start. y is up. hold: ms the thumb then stays
   flips: mirrored for a regular rider. foot: on the side of the back foot (1) or the front one (-1), which is the left and the right one for a goofy rider. min: m/s it needs. other: when the other thumb rests on the glass, ms. tricks: ids that count, slide: the way to stand in one (s.style); without either the frame decides (see watch). times: how often until it is learned */
/** The headings of the Tricks page, in the order shown. Every lesson is under one (`cat`, checked by lessons.test.mjs); a new trick only has to name it.
   group: the heading it stands under with others. first: ids that lead, in this order; the rest follow in the order of the lessons */
export const CATEGORIES = [
  { id: 'basics', name: 'Riding', first: ['push', 'mongo', 'steer', 'tuck', 'brake'] },
  { id: 'stance', name: 'Stand-up, squat, glove down', group: 'Slides', first: ['stand', 'squat', 'glove'] },
  { id: 'grabs', name: 'Grabs', group: 'Slides' },
  { id: 'spins', name: 'Spins', group: 'Slides' },
  { id: 'flips', name: 'Ollies and flips', first: ['ollie', 'spin'] },
];
/** The lessons of a list under one heading, as the page shows them. */
export function under(list, { id, first = [] }) {
  const rank = (q) => (first.includes(q.id) ? first.indexOf(q.id) : first.length);
  return list.filter((q) => q.cat === id).sort((a, b) => rank(a) - rank(b));
}
export const LESSONS = [
  { id: 'push', cat: 'basics', name: 'Push', say: 'Swipe down by your foot', at: 'side', path: [[0, 0], [0, -190, 330]], min: 0 },
  { id: 'steer', cat: 'basics', name: 'Carve', say: 'Left and right along the bottom', at: 'deck', path: [[0, 0], [0.75, 0, 350], [-0.75, 0, 700]], hold: 300, min: 2, times: 4 },
  { id: 'tuck', cat: 'basics', name: 'Tuck', say: 'Forward and hold', at: 'deck', path: [[0, 0], [0, 1.1, 350]], hold: 900, min: 2 },
  { id: 'brake', cat: 'basics', name: 'Brake', say: 'All the way back and hold', at: 'deck', path: [[0, 0], [0, -1, 250]], hold: 1100, min: 4 },
  { id: 'ollie', cat: 'flips', name: 'Ollie', say: 'Up, above the line', at: 'above', path: [[0, 0], [0, 130, 170]], min: 2, tricks: [T.OLLIE] },
  { id: 'kickflip', cat: 'flips', name: 'Kickflip', say: 'Up to a side, let go', at: 'above', path: [[-48, 0], [48, 96, 180]], flips: true, min: 3, tricks: [T.KICKFLIP] },
  { id: 'heelflip', cat: 'flips', name: 'Heelflip', say: 'Up to the other side, let go', at: 'above', path: [[48, 0], [-48, 96, 180]], flips: true, min: 3, tricks: [T.HEELFLIP] },
  { id: 'shuvit', cat: 'flips', name: 'Pop shove-it', say: 'Flat to a side, let go', at: 'above', path: [[-65, 30], [65, 30, 150]], flips: true, min: 3, tricks: [T.SHUVIT] },
  { id: 'treflip', cat: 'flips', name: '360 flip', say: 'Flat to the other side, let go', at: 'above', path: [[65, 30], [-65, 30, 150]], flips: true, min: 3, tricks: [T.TREFLIP] },
  { id: 'impossible', cat: 'flips', name: 'Impossible', say: 'Up and straight back down', at: 'above', path: [[-9, 0], [-9, 110, 140], [9, 110, 20], [9, 40, 80]], min: 3, tricks: [T.IMPOSSIBLE] },
  { id: 'spin', cat: 'flips', name: 'Ollie 180', say: 'Up, then hold to a side', at: 'above', path: [[-50, 0], [-50, 115, 100], [50, 115, 180]], hold: 500, min: 3, tricks: [T.S180, T.S360] },
  { id: 'squat', cat: 'stance', name: 'Squat slide', say: 'A quick swipe to a side, and stay', at: 'deck', path: [[0, 0], [1.2, 0, 110]], hold: 900, min: 6, slide: 1 },
  { id: 'glove', cat: 'stance', name: 'Glove-down slide', say: 'Forward, then a quick swipe', at: 'deck', path: [[0, 0], [0, 1, 250], [1.2, 1, 110]], hold: 900, min: 6, slide: 2 },
  { id: 'stand', cat: 'stance', name: 'Stand-up slide', say: 'Back, then a quick swipe', at: 'deck', path: [[0, 0], [0, -0.8, 250], [1.2, -0.8, 110]], hold: 900, min: 6, slide: 0 },
  { id: 'slide180', cat: 'spins', name: '180 slide', say: 'Low to one side, sweep over and back, then low again', at: 'deck', path: [[0, 0], [-0.8, 0.95, 350], [-0.8, 0.95, 250], [0.8, -0.7, 115], [0.8, 0.9, 150]], hold: 700, min: 7, tricks: [T.SLIDE_180] },
  { id: 'slide360', cat: 'spins', name: '360 slide', say: 'Low to one side, wait, then sweep further, and stay back', at: 'deck', path: [[0, 0], [-0.9, 0.95, 350], [-0.9, 0.95, 350], [1.2, -0.8, 190]], hold: 1000, min: 8, tricks: [T.SLIDE_360] },
];
const ROUND = [100, 130]; // px that x 1 and y 1 are at least worth in a swirl: below a low white line a circle would be too flat, so it goes over the line
/* the new skater (skater/player.js) slides another way: a slide goes round as far as the thumb draws, and a thumb lifted out there lets go of it, so a check ends in the middle. He has no air brake */
const NEW = {
  squat: { path: [[0, 0], [0, 0.55, 300], [1.2, 0.55, 110], [1.2, 0.55, 520], [0, 0, 250]], hold: 200, say: 'Half forward, a quick swipe, stay, then back' },
  glove: { path: [[0, 0], [0, 1.05, 300], [1.2, 1.05, 110], [1.2, 1.05, 520], [0, 0, 250]], hold: 200, say: 'Forward, a quick swipe, stay, then back' },
  stand: { path: [[0, 0], [0, -0.8, 250], [1.2, -0.8, 110], [1.2, -0.8, 600], [0, 0, 250]], hold: 200, say: 'Back, a quick swipe, stay, then home' },
  slide180: { path: swirl(120), round: ROUND, hold: 0, say: 'Quick swipe to a side, curve round like a U, and lift' },
  push: { foot: 1, say: 'Swipe down on the side of your back foot' },
  slide360: { path: swirl(390), round: ROUND, hold: 0, say: 'Start like a 180 and keep going round: a full circle' },
};
/** One swirl of the thumb, as [x, y, ms]: forward, a quick swipe out to a side, then round and round without a stop. turn: how many degrees past straight out it goes, ms: how long a full circle takes. */
export function swirl(turn, { d = 1, y = 0.9, before = 300, ms = 620, x = 1, cx = 0.15, down = 0.42 } = {}) {
  const pts = [[0, 0], [0, y, before], [d * (cx + (x - cx) * 0.6), y, 80]], cy = y - down;
  for (let a = 36; a <= turn; a += 12) { const k = (a * Math.PI) / 180; pts.push([d * (cx + (x - cx) * Math.sin(k)), cy + down * Math.cos(k), (ms * 12) / 360]); }
  return pts;
}
export const NEW_LESSONS = LESSONS.filter((q) => q.id !== 'brake').map((q) => ({ ...q, ...NEW[q.id] }));
NEW_LESSONS.push({ id: 'check270', cat: 'spins', name: '270 check', say: 'Round like a 360, but stop before the circle closes, and stay', at: 'deck', path: swirl(265), round: ROUND, hold: 1200, min: 8, tricks: [T.CHECK_270] });
NEW_LESSONS.splice(NEW_LESSONS.findIndex((q) => q.id === 'stand') + 1, 0, { id: 'grab', cat: 'grabs', name: 'Grab the board', say: 'Rest your other thumb on the screen, then forward and a quick swipe. Still is Melon. Move it toward another name for that grab', at: 'deck', flips: true,
  path: [[0, 0], [0, 0.8, 300], [0, 0.8, 350], [1.1, 0.8, 110], [1.1, 0.8, 800], [0, 0, 250]], hold: 200, min: 6, other: { from: 150, to: 1600 } });
/* each grab by itself, to pick from the list; the one lesson above is enough to go on. grab: its id. move: px the other thumb goes once he slides, x right and y up: the same for every rider */
const GRAB = NEW_LESSONS.find((q) => q.id === 'grab'), grabs = (id, name, grab, say, move, toes = false) => ({ ...GRAB, id, name, grab, extra: true, say: `Other thumb down, then forward and a quick swipe ${toes ? 'to his toes' : 'to his heels'}. ${say}`, path: toes ? GRAB.path.map(([x, ...r]) => [-x, ...r]) : GRAB.path, side: toes ? -1 : 1, other: { ...GRAB.other, move } });
NEW_LESSONS.push(grabs('melon', 'Melon', T.MELON, 'Keep the other thumb still'), grabs('tail', 'Tail grab', T.TAIL, 'Then slide the other thumb down', [0, -60]), grabs('stale', 'Stalefish', T.STALE, 'Then slide the other thumb right', [50, 0]), grabs('nose', 'Nose grab', T.NOSE, 'Then slide the other thumb up', [0, 60], true), grabs('indy', 'Indy', T.INDY, 'Then slide the other thumb left', [-50, 0], true));
NEW_LESSONS.push({ ...NEW_LESSONS[0], id: 'mongo', name: 'Mongo push', say: 'Swipe down on the other side: the front foot pushes', foot: -1 });
/* the realistic skater (skater/player2.js). His hand goes to the road as the thumb goes into the upper half, so a squat is asked for level. A full circle wants a wider swirl and more speed.
   Stopping short of the circle and staying is not a move he has: it takes him all the way round, so there is no 270 check to teach him. */
const REAL = {
  squat: { path: [[0, 0], [0, 0.1, 300], [1.2, 0.1, 110], [1.2, 0.1, 520], [0, 0, 250]], say: 'A quick swipe to a side, stay, then back' },
  slide360: { path: swirl(330, { x: 1.3, cx: 0.2 }), min: 11 },
};
export const REAL_LESSONS = NEW_LESSONS.filter((q) => q.id !== 'check270').map((q) => ({ ...q, ...REAL[q.id] }));
const CHECK_TICKS = 24, HAND_TICKS = 12, WIDE = 0.6; // of his slides: the shortest that counts, how long the hand has to be on the road to count as down, and how far across the board has to go (rad)
const TIMES = 3;

/** Where the thumb goes on this screen: { pts: [[x, y, t ms], ...], end } in px and ms from the start. deck = place() of thumb_ui.js. */
export function pathOf(q, deck, stance = 1) {
  const { W, H, top, home, held, reach, rise, fore = null, bak = rise } = deck, m = q.flips && stance < 0 ? -1 : 1; let t = 0, at, kx = 1, ky = 1, pace = 1;
  if (q.at === 'deck') { at = held || home; kx = Math.max(reach, q.round ? q.round[0] : 0); ky = rise; pace = kx / 78; } else if (q.at === 'above') { at = [W / 2, top - 52]; ky = pace = Math.min(1, (at[1] - H * 0.29) / 130); } else if (q.at === 'other') { at = [W / 2 - m * (q.side || 1) * W * 0.24, top - 80]; } else { at = [q.foot && q.foot * stance > 0 ? SIDE : W - SIDE, Math.max(H * 0.3, Math.min(H * 0.45, top - 202))]; ky = pace = Math.min(1, (top - 12 - at[1]) / 190); } // a small reach is as quick
  const up = q.at === 'deck' && fore ? Math.max(fore(at[1]), q.round ? q.round[1] : 0) : ky, dn = q.at === 'deck' ? bak : ky; // the new skater's thumb has more room forward than back
  const pts = q.path.map(([x, y, ms = 0], i, all) => [at[0] + (q.at === 'other' ? 1 : m) * x * kx, Math.min(H - 4, at[1] - y * (y > 0 ? up : dn)), (t += (q.at === 'deck' ? ms < 200 : i && y !== all[i - 1][1]) ? ms * pace : ms)]);
  return { pts, end: t };
}
/** Where the other thumb rests: clear of the one that steers, on the side he does not slide to. */
export const otherAt = (q, { W, top }, stance = 1) => [W / 2 - (q.flips && stance < 0 ? -1 : 1) * (q.side || 1) * W * 0.3, top - 60];
/** The thumb on the path at t ms. */
export function along(pts, t) {
  for (let i = 1; i < pts.length; i++) { const [x0, y0, a] = pts[i - 1], [x1, y1, b] = pts[i]; if (t < b) { const k = Math.max(0, (t - a) / (b - a)); return [x0 + (x1 - x0) * k, y0 + (y1 - y0) * k]; } }
  return pts[pts.length - 1];
}

/** What has been done so far. Kept on the device. */
export function createProgress(storage = null, list = LESSONS) {
  const KEY = list === LESSONS ? 'deathfog.lessons' : 'deathfog.lessons.new', byId = (id) => list.find((q) => q.id === id) || null; let d = { n: {}, pick: '', off: false };
  try { const o = JSON.parse(storage?.getItem(KEY) || 'null'); if (o && typeof o === 'object') d = { n: o.n && typeof o.n === 'object' ? o.n : {}, pick: byId(o.pick) ? o.pick : '', off: !!o.off }; } catch { /* blocked, or not ours */ }
  const save = () => { try { storage?.setItem(KEY, JSON.stringify(d)); } catch { /* blocked */ } };
  const leans = list === LESSONS ? 0.45 : 0.18; // how far over counts as a carve
  const need = (q) => q.times || TIMES, count = (q) => Math.min(need(q), d.n[q.id] | 0), done = (q) => count(q) >= need(q);
  let side = 0, seen = null, mongo = false, low = 0, deep = 0, slid = [0, 0, 0], again = 0, hands = 0, held = 0; // again: times a picked one that was learned long ago has been done since
  const api = {
    need, count, done, list, byId,
    get hints() { return !d.off; }, setHints(v) { d.off = !v; save(); },
    /** The one to work on: the picked one, else the first not yet learned. */
    get now() { return byId(d.pick) || list.find((q) => !q.extra && !done(q)) || null; },
    get picked() { return !!d.pick; },
    pick(id) { d.pick = byId(id) ? id : ''; again = 0; save(); },
    /** Done once more. Returns the lesson when that finished it: learned now, or picked and practised again. */
    did(id) {
      const q = byId(id); if (!q) return null; let all;
      if (done(q)) { if (d.pick !== id) return null; all = ++again >= need(q); } else { d.n[id] = count(q) + 1; all = done(q); }
      if (all && d.pick === id) d.pick = ''; save(); return all ? q : null;
    },
    /** A local event of the skater. Returns the lesson it belongs to. */
    event(type, a) { return type === 'push' ? byId('push') : type === 'trick' ? list.find((q) => q.tricks?.includes(a)) || null : null; },
    /** The ones that are no trick: watched in the skater's state, once a frame. */
    watch(s) {
      const roll = s.state === 0 && s.speed > 2, lean = roll && Math.abs(s.sh) > leans ? Math.sign(s.sh) : 0; let id = '';
      if (lean && lean !== side) { if (side) id = 'steer'; side = lean; }
      deep = roll && s.tuck > 0.6 ? deep + 1 : 0; if (deep === 25) id = 'tuck';
      low = roll && s.low < -0.85 ? low + 1 : 0; if (low === 9) id = 'brake';
      if (s.check) { // the realistic skater says what his slide was: every one of them has `edging` set, and no `style`
        if (s.state === 2) seen = s.check; else if (seen) { const c = seen; seen = null; if (s.state === 0 && c.n >= CHECK_TICKS && c.wide >= WIDE && !c.round) { const k = c.hand >= HAND_TICKS ? 2 : c.up > c.n / 2 ? 0 : 1; id = list.find((q) => q.slide === k).id; } }
      } else if (s.state === 2 && !s.edging) { if (!s.turned) slid[s.style | 0]++; } else if (slid[0] + slid[1] + slid[2]) { const k = slid.indexOf(Math.max(...slid)); if (s.state === 0 && slid[k] >= 24 && !s.turned) id = list.find((q) => q.slide === k).id; slid = [0, 0, 0]; }
      if (s.state !== 2 || s.grab !== held) hands = 0; held = s.state === 2 ? s.grab || 0 : 0; if (held) hands++; if (hands === 20) id = d.pick && byId(d.pick).grab === held ? d.pick : done(byId('grab') || {}) ? list.find((q) => q.grab === held)?.id : 'grab';
      if (!!s.mongo !== mongo && (mongo = !mongo)) id = 'mongo';
      return byId(id);
    },
  };
  return api;
}

const REST = 800, SHOWN = 7000, QUIET = 20000, HIT = 700, LIFT = 480; // ms between two runs of the ball; how long a path not asked for stays, and stays away; how long a hit shows, and the ring where the thumb lifts
/** The path on the screen. lift: show where and when the thumb lifts, as hand.js does. where() = place() of thumb_ui.js, or null when one thumb is not in use. */
export function createLessons({ doc = document, root = doc.body, storage = null, where, list = LESSONS, lift = false, onLearned = () => {}, onDid = () => {} }) {
  const p = createProgress(storage, list), win = doc.defaultView, el = doc.createElement('div'); el.className = 'df-lesson'; el.setAttribute('aria-hidden', 'true');
  el.innerHTML = `<svg><path class="under"/><path class="line"/><path class="under tip"/><path class="line tip"/><circle class="under" r="13"/><circle class="line" r="13"/><circle class="ball" r="9"/>${lift ? '<circle class="up"/>' : ''}<g class="two"><circle class="under" r="26"/><circle class="line" r="26"/><circle class="ball" r="9"/></g></svg><b></b><b class="two">Other thumb</b>`;
  root.appendChild(el);
  const all = (s) => [...el.querySelectorAll(s)], lines = all('path:not(.tip)'), tips = all('.tip'), two = all('.two'), rings = all('svg > circle:not(.ball):not(.up)'), ball = el.querySelector('.ball'), up = el.querySelector('.up'), name = el.querySelector('b'), still = win.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  let shown = null, key = '', path = null, t0 = 0, from = 0, rest = 0, hit = 0;
  const mark = () => { if (doc.body) doc.body.dataset.dfHints = p.hints ? 'on' : 'off'; };
  const hide = () => { if (shown) { el.classList.remove('on', 'hit'); delete el.dataset.id; shown = null; key = ''; } };
  function draw(q, deck, stance) {
    path = pathOf(q, deck, stance); const { pts } = path, [ex, ey] = pts[pts.length - 1], [px, py] = pts[pts.length - 2], a = Math.atan2(ey - py, ex - px), r = (d, k) => `${(ex + 15 * Math.cos(a + d) * k).toFixed(1)} ${(ey + 15 * Math.sin(a + d) * k).toFixed(1)}`;
    const line = `M${pts.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}`; for (const n of lines) n.setAttribute('d', line);
    for (const n of tips) n.setAttribute('d', `M${r(2.5, 1)}L${ex.toFixed(1)} ${ey.toFixed(1)}L${r(-2.5, 1)}`);
    for (const n of rings) { n.setAttribute('cx', pts[0][0].toFixed(1)); n.setAttribute('cy', pts[0][1].toFixed(1)); }
    const o = q.other ? otherAt(q, deck, stance) : null; for (const n of two) n.style.display = o ? '' : 'none'; if (o) { two[0].setAttribute('transform', `translate(${o[0].toFixed(1)} ${o[1].toFixed(1)})`); two[1].style.transform = `translate(${o[0].toFixed(1)}px, ${(o[1] - 42).toFixed(1)}px) translate(-50%, -50%)`; }
    name.textContent = q.name; const half = q.name.length * 5 + 8, low = ey >= Math.max(...pts.map((o) => o[1])) && ey > py, y = low ? ey + 24 : Math.min(...pts.map((o) => o[1])) - 24; name.style.transform = `translate(${Math.min(deck.W - half, Math.max(half, ex)).toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%)`;
  }
  mark();
  return {
    progress: p,
    get hints() { return p.hints; }, setHints(v) { p.setHints(v); mark(); if (!v) hide(); },
    /** Picked on the Tricks page. show: turn the hints on, for where the drawn path is the only way to practise; practise.js draws its own, and leaves the switch as the player set it. */
    practise(id, show = true) { p.pick(id); if (show && !p.hints) { p.setHints(true); mark(); } rest = 0; },
    event(type, a) { this.did(p.event(type, a)); },
    did(q) { if (!q) return; onDid(q); if (shown === q) { hit = win.performance.now() + HIT; el.classList.add('hit'); } const l = p.did(q.id); if (l) onLearned(l); },
    /** Once a drawn frame. open: in the open world, where a lesson nobody asked for may show too. */
    frame(s, { open = true, quiet = false } = {}) { // quiet: count, and draw nothing
      const deck = where(), now = win.performance.now(); if ((!deck && !padInUse(doc)) || s.afoot || s.kind && s.kind !== 'skater') { hide(); return; }
      this.did(p.watch(s)); if (quiet || !deck) { hide(); return; } // with a controller there is no thumb to draw the way for: it only counts
      if (now < hit) return; el.classList.remove('hit');
      let q = p.now; const picked = p.picked; if (!p.hints || !q || (!open && !picked) || s.state === 1 || s.state === 2 || s.state === 4) { hide(); return; }
      if ((s.speed || 0) < q.min - (shown === q ? 0.7 : 0)) { q = list[0]; if (!picked && p.done(q)) { hide(); return; } } // too slow for it: get going first. Someone who knows how sees the feet at the sides (thumb_ui.js)
      if (!picked && q !== list[0]) { if (now < rest) { hide(); return; } if (shown === q && now - from > SHOWN) { rest = now + QUIET; hide(); return; } }
      const way = (s.stance || 1) * (q.foot && s.fakie ? -1 : 1), k = [q.id, way, deck.W, deck.H, Math.round(deck.top), ...(q.at === 'deck' && deck.held || [])].join();
      if (k !== key) { if (shown !== q) from = now; if (shown !== q || q.at !== 'deck') t0 = now; shown = q; key = k; draw(q, deck, way); el.dataset.id = q.id; el.classList.add('on'); }
      el.classList.toggle('dim', q.at === 'deck' ? !!deck.held : deck.busy); // a thumb is at it
      const t = still ? 0 : (now - t0) % (path.end + (q.hold || 0) + REST), [x, y] = along(path.pts, t);
      ball.setAttribute('cx', x.toFixed(1)); ball.setAttribute('cy', y.toFixed(1)); ball.style.opacity = t > path.end + (q.hold || 0) + 60 ? 0 : 1; // gone = let go
      if (q.other) two[0].lastChild.style.opacity = t >= q.other.from && t < q.other.to ? 1 : 0; // it is down
      if (up) { const k = still ? -1 : (t - path.end - (q.hold || 0)) / LIFT; up.style.opacity = k > 0 && k < 1 ? 1 - k : 0; if (k > 0 && k < 1) { up.setAttribute('cx', x.toFixed(1)); up.setAttribute('cy', y.toFixed(1)); up.setAttribute('r', (9 + 24 * k).toFixed(1)); } }
    },
    hide,
    destroy() { el.remove(); if (doc.body) delete doc.body.dataset.dfHints; },
  };
}
