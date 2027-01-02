/* Asking for roads: anybody marks the top, the bottom and the checkpoints of the roads they want on the Overworld's map and sends the list to whoever builds the levels.
   Nothing is stored anywhere but in their own browser: the list travels inside the link they send (overworld_asked.js), or in a file. The other end is overworld_inbox.js.
   request.html is the address to give away. Loaded by overworld.js with ?ask=1. */
import { along, heightsPicture, onLine } from './overworld_level.js';
import { analyzeElevationProfile, smartRoadName } from './game/tracks/registry.js';
import { MOST_POINTS, MOST_ROADS, MOST_STOPS, fileText, findLists, heading, likest, measured, metres, pack, streetView, textLine, lineText, thinned, together, unpack } from './overworld_asked.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const START = '#5ef2ff', END = '#f2c230', STOP = '#ffffff', LOOK = '#ff9d8a', GRAB = 24, ON_ROAD = 60, DRAFT = 'overworld-ask', PATIENCE = 8000; // colours as on the map; how near the pointer picks a pin up (px); how far from the road still means the road (m); how long a map service may take (ms)
const ask = async (u) => (await fetch(u, { signal: AbortSignal.timeout(PATIENCE) })).json();
const miles = (m) => (m < 320 ? `${Math.round(m * 3.28084 / 10) * 10} ft` : `${(m / 1609.344).toFixed(1)} mi`), feet = (m) => `${Math.round(m * 3.28084).toLocaleString('en-US')} ft`;
const fresh = () => ({ name: '', named: false, note: '', points: [], line: [], length: 0, drop: 0, say: '', warn: false, again: false, turned: false, back: false, heights: null, read: false }); // turned: which way it goes is settled, so it is not turned around by itself; back: it goes from the second tap to the first; heights: [[lat, lon, height, metres down it], ..], read: they were asked for
const copyOf = (r) => { const named = r.name !== 'Road without a name'; return { ...fresh(), ...r, turned: true, named, name: named ? r.name : '' }; };

/// Put the points between top and bottom in the order in which the road passes them, and the checkpoints on the road itself. off: a checkpoint the road no longer passes.
export function settle(points, line) {
  if (line.length < 2 || points.length < 2) return points;
  const far = measured(line), mid = points.slice(1, -1).map((p) => { const q = onLine(far, p.at), on = q.off <= ON_ROAD; return { p: { ...p, at: p.stop && on ? q.at : p.at, off: p.stop && !on }, s: q.s }; });
  const end = (p, at) => (metres(p.at, at) <= ON_ROAD ? { ...p, at } : p);
  return [end(points[0], line[0]), ...mid.sort((a, b) => a.s - b.s).map((q) => q.p), end(points.at(-1), line.at(-1))];
}

