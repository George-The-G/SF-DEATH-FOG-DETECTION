/* Form check: a few seconds of a ride of George's own, cut out in the game (site/v3/game/open/slice.js). What he was asked, what he did and how near he was to losing it, in plain words. No DOM.
     const film = filmOfSlice(JSON.parse(text))     like the films of ride.js, with film.slice: what the file says of itself, and film.why: the numbers of every tick (core/why.js); null when it is no slice
     seen(film, tick)                               that moment as lines: [group, [[what, words, share used or undefined], ..]]
     about(film)                                    the stretch as a whole: { asked, kind, side, happened }
   Which move was asked is a guess from what the game read; George's own word for it goes beside it (`meant`). */
import { openSlice } from '../../../site/v3/game/open/slice.js';
import { readSelf } from '../../../site/v3/game/core/clip.js';
import { STATE } from '../../../site/v3/game/core/const.js';
import { createRig, stepRig, J } from '../../../site/v3/game/render/rig.js';
import { GRABS } from '../../../site/v3/game/render/pose.js';
import { poseName } from '../../../site/v3/game/render/entities.js';
import { SKATER_SCALE } from '../../../site/v3/game/render/scale.js';
import { dress } from '../../../site/v3/game/skater/player2.js';
import { RIDER_BODY } from '../../../site/v3/game/skater/biomech.js';
import { grabOf } from '../../../site/v3/game/sim/tricks.js';
import { TICK, HZ, AT, keep, get, joints } from './ride.js';

const DEG = 180 / Math.PI, G = 9.81, mid = (l) => [...l].sort((a, b) => a - b)[l.length >> 1];
/** The moves he can say he meant. */
export const MOVES = { stand: 'Stand-up slide', squat: 'Squat, hands off', glove: 'Glove down', grab: 'Grab', carve: 'Carve', tuck: 'Tuck', other: 'Something else' };
export const SIDES = { toes: 'Toeside', heels: 'Heelside' };

// @sec: the film
export function filmOfSlice(q) {
  const s = openSlice(q); if (!s) return null; const M = s.keys.me.length, style = s.outfit?.style || null, figure = new Float32Array(s.wide), pose = {}, rig = createRig(true), W = s.keys.why, D = W.length, tx = W.indexOf('thumbX'), frames = [], rows = [];
  const col = (k) => s.keys.me.indexOf(k), x0 = s.me[s.first * M + col('x')], z0 = s.me[s.first * M + col('z')], h0 = s.me[s.first * M + col('h')], c = Math.cos(h0), n = Math.sin(h0), turn = (a) => Math.atan2(Math.sin(a), Math.cos(a)); let name = null;
  for (let i = 0; i < s.n; i++) {
    readSelf(s.me, i * M, -1, 0, pose); figure.set(s.figure.subarray(i * s.wide, (i + 1) * s.wide)); pose.figure = figure; pose.kit = s.outfit?.kit || null; dress(pose, style); pose.id = 'now';
    const x = pose.x - x0, z = pose.z - z0; pose.x = x * c + z * n; pose.z = -x * n + z * c; pose.h = turn(pose.h - h0); pose.yaw = turn(pose.yaw - h0); // he sets off straight down the page's road, wherever he rode
    rig.scale = SKATER_SCALE; rig.pitch = pose.trick ? 0 : pose.deckAt ? pose.deckAt[1] : 0; name = poseName(pose, name); stepRig(rig, pose, name, TICK, pose.slide || 0);
    if (i < s.first) continue; const a = i * D; frames.push(keep(pose, rig, s.why[a + tx] === s.why[a + tx] ? [s.why[a + tx], s.why[a + tx + 1]] : null)); rows.push({ stance: pose.stance === -1 ? -1 : 1, grab: pose.grab || 0 });
  }
  const { me, figure: f, why, keys, again, ...rest } = s, touched = frames.some((g) => g[AT.hand]);
  return { ride: { id: 'slice', slice: idOf(q), name: `Slice, ${s.place || 'your ride'}`, size: s.size || [390, 844, 590], seconds: frames.length / HZ, points: [] }, from: 0, every: 1, frames, slice: { ...rest, touched, again: !!again }, rows, why: why.subarray(s.first * D), names: W };
}
/** The name a slice is kept under: when it was cut out, so that the same file opened twice is the same slice. */
export const idOf = (q) => `s${Date.parse(q.made)}`;

