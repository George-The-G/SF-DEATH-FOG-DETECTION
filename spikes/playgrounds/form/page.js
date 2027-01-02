/* Form check: George watches the player's skater ride, stops him, taps the part that looks off, drags his joints to where they should be (hand.js) or says what is wrong, and marks the stretch of time. The rides are the game's own (ride.js), the parts and angles are in body.js.
   Kept in the page's database: notes/<id>, what was said, with the angles of that stretch, and want: the moment he posed, the joints he wants there, and for each part what it was and should be; films/<id>, the ride's thumb and the stretch as he was drawn then, so that a page built from a later skater can show "when marked" beside "now".
   asks/<id>: a question of an agent's, two to four versions of him on the same stretch of a ride to pick from, with takes/<id>-<n>, each one's joints (tools/play/form_ask.mjs). His pick goes into the ask.
   slices/<id>: a few seconds of a ride of his own, cut out in the game, with what it seems he asked and what he says he meant; the file itself in sliceparts/<id>-<n>. A note on one has its id in ride.slice.
   An agent reads them with tools/play/form.mjs, and answers by writing reply and state: 'changed' into the note. window.__form is for taking pictures. */
import * as THREE from 'three';
import { createEntities } from '../../../site/v3/game/render/entities.js';
import { SKATER_SCALE } from '../../../site/v3/game/render/scale.js';
import { createHand } from '../../../site/v3/game/ui/hand.js';
import { makeRoom } from '../../../site/v3/game/open/room.js';
import { J } from '../../../site/v3/game/render/rig.js';
import { RIDES, HZ, rideOf, start, film as filmOf, look, filmAt, filmOfKept, packed, unpacked, get, handOf, joints, topOf, faceOf, setFace } from './ride.js';
import { PARTS, ANY, SAY, bonesOf, measure, over, differs, linesOf, TELL } from './body.js';
import { GRIPS, partOf, grabbed, pull } from './hand.js';
import { filmOfSlice, seen, about, limitOf, handsOf, MOVES, SIDES } from './slice.js';

const $ = (id) => document.getElementById(id), el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.filter((k) => k != null)); return e; };
const button = (textContent, onclick, on) => { const b = el('button', { type: 'button', textContent, onclick }); if (on !== undefined) b.setAttribute('aria-pressed', String(on)); return b; };
const NOW = 0x35c7b8, THEN = 0xff9d4d, TINT = [0xff9d4d, 0x35c7b8, 0xb79bff, 0xf06fa0], PANTS = 0x5b4a3c, MARK = '#ffd479', PICK = '#5ef2ff', LONGEST = 20, GOOD = ANY[ANY.length - 1];

// @sec: the picture
const canvas = $('gl'), renderer = new THREE.WebGLRenderer({ canvas, antialias: true, stencil: true }), room = makeRoom(THREE), { scene } = room, camera = new THREE.PerspectiveCamera(32, 1, 0.05, 90);
const ents = createEntities({ THREE, scene, groundAt: () => 0, maxSkaters: 4, maxFar: 1, maxVehicles: 1, morePoses: true });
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

/* the joints that can be taken hold of, and thin lines for another pose laid over him */
const LINKS = [['HIPS', 'CHEST'], ['CHEST', 'HEAD'], ['SHN', 'SHT'], ['HIPN', 'HIPT'], ...['N', 'T'].flatMap((e) => [['SH', 'ELB'], ['ELB', 'HAND'], ['HIP', 'KNEE'], ['KNEE', 'ANK'], ['ANK', 'TOE']].map((q) => q.map((n) => n + e)))].map((q) => q.map((n) => J[n]));
const flat = (color, opacity = 1) => new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true, opacity }), DOT = { free: flat(PICK), held: flat(0xffffff), moved: flat(MARK) }, wire = LINKS.map(() => { const r = new THREE.Mesh(tube, flat(THEN, 0.9)); r.renderOrder = 4; r.visible = false; scene.add(r); return r; });
const dots = Object.fromEntries(Object.keys(GRIPS).map((k) => { const m = new THREE.Mesh(ball, DOT.free); m.renderOrder = 7; m.visible = false; scene.add(m); return [k, m]; }));
/* a point of a kept tick, in the world; and a step in the world, as a kept tick has it */
const worldOf = (f, p, v) => { const a = get(f, 'yaw'), c = Math.cos(a), s = Math.sin(a), K = SKATER_SCALE; return v.set(get(f, 'x') + (p[0] * c - p[2] * s) * K, p[1] * K, get(f, 'z') + (p[0] * s + p[2] * c) * K); }, stepIn = (f, v) => { const a = get(f, 'yaw'), c = Math.cos(a), s = Math.sin(a), K = SKATER_SCALE; return [(v.x * c + v.z * s) / K, v.y / K, (-v.x * s + v.z * c) / K]; };
function wires(f, color) { const j = f && joints(f); wire.forEach((r, i) => { r.visible = !!f; if (!f) return; r.material.color.set(color); const [a, b] = LINKS[i]; along(r, worldOf(f, j.subarray(a * 3, a * 3 + 3), va), worldOf(f, j.subarray(b * 3, b * 3 + 3), vb), 0.009); }); }

// @sec: what is shown
const VIEWS = [['Behind', Math.PI, 0.12], ['Chest', -Math.PI / 2, 0.1], ['Ahead', 0, 0.12], ['Back', Math.PI / 2, 0.1], ['Above', Math.PI, 1.35]], SPEEDS = [[1, '1×'], [0.5, '½×'], [0.25, '¼×']];
const S = { mode: 'watch', film: null, tick: 0, playing: true, speed: 0, view: 0, yaw: Math.PI, up: 0.12, near: 1, parts: [], per: {}, much: '', say: '', wordy: false, pose: null, from: 0, to: 0, note: null, then: null, side: 'now', wait: false, told: '', win: null, ask: null, takes: null, one: -1, askSay: '' }, films = new Map(); let notes = [], asks = [], slices = [], db = null, dbSaid = 'Loading your notes', live = null, cut = true;
const ends = () => (S.mode === 'mark' || S.mode === 'note' ? [S.from, S.to] : [0, S.film ? S.film.frames.length - 1 : 0]), secs = (t) => (t / HZ).toFixed(1), parts = (n) => n.parts.map((p) => PARTS[p]?.name || p).join(', '), said1 = (n) => (n.per ? Object.entries(n.per).map(([p, w]) => `${p === 'all' ? '' : `${PARTS[p]?.name || p} `}${w.join(', ').toLowerCase()}`).join('; ') : n.off.join(', ').toLowerCase()), words = (n) => [said1(n), n.much && n.off.length ? `(${n.much.toLowerCase()})` : ''].filter(Boolean).join(' ');
/* a line about a note: the parts, and what was said of them or the first thing that was moved */
const brief = (n) => { if (!n.want) return n.per ? words(n) || `${parts(n)}: ${n.say}` : `${parts(n)}: ${words(n) || n.say || 'see below'}`; const p = n.want.hand[0], l = linesOf(p, n.want.parts[p])[0]; return `${parts(n)}: ${[l && `${n.want.hand.length > 1 ? `${PARTS[p].name.toLowerCase()} ` : ''}${l[0].toLowerCase()} ${l[1]} → ${l[2]}`, words(n)].filter(Boolean).join('; ')}`; };
const T0 = () => S.film?.first || 0; // the ride's tick the film shown starts at
const here = () => notes.filter((n) => S.film && !S.ask && n.ride?.id === S.film.ride.id && n.ride.slice === S.film.ride.slice && n.ride.id !== 'mine' && n.state !== 'done');

/** He rides it, a part in every picture, so that the page stays alive. */
let turn = 0, pulled = null;
async function ready(ride, key) {
  const mine = ++turn, had = films.get(key); if (had) return had; S.wait = true; tell(); const r = start(ride), all = Math.round(ride.seconds * HZ); let t = performance.now();
  for (let i = 0; i < all; i++) { r.step(); if (r.over) break; if (performance.now() - t > 14) { await new Promise((f) => setTimeout(f)); if (mine !== turn) return null; t = performance.now(); } }
  const q = filmOf(r); films.set(key, q); return q;
}
async function open(id, tick = 0) { S.mode = 'watch'; S.ask = S.takes = null; S.parts = []; S.note = S.then = S.wish = null; S.side = 'now'; S.pickRide = id; draw(); const q = await ready(id === 'mine' ? S.mine : rideOf(id), id === 'mine' ? S.mine : id); if (!q) return; S.wait = false; S.film = q; S.tick = tick; cut = true; draw(); }

