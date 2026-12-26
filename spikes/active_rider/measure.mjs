/* node spikes/active_rider/measure.mjs: today's skater and the experiment over the same bumps with the same inputs. */
import { createCourse } from './course.js';
import { createActive, BODY } from './body.js';
import { createBody } from '../../site/v3/game/sim/rider.js';
import { createRig, stepRig, J } from '../../site/v3/game/render/rig.js';
import { poseName } from '../../site/v3/game/render/entities.js';

const none = { steer: 0, thr: 0, btn: 0 }, rms = (a) => Math.sqrt(a.reduce((n, v) => n + v * v, 0) / a.length), f2 = (v) => v.toFixed(2);
/** Hips above the unbumped street, as drawn, through one bump. */
function over(kind, bump, v, help, input = () => none) {
  const c = createCourse({ bumps: [[20, ...bump]], lap: 1e6 }), b = kind === 'new' ? createActive(c, { help }) : createBody(c.world), said = []; if (kind === 'new') b.place(20 - v * 1.5, 0, v); else b.place(20 - v * 1.5, 0, 0, v);
  const rig = createRig(), hips = []; let air = 0, prev = v;
  for (let t = 0; t < 240; t++) {
    if (kind === 'new') b.step(input(b.s, c), (m) => said.push(m)); else b.step(input(b.s, c), { tick: t }, () => {});
    const p = kind === 'new' ? b.show() : b.s; stepRig(rig, p, poseName(p, prev), 1 / 60); prev = p.speed;
    if (p.x > 20 + bump[1] + v * 0.6) break;
    if (p.x > 20 - v * 0.4) hips.push(p.y + (p.air || 0) + rig.j[J.HIPS * 3 + 1] - (c.y(p.x) - c.rise(p.x))); if (p.air > 0.02) air++;
  }
  const acc = hips.slice(2).map((h, i) => (h - 2 * hips[i + 1] + hips[i]) * 3600), end = kind === 'new' ? b.s.v : b.s.speed;
  return { swing: Math.max(...hips) - Math.min(...hips), acc: rms(acc) / 9.81, air: air / 60, end, said };
}
console.log('bump (m)      mph | hips move, cm: today  new/no help  new/help | shake, g: today  no help  help | air, s: today no-help help');
for (const bump of [[0.10, 1.6], [0.20, 3.2], [0.30, 4.5], [0.42, 6]]) for (const v of [5, 8, 12]) {
  const a = over('old', bump, v), b = over('new', bump, v, 0), c = over('new', bump, v, 1);
  console.log(`${bump.join(' x ').padEnd(12)} ${String(Math.round(v * 2.237)).padStart(4)} | ${[a, b, c].map((r) => (r.swing * 100).toFixed(0).padStart(5)).join('')} | ${[a, b, c].map((r) => f2(r.acc).padStart(6)).join('')} | ${[a, b, c].map((r) => f2(r.air).padStart(6)).join('')} ${c.said.map((m) => m.name + ': ' + m.got)}`);
}

// pumping: low over the top, tall through the dip
const c0 = createCourse(), wave = (at) => (s, c) => ({ steer: 0, thr: Math.cos(2 * Math.PI * ((s.x - 1 - 1.7) / 7 - at)) > 0 ? 80 : -50, btn: 0 });
for (const [name, inp] of [['thumb still', () => none], ['low over the top, tall through the dip', wave(0.12)], ['the other way round', wave(0.62)]]) for (const kind of ['old', 'new']) {
  const c = createCourse({ grade: 0.02, bumps: [[1, 0.24, 3.4]], lap: 7 }), b = kind === 'new' ? createActive(c, { help: 0.5 }) : createBody(c.world), got = {}; if (kind === 'new') b.place(0, 0, 5); else b.place(0, 0, 0, 5);
  for (let t = 0; t < 900; t++) kind === 'new' ? b.step(inp(b.s, c), (m) => { got[m.name || m.got] = (got[m.name || m.got] || 0) + 1; }) : b.step(inp(b.s, c), {}, () => {});
  console.log(`15 s of bumps, ${name}, ${kind}: ends at ${f2((kind === 'new' ? b.s.v : b.s.speed) * 2.237)} mph`, kind === 'new' ? JSON.stringify(got) : '');
}
// carve on the flat hill and over a bump
for (const help of [0, 1]) for (const st of [50, 80, 105, 127]) for (const bumps of [[], [[13, 0.3, 4.5]]]) {
  const c = createCourse({ bumps, lap: 1e6, halfW: 400 }), b = createActive(c, { help }); b.place(0, 0, 9); let slip = 0, lean = [], sway = 0; const said = [];
  for (let t = 0; t < 200; t++) { b.step({ steer: t < 30 ? 0 : t < 110 ? st : 0, thr: 0, btn: 0 }, (m) => said.push(m)); if (t >= 30) slip = Math.max(slip, Math.abs(b.s.slide)); if (t > 75 && t < 110) lean.push(b.s.lean); if (t > 30 && t < 60) sway = Math.min(sway, b.s.lat); }
  console.log(`carve help ${help} thumb ${st}${bumps.length ? ' over a bump' : ''}: lean ${f2(Math.min(...lean) * 57.3)}..${f2(Math.max(...lean) * 57.3)} deg, countersteer ${f2(sway)}, slip ${f2(slip * 57.3)} deg`, said.map((m) => `${m.name || ''} ${m.got}`).join(' | '));
}
// pops from different heights
for (const thr of [-40, 0, 50, 100]) { const c = createCourse({ bumps: [] }), b = createActive(c); b.place(0, 0, 8); let top = 0; for (let t = 0; t < 120; t++) { b.step({ steer: 0, thr: t < 60 ? thr : 0, btn: t === 60 ? 1 : 0 }); top = Math.max(top, b.s.b - c.y(b.s.x)); } console.log(`pop from thr ${thr}: board ${f2(top)} m up`); }
// the same inputs twice, and once more through save and load
const r = (cut) => { let b = createActive(c0, { help: 0.5 }), n = 7; b.place(0, 0, 8); const fallsAt = []; for (let t = 0; t < 7200; t++) { n = Math.imul(n, 1103515245) + 12345 | 0; const u = (n >>> 16) & 255; if (t % 20 === 0) r.i = { steer: u - 128, thr: ((n >>> 8) & 255) - 128, btn: u % 11 === 0 ? 1 : 0 }; if (t === cut) { const s = b.save(); b = createActive(c0, { help: 0.5 }); b.load(s); } b.step(r.i, (m) => { if (m.got === 'Fell') fallsAt.push(t); }); } return [b.hash(), fallsAt.length]; };
console.log('two minutes of random thumb: hashes', r(-1), r(-1), 'with a save in the middle', r(3000));
{ const b = createActive(c0), o = createBody(c0.world); b.place(0, 0, 8); o.place(0, 0, 0, 8); const time = (f) => { for (let i = 0; i < 2e4; i++) f(); const t = performance.now(); for (let i = 0; i < 2e5; i++) f(); return (performance.now() - t) / 200; }; console.log(`cost a tick, this machine: today ${time(() => o.step(none, {}, () => {})).toFixed(2)} us, new ${time(() => b.step(none)).toFixed(2)} us, saved numbers ${b.save().length} against ${o.save().length}`); }
