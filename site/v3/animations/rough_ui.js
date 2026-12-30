/* The tabs Trucks and deck, and Rough road, of the animations playground: the road under both riders, the numbers, the sliders and the thumb pad. What rides is in rough.js. */
import { RIDES, FAST, PACES, ROADS, PARTS, WHEEL, GEAR, MEASURED, SECONDS } from './rough.js';
import { lumpAt, GRIT } from '../game/skater/grit.js';

const LOOK = { bad: [0x3a3f46, 0x6d747e], dirt: [0x5b4a38, 0x8a7355], good: [0x343a42, 0x343a42] }, MOST = 700, LONG = 9, HALF = 1.15;
/** el: the page's element maker. again(): the page starts both riders anew. */
export function createRoughUi({ THREE, scene, R, el, again }) {
  // @sec: the road. The riders stay where they are and their own strip of road goes by under each
  const lane = () => {
    const g = new THREE.Group(), base = new THREE.Mesh(new THREE.PlaneGeometry(LONG * 2, HALF * 2).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ roughness: 0.95 })); base.position.y = 0.006;
    const lumps = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.7, 1, 1, 10), new THREE.MeshStandardMaterial({ roughness: 0.9 }), MOST), lines = new THREE.InstancedMesh(new THREE.BoxGeometry(0.5, 0.004, 0.05), new THREE.MeshBasicMaterial({ color: 0xd9dee6 }), 12);
    lumps.frustumCulled = lines.frustumCulled = false; g.add(base, lumps, lines); scene.add(g); return { g, base, lumps, lines };
  };
  const lanes = [lane(), lane()], m = new THREE.Matrix4(), none = new THREE.Matrix4().makeScale(0, 0, 0), C = GRIT.lumps.cell;
  function road(on, offs, tilt) {
    lanes.forEach((q, n) => {
      q.g.visible = on && offs[n] !== null; if (!q.g.visible) return; const r = n ? R.b : R.a, x0 = r.body.s.x, z0 = r.body.s.z, look = LOOK[R.set.road]; q.g.position.set(0, 0, offs[n]); q.g.rotation.z = tilt; q.base.material.color.setHex(look[0]); q.lumps.material.color.setHex(look[1]);
      let k = 0; if (R.set.road !== 'good') for (let i = Math.floor((x0 - 4) / C); i * C < x0 + LONG && k < MOST; i++) for (let j = Math.floor((z0 - HALF + 0.1) / C); j * C < z0 + HALF - 0.1 && k < MOST; j++) {
        const o = lumpAt(i, j); if (!o) continue; const w = Math.max(0.02, o.wide), h = o.high * 2; m.makeScale(w, h, w).setPosition(o.x - x0, 0.006 + h / 2, o.z - z0); q.lumps.setMatrixAt(k++, m); }
      q.lumps.count = k; q.lumps.instanceMatrix.needsUpdate = true;
      for (let i = 0; i < 12; i++) { const x = (Math.floor(x0 / 3) + i - 3) * 3 - x0; q.lines.setMatrixAt(i, Math.abs(x) < LONG ? m.makeTranslation(x, 0.008, HALF - 0.06) : none); } q.lines.instanceMatrix.needsUpdate = true;
    });
  }

  // @sec: what lies over the picture
  const put = {};
  const seg = (list, key, label) => { const g = el('div', { className: 'seg', role: 'group', ariaLabel: label }); for (const k in list) g.append(el('button', { textContent: Array.isArray(list[k]) ? list[k][0] : list[k], className: R.set[key] === k ? 'on' : '', onclick: () => { R.set[key] = k; for (const b of g.children) b.classList.toggle('on', b.textContent === (Array.isArray(list[k]) ? list[k][0] : list[k])); if (put.Speed) { put.Speed.value = R.mph(); put.Speed.nextSibling.textContent = `${R.mph()}mph`; } show(); again(); } })); return g; };
  const plot = el('canvas', { id: 'roughPlot', ariaLabel: 'The two boards over the last four seconds' }), told = el('div', { id: 'roughTold' }), pad = el('div', { id: 'roughPad' }, el('span', { textContent: 'Your thumb here: left and right to carve, a fast swipe to slide, up to crouch' }));
  const box = el('section', { id: 'rough', ariaLabel: 'The two rides' }), fill = () => box.replaceChildren(told, plot, R.set.part === 'grip' ? seg(PACES, 'pace', 'How fast it plays') : seg(ROADS, 'road', 'Road'), seg(R.set.part === 'gear' ? FAST : R.set.part === 'grip' ? { slides: RIDES.slides, steer: RIDES.steer } : RIDES, 'ride', 'What he does'), pad); let part = R.set.part; fill(); document.body.append(box);
  let finger = null; const at = (e) => { const r = pad.getBoundingClientRect(); return [e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2]; };
  pad.addEventListener('pointerdown', (e) => { if (finger !== null) return; e.preventDefault(); finger = e.pointerId; pad.setPointerCapture(finger); R.down(...at(e)); });
  pad.addEventListener('pointermove', (e) => { if (e.pointerId === finger) R.move(...at(e)); });
  for (const end of ['pointerup', 'pointercancel']) pad.addEventListener(end, (e) => { if (e.pointerId === finger) { finger = null; R.up(); } });
  const middle = () => { box.style.left = innerWidth > 960 && !document.getElementById('left').classList.contains('hide') ? 'calc(50% + 155px)' : ''; }; addEventListener('resize', middle); document.getElementById('togL').addEventListener('click', () => setTimeout(middle));
  const show = () => { if (part !== R.set.part) { part = R.set.part; fill(); } middle(); document.body.classList.toggle('rough', R.active); pad.hidden = R.set.ride !== 'steer'; };

  const n1 = (v) => v.toFixed(1), names = () => (R.set.part !== 'grip' && R.set.against === 'before' ? ['Old ride', 'New ride'] : [PARTS[R.set.part].stock, PARTS[R.set.part].yours]);
  const tighter = () => { const by = R.a.bend > 0.01 && R.b.bend > 0.01 ? Math.round(100 * (R.a.bend / R.b.bend - 1)) : 0; return by ? `turns ${Math.abs(by)} % ${by < 0 ? 'tighter' : 'wider'}` : 'turns alike'; };
  function tell() {
    if (R.set.part === 'grip') gripTold(); else rideTold();
    draw();
  }
  /** How he stands as the wheels hold again, last time. */
  function gripTold() {
    const [a, b] = names(), legs = (q) => (!q.grip ? 'slides first' : `legs ${Math.round(Math.abs(q.grip.tense) * 100)} % ${q.grip.tense < 0 ? 'loose' : 'tense'}`), cm = R.a.grip && R.b.grip ? Math.round((R.a.grip.high - R.b.grip.high) * 100) : null;
    told.replaceChildren(el('div', { className: 'org' }, el('b', { textContent: a }), `${n1(R.a.mph)} mph`, el('i', { textContent: legs(R.a) })), el('div', { className: 'mid' }, el('b', { textContent: 'As the wheels grip' }), cm === null ? 'wait for a slide' : cm ? `${Math.abs(cm)} cm ${cm > 0 ? 'lower' : 'higher'}` : 'just as high'), el('div', { className: 'cyan' }, el('b', { textContent: b }), `${n1(R.b.mph)} mph`, el('i', { textContent: legs(R.b) })));
  }
  function rideTold() {
    const [a, b] = names(), [noun, verb, unit] = MEASURED[R.measured()], more = R.a.value > 0.05 ? Math.round(100 * (R.b.value / R.a.value - 1)) : 0, gap = R.b.body.s.x - R.a.body.s.x;
    told.replaceChildren(el('div', { className: 'org' }, el('b', { textContent: a }), `${n1(R.a.mph)} mph`, el('i', { textContent: `${verb} ${n1(R.a.value)}${unit}` })), el('div', { className: 'mid' }, el('b', { textContent: more > 200 ? `${Math.round(more / 100 + 1)} times the ${noun}` : `${more > 0 ? '+' : more < 0 ? '\u2212' : ''}${Math.abs(more)} % ${noun}` }), R.measured() === 'lean' ? tighter() : Math.abs(gap) < 0.05 ? 'side by side' : `${n1(Math.abs(gap) * 3.281)} ft ${gap > 0 ? 'ahead' : 'behind'}`), el('div', { className: 'cyan' }, el('b', { textContent: b }), `${n1(R.b.mph)} mph`, el('i', { textContent: `${verb} ${n1(R.b.value)}${unit}` })));
  }
  function draw() {
    const k = Math.min(2, devicePixelRatio || 1), W = plot.clientWidth, H = plot.clientHeight; if (!W) return; if (plot.width !== Math.round(W * k) || plot.height !== Math.round(H * k)) { plot.width = Math.round(W * k); plot.height = Math.round(H * k); }
    const c = plot.getContext('2d'), top = Math.max(R.measured() === 'lean' ? 5 : 15, ...R.a.log.map(Math.abs), ...R.b.log.map(Math.abs)); c.setTransform(k, 0, 0, k, 0, 0); c.clearRect(0, 0, W, H); c.strokeStyle = 'rgba(255,255,255,.14)'; c.beginPath(); c.moveTo(0, H / 2); c.lineTo(W, H / 2); c.stroke();
    for (const [q, col] of [[R.a, '#ff9d4d'], [R.b, '#5ef2ff']]) { c.strokeStyle = col; c.lineWidth = 1.5; c.beginPath(); q.log.forEach((v, i) => c.lineTo((i / 239) * W, H / 2 - (v / top) * (H / 2 - 2))); c.stroke(); }
  }

  // @sec: the sliders
  let late = 0; const soon = () => { clearTimeout(late); late = setTimeout(again, 180); };
  function panel(b, redraw) {
    const S = R.set, card = (t, ...kids) => el('div', { className: 'card' }, el('h3', { textContent: t }), ...kids), row = (name, min, max, step, value, unit, on) => { const v = el('span', { className: 'val', textContent: `${value}${unit}` }), i = el('input', { type: 'range', min, max, step, ariaLabel: name }); i.value = value; i.oninput = () => { v.textContent = `${i.value}${unit}`; on(Number(i.value)); soon(); }; put[name] = i; return el('div', { className: 'row' }, el('label', { textContent: name }), i, v); };
    const against = (note) => card('Compare the new ride with', seg({ before: 'The old ride', stock: PARTS[S.part].stock }, 'against', 'Compare with'), el('p', { className: 'note', textContent: note })), shape = () => seg({ none: 'No kick', single: 'Single kick', double: 'Double kick' }, 'shape', 'Board'), rider = () => [row('Your weight', 90, 300, 5, S.lb, 'lb', (v) => { S.lb = v; }), row('Speed', 6, S.part === 'gear' ? 80 : 40, 1, R.mph(), 'mph', (v) => { S.mph = v; })];
    if (S.part === 'gear') { const q = R.build(), kind = shape(); kind.addEventListener('click', () => { S.gear = {}; redraw(); again(); });
      b.append(against('The old ride: the same board as it rides on beta before this change. Wobble: straight and fast, with a small nudge every four seconds. Start board: both on the new ride, so you see what your changes do.'), card('Board', kind, ...rider()),
        ...Object.entries(GEAR).map(([title, list]) => card(title, ...list.map(([k, name, min, max, step, unit, read]) => row(name, min, max, step, read(q), unit, (v) => { S.gear[k] = v; })))), el('button', { className: 'btn', textContent: 'Back to the start board', onclick: () => { S.gear = {}; redraw(); again(); } }),
        card('Good to know', el('p', { className: 'note', textContent: `Simulated, nothing here was measured on a real board. Lean and slide angle: the most in the last four seconds. Every ride starts again after ${SECONDS} seconds, except when you steer.` }))); return; }
    if (S.part === 'grip') { b.append(card('How he braces', row('How deep he sinks', 0, 70, 5, Math.round(S.sink * 100), '%', (v) => { S.sink = v / 100; }), row('How tense his legs get', 0, 100, 5, Math.round(S.legs * 100), '%', (v) => { S.legs = v / 100; })), card('Rider and board, on both sides', shape(), ...rider()),
      card('Good to know', el('p', { className: 'note', textContent: `Orange is the skater as he rode before. The new one feels the slide end, sinks and tenses about 0.15 seconds before the wheels grip, and stands up again after it. The lines show how high his body is. It is easiest to see slowed down. Every ride starts again after ${SECONDS} seconds, except when you steer.` }))); return; }
    const w = R.now(); b.append(
      against('The old ride: the same board as it rode before. Start wheels: both on the new ride, so you see what your wheels do.'),
      card('Your wheels', ...WHEEL.map(([k, name, min, max, step, unit]) => row(name, min, max, step, w[k], unit, (v) => { S.wheels[k] = v; })), el('button', { className: 'btn', textContent: 'Back to the start wheels', onclick: () => { S.wheels = {}; redraw(); again(); } })),
      card('Board, on both sides', shape(), row('Hanger', 105, 190, 5, S.hanger || R.build().front.hanger, 'mm', (v) => { S.hanger = v; }), ...rider()),
      card('Good to know', el('p', { className: 'note', textContent: `Simulated, on bumps whose sizes are assumed. Lumps are drawn twice as high as they are. Shake is how fast the board turns to and fro. Every ride starts again after ${SECONDS} seconds, except when you steer.` })));
  }
  /** The middle of the picture that nothing lies over (px), and how much further back the camera has to stand for it. */
  function free() {
    const left = document.getElementById('left').getBoundingClientRect(), wide = innerWidth > 960 && left.width ? left.right : 0, low = box.getBoundingClientRect().top || innerHeight, top = 66, h = Math.max(120, low - top), w = innerWidth - wide;
    return { x: wide + w / 2, y: top + h / 2, back: Math.max(1, 0.6 * innerHeight / h, (0.9 * innerWidth) / w) };
  }
  return { road, tell, panel, show, free };
}
