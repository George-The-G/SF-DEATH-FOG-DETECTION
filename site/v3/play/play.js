/* Playgrounds: the real app with a panel on top, to compare ways of doing one thing and pick one. ?beta=1&play=<name> loads this file and play/<name>.js; without play= neither is loaded. Over a level play/level.js does the same, and 'world' is play/road.js there.
   This part knows nothing about clouds or buildings. play/<name>.js has a default export (host) => playground, or a promise of one:
     title, intro, param     param = the name in the address that picks a technique without the playground (?clouds=, ?city=)
     list                    the techniques, or a function or promise that gives them: { id, name, where, how, good, bad, controls, presets: { phone, strong }, reload }
                             reload: true = the app has to start again with it; camera, hour and choice are kept
     start { A, B }, both    both: true = show('both', cut) draws the two sides in one picture, A left of the line; it may turn true later. Otherwise only one at a time (tap to flip)
                             A wide screen has a panel for each side, a phone one panel for the side you choose.
     views [{ id, name, p, t }]   camera and the point it looks at, scene metres
     use(id, side)           may return a promise; nothing is flipped or measured before it is done
     id(side) set(side, values) values(side) show('A' | 'B' | 'both', cut 0..1), which may return a promise
                             the base adds restart(change): the app starts again with the same camera, hour and choice, and these words in its address
     optional: clock: false = no clock to set, updates(side) = pictures drawn since the last call, measure(side) = rows [label, value], waiting(side), options [{ label, hint, get, set }] for both sides, extra(element, side)
                             extra(element, side) adds to the panel of side 'A' or 'B', or, with side undefined, to the one panel a phone has. One that takes no side is shown once.
   play/notes.json, when it is there, brings the explanations and results from the research journal (tools/play/journal.mjs), instead of texts in the list: { <name>: { <technique id>: { name, how, good, bad, where, score, looks, decision, file } } }.
   Published as a private page by tools/play/build.mjs. */
const GROUNDS = { clouds: () => import('./clouds.js'), world: (host) => (host.level ? import('./road.js') : import('./world.js')) }; // plain quoted paths, so that a release gives them their version (live_ci/stamp_version.py)
const LAST = 'deathfog.play', WIDE = 1000 /* px: room for two panels */, JOURNAL = 'https://github.com/George-The-G/SF-DEATH-FOG-DETECTION/blob/claude/project-thread-3tee9c/';
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const SPEEDS = [['Pause', -1], ['Real time', 0], ['1 min/s', 1], ['10 min/s', 2]];