/** go = { pane, fitPoints(points), queueDraw(), worldToScreen(lat, lon, w, h), drape(roads), tracks() the levels there are, showMap(), inUS(lat, lon), build(code) or nothing: on George's own computer, to the page that builds the list }. The page draws with draw() and tells it of the pointer, as with overworld_level.js. */
export function createAsk(go) {
  const { pane, queueDraw } = go, el = document.createElement('div'); el.className = 'lv ask'; pane.replaceChildren(el);
  let adding = false, list = { by: '', note: '', roads: [fresh()] }, cur = 0, look = null, held = null, asked = 0, lent = false, said = '', link = ''; // adding: one road after another, two taps each; cur: the road that is open; look: a tapped spot { at, s, off }; lent: the list came with a link, so the own draft stays as it is; link: made ahead, as a phone shares only right after a tap
  const $ = (q) => el.querySelector(q), road = () => list.roads[cur], good = () => list.roads.filter((r) => r.points.length > 1);

  // @sec: keeping it
  const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch { /* not kept */ } return null; };
  let packing = 0;
  async function keep() {
    const mine = ++packing, has = good().length > 0, code = has ? await pack({ ...list, roads: good().map((r) => ({ ...r, name: r.name.trim() || 'Road without a name' })) }) : ''; if (mine !== packing) return;
    link = has ? `${new URL('request.html', location.href).href.split(/[?#]/)[0]}#r=${code}` : '';
    if (lent) history.replaceState(history.state, '', `${location.pathname}${location.search}${has ? `#r=${code}` : ''}`); else store(DRAFT, code);
    for (const b of el.querySelectorAll('[data-send]')) b.disabled = !has;
  }
  const take = (got) => { adding = false; list = { by: got.by, note: got.note, roads: got.roads.map(copyOf) }; cur = 0; look = null; };

  // @sec: the road between the points
  async function reroute(r = road(), told = '') {
    look = null; Object.assign(r, { say: '', warn: false, again: false, line: [], length: 0, drop: 0, heights: null, read: true }); keep(); // the line of the points before is not that of these
    if (r.points.length < 2) { show(); return; }
    const mine = r.asked = ++asked, still = () => r.asked === mine && list.roads.includes(r), ways = r.points.filter((p, i, all) => i === 0 || i === all.length - 1 || p.way); r.say = 'Looking up the road…'; show();
    let line = null, name = '';
    try {
      const u = `https://router.project-osrm.org/route/v1/driving/${ways.map((p) => `${p.at[1].toFixed(5)},${p.at[0].toFixed(5)}`).join(';')}?overview=full&geometries=geojson&steps=true&continue_straight=true`, j = await ask(u), way = j.routes?.[0], c = way?.geometry?.coordinates;
      if (c?.length > 1) { line = textLine(lineText(thinned(c.map(([lo, la]) => [la, lo]), 3))); name = smartRoadName(way, j.waypoints); }
    } catch { /* said below */ }
    if (!still()) return;
    const lost = line && [r.points[0], r.points.at(-1)].some((p, i) => metres(p.at, line.at(-i)) > 150);
    r.line = line || []; r.length = line ? measured(line).at(-1)[3] : 0; r.drop = 0; if (line && !lost) r.points = settle(r.points, line); if (!r.named) r.name = name;
    const notes = []; if (!line) { r.again = true; notes.push('The road could not be looked up just now. Your points are kept, and you can send them.'); } if (lost) notes.push('There is no public road right at your top or bottom. Drag it onto the road.');
    if (![r.points[0], r.points.at(-1)].every((p) => go.inUS(...p.at))) notes.push('This is outside the United States, where no level can be built yet.');
    const like = line && known(r.line); if (like) notes.push(like);
    if (line) {
      r.say = 'Reading the heights…'; show(); keep(); const h = await readHeights(r), prof = h && analyzeElevationProfile(h);
      if (!still()) return; if (!prof) { r.again = true; notes.push('Its heights could not be read just now.'); } else { r.drop = prof.drop_m; if (prof.drop_m < -15 && !r.turned) { r.turned = true; r.back = !r.back; r.points.reverse(); reroute(r, 'Turned around, so that it goes down.'); return; } if (prof.drop_m < 0) notes.push(`It goes uphill, ${feet(-prof.drop_m)}. Press "Turn it around".`); else if (prof.drop_m < 15) notes.push('It hardly goes downhill. Roads here start high and end low.'); }
    }
    if (r.points.some((p) => p.off)) notes.push('A checkpoint is no longer on the road. Drag it there or remove it.');
    r.say = [told, ...notes].filter(Boolean).join(' '); r.warn = notes.length > 0; show(); keep();
  }
  /** The heights along a road, at up to 60 places. They are not in the link, so a list that was opened has them looked up when a road is shown. */
  async function readHeights(r) {
    const line = r.line, far = measured(line), n = Math.min(60, Math.max(2, Math.ceil(far.at(-1)[3] / 60))), at = Array.from({ length: n }, (_, i) => { const s = far.at(-1)[3] * i / (n - 1), p = along(far, s); return [p[0], p[1], 0, s]; }); r.read = true;
    try { const h = (await ask(`https://api.open-meteo.com/v1/elevation?latitude=${at.map((p) => p[0].toFixed(5)).join(',')}&longitude=${at.map((p) => p[1].toFixed(5)).join(',')}`)).elevation; if (h?.length !== n || !h.every(Number.isFinite) || r.line !== line) return null; return (r.heights = at.map((p, i) => [p[0], p[1], h[i], p[3]])); } catch { return null; }
  }
  const graph = (r) => { if (!r.heights) return ''; const far = measured(r.line); return heightsPicture(r.heights, r.points.filter((p) => p.stop && !p.off).map((p, i) => ({ id: i, name: p.name || 'Checkpoint', s: onLine(far, p.at).s })).concat(look && look.off <= ON_ROAD ? [{ id: 'here', name: 'Here', s: look.s, color: LOOK }] : []), feet, miles); };
  /** Is it there already? The page's own list of levels has their roads only roughly, so this is a hint, and whoever builds them has the exact check. */
  function known(line) { const q = likest(line, go.tracks().filter((t) => t.path_ll?.length > 1).map((t) => ({ name: t.name, line: t.path_ll })), 120); return q && ['same', 'part'].includes(q.kind) && !q.up ? 'This road is there already. Send it if you want other checkpoints on it.' : ''; }

  // @sec: the pane
  const link2 = (at, deg, text = 'Street View') => `<a class="ow-chip" href="${esc(streetView(at, deg))}" target="_blank" rel="noopener noreferrer">${text}</a>`;
  /** Which way the road goes at a point. */
  const down = (r, at) => { if (r.line.length < 2) return null; const far = measured(r.line), s = onLine(far, at).s, k = Math.max(1, far.findIndex((p) => p[3] > s + 5)); return heading(far[k - 1], far[k]); };
  function rows(r) {
    const far = measured(r.line), last = r.points.length - 1;
    return r.points.map((p, i) => { const end = i === 0 ? 'Top' : i === last && i ? 'Bottom' : p.stop ? 'Checkpoint' : ''; return `<li data-i="${i}"><i class="lv-dot ${i === 0 ? '' : i === last ? 'end' : p.stop ? 'stop' : 'way'}"></i>${end ? `<input value="${esc(p.name)}" placeholder="${end}${p.stop ? ', name it' : ''}" maxlength="60" aria-label="Name of the ${end.toLowerCase()}">` : '<b>Goes through here</b>'}
      ${p.off ? '<small class="bad">not on the road</small>' : i && r.line.length > 1 ? `<small>${miles(onLine(far, p.at).s)}</small>` : ''}${link2(p.at, down(r, p.at))}${i && i < last ? '<button type="button" class="ow-chip" data-do="off">Remove</button>' : ''}</li>`; }).join('');
  }
  function spot(r) {
    const full = r.points.length >= MOST_POINTS, stops = r.points.filter((p) => p.stop).length, on = look.off <= ON_ROAD;
    return `<div class="lv-next"><b>${on ? `On the road, ${miles(look.s)} down` : 'The spot you tapped'}</b><div class="lv-acts">${link2(look.at, on ? down(r, look.at) : null, 'Look around in Street View')}
      ${!on && list.roads.length < MOST_ROADS ? '<button type="button" class="ow-btn" data-do="from">Start another road here</button>' : ''}${on && stops < MOST_STOPS && !full ? '<button type="button" class="ow-btn" data-do="stop">Checkpoint here</button>' : ''}${!on && !full ? '<button type="button" class="ow-btn" data-do="via">Send the road through here</button>' : ''}</div></div>`;
  }
  function open(r) {
    const n = r.points.length, hint = adding && n < 2 ? (n ? 'Now tap its <b>bottom</b>.' : 'Tap the <b>top</b> of the next road, then its <b>bottom</b>. Go on like this for as many as you want.') : n === 0 ? 'Find your road on the map, then tap its <b>top</b>, where the run starts.' : n === 1 ? 'Now tap its <b>bottom</b>, where the run ends.' : 'Tap the road to add a checkpoint, or any spot to look at it in Street View. Drag a point to move it.';
    return `<section><input class="lv-name" value="${esc(r.name)}" placeholder="${n > 1 ? 'Name of this road' : adding ? `Road ${list.roads.length}` : 'New road'}" maxlength="80" aria-label="Name of this road">
      <p class="lv-note">${hint}</p>${adding && n < 2 ? '<div class="lv-acts"><button type="button" class="ow-btn primary" data-do="done">Done</button><button type="button" class="ow-btn" data-do="undo">Undo the last tap</button></div>' : ''}${look && n > 1 ? spot(r) : ''}${n > 1 && r.length ? `<p class="ow-meta">${miles(r.length)}${r.drop > 0 ? ` · ${feet(r.drop)} drop` : ''}</p>${graph(r)}` : ''}${r.say ? `<p class="ow-verdict${r.warn ? ' warn' : ''}">${esc(r.say)}</p>` : ''}
      ${r.again ? '<div class="lv-acts"><button type="button" class="ow-btn" data-do="again">Try again</button></div>' : ''}${n ? `<ul class="lv-rows">${rows(r)}</ul>` : ''}${n > 1 ? `<label class="ow-field"><span>Anything to know about this road?</span><input data-note value="${esc(r.note)}" maxlength="400" placeholder="Rough patch, gate, best time of day"></label>` : ''}
      <div class="lv-acts">${n > 1 && list.roads.length < MOST_ROADS ? '<button type="button" class="ow-btn" data-do="more">Add more roads</button>' : ''}${n > 1 ? '<button type="button" class="ow-btn" data-do="turn">Turn it around</button>' : ''}${n > 1 || (!adding && (n || list.roads.length > 1)) ? '<button type="button" class="ow-btn ghost" data-do="drop">Remove this road</button>' : ''}</div></section>`;
  }
  /** Which of the roads will be one level, said before they are sent. */
  let groups = null, groupsOf = ''; function close() {
    const all = good().filter((r) => r.line.length > 1), key = all.map((r) => `${r.line.length}/${r.line[0]}/${r.line.at(-1)}`).join(); if (key !== groupsOf) { groupsOf = key; groups = together(all.map((r) => r.line)).filter((g) => g.length > 1).map((g) => g.length); }
    return groups?.length ? `<p class="lv-note">${groups.length === 1 && groups[0] === good().length ? `These ${groups[0]} roads are close together, so they can become one level.` : `${groups.map((n) => `${n} roads`).join(' and ')} are close together, so they can become one level${groups.length > 1 ? ' each' : ''}.`}</p>` : '';
  }
  const row = (r, i) => (i === cur ? '' : `<li><button type="button" class="lv-fold" data-do="open" data-road="${i}">${esc(r.name || 'Road without a name')}<small>${[r.warn ? 'Needs a look' : '', r.length ? miles(r.length) : '', r.drop > 0 ? `${feet(r.drop)} drop` : '', ((n) => (n ? `${n} checkpoint${n > 1 ? 's' : ''}` : ''))(r.points.filter((p) => p.stop).length)].filter(Boolean).join(' · ') || 'Not finished'}</small></button></li>`);
  function show() {
    const now = road(), was = now.line; if (was.length > 1 && !now.read) readHeights(now).then((h) => { if (now.line !== was) return; if (!h) Object.assign(now, { again: true, warn: true, say: [now.say, 'Its heights could not be read just now.'].filter(Boolean).join(' ') }); if (road() === now) show(); });
    const top = pane.scrollTop, a = document.activeElement, at = el.contains(a) && a.matches('input, textarea') ? [a.closest('li')?.dataset.i, a.className, a.name, a.selectionStart, 'note' in a.dataset] : null, n = good().length;
    el.innerHTML = `${lent ? `<p class="lv-note">You opened a list${list.by ? ` from ${esc(list.by)}` : ''}. Change what you like and send it on.${store(DRAFT) ? ' <button type="button" class="ow-chip" data-do="own">Back to my own list</button>' : ''}</p>` : ''}
      ${open(road())}${list.roads.length > 1 ? `<section><h2>${adding ? 'Your roads' : 'Your other roads'}</h2>${close()}<ul class="lv-rows">${list.roads.map(row).join('')}</ul></section>` : ''}
      ${n ? `<section><h2>Send ${n === 1 ? 'your road' : `your ${n} roads`}</h2><label class="ow-field"><span>Your name</span><input name="by" value="${esc(list.by)}" maxlength="60" autocomplete="nickname"></label><label class="ow-field"><span>Message</span><input name="msg" value="${esc(list.note)}" maxlength="600"></label>
      <button type="button" class="ow-btn primary ask-send" data-send data-do="send"${link ? '' : ' disabled'}>${navigator.share ? 'Send' : 'Copy the link'}</button><div class="lv-acts">${navigator.share ? '<button type="button" class="ow-chip" data-send data-do="copy">Copy the link</button>' : ''}<button type="button" class="ow-chip" data-send data-do="file">Save as a file</button></div>${go.build ? '<button type="button" class="ow-btn ask-send" data-send data-do="build">Build it in Manage</button>' : ''}
      <p class="ow-status"${said ? '' : ' hidden'} role="status">${esc(said)}</p><p class="lv-note">The link holds your whole list. Send it to the person who gave you this page. Nothing is sent by itself, and your list stays in this browser.</p></section>` : ''}
      <section><p class="lv-note">Have a list as a link or a file? <label class="ow-chip ask-file">Open a file<input type="file" accept=".json,application/json" hidden></label></p>
      <p class="lv-note">Street View opens at Google Maps, only to help you find your way. None of its pictures go into the game. Please mark roads from what you know and from this map, not by copying Google's.</p></section>`;
    document.getElementById('ow-peek').innerHTML = `<div class="ow-card-body"><h3>${esc(road().name || 'New road')}</h3><div class="ow-meta">${road().points.length === 0 ? 'Tap its top' : road().points.length === 1 ? 'Tap its bottom' : look ? 'Pull this up to see what you can do here' : road().length ? miles(road().length) : ''}</div></div>`;
    pane.scrollTop = top; if (at) [...el.querySelectorAll('input')].find((q) => q.closest('li')?.dataset.i === at[0] && q.className === at[1] && q.name === at[2] && ('note' in q.dataset) === at[4])?.focus({ preventScroll: true }); queueDraw();
  }
  const say = (text) => { said = text; const p = $('.ow-status'); if (p) { p.textContent = text; p.hidden = !text; } };

  // @sec: what the buttons do
  async function copy() { try { await navigator.clipboard.writeText(link); say('Copied. Paste it into a message.'); } catch { say('Your browser did not let the page copy. Use "Save as a file".'); } }
  function saveFile() { const a = document.createElement('a'), u = URL.createObjectURL(new Blob([fileText({ ...list, roads: good() })], { type: 'application/json' })); a.href = u; a.download = `roads${list.by ? `-${list.by.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}` : ''}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(u), 10000); say('Saved. Attach the file to a message.'); }
  const frame = () => { const r = road(); if (r.points.length > 1) go.fitPoints(r.line.length > 1 ? r.line : r.points.map((p) => p.at)); };
  /** Put a point between top and bottom where the road passes it. */
  const insert = (p) => { const r = road(), far = r.line.length > 1 ? measured(r.line) : null, s = far && onLine(far, p.at).s; let k = far ? r.points.findIndex((q, i) => i > 0 && (i === r.points.length - 1 || onLine(far, q.at).s > s)) : r.points.length - 1; r.points.splice(k, 0, { name: '', stop: false, way: false, ...p }); return k; };
  /** Ready for the next road: its top and bottom are the next two taps. */
  function next() { list.roads = list.roads.filter((r) => r.points.length); list.roads.push(fresh()); cur = list.roads.length - 1; look = null; adding = true; show(); pane.scrollTop = 0; go.showMap(); }
  /** No more roads for now: one that was only begun goes. */
  function stop() { adding = false; if (road().points.length < 2 && list.roads.length > 1) { list.roads.splice(cur, 1); cur = Math.max(0, list.roads.length - 1); } look = null; }
  function tapAt(at) {
    const r = road(); r.points.push({ at, name: '', stop: false, way: false }); if (r.points.length < 2) { show(); return; }
    if (adding && list.roads.length < MOST_ROADS) { list.roads.push(fresh()); cur = list.roads.length - 1; } else adding = false; reroute(r);
  }
  const DO = {
    open: (e) => { const r = list.roads[Number(e.target.closest('[data-road]').dataset.road)]; stop(); cur = list.roads.indexOf(r); look = null; show(); frame(); }, more: () => next(), from: () => { const at = look.at; next(); tapAt(at); },
    done: () => { stop(); show(); keep(); frame(); }, undo: () => { const r = road(); if (!r.points.length) { if (list.roads.length < 2) return; list.roads.pop(); cur = list.roads.length - 1; } const q = road(), first = q.back ? q.points.at(-1) : q.points[0]; Object.assign(q, { ...fresh(), points: q.points.length > 1 ? [first] : [], asked: 0 }); show(); keep(); },
    drop: () => { const r = road(); if (r.points.length > 1 && !confirm(`Remove ${r.name || 'this road'} from your list?`)) return; adding = false; list.roads.splice(cur, 1); if (!list.roads.length) list.roads.push(fresh()); cur = Math.min(cur, list.roads.length - 1); look = null; show(); keep(); frame(); },
    again: () => reroute(), turn: () => { const r = road(); r.turned = true; r.back = !r.back; r.points.reverse(); reroute(); }, off: (e) => { const r = road(), [p] = r.points.splice(Number(e.target.closest('li').dataset.i), 1); if (p.way) reroute(); else { if (!r.points.some((q) => q.off)) r.say = r.say.replace(/ ?A checkpoint is no longer.*$/, ''); show(); keep(); } },
    stop: () => { const k = insert({ at: look.at, stop: true }); look = null; show(); keep(); $(`li[data-i="${k}"] input`)?.focus(); }, via: () => { insert({ at: look.at, way: true }); reroute(); },
    send: async () => { if (!navigator.share) { copy(); return; } try { await navigator.share({ title: 'Roads to skate', url: link }); say('Handed over to your app.'); } catch (e) { if (e.name !== 'AbortError') copy(); } }, copy, file: saveFile, build: () => go.build(link.split('#r=')[1]),
    own: async () => { lent = false; try { take(await unpack(store(DRAFT))); } catch { take({ by: '', note: '', roads: [fresh()] }); } history.replaceState(history.state, '', location.pathname + location.search); show(); keep(); frame(); },
  };
  el.addEventListener('click', (e) => { const b = e.target.closest('[data-do]'); if (b && !b.disabled) DO[b.dataset.do]?.(e); });
  el.addEventListener('click', (e) => { const svg = e.target.closest('.lv-profile'), r = road(); if (!svg || r.line.length < 2) return; const b = svg.getBoundingClientRect(), far = measured(r.line), s = Math.min(1, Math.max(0, (e.clientX - b.left) / b.width)) * far.at(-1)[3]; look = { at: along(far, s).slice(0, 2), s, off: 0 }; show(); }); // a place in the picture of the heights is that place on the road
  el.addEventListener('input', (e) => {
    const t = e.target, r = road(), li = t.closest('li[data-i]'); if (t.type === 'file') return;
    if (li) r.points[Number(li.dataset.i)].name = t.value; else if (t.name === 'by') list.by = t.value; else if (t.name === 'msg') list.note = t.value; else if ('note' in t.dataset) r.note = t.value; else if (t.classList.contains('lv-name')) { r.name = t.value; r.named = !!t.value.trim(); } queueDraw(); keep();
  });
  el.addEventListener('change', async (e) => { if (e.target.type !== 'file') return; const f = e.target.files[0]; if (!f) return; const { lists, bad } = f.size > 600000 ? { lists: [], bad: ['This file is too large.'] } : await findLists(await f.text()); if (!lists.length) { alert(bad[0]); return; } lent = true; take(lists[0]); show(); keep(); all(); missing(); });
  /** Roads whose line is not known yet, one after another: looked up again when a list is opened. */
  const missing = async () => { for (const r of [...list.roads]) if (r.points.length > 1 && r.line.length < 2) await reroute(r); };
  const all = () => { const pts = good().flatMap((r) => (r.line.length > 1 ? r.line : r.points.map((p) => p.at))); if (pts.length) go.fitPoints(pts); return pts.length > 0; };

  // @sec: what the page asks
  const pins = () => road().points.map((p, i, a) => ({ key: `p:${i}`, at: p.at, name: p.name || (i === 0 ? 'Top' : i === a.length - 1 ? 'Bottom' : p.stop ? 'Checkpoint' : ''), color: i === 0 ? START : i === a.length - 1 ? END : p.off ? LOOK : STOP, r: p.stop || !i || i === a.length - 1 ? 7 : 4.5 }));
  return {
    /** Opens what came with the address, else what was begun here before. -> whether there is something to show on the map. */
    async open() {
      const code = /^#r=([zj][\w-]+)/.exec(location.hash)?.[1], draft = store(DRAFT);
      if (code) { try { take(await unpack(code)); lent = true; } catch (e) { alert(e.message); } } if (!lent && draft) { try { take(await unpack(draft)); } catch { /* begins anew */ } }
      show(); keep(); missing(); return all();
    },
    close() { pane.replaceChildren(); },
    draw(ctx, w, h, pin) {
      const path = (line, color, wide) => { ctx.save(); ctx.lineJoin = ctx.lineCap = 'round'; ctx.beginPath(); line.forEach((p, i) => { const q = go.worldToScreen(p[0], p[1], w, h); if (i) ctx.lineTo(...q); else ctx.moveTo(...q); }); ctx.strokeStyle = 'rgba(9, 15, 30, .85)'; ctx.lineWidth = wide + 3; ctx.stroke(); ctx.strokeStyle = color; ctx.lineWidth = wide; ctx.stroke(); ctx.restore(); };
      const lineOf = (r) => (r.line.length > 1 ? r.line : r.straight?.[0] === r.points[0].at && r.straight[1] === r.points.at(-1).at ? r.straight : (r.straight = r.points.map((p) => p.at))), others = list.roads.filter((r, i) => i !== cur && r.points.length > 1), roads = others.map((r) => ({ pts: lineOf(r), color: '#a6f5ff', wide: 3.5, strong: 0.85 })); if (road().points.length > 1) roads.push({ pts: lineOf(road()), color: START, wide: 4.5, strong: 1 });
      if (!go.drape?.(roads)) for (const q of roads) path(q.pts, q.color, q.wide);
      for (const r of others) { const q = go.worldToScreen(...r.points[0].at, w, h); pin(q[0], q[1], STOP, r.name, 5, true); } if (look) { const [x, y] = go.worldToScreen(...look.at, w, h); pin(x, y, LOOK, 'Here', 6, true); }
      for (const p of pins()) { const [x, y] = go.worldToScreen(...(held?.key === p.key ? held.at : p.at), w, h); pin(x, y, p.color, p.name, held?.key === p.key ? 9 : p.r, true); }
    },
    hit(sx, sy, w, h) { let best = null, bd = GRAB; for (const p of pins()) { const [x, y] = go.worldToScreen(...p.at, w, h), d = Math.hypot(x - sx, y - sy); if (d < bd) { bd = d; best = p.key; } } return best; },
    move(key, la, lo) { held = { key, at: [la, lo] }; queueDraw(); },
    drop(key) {
      const at = held?.key === key ? held.at : null; held = null; if (!at) { queueDraw(); return; } const r = road(), i = Number(key.split(':')[1]), p = r.points[i]; if (!p) return; p.at = at;
      if (p.stop && r.line.length > 1) { const q = onLine(measured(r.line), at); if (q.off <= ON_ROAD) { p.at = q.at; const was = p.way; p.way = false; if (!was) { r.points = settle(r.points, r.line); if (!r.points.some((o) => o.off)) r.say = r.say.replace(/ ?A checkpoint is no longer.*$/, ''); show(); keep(); return; } } else p.way = true; } // off the road: the road comes to it
      if (r.points.length > 1) reroute(); else show();
    },
    tap(la, lo) {
      const r = road(), at = [la, lo]; if (r.points.length < 2) { tapAt(at); return; }
      const px = ((a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) / 111)(go.worldToScreen(la, lo, 0, 0), go.worldToScreen(la + 0.001, lo, 0, 0)), near = (o) => (o.line.length > 1 ? onLine(measured(o.line), at).off * px : Infinity), other = near(r) > GRAB && list.roads.findIndex((o) => o !== r && near(o) < GRAB); if (other !== false && other >= 0) { cur = other; look = null; show(); return; } // another road of the list: that one opens
      const q = r.line.length > 1 ? onLine(measured(r.line), at) : { off: Infinity, s: 0, at }; look = { at: q.off <= ON_ROAD ? q.at : at, s: q.s, off: q.off }; show(); pane.scrollTop = 0;
    },
    get list() { return list; }, get link() { return link; },
  };
}
