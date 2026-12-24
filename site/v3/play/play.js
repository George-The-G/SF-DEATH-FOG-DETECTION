/* Playgrounds: the real app with a panel on top, to compare ways of doing one thing and pick one. ?beta=1&play=<name> loads this file and play/<name>.js; without play= neither is loaded.
   This part knows nothing about clouds or buildings. play/<name>.js has a default export (host) => playground, or a promise of one:
     title, intro, param     param = the name in the address that picks a technique without the playground (?clouds=, ?city=)
     list                    the techniques, or a function or promise that gives them: { id, name, where, how, good, bad, controls, presets: { phone, strong }, reload }
                             reload: true = the app has to start again with it; camera, hour and choice are kept
     start { A, B }, both    both: true = the two sides can be drawn in one picture; otherwise only one at a time (tap to flip)
     views [{ id, name, p, t }]   camera and the point it looks at, scene metres
     use(id, side)           may return a promise; nothing is flipped or measured before it is done
     id(side) set(side, values) values(side) show('A' | 'B' | 'both', cut 0..1), which may return a promise
                             the base adds restart(change): the app starts again with the same camera, hour and choice, and these words in its address
     optional: updates(side) = pictures drawn since the last call, measure(side) = rows [label, value], waiting(side), options [{ label, hint, get, set }], extra(element)
   Published as a private page by tools/play/build.mjs. */
const GROUNDS = { clouds: () => import('./clouds.js'), world: () => import('./world.js') }; // plain quoted paths, so that a release gives them their version (live_ci/stamp_version.py)
const LAST = 'deathfog.play';
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const SPEEDS = [['Pause', -1], ['Real time', 0], ['1 min/s', 1], ['10 min/s', 2]];

const CSS = `
#playp{position:fixed;left:var(--ui-edge);top:calc(var(--ui-edge) + env(safe-area-inset-top));z-index:90;width:320px;max-width:calc(100vw - 2*var(--ui-edge));max-height:calc(100dvh - 190px);display:flex;flex-direction:column;
  background:var(--ui-panel);color:var(--ui-ink);font:400 var(--ui-t2)/1.35 var(--ui-font);border-radius:var(--ui-round)}
#playp *{box-sizing:border-box}
#playp .bar{display:flex;align-items:center;gap:8px;padding:4px 4px 4px 12px}
#playp .bar b{flex:1;font-weight:600;font-size:var(--ui-t3)}
#playp .body{overflow:auto;padding:0 12px 12px;overscroll-behavior:contain}
#playp.shut .body{display:none}
#playp button,#playp select{font:inherit;color:inherit;background:none;border:0;box-shadow:var(--ui-ring);border-radius:var(--ui-round);min-height:36px;padding:4px 10px;cursor:pointer}
#playp select{width:100%;background:rgb(var(--ui-deep))}
#playp button.on{box-shadow:var(--ui-ring-on);font-weight:600}
#playp button:focus-visible,#playp select:focus-visible,#playp input:focus-visible{outline:2px solid var(--ui-warn);outline-offset:1px}
#playp .bar button{min-height:var(--ui-tap);box-shadow:none}
#playp h3{font:600 var(--ui-t2)/1.3 var(--ui-font);margin:14px 0 6px}
#playp p{margin:4px 0;color:var(--ui-soft)}
#playp .chips{display:flex;flex-wrap:wrap;gap:6px}
#playp .seg{display:grid;grid-auto-flow:column;grid-auto-columns:1fr;gap:6px}
#playp .row{display:grid;grid-template-columns:1fr 110px 38px;gap:8px;align-items:center;min-height:36px}
#playp .row.two{grid-template-columns:1fr 148px}
#playp .row input[type=range]{width:100%;margin:0}
#playp .row input[type=checkbox]{width:22px;height:22px;justify-self:end;margin:0}
#playp .row span:last-child{text-align:right;font-variant-numeric:tabular-nums}
#playp .hint{font-size:var(--ui-t1);color:var(--ui-soft)}
#playp table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}
#playp td{padding:3px 0;vertical-align:top}#playp td+td{text-align:right;padding-left:8px}
#playp .pick{display:grid;grid-template-columns:22px 1fr;gap:6px;align-items:center;margin:6px 0}
#playp dl{margin:4px 0}#playp dt{font-weight:600;margin-top:6px}#playp dd{margin:0;color:var(--ui-soft)}
#playcut{position:fixed;top:0;bottom:0;width:44px;margin-left:-22px;z-index:60;cursor:ew-resize;touch-action:none;display:none}
#playcut::before{content:'';position:absolute;left:21px;top:0;bottom:0;width:2px;background:#fff;box-shadow:0 0 4px rgba(var(--ui-deep),.8)}
#playcut::after{content:'◂ ▸';position:absolute;left:0;top:50%;width:44px;height:32px;margin-top:-16px;display:grid;place-items:center;background:var(--ui-panel);color:#fff;font:600 13px/1 var(--ui-font);border-radius:var(--ui-round)}
.playname{position:fixed;z-index:59;top:50%;margin-top:26px;color:#fff;font:600 var(--ui-t2)/1.2 var(--ui-font);text-shadow:var(--ui-halo);pointer-events:none;display:none;white-space:nowrap}
#playflip{position:fixed;z-index:89;left:var(--ui-edge);top:calc(var(--ui-edge) + 56px + env(safe-area-inset-top));max-width:calc(100vw - 2*var(--ui-edge));min-height:var(--ui-tap);padding:6px 16px;border:0;border-radius:var(--ui-round);background:var(--ui-panel);color:#fff;font:600 var(--ui-t2)/1.2 var(--ui-font);cursor:pointer;display:none}
#playp:not(.shut)~#playflip{visibility:hidden}
body.playing-ground #top{visibility:hidden}
body.playing-ground #fogbtn,body.playing-ground #foglab{display:none!important}
@media (max-width:700px){#playp{width:auto;right:var(--ui-edge);max-height:62dvh}}`;

