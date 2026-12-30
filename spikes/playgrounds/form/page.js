/* Form check: George watches the player's skater ride, stops him, taps the part that looks off, marks the stretch of time and says what is wrong with it. The rides are the game's own (ride.js), the parts and angles are in body.js.
   Kept in the page's database: notes/<id>, what was said, with the angles of that stretch; films/<id>, the ride's thumb and the stretch as he was drawn then, so that a page built from a later skater can show "when marked" beside "now".
   An agent reads them with tools/play/form.mjs, and answers by writing reply and state: 'changed' into the note. window.__form is for taking pictures. */
import * as THREE from 'three';
import { createEntities } from '../../../site/v3/game/render/entities.js';
import { SKATER_SCALE } from '../../../site/v3/game/render/scale.js';
import { createHand } from '../../../site/v3/game/ui/hand.js';
import { makeRoom } from '../../../site/v3/game/open/room.js';
import { RIDES, HZ, rideOf, start, film as filmOf, look, filmAt, packed, unpacked, get, handOf, joints } from './ride.js';
import { PARTS, ANY, SAY, bonesOf, measure, over } from './body.js';

const $ = (id) => document.getElementById(id), el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.filter((k) => k != null)); return e; };
const button = (textContent, onclick, on) => { const b = el('button', { type: 'button', textContent, onclick }); if (on !== undefined) b.setAttribute('aria-pressed', String(on)); return b; };
const NOW = 0x35c7b8, THEN = 0xff9d4d, PANTS = 0x5b4a3c, MARK = '#ffd479', PICK = '#5ef2ff', LONGEST = 20, GOOD = ANY[ANY.length - 1];

// @sec: the picture
const canvas = $('gl'), renderer = new THREE.WebGLRenderer({ canvas, antialias: true, stencil: true }), room = makeRoom(THREE), { scene } = room, camera = new THREE.PerspectiveCamera(32, 1, 0.05, 90);
const ents = createEntities({ THREE, scene, groundAt: () => 0, maxSkaters: 2, maxFar: 1, maxVehicles: 1, morePoses: true });
const stripes = new THREE.InstancedMesh(new THREE.PlaneGeometry(2.2, 0.1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xc9d3de }), 60), m4 = new THREE.Matrix4(); stripes.frustumCulled = false; scene.add(stripes); // they show which way the road goes
const glowMat = (color) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.55, depthTest: false, stencilWrite: true, stencilRef: 1, stencilFunc: THREE.NotEqualStencilFunc, stencilZPass: THREE.ReplaceStencilOp }), GLOW = { pick: glowMat(PICK), mark: glowMat(MARK) }, ball = new THREE.SphereGeometry(1, 16, 12), tube = new THREE.CylinderGeometry(1, 1, 1, 16, 1, true), plank = new THREE.BoxGeometry(1, 0.09, 0.27), glows = []; // drawn over the clothes, and where two of them overlap only once
const rodMat = [new THREE.MeshBasicMaterial({ color: PICK, depthTest: false }), new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false, transparent: true, opacity: 0.75 })], rods = rodMat.map((m) => { const r = new THREE.Mesh(tube, m); r.renderOrder = 5; scene.add(r); return r; });
const va = new THREE.Vector3(), vb = new THREE.Vector3(), vc = new THREE.Vector3(), upY = new THREE.Vector3(0, 1, 0), along = (mesh, a, b, r) => { mesh.position.copy(a).add(b).multiplyScalar(0.5); vc.subVectors(b, a); const l = vc.length(); mesh.scale.set(r, l || 1e-4, r); mesh.quaternion.setFromUnitVectors(upY, vc.normalize()); };
let used = 0; const glow = (geo, mat) => { const g = glows[used] || (glows[used] = new THREE.Mesh(geo, mat), scene.add(glows[used]), glows[used]); used++; g.geometry = geo; g.material = mat; g.visible = true; g.matrixAutoUpdate = true; return g; };
const jointAt = (v, w, i) => v.set(w[i * 3], w[i * 3 + 1], w[i * 3 + 2]);
function light(id, part, mat, fakie) {
  const s = ents.inspect(id); if (!s) return; if (part === 'board') { const g = glow(plank, mat); g.matrixAutoUpdate = false; g.matrix.copy(s.boardAt); return; }
  for (const [a, b, r] of bonesOf(part, fakie)) { const R = r * SKATER_SCALE; jointAt(va, s.world, a); jointAt(vb, s.world, b); for (const v of a === b ? [va] : [va, vb]) { const g = glow(ball, mat); g.position.copy(v); g.scale.setScalar(R); g.quaternion.identity(); } if (a !== b) along(glow(tube, mat), va, vb, R); }
}
/* across the shoulders or hips, and white beside it what square to the road would be */
function guide(id, parts) {
  const part = parts.find((p) => p === 'shoulders' || p === 'hips'), s = part && ents.inspect(id); for (const r of rods) r.visible = !!s; if (!s) return; const [[a, b]] = bonesOf(part); jointAt(va, s.world, a); jointAt(vb, s.world, b);
  const mid = va.clone().add(vb).multiplyScalar(0.5), way = vb.clone().sub(va).normalize().multiplyScalar(0.55), flat = new THREE.Vector3(0, 0, 0.55); along(rods[0], mid.clone().sub(way), mid.clone().add(way), 0.014); along(rods[1], mid.clone().sub(flat), mid.clone().add(flat), 0.01);
}