// @sec: a slice of a ride of his own
const PIECE = 200000; // characters of the file in one document
const picker = el('input', { type: 'file', accept: '.json,.txt,application/json,text/plain', hidden: true }); document.body.append(picker); picker.onchange = async () => { const f = picker.files[0]; picker.value = ''; if (f) opened(await f.text()); };
function useSlice(text) { let q = null; try { q = JSON.parse(text); } catch { /* not ours */ } const film = q && filmOfSlice(q); if (!film) return null; film.text = text; film.about = about(film); films.set(film.ride.slice, film); return film; }
function opened(text) {
  turn++; S.wait = false; let q = null; try { q = useSlice(text); } catch (e) { console.warn('slice:', e); } if (!q) { flash('That is not a slice of a ride. Cut one under Clips in the game.'); return; } showSlice(q);
}
function showSlice(q, tick = 0) { Object.assign(S, { mode: 'watch', ask: null, takes: null, parts: [], note: null, then: null, wish: null, pose: null, side: 'now', film: q, pickRide: 'slice', tick, playing: true }); cut = true; draw(); }
const keptAs = (q) => slices.find((s) => s.id === q.ride.slice);
/* kept so that an agent can read it: what he meant, and the file in pieces. The pieces go first, so what is listed is whole */
async function keepSlice(q, change = {}) {
  if (!db) throw new Error(dbSaid); const id = q.ride.slice, had = keptAs(q); if (had) { if (Object.keys(change).length) { await db.doc(`slices/${id}`).update(change); Object.assign(had, change); } return; }
  const pieces = []; for (let i = 0; i < q.text.length; i += PIECE) pieces.push(q.text.slice(i, i + PIECE)); for (const [i, t] of pieces.entries()) await db.doc(`sliceparts/${id}-${i}`).set({ v: 1, t });
  const s = { v: 1, made: q.slice.made, place: q.slice.place, seconds: Math.round(q.ride.seconds * 10) / 10, pieces: pieces.length, read: { side: q.about.side, kind: q.about.kind }, happened: q.about.happened, meant: null, ...change }; await db.doc(`slices/${id}`).set(s); if (!keptAs(q)) slices = [{ id, ...s }, ...slices];
}
async function sliceOfId(id) { const had = films.get(id); if (had) return had; const s = slices.find((q) => q.id === id) || (await db.doc(`slices/${id}`).get()).data(), got = await Promise.all(Array.from({ length: s.pieces }, (_, i) => db.doc(`sliceparts/${id}-${i}`).get())); return useSlice(got.map((g) => g.data().t).join('')); }
async function openKept(s) { leave(); const mine = ++turn; S.wait = true; tell(); try { const q = await sliceOfId(s.id); if (mine !== turn) return; S.wait = false; if (!q) throw new Error('an old slice'); showSlice(q); } catch (e) { console.warn(e); if (mine !== turn) return; S.wait = false; flash('That slice could not be loaded.'); } }
async function dropSlice(s, b) { if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Tap again to delete'; return; } try { await db.doc(`slices/${s.id}`).delete(); for (let i = 0; i < s.pieces; i++) await db.doc(`sliceparts/${s.id}-${i}`).delete().catch(() => {}); slices = slices.filter((q) => q.id !== s.id); draw(); } catch (e) { console.warn(e); flash('It could not be deleted. Try again.'); } }
let live1 = null; // the numbers of the moment, written anew while it plays without touching the buttons around them
function looking() {
  const q = S.film, kept = keptAs(q), m = kept?.meant || q.meant || null, status = el('p', { role: 'status' }), said = { side: m?.side || q.about.side, kind: m?.kind || q.about.kind };
  const mean = async (change) => { q.meant = { ...said, ...change }; draw(); try { await keepSlice(q, { meant: q.meant }); flash('Saved. Claude can read this slice now.'); } catch (e) { console.warn(e); flash(db ? 'It did not save. Try again.' : dbSaid); } };
  const group = (name, all, k) => el('div', { className: 'row wrap', role: 'group', ariaLabel: name }, ...Object.entries(all).map(([v, t]) => button(t, () => mean({ [k]: v }), !!m && said[k] === v))); live1 = el('div', { className: 'now' }); tellNow(true);
  return [el('p', { textContent: `The game read: ${q.about.asked}. He ${q.about.happened}.` }), live1, el('h3', { textContent: m ? 'You meant' : 'What did you mean?' }), group('Side', SIDES, 'side'), group('Move', MOVES, 'kind'), status, { foot: [...(kept ? [] : [keeps('Answering')]), ...(kept || m ? [] : [Object.assign(button('That is right', () => mean({})), { className: 'main' })]), button('Closest call', () => { S.playing = false; S.tick = q.about.when; draw(); })] }];
}
/* said before anything is sent: his rides stay on his device unless he chooses */
const keeps = (what) => el('p', { className: 'keeps', textContent: `${what} saves this slice in this page, where Claude can read it.` });
let nowAt = -1; function tellNow(anew = false) {
  if (!live1 || !S.film?.slice || (!anew && Math.round(S.tick) === nowAt)) return; nowAt = Math.round(S.tick);
  live1.replaceChildren(...seen(S.film, S.tick).map(([name, lines]) => el('section', {}, el('h3', { textContent: name }), el('dl', {}, ...lines.flatMap(([a, b, share]) => { const d = el('dd', { textContent: b }); if (share !== undefined) { d.className = share > 0.8 ? 'bar much' : 'bar'; d.style.setProperty('--n', `${Math.round(100 * Math.min(1, share))}%`); } return [el('dt', { textContent: a }), d]; })))));
}

// @sec: marking
function pick(part, more = true) {
  if (S.wait || !S.film || S.mode === 'ride' || (S.mode === 'ask' && S.one < 0)) return; if (S.mode !== 'mark') { S.told = ''; S.newId = null; S.mark = {}; Object.assign(S, { mode: 'mark', win: null, parts: [], per: {}, much: '', say: '', wordy: false, pose: null, note: null, then: null, wish: null, side: 'now', from: Math.max(0, Math.round(S.tick) - 24), to: Math.min(last(), Math.round(S.tick) + 24), at: Math.round(S.tick), playing: false }); }
  const i = S.parts.indexOf(part); if (i < 0) S.parts.push(part); else if (more) S.parts.splice(i, 1); for (const p in S.per) if (p !== 'all' && !S.parts.includes(p)) delete S.per[p]; draw();
}
/* the pose he makes by hand, at one moment of the stretch: { at, f: the kept tick as it should be, hand: the parts he moved, past: for Undo } */
const still = () => S.mode === 'mark' && !S.playing && (!grip || grip === 'time' && !S.pose), posed = () => S.mode === 'mark' && S.pose && still(), was = () => S.film.frames[S.pose.at], back1 = () => { if (S.mode === 'mark' && S.pose) S.tick = S.pose.at; };
const wanted = () => { if (!S.pose) return null; const d = differs(was(), S.pose.f), hand = [...new Set(S.pose.hand)].filter((p) => d[p]); return hand.length ? { at: S.pose.at, hand, parts: d, j: Array.from(joints(S.pose.f), (v) => Math.round(v * 1000)), face: Math.round(faceOf(S.pose.f) * 1000), top: topOf(S.pose.f) ? Array.from(topOf(S.pose.f), (v) => Math.round(v * 1000)) : null } : null; };
/* the wish of a kept note as a tick that can be drawn, on the skater as he was then */
const wishOf = (n, then) => { const w = n?.want; if (!w || !then) return null; const f = filmAt(then, w.at).slice(); joints(f).set(w.j.map((v) => v / 1000)); setFace(f, w.face / 1000); if (w.top && topOf(f)) topOf(f).set(w.top.map((v) => v / 1000)); return f; };
const undo = () => { pulled = null; const q = S.pose?.past.pop(); if (!q) return; S.pose.f = q.f; S.pose.hand = q.hand; if (!S.pose.past.length) S.pose = null; draw(); };
/* he is no longer waited for: the film shown before stays */
const leave = () => { if (S.wait) { turn++; S.wait = false; } if (S.film) S.pickRide = S.ask ? null : S.film.ride.id; };
const stop = () => { leave(); if (!S.film || (!S.ask && S.film.first !== undefined)) { S.playing = true; open(RIDES.find((r) => r.id === S.film?.ride.id)?.id || RIDES[0].id); return; } /* a take of a question is not the ride: ride it again */ Object.assign(S, { mode: S.ask ? 'ask' : 'watch', parts: [], per: {}, say: '', pose: null, note: null, then: null, wish: null, side: 'now' }); cut = true; draw(); };
async function save(status, b) {
  if (S.film.slice && db) try { await keepSlice(S.film); } catch (e) { console.warn(e); status.textContent = 'It did not save. Your note is still here, so try again.'; return; }
 
  if (!db) { status.textContent = dbSaid; return; } b.disabled = true; status.textContent = 'Saving'; const mark = S.mark, mine = () => S.mark === mark && S.mode === 'mark', id = (S.newId ||= `n${Date.now()}`), { points, size, ...ride } = S.film.ride;
  const want = wanted(), per = Object.fromEntries(Object.entries(S.per).filter(([, w]) => w.length)), told = Object.keys(per).filter((p) => p !== 'all'), named = [...new Set([...(want?.hand || []), ...told])], marked = named.length ? named : [...S.parts];
  const t0 = T0(), kept = packed(S.film.frames, S.from, S.to); kept.from += t0; if (want) want.at += t0;
  const note = { v: 1, ...(S.ask ? { take: { ask: S.ask.id, name: S.ask.takes[S.one] } } : {}), made: new Date().toISOString(), by: 'George', ride, parts: marked, off: [...new Set(Object.values(per).flat())], per, ...(want ? { want } : {}), much: S.much, say: S.say.trim(), from: S.from + t0, to: S.to + t0, at: want ? want.at : S.at + t0, view: [S.yaw, S.up].map((v) => Math.round(v * 100) / 100), angles: Object.fromEntries(Object.entries(over(S.film.frames.slice(S.from, S.to + 1))).filter(([p]) => marked.includes(p) || p === 'board')), state: 'open', reply: '' };
  try { await db.doc(`films/${id}`).set({ v: 1, ride: { ...ride, size, points: points.join(';') }, kept }); await db.doc(`notes/${id}`).set(note); put({ id, ...note }); if (mine()) stop(); else draw(); flash('Saved. Tell Claude in the project when you are done.'); } catch (e) { console.warn(e); b.disabled = false; status.textContent = 'It did not save. Your note is still here, so try again.'; if (!mine()) flash('Your last note did not save.'); }
}
const put = (n) => { notes = [n, ...notes.filter((q) => q.id !== n.id)].sort((a, b) => (a.made < b.made ? 1 : -1)); };
let flashT = 0; const flash = (t) => { S.told = t; tell(); clearTimeout(flashT); flashT = setTimeout(() => { S.told = ''; tell(); }, 3500); };

// @sec: notes kept
async function show(n) {
  S.told = ''; S.ask = S.takes = null; Object.assign(S, { mode: 'note', win: null, note: n, parts: n.parts.filter((p) => PARTS[p]), from: n.from, to: n.to, tick: n.from, then: null, wish: null, side: 'now', playing: true, pickRide: n.ride.id }); if (n.view) [S.yaw, S.up] = n.view; draw();
  try {
    const got = await db.doc(`films/${n.id}`).get(); if (S.note !== n) return; if (!got.exists) throw new Error('no film'); const d = got.data(), ride = { ...d.ride, points: d.ride.points.split(';').map((p) => p.split(',').map(Number)) }; S.then = unpacked(d.kept);
    const q = n.ride.slice ? await sliceOfId(n.ride.slice) : await ready(ride, n.id); if (!q || S.note !== n) return; S.film = q; S.win = null; S.wait = false; S.side = 'now'; cut = true; if (n.ride.id === 'mine') S.mine = ride; S.moved = S.then && !q.slice ? moved(q, S.then) : null; S.wish = wishOf(n, S.then); if (S.wish) side('want'); else draw();
  } catch (e) { console.warn(e); if (S.note !== n) return; S.wait = false; S.lost = n.id; draw(); }
}
/* with a pose in the note, each skater is shown at the moment of the pose */
const side = (k) => { S.side = k; cut = true; if (S.wish) { S.playing = false; S.tick = S.note.want.at; } draw(); };
/** How far his joints are from where they were, cm at the worst moment. The board's lean and slide count as the way its end goes, 40 cm out. */
function moved(q, then) { let most = 0; for (let i = 0; i < then.frames.length; i++) { const b = q.frames[then.from + i * then.every]; if (!b) return Infinity; most = Math.max(most, ...['tilt', 'slide'].map((k) => { const d = get(then.frames[i], k) - get(b, k); return Math.abs(Math.atan2(Math.sin(d), Math.cos(d))) * 0.4; })); const a = joints(then.frames[i]), c = joints(b); for (let k = 0; k < 51; k += 3) most = Math.max(most, Math.hypot(a[k] - c[k], a[k + 1] - c[k + 1], a[k + 2] - c[k + 2])); } return most * 100; }
async function answer(n, change) { if (!db) return; try { await db.doc(`notes/${n.id}`).update(change); Object.assign(n, change); put(n); show(n); } catch (e) { console.warn(e); flash('It did not save. Try again.'); } }
async function drop(n, b) { if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Tap again to delete'; return; } try { await db.doc(`notes/${n.id}`).delete(); await db.doc(`films/${n.id}`).delete().catch(() => {}); notes = notes.filter((q) => q.id !== n.id); stop(); list(); } catch (e) { console.warn(e); flash('It could not be deleted. Try again.'); } }
const list = () => { leave(); S.told = ''; S.ask = null; S.mode = 'list'; S.parts = []; S.note = S.then = S.wish = null; S.side = 'now'; draw(); };

// @sec: a question: versions of him beside each other
async function question(a) {
  leave(); const mine = ++turn; S.told = ''; Object.assign(S, { mode: 'ask', ask: a, takes: null, one: -1, askSay: a.say || '', parts: [], note: null, then: null, wish: null, pose: null, side: 'now', playing: true, pickRide: null, wait: true }); if (a.view) [S.yaw, S.up] = a.view; draw();
  try {
    const got = await Promise.all(a.takes.map((_, i) => db.doc(`takes/${a.id}-${i}`).get())); if (mine !== turn) return; const docs = got.map((g) => { if (!g.exists) throw new Error('no take'); return g.data(); }), ride = { ...a.ride, size: docs[0].size, points: docs[0].points.split(';').map((p) => p.split(',').map(Number)) };
    S.takes = docs.map((d) => { const q = unpacked(d.kept); if (!q) throw new Error('an old take'); return filmOfKept(q, ride); }); S.film = S.takes[0]; S.tick = 0; S.wait = false; cut = true; saw(a); draw();
  } catch (e) { console.warn(e); if (mine !== turn) return; S.wait = false; S.lost = a.id; S.film = null; draw(); }
}
const single = (i) => { S.one = i; S.film = S.takes[Math.max(0, i)]; cut = true; draw(); };
/* a finished before and after opens by itself once */
const unseen = (a) => a.state === 'shown' && !a.seen;
function saw(a) { if (!db || !unseen(a)) return; a.seen = new Date().toISOString(); db.doc(`asks/${a.id}`).update({ seen: a.seen }).catch(console.warn); }
async function choose(name, status) { const a = S.ask, change = { state: 'picked', pick: name, say: S.askSay.trim(), picked: new Date().toISOString() }; if (!db) return; status.textContent = 'Saving'; try { await db.doc(`asks/${a.id}`).update(change); Object.assign(a, change); if (S.ask === a) draw(); } catch (e) { console.warn(e); status.textContent = 'It did not save. Try again.'; } }
/* where the skaters of a question stand: beside each other as you look at them */
const place = (i, n) => { const d = (i - (n - 1) / 2) * 1.35; return [Math.sin(S.yaw) * d, -Math.cos(S.yaw) * d]; }, rowOf = () => (S.mode === 'ask' && S.one < 0 ? S.takes : null);
const tellOf = (f) => { const [p, k] = (S.ask?.tell || '').split('.'), t = TELL[p]?.[k]; return t ? t[2](measure(f)[p][k], t[1]) : ''; };
let namedAt = 0; function names(F) {
  const row = rowOf(), box = $('names'); box.hidden = !row; if (!row) return; if (box.childElementCount !== row.length || box.dataset.of !== S.ask.id) { box.dataset.of = S.ask.id; box.replaceChildren(...row.map((_, i) => { const b = el('button', { type: 'button', onclick: () => single(i) }, el('b', { textContent: S.ask.takes[i] }), el('small')); b.style.setProperty('--tint', `#${TINT[i].toString(16)}`); return b; })); }
  const now = performance.now(), write = now - namedAt > 150; if (write) namedAt = now; row.forEach((q, i) => { const b = box.children[i], [dx, dz] = place(i, row.length); va.set(at.x + dx, 1.95, at.z + dz).project(camera); b.style.left = `${F.x + ((va.x + 1) / 2) * F.w}px`; b.style.top = `${Math.max(100, ((1 - va.y) / 2) * F.h)}px`; b.style.maxWidth = `${F.w / row.length - 6}px`; if (write) b.lastChild.textContent = tellOf(filmAt(q, S.tick)); });
}
function asking() {
  const a = S.ask, status = el('p', { role: 'status' }), box = el('textarea', { rows: 1, maxLength: 1500, placeholder: 'Anything to add?', ariaLabel: 'In your own words', value: S.askSay }), name = a.takes[S.one], out = []; box.oninput = () => { S.askSay = box.value; };
  if (S.lost === a.id && !S.takes && !S.wait) return [el('p', { textContent: 'The versions of this question could not be loaded.' }), { foot: [button('All notes', list)] }]; if (!S.takes) return [];
  out.push(el('div', { className: 'row', role: 'group', ariaLabel: 'Which skater' }, button('Side by side', () => single(-1), S.one < 0), ...a.takes.map((t, i) => button(t, () => single(i), S.one === i))));
  if (a.state === 'picked') out.push(el('p', { textContent: a.pick === 'none' ? 'You picked none of them.' : `You picked ${a.pick}.` })); const show1 = a.state === 'shown';
  out.push(el('p', { textContent: S.one < 0 ? (show1 ? `For you to see, nothing to pick. From “${a.by}”.` : `Tap one to see it alone and pick it. Asked in “${a.by}”.`) : 'Not quite right? Stop him, tap a part and drag him to where he should be.' })); if (!show1) out.push(box, status);
  const none = button('None of them', () => choose('none', status)), ok = name && button(`Pick ${name}`, () => choose(name, status)); if (ok) ok.className = 'main'; out.push({ foot: [...(show1 ? [] : [ok, none].filter(Boolean)), button('All notes', list)] }); return out;
}

// @sec: riding it himself
const hand = createHand({ line: true }); let t0 = 0, thumb = null, shown = { x: 0, y: 0, down: false, n: 0 };
function mount() { turn++; S.ask = S.takes = null; const size = [innerWidth, innerHeight, Math.round(innerHeight * 0.7)]; S.mode = 'ride'; S.wait = false; S.parts = []; S.note = S.then = S.wish = null; S.pickRide = 'mine'; live = start({ id: 'mine', name: 'My ride', mph: 18, grade: 0.06, seconds: LONGEST, size, points: [] }); live.step(); t0 = 0; thumb = null; shown = { x: 0, y: 0, down: false, n: 0 }; cut = true; draw(); }
/* a touch counts from the next tick on, and is written down as that, so that playing it back gives the same ride */
const touch = (kind, e) => { if (!t0) t0 = performance.now() - (live.frames.length * 1000) / HZ; live.ride.points.push([Math.max(Math.round(performance.now() - t0), Math.ceil((live.frames.length * 1000) / HZ)), kind, Math.round(e.clientX), Math.round(e.clientY)]); shown.x = e.clientX; shown.y = e.clientY; shown.down = kind !== 2; if (!kind) shown.n++; };
function rolled() { const now = performance.now(); if (now - t0 - (live.frames.length * 1000) / HZ > 200) t0 = now - (live.frames.length * 1000) / HZ - 200; let over = false; while ((live.frames.length * 1000) / HZ < now - t0 && !over) { live.step(); over = live.over || live.frames.length >= LONGEST * HZ; } if (over) done(); }
function done() { hand.hide(); const q = filmOf(live); live = null; if (q.frames.length < HZ) { open(RIDES[0].id); return; } q.ride.seconds = q.frames.length / HZ; S.mine = q.ride; films.set(S.mine, q); S.playing = true; open('mine'); }

// @sec: panel and words
function tell() {
  const line = (a, b) => $('say').replaceChildren(a, ...(b ? [el('small', { textContent: b })] : [])); if (S.told) return line(S.told); if (S.wait) return line('He is riding it, one moment'); if (S.mode === 'ride') return line(t0 ? '' : 'Touch below the line to set off', t0 ? '' : 'Left and right to carve, a fast swipe to slide, up to crouch'); if (S.mode === 'ask' && (S.one < 0 || !S.film)) return line(S.ask.ask); if (!S.film) return line('');
  const f = frame(), last1 = pulled?.part || (S.pose?.hand.length && still() ? S.pose.hand.at(-1) : null); if (last1 && S.mode === 'mark') { const l = linesOf(last1, differs(was(), S.pose.f)[last1]); return line(PARTS[last1].name, l.slice(0, 3).map(([a, b, c]) => `${a}: ${b} → ${c}`).join('\n')); } if (S.parts.length) { const w = measure(f); return line(S.parts.map((p) => PARTS[p].name).join(', '), S.parts.length ? SAY[S.parts[S.parts.length - 1]](w) : ''); }
  const on = here().filter((n) => S.tick >= n.from && S.tick <= n.to); if (on.length && S.mode === 'watch') return line(parts(on[0]), words(on[0]) || on[0].say); if (S.mode === 'mark') return line('Drag a dot to move him'); if (S.mode === 'ask') return line(S.ask.takes[S.one], S.ask.parts.map((p) => SAY[p](measure(f))).join('\n')); line(S.mode === 'watch' ? (S.film.slice ? 'Stop him, then tap the part that looks off' : 'Tap the part of him that looks off') : '');
}
function draw() {
  document.body.classList.toggle('riding', S.mode === 'ride'); document.body.classList.toggle('marking', S.mode === 'mark'); document.body.classList.toggle('words', S.mode === 'mark' && S.wordy); $('line').hidden = $('play').hidden = S.mode === 'ride' || S.mode === 'list';
  const open1 = asks.filter((a) => a.state === 'open'); $('rides').replaceChildren(button('Open a slice', () => picker.click(), S.mode !== 'list' && S.pickRide === 'slice'), ...(asks.some(unseen) ? [button('Before and after', () => question(asks.find(unseen)))] : []), ...(open1.length ? [button(`Question${open1.length > 1 ? `s ${open1.length}` : ''}`, () => question(open1[0]), S.mode === 'ask' && S.ask.state === 'open')] : []), button(`Notes${notes.length ? ` ${notes.length}` : ''}`, () => (S.mode === 'list' ? stop() : list()), S.mode === 'list'), ...RIDES.map((r) => button(r.name, () => { S.playing = true; open(r.id); }, S.mode !== 'list' && S.pickRide === r.id)), button('Ride it myself', mount, S.mode !== 'list' && S.pickRide === 'mine'));
  $('play').replaceChildren(button(S.playing ? 'Pause' : 'Play', () => { S.playing = !S.playing; if (!S.playing) back1(); cut = true; draw(); }), ...(S.mode === 'mark' && S.pose ? [] : [['‹', -1, 'One step back'], ['›', 1, 'One step on']]).map(([t, d, name]) => { const b = button(t, () => { S.playing = false; S.tick = clampTick(Math.round(S.tick) + d * 2); draw(); }); b.ariaLabel = name; return b; }), button(SPEEDS[S.speed][1], () => { S.speed = (S.speed + 1) % SPEEDS.length; draw(); }), button(`View: ${VIEWS[S.view][0].toLowerCase()}`, () => { S.view = (S.view + 1) % VIEWS.length; [, S.yaw, S.up] = VIEWS[S.view]; draw(); }));
  [...$('play').children].find((b) => b.textContent === SPEEDS[S.speed][1]).ariaLabel = `Speed ${SPEEDS[S.speed][1]}`; const old = $('more'), held = old.scrollTop, same = old.dataset.mode === S.mode; old.dataset.mode = S.mode; if (S.mode !== 'watch') live1 = null; document.body.classList.toggle('looking', S.mode === 'watch' && !!S.film?.slice); const kids = { mark: marking, note: noted, list: listed, ride: riding, ask: asking, watch: S.film?.slice && !S.wait ? looking : null }[S.mode]?.() || [], foot = kids.find((k) => k.foot)?.foot || []; old.replaceChildren(...kids.filter((k) => !k.foot)); old.hidden = !old.childElementCount; $('foot').replaceChildren(...foot); $('foot').hidden = !foot.length; if (same) old.scrollTop = held; tell(); size(); draft();
}
/* a note half written outlives a new version of the page */
const hot = window.claude?.hot, draft = () => { try { hot?.snapshot?.(() => (S.mode === 'mark' && S.film && !S.film.slice ? { ride: S.ask ? null : S.film.ride, ask: S.ask && { id: S.ask.id, one: S.one }, mark: Object.fromEntries(['parts', 'per', 'much', 'say', 'wordy', 'from', 'to', 'at', 'tick', 'yaw', 'up'].map((k) => [k, S[k]])), pose: S.pose && { at: S.pose.at, f: Array.from(S.pose.f), hand: S.pose.hand } } : {})); } catch (e) { console.warn(e); } };
async function begin(d) { if (d?.mark && d.ask) { S.later = d; open('carves'); return; } if (!d?.mark || !d.ride) { open('carves'); return; } if (d.ride.id === 'mine') S.mine = d.ride; await open(d.ride.id); if (!S.film || S.mode !== 'watch') return; restore(d); }
function restore(d) { pick(d.mark.parts[0] || 'shoulders'); const { off, ...mark } = d.mark; Object.assign(S, mark, { win: null, per: mark.per || {} }); if (d.pose) { const f = Float32Array.from(d.pose.f), was0 = S.film.frames[d.pose.at]; if (was0?.length === f.length) { S.pose = { at: d.pose.at, f, hand: d.pose.hand, past: [{ f: was0.slice(), hand: [] }] }; back1(); } } draw(); }
const dl = (lines) => el('dl', {}, ...lines.flatMap(([a, b, c]) => [el('dt', { textContent: a }), el('dd', { textContent: `${b} → ${c}` })]));
/* what he moved by hand, part by part, was and should be; and what only went along */
const moves = (w) => { const along1 = Object.keys(w.parts).filter((p) => !w.hand.includes(p)).map((p) => PARTS[p].name.toLowerCase()); return [...w.hand.flatMap((p) => [el('h3', { textContent: PARTS[p].name }), dl(linesOf(p, w.parts[p]))]), along1.length ? el('p', { textContent: `Goes along with it: ${along1.join(', ')}.` }) : null].filter(Boolean); };
function marking() {
  const w = wanted(), status = el('p', { role: 'status' }), box = el('textarea', { rows: 1, maxLength: 1500, placeholder: 'Anything to add?', ariaLabel: 'In your own words', value: S.say }), ok = button('Save note', () => save(status, ok)), some = Object.values(S.per).some((l) => l.length), can = () => { ok.disabled = !(w || some || (S.say.trim() && S.parts.length)); }; ok.className = 'main'; box.oninput = () => { S.say = box.value; can(); draft(); }; can(); if (!db) status.textContent = dbSaid;
  const flip = (p, v) => { const l = (S.per[p] ||= []), i = l.indexOf(v); if (i < 0) l.push(v); else l.splice(i, 1); draw(); }, group = (p, name, list) => [el('h3', { textContent: name }), el('div', { className: 'row wrap', role: 'group', ariaLabel: `${name}: what is off` }, ...list.map((o) => button(o, () => flip(p, o), !!S.per[p]?.includes(o))))];
  const said2 = S.wordy ? [el('div', { className: 'row', role: 'group', ariaLabel: 'Part of the body' }, ...Object.entries(PARTS).map(([k, p]) => button(p.name, () => pick(k), S.parts.includes(k)))), ...S.parts.flatMap((p) => group(p, PARTS[p].name, PARTS[p].off)), ...group('all', 'All of him', ANY), Object.values(S.per).flat().some((o) => o !== GOOD) ? el('div', { className: 'row', role: 'group', ariaLabel: 'How much' }, ...['A little', 'A lot'].map((q) => button(q, () => { S.much = S.much === q ? '' : q; draw(); }, S.much === q))) : null] : [];
  const back = button('Undo', undo); back.disabled = !S.pose;
  return [...(w ? moves(w) : [el('p', { textContent: 'Drag a dot to where it should be. Drag beside him to look around, pinch to come closer. Tap his hips, feet or head for more dots.' })]), ...said2, box, status].filter(Boolean).concat({ foot: [...(S.film?.slice && !keptAs(S.film) ? [keeps('A note')] : []), ok, back, button('Words', () => { S.wordy = !S.wordy; draw(); }, S.wordy), button('Cancel', stop)] });
}
const STATE = { open: '', changed: 'Changed, have a look', done: 'Settled' };
function noted() {
  const n = S.note, out = [el('h2', { textContent: n.want ? `${parts(n)}${words(n) ? `: ${words(n)}` : ''}` : words(n) ? brief(n) : parts(n) })]; if (n.say) out.push(el('p', { textContent: n.say })); if (n.by !== 'George') out.push(el('p', { textContent: `Put here by ${n.by}.` })); if (n.reply) out.push(el('p', { textContent: `Claude: ${n.reply}` })); if (S.lost === n.id) { out.push(el('p', { textContent: 'The picture of this note could not be loaded.' })); if (n.want) out.push(...moves(n.want)); }
  else if (!S.wait && S.then) {
    if (S.wish) out.push(el('div', { className: 'row', role: 'group', ariaLabel: 'Which skater' }, ...[['want', 'Should be'], ['then', 'When marked'], ...(S.moved > 1 ? [['now', 'Now']] : [])].map(([k, t]) => button(t, () => side(k), S.side === k))), el('p', { textContent: S.side === 'want' ? 'The orange lines are how he rode it.' : 'The yellow lines are how he should be.' }), ...moves(n.want), ...(S.moved > 1 || S.film?.slice ? [] : [el('p', { textContent: 'He still rides this just as he did when it was marked.' })]));
    else if (S.moved > 1) { out.push(el('div', { className: 'row', role: 'group', ariaLabel: 'Which skater' }, ...[['then', 'When marked'], ['now', 'Now'], ['both', 'Both']].map(([k, t]) => button(t, () => { S.side = k; cut = true; draw(); }, S.side === k)))); if (S.side === 'both') out.push(el('p', { textContent: 'Orange is when it was marked, on the left. Green is now.' })); }
    else if (!S.film?.slice) out.push(el('p', { textContent: 'He still rides this just as he did when it was marked.' }));
  }
  if (n.state === 'changed') out.push(el('div', { className: 'row' }, Object.assign(button('Looks right now', () => answer(n, { state: 'done' })), { className: 'main' }), button('Still off', () => answer(n, { state: 'open', again: (n.again || 0) + 1 })))); else if (n.state === 'done') out.push(el('p', { textContent: 'Settled.' }));
  const del = button('Delete', () => drop(n, del)); out.push({ foot: [button('All notes', list), del] }); return out;
}
const listed = () => [...(asks.length ? [el('h2', { textContent: 'Versions to compare' }), ...asks.map((a) => el('button', { type: 'button', className: 'note', onclick: () => question(a) }, el('b', { textContent: a.ask }), el('span', { textContent: a.takes.join(', ') }), a.state === 'shown' ? null : el('i', { textContent: a.state === 'open' ? 'Waits for your pick' : a.pick === 'none' ? 'None of them' : `Picked: ${a.pick}` })))] : []), ...(slices.length ? [el('h2', { textContent: 'Your slices' }), ...slices.map((s) => { const del = button('Delete', () => dropSlice(s, del)); return el('div', { className: 'row two' }, el('button', { type: 'button', className: 'note', onclick: () => openKept(s) }, el('b', { textContent: s.meant ? `${SIDES[s.meant.side]}, ${MOVES[s.meant.kind].toLowerCase()}` : 'Not named yet' }), el('span', { textContent: `${s.place || 'Your ride'}, ${new Date(s.made).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}, ${s.seconds} s` })), del); })] : []), el('h2', { textContent: 'Notes' }), ...(notes.length ? notes.map((n) => { const b = el('button', { type: 'button', className: 'note', onclick: () => show(n) }, el('b', { textContent: brief(n) }), el('span', { textContent: `${n.ride.name}, ${secs(n.from)} to ${secs(n.to)} s` }), STATE[n.state] ? el('i', { textContent: STATE[n.state] }) : null); return b; }) : [el('p', { textContent: db ? 'None yet. Pick a ride, stop him where something looks off and tap that part of his body.' : dbSaid })]), { foot: [button('Back to the ride', stop)] }];
const riding = () => [{ foot: [button('Done', done), button('Cancel', () => { live = null; hand.hide(); open(RIDES[0].id); })] }];

// @sec: the timeline
const bar = $('line'), PAD = 12, clampTick = (t) => { const [a, b] = ends(); return Math.max(a, Math.min(b, t)); }, xOf = (t) => { const [a, b] = win(); return PAD + ((t - a) / Math.max(1, b - a)) * (bar.clientWidth - 2 * PAD); }, tOf = (x) => { const [a, b] = win(); return a + ((x - PAD) / (bar.clientWidth - 2 * PAD)) * (b - a); };
/* the ticks the timeline shows: the whole ride, or six seconds about a mark, so that its ends can be taken hold of */
const CLOSE = 6 * HZ, last = () => Math.max(S.film.frames.length - 1, S.then ? S.then.from + (S.then.frames.length - 1) * S.then.every : 0), win = () => { if (S.mode !== 'mark' && S.mode !== 'note') return [0, last()]; const w = Math.min(last(), Math.max(CLOSE, S.to - S.from + 60)); if (!S.win || S.win[1] - S.win[0] !== w) { const a = Math.max(0, Math.min(last() - w, Math.round((S.from + S.to - w) / 2))); S.win = [a, a + w]; } return S.win; };
/* of a slice: how near he is to losing his balance, the top line is as far as he can catch, and below it where a hand is on the road */
function near1(c) {
  const q = S.film, n = q.frames.length, y = (v) => 38 - 30 * Math.min(1.15, v); q.line ||= Array.from({ length: n }, (_, i) => [limitOf(q, i).used, handsOf(q, i).some((h) => h.on === 'road')]); for (let i = 0; i < n; i += 2) c.lineTo(xOf(i), y(q.line[i][0])); c.stroke(); c.strokeStyle = MARK; c.lineWidth = 1; c.setLineDash([4, 4]); c.beginPath(); c.moveTo(xOf(0), y(1)); c.lineTo(xOf(n - 1), y(1)); c.stroke(); c.setLineDash([]);
  c.fillStyle = '#8fd0ff'; for (let i = 0; i < n; i++) { if (!q.line[i][1]) continue; let e = i; while (e < n - 1 && q.line[e + 1][1]) e++; c.fillRect(xOf(i), 39, Math.max(3, xOf(e) - xOf(i)), 3); i = e; }
}
function timeline() {
  const W = bar.clientWidth, H = bar.clientHeight, k = Math.min(2, devicePixelRatio || 1); if (!W || !S.film) return; if (bar.width !== Math.round(W * k) || bar.height !== Math.round(H * k)) { bar.width = Math.round(W * k); bar.height = Math.round(H * k); } const c = bar.getContext('2d'), F = S.film.frames; c.setTransform(k, 0, 0, k, 0, 0); c.clearRect(0, 0, W, H); c.font = '500 13px "Barlow Semi Condensed", system-ui, sans-serif'; c.textBaseline = 'middle';
  const mid = 22; c.strokeStyle = 'rgba(255,255,255,.3)'; c.lineWidth = 1; c.beginPath(); if (!S.film.slice) { c.moveTo(PAD, mid); c.lineTo(W - PAD, mid); } c.stroke(); c.strokeStyle = 'rgba(255,255,255,.75)'; c.lineWidth = 1.5; c.save(); c.beginPath(); c.rect(PAD, 0, W - 2 * PAD, H); c.clip(); c.beginPath(); if (S.film.slice) near1(c); else { let top = 0.12; for (const f of F) top = Math.max(top, Math.abs(get(f, 'h'))); for (let i = 0; i < F.length; i += 3) c.lineTo(xOf(i), mid + (get(F[i], 'h') / top) * 15); c.stroke(); } c.restore(); // which way he is going, right is down
  if (S.mode === 'mark' || S.mode === 'note') { const a = xOf(S.from), b = xOf(S.to), col = S.mode === 'mark' ? PICK : MARK; c.fillStyle = col; c.globalAlpha = 0.28; c.fillRect(a, 3, b - a, 38); c.globalAlpha = 1; for (const x of [a, b]) { c.fillRect(x - 1.5, 3, 3, 38); if (S.mode === 'mark') { c.beginPath(); c.arc(x, 42, 8, 0, 7); c.fill(); } } }
  else { const row = []; for (const n of [...here()].sort((p, q) => p.from - q.from)) { let r = row.findIndex((e) => e < n.from); if (r < 0) { r = row.length; row.push(0); } row[r] = n.to; if (r > 1) continue; const a = xOf(n.from), w = Math.max(6, xOf(n.to) - a); c.fillStyle = n.off.includes(GOOD) ? '#8fe3b0' : MARK; c.fillRect(a, 42 + r * 11, w, 9); } }
  c.fillStyle = '#fff'; c.fillRect(xOf(S.tick) - 1, 0, 2, 41); const t = S.mode === 'mark' ? `${secs(S.from + T0())} to ${secs(S.to + T0())} s` : `${secs(S.tick + T0())} s`; c.textAlign = 'right'; c.fillStyle = 'rgba(255,255,255,.84)'; if (S.mode !== 'watch' || !here().length) c.fillText(t, W - PAD, H - 8); if (S.mode === 'mark') { c.textAlign = 'left'; c.fillText('Drag the round ends', PAD, H - 8); } bar.ariaValueNow = secs(S.tick); bar.ariaValueMax = secs(F.length - 1); bar.ariaValueText = `${secs(S.tick)} seconds`;
}
let grip = null, gripX = 0; const slideTo = () => { const t = tOf(Math.max(PAD, Math.min(bar.clientWidth - PAD, gripX))), end = last(); S.playing = false; if (grip === 'from') S.tick = S.from = Math.round(Math.max(0, Math.min(S.to - 6, S.pose ? S.pose.at : Infinity, t))); else if (grip === 'to') S.tick = S.to = Math.round(Math.min(end, Math.max(S.from + 6, S.pose ? S.pose.at : 0, t))); else S.tick = S.mode === 'mark' ? Math.max(0, Math.min(end, t)) : clampTick(t); };
/* held at an edge, the timeline moves on */
function pan() { if (!grip || S.mode !== 'mark') return; const W = bar.clientWidth, d = gripX < PAD + 8 ? -2 : gripX > W - PAD - 8 ? 2 : 0, w = win(); if (!d || w[0] + d < 0 || w[1] + d > last()) return; w[0] += d; w[1] += d; slideTo(); }
bar.onpointerdown = (e) => { if (!S.film) return; bar.setPointerCapture(e.pointerId); const r = bar.getBoundingClientRect(), x = e.clientX - r.left, low = e.clientY - r.top > 24, a = Math.abs(x - xOf(S.from)), b = Math.abs(x - xOf(S.to)); grip = S.mode === 'mark' && Math.min(a, b) < (low ? 30 : 14) ? (a < b || (a === b && x < xOf(S.from)) ? 'from' : 'to') : 'time'; const was = S.playing; gripX = x; slideTo(); if (was) draw(); };
bar.onpointermove = (e) => { if (grip) { gripX = e.clientX - bar.getBoundingClientRect().left; slideTo(); } }; bar.onpointerup = bar.onpointercancel = () => { grip = null; back1(); };
bar.onkeydown = (e) => { const d = { ArrowLeft: -2, ArrowRight: 2 }[e.key]; if (!d || !S.film) return; e.preventDefault(); if (S.mode === 'mark' && S.pose) return; S.playing = false; S.tick = clampTick(Math.round(S.tick) + d); draw(); };

// @sec: every picture
const buf = [null, null], poses = [{}, {}], at = new THREE.Vector3(); let wasTick = 0, wasSide = '';
const frame = () => (live ? live.frames[live.frames.length - 1] : posed() ? S.pose.f : S.mode === 'note' && S.side === 'want' && S.wish ? S.wish : (buf[0] = filmAt(S.side === 'then' && S.then ? S.then : S.film, S.tick, buf[0] || undefined)));
function picture(dt) {
  if (live && t0) rolled(); if (!live && S.film && S.playing && !S.wait) { const [a, b] = ends(); S.tick += dt * HZ * SPEEDS[S.speed][0]; if (S.tick > b) S.tick = a; if (S.tick < a) S.tick = a; } used = 0; if (!live && !S.film) return;
  const f = frame(), both = !live && S.side === 'both' && S.then; if (cut || S.tick < wasTick || S.tick - wasTick > 12 || S.side !== wasSide) { ents.clear(); } cut = false; wasTick = S.tick; wasSide = S.side; // after a jump nothing of before may stay
  const row = !live && rowOf(); ents.begin(); const a = look(f, poses[0]); if (row) row.slice(1).forEach((q, i) => { const g = (buf[i + 1] = filmAt(q, S.tick, buf[i + 1] || undefined)), b = look(g, (poses[i + 1] ||= {})), [dx, dz] = place(i + 1, row.length); Object.assign(b, { id: 'bcd'[i], color: TINT[i + 1], pants: PANTS, x: a.x + dx, z: a.z + dz }); ents.skater(b); }); Object.assign(a, { id: 'a', color: S.ask ? TINT[Math.max(0, S.one)] : S.side === 'then' ? THEN : NOW, pants: PANTS }); if (row) { const [dx, dz] = place(0, row.length); a.x += dx; a.z += dz; } if (both) { a.z += 0.7; const g = (buf[1] = filmAt(S.then, S.tick, buf[1] || undefined)), b = look(g, poses[1]); Object.assign(b, { id: 'b', color: THEN, pants: PANTS, x: a.x, z: a.z - 1.4 }); ents.skater(b); } ents.skater(a); ents.end(dt);
  const lit = posed() || S.side === 'want' ? [] : S.parts, fk = !!get(f, 'fakie'); for (const p of lit) { light('a', p, S.mode === 'mark' ? GLOW.pick : GLOW.mark, fk); if (both) light('b', p, GLOW.mark, fk); } if (S.mode === 'watch' && !S.wait) for (const n of here()) if (S.tick >= n.from && S.tick <= n.to) for (const p of n.parts) if (PARTS[p]) light('a', p, GLOW.mark, fk); { const h = !live && still() && !S.wait, chosen = S.pose ? [...S.parts, ...S.pose.hand] : S.parts; for (const k in dots) { const m = dots[k], part = GRIPS[k][1]; m.visible = h && (!part || chosen.includes(part) || pulled?.grip === k); if (!m.visible) continue; worldOf(f, grabbed(f, k), m.position); m.material = pulled?.grip === k ? DOT.held : S.pose?.hand.includes(partOf(k, f)) ? DOT.moved : DOT.free; const far = m.position.distanceTo(camera.position); m.scale.setScalar(far * Math.tan((32 * Math.PI) / 360) * 2 / free().h * (pulled?.grip === k ? 10 : part ? 6 : 8)); }
    const note1 = S.mode === 'note' && S.wish && !S.playing && Math.abs(S.tick - S.note.want.at) < 1; wires(posed() ? was() : note1 ? (S.side === 'want' ? filmAt(S.then, S.note.want.at) : S.wish) : null, posed() || S.side === 'want' ? THEN : MARK); }
  guide('a', posed() || S.wish ? [] : lit); for (let i = used; i < glows.length; i++) glows[i].visible = false;
  const x = get(f, 'x'), z = get(f, 'z'); at.set(x, 0.86, z); room.ground(x, z); let k = 0; for (let i = -4; i < 6; i++) for (let j = -3; j < 3; j++) stripes.setMatrixAt(k++, m4.makeTranslation((Math.floor(x / 5) + i) * 5, 0.012, (Math.round(z / 3.6) + j + 0.5) * 3.6)); stripes.instanceMatrix.needsUpdate = true;
  if (!live && S.film?.slice && S.mode === 'watch') tellNow();
  const h = live ? shown.down && [shown.x, shown.y] : handOf(f), [W, H, top] = (live || S.film).ride.size; $('pad').style.display = live || S.film?.slice && !S.film.slice.touched ? 'none' : ''; $('dot').style.display = h ? '' : 'none'; $('padline').setAttribute('d', `M2 ${1 + (90 * top) / H}H52`); if (h) { $('dot').setAttribute('cx', 1 + (52 * h[0]) / W); $('dot').setAttribute('cy', 1 + (90 * h[1]) / H); } if (!live) { const way = []; for (let i = Math.max(0, Math.floor(S.tick) - 24); i <= S.tick && i < S.film.frames.length; i += 3) { const q = handOf(S.film.frames[i]); if (q) way.push(`${(1 + (52 * q[0]) / W).toFixed(1)} ${(1 + (90 * q[1]) / H).toFixed(1)}`); } $('trail').setAttribute('d', way.length > 1 ? `M${way.join('L')}` : ''); }
  if (live) hand.draw(shown, performance.now(), { W: innerWidth, top });
}
const free = () => { const p = $('panel').getBoundingClientRect(), wide = innerWidth >= 900; return live ? { x: 0, w: innerWidth, h: innerHeight } : wide ? { x: p.right, w: innerWidth - p.right, h: innerHeight } : { x: 0, w: innerWidth, h: Math.max(140, p.top) }; };
/* a ride of his own goes round bends: the camera goes with the road, not with every weave */
function bendOf() { const q = S.film; if (live || !q?.slice) return 0; if (!q.bends) { let a = 0, was1 = 0; const h = q.frames.map((f) => { const v = get(f, 'h'); a += Math.atan2(Math.sin(v - was1), Math.cos(v - was1)); was1 = v; return a; }), n = h.length, W = 60; q.bends = h.map((_, i) => { let s = 0, k = 0; for (let j = Math.max(0, i - W); j <= Math.min(n - 1, i + W); j += 4) { s += h[j]; k++; } return s / k; }); } const t = Math.max(0, Math.min(q.bends.length - 1, S.tick)), i = Math.floor(t), b = q.bends[Math.min(q.bends.length - 1, i + 1)]; return q.bends[i] + (b - q.bends[i]) * (t - i); }
function render() {
  if (!live && !S.film) { renderer.setScissorTest(false); renderer.render(scene, camera); return; } const F = free(), above = Math.min(live ? 110 : 96, F.h * 0.24), below = live ? innerHeight * 0.3 : 0, wide = rowOf() ? 1.35 * rowOf().length + 0.3 : S.side === 'both' ? 3 : 1.7, tall = 2 / (1 - (above + below) / F.h), need = Math.max(tall, (wide * F.h) / F.w), dist = need / 2 / Math.tan((32 * Math.PI) / 360) / S.near;
  camera.aspect = F.w / F.h; camera.setViewOffset(F.w, F.h, 0, -(above - below) / 2, F.w, F.h); const yaw = S.yaw + bendOf(); camera.position.set(at.x + Math.cos(yaw) * Math.cos(S.up) * dist, Math.max(0.08, at.y + Math.sin(S.up) * dist), at.z + Math.sin(yaw) * Math.cos(S.up) * dist); camera.up.set(0, 1, 0); camera.lookAt(at); scene.fog.near = dist + 3; scene.fog.far = dist + 22;
  $('pad').style.top = `${F.h - 100}px`; renderer.setScissorTest(true); renderer.setViewport(F.x, innerHeight - F.h, F.w, F.h); renderer.setScissor(F.x, innerHeight - F.h, F.w, F.h); renderer.render(scene, camera); names(F);
}
function size() { renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); if (canvas.width !== Math.floor(innerWidth * renderer.getPixelRatio()) || canvas.height !== Math.floor(innerHeight * renderer.getPixelRatio())) renderer.setSize(innerWidth, innerHeight, false); } addEventListener('resize', size);

// @sec: fingers on the picture
/** The part under a point of the window, or null. */
function under(x, y) {
  const s = ents.inspect('a'), F = free(); if (!s) return null; const on = (v) => { const p = v.clone().project(camera); return [F.x + ((p.x + 1) / 2) * F.w, ((1 - p.y) / 2) * F.h, v.distanceTo(camera.position)]; }, px = F.h / 2 / Math.tan((32 * Math.PI) / 360); let best = null, least = 26;
  const try1 = (part, a, b, r) => { const p = on(a), q = on(b), dx = q[0] - p[0], dy = q[1] - p[1], u = Math.max(0, Math.min(1, ((x - p[0]) * dx + (y - p[1]) * dy) / (dx * dx + dy * dy || 1))), far = p[2] + (q[2] - p[2]) * u, d = Math.hypot(x - p[0] - dx * u, y - p[1] - dy * u) - (r * SKATER_SCALE * px) / far, score = Math.max(d, -6) + far * 8 - camera.position.distanceTo(at) * 8; if (d < 26 && score < least) { least = score; best = part; } }; // of two that lie over each other, the nearer one
  const fk = !!get(frame(), 'fakie'); for (const part in PARTS) if (part === 'board') try1(part, new THREE.Vector3(-0.42, 0, 0).applyMatrix4(s.boardAt), new THREE.Vector3(0.42, 0, 0).applyMatrix4(s.boardAt), 0.05); else for (const [a, b, r] of bonesOf(part, fk)) try1(part, jointAt(va, s.world, a).clone(), jointAt(vb, s.world, b).clone(), r); return best;
}
/* the dot under a finger */
function dotAt(x, y) { if (live || S.wait || !still()) return null; const F = free(); let best = null, least = 30; for (const k in dots) { if (!dots[k].visible) continue; va.copy(dots[k].position).project(camera); const d = Math.hypot(F.x + ((va.x + 1) / 2) * F.w - x, ((1 - va.y) / 2) * F.h - y); if (d < least) { least = d; best = k; } } return best; }
/* held: the grip, its place when it was taken, and the tick it is pulled from, so that going back puts him back */
function hold(grip1, x, y) { const f = frame().slice(); pulled = { grip: grip1, part: null, f, x, y, at: worldOf(f, grabbed(f, grip1), new THREE.Vector3()) }; }
function drag(x, y) {
  const p = pulled, F = free(); if (!p.part) { if (Math.hypot(x - p.x, y - p.y) < 6) return; p.part = partOf(p.grip, p.f); if (!S.pose) { S.tick = Math.min(S.film.frames.length - 1, Math.round(S.tick)); S.from = Math.min(S.from, S.tick); S.to = Math.max(S.to, S.tick); S.win = null; p.f = S.film.frames[S.tick].slice(); worldOf(p.f, grabbed(p.f, p.grip), p.at); S.pose = { at: S.tick, f: p.f, hand: [], past: [] }; } S.pose.past.push({ f: p.f, hand: S.pose.hand }); S.pose.hand = [...S.pose.hand.filter((q) => q !== p.part), p.part]; }
  va.copy(p.at).project(camera); va.x += ((x - p.x) / F.w) * 2; va.y -= ((y - p.y) / F.h) * 2; const d = stepIn(p.f, va.unproject(camera).sub(p.at)), g = grabbed(p.f, p.grip); S.pose.f = pull(p.f, p.grip, g.map((v, i) => v + d[i]));
}
const letGo = () => { const p = pulled; pulled = null; if (p?.part) draw(); };
const fingers = new Map(); let apart = 0, dragged = 0;
canvas.onpointerdown = (e) => { document.activeElement?.blur?.(); canvas.setPointerCapture(e.pointerId); if (live) { if (thumb === null) { thumb = e.pointerId; const first = !t0; touch(0, e); if (first) tell(); } return; } if (!fingers.size) { dragged = 0; const k = dotAt(e.clientX, e.clientY); if (k) hold(k, e.clientX, e.clientY); } else if (pulled) { letGo(); } fingers.set(e.pointerId, [e.clientX, e.clientY]); apart = 0; if (fingers.size > 1) dragged = 99; };
canvas.onpointermove = (e) => { if (live) { if (e.pointerId === thumb) touch(1, e); return; } const h = fingers.get(e.pointerId); if (!h) return; const dx = e.clientX - h[0], dy = e.clientY - h[1]; dragged += Math.hypot(dx, dy); if (pulled) drag(e.clientX, e.clientY); else if (dragged > 8 && fingers.size === 1) { S.yaw += dx * 0.008; S.up = Math.max(-0.1, Math.min(1.45, S.up + dy * 0.006)); } h[0] = e.clientX; h[1] = e.clientY; if (fingers.size === 2) { const [a, b] = [...fingers.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (apart) S.near = Math.max(0.6, Math.min(4, (S.near * d) / apart)); apart = d; } };
canvas.onpointerup = canvas.onpointercancel = (e) => { if (live) { if (e.pointerId === thumb) { touch(2, e); thumb = null; } return; } if (!fingers.delete(e.pointerId)) return; apart = 0; if (pulled?.part) { letGo(); return; } const dot = pulled; pulled = null; if (e.type === 'pointerup' && dragged <= 8 && rowOf()) { const F = free(), n = rowOf().length, i = rowOf().map((_, k) => { const [dx, dz] = place(k, n); return Math.abs(F.x + ((va.set(at.x + dx, 0.9, at.z + dz).project(camera).x + 1) / 2) * F.w - e.clientX); }), k = i.indexOf(Math.min(...i)); if (i[k] < 90) single(k); return; }
  if (e.type === 'pointerup' && dragged <= 8 && (S.mode === 'watch' || S.mode === 'mark' || S.mode === 'ask')) { const p = dot ? partOf(dot.grip, frame()) : under(e.clientX, e.clientY); if (p) pick(p); } };
canvas.onwheel = (e) => { S.near = Math.max(0.6, Math.min(4, S.near * Math.exp(-e.deltaY * 0.001))); };

let before = 0, said = 0; const loop = (t) => { const dt = Math.min(0.05, (t - before) / 1000); before = t; pan(); picture(dt); render(); timeline(); if (t - said > 150 && !S.told) { said = t; tell(); } };
window.__form = { opened, slices: () => slices, S, question, asks: () => asks, dots, camera, free, ents, worldOf, grabbed, open, pick, draw, stop, list, show, under, at: (t) => { S.playing = false; S.tick = t; }, notes: () => notes, frame, ride: () => live };
size(); renderer.setAnimationLoop(loop); if (hot?.ready) hot.ready(begin); else begin(hot?.data);
(async () => {
  try { db = (await window.claude?.use?.('db')) || null; } catch (e) { console.warn(e); } if (!db) { dbSaid = 'Notes can only be kept where this page is open on claude.ai and you are signed in.'; if (S.mode !== 'ride') draw(); return; }
  let first = true; addEventListener('pointerdown', () => { first = false; }, { once: true, capture: true }); // whoever has begun to do something is not taken to a question
  db.collection('asks').limit(200).onSnapshot((q) => {
    asks = q.docs.map((d) => ({ id: d.id, ...structuredClone(d.data()) })).filter((a) => a.v === 1 && Array.isArray(a.takes) && Array.isArray(a.parts) && a.ride).sort((a, b) => (a.made < b.made ? 1 : -1)); const l = S.later, back = l && asks.find((a) => a.id === l.ask.id), next = asks.find((a) => a.state === 'open') || asks.find(unseen); S.later = null;
    if (back) question(back).then(() => { if (S.takes && S.mode === 'ask') { single(l.ask.one); restore(l); } }); else if (first && next && S.mode === 'watch') question(next); else if (S.mode === 'watch' || S.mode === 'list') draw(); first = false;
  }, (e) => { console.warn(e); });
  db.collection('slices').limit(200).onSnapshot((q) => { slices = q.docs.map((d) => ({ id: d.id, ...structuredClone(d.data()) })).filter((s) => s.v === 1 && s.pieces > 0).sort((a, b) => (a.made < b.made ? 1 : -1)); if (S.mode === 'list' || S.mode === 'watch' && S.film?.slice) draw(); }, (e) => { console.warn(e); });
  db.collection('notes').limit(300).onSnapshot((q) => { notes = q.docs.map((d) => ({ id: d.id, ...structuredClone(d.data()) })).filter((n) => n.v === 1 && Array.isArray(n.parts) && Array.isArray(n.off) && n.ride).sort((a, b) => (a.made < b.made ? 1 : -1)); if (S.mode === 'watch' || S.mode === 'list') draw(); }, (e) => { console.warn(e); dbSaid = 'Your notes could not be loaded. Open the page again.'; db = null; draw(); });
})();
