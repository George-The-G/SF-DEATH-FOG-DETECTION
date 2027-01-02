/* One level, managed: its road with the checkpoints on it, the runs these give, and everything the generator is fed. Part of the Overworld page, loaded only where that page comes
   from `python tools/preview.py --serve` on one's own computer; tools/tracks/level_api.py does the work there. A change of a name, a checkpoint or a source is kept at once.
   So is another top or bottom on a street that the level has (tools/tracks/ends.py). Where it has none, and for another way between them, the level has to be built (the list at the end of the pane, tools/tracks/batch.py).
   The road is shown as the level itself in 3D (overworld_ground.js), or on the flat map, which also shows what lies beyond the level. */
import { analyzeElevationProfile } from './game/tracks/registry.js';
import { away, height } from './game/core/units.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const START = '#5ef2ff', END = '#f2c230', STOP = '#ffffff', NEXT = '#ff9d8a', GRAB = 24, ON_ROAD = 60; // colours as on the map, NEXT = a road that is not built yet; how near the pointer picks a pin up (px); how far from the road still means the road (m)
const km = (m) => away(m, 0), mb = (b) => (b > 1e9 ? `${(b / 1e9).toFixed(1)} GB` : b > 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round((b || 0) / 1e3))} KB`);
const metres = (a, b) => Math.hypot((a[1] - b[1]) * 111320 * Math.cos(a[0] * Math.PI / 180), (a[0] - b[0]) * 110574), ll = (p) => `${p[0].toFixed(5)},${p[1].toFixed(5)}`, point = (s) => s.split(',').map(Number);
const newId = () => `stop-${Math.random().toString(36).slice(2, 6).padEnd(4, '0')}`; // never given twice: best scores hang on it
const OWN = { video: 'Video', photos: 'Photos', gps: 'Recorded ride' };

/// Where on a line ([[lat, lon, height, metres down it], ..]) a place is: { s, off, at: [lat, lon] }, off = metres from it.
export function onLine(line, [la, lo]) {
  const kx = 111320 * Math.cos(la * Math.PI / 180), ky = 110574; let best = { s: 0, off: Infinity, at: [la, lo] };
  for (let i = 1; i < line.length; i++) {
    const [p, q] = [line[i - 1], line[i]], dx = (q[1] - p[1]) * kx, dy = (q[0] - p[0]) * ky, l2 = dx * dx + dy * dy; if (!l2) continue;
    const t = Math.min(1, Math.max(0, ((lo - p[1]) * kx * dx + (la - p[0]) * ky * dy) / l2)), at = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t], off = Math.hypot((lo - at[1]) * kx, (la - at[0]) * ky);
    if (off < best.off) best = { s: p[3] + (q[3] - p[3]) * t, off, at };
  }
  return best;
}
/// The place s metres down a line: [lat, lon, height].
export function along(line, s) {
  let i = 1; while (i < line.length - 1 && line[i][3] < s) i++;
  const [p, q] = [line[i - 1], line[i]], t = Math.min(1, Math.max(0, (s - p[3]) / ((q[3] - p[3]) || 1))); return [0, 1, 2].map((k) => p[k] + (q[k] - p[k]) * t);
}
/// A picture of the heights along a road, with its checkpoints and the heights at both ends. line: [[lat, lon, height, metres down it], ..]; marks: [{ id, name, s, color: another than that of a checkpoint }]
export function heightsPicture(line, marks = [], high = height, long = km) {
  const far = line.at(-1)[3], hs = line.map((p) => p[2]), lo = Math.min(...hs), hi = Math.max(...hs), x = (s) => (s / far * 1000).toFixed(1), y = (h) => (112 - (h - lo) / Math.max(1, hi - lo) * 96).toFixed(1), d = line.map((p, i) => `${i ? 'L' : 'M'}${x(p[3])},${y(p[2])}`).join('');
  const mark = (q) => { const h = along(line, q.s)[2]; return `<g data-spot="stop:${esc(q.id)}" class="lv-mark"><rect x="${x(q.s) - 14}" y="0" width="28" height="120" fill="transparent"/><path d="M${x(q.s)},${y(h)}V120" stroke="${q.color || STOP}" stroke-width="2" vector-effect="non-scaling-stroke"/><title>${esc(q.name)}</title></g>`; };
  return `<svg class="lv-profile" viewBox="0 0 1000 120" preserveAspectRatio="none" role="img" aria-label="Heights along the road, from ${high(hs[0])} to ${high(hs.at(-1))}"><path d="${d}L1000,120L0,120Z" fill="rgba(255,255,255,.08)"/><path d="${d}" fill="none" stroke="#fff" stroke-width="1.5" vector-effect="non-scaling-stroke"/>${marks.map(mark).join('')}</svg>
    <p class="lv-scale"><span>${high(hs[0])} high</span><span>${long(far)}</span><span>${high(hs.at(-1))} high</span></p>`;
}
/// The road nearest to a place on the map: { at, name, off }, off = metres from it. lines: [[name, [[lat, lon], ..]], ..]
export function nearRoad(lines, at) {
  let best = { at, name: '', off: Infinity };
  for (const [name, pts] of lines) { const q = onLine(pts.map((p) => [p[0], p[1], 0, 0]), at); if (q.off < best.off - (name ? 0 : 2)) best = { at: q.at, name, off: q.off }; }
  return best;
}
/// The points a road goes through after one was moved. Points in between that the new road leaves out, because its top or bottom now lies on the other side of them, go.
export function movedWays(ways, i, to, line) {
  const out = ways.map((w, k) => (k === i ? to : w)); if (i !== 0 && i !== ways.length - 1) return out;
  const q = onLine(line, to); if (q.off > ON_ROAD) return out; // off the built road: longer than it was
  return out.filter((w, k) => k === i || k === 0 || k === out.length - 1 || (i === 0 ? onLine(line, w).s > q.s : onLine(line, w).s < q.s));
}

/** go = { ground(route id, shown, failed) -> createGround(), id, pane, post(url, body), showBatch(list), fitPoints(points), queueDraw(), worldToScreen(lat, lon, w, h), reload() the list of levels, leave(), play(route id) -> address }.
    The page draws with draw(), and tells it of the pointer: hit() -> what is under it, move(), drop() at the end of a drag, tap() on the map. */
export function createLevelTool(go) {
  const { id, pane, post, queueDraw } = go, batch = document.getElementById('batch'), batchHome = batch.parentElement, el = document.createElement('div'); pane.replaceChildren(el, batch);
  let L = null, around = { built: [], more: [] }, cur = '', from1 = null, adding = '', next = null, opened = '', said = '', bad = false, busy = false, typing = false, job = null, asked = 0, ground = null, flat = false, drawn = ''; // ground: the level in 3D; flat: the flat map was chosen; drawn: the lines it shows; around: the roads of the map about it; cur: the road of the level that is shown; from1: the top of a route that is being added; next: a road that is not built yet { ways: [[lat, lon]], line, say, keep, add: the name of one more route }; opened: the source that is unfolded
  const $ = (q) => el.querySelector(q), mine = (r) => (r.route || L.roads[0].id) === L.road.id, on = () => (L.road.id === L.roads[0].id ? {} : { route: L.road.id }), spots = () => L.checkpoint.filter(mine).map((r) => ({ ...r, ...onLine(L.line, point(r.at)) })).sort((a, b) => a.s - b.s);
  const say = (text, isBad = false) => { said = text; bad = isBad; tellState(); };
  /* the bar at the foot of the list, always in view: is what one sees saved, not saved yet, or a road that has to be built, and the one button for it */
  function state() {
    const b = (act, text, kind = '') => `<button type="button" class="ow-btn${kind}" data-do="${act}">${text}</button>`;
    if (busy) return ['wait', 'Saving…', '', ''];
    if (job && ['waiting', 'building'].includes(job.state)) return ['wait', job.state === 'building' ? 'Building this level' : 'Waiting to be built', `${job.say ? `${job.say}. ` : ''}It runs on the PC and goes on when you lock the phone or close this page.`, job.going ? '' : b('start', 'Build now', ' primary')];
    if (next) return ['todo', next.add ? 'New route: not built yet' : 'This road is not built yet', bad && said ? said : 'Nothing has changed so far. The level needs a build for it, some minutes on the PC.', b('build', 'Build this road', ' primary') + b('forget', 'Cancel', ' ghost')];
    if (typing) return ['todo', 'Not saved yet', 'You changed a name.', b('keep', 'Save', ' primary')];
    if (bad && said) return ['bad', 'Not saved', said, L.undo ? b('undo', 'Undo last change', ' ghost') : ''];
    return ['ok', 'Everything is saved', said || (L.undo ? 'Each change is saved as soon as you make it.' : 'Drag a point or change a name. It is saved at once.'), L.undo ? b('undo', 'Undo last change', ' ghost') : ''];
  }
  function tellState() { const p = L && $('.lv-state'); if (!p) return; const [kind, head, text, act] = state(); p.className = `lv-state ${kind}`; p.innerHTML = `<div role="status"><b>${head}</b><small>${esc(text)}</small></div><div>${act}</div>`; }

  // @sec: this computer
  async function load() {
    const r = await fetch(`/api/level?id=${encodeURIComponent(id)}&road=${encodeURIComponent(cur)}`, { cache: 'no-store' }), o = await r.json(); if (!o.ok) throw new Error(o.error); const was = L; L = o; cur = o.road.id; if (ground && was && (was.streets !== o.streets || was.built !== o.built)) startGround(); // built anew meanwhile
  }
  /* do something there, then show the level as it is now, also when it was refused */
  async function act(body, done = '') {
    if (busy) return false; busy = true; typing = false; tellState(); let ok = true, text = done, out = null;
    try { const o = out = await post('/api/level', { id, ...body }); if (o.say && !o.build) text = o.say; if (o.road) cur = o.road; if (o.jobs) go.showBatch({ ...o }); } catch (e) { ok = false; text = e.message; }
    try { await load(); } catch (e) { ok = false; text = e.message; } finally { busy = false; }
    show(); say(text, !ok); return ok && (out || true);
  }
  const save = (more, done) => act({ do: 'save', checkpoint: L.checkpoint, run: L.run, ...more }, done).then((ok) => { if (ok) go.reload(); return ok; });

  // @sec: the road
  function road() {
    const all = spots(), row = (q) => `<li data-spot="${esc(q.id)}"><i class="lv-dot stop"></i><input value="${esc(q.name)}" maxlength="60" aria-label="Name"><small>${km(q.s)} down</small><button type="button" class="ow-chip" data-do="off">Remove</button></li>`;
    const own = (kind, name, note, value, k) => `<li><i class="lv-dot ${kind}"></i><input value="${esc(value)}" placeholder="${name}" maxlength="60" aria-label="${name}" data-end="${k}"><small>${note}</small></li>`;
    return `<section><div class="lv-views"><h2>Road</h2><span role="group" aria-label="How the road is shown">${[['3d', '3D'], ['map', 'Flat map']].map(([k, t]) => `<button type="button" class="ow-chip" data-do="see-${k}" aria-pressed="${(k === 'map') === flat}">${t}</button>`).join('')}</span></div>${L.roads.length > 1 ? `<select class="ow-route-pick" data-road aria-label="Which road">${L.roads.map((r) => `<option value="${esc(r.id)}"${r.id === cur ? ' selected' : ''}>${esc(r.name)}, ${km(r.length)}</option>`).join('')}</select>` : ''}${profile()}
      <ul class="lv-rows">${own('start', 'Top of the road', `${height(L.line[0][2])} high`, L.top, 'top')}${all.map(row).join('')}${own('end', 'Bottom of the road', `${km(L.road.length)} down`, L.bottom, 'bottom')}</ul>
      <div class="lv-acts"><button type="button" class="ow-btn" data-do="add-stop">Add a checkpoint</button>${L.city ? '' : '<button type="button" class="ow-btn ghost" data-do="add-via">Point to pass</button><button type="button" class="ow-btn" data-do="add-road">Add a route</button>'}${L.roads.length > 1 && !L.city ? '<button type="button" class="ow-btn ghost" data-do="drop-road">Take this road out</button>' : ''}</div>
      <p class="lv-note">${adding ? (adding === 'road' ? (from1 ? `Now tap where it ends, further down. It begins on ${esc(from1.name || 'a road without a name')}.` : 'Tap any white road on the map where the new route begins, at its top.') : adding === 'via' ? 'Tap the map where the road should pass.' : 'Tap the road on the map, or the picture above. Cars will be parked there.') : `Drag the top, the bottom or a checkpoint. ${L.city ? 'It can go on any street of the city, takes effect at once and never needs a build.' : 'On a road that this level has it takes effect at once, without a build.'} Best scores stay. At a checkpoint one can drop in, end a ride, or take a parked car back up.`}</p>
      ${L.moved ? `<div class="lv-acts">${L.moved ? '<button type="button" class="ow-chip" data-do="as-built">Top and bottom as they were at first</button>' : ''}</div>` : ''}
      ${L.outside > 30 ? `<p class="lv-note">${km(L.outside)} of the road is on a street that the last build took for a side road, so the ground beside it is coarser. A new build measures it like the rest.</p>` : ''}
      ${next ? longer() : ''}</section>`;
  }
  const profile = () => heightsPicture(L.line, spots());
  /* a road that was drawn on the map but is not built */
  const longer = () => `<div class="lv-next"><b>${next.add ? `New route: ${esc(next.add)}` : 'Another road, not built yet'}</b><p>${esc(next.say)}</p>${next.moved ? `<label class="ow-check"><input type="checkbox" data-keep${next.keep ? ' checked' : ''}><span><b>Keep today's run</b><small>Its top and bottom become checkpoints, and best scores stay</small></span></label>` : ''}</div>`;

  // @sec: runs
  function runs() {
    const all = [L.road, ...L.runs.filter((r) => r.of === L.road.id)], row = (r) => `<li data-run="${esc(r.id)}">${r.of ? `<input value="${esc(r.name)}" maxlength="80" aria-label="Name of the run">` : `<b>${esc(r.name)}${all.length > 1 ? ', whole road' : ''}</b>`}<small>${km(r.length)}, ${height(r.drop)} down${r.pushed_m > 60 ? `, about ${height(r.pushed_m)} to push` : ''}</small>${L.city ? '' : `<span class="lv-go">${r.of ? '' : `<a class="ow-chip" href="${esc(go.look(r.id))}">View</a> `}<a class="ow-chip" href="${esc(go.play(r.id))}">Skate</a></span>`}</li>`;
    return `<section><h2>Runs</h2><ul class="lv-rows">${all.map(row).join('')}</ul>${L.without.length ? `<p class="lv-note">Not possible: ${L.without.map(esc).join('; ')}</p>` : ''}</section>`;
  }

  // @sec: sources
  const AUTO_SEE = { aerial: () => `<img class="lv-see" src="game/tracks/${id}/ground_albedo.jpg" alt="The aerial photo as the level uses it">`, map: () => `<a href="https://www.openstreetmap.org/#map=15/${L.line[0][0]}/${L.line[0][1]}" target="_blank" rel="noopener noreferrer">See the map there</a>` };
  function autoRow(s) {
    const on = opened === s.id;
    return `<li data-source="${esc(s.id)}"><button type="button" class="lv-fold" data-do="open" aria-expanded="${on}" data-read>${esc(s.name)}<small>${s.kind === 'seen' ? 'Seen at the place' : s.bytes ? `${mb(s.bytes)} on this computer` : 'Not on this computer, fetched again when needed'}</small></button>${on ? `<div class="lv-more">${AUTO_SEE[s.kind]?.() || ''}${s.url ? `<a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">Where it comes from</a>` : ''}<p>${esc(s.license || s.note || '')}</p>${s.how ? `<p>Fetch it again: <code>${esc(s.how)}</code></p>` : ''}</div>` : ''}</li>`;
  }
  const fileUrl = (s) => `/api/level-file?id=${encodeURIComponent(id)}&file=${encodeURIComponent(s.local)}`;
  function ownRow(s) {
    const on = opened === s.id, why = s.usable ? 'Will be used' : !s.use ? 'Switched off' : s.permission === 'no' ? 'Not used: they said no' : 'Not used until they agree', at = (n) => `${Math.floor(n / 60)}:${String(Math.floor(n % 60)).padStart(2, '0')}`;
    const field = (k, label, ph = '') => `<label class="ow-field"><span>${label}</span><input data-k="${k}" value="${esc(s[k] || '')}" placeholder="${ph}" maxlength="300"></label>`;
    const pieces = (k, rows) => rows.map((c, i) => `<li><span>${at(c.from || 0)} to ${c.to ? at(c.to) : 'the end'}</span><button type="button" class="ow-chip" data-do="cut-${k}" data-i="${i}">Remove</button></li>`).join('');
    return `<li data-source="${esc(s.id)}"><button type="button" class="lv-fold" data-do="open" aria-expanded="${on}">${esc(s.name)}<small>${OWN[s.kind] || esc(s.kind)}${s.bytes ? `, ${mb(s.bytes)}` : ''}. ${why}</small></button>${on ? `<div class="lv-more">
      ${s.local && s.kind === 'video' ? `<div class="lv-film"><video controls preload="metadata" src="${esc(fileUrl(s))}"></video><i hidden></i></div>
        <div class="lv-acts"><button type="button" class="ow-chip" data-do="clip-from">Use from here</button><button type="button" class="ow-chip" data-do="clip-to">Use up to here</button><button type="button" class="ow-chip" data-do="cover">Cover a title</button></div>
        <p class="lv-note" data-hint>${(s.clips || []).length ? 'Only these pieces are used:' : 'All of it is used, unless you mark pieces.'}</p><ul class="lv-pieces">${pieces('clips', s.clips || [])}</ul>${(s.cover || []).length ? `<p class="lv-note">Covered, because there is writing:</p><ul class="lv-pieces">${pieces('cover', s.cover)}</ul>` : ''}` : s.local && s.kind === 'photos' ? `<img class="lv-see" src="${esc(fileUrl(s))}" alt="">` : ''}
      ${s.url && !s.local && s.kind === 'video' ? '<p class="lv-note">Only a link so far. Ask whoever filmed it for the original file: YouTube does not allow downloads.</p>' : ''}${s.url ? `<a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">Open the link</a>` : ''}
      ${field('name', 'Name')}${field('filmed_by', s.kind === 'gps' ? 'Recorded by' : 'Filmed by')}
      <label class="ow-field"><span>Do they agree that it is used?</span><select class="ow-route-pick" data-k="permission">${[['unknown', 'Not asked yet'], ['yes', 'Yes'], ['no', 'No']].map(([v, t]) => `<option value="${v}"${s.permission === v ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
      ${s.kind === 'gps' ? '' : field('camera', 'Camera', 'GoPro Hero 12') + field('lens', 'Lens', 'Wide, 16 mm')}${field('url', 'Link', 'https://')}
      <label class="ow-check"><input type="checkbox" data-k="use"${s.use ? ' checked' : ''}><span><b>Feed it to the generator</b></span></label>
      <button type="button" class="ow-chip" data-do="take-off">Take off the list</button></div>` : ''}</li>`;
  }
  function sources() {
    const auto = L.sources.filter((s) => !(s.kind in OWN)), own = L.sources.filter((s) => s.kind in OWN);
    return `<section><h2>Your sources</h2>${own.length ? `<ul class="lv-rows lv-src">${own.map(ownRow).join('')}</ul>` : ''}
      ${L.found.length ? `<p class="lv-note">New in the folder:</p><ul class="lv-rows">${L.found.map((f) => `<li data-file="${esc(f.file)}" data-kind="${f.kind}"><b>${esc(f.file)}</b><small>${OWN[f.kind]}, ${mb(f.bytes)}</small><button type="button" class="ow-chip" data-do="take">Add</button></li>`).join('')}</ul>` : ''}
      <div class="lv-acts">${/^(localhost|127\.|\[::1)/.test(location.hostname) ? '<button type="button" class="ow-btn" data-do="folder">Open the folder</button>' : ''}<button type="button" class="ow-btn ghost" data-do="again">Look again</button></div>
      <form class="lv-link"><input type="url" placeholder="Or paste a link to a video" aria-label="Link to a video" required><button class="ow-btn ghost">Add</button></form>
      <p class="lv-note">Put original videos, photos and recorded rides in this folder. The files stay on this computer. This list, with names and links, is public. The generator does not read them yet.</p></section>
      <section><h2>Fetched by the generator</h2><ul class="lv-rows lv-src">${auto.map(autoRow).join('')}</ul></section>`;
  }

  // @sec: what the last build got of each step of the generator (source/report.json, written by tools/tracks/features.py)
  function placed() {
    const row = (r) => `<li><b>${esc(r.name)}</b><small>${[r.real && `From measurements: ${esc(r.real)}`, r.rule && `By rule: ${esc(r.rule)}`, r.missing && esc(r.missing)].filter(Boolean).join('. ')}</small></li>`;
    return `<section><h2>Beside the road</h2>${L.report.length ? `<ul class="lv-rows">${L.report.map(row).join('')}</ul>` : '<p class="lv-note">This level was built before the generator kept a record of this. Build it anew to see it, and to get what is new in the generator.</p>'}</section>`;
  }

  /* what a new build is worth */
  function fresh() {
    return `<section><h2>New build</h2><p class="lv-note">${L.gains.length ? 'The generator has got better since this level was built. A new build brings, where this road has such things:' : L.outside > 30 ? 'Only for the finer ground on the new part of the road. The generator itself has nothing new for this level.' : 'Not needed. The generator has nothing new for this level.'}</p>
      ${L.gains.length ? `<ul class="lv-rows">${L.gains.map((g) => `<li><b>${esc(g.name)}</b><small>${esc(g.why)}</small></li>`).join('')}</ul>` : ''}<div class="lv-acts"><button type="button" class="ow-btn${L.gains.length ? '' : ' ghost'}" data-do="rebuild">Build it anew</button></div></section>`;
  }

  // @sec: the pane
  function show() {
    const top = pane.scrollTop, had = document.activeElement?.closest?.('[data-do]')?.dataset.do;
    el.innerHTML = `<div class="lv-head"><button type="button" class="ow-chip" data-do="leave">All roads</button>${L.city ? `<h2>${esc(L.name)}</h2>` : `<input class="lv-name" value="${esc(L.name)}" maxlength="80" aria-label="Name of the level">`}<p class="ow-meta">${km(L.road.length)}, ${height(L.road.drop)} down.${L.city ? '' : ` Players download ${mb(L.bytes.game)}. Built ${esc(String(L.built).slice(0, 10)) || 'before this list'}.`}</p></div>
      ${L.unnamed?.length ? `<p class="ow-status bad">Give a nickname before this goes to beta. Players must not see: ${esc(L.unnamed.join(', '))}</p>` : ''}
      ${road()}${runs()}${L.city ? '' : `${fresh()}${placed()}${sources()}
      <section><h2>Level</h2><label class="ow-check"><input type="checkbox" data-online${L.online ? ' checked' : ''}><span><b>Online play</b><small>For everyone, once this is on beta</small></span></label>
      <div class="lv-acts">${L.published ? '' : '<button type="button" class="ow-btn danger" data-do="delete">Delete the level</button>'}</div></section>`}<div class="lv-state"></div>`; typing = false; tellState();
    pane.scrollTop = top; if (had) $(`[data-do="${had}"]`)?.focus({ preventScroll: true }); paint();
  }

  // @sec: the level in 3D
  const paint = () => { queueDraw(); if (ground && L) send(); };
  function startGround() { ground?.close(); drawn = ''; ground = flat || !go.ground ? null : go.ground(L.road.id, () => { ground?.look(L.line); say(''); }, (why) => { ground = null; flat = true; show(); say(why, true); }); if (ground) say('Loading the level in 3D. The list works already.'); }
  function send() {
    const two = (l) => l.map((p) => [p[0], p[1]]), lines = [...L.lines.filter((r) => r.id !== cur).map((r) => ({ points: two(r.line), color: '#3b8f9c' })), { points: two(L.line), color: START, main: true }, ...(adding === 'road' ? around.more.map(([, l]) => ({ points: two(l), color: '#aab4c8', loose: true })) : []), ...(next ? [{ points: two(next.line), color: NEXT, loose: true }] : [])];
    const now = JSON.stringify(lines.map((l) => [l.color, l.points.length, l.points[0], l.points.at(-1)])), same = now === drawn; drawn = now;
    ground.set({ adding: !!adding, lines: same ? null : lines, pins: pins().map((p) => ({ key: p.key, at: p.at, name: p.name, color: p.color, small: p.own && !p.name, along: p.key.startsWith('stop') ? two(L.line) : null })) }, { drag: words, drop: (key, q) => { held = { key, at: q.at }; api.drop(key, q.on); }, tap: (q) => api.tap(...q.at) });
  }
  /* beside a pin while it is dragged */
  function words(key, { at, on }) {
    const q = onLine(L.line, at), far = L.line.at(-1)[3], [kind, i] = key.split(':'); if (kind === 'stop') return `${km(q.s)} down`; if (!on) return L.city ? 'No street here' : 'No road here in this level: needs a build';
    if (next || !(i === '0' || Number(i) === waysNow().length - 1)) return ''; if (q.off > 15) return L.city ? 'Another street' : 'Another road of this level, no build needed'; const h = along(L.line, q.s)[2]; return i === '0' ? `${km(far - q.s)}, ${height(h - L.line.at(-1)[2])} down` : `${km(q.s)}, ${height(L.line[0][2] - h)} down`;
  }
  /* the top or the bottom was dropped: on a street of the level it is moved at once, elsewhere it is another road to build */
  async function moveEnd(i, at) {
    const ways = waysNow(), top = i === 0, out = await act({ do: 'move', road: L.road.id, [top ? 'top' : 'bottom']: at.map((v) => v.toFixed(6)).join() }, `${top ? 'Top' : 'Bottom'} moved. Nothing had to be built.`); if (!out) return;
    if (out.build) { say(out.say); await reroute(movedWays(ways, i, at, L.line)); return; } go.reload();
  }

  // @sec: another road
  const waysNow = () => next?.ways || L.waypoints.map(point);
  async function reroute(ways, add = next?.add || '') {
    const was = L.waypoints.map(point), other = add ? [] : [0, -1].filter((k) => metres(ways.at(k), was.at(k)) > 40), mine = ++asked;
    const shorter = other.some((k) => onLine(L.line, ways.at(k)).off <= ON_ROAD), moved = other.length > 0 && !shorter; // today's run can only stay on a road that still has all of it
    next = { ways, line: ways, keep: moved && (next?.moved ? next.keep : true), moved, add, say: 'Looking up the road…' }; show(); $('.lv-next')?.scrollIntoView({ block: 'center' });
    let line = null; try { const r = await fetch(`https://router.project-osrm.org/route/v1/driving/${ways.map((p) => `${p[1].toFixed(5)},${p[0].toFixed(5)}`).join(';')}?overview=full&geometries=geojson`), c = (await r.json()).routes?.[0]?.geometry?.coordinates; if (c?.length > 1) line = c.map(([lo, la]) => [la, lo]); } catch { /* no signal: the generator finds the road itself */ }
    let prof = null; if (line) try {
      const n = Math.min(60, line.length), some = Array.from({ length: n }, (_, i) => line[Math.round(i / (n - 1) * (line.length - 1))]), r = await fetch(`https://api.open-meteo.com/v1/elevation?latitude=${some.map((p) => p[0].toFixed(5)).join(',')}&longitude=${some.map((p) => p[1].toFixed(5)).join(',')}`), h = (await r.json()).elevation;
      if (h?.length === n) prof = analyzeElevationProfile(some.map((p, i) => [p[0], p[1], h[i]]));
    } catch { /* as above */ }
    if (mine !== asked || !next) return; if (line) next.line = line;
    next.say = !line ? 'The road could not be looked up now. The generator will find it when it builds.' : !prof ? 'Its heights could not be looked up now. The generator checks them when it builds.' : `About ${km(prof.length_m)}, ${height(prof.drop_m)} down.${prof.drop_m < 15 ? ' That is hardly downhill, so the generator will refuse it.' : prof.climb_m > 25 ? ` About ${height(prof.climb_m)} of it goes up.` : ''}`;
    show();
  }

  // @sec: what the pointer does on the map
  const ends = () => { const w = waysNow().slice(); w[0] = L.line[0].slice(0, 2); w[w.length - 1] = L.line.at(-1).slice(0, 2); return w; }; // where the road that is there really begins and ends
  const pins = () => (L ? spots().map((q) => ({ key: `stop:${q.id}`, at: q.at, name: q.name, color: STOP })) : []).concat(L ? (next ? next.ways : ends()).map((p, i, all) => ({ key: `way:${i}`, at: p, name: i === 0 ? (next?.add ? 'New top' : L.top || 'Top') : i === all.length - 1 ? (next?.add ? 'New bottom' : L.bottom || 'Bottom') : '', color: i === 0 ? START : i === all.length - 1 ? END : STOP, own: true })) : []);
  let held = null; // { key, at } while a pin is dragged
  const placeAt = (at) => {
    const q = onLine(L.line, at); if (q.off > ON_ROAD) { say('That is not on the road. Drag the top or the bottom of the road first to make it longer.', true); return; }
    adding = ''; L.checkpoint.push({ id: newId(), name: `Checkpoint ${spots().length + 1}`, at: ll(q.at), ...on() }); save({}, 'Added. Give it a name.');
  };
  /* a route on a road that is on the map: first its top, then its bottom */
  function addRoad(at) {
    const q = nearRoad([...around.built, ...around.more], at); if (q.off > 150) { say('There is no paved public road near there.', true); return; }
    if (!from1) { from1 = q; show(); return; }
    const top = from1; adding = ''; from1 = null; reroute([top.at, q.at], top.name || q.name || 'Another road');
  }
  /* the names of the roads around, each once, where its longest piece is in the middle */
  function names(ctx, w, h) {
    const best = new Map(); for (const [name, line] of [...around.built, ...around.more]) { if (!name || name === L.road.name) continue; const a = go.worldToScreen(...line[0], w, h), b = go.worldToScreen(...line.at(-1), w, h), d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (!(best.get(name)?.d >= d)) best.set(name, { d, at: line[line.length >> 1] }); }
    ctx.save(); ctx.font = '500 13px "Barlow Semi Condensed", system-ui, sans-serif'; ctx.fillStyle = 'rgba(255,255,255,.9)'; ctx.shadowColor = '#090f1e'; ctx.shadowBlur = 5; const taken = [];
    for (const [name, q] of [...best].sort((a, b) => b[1].d - a[1].d)) { const [x, y] = go.worldToScreen(...q.at, w, h), wide = ctx.measureText(name).width; if (q.d < 24 || taken.some((t) => Math.abs(t[1] - y) < 16 && x < t[0] + t[2] + 8 && t[0] < x + wide + 8)) continue; taken.push([x, y, wide]); ctx.fillText(name, x + 6, y - 4); ctx.fillText(name, x + 6, y - 4); }
    ctx.restore();
  }
  const api = {
    id,
    async open() { try { await load(); show(); startGround(); paint(); go.fitPoints(L.line.map((p) => [p[0], p[1]])); fetch(`/api/level-roads?id=${encodeURIComponent(id)}`, { cache: 'no-store' }).then((r) => r.json()).then((o) => { if (o.ok) { around = o; paint(); } }).catch(() => {}); } catch (e) { el.innerHTML = `<div class="lv-head"><button type="button" class="ow-chip" data-do="leave">All roads</button></div><p class="ow-status bad">${esc(e.message)}</p>`; } queueDraw(); },
    /** The list of builds as it is now. */
    batch(b) { const was = job?.state, j = b.jobs.find((q) => q.id === id) || null; job = j && { ...j, going: b.running }; if (!L) return; if (was && was !== j?.state && ['built', 'ready', 'failed'].includes(j?.state) && ['waiting', 'building'].includes(was)) { const bad1 = j.state === 'failed'; load().then(() => { show(); say(bad1 ? `The build failed. ${j.say || ''}` : 'The level is built.', bad1); }).catch(() => {}); } else tellState(); },
    /** The page is looked at again. */
    async again() { if (!L || busy || typing || next || adding) return; try { await load(); if (!busy && !typing && !next && !adding) show(); } catch { /* the computer does not answer: what one does next says so */ } },
    close() { ground?.close(); ground = null; batchHome.append(batch); pane.replaceChildren(); L = null; },
    draw(ctx, w, h, pin) {
      if (!L) return; const path = (line, color, wide, dash = []) => { ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = wide; ctx.lineJoin = 'round'; ctx.setLineDash(dash); ctx.beginPath(); line.forEach((p, i) => { const q = go.worldToScreen(p[0], p[1], w, h); if (i) ctx.lineTo(...q); else ctx.moveTo(...q); }); ctx.stroke(); ctx.restore(); };
      const seen = (line) => line.some((p) => { const [x, y] = go.worldToScreen(p[0], p[1], w, h); return x > -200 && x < w + 200 && y > -200 && y < h + 200; });
      for (const [, line] of around.more) if (seen(line)) path(line, 'rgba(255,255,255,.55)', 1.5);
      for (const [, line] of around.built) if (seen(line)) path(line, 'rgba(255,255,255,.95)', 2.5);
      for (const r of L.lines) if (r.id !== cur) path(r.line, 'rgba(94,242,255,.6)', 3.5);
      names(ctx, w, h); path(L.line, START, 4.5); if (next) path(next.line, NEXT, 3, [8, 6]);
      ctx.fillStyle = 'rgba(255,255,255,.8)'; for (const s of L.sources) for (const it of s.items || []) if (Number.isFinite(it[2])) { const [x, y] = go.worldToScreen(it[2], it[3], w, h); ctx.fillRect(x - 1.5, y - 1.5, 3, 3); } // where the photos were taken
      for (const p of pins().sort((a, b) => !!a.name - !!b.name)) { const [x, y] = go.worldToScreen(...(held?.key === p.key ? held.at : p.at), w, h); pin(x, y, p.color, p.name, p.key.startsWith('way') && !p.name ? 4.5 : held?.key === p.key ? 9 : 7, true); }
    },
    hit(sx, sy, w, h) { if (adding || busy) return null; let best = null, bd = GRAB; for (const p of pins()) { const [x, y] = go.worldToScreen(...p.at, w, h), d = Math.hypot(x - sx, y - sy); if (d < bd) { bd = d; best = p.key; } } return best; },
    move(key, la, lo) { held = { key, at: key.startsWith('way') ? [la, lo] : onLine(L.line, [la, lo]).at }; queueDraw(); },
    drop(key) { // from the flat map, and from the 3D level
      const at = held?.key === key ? held.at : null; held = null; if (!at) { queueDraw(); return; } const [kind, sid] = key.split(':');
      if (kind === 'way' && !next && (Number(sid) === 0 || Number(sid) === waysNow().length - 1)) moveEnd(Number(sid), at); else if (kind === 'way') reroute(movedWays(waysNow(), Number(sid), at, next?.add ? next.line.map((p) => [...p, 0, 0]) : L.line)); else { L.checkpoint.find((r) => r.id === sid).at = ll(at); save({}, 'Moved.'); }
    },
    tap(la, lo) {
      if (!L || !adding || busy) return; if (adding === 'road') { addRoad([la, lo]); return; } if (adding !== 'via') { placeAt([la, lo]); return; }
      adding = ''; const ways = waysNow(), s = onLine(L.line, [la, lo]).s, k = ways.findIndex((p, i) => i > 0 && (i === ways.length - 1 || onLine(L.line, p).s > s)); reroute([...ways.slice(0, k), [la, lo], ...ways.slice(k)]);
    },
  };

  // @sec: what the buttons do
  const sourceOf = (e) => { const li = e.target.closest('[data-source]'); return li && L.sources.find((s) => s.id === li.dataset.source); }, tell = (s, o, done = 'Kept.') => act({ do: 'source', step: 'change', source: s.id, ...o }, done), hint = (text) => { const p = $('[data-hint]'); if (p) p.textContent = text; };
  let from = 0;
  const DO = {
    start: async () => { try { go.showBatch(await post('/api/batch', { do: 'start' })); } catch (e) { say(e.message, true); } }, keep: () => document.activeElement?.blur?.(), undo: async () => { const was = cur, ok = await act({ do: 'undo' }, 'Taken back.'); if (!ok) return; if (L.roads.length > 1) say(`Taken back: ${L.road.name}.`); if (cur !== was) { go.fitPoints(L.line.map((p) => [p[0], p[1]])); ground?.look(L.line); queueDraw(); } go.reload(); } /* it may have been about another road, which is then shown */, 'as-built': () => act({ do: 'move', road: L.road.id, back: true }, 'As it was built.').then((ok) => { if (ok) go.reload(); }),
    'see-3d': () => { flat = false; if (!ground) startGround(); show(); }, 'see-map': () => { flat = true; ground?.close(); ground = null; say(''); show(); go.fitPoints(L.line.map((p) => [p[0], p[1]])); },
    leave: () => go.leave(), 'add-stop': () => { adding = 'stop'; show(); }, 'add-via': () => { adding = 'via'; show(); }, 'add-road': () => { adding = 'road'; from1 = null; show(); }, 'drop-road': () => { if (confirm(`Take ${L.road.name} out of this level? Its checkpoints and runs go too.`)) act({ do: 'build', drop: L.road.id, lidar: L.lidar }, 'On the list below. It takes some minutes.'); },
    off: (e) => { const sid = e.target.closest('[data-spot]').dataset.spot; L.checkpoint = L.checkpoint.filter((r) => r.id !== sid || !mine(r)); L.run = L.run.filter((r) => (r.start !== sid && r.end !== sid) || !mine(r)); save({}, 'Removed.'); },
    forget: () => { asked++; next = null; say(''); show(); }, build: async () => { if (await act({ do: 'build', waypoints: next.ways.map(ll), ...(next.add ? { add: next.add } : { road: L.road.id, keep: next.keep }), lidar: L.lidar }, 'On the list below. It takes some minutes.')) { next = null; show(); } }, rebuild: () => act({ do: 'build', lidar: L.lidar }, 'On the list below. It takes some minutes.'),
    delete: async () => { if (!confirm(`Delete ${L.name}? Its folder in the game goes, the files of its sources stay.`)) return; try { await post('/api/delete-track', { id }); await go.reload(); go.leave(); } catch (e) { say(e.message, true); } },
    folder: async () => { try { const o = await post('/api/level', { id, do: 'folder' }); say(o.shown ? `Opened ${o.folder}` : o.folder); } catch (e) { say(e.message, true); } }, again: async () => { await load(); show(); say(L.found.length ? '' : 'Nothing new in the folder.'); },
    take: (e) => { const li = e.target.closest('li'); act({ do: 'source', step: 'add', kind: li.dataset.kind, file: li.dataset.file }, 'Added. Say who made it and whether they agree.'); },
    open: (e) => { const s = sourceOf(e); opened = opened === s.id ? '' : s.id; show(); }, 'take-off': (e) => act({ do: 'source', step: 'remove', source: sourceOf(e).id }, 'Off the list. The file is still in the folder.'),
    'clip-from': () => { from = $('.lv-film video').currentTime; hint(`From ${from.toFixed(1)} s. Go on to where it ends and press "Use up to here".`); },
    'clip-to': (e) => { const s = sourceOf(e), to = $('.lv-film video').currentTime; tell(s, { clips: [...(s.clips || []), { from: +from.toFixed(1), to: +to.toFixed(1) }] }); from = 0; },
    'cut-clips': (e) => { const s = sourceOf(e); tell(s, { clips: s.clips.filter((_, i) => i !== Number(e.target.dataset.i)) }); }, 'cut-cover': (e) => { const s = sourceOf(e); tell(s, { cover: s.cover.filter((_, i) => i !== Number(e.target.dataset.i)) }); }, cover: (e) => coverIt(sourceOf(e)),
  };
  /* draw a box over a title, for as long as it stands there */
  function coverIt(s) {
    const film = $('.lv-film'), v = film.querySelector('video'), box = film.querySelector('i'), t0 = +v.currentTime.toFixed(1); v.pause(); v.controls = false; film.classList.add('drawing'); hint('Draw a box over the writing.');
    const frac = (e) => { const r = v.getBoundingClientRect(); return [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))]; }; let a = null, b = null;
    film.onpointerdown = (e) => { e.preventDefault(); a = b = frac(e); film.setPointerCapture(e.pointerId); };
    film.onpointermove = (e) => { if (!a) return; b = frac(e); Object.assign(box.style, { left: `${Math.min(a[0], b[0]) * 100}%`, top: `${Math.min(a[1], b[1]) * 100}%`, width: `${Math.abs(a[0] - b[0]) * 100}%`, height: `${Math.abs(a[1] - b[1]) * 100}%` }); box.hidden = false; };
    film.onpointerup = () => {
      if (!a || Math.abs(a[0] - b[0]) < 0.01 || Math.abs(a[1] - b[1]) < 0.01) { a = null; return; }
      film.onpointerdown = film.onpointermove = film.onpointerup = null; film.classList.remove('drawing'); v.controls = true; const cover = { box: [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])].map((n) => +n.toFixed(3)) };
      hint('How long does it stand there?'); const row = document.createElement('div'); row.className = 'lv-acts'; row.innerHTML = '<button type="button" class="ow-chip">The whole video</button><button type="button" class="ow-chip">From here until where I press this</button>'; film.after(row);
      row.children[0].onclick = () => tell(s, { cover: [...(s.cover || []), cover] }); row.children[1].onclick = () => { const to = +v.currentTime.toFixed(1); if (to <= t0) { hint('Play on to where the writing is gone, then press again.'); return; } tell(s, { cover: [...(s.cover || []), { ...cover, from: t0, to }] }); };
    };
  }
  el.addEventListener('click', (e) => { const b = e.target.closest('[data-do]'); if (b && !busy) DO[b.dataset.do]?.(e); });
  el.addEventListener('input', (e) => { if (e.target.matches('.lv-rows input:not([type=checkbox]), .lv-name') && !typing) { typing = true; tellState(); } });
  el.addEventListener('focusout', () => setTimeout(() => { if (typing && !busy) { typing = false; tellState(); } })); // typed and put back: nothing to save
  el.addEventListener('submit', (e) => { e.preventDefault(); act({ do: 'source', step: 'add', kind: 'video', url: e.target.querySelector('input').value.trim() }, 'Added. Say who filmed it, and ask them for the original file.'); });
  el.addEventListener('change', async (e) => {
    const t = e.target, k = t.dataset.k, spot = t.closest('li[data-spot]'), run = t.closest('[data-run]');
    if (k) tell(sourceOf(e), { [k]: k === 'use' ? t.checked : t.value }); else if ('keep' in t.dataset) next.keep = t.checked;
    else if ('online' in t.dataset) { try { await post('/api/online', { id, online: t.checked }); L.online = t.checked; go.reload(); say(t.checked ? 'Online play is on.' : 'Online play is off.'); } catch (x) { t.checked = !t.checked; say(x.message, true); } }
    else if ('road' in t.dataset) { cur = t.value; next = null; adding = ''; await load(); show(); go.fitPoints(L.line.map((p) => [p[0], p[1]])); ground?.look(L.line); queueDraw(); }
    else if (t.classList.contains('lv-name')) save({ name: t.value }, 'Renamed.');
    else if (t.dataset.end) save({ road: L.road.id, top: L.top, bottom: L.bottom, [t.dataset.end]: t.value }, 'Renamed.');
    else if (spot) { const r = L.checkpoint.find((q) => q.id === spot.dataset.spot); r.name = t.value.trim() || r.name; save({}, 'Renamed.'); }
    else if (run) { const r = L.runs.find((q) => q.id === run.dataset.run), pair = (q) => (q.start || 'top') === r.from.id && (q.end || 'bottom') === r.to.id && mine(q); L.run = [...L.run.filter((q) => !pair(q)), { id: r.id, name: t.value.trim(), start: r.from.id, end: r.to.id, ...on() }]; save({}, 'Renamed.'); }
  });
  /* the picture of the heights: tap to place, drag a mark to move it */
  el.addEventListener('pointerdown', (e) => {
    const svg = e.target.closest('.lv-profile'); if (!svg || busy) return; const at = (q) => { const r = svg.getBoundingClientRect(); return along(L.line, Math.min(1, Math.max(0, (q.clientX - r.left) / r.width)) * L.line.at(-1)[3]); };
    if (adding === 'stop') { placeAt(at(e)); return; }
    const g = e.target.closest('[data-spot]'); if (!g) return; e.preventDefault(); svg.setPointerCapture(e.pointerId); const x0 = e.clientX, wide = svg.getBoundingClientRect().width;
    svg.onpointermove = (q) => { const p = at(q); api.move(g.dataset.spot, p[0], p[1]); g.setAttribute('transform', `translate(${(q.clientX - x0) / wide * 1000} 0)`); }; svg.onpointerup = () => { svg.onpointermove = svg.onpointerup = null; api.drop(g.dataset.spot); };
  });
  return api;
}