// @sec: what is shown
const VIEWS = [['Behind', Math.PI, 0.12], ['Chest', -Math.PI / 2, 0.1], ['Ahead', 0, 0.12], ['Back', Math.PI / 2, 0.1], ['Above', Math.PI, 1.35]], SPEEDS = [[1, '1×'], [0.5, '½×'], [0.25, '¼×']];
const S = { mode: 'watch', film: null, tick: 0, playing: true, speed: 0, view: 0, yaw: Math.PI, up: 0.12, near: 1, parts: [], off: [], much: '', say: '', from: 0, to: 0, note: null, then: null, side: 'now', wait: false, told: '', win: null }, films = new Map(); let notes = [], db = null, dbSaid = 'Loading your notes', live = null, cut = true;
const ends = () => (S.mode === 'mark' || S.mode === 'note' ? [S.from, S.to] : [0, S.film ? S.film.frames.length - 1 : 0]), secs = (t) => (t / HZ).toFixed(1), parts = (n) => n.parts.map((p) => PARTS[p]?.name || p).join(', '), words = (n) => [n.off.join(', ').toLowerCase(), n.much && n.off.length ? `(${n.much.toLowerCase()})` : ''].filter(Boolean).join(' ');
const here = () => notes.filter((n) => S.film && n.ride?.id === S.film.ride.id && n.ride.id !== 'mine' && n.state !== 'done');

/** He rides it, a part in every picture, so that the page stays alive. */
let turn = 0;
async function ready(ride, key) {
  const mine = ++turn, had = films.get(key); if (had) return had; S.wait = true; tell(); const r = start(ride), all = Math.round(ride.seconds * HZ); let t = performance.now();
  for (let i = 0; i < all; i++) { r.step(); if (r.over) break; if (performance.now() - t > 14) { await new Promise((f) => setTimeout(f)); if (mine !== turn) return null; t = performance.now(); } }
  const q = filmOf(r); films.set(key, q); return q;
}
async function open(id, tick = 0) { S.mode = 'watch'; S.parts = []; S.note = S.then = null; S.side = 'now'; S.pickRide = id; draw(); const q = await ready(id === 'mine' ? S.mine : rideOf(id), id === 'mine' ? S.mine : id); if (!q) return; S.wait = false; S.film = q; S.tick = tick; cut = true; draw(); }

// @sec: marking
function pick(part, more = true) {
  if (S.wait || !S.film || S.mode === 'ride') return; if (S.mode !== 'mark') { S.told = ''; S.newId = null; S.mark = {}; Object.assign(S, { mode: 'mark', win: null, parts: [], off: [], much: '', say: '', note: null, then: null, side: 'now', from: Math.max(0, Math.round(S.tick) - 24), to: Math.min(last(), Math.round(S.tick) + 24), at: Math.round(S.tick), playing: false }); }
  const i = S.parts.indexOf(part); if (i < 0) S.parts.push(part); else if (more) S.parts.splice(i, 1); const can = offers(); S.off = S.off.filter((o) => can.includes(o)); draw();
}
const offers = () => [...new Set([...S.parts.flatMap((p) => PARTS[p].off), ...ANY])];
/* he is no longer waited for: the film shown before stays */
const leave = () => { if (S.wait) { turn++; S.wait = false; } if (S.film) S.pickRide = S.film.ride.id; };
const stop = () => { leave(); if (!S.film) { open(RIDES[0].id); return; } Object.assign(S, { mode: 'watch', parts: [], off: [], say: '', note: null, then: null, side: 'now' }); cut = true; draw(); };
async function save(status, b) {
  if (!db) { status.textContent = dbSaid; return; } b.disabled = true; status.textContent = 'Saving'; const mark = S.mark, mine = () => S.mark === mark && S.mode === 'mark', id = (S.newId ||= `n${Date.now()}`), { points, size, ...ride } = S.film.ride;
  const note = { v: 1, made: new Date().toISOString(), by: 'George', ride, parts: [...S.parts], off: [...S.off], much: S.much, say: S.say.trim(), from: S.from, to: S.to, at: S.at, view: [S.yaw, S.up].map((v) => Math.round(v * 100) / 100), angles: Object.fromEntries(Object.entries(over(S.film.frames.slice(S.from, S.to + 1))).filter(([p]) => S.parts.includes(p) || p === 'board')), state: 'open', reply: '' };
  try { await db.doc(`films/${id}`).set({ v: 1, ride: { ...ride, size, points: points.join(';') }, kept: packed(S.film.frames, S.from, S.to) }); await db.doc(`notes/${id}`).set(note); put({ id, ...note }); if (mine()) stop(); else draw(); flash('Saved. Tell Claude in the project when you are done.'); } catch (e) { console.warn(e); b.disabled = false; status.textContent = 'It did not save. Your note is still here, so try again.'; if (!mine()) flash('Your last note did not save.'); }
}
const put = (n) => { notes = [n, ...notes.filter((q) => q.id !== n.id)].sort((a, b) => (a.made < b.made ? 1 : -1)); };
let flashT = 0; const flash = (t) => { S.told = t; tell(); clearTimeout(flashT); flashT = setTimeout(() => { S.told = ''; tell(); }, 3500); };

