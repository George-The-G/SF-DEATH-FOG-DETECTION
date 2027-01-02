/* The Compare tab of the animations playground: the list to pick from, the roads under the riders, the numbers, the sliders of each board and the thumb pad. What rides is in compare.js, what is on the list in comparisons.js. */
import { MEASURES, MOST, PACES, RIDES, ROADS, SECONDS, SHAPES, SHOVE, offered, put, ready, said, settingOf, valueOf } from './compare.js';
import { lumpAt, GRIT } from '../game/skater/grit.js';

const LOOK = { bad: [0x3a3f46, 0x6d747e], dirt: [0x5b4a38, 0x8a7355], good: [0x343a42, 0x343a42] }, LUMPS = 700, LONG = 9, HALF = 1;
/** By side: the color of its name and line, his board and his clothes. The old one is always the pale one. */
const COLORS = [['#ff9d4d', 0xffe0b8, 0xff8232], ['#5ef2ff', 0xdff8ff, 0x35c7b8], ['#c9a2ff', 0xeadcff, 0x8a5cd6], ['#8be28b', 0xdcf7dc, 0x3f9a4d]], PALE = ['#c3ccd9', 0xe8ecf2, 0x8e99a8];
/** el: the page's element maker. again(): start all riders anew. pause(): stop or go on, gives back whether it runs. views: { name, use }, places for the camera. from(): look from where this comparison is seen best. */
export function createCompareUi({ THREE, scene, camera, C, el, again, pause, views, from = () => {} }) {
  let solo = -1, side = 0, full = false, was = null; const colorOf = (i) => { const s = C.set.sides[i]; return s?.old ? PALE : COLORS[C.set.sides.slice(0, i).filter((q) => !q.old).length] ?? PALE; };
  // @sec: the road. The riders stay where they are and their own strip of road goes by under each
  const lane = () => {
    const g = new THREE.Group(), base = new THREE.Mesh(new THREE.PlaneGeometry(LONG * 2, HALF * 2).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ roughness: 0.95 })); base.position.y = 0.006;
    const lumps = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.7, 1, 1, 10), new THREE.MeshStandardMaterial({ roughness: 0.9 }), LUMPS), lines = new THREE.InstancedMesh(new THREE.BoxGeometry(0.5, 0.004, 0.05), new THREE.MeshBasicMaterial({ color: 0xd9dee6 }), 12);
    const spot = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide })); spot.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(75), 3)); spot.geometry.setIndex(Array.from({ length: 24 }, (_, i) => [0, 1 + i, 1 + (i + 1) % 24]).flat()); spot.visible = false;
    const marks = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ roughness: 0.95 }), 360); marks.frustumCulled = false;
    lumps.frustumCulled = lines.frustumCulled = spot.frustumCulled = false; g.add(base, lumps, lines, marks, spot); g.visible = false; scene.add(g); return { g, base, lumps, lines, marks, spot };
  };
  const lanes = Array.from({ length: MOST }, lane), m = new THREE.Matrix4(), none = new THREE.Matrix4().makeScale(0, 0, 0), size = GRIT.lumps.cell, spot = new THREE.Vector3(), turn = new THREE.Quaternion(), grow = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), tint = new THREE.Color(), thane = new THREE.Color(0xe9e0c6);
  /** Which riders stand where: [their number, m to the side, m ahead]; behind each other on one road where the comparison is looked at from the side (`row`). One alone stands in the middle, so tapping from name to name flips between them in one spot. */
  const places = () => { const n = C.riders.length, row = C.set.row, gap = row ? 1.35 : n > 2 ? 2.1 : 2.6; return solo >= 0 && solo < n ? [[solo, 0, 0]] : C.riders.map((_, i) => { const at = (i - (n - 1) / 2) * gap; return row ? [i, 0, at] : [i, at, 0]; }); };
  const wide = () => { const p = places(); return Math.max(p.at(-1)[1] - p[0][1], p.at(-1)[2] - p[0][2]); };
  /** On the road under him: how hard he could be pushed to each side right now and still catch himself. It reaches 1 m where that is FULL lb, and hardly out from under him where a small push would already throw him. */
  const FULL = 130, can = []; function reach(q, r, on) {
    const bio = r.body.sim.bio; q.spot.visible = on && !!bio.spare; if (!q.spot.visible) return; bio.spare(can); const at = q.spot.geometry.attributes.position, way = Math.atan2(r.body.s.z - (q.z ?? 0), r.body.s.x - (q.x ?? 0)); q.x = r.body.s.x; q.z = r.body.s.z; if (Math.abs(way) < 1.2) q.way = way; // the way he goes
    for (let i = 0; i < 24; i++) { const k = Math.floor(i / 3), f = (i % 3) / 3, a = Math.PI * i / 12 + (q.way ?? 0), d = 0.06 + 0.94 * Math.min(1, (can[k] + (can[(k + 1) % 8] - can[k]) * f) * SHOVE / FULL); at.setXYZ(i + 1, d * Math.cos(a), 0, d * Math.sin(a)); }
    at.needsUpdate = true; q.spot.position.y = 0.012; q.spot.material.color.set(colorOf(C.riders.indexOf(r))[0]);
  }
  function road(tilt) {
    const at = C.active ? places() : []; lanes.forEach((q, n) => {
      const p = at[n]; q.g.visible = !!p && !(n && C.set.row); if (!p) return; const r = C.riders[p[0]], x0 = r.body.s.x, z0 = r.body.s.z, look = LOOK[C.set.road]; q.g.position.set(0, 0, p[1]); q.g.rotation.z = tilt; q.base.material.color.setHex(look[0]); q.lumps.material.color.setHex(look[1]); reach(q, r, C.watch() === 'left');
      let k = 0; if (C.set.road !== 'good') for (let i = Math.floor((x0 - 4) / size); i * size < x0 + LONG && k < LUMPS; i++) for (let j = Math.floor((z0 - HALF + 0.1) / size); j * size < z0 + HALF - 0.1 && k < LUMPS; j++) {
        const o = lumpAt(i, j); if (!o) continue; const w = Math.max(0.02, o.wide), h = o.high * 2; m.makeScale(w, h, w).setPosition(o.x - x0, 0.006 + h / 2, o.z - z0); q.lumps.setMatrixAt(k++, m); }
      q.lumps.count = k; q.lumps.instanceMatrix.needsUpdate = true;
      for (let i = 0; i < 12; i++) { const x = (Math.floor(x0 / 3) + i - 3) * 3 - x0; q.lines.setMatrixAt(i, Math.abs(x) < LONG ? m.makeTranslation(x, 0.008, HALF - 0.06) : none); } q.lines.instanceMatrix.needsUpdate = true;
      let n2 = 0; for (const [x, z, along, wide, a, way] of r.trail) if (Math.abs(x - x0) < LONG && Math.abs(z - z0) < HALF) { m.compose(spot.set(x - x0, 0.0075, z - z0), turn.setFromAxisAngle(up, -way), grow.set(along * 1.05, 1, wide)); q.marks.setMatrixAt(n2, m); q.marks.setColorAt(n2++, tint.setHex(look[0]).lerp(thane, a)); }
      q.marks.count = n2; q.marks.instanceMatrix.needsUpdate = true; if (q.marks.instanceColor) q.marks.instanceColor.needsUpdate = true;
    });
  }

  // @sec: what lies over the picture
  const choose = (label, list, value, on) => { const s = el('select', { ariaLabel: label, onchange: () => on(s.value) }, ...list.map(([v, t]) => (Array.isArray(t) ? el('optgroup', { label: v }, ...t.map(([a, b]) => el('option', { value: a, textContent: b }))) : el('option', { value: v, textContent: t })))); s.value = value; return s; };
  const button = (text, on, more = {}) => el('button', { className: 'btn', textContent: text, onclick: on, ...more });
  const plot = el('canvas', { id: 'cmpPlot', ariaLabel: 'The boards over the last four seconds' }), told = el('div', { id: 'cmpTold' }), ask = el('p', { id: 'cmpAsk' }), says = el('p', { id: 'cmpSays' }), tools = el('div', { id: 'cmpTools' }), pick = el('div', { id: 'cmpPick' }), pad = el('div', { id: 'cmpPad' }, el('span', { textContent: 'Your thumb here: left and right to carve, a fast swipe to slide, up to crouch' }));
  const box = el('section', { id: 'cmp', ariaLabel: 'Compare' }, pick, ask, told, plot, says, pad, tools), tags = Array.from({ length: MOST }, () => el('div', { className: 'slabel cmpTag', ariaHidden: 'true' })); document.body.append(box, ...tags);
  let finger = null; const at = (e) => { const r = pad.getBoundingClientRect(); return [e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2]; };
  pad.addEventListener('pointerdown', (e) => { if (finger !== null) return; e.preventDefault(); finger = e.pointerId; pad.setPointerCapture(finger); C.down(...at(e)); });
  pad.addEventListener('pointermove', (e) => { if (e.pointerId === finger) C.move(...at(e)); });
  for (const end of ['pointerup', 'pointercancel']) pad.addEventListener(end, (e) => { if (e.pointerId === finger) { finger = null; C.up(); } });
  const middle = () => { box.style.left = innerWidth > 960 && !document.getElementById('left').classList.contains('hide') ? 'calc(50% + 155px)' : ''; }; addEventListener('resize', middle); document.getElementById('togL').addEventListener('click', () => setTimeout(middle));
  let redraw = () => {}; const load = (id) => { const was = C.set?.view; C.load(id); solo = -1; side = 0; again(); show(); redraw(); if (was || C.set.view) from(); };
  /** One side on beta's code, off and on. */
  function old() { const i = C.set.sides.findIndex((s) => s.old); if (i >= 0) C.set.sides.splice(i, 1); else C.set.sides.push({ name: 'Old', old: true, set: {} }); solo = -1; side = Math.min(side, C.set.sides.length - 1); again(); show(); redraw(); }
  function show() {
    middle(); document.body.classList.toggle('comparing', C.active); if (!C.set) return; const S = C.set, groups = {}; for (const q of offered()) if (q.key.split('.').length < 3) (groups[q.group] ??= []).push([`one:${q.key}`, `${q.name}: ${q.list ? 'each kind' : 'low and high'}`]);
    const list = ready(), id = S.id ?? 'own'; pick.replaceChildren(choose('What to compare', [...(id === 'own' ? [['own', S.name || 'Your own']] : []), ['Ready to look at', list.map((c) => [c.id, c.ask ? `${c.name} (waits for your answer)` : c.name])], ...Object.entries(groups).map(([g, l]) => [`One setting: ${g}`, l])], id, load));
    ask.replaceChildren(...(S.ask ? [el('b', { textContent: S.ask }), ' '] : []), S.look ?? ''); ask.hidden = !S.ask && !S.look; pad.hidden = S.ride !== 'steer';
    const has = S.sides.some((s) => s.old), set = (k) => (v) => { S[k] = v; if (k === 'ride') S.mph = 0; again(); show(); redraw(); };
    tools.replaceChildren(choose('What he does', Object.entries(RIDES).map(([k, r]) => [k, r.name]), S.ride, set('ride')), choose('Road', Object.entries(ROADS).map(([k, r]) => [k, r[0]]), S.road, set('road')), choose('How fast it plays', Object.entries(PACES).sort((a, b) => b[0] - a[0]), String(S.pace), (v) => { S.pace = Number(v); }), choose('Look from', [['', 'Look from'], ...views.map((v, i) => [String(i), v.name])], '', (v) => { if (v) views[v].use(); }),
      button('Pause', (e) => { e.target.textContent = pause() ? 'Pause' : 'Play'; }), button(has ? 'Hide old' : 'Show old', old, { disabled: !C.before || (!has && S.sides.length >= MOST) || (has && S.sides.length < 2), title: C.before ? '' : 'Beta\'s code is not on this page' }), button(full ? 'Fewer numbers' : 'All numbers', () => { full = !full; show(); }));
    tell();
  }

  const one = (k, v) => (v === null || !Number.isFinite(v) ? '\u2013' : `${v.toFixed(1).replace('-', '\u2212')}${MEASURES[k].unit}`), many = (n) => (n >= 2 ? `${n.toFixed(1)} times as much` : `${Math.round((n - 1) * 100)} % more`);
  /** Who has most and least of what is looked at, in a sentence. */
  function sentence(rows, k) {
    const v = rows.map((r) => r[k]); if (v.some((x) => x === null || !Number.isFinite(x)) || v.length < 2) return ''; const hi = v.indexOf(Math.max(...v)), lo = v.indexOf(Math.min(...v)), name = (i) => C.set.sides[i].name, what = MEASURES[k].name; if (C.t < (k === 'left' ? 0.5 : 2) && k !== 'chaos') return 'Wait a moment for the numbers'; if (v[hi] - v[lo] < MEASURES[k].feel) return `${what}: no difference you would notice`;
    return k === 'legs' ? `${what}: ${name(hi)} most, ${name(lo)} least` : `${what}: ${name(hi)} ${v[lo] >= MEASURES[k].feel ? `${many(v[hi] / v[lo])} ${v[hi] >= 2 * v[lo] ? 'as' : 'than'} ${name(lo)}` : `most, ${name(lo)} hardly at all`}`;
  }
  let cells = null;
  function tell() {
    if (!C.riders.length) return; const k = C.watch(), rows = C.riders.map((q) => C.numbers(q)), wideTable = full && C.set.ride !== 'steer' /* the thumb needs the room */, shown = wideTable ? [k, ...Object.keys(MEASURES).filter((q) => q !== k)] : [k], key = `${C.set.sides.map((s) => s.name)}|${shown}|${solo}`;
    if (was !== key) { // names stay the same buttons while the numbers run, or a tap would miss them
      was = key; cells = []; told.style.gridTemplateColumns = `${wideTable ? 'minmax(84px,1.2fr) ' : ''}repeat(${rows.length},1fr)`; const cell = (c = '') => { const e = el('span', { className: c }); cells.push(e); return e; }; cells = [];
      told.replaceChildren(...(wideTable ? [el('i')] : []), ...rows.map((_, i) => { const b = el('button', { textContent: C.set.sides[i].name, title: 'Tap: this one alone, in the middle', ariaPressed: String(solo === i), onclick: () => { solo = solo === i ? -1 : i; tell(); } }); b.style.color = colorOf(i)[0]; if (solo === i) b.classList.add('on'); return b; }), ...(wideTable ? [el('i', { textContent: 'Speed' })] : []), ...rows.map(() => cell('soft')), ...shown.flatMap((q) => [...(wideTable ? [el('i', { textContent: MEASURES[q].name })] : []), ...rows.map(() => cell())]));
    }
    [...C.riders.map((q) => `${q.mph.toFixed(1)} mph`), ...shown.flatMap((q) => rows.map((r) => one(q, r[q])))].forEach((t, i) => { if (cells[i].textContent !== t) cells[i].textContent = t; }); says.textContent = sentence(rows, k); draw(k);
  }
  function draw(k) {
    const G = k in C.riders[0].logs ? k : 'lean', d = Math.min(2, devicePixelRatio || 1), W = plot.clientWidth, H = plot.clientHeight; if (!W) return; if (plot.width !== Math.round(W * d) || plot.height !== Math.round(H * d)) { plot.width = Math.round(W * d); plot.height = Math.round(H * d); }
    const c = plot.getContext('2d'), top = C.riders.reduce((n, q) => q.logs[G].reduce((a, v) => Math.max(a, Math.abs(v)), n), MEASURES[G].least); c.setTransform(d, 0, 0, d, 0, 0); c.clearRect(0, 0, W, H); c.strokeStyle = 'rgba(255,255,255,.14)'; c.beginPath(); c.moveTo(0, H / 2); c.lineTo(W, H / 2); c.stroke();
    C.riders.forEach((q, n) => { c.globalAlpha = solo < 0 || solo === n ? 1 : 0.25; c.strokeStyle = colorOf(n)[0]; c.lineWidth = 1.5; c.beginPath(); q.logs[G].forEach((v, i) => c.lineTo((i / 239) * W, H / 2 - (v / top) * (H / 2 - 2))); c.stroke(); }); c.globalAlpha = 1;
  }
  /** Names over their heads. heads: [number, { x, y, z }] of those who are drawn. */
  const v3 = new THREE.Vector3();
  function names(heads) { tags.forEach((t, n) => { const h = heads[n]; t.style.display = h ? '' : 'none'; if (!h) return; v3.set(...h[1]).project(camera); t.textContent = C.set.sides[h[0]].name; t.style.color = t.style.borderColor = colorOf(h[0])[0]; t.style.left = `${Math.max(50, Math.min(innerWidth - 50, (v3.x * 0.5 + 0.5) * innerWidth))}px`; t.style.top = `${Math.max(66, Math.min(innerHeight - 96, (-v3.y * 0.5 + 0.5) * innerHeight)) - (heads.length > 2 && innerWidth < 640 && n % 2 ? 24 : 0)}px`; }); }

  // @sec: the sliders. They turn the board of the side picked on top; what the sides differ in comes first
  let late = 0; const soon = () => { clearTimeout(late); late = setTimeout(again, 180); };
  function panel(b, draw_) {
    redraw = draw_; const S = C.set, me = S.sides[side] ??= S.sides[0], card = (t, ...kids) => el('div', { className: 'card' }, el('h3', { textContent: t }), ...kids), fresh = () => { S.id = undefined; S.ask = undefined; }, change = () => { fresh(); again(); show(); draw_(); };
    const slider = (name, min, max, step, value, unit, on, more = '') => { const t = (v) => (typeof unit === 'function' ? unit(v) : `${v}${unit}`), v = el('span', { className: 'val', textContent: t(value) }), i = el('input', { type: 'range', min, max, step, ariaLabel: name }); i.value = value; i.oninput = () => { v.textContent = t(Number(i.value)); on(Number(i.value)); soon(); }; return el('div', { className: `row ${more}`, title: name }, el('label', { textContent: name }), i, v); };
    const base = C.boardOf(me), rest = S.sides.map((s) => C.boardOf(s)), apart = (k) => rest.some((r) => valueOf(r, k) !== valueOf(rest[0], k));
    const row = (q) => { const now = valueOf(base, q.key), set = (v) => { if (S.id) { fresh(); show(); } me.set[q.key] = v; }; return q.list ? el('div', { className: 'row' }, el('label', { textContent: q.name }), choose(q.name, q.list, now, (v) => { set(v); change(); })) : slider(q.name, q.min, q.max, q.step, Math.round(now * 1000) / 1000, (v) => said(q.key, v), set); };
    const all = offered().filter((q) => q.key !== 'deck.shape'), turned = new Set(S.sides.flatMap((s) => Object.keys(s.set))), differs = [...turned].map(settingOf).filter((q) => q.key !== 'deck.shape' && apart(q.key)), groups = Object.groupBy ? Object.groupBy(all, (q) => q.group) : all.reduce((o, q) => ((o[q.group] ??= []).push(q), o), {});
    const who = el('div', { className: 'seg sides', role: 'group', ariaLabel: 'Whose board' }, ...S.sides.map((s, i) => { const t = el('button', { textContent: s.name, className: i === side ? 'on' : '', onclick: () => { side = i; draw_(); } }); t.style.color = colorOf(i)[0]; return t; }));
    const name = el('input', { type: 'text', value: me.name, maxLength: 24, ariaLabel: 'Its name', oninput: () => { me.name = name.value || 'Board'; tell(); } }), shapeOf = me.shape || S.shape;
    b.append(card('Whose board', who, name, choose('Its deck', Object.entries(SHAPES), shapeOf, (v) => { me.shape = v; change(); }), el('div', { className: 'btns' },
      button('Copy to a new board', () => { S.sides.splice(side + 1, 0, { ...structuredClone(me), old: false, name: `${me.name} 2`.slice(0, 24) }); side++; solo = -1; change(); }, { disabled: S.sides.length >= MOST }), button('Take it away', () => { S.sides.splice(side, 1); side = 0; solo = -1; change(); }, { disabled: S.sides.length < 2 }), button('Back to the start board', () => { me.set = {}; delete me.shape; delete me.lb; change(); })),
      ...(me.old ? [el('p', { className: 'note', textContent: `The skater as beta has him now${C.beta ? ` (${C.beta.date.slice(0, 10)})` : ''}. His board can be changed too.` })] : []), ...(me.tune ? [el('p', { className: 'note', textContent: `In the code: ${Object.entries(me.tune).map(([k, v]) => `${k.split('.').slice(1).join('.')} = ${v}`).join(', ')}` })] : [])));
    if (differs.length) b.append(card('What differs', ...differs.map(row)));
    b.append(card('Everyone', slider('Speed', 6, 80, 1, Math.round(C.mph()), ' mph', (v) => { S.mph = v; }), slider('Weight', 90, 300, 5, S.lb, ' lb', (v) => { S.lb = v; })));
    for (const [g, list] of Object.entries(groups)) { const left = list.filter((q) => q.key !== 'weight' && !differs.some((d) => d.key === q.key)); if (left.length) b.append(el('details', { className: 'card' }, el('summary', { textContent: g }), ...left.map(row))); }
    const line = button('Copy setup', async () => { try { await navigator.clipboard.writeText(C.line()); line.textContent = 'Copied: paste it in the chat'; } catch { const t = el('textarea', { value: C.line(), readOnly: true, rows: 4, ariaLabel: 'The setup' }); line.after(t); t.select(); line.textContent = 'Copy this text into the chat'; } });
    b.append(card('Good to know', line, el('p', { className: 'note', textContent: `Simulated, nothing here was measured on a real board. All get the same thumb on the same road; numbers are of the last four seconds. Tap a name to see that one alone in the middle. Every ride starts again after ${SECONDS} seconds, except when you steer.` })));
  }
  /** The middle of the picture that nothing lies over (px), and how much further back the camera has to stand for it. */
  function free() {
    const left = document.getElementById('left').getBoundingClientRect(), from = innerWidth > 960 && left.width ? left.right : 0, low = box.getBoundingClientRect().top || innerHeight, top = 66, h = Math.max(120, low - top), w = innerWidth - from;
    return { x: from + w / 2, y: top + h / 2, back: Math.max(1, 0.6 * innerHeight / h, (0.9 * innerWidth) / w) };
  }
  return { road, tell, panel, show, free, places, wide, names, load, colorOf };
}