// @sec: one moment
const near0 = (v) => (v === v ? v : 0), pct = (v) => `${Math.round(100 * v)}%`, tall = (v) => Math.round(v * 100);
function at(film, i) { const k = Math.max(0, Math.min(film.frames.length - 1, Math.round(i))), D = film.names.length; return { f: film.frames[k], row: film.rows[k], w: (name) => film.why[k * D + film.names.indexOf(name)] }; }
/* toes: which way his toes point across his path, + right; over: which edge of the board his weight hangs over, + the toes */
const toesOf = ({ f, row }) => -row.stance * (get(f, 'fakie') ? -1 : 1);
const edgeOf = (m) => { const a = get(m.f, 'slide'); return (near0(m.w('thetaLat')) * Math.cos(a) - near0(m.w('thetaLon')) * Math.sin(a)) * toesOf(m); };
/** His two hands: [front, back], each { high: cm over the road, under: cm below its shoulder, on: 'board', 'road' or '', load: share of his weight }. */
export function handsOf(film, i) {
  const m = at(film, i), j = joints(m.f), y = (n) => j[n * 3 + 1], fakie = !!get(m.f, 'fakie'), load = near0(m.w('gloveLoad')), mass = m.w('mass') || 80, grab = GRABS[get(m.f, 'grab')], low = y(J.HANDN) < y(J.HANDT) ? 0 : 1, held = grab ? grab.hand : -1, palm = grab && low === held ? 1 - low : low;
  const both = [0, 1].map((s) => ({ high: tall(y(J.HANDN + s)), under: tall(y(J.SHN + s) - y(J.HANDN + s)), on: s === held ? 'board' : load > 5 && s === palm ? 'road' : '', load: load > 5 && s === palm ? load / (mass * G) : 0 })); return fakie ? both.reverse() : both;
}
const handSaid = (h) => (h.on === 'board' ? 'on the board' : h.on === 'road' ? `on the road, ${pct(h.load)} of his weight` : `free, ${h.high} cm over the road`);
/** The share of the most his feet and hips can push that he needs to stay up, and which way he is going over: past 1 nothing brings him back. */
export function limitOf(film, i) { const m = at(film, i), a = near0(m.w('tipLat')), b = near0(m.w('tipLon')); return { used: Math.max(Math.abs(a), Math.abs(b)), way: Math.abs(a) >= Math.abs(b) ? (a * toesOf(m) > 0 ? 'to his toes' : 'to his heels') : b > 0 ? 'downhill' : 'back into the hill' }; }
const turned = (v) => (Math.abs(v) < 3 ? '0°' : `${Math.abs(Math.round(v))}° ${v > 0 ? 'right' : 'left'}`), spin = (v) => { const d = Math.round(near0(v) * DEG / 10) * 10; return d ? `${Math.abs(d)}°/s ${d > 0 ? 'right' : 'left'}` : 'still'; };
export function seen(film, i) {
  const m = at(film, i), w = m.w, [front, back] = handsOf(film, i), mass = w('mass') || 80, lean = near0(w('leanTarget')) * toesOf(m), on = w('on') === 1, out = [], grab = grabOf(near0(w('btn')), edgeOf(m) < 0), none = w('leanTarget') !== w('leanTarget');
  out.push(['Asked', none ? [['Input', 'nothing for his body']] : [['Lean', Math.abs(lean) < 0.05 ? 'none' : `${pct(Math.abs(lean))} ${lean > 0 ? 'to his toes' : 'to his heels'}`], ['Height', `${pct(w('heightTarget'))} of standing`], ['Hand down', grab ? 'no, he is to grab' : w('gloveIntent') > 0.05 ? pct(w('gloveIntent')) : 'no'], ...(grab && GRABS[grab] ? [['Grab', GRABS[grab].name]] : []), ...(w('kickUrgency') > 0.1 ? [['Kick', pct(w('kickUrgency'))]] : [])]]);
  out.push(['Hands', [['Front', handSaid(front)], ['Back', handSaid(back)]]]);
  if (!on) { out.push(['Body', [['', get(m.f, 'state') === STATE.BAIL ? 'He has fallen' : 'In the air or pushing: his balance is not worked out']]]); return out; }
  const lim = limitOf(film, i), chest = near0(w('psiUpper') - w('hipsAt') - w('psiPelvis')) * DEG, hips = near0(w('psiPelvis')) * DEG, grip = (a, b) => (Math.max(w(a), w(b)) >= 1 ? 'sliding' : `${pct((w(a) + w(b)) / 2)} of its grip`);
  out.push(['Balance', [['Limit used', `${pct(lim.used)}${lim.used > 0.1 ? ` ${lim.way}` : ''}`, lim.used], ['Front leg', `${pct(w('legF0') / (mass * G))} of weight`], ['Back leg', `${pct(w('legF1') / (mass * G))} of weight`], ['Road, in g', `${Math.abs(w('latA') / G).toFixed(1)} across, ${Math.abs(w('lonA') / G).toFixed(1)} ${w('lonA') < 0 ? 'back' : 'forward'}`]]]);
  out.push(['Wound up', [['Chest on hips', turned(chest), Math.abs(chest) / DEG / RIDER_BODY.maxWaistYaw], ['Hips on board', turned(hips), Math.abs(hips) / DEG / RIDER_BODY.maxPelvisYaw], ['Chest spins', spin(w('wUpper'))], ['Hips spin', spin(w('wPelvis'))], ['Board spins', spin(w('r'))]]]);
  out.push(['Muscles', [['Legs', pct(w('legs')), w('legs')], ['Waist', pct(w('waist')), w('waist')], ['Feet twisting', pct(w('feet')), w('feet')], ['Arms', pct(w('arms')), w('arms')], ['Not tired', pct(w('energy'))]]]);
  out.push(['Wheels', [['Front', grip('uFL', 'uFR')], ['Back', grip('uRL', 'uRR')], ['Board', `${Math.abs(Math.round(get(m.f, 'slide') * DEG))}° across`]]]);
  return out;
}