// @sec: notes kept
async function show(n) {
  S.told = ''; Object.assign(S, { mode: 'note', win: null, note: n, parts: n.parts.filter((p) => PARTS[p]), from: n.from, to: n.to, tick: n.from, then: null, side: 'now', playing: true, pickRide: n.ride.id }); if (n.view) [S.yaw, S.up] = n.view; draw();
  try {
    const got = await db.doc(`films/${n.id}`).get(); if (S.note !== n) return; if (!got.exists) throw new Error('no film'); const d = got.data(), ride = { ...d.ride, points: d.ride.points.split(';').map((p) => p.split(',').map(Number)) }; S.then = unpacked(d.kept);
    const q = await ready(ride, n.id); if (!q || S.note !== n) return; S.film = q; S.win = null; S.wait = false; S.side = 'now'; cut = true; if (n.ride.id === 'mine') S.mine = ride; S.moved = S.then ? moved(q, S.then) : null; draw();
  } catch (e) { console.warn(e); if (S.note !== n) return; S.wait = false; S.lost = n.id; draw(); }
}
/** How far his joints are from where they were, cm at the worst moment. The board's lean and slide count as the way its end goes, 40 cm out. */
function moved(q, then) { let most = 0; for (let i = 0; i < then.frames.length; i++) { const b = q.frames[then.from + i * then.every]; if (!b) return Infinity; most = Math.max(most, ...['tilt', 'slide'].map((k) => { const d = get(then.frames[i], k) - get(b, k); return Math.abs(Math.atan2(Math.sin(d), Math.cos(d))) * 0.4; })); const a = joints(then.frames[i]), c = joints(b); for (let k = 0; k < 51; k += 3) most = Math.max(most, Math.hypot(a[k] - c[k], a[k + 1] - c[k + 1], a[k + 2] - c[k + 2])); } return most * 100; }
async function answer(n, change) { if (!db) return; try { await db.doc(`notes/${n.id}`).update(change); Object.assign(n, change); put(n); show(n); } catch (e) { console.warn(e); flash('It did not save. Try again.'); } }
async function drop(n, b) { if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Tap again to delete'; return; } try { await db.doc(`notes/${n.id}`).delete(); await db.doc(`films/${n.id}`).delete().catch(() => {}); notes = notes.filter((q) => q.id !== n.id); stop(); list(); } catch (e) { console.warn(e); flash('It could not be deleted. Try again.'); } }
const list = () => { leave(); S.told = ''; S.mode = 'list'; S.parts = []; S.note = S.then = null; S.side = 'now'; draw(); };

// @sec: riding it himself
const hand = createHand({ line: true }); let t0 = 0, thumb = null, shown = { x: 0, y: 0, down: false, n: 0 };
function mount() { turn++; const size = [innerWidth, innerHeight, Math.round(innerHeight * 0.7)]; S.mode = 'ride'; S.wait = false; S.parts = []; S.note = S.then = null; S.pickRide = 'mine'; live = start({ id: 'mine', name: 'My ride', mph: 18, grade: 0.06, seconds: LONGEST, size, points: [] }); live.step(); t0 = 0; thumb = null; shown = { x: 0, y: 0, down: false, n: 0 }; cut = true; draw(); }
/* a touch counts from the next tick on, and is written down as that, so that playing it back gives the same ride */
const touch = (kind, e) => { if (!t0) t0 = performance.now() - (live.frames.length * 1000) / HZ; live.ride.points.push([Math.max(Math.round(performance.now() - t0), Math.ceil((live.frames.length * 1000) / HZ)), kind, Math.round(e.clientX), Math.round(e.clientY)]); shown.x = e.clientX; shown.y = e.clientY; shown.down = kind !== 2; if (!kind) shown.n++; };
function rolled() { const now = performance.now(); if (now - t0 - (live.frames.length * 1000) / HZ > 200) t0 = now - (live.frames.length * 1000) / HZ - 200; let over = false; while ((live.frames.length * 1000) / HZ < now - t0 && !over) { live.step(); over = live.over || live.frames.length >= LONGEST * HZ; } if (over) done(); }
function done() { hand.hide(); const q = filmOf(live); live = null; if (q.frames.length < HZ) { open(RIDES[0].id); return; } q.ride.seconds = q.frames.length / HZ; S.mine = q.ride; films.set(S.mine, q); S.playing = true; open('mine'); }

// @sec: panel and words
function tell() {
  const line = (a, b) => $('say').replaceChildren(a, ...(b ? [el('small', { textContent: b })] : [])); if (S.told) return line(S.told); if (S.wait) return line('He is riding it, one moment'); if (S.mode === 'ride') return line(t0 ? '' : 'Touch below the line to set off', t0 ? '' : 'Left and right to carve, a fast swipe to slide, up to crouch'); if (!S.film) return line('');
  const f = frame(); if (S.parts.length) { const w = measure(f); return line(S.parts.map((p) => PARTS[p].name).join(', '), S.parts.length ? SAY[S.parts[S.parts.length - 1]](w) : ''); }
  const on = here().filter((n) => S.tick >= n.from && S.tick <= n.to); if (on.length && S.mode === 'watch') return line(parts(on[0]), words(on[0]) || on[0].say); if (S.mode === 'mark') return line('Pick a part'); line(S.mode === 'watch' ? 'Tap the part of him that looks off' : '');
}
function draw() {
  document.body.classList.toggle('riding', S.mode === 'ride'); $('line').hidden = $('play').hidden = S.mode === 'ride' || S.mode === 'list';
  $('rides').replaceChildren(button(`Notes${notes.length ? ` ${notes.length}` : ''}`, () => (S.mode === 'list' ? stop() : list()), S.mode === 'list'), ...RIDES.map((r) => button(r.name, () => { S.playing = true; open(r.id); }, S.mode !== 'list' && S.pickRide === r.id)), button('Ride it myself', mount, S.mode !== 'list' && S.pickRide === 'mine'));
  $('play').replaceChildren(button(S.playing ? 'Pause' : 'Play', () => { S.playing = !S.playing; draw(); }), ...[['‹', -1, 'One step back'], ['›', 1, 'One step on']].map(([t, d, name]) => { const b = button(t, () => { S.playing = false; S.tick = clampTick(Math.round(S.tick) + d * 2); draw(); }); b.ariaLabel = name; return b; }), button(SPEEDS[S.speed][1], () => { S.speed = (S.speed + 1) % SPEEDS.length; draw(); }), button(`View: ${VIEWS[S.view][0].toLowerCase()}`, () => { S.view = (S.view + 1) % VIEWS.length; [, S.yaw, S.up] = VIEWS[S.view]; draw(); }));
  $('play').children[3].ariaLabel = `Speed ${SPEEDS[S.speed][1]}`; const old = $('more'), held = old.scrollTop, same = old.dataset.mode === S.mode; old.dataset.mode = S.mode; const kids = { mark: marking, note: noted, list: listed, ride: riding }[S.mode]?.() || [], foot = kids.find((k) => k.foot)?.foot || []; old.replaceChildren(...kids.filter((k) => !k.foot)); old.hidden = !old.childElementCount; $('foot').replaceChildren(...foot); $('foot').hidden = !foot.length; if (same) old.scrollTop = held; tell(); size(); draft();
}
/* a note half written outlives a new version of the page */
const hot = window.claude?.hot, draft = () => { try { hot?.snapshot?.(() => (S.mode === 'mark' && S.film ? { ride: S.film.ride, mark: Object.fromEntries(['parts', 'off', 'much', 'say', 'from', 'to', 'at', 'tick', 'yaw', 'up'].map((k) => [k, S[k]])) } : {})); } catch (e) { console.warn(e); } };
async function begin(d) { if (!d?.mark || !d.ride) { open('carves'); return; } if (d.ride.id === 'mine') S.mine = d.ride; await open(d.ride.id); if (!S.film || S.mode !== 'watch') return; pick(d.mark.parts[0]); Object.assign(S, d.mark, { win: null }); draw(); }
function marking() {
  const status = el('p', { role: 'status' }), box = el('textarea', { rows: 1, maxLength: 1500, placeholder: 'What should it look like instead?', ariaLabel: 'In your own words', value: S.say }), ok = button('Save note', () => save(status, ok)), can = () => { ok.disabled = !S.parts.length || !(S.off.length || S.say.trim()); }; ok.className = 'main'; box.oninput = () => { S.say = box.value; can(); draft(); }; can(); if (!db) status.textContent = dbSaid;
  const flip = (l, v) => { const i = l.indexOf(v); if (i < 0) l.push(v); else l.splice(i, 1); draw(); };
  return [el('div', { className: 'row', role: 'group', ariaLabel: 'Part of the body' }, ...Object.entries(PARTS).map(([k, p]) => button(p.name, () => pick(k), S.parts.includes(k)))), el('div', { className: 'row wrap', role: 'group', ariaLabel: 'What is off' }, ...offers().map((o) => button(o, () => flip(S.off, o), S.off.includes(o)))), S.off.some((o) => o !== GOOD) ? el('div', { className: 'row', role: 'group', ariaLabel: 'How much' }, ...['A little', 'A lot'].map((w) => button(w, () => { S.much = S.much === w ? '' : w; draw(); }, S.much === w))) : null, box, status].filter(Boolean).concat({ foot: [ok, button('Cancel', stop)] });
}
const STATE = { open: '', changed: 'Changed, have a look', done: 'Settled' };
function noted() {
  const n = S.note, out = [el('h2', { textContent: `${parts(n)}: ${words(n) || 'see below'}` })]; if (n.say) out.push(el('p', { textContent: n.say })); if (n.by !== 'George') out.push(el('p', { textContent: `Put here by ${n.by}.` })); if (n.reply) out.push(el('p', { textContent: `Claude: ${n.reply}` })); if (S.lost === n.id) { out.push(el('p', { textContent: 'The picture of this note could not be loaded.' })); }
  else if (!S.wait && S.then) {
    if (S.moved > 1) { out.push(el('div', { className: 'row', role: 'group', ariaLabel: 'Which skater' }, ...[['then', 'When marked'], ['now', 'Now'], ['both', 'Both']].map(([k, t]) => button(t, () => { S.side = k; cut = true; draw(); }, S.side === k)))); if (S.side === 'both') out.push(el('p', { textContent: 'Orange is when it was marked, on the left. Green is now.' })); }
    else out.push(el('p', { textContent: 'He still rides this just as he did when it was marked.' }));
  }
  if (n.state === 'changed') out.push(el('div', { className: 'row' }, Object.assign(button('Looks right now', () => answer(n, { state: 'done' })), { className: 'main' }), button('Still off', () => answer(n, { state: 'open', again: (n.again || 0) + 1 })))); else if (n.state === 'done') out.push(el('p', { textContent: 'Settled.' }));
  const del = button('Delete', () => drop(n, del)); out.push({ foot: [button('All notes', list), del] }); return out;
}
const listed = () => [el('h2', { textContent: 'Notes' }), ...(notes.length ? notes.map((n) => { const b = el('button', { type: 'button', className: 'note', onclick: () => show(n) }, el('b', { textContent: `${parts(n)}: ${words(n) || n.say}` }), el('span', { textContent: `${n.ride.name}, ${secs(n.from)} to ${secs(n.to)} s` }), STATE[n.state] ? el('i', { textContent: STATE[n.state] }) : null); return b; }) : [el('p', { textContent: db ? 'None yet. Pick a ride, stop him where something looks off and tap that part of his body.' : dbSaid })]), { foot: [button('Back to the ride', stop)] }];
const riding = () => [{ foot: [button('Done', done), button('Cancel', () => { live = null; hand.hide(); open(RIDES[0].id); })] }];

// @sec: the timeline
const bar = $('line'), PAD = 12, clampTick = (t) => { const [a, b] = ends(); return Math.max(a, Math.min(b, t)); }, xOf = (t) => { const [a, b] = win(); return PAD + ((t - a) / Math.max(1, b - a)) * (bar.clientWidth - 2 * PAD); }, tOf = (x) => { const [a, b] = win(); return a + ((x - PAD) / (bar.clientWidth - 2 * PAD)) * (b - a); };
/* the ticks the timeline shows: the whole ride, or six seconds about a mark, so that its ends can be taken hold of */
const CLOSE = 6 * HZ, last = () => Math.max(S.film.frames.length - 1, S.then ? S.then.from + (S.then.frames.length - 1) * S.then.every : 0), win = () => { if (S.mode !== 'mark' && S.mode !== 'note') return [0, last()]; const w = Math.min(last(), Math.max(CLOSE, S.to - S.from + 60)); if (!S.win || S.win[1] - S.win[0] !== w) { const a = Math.max(0, Math.min(last() - w, Math.round((S.from + S.to - w) / 2))); S.win = [a, a + w]; } return S.win; };
function timeline() {
  const W = bar.clientWidth, H = bar.clientHeight, k = Math.min(2, devicePixelRatio || 1); if (!W || !S.film) return; if (bar.width !== Math.round(W * k) || bar.height !== Math.round(H * k)) { bar.width = Math.round(W * k); bar.height = Math.round(H * k); } const c = bar.getContext('2d'), F = S.film.frames; c.setTransform(k, 0, 0, k, 0, 0); c.clearRect(0, 0, W, H); c.font = '500 13px "Barlow Semi Condensed", system-ui, sans-serif'; c.textBaseline = 'middle';
  const mid = 22; c.strokeStyle = 'rgba(255,255,255,.3)'; c.lineWidth = 1; c.beginPath(); c.moveTo(PAD, mid); c.lineTo(W - PAD, mid); c.stroke(); c.strokeStyle = 'rgba(255,255,255,.75)'; c.lineWidth = 1.5; c.save(); c.beginPath(); c.rect(PAD, 0, W - 2 * PAD, H); c.clip(); c.beginPath(); let top = 0.12; for (const f of F) top = Math.max(top, Math.abs(get(f, 'h'))); for (let i = 0; i < F.length; i += 3) c.lineTo(xOf(i), mid + (get(F[i], 'h') / top) * 15); c.stroke(); c.restore(); // which way he is going, right is down
  if (S.mode === 'mark' || S.mode === 'note') { const a = xOf(S.from), b = xOf(S.to), col = S.mode === 'mark' ? PICK : MARK; c.fillStyle = col; c.globalAlpha = 0.28; c.fillRect(a, 3, b - a, 38); c.globalAlpha = 1; for (const x of [a, b]) { c.fillRect(x - 1.5, 3, 3, 38); if (S.mode === 'mark') { c.beginPath(); c.arc(x, 42, 8, 0, 7); c.fill(); } } }
  else { const row = []; for (const n of [...here()].sort((p, q) => p.from - q.from)) { let r = row.findIndex((e) => e < n.from); if (r < 0) { r = row.length; row.push(0); } row[r] = n.to; if (r > 1) continue; const a = xOf(n.from), w = Math.max(6, xOf(n.to) - a); c.fillStyle = n.off.includes(GOOD) ? '#8fe3b0' : MARK; c.fillRect(a, 42 + r * 11, w, 9); } }
  c.fillStyle = '#fff'; c.fillRect(xOf(S.tick) - 1, 0, 2, 41); const t = S.mode === 'mark' ? `${secs(S.from)} to ${secs(S.to)} s` : `${secs(S.tick)} s`; c.textAlign = 'right'; c.fillStyle = 'rgba(255,255,255,.84)'; if (S.mode !== 'watch' || !here().length) c.fillText(t, W - PAD, H - 8); if (S.mode === 'mark') { c.textAlign = 'left'; c.fillText('Drag the round ends', PAD, H - 8); } bar.ariaValueNow = secs(S.tick); bar.ariaValueMax = secs(F.length - 1); bar.ariaValueText = `${secs(S.tick)} seconds`;
}
let grip = null, gripX = 0; const slideTo = () => { const t = tOf(Math.max(PAD, Math.min(bar.clientWidth - PAD, gripX))), end = last(); S.playing = false; if (grip === 'from') S.tick = S.from = Math.round(Math.max(0, Math.min(S.to - 6, t))); else if (grip === 'to') S.tick = S.to = Math.round(Math.min(end, Math.max(S.from + 6, t))); else S.tick = S.mode === 'mark' ? Math.max(0, Math.min(end, t)) : clampTick(t); };
/* held at an edge, the timeline moves on */
function pan() { if (!grip || S.mode !== 'mark') return; const W = bar.clientWidth, d = gripX < PAD + 8 ? -2 : gripX > W - PAD - 8 ? 2 : 0, w = win(); if (!d || w[0] + d < 0 || w[1] + d > last()) return; w[0] += d; w[1] += d; slideTo(); }
bar.onpointerdown = (e) => { if (!S.film) return; bar.setPointerCapture(e.pointerId); const r = bar.getBoundingClientRect(), x = e.clientX - r.left, low = e.clientY - r.top > 24, a = Math.abs(x - xOf(S.from)), b = Math.abs(x - xOf(S.to)); grip = S.mode === 'mark' && Math.min(a, b) < (low ? 30 : 14) ? (a < b || (a === b && x < xOf(S.from)) ? 'from' : 'to') : 'time'; const was = S.playing; gripX = x; slideTo(); if (was) draw(); };
bar.onpointermove = (e) => { if (grip) { gripX = e.clientX - bar.getBoundingClientRect().left; slideTo(); } }; bar.onpointerup = bar.onpointercancel = () => { grip = null; };
bar.onkeydown = (e) => { const d = { ArrowLeft: -2, ArrowRight: 2 }[e.key]; if (!d || !S.film) return; e.preventDefault(); S.playing = false; S.tick = clampTick(Math.round(S.tick) + d); draw(); };

// @sec: every picture
const buf = [null, null], poses = [{}, {}], at = new THREE.Vector3(); let wasTick = 0, wasSide = '';
const frame = () => (live ? live.frames[live.frames.length - 1] : (buf[0] = filmAt(S.side === 'then' && S.then ? S.then : S.film, S.tick, buf[0] || undefined)));
function picture(dt) {
  if (live && t0) rolled(); if (!live && S.film && S.playing && !S.wait) { const [a, b] = ends(); S.tick += dt * HZ * SPEEDS[S.speed][0]; if (S.tick > b) S.tick = a; if (S.tick < a) S.tick = a; } used = 0; if (!live && !S.film) return;
  const f = frame(), both = !live && S.side === 'both' && S.then; if (cut || S.tick < wasTick || S.tick - wasTick > 12 || S.side !== wasSide) { ents.clear(); } cut = false; wasTick = S.tick; wasSide = S.side; // after a jump nothing of before may stay
  ents.begin(); const a = look(f, poses[0]); Object.assign(a, { id: 'a', color: S.side === 'then' ? THEN : NOW, pants: PANTS }); if (both) { a.z += 0.7; const g = (buf[1] = filmAt(S.then, S.tick, buf[1] || undefined)), b = look(g, poses[1]); Object.assign(b, { id: 'b', color: THEN, pants: PANTS, x: a.x, z: a.z - 1.4 }); ents.skater(b); } ents.skater(a); ents.end(dt);
  const lit = S.parts.length ? S.parts : [], fk = !!get(f, 'fakie'); for (const p of lit) { light('a', p, S.mode === 'mark' ? GLOW.pick : GLOW.mark, fk); if (both) light('b', p, GLOW.mark, fk); } if (S.mode === 'watch' && !S.wait) for (const n of here()) if (S.tick >= n.from && S.tick <= n.to) for (const p of n.parts) if (PARTS[p]) light('a', p, GLOW.mark, fk); guide('a', lit); for (let i = used; i < glows.length; i++) glows[i].visible = false;
  const x = get(f, 'x'), z = get(f, 'z'); at.set(x, 0.86, z); room.ground(x, z); let k = 0; for (let i = -4; i < 6; i++) for (let j = -3; j < 3; j++) stripes.setMatrixAt(k++, m4.makeTranslation((Math.floor(x / 5) + i) * 5, 0.012, (Math.round(z / 3.6) + j + 0.5) * 3.6)); stripes.instanceMatrix.needsUpdate = true;
  const h = live ? shown.down && [shown.x, shown.y] : handOf(f), [W, H, top] = (live || S.film).ride.size; $('pad').style.display = live ? 'none' : ''; $('dot').style.display = h ? '' : 'none'; $('padline').setAttribute('d', `M2 ${1 + (90 * top) / H}H52`); if (h) { $('dot').setAttribute('cx', 1 + (52 * h[0]) / W); $('dot').setAttribute('cy', 1 + (90 * h[1]) / H); } if (!live) { const way = []; for (let i = Math.max(0, Math.floor(S.tick) - 24); i <= S.tick && i < S.film.frames.length; i += 3) { const q = handOf(S.film.frames[i]); if (q) way.push(`${(1 + (52 * q[0]) / W).toFixed(1)} ${(1 + (90 * q[1]) / H).toFixed(1)}`); } $('trail').setAttribute('d', way.length > 1 ? `M${way.join('L')}` : ''); }
  if (live) hand.draw(shown, performance.now(), { W: innerWidth, top });
}
const free = () => { const p = $('panel').getBoundingClientRect(), wide = innerWidth >= 900; return live ? { x: 0, w: innerWidth, h: innerHeight } : wide ? { x: p.right, w: innerWidth - p.right, h: innerHeight } : { x: 0, w: innerWidth, h: Math.max(140, p.top) }; };
function render() {
  if (!live && !S.film) { renderer.setScissorTest(false); renderer.render(scene, camera); return; } const F = free(), above = Math.min(live ? 110 : 96, F.h * 0.24), below = live ? innerHeight * 0.3 : 0, wide = S.side === 'both' ? 3 : 1.7, tall = 2 / (1 - (above + below) / F.h), need = Math.max(tall, (wide * F.h) / F.w), dist = need / 2 / Math.tan((32 * Math.PI) / 360) / S.near;
  camera.aspect = F.w / F.h; camera.setViewOffset(F.w, F.h, 0, -(above - below) / 2, F.w, F.h); camera.position.set(at.x + Math.cos(S.yaw) * Math.cos(S.up) * dist, Math.max(0.08, at.y + Math.sin(S.up) * dist), at.z + Math.sin(S.yaw) * Math.cos(S.up) * dist); camera.up.set(0, 1, 0); camera.lookAt(at); scene.fog.near = dist + 3; scene.fog.far = dist + 22;
  $('pad').style.top = `${F.h - 100}px`; renderer.setScissorTest(true); renderer.setViewport(F.x, innerHeight - F.h, F.w, F.h); renderer.setScissor(F.x, innerHeight - F.h, F.w, F.h); renderer.render(scene, camera);
}
function size() { renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); if (canvas.width !== Math.floor(innerWidth * renderer.getPixelRatio()) || canvas.height !== Math.floor(innerHeight * renderer.getPixelRatio())) renderer.setSize(innerWidth, innerHeight, false); } addEventListener('resize', size);