const CSS = `
.playpan{position:fixed;left:var(--ui-edge);top:calc(var(--ui-edge) + env(safe-area-inset-top));z-index:90;width:320px;max-width:calc(100vw - 2*var(--ui-edge));max-height:calc(100dvh - 190px);display:flex;flex-direction:column;
  background:var(--ui-panel);color:var(--ui-ink);font:400 var(--ui-t2)/1.35 var(--ui-font);border-radius:var(--ui-round)}
.playpan *{box-sizing:border-box}
.playpan .bar{display:flex;align-items:center;gap:8px;padding:4px 4px 4px 12px}
.playpan .bar b{flex:1;font-weight:600;font-size:var(--ui-t3)}
.playpan .body{overflow:auto;padding:0 12px 12px;overscroll-behavior:contain}
#playp.shut .body{display:none}
.playpan button,.playpan select{font:inherit;color:inherit;background:none;border:0;box-shadow:var(--ui-ring);border-radius:var(--ui-round);min-height:36px;padding:4px 10px;cursor:pointer}
.playpan select{width:100%;background:rgb(var(--ui-deep))}
.playpan button.on{box-shadow:var(--ui-ring-on);font-weight:600}
.playpan button:focus-visible,.playpan select:focus-visible,.playpan input:focus-visible{outline:2px solid var(--ui-warn);outline-offset:1px}
.playpan .bar button{min-height:var(--ui-tap);box-shadow:none}
.playpan h3{font:600 var(--ui-t2)/1.3 var(--ui-font);margin:14px 0 6px}
.playpan p{margin:4px 0;color:var(--ui-soft)}
.playpan .chips{display:flex;flex-wrap:wrap;gap:6px}
.playpan .seg{display:grid;grid-auto-flow:column;grid-auto-columns:1fr;gap:6px}
.playpan .row{display:grid;grid-template-columns:1fr 110px 38px;gap:8px;align-items:center;min-height:36px}
.playpan .row.two{grid-template-columns:1fr 148px}
.playpan .row input[type=range]{width:100%;margin:0}
.playpan .row input[type=checkbox]{width:22px;height:22px;justify-self:end;margin:0}
.playpan .row span:last-child{text-align:right;font-variant-numeric:tabular-nums}
.playpan .hint{font-size:var(--ui-t1);color:var(--ui-soft)}
.playpan table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}
.playpan td{padding:3px 0;vertical-align:top}.playpan td+td{text-align:right;padding-left:8px}
.playpan .pick{display:grid;grid-template-columns:22px 1fr;gap:6px;align-items:center;margin:6px 0}
.playpan dl{margin:4px 0}.playpan dt{font-weight:600;margin-top:6px}.playpan dd{margin:0;color:var(--ui-soft)}
#playcut{position:fixed;top:0;bottom:0;width:44px;margin-left:-22px;z-index:60;cursor:ew-resize;touch-action:none;display:none}
#playcut::before{content:'';position:absolute;left:21px;top:0;bottom:0;width:2px;background:#fff;box-shadow:0 0 4px rgba(var(--ui-deep),.8)}
#playcut::after{content:'◂ ▸';position:absolute;left:0;top:50%;width:44px;height:32px;margin-top:-16px;display:grid;place-items:center;background:var(--ui-panel);color:#fff;font:600 13px/1 var(--ui-font);border-radius:var(--ui-round)}
.playname{position:fixed;z-index:59;top:50%;margin-top:26px;color:#fff;font:600 var(--ui-t2)/1.2 var(--ui-font);text-shadow:var(--ui-halo);pointer-events:none;display:none;white-space:nowrap}
#playflip{position:fixed;z-index:89;left:var(--ui-edge);top:calc(var(--ui-edge) + 56px + env(safe-area-inset-top));max-width:calc(100vw - 2*var(--ui-edge));min-height:var(--ui-tap);padding:6px 16px;border:0;border-radius:var(--ui-round);background:var(--ui-panel);color:#fff;font:600 var(--ui-t2)/1.2 var(--ui-font);cursor:pointer;display:none}
#playp:not(.shut)~#playflip{visibility:hidden}
body.playing-ground #top{visibility:hidden}
body.playing-ground #fogbtn,body.playing-ground #foglab{display:none!important}
@media (max-width:700px){#playp{width:auto;right:var(--ui-edge);max-height:62dvh}}
.playpan a{color:inherit}
body:not(.play-wide) .playside,body.play-hide .playside{display:none}
body.play-wide #playB{left:auto;right:var(--ui-edge)}
body.play-wide .playside{padding-top:8px}
body.play-wide #playp{left:0;right:0;margin:0 auto;width:min(560px,calc(100vw - 2*(320px + 2*var(--ui-edge))))}
body.play-wide #playp .body{display:flex;flex-wrap:wrap;gap:8px;overflow:visible}
body.play-wide.play-hide #playp .body{display:none}
body.play-wide #playp .body>*{flex:1 1 150px;margin:0}
body.play-wide #playp .body>.seg{flex-basis:100%}
body.play-wide #playp .body>label.row{grid-template-columns:1fr 24px;min-height:24px}
#playp>#playflip{position:static;visibility:visible;margin:0 12px 12px;max-width:none}
body.play-wide:not(.play-hide) #rail{right:calc(320px + 2*var(--ui-edge))}
@media (min-width:1400px){body.play-wide .playside{max-height:calc(100dvh - 2*var(--ui-edge))}}`;

