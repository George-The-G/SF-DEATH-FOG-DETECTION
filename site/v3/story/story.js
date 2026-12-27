/* The story page: puts the text of content.json and the numbers of facts.json on the page, and tells the 3D model (model.js) what to show while you scroll.
   The page works without the model: then the text, pictures and settings stand on their own. To change what it says, edit content.json, then run tools/build_facts.py. */
import { CHARTS, LEGENDS, clock } from './charts.js';

const $ = (s, r = document) => r.querySelector(s), esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const json = (u, o) => fetch(u, o).then((r) => { if (!r.ok) throw new Error(u + ' ' + r.status); return r.json(); });
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches, query = new URLSearchParams(location.search), wind16 = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
const point = (deg) => wind16[Math.round(deg / 45) % 8];

let page, facts, model = null, steps = [], at = -1, marks = [], ticks = [];
/// Text with its {placeholders} filled in.
const fill = (s) => esc(s).replace(/\{([^{}]+)\}/g, (m, k) => esc(facts.values[k] ?? '?'));

// @sec:page
/// What the full page of a chapter holds, in a few words.
const holds = (c) => [[c.settings, 'setting'], [c.pictures, 'picture'], [c.credits, 'source'], [c.files, 'code file']].filter(([l]) => l?.length).map(([l, n]) => `${l.length} ${n}${l.length > 1 ? 's' : ''}`).join(', ');
/// All chapters as HTML.
function build() {
  const main = $('#steps'), link = (c) => { const [n, u] = facts.credits[c]; return `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(n)}</a>`; };
  main.innerHTML = page.chapters.map((ch) => ch.steps.map((s, i) => {
    const h = s.big ? 'h1' : 'h2', full = ch.settings || ch.files;
    return `<section class="step" id="${ch.id}${i ? '-' + (i + 1) : ''}"><div class="card">${s.big ? '' : `<p class="kick">${esc(ch.name)}${s.part ? ', step ' + esc(s.part) : ''}</p>`}<${h}>${fill(s.title)}</${h}>` +
      (s.text ? `<p>${fill(s.text)}</p>` : '') + (s.list ? `<ul>${s.list.map((l) => `<li>${fill(l)}</li>`).join('')}</ul>` : '') +
      (s.picture ? `<img src="img/${s.picture[0]}.webp" alt="${esc(s.picture[1])}" loading="lazy"><p class="note">${esc(s.picture[1])}</p>` : '') +
      '<div class="slot"></div>' + (s.legend ? LEGENDS[s.legend] : '') + (s.note ? `<p class="note needs3d">${fill(s.note)}</p>` : '') + (s.live ? `<p class="live" data-live="${s.live}" hidden></p>` : '') +
      (s.log ? `<h3>How it grew</h3><dl class="log">${s.log.map(([d, t]) => `<dt>${esc(d)}</dt><dd>${esc(t)}</dd>`).join('')}</dl>` : '') +
      (s.all_credits ? `<ul class="names">${Object.keys(facts.credits).map((c) => `<li>${link(c)}</li>`).join('')}</ul><p class="note" style="margin-top:14px">${esc(page.example)}</p><a class="more" href="../pipeline.html"><span><b>Fog pipeline atlas</b><small>The full technical report</small></span></a>` : '') +
      (!i && ch.credits && !s.big ? `<p class="by">With ${ch.credits.slice(0, 5).map(link).join(', ')}${ch.credits.length > 5 ? ' and more' : ''}</p>` : '') +
      (full && !s.big ? `<button class="more" type="button" data-more="${ch.id}"><span><b>${ch.settings ? 'All about: ' + esc(ch.name.toLowerCase()) : 'What it runs on'}</b><small>${holds(ch)}</small></span></button>` : '') + '</div></section>';
  }).join('')).join('');
  steps = page.chapters.flatMap((ch) => ch.steps.map((s, i) => ({ ...s, ch, el: document.getElementById(ch.id + (i ? '-' + (i + 1) : '')) })));
  $('#rail').innerHTML = page.chapters.map((c) => `<a href="#${c.id}">${esc(c.name)}</a>`).join('');
  main.addEventListener('click', (e) => { const b = e.target.closest('[data-more]'), n = e.target.closest('[data-go]'); if (b) details(b.dataset.more); if (n) document.getElementById(n.dataset.go).scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' }); });
  $('#where').onclick = () => panel('Chapters', `<ul class="go">${page.chapters.map((c) => `<li><a href="#${c.id}">${esc(c.name)}</a></li>`).join('')}</ul>`);
  const p = $('#panel'); p.addEventListener('click', (e) => { if (e.target === p || e.target.closest('.close, .go a')) p.close(); });
}
/// Open the side panel.
function panel(title, html) { const p = $('#panel'); p.innerHTML = `<div class="top"><h2>${esc(title)}</h2><button class="close" type="button">Close</button></div>${html}`; p.showModal(); p.scrollTop = 0; }
/// Settings, pictures, sources and code of one chapter.
function details(id) {
  const c = page.chapters.find((x) => x.id === id), repo = 'https://github.com/George-The-G/SF-DEATH-FOG-DETECTION/blob/v3-dev/', key = (k) => k.split('|')[0];
  panel(c.name, (c.settings ? `<h3>Settings</h3><table>${c.settings.map(([k, unit, t]) => `<tr><td>${esc(t)}<code>${esc(key(k).replace(/^(\w+\.)(?=[A-Z_0-9]+$)|^A\./, ''))}</code></td><td>${esc(facts.values[k])}${unit ? ' ' + esc(unit) : ''}</td></tr>`).join('')}</table>` : '') +
    (c.pictures ? `<h3>Pictures</h3>${c.pictures.map(([f, t]) => `<figure><a href="img/${f}.webp" target="_blank"><img src="img/${f}.webp" alt="${esc(t)}" loading="lazy"></a><figcaption>${esc(t)}</figcaption></figure>`).join('')}` : '') +
    (c.credits ? `<h3>Data and technology</h3><ul>${c.credits.map((k) => { const [n, u, t] = facts.credits[k]; return `<li><a href="${esc(u)}" target="_blank" rel="noopener">${esc(n)}</a> <span>${esc(c.credit_notes?.[k] ?? t)}</span></li>`; }).join('')}</ul>` : '') +
    (c.files ? `<h3>Code</h3><ul>${c.files.map((f) => `<li><a href="${repo}${esc(f)}" target="_blank" rel="noopener"><code>${esc(f)}</code></a></li>`).join('')}</ul>` : ''));
}

// @sec:controls
/// What the reader can move in a step. Each returns { html, on(el), tick() }.
const CONTROLS = {
  hour(s) {
    const which = s.show.fog === 'low' || s.show.streets ? 'low' : 'night', H = model.info[which].hours, low = which === 'low';
    let play = !!s.show.play && !reduced;
    return { html: `<div class="ctl"><output></output><input type="range" min="0" max="${H.length - 1}" step=".02" aria-label="Hour of the night"><small></small></div><button class="play" type="button"></button>`,
      on(el) { const r = $('input', el), b = $('.play', el), set = (v) => { play = v; model.change({ play: v }); b.textContent = v ? 'Pause' : 'Play'; }; set(play); r.oninput = () => { set(false); model.hour = +r.value; }; b.onclick = () => set(!play); },
      tick(el) { const h = model.hour, a = H[Math.round(h)] || H[0]; if (document.activeElement !== $('input', el) || play) $('input', el).value = h; $('output', el).textContent = clock(H, h); $('small', el).textContent = low ? `Air ${a.temp} °C, dew point ${a.dew} °C, city average ${Math.round(a.wet)} of 100` : `Wind ${a.wind} m/s from the ${point(a.dir)}, fog top ${a.top} m, base ${a.base} m`; } };
  },
  vox(s) { return { html: '<div class="two"><button type="button">As surveyed</button><button type="button">As blocks</button></div>', on(el) { const b = el.querySelectorAll('button'), set = (v) => { model.change({ vox: v }); b.forEach((x, i) => x.setAttribute('aria-pressed', i === v)); }; b.forEach((x, i) => { x.onclick = () => set(i); }); set(s.show.vox); } }; },
  dial(s) {
    const D = model.dirs, R = 62, P = (d, r) => [80 + Math.sin(d * Math.PI / 180) * r, 80 - Math.cos(d * Math.PI / 180) * r]; let cur = s.show.dir;
    return { html: `<div class="ctl"><svg width="160" height="160" viewBox="0 0 160 160" class="chart" style="width:160px;margin:0;touch-action:none;cursor:pointer" role="slider" tabindex="0" aria-label="Wind direction" aria-valuemin="0" aria-valuemax="360"><circle cx="80" cy="80" r="${R}" class="ax"/>${D.map((d) => { const [a, b] = P(d, R - 6), [c, e] = P(d, R + 6); return `<path d="M${a} ${b}L${c} ${e}" stroke="#fff" stroke-width="1.5"/>`; }).join('')}<text x="80" y="8" text-anchor="middle">N</text><text x="157" y="85" text-anchor="middle">E</text><text x="80" y="160" text-anchor="middle">S</text><text x="3" y="85" text-anchor="middle">W</text><g class="arm"><path d="M80 ${80 - R + 10}V112M73 100L80 113L87 100" fill="none" stroke="#fff" stroke-width="3"/><circle cx="80" cy="${80 - R}" r="9" fill="#fff"/></g></svg><div><output></output><small style="display:block"></small></div></div>${LEGENDS.speed}`,
      on(el) { const g = $('svg', el), arm = $('.arm', el), set = (deg) => { cur = D.reduce((a, d) => (Math.abs((d - deg + 540) % 360 - 180) < Math.abs((a - deg + 540) % 360 - 180) ? d : a)); arm.setAttribute('transform', `rotate(${cur} 80 80)`); $('output', el).textContent = `${cur}°`; $('small', el).textContent = `Wind from the ${point(cur)}, run ${D.indexOf(cur) + 1} of ${D.length}`; g.setAttribute('aria-valuenow', cur); model.change({ dir: cur }); };
        const from = (e) => { const b = g.getBoundingClientRect(); set((Math.atan2(e.clientX - b.x - b.width / 2, b.y + b.height / 2 - e.clientY) * 180 / Math.PI + 360) % 360); };
        g.onpointerdown = (e) => { g.setPointerCapture(e.pointerId); from(e); }; g.onpointermove = (e) => { if (e.buttons) from(e); };
        g.onkeydown = (e) => { const k = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key]; if (k) { e.preventDefault(); e.stopPropagation(); set(D[(D.indexOf(cur) + k + D.length) % D.length]); } }; set(cur); } };
  },
  band(s) { return slider(s, (b, E) => `${E[b]} to ${E[b + 1]} m`, 'Fog that enters between these heights'); },
  stack(s) { return slider(s, (b, E) => `0 to ${E[b + 1]} m`, 'All layers up to the fog’s top', true); },
  gap() { let v = 2; return { html: '<div class="ctl"><output></output><input type="range" min="0" max="5" step=".1" aria-label="Gap between air and dew point"><small></small></div>', on(el) { const r = $('input', el), set = () => { v = +r.value; const m = v * facts.charts.lcl; model.base(Math.min(m, 600)); $('output', el).textContent = `${v.toFixed(1)} °C gap`; $('small', el).textContent = m < 20 ? 'Fog on the ground' : m > model.top ? `Base ${Math.round(m)} m, higher than this night’s fog top` : `Base ${Math.round(m)} m above the ground`; }; r.value = v; r.oninput = set; set(); } }; }
};
/// Slider over the 11 height layers.
function slider(s, name, label, stack) {
  const E = model.edges;
  return { html: `<div class="ctl"><output></output><input type="range" min="0" max="${E.length - 2}" step="1" aria-label="${label}"><small>${label}</small></div>`,
    on(el) { const r = $('input', el), set = () => { const b = +r.value; model.change({ band: b, stack: !!stack }); $('output', el).textContent = name(b, E); el.dispatchEvent(new CustomEvent('band', { detail: b, bubbles: true })); }; r.value = s.show.band; r.oninput = set; set(); } };
}

// @sec:steps
/// Go to step i: camera, model, labels, chart and control.
function enter(i) {
  if (i === at) return; const s = steps[i], old = steps[at]; at = i;
  steps.forEach((x, k) => x.el.classList.toggle('on', k === i)); $('#rail').querySelectorAll('a').forEach((a, k) => a.classList.toggle('on', page.chapters[k] === s.ch)); $('#where').textContent = `${page.chapters.indexOf(s.ch) + 1} of ${page.chapters.length}: ${s.ch.name}`;
  history.replaceState(null, '', '#' + s.el.id); if (!model) return;
  const parts = [], slot = $('.slot', s.el); ticks = [];
  model.set({ ...s.show }, s.view);
  for (const p of [s.chart && CHARTS[s.chart]({ model, facts, step: s }), s.control && CONTROLS[s.control](s)]) if (p) parts.push(p);
  slot.innerHTML = parts.map((p) => `<div>${p.html}</div>`).join(''); parts.forEach((p, k) => { const el = slot.children[k]; p.on?.(el, slot); if (p.tick) ticks.push(() => p.tick(el)); });
  labels(s); model.room(room()); $('#shade').style.setProperty('--cut', innerHeight - s.el.firstElementChild.offsetHeight - LIFT() - 16 + 'px');
}
/// Names on the model for this step.
function labels(s) {
  const box = $('#marks'), P = facts.places; box.innerHTML = ''; marks = [];
  const put = (name, at_, cls = '') => { const el = document.createElement('div'); el.className = 'mark ' + cls; el.innerHTML = `<span>${esc(name)}</span>`; box.append(el); marks.push({ el, name, at: at_, w: 0 }); return el; };
  for (const m of s.marks || []) { const [x, z, h, n] = P[m]; put(n, () => [x, z, Math.max(h, 0)]); }
  if (s.show.pins) for (const p of [...facts.stations].sort((a, b) => b.anchor - a.anchor || b.buoy - a.buoy)) put(p.name.replace(/ \(.*\)/, ''), () => [p.at[0], p.at[1], p.h + 420], 'dot');
  if (s.show.top) { const el = put('', () => [8.55, 8.11, model.top], 'side'); ticks.push(() => { el.firstChild.textContent = `Top ${Math.round(model.top)} m`; }); }
  if (s.show.base) { const el = put('', () => [8.55, 8.11, model.floor], 'side'); ticks.push(() => { el.firstChild.textContent = `Base ${Math.round(model.floor)} m`; }); }
  if (s.show.cell) { const { at: c, s: r } = model.cell(); put('One cell of air', () => [c[0], c[2], (c[1] + r) / model.Y], ''); }
  marks.forEach((m) => { m.w = m.el.firstChild.offsetWidth || 90; });
}
let busy = 0;
/// Every frame: labels follow the model; one that would cover another or the text steps aside.
function place() {
  const taken = [], c = steps[at]?.el.firstElementChild.getBoundingClientRect(); if (c) taken.push([c.left - 6, c.top - 6, c.right + 6, c.bottom + 6]);
  for (const m of marks) {
    const [x, z, h] = m.at(), p = model.project(x, z, h), side = m.el.classList.contains('side'), dot = m.el.classList.contains('dot'), y = side ? p.y - 10 : p.y - (dot ? 28 : 54), l = side ? p.x + 8 : p.x - m.w / 2, r = [l - 5, y, l + m.w + 5, side ? p.y + 10 : p.y];
    const ok = p.on && r[0] > 4 && r[2] < innerWidth - (innerWidth > 1080 ? 120 : 4) && r[1] > 40 && r[3] < innerHeight && !taken.some((t) => r[0] < t[2] && r[2] > t[0] && r[1] < t[3] && r[3] > t[1]);
    m.el.classList.toggle('on', ok); if (ok) taken.push(r); m.el.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)`;
  }
  if ((busy = (busy + 1) % 3) === 0) for (const t of ticks) t();
}
/// The step whose middle is nearest to the middle of the window.
function follow() { let best = 0, d = 1e9; steps.forEach((s, i) => { const r = s.el.getBoundingClientRect(), k = Math.abs((r.top + r.bottom) / 2 - innerHeight / 2); if (k < d) { d = k; best = i; } }); enter(best); }
/// How far the text stands above the bottom of a phone screen (story.css --lift).
const LIFT = () => innerHeight * .09;
/// The part of the window the model may use. On a phone that is what the text of this step leaves free.
const room = () => (innerWidth <= 720 ? { x: 0, y: 40, w: innerWidth, h: Math.max(innerHeight * .34, innerHeight - 56 - LIFT() - (steps[at]?.el.firstElementChild.offsetHeight || innerHeight * .5)) } : { x: 420, y: 40, w: innerWidth - 420 - (innerWidth > 1080 ? 90 : 0), h: innerHeight - 60 });

// @sec:live
/// One line from the newest run of the public map, read here in the browser. Without it the line stays hidden.
async function live() {
  const B = '../live/', no = { cache: 'no-cache' }, say = (k, t) => document.querySelectorAll(`[data-live="${k}"]`).forEach((e) => { e.textContent = t; e.hidden = false; }), at_ = (iso) => new Date(iso).toLocaleTimeString('en-US', { timeZone: 'America/Los_Angeles', hour: 'numeric', minute: '2-digit' });
  json(B + 'status.json', no).then((s) => { if (Date.now() - new Date(s.generated_iso) > 864e5) return; say('run', `Latest real run: ${at_(s.generated_iso)} in San Francisco, finished in ${Math.round(s.run_seconds)} seconds.`); const n = Object.keys(s.stations?.newest || {}).length; if (n) say('stations', `At ${at_(s.generated_iso)}, ${n} stations had reported.`); }).catch(() => {});
  json(B + 'cloud_score.json', no).then((c) => { if (c.headline?.match_pct_24h != null) say('score', `Last 24 hours: the model’s fog and the satellite agree ${c.headline.match_pct_24h}% of the time. The model is corrected with that satellite, so this shows consistency, not forecast skill.`); }).catch(() => {});
  json(B + 'weather.json', no).then((w) => { const now = Date.now(), i = w.t.findIndex((t, k) => new Date(t) <= now && (!w.t[k + 1] || new Date(w.t[k + 1]) > now)); if (i >= 0) say('weather', `Right now: ${Math.round(w.temp_c[i])} °C, dew point ${Math.round(w.dewpoint_c[i])} °C, wind ${w.wind_ms[i].toFixed(1)} m/s from the ${point(w.wind_dir[i])}.`); }).catch(() => {});
}

// @sec:start
/// "How it grew" goes on by itself: the fog lines of the patch notes (../notes.json) follow the ones written here.
async function grown() {
  try {
    const log = page.chapters.flatMap((c) => c.steps).find((s) => s.log).log;
    for (const n of (await json('../notes.json', { cache: 'no-cache' })).notes.slice().reverse()) if (n.fog) log.push([new Date(n.date + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }), n.fog]);
  } catch (e) { /* the written log stands on its own */ }
}
/// Go n steps on.
const go = (n) => steps[Math.min(steps.length - 1, Math.max(0, at + n))].el.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' });
/// One turn of the wheel, or one swipe on a trackpad with its long tail, is one step. A step taller than the window scrolls to its end first.
function wheel(main) {
  let went = 0, seen = 0, size = 0;
  main.addEventListener('wheel', (e) => {
    if (e.ctrlKey) { e.preventDefault(); model?.zoom(Math.exp(e.deltaY * .004)); return; }
    const r = steps[at].el.getBoundingClientRect(), d = Math.sign(e.deltaY), now = performance.now(), quiet = now - seen > 140, a = Math.abs(e.deltaY);
    if (!d || document.body.classList.contains('plain') || (d > 0 ? r.bottom > innerHeight + 2 && r.top <= 2 : r.top < -2 && r.bottom >= innerHeight - 2)) return;
    e.preventDefault(); const fresh = quiet || (now - went > 700 && a >= size); seen = now; size = a; if (fresh && now - went > 350) { went = now; go(d); }
  }, { passive: false });
}
/// Drag to turn, pinch to zoom.
function hands(cv) {
  const P = new Map(); let gap = 0;
  cv.addEventListener('pointerdown', (e) => { if (e.target.closest('.card') || !model) return; P.set(e.pointerId, [e.clientX, e.clientY]); cv.setPointerCapture(e.pointerId); gap = 0; });
  cv.addEventListener('pointermove', (e) => { const o = P.get(e.pointerId); if (!o) return; if (P.size === 1) model.turn((o[0] - e.clientX) * .3, e.pointerType === 'mouse' ? (e.clientY - o[1]) * .2 : 0); P.set(e.pointerId, [e.clientX, e.clientY]); if (P.size === 2) { const [a, b] = [...P.values()], g = Math.hypot(a[0] - b[0], a[1] - b[1]); if (gap) model.zoom(gap / g); gap = g; } });
  for (const n of ['pointerup', 'pointercancel']) cv.addEventListener(n, (e) => { P.delete(e.pointerId); gap = 0; });
}
/// No model: say so once and let the text stand on its own.
function plain(why) { console.warn('story: no 3D model:', why); model = null; document.body.classList.add('plain'); document.querySelectorAll('.slot').forEach((s) => { s.innerHTML = ''; }); const m = $('#steps .card'), p = document.createElement('p'); p.className = 'note'; p.textContent = 'The 3D model could not start on this device. The text and pictures below work without it.'; m.append(p); }

try {
  [page, facts] = await Promise.all([json('content.json'), json('facts.json')]);
  await grown(); build(); live();
  const msg = document.createElement('div'); msg.id = 'msg'; msg.textContent = 'Loading the city'; document.body.append(msg);
  try {
    if (query.has('no3d')) throw new Error('switched off in the address');
    const { createModel } = await import('./model.js');
    model = await createModel($('#gl'), { facts, reduced, small: innerWidth <= 720 || query.has('small'), onFrame: place });
    model.resize(room()); $('#gl').addEventListener('modellost', () => plain('graphics memory lost')); hands($('#steps')); if (query.has('test')) window.story = { model, enter, steps }; else model.start();
  } catch (e) { plain(e.message); }
  msg.remove(); if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView({ behavior: 'auto' }); follow();
  let wait = 0; const main = $('#steps'); main.tabIndex = -1; main.focus({ preventScroll: true }); wheel(main); main.addEventListener('scroll', () => { if (!wait) wait = requestAnimationFrame(() => { wait = 0; follow(); }); }, { passive: true });
  let wide = innerWidth, high = innerHeight; addEventListener('resize', () => { if (innerWidth === wide && Math.abs(innerHeight - high) < 120) return; wide = innerWidth; high = innerHeight; model?.resize(room()); }); // a phone's address bar comes and goes: not a new size
  addEventListener('keydown', (e) => { const k = { ArrowRight: 1, ArrowDown: 1, PageDown: 1, ArrowLeft: -1, ArrowUp: -1, PageUp: -1 }[e.key]; if (k && !document.body.classList.contains('plain') && !e.target.closest('input, [role=slider], dialog')) { const r = steps[at].el.getBoundingClientRect(); if (e.key.length > 9 || (k > 0 ? r.bottom <= innerHeight + 2 : r.top >= -2)) { e.preventDefault(); go(k); } } });
} catch (e) {
  console.error(e); $('#steps').innerHTML = '<section class="step on"><div class="card"><h2>This page could not load</h2><p>The same information is in the <a href="../pipeline.html">Fog pipeline atlas</a>.</p></div></section>';
}