// @sec: fingers on the picture
/** The part under a point of the window, or null. */
function under(x, y) {
  const s = ents.inspect('a'), F = free(); if (!s) return null; const on = (v) => { const p = v.clone().project(camera); return [F.x + ((p.x + 1) / 2) * F.w, ((1 - p.y) / 2) * F.h, v.distanceTo(camera.position)]; }, px = F.h / 2 / Math.tan((32 * Math.PI) / 360); let best = null, least = 26;
  const try1 = (part, a, b, r) => { const p = on(a), q = on(b), dx = q[0] - p[0], dy = q[1] - p[1], u = Math.max(0, Math.min(1, ((x - p[0]) * dx + (y - p[1]) * dy) / (dx * dx + dy * dy || 1))), far = p[2] + (q[2] - p[2]) * u, d = Math.hypot(x - p[0] - dx * u, y - p[1] - dy * u) - (r * SKATER_SCALE * px) / far, score = Math.max(d, -6) + far * 8 - camera.position.distanceTo(at) * 8; if (d < 26 && score < least) { least = score; best = part; } }; // of two that lie over each other, the nearer one
  const fk = !!get(frame(), 'fakie'); for (const part in PARTS) if (part === 'board') try1(part, new THREE.Vector3(-0.42, 0, 0).applyMatrix4(s.boardAt), new THREE.Vector3(0.42, 0, 0).applyMatrix4(s.boardAt), 0.05); else for (const [a, b, r] of bonesOf(part, fk)) try1(part, jointAt(va, s.world, a).clone(), jointAt(vb, s.world, b).clone(), r); return best;
}
const fingers = new Map(); let apart = 0, dragged = 0;
canvas.onpointerdown = (e) => { document.activeElement?.blur?.(); canvas.setPointerCapture(e.pointerId); if (live) { if (thumb === null) { thumb = e.pointerId; const first = !t0; touch(0, e); if (first) tell(); } return; } if (!fingers.size) dragged = 0; fingers.set(e.pointerId, [e.clientX, e.clientY]); apart = 0; if (fingers.size > 1) dragged = 99; };
canvas.onpointermove = (e) => { if (live) { if (e.pointerId === thumb) touch(1, e); return; } const h = fingers.get(e.pointerId); if (!h) return; const dx = e.clientX - h[0], dy = e.clientY - h[1]; dragged += Math.hypot(dx, dy); if (dragged > 8 && fingers.size === 1) { S.yaw += dx * 0.008; S.up = Math.max(-0.1, Math.min(1.45, S.up + dy * 0.006)); } h[0] = e.clientX; h[1] = e.clientY; if (fingers.size === 2) { const [a, b] = [...fingers.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (apart) S.near = Math.max(0.6, Math.min(4, (S.near * d) / apart)); apart = d; } };
canvas.onpointerup = canvas.onpointercancel = (e) => { if (live) { if (e.pointerId === thumb) { touch(2, e); thumb = null; } return; } if (!fingers.delete(e.pointerId)) return; apart = 0; if (e.type === 'pointerup' && dragged <= 8 && (S.mode === 'watch' || S.mode === 'mark')) { const p = under(e.clientX, e.clientY); if (p) pick(p); } };
canvas.onwheel = (e) => { S.near = Math.max(0.6, Math.min(4, S.near * Math.exp(-e.deltaY * 0.001))); };

let before = 0, said = 0; const loop = (t) => { const dt = Math.min(0.05, (t - before) / 1000); before = t; pan(); picture(dt); render(); timeline(); if (t - said > 150 && !S.told) { said = t; tell(); } };
window.__form = { S, open, pick, draw, stop, list, show, under, at: (t) => { S.playing = false; S.tick = t; }, notes: () => notes, frame, ride: () => live };
size(); renderer.setAnimationLoop(loop); if (hot?.ready) hot.ready(begin); else begin(hot?.data);
(async () => {
  try { db = (await window.claude?.use?.('db')) || null; } catch (e) { console.warn(e); } if (!db) { dbSaid = 'Notes can only be kept where this page is open on claude.ai and you are signed in.'; if (S.mode !== 'ride') draw(); return; }
  db.collection('notes').limit(300).onSnapshot((q) => { notes = q.docs.map((d) => ({ id: d.id, ...structuredClone(d.data()) })).filter((n) => n.v === 1 && Array.isArray(n.parts) && Array.isArray(n.off) && n.ride).sort((a, b) => (a.made < b.made ? 1 : -1)); if (S.mode === 'watch' || S.mode === 'list') draw(); }, (e) => { console.warn(e); dbSaid = 'Your notes could not be loaded. Open the page again.'; db = null; draw(); });
})();