export async function start(name, host) {
  if (!GROUNDS[name]) throw new Error('no such playground');
  const G = await (await GROUNDS[name]()).default(host), list = await (typeof G.list === 'function' ? G.list() : G.list);
  const by = (id) => list.find((x) => x.id === id), q = host.q, wide = innerWidth > 900 && !host.isTouch;
  let chose = false, mode = q.get('side') || (G.both && wide ? 'both' : 'A'), cut = .5, edit = 'A', busy = '', rows = null, speed = -1;
  const pick = { A: by(q.get('a')) ? q.get('a') : G.start.A, B: by(q.get('b')) ? q.get('b') : G.start.B }, level = host.isTouch ? 'phone' : 'strong';

  document.head.append(el('style', { textContent: CSS })); document.body.classList.add('playing-ground');
  const panel = el('section', { id: 'playp', className: wide ? '' : 'shut' }), body = el('div', { className: 'body' }), rate = el('span', { className: 'hint' }), fold = el('button', { type: 'button' });
  panel.setAttribute('aria-label', G.title); panel.append(el('div', { className: 'bar' }, el('b', { textContent: G.title }), rate, fold), body);
  const line = el('div', { id: 'playcut' }), nameA = el('div', { className: 'playname' }), nameB = el('div', { className: 'playname' }), flip = el('button', { id: 'playflip', type: 'button' });
  document.body.append(panel, line, nameA, nameB, flip);
  fold.onclick = () => { panel.classList.toggle('shut'); foldName(); }; const foldName = () => { const s = panel.classList.contains('shut'); fold.textContent = s ? 'Open' : 'Close'; fold.setAttribute('aria-expanded', String(!s)); }; foldName();

  /* the same page again with the camera, the hour and the choice in the address; a published page has no address of its own, so there it goes through the tab's storage (tools/play/build.mjs) */
  function address(change) {
    const p = new URLSearchParams(window.__playq || location.search), c = host.camera.position, t = host.controls.target;
    p.set('a', pick.A); p.set('b', pick.B); p.set('side', mode); p.set('at', host.hour.toFixed(3)); p.set('cam', [c.x, c.y, c.z, t.x, t.y, t.z].map((v) => v.toFixed(1)).join()); for (const [k, v] of Object.entries(change || {})) p.set(k, v);
    return p.toString();
  }
  const keep = (s) => { try { sessionStorage.setItem(LAST, s); } catch (e) { /* storage blocked: it opens at the start again */ } };
  function reload(change) { const s = address(change); if (window.__playq) { keep(s); left = true; location.reload(); } else location.search = s; }
  G.restart = reload;
  let left = false;  if (window.__playq) addEventListener('pagehide', () => { if (!left && window.__ready) keep(address()); }); // a new version of the page reloads it: back to the same spot
  let failed = '';
  async function swap(id, side) { // a technique that cannot be loaded leaves the side as it was
    try { await G.use(id, side); failed = ''; } catch (e) { console.warn('technique unavailable', id, e); failed = by(id).name; pick[side] = G.id(side) || G.id('A'); if (!G.id(side)) await G.use(pick[side], side); }
  }
  async function use(id, side) {
    pick[side] = id; let e = by(id); rows = null;
    if (e.reload) { reload({ [G.param]: id }); return; }
    busy = side; draw(); await swap(id, side); e = by(pick[side]); if (e.presets && e.presets[level]) G.set(side, e.presets[level]); busy = ''; place(); draw(); host.invalidate(4);
  }
  function setMode(m) {
    mode = m; if (m !== 'both') edit = m; rows = null; const p = G.show(m, cut); if (!p || !p.then) { place(); draw(); return; }
    let done = false; const end = (e) => { done = true; if (e) console.warn('playground:', e); if (busy === m) busy = ''; place(); draw(); }; p.then(() => end(), end); setTimeout(() => { if (!done) { busy = m; place(); draw(); } }, 60); place(); // at once when it is there already
  }
  function place() {
    const both = mode === 'both', x = innerWidth * cut; line.style.display = both ? 'block' : 'none'; line.style.left = `${x}px`; const names = by(pick.A).name + ' ', nb = by(pick.B).name;
    nameA.style.display = nameB.style.display = both ? 'block' : 'none'; nameA.textContent = names; nameB.textContent = nb; nameA.style.right = `${innerWidth - x + 12}px`; nameB.style.left = `${x + 12}px`;
    flip.style.display = both ? 'none' : 'block'; flip.textContent = both ? '' : busy ? `Loading ${by(pick[mode]).name}…` : `${by(pick[mode]).name}  ⇄  ${by(pick[mode === 'A' ? 'B' : 'A']).name}`; if (!both) flip.setAttribute('aria-label', `Showing ${by(pick[mode]).name}. Tap to flip.`);
  }
  flip.onclick = () => { if (!busy) setMode(mode === 'A' ? 'B' : 'A'); };
  line.onpointerdown = (e) => { line.setPointerCapture(e.pointerId); line.onpointermove = (m) => { cut = Math.min(.95, Math.max(.05, m.clientX / innerWidth)); G.show(mode, cut); place(); }; };
  line.onpointerup = line.onpointercancel = () => { line.onpointermove = null; };
  addEventListener('resize', place);

  const chip = (text, on, fn, off) => { const b = el('button', { type: 'button', textContent: text, onclick: fn, disabled: !!off }); b.classList.toggle('on', !!on); b.setAttribute('aria-pressed', String(!!on)); return b; };
  function control([key, label, kind, a, b, step, hint], side) {
    const v = G.values(side)[key], put = (x) => { G.set(side, { [key]: x }); host.invalidate(4); }, wrap = el('label', { className: 'row' + (kind === 'range' ? '' : ' two') }, el('span', { textContent: label }));
    if (kind === 'range') { const out = el('span'), i = el('input', { type: 'range', min: a, max: b, step, value: v }), say = () => { out.textContent = step >= 1 ? i.value : (+i.value).toFixed(2); }; i.oninput = () => { say(); put(+i.value); }; say(); wrap.append(i, out); }
    else if (kind === 'check') { const i = el('input', { type: 'checkbox', checked: !!v }); i.onchange = () => put(i.checked ? 1 : 0); wrap.append(i); }
    else { const i = el('select'); for (const [val, text] of a) i.append(el('option', { value: String(val), textContent: text, selected: String(val) === String(v) })); i.onchange = () => { const o = a.find(([val]) => String(val) === i.value); put(o[0]); }; wrap.append(i); }
    return hint ? [wrap, el('div', { className: 'hint', textContent: hint })] : [wrap];
  }
  function draw() {
    const down = body.scrollTop, e = by(pick[edit]), out = [el('p', { textContent: G.intro })];
    for (const side of ['A', 'B']) {
      const s = el('select'); s.setAttribute('aria-label', `Side ${side}`); for (const x of list) s.append(el('option', { value: x.id, textContent: x.name, selected: x.id === pick[side] })); s.onchange = () => use(s.value, side); s.disabled = !!busy;
      out.push(el('div', { className: 'pick' }, el('b', { textContent: side }), s));
    }
    out.push(el('div', { className: 'seg' }, chip('Only A', mode === 'A', () => setMode('A'), busy), ...(G.both ? [chip('Side by side', mode === 'both', () => setMode('both'), busy)] : []), chip('Only B', mode === 'B', () => setMode('B'), busy)));
    if (failed) out.push(el('p', { textContent: `${failed} did not load, so this side stayed as it was.` }));
    if (busy) out.push(el('p', { textContent: `Loading ${by(pick[busy]).name}…` }));
    out.push(el('h3', { textContent: 'View' }), el('div', { className: 'chips' }, ...G.views.map((v) => chip(v.name, false, () => { chose = true; host.fly(v.p, v.t, 1400); }))));
    out.push(el('h3', { textContent: 'Clock' }), el('div', { className: 'chips' }, ...SPEEDS.map(([n, i]) => chip(n, speed === i, () => { speed = i; if (i < 0) host.setPlaying(false); else { host.setSpeed(i); host.setPlaying(true); } draw(); }))));
    for (const o of G.options || []) { const i = el('input', { type: 'checkbox', checked: o.get() }); i.onchange = () => o.set(i.checked); out.push(el('label', { className: 'row two' }, el('span', { textContent: o.label }), i), el('div', { className: 'hint', textContent: o.hint })); }
    out.push(el('h3', { textContent: 'About and settings' }), el('div', { className: 'seg' }, ...['A', 'B'].map((s) => chip(`${s}: ${by(pick[s]).name}`, edit === s, () => { edit = s; rows = null; draw(); }))));
    out.push(el('dl', {}, ...[['How it works', e.how], ['Good at', e.good], ['Weak at', e.bad], ['Where it is used', e.where]].filter(([, t]) => t).flatMap(([t, d]) => [el('dt', { textContent: t }), el('dd', { textContent: d })])));
    if (e.presets) out.push(el('h3', { textContent: 'Set up for' }), el('div', { className: 'seg' }, ...[['phone', 'Phone'], ['strong', 'Strong computer']].map(([k, n]) => chip(n, G.values(edit).tier === e.presets[k].tier, () => { G.set(edit, e.presets[k]); host.invalidate(4); draw(); }, busy))));
    if (!busy) for (const c of e.controls || []) { if (c.length === 1) out.push(el('h3', { textContent: c[0] })); else out.push(...control(c, edit)); }
    if (G.measure) {
      const b = chip('Measure on this device', false, async () => { b.textContent = 'Measuring…'; await new Promise((r) => setTimeout(r, 60)); rows = await G.measure(edit); draw(); }, busy);
      out.push(el('h3', { textContent: 'Cost' }), b); if (rows) out.push(el('table', {}, ...rows.map((r) => el('tr', {}, ...r.map((t) => el('td', { textContent: t }))))));
    }
    if (G.extra) { const x = el('div'); G.extra(x); out.push(x); }
    body.replaceChildren(...out); body.scrollTop = down;
  }

  /* frames of the page each second, and how many of them had newly drawn clouds */
  let n = 0, t0 = performance.now(), r0 = 0; const render = host.renderer;
  setInterval(() => {
    const now = performance.now(), s = (now - t0) / 1000, f = render.info.render.frame; t0 = now; const fps = n / s, k = mode === 'B' ? 'B' : 'A'; n = 0; r0 = f;
    const up = G.updates ? { A: G.updates('A') / s, B: G.updates('B') / s } : null;
    rate.textContent = `${Math.round(fps)} fps` + (up ? `, clouds ${mode === 'both' ? `${Math.round(up.A)} | ${Math.round(up.B)}` : Math.round(up[k])}/s` : '');
  }, 1000);
  (function tick() { n++; requestAnimationFrame(tick); })();

  (async function begin() { // once the app has its data
    while (!window.__ready) await new Promise((r) => setTimeout(r, 200));
    for (let k = 0; k < 60 && !window.__liveFull; k++) await new Promise((r) => setTimeout(r, 250)); // the later days of the weather
    if (q.get('at')) host.hour = +q.get('at'); if (chose) return; // a view was picked while the weather was still coming
    const c = (q.get('cam') || '').split(',').map(Number), v = G.views[0]; if (c.length === 6 && c.every(Number.isFinite)) host.fly(c.slice(0, 3), c.slice(3), 1); else host.fly(v.p, v.t, 1);
    host.setPlaying(false);
  })();
  for (const side of ['A', 'B']) if (G.id(side) !== pick[side] && !by(pick[side]).reload) { await swap(pick[side], side); } // before the app loads its data: nothing to wait for
  for (const side of ['A', 'B']) { const e = by(pick[side]); if (e.presets && !e.reload) G.set(side, e.presets[level]); }
  setMode(mode);
}