// @sec: the whole stretch
export function about(film) {
  const n = film.frames.length, all = Array.from({ length: n }, (_, i) => at(film, i)), slid = all.map((m, i) => (get(m.f, 'state') === STATE.SLIDE ? i : -1)).filter((i) => i >= 0), kicked = all.findIndex((m) => m.w('kickUrgency') > 0.3), body = slid.length ? slid : kicked >= 0 ? all.map((_, i) => i).filter((i) => i >= kicked && i < kicked + 60) : [];
  const v = (l, k) => (l.length ? mid(l.map((i) => near0(all[i].w(k)))) : 0), every = all.map((_, i) => i), side = (l) => (l.length && mid(l.map((i) => edgeOf(all[i]))) < 0 ? 'heels' : 'toes'); let kind;
  const grabs = body.filter((i) => grabOf(near0(all[i].w('btn')), edgeOf(all[i]) < 0)).length; let most = 0, when = 0, down = [0, 0], load = 0, across = 0, fell = false; const told = every.some((i) => all[i].w('heightTarget') >= 0); // not with keys: those ask nothing of his body
  if (!told && !grabs) kind = 'other'; else if (body.length) kind = grabs > body.length * 0.2 ? 'grab' : v(body, 'gloveIntent') > 0.3 ? 'glove' : v(body, 'heightTarget') < 0.38 ? 'squat' : 'stand'; else kind = v(every, 'heightTarget') < 0.2 && mid(every.map((i) => Math.abs(near0(all[i].w('leanTarget'))))) < 0.2 ? 'tuck' : 'carve';
  for (const i of every) { const l = limitOf(film, i); if (l.used > most) { most = l.used; when = i; } handsOf(film, i).forEach((h, s) => { if (h.on === 'road') { down[s]++; load = Math.max(load, h.load); } }); across = Math.max(across, Math.abs(get(all[i].f, 'slide'))); fell ||= get(all[i].f, 'state') === STATE.BAIL; }
  const said = [slid.length ? `slid up to ${Math.round(across * DEG)}° for ${(slid.length / HZ).toFixed(1)} s` : 'did not slide', ...down.map((t, s) => (t > 3 ? `${s ? 'back' : 'front'} hand on the road ${(t / HZ).toFixed(1)} s` : '')).filter(Boolean), ...(load ? [`up to ${pct(load)} of his weight on it`] : slid.length ? ['no hand on the road'] : []), ...(fell ? ['fell'] : []), `closest to losing it ${(when / HZ).toFixed(1)} s in, ${pct(most)} of his limit`];
  const where = body.length ? side(body) : side(every); return { kind, side: where, asked: kind === 'other' ? 'nothing it has a name for' : kind === 'tuck' ? MOVES.tuck : `${SIDES[where]}, ${MOVES[kind].toLowerCase()}`, happened: said.join(', '), most, when };
}