/// ground: the playground itself, (host) => playground, for one that is a page of its own (stage.js) and not in GROUNDS.
export async function start(name, host, ground = null) {
  if (!ground && !GROUNDS[name]) throw new Error('no such playground');
  const G = await (ground || (await GROUNDS[name](host)).default)(host), list = await (typeof G.list === 'function' ? G.list() : G.list);
  const by = (id) => list.find((x) => x.id === id), q = host.q, one = list.length === 1; // one: nothing to compare yet, so no choosers
  let wide = innerWidth >= WIDE;
  let chose = false, mode = ['A', 'B', G.both && 'both'].find((m) => m && m === q.get('side')) || (G.both && wide && !host.isTouch ? 'both' : 'A'), cut = .5, edit = 'A', busy = '', speed = -1; const rows = {}, failed = {};
  const pick = { A: by(q.get('a')) ? q.get('a') : G.start.A, B: by(q.get('b')) ? q.get('b') : G.start.B }, level = host.isTouch ? 'phone' : 'strong';

  document.head.append(el('style', { textContent: CSS })); document.body.classList.add('playing-ground');
  const panel = el('section', { id: 'playp', className: 'playpan' + (wide ? '' : ' shut') }), body = el('div', { className: 'body' }), rate = el('span', { className: 'hint' }), fold = el('button', { type: 'button' });
  panel.setAttribute('aria-label', G.title); panel.append(el('div', { className: 'bar' }, el('b', { textContent: G.title }), rate, fold), body);
  const side = Object.fromEntries(['A', 'B'].map((k) => { const e = el('section', { id: 'play' + k, className: 'playpan playside' }), b = el('div', { className: 'body' }); e.setAttribute('aria-label', `Panel ${k}`); e.append(b); return [k, { e, b }]; }));
  const line = el('div', { id: 'playcut' }), nameA = el('div', { className: 'playname' }), nameB = el('div', { className: 'playname' }), flip = el('button', { id: 'playflip', type: 'button' });
  document.body.append(panel, side.A.e, ...(one ? [] : [side.B.e]), line, nameA, nameB, flip);
  /* a wide screen: one panel a side and what they share in the middle, with a button that puts the two away; a phone: one panel that folds */
  const page = document.body.classList; let hidden = false;
  fold.onclick = () => { if (wide) hidden = !hidden; else panel.classList.toggle('shut'); layout(); setLine(); };
  function layout() {
    page.toggle('play-wide', wide); page.toggle('play-hide', hidden); if (wide) panel.classList.toggle('shut', false); if (wide) panel.append(flip); else document.body.append(flip);
    const open = wide ? !hidden : !panel.classList.contains('shut'); fold.textContent = wide ? (open ? 'Hide panels' : 'Show panels') : open ? 'Close' : 'Open'; fold.setAttribute('aria-expanded', String(open));
  }
  layout();

  /* the same page again with the camera, the hour and the choice in the address; a published page has no address of its own, so there it goes through the tab's storage (tools/play/build.mjs) */
  function address(change) {
    const p = new URLSearchParams(window.__playq || location.search), c = host.camera.position, t = host.controls.target;
    p.set('a', pick.A); p.set('b', pick.B); p.set('side', mode); p.set('at', host.hour.toFixed(3)); p.set('cam', [c.x, c.y, c.z, t.x, t.y, t.z].map((v) => v.toFixed(1)).join()); for (const [k, v] of Object.entries(change || {})) p.set(k, v);
    return p.toString();
  }
  const keep = (s) => { try { sessionStorage.setItem(LAST, s); } catch (e) { /* storage blocked: it opens at the start again */ } };
  function reload(change) { const s = address(change); if (window.__playq) { keep(s); left = true; location.reload(); } else location.search = s; }
  G.restart = reload;
  let left = false; if (window.__playq) addEventListener('pagehide', () => { if (!left && window.__ready) keep(address()); }); // a new version of the page reloads it: back to the same spot
  let notes = {}; const about = (id) => ({ ...by(id), ...notes[id] }), nameOf = (id) => about(id).name || id;
  (async () => { try { notes = (await (await fetch(new URL('./notes.json' + new URL(import.meta.url).search, import.meta.url))).json())[name] || {}; place(); draw(); } catch (e) { /* no journal here: the registry's own words */ } })();
  async function swap(id, side) { // a technique that cannot be loaded leaves the side as it was
    try { await G.use(id, side); failed[side] = ''; } catch (e) { console.warn('technique unavailable', id, e); failed[side] = by(id).name; pick[side] = G.id(side) || G.id('A'); if (!G.id(side)) await G.use(pick[side], side); }
  }
  async function use(id, side) {
    pick[side] = id; let e = by(id); rows[side] = null;
    if (e.reload) { reload({ [G.param]: id }); return; }
    busy = side; draw(); await swap(id, side); e = by(pick[side]); if (e.presets && e.presets[level]) G.set(side, e.presets[level]); busy = ''; place(); draw(); host.invalidate(4);
  }
  function setMode(m) { 
    mode = m; if (m !== 'both') edit = m; keepIn(); const p = G.show(m, cut); if (!p || !p.then) { place(); draw(); return; }
    let done = false; const end = (e) => { done = true; if (e) console.warn('playground:', e); if (busy === m) busy = ''; place(); draw(); }; p.then(() => end(), end); setTimeout(() => { if (!done) { busy = m; place(); draw(); } }, 60); place(); // at once when it is there already
  }
  function keepIn() { const m = wide && !hidden ? Math.min(.45, 350 / innerWidth) : .05; cut = Math.min(1 - m, Math.max(m, cut)); } // the line stays where it can be reached
  function place() {
    const both = mode === 'both', x = innerWidth * cut; line.style.display = both ? 'block' : 'none'; line.style.left = `${x}px`; const names = nameOf(pick.A) + ' ', nb = nameOf(pick.B);
    nameA.style.display = nameB.style.display = both ? 'block' : 'none'; nameA.textContent = names; nameB.textContent = nb; nameA.style.right = `${innerWidth - x + 12}px`; nameB.style.left = `${x + 12}px`;
    flip.style.display = both || one ? 'none' : 'block'; flip.textContent = both ? '' : busy ? `Loading ${nameOf(pick[mode])}…` : `${nameOf(pick[mode])}  ⇄  ${nameOf(pick[mode === 'A' ? 'B' : 'A'])}`; if (!both) flip.setAttribute('aria-label', `Showing ${nameOf(pick[mode])}. Tap to flip.`);
  }
  flip.onclick = () => { if (!busy) setMode(mode === 'A' ? 'B' : 'A'); };
  line.onpointerdown = (e) => { line.setPointerCapture(e.pointerId); line.onpointermove = (m) => { cut = m.clientX / innerWidth; keepIn(); G.show(mode, cut); place(); }; };
  line.onpointerup = line.onpointercancel = () => { line.onpointermove = null; };
  addEventListener('resize', () => { const w = innerWidth >= WIDE; if (w !== wide) { wide = w; if (!wide) panel.classList.toggle('shut', true); layout(); draw(); } setLine(); });
  function setLine() { keepIn(); G.show(mode, cut); place(); }

  const chip = (text, on, fn, off) => { const b = el('button', { type: 'button', textContent: text, onclick: fn, disabled: !!off }); b.classList.toggle('on', !!on); b.setAttribute('aria-pressed', String(!!on)); return b; };
  function control([key, label, kind, a, b, step, hint], side) {
    const v = G.values(side)[key], put = (x) => { G.set(side, { [key]: x }); host.invalidate(4); }, wrap = el('label', { className: 'row' + (kind === 'range' ? '' : ' two') }, el('span', { textContent: label }));
    if (kind === 'range') { const out = el('span'), i = el('input', { type: 'range', min: a, max: b, step, value: v }), say = () => { out.textContent = step >= 1 ? i.value : (+i.value).toFixed(2); }; i.oninput = () => { say(); put(+i.value); }; say(); wrap.append(i, out); }
    else if (kind === 'check') { const i = el('input', { type: 'checkbox', checked: !!v }); i.onchange = () => put(i.checked ? 1 : 0); wrap.append(i); }
    else { const i = el('select'); for (const [val, text] of a) i.append(el('option', { value: String(val), textContent: text, selected: String(val) === String(v) })); i.onchange = () => { const o = a.find(([val]) => String(val) === i.value); put(o[0]); }; wrap.append(i); }
    return hint ? [wrap, el('div', { className: 'hint', textContent: hint })] : [wrap];
  }
  function chooser(k) { const s = el('select'); s.setAttribute('aria-label', `Side ${k}`); for (const x of list) s.append(el('option', { value: x.id, textContent: nameOf(x.id), selected: x.id === pick[k] })); s.onchange = () => use(s.value, k); s.disabled = !!busy; return el('div', { className: 'pick' }, el('b', { textContent: k }), s); }
  const menu = (label, items, on) => { const s = el('select'); s.setAttribute('aria-label', label); for (const [v, text, sel] of items) s.append(el('option', { value: v, textContent: text, selected: !!sel })); s.onchange = () => on(s.value, s); return s; };
  const setClock = (i) => { speed = i; if (i < 0) host.setPlaying(false); else { host.setSpeed(i); host.setPlaying(true); } draw(); }, goTo = (v) => { chose = true; host.fly(v.p, v.t, 1400); };
  const modes = () => el('div', { className: 'seg', hidden: one, style: one ? 'display:none' : '' }, chip('Only A', mode === 'A', () => setMode('A'), busy), ...(G.both ? [chip('Side by side', mode === 'both', () => setMode('both'), busy)] : []), chip('Only B', mode === 'B', () => setMode('B'), busy));
  function shared() { // what goes for both sides
    const out = [], opts = (G.options || []).flatMap((o) => { const i = el('input', { type: 'checkbox', checked: o.get() }); i.onchange = () => o.set(i.checked); const l = el('label', { className: 'row two', title: o.hint }, el('span', { textContent: o.label }), i); return wide ? [l] : [l, el('div', { className: 'hint', textContent: o.hint })]; });
    if (wide) out.push(modes(), menu('View', [['', 'Go to a view', true], ...G.views.map((v) => [v.id, v.name])], (id, s) => { goTo(G.views.find((v) => v.id === id)); s.value = ''; }), ...(G.clock === false ? [] : [menu('Clock', SPEEDS.map(([n, i]) => [String(i), `Clock: ${n}`, i === speed]), (v) => setClock(+v))]), ...opts);
    else out.push(el('p', { textContent: G.intro }), ...(one ? [] : [chooser('A'), chooser('B')]), modes(), el('h3', { textContent: 'View' }), el('div', { className: 'chips' }, ...G.views.map((v) => chip(v.name, false, () => goTo(v)))),
      ...(G.clock === false ? [] : [el('h3', { textContent: 'Clock' }), el('div', { className: 'chips' }, ...SPEEDS.map(([n, i]) => chip(n, speed === i, () => setClock(i))))]), ...opts);
    return out;
  }
  const more = (side) => { const x = el('div'); G.extra(x, side); return x; }, perSide = G.extra && G.extra.length > 1;
  function details(k) { // one side: what it is, what came out of it, its settings
    const e = about(pick[k]), out = [];
    if (failed[k]) out.push(el('p', { textContent: `${failed[k]} did not load, so this side stayed as it was.` }));
    if (busy === k || (busy === 'both' && k === 'A')) out.push(el('p', { textContent: `Loading ${e.name}…` }));
    out.push(el('dl', {}, ...[['How it works', e.how], ['Good at', e.good], ['Weak at', e.bad], ['Measured', e.score], ['What George said', e.looks], ['Decision', e.decision], ['Where it is used', e.where]].filter(([, t]) => t).flatMap(([t, d]) => [el('dt', { textContent: t }), el('dd', { textContent: d })])));
    if (e.file) out.push(el('a', { href: JOURNAL + e.file, target: '_blank', rel: 'noopener', textContent: 'Open its page in the research journal' }));
    if (e.presets) out.push(el('h3', { textContent: 'Set up for' }), el('div', { className: 'seg' }, ...[['phone', 'Phone'], ['strong', 'Strong computer']].map(([p, n]) => chip(n, G.values(k).tier === e.presets[p].tier, () => { G.set(k, e.presets[p]); host.invalidate(4); draw(); }, busy))));
    if (busy !== k) for (const c of e.controls || []) { if (c.length === 1) out.push(el('h3', { textContent: c[0] })); else out.push(...control(c, k)); }
    if (G.measure) {
      const b = chip('Measure on this device', false, async () => { b.textContent = 'Measuring…'; await new Promise((r) => setTimeout(r, 60)); rows[k] = await G.measure(k); draw(); }, busy || (!G.both && mode !== k)); // one at a time: only what is on the screen can be measured
      out.push(el('h3', { textContent: 'Cost' }), b); if (rows[k]) out.push(el('table', {}, ...rows[k].map((r) => el('tr', {}, ...r.map((t) => el('td', { textContent: t }))))));
    }
    return out;
  }
  function draw() {
    const fill = (b, nodes) => { const down = b.scrollTop; b.replaceChildren(...nodes); b.scrollTop = down; };
    if (wide) { fill(body, shared()); for (const k of ['A', 'B']) fill(side[k].b, [...(one ? [] : [chooser(k)]), ...details(k), ...(perSide ? [more(k)] : G.extra && k === 'A' ? [more()] : [])]); return; }
    fill(body, [...shared(), el('h3', { textContent: 'About and settings' }), ...(one ? [] : ['']).map(() => el('div', { className: 'seg' }, ...['A', 'B'].map((k) => chip(`${k}: ${nameOf(pick[k])}`, edit === k, () => { edit = k; draw(); })))), ...details(edit), ...(G.extra ? [more()] : [])]);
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
