/* What others asked for (overworld_ask.js), on George's own computer: paste their messages or open their files, see at once which roads are new and which are there already, and build them all. What becomes of a build is said by the bar over it (overworld_builds.js).
   Every road is compared with every road of every level, exactly as built, and with the other requests. The page suggests what to do with one that is alike, and which go into one level; he can choose otherwise, also for roads further apart than it would suggest.
   Kept in this browser until taken off. Loaded by overworld.js where the page comes from `python tools/preview.py --serve`. */
import { away, height } from './game/core/units.js';
import { SF_ENTRY } from './game/tracks/registry.js';
import { TOGETHER, findLists, likest, measured, metres, pack, streetView, together, unpack } from './overworld_asked.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const KEPT = 'overworld-inbox', ll = (p) => `${p[0].toFixed(5)},${p[1].toFixed(5)}`, km = (m) => away(m, 0);
const inCity = (line) => { const [[s, w], [n, e]] = SF_ENTRY.areaBounds; return line.filter(([la, lo]) => la > s && la < n && lo > w && lo < e).length / line.length > 0.5; };

/// What a road that was asked for is, beside the levels and the other requests, and what can be done with it.
/// road: { key, name, points, line }; levels: [{ id, name, road, roadName, line }]; others: requests before it that are to be built, as { key, name, line, joins: whether this one can go into the same level }.
/// beside: the first request before it that is near it, directly or through others between them, and is to be built: { key, name, by, into: { id, name, there: it is built } of the level it goes into, or none when that is a new one }.
/// -> { say: [sentence], does: [[value, words], ..], best: value, hits: [the stretches that are there already], home: the level it is in already, whole }
/// longer: the roads (level/road) that a request before it makes longer already: that can be done once in a build.
export function judge(road, levels, others = [], longer = new Set(), beside = null) {
  const line = road.line.length > 1 ? road.line : null, say = [], does = [], hits = []; let home = null; const add = (v, words) => { if (!does.some((d) => d[0] === v)) does.push([v, words]); }; let best = '';
  if (!line) say.push('Its road could not be looked up when it was marked, so it is not compared with yours. Look at it on the map.');
  const ends = line && [line[0], line.at(-1)], stops = road.points.filter((p) => p.stop).length;
  if (line && inCity(line)) { say.push('It is in San Francisco, which is one level already with all its streets.'); best = 'leave'; }
  const at = line && likest(line, levels), as = line && likest(line, others);
  if (at) {
    const { of, up, kind } = at, name = of.roadName && of.roadName !== of.name ? `${of.roadName} in ${of.name}` : of.name, id = `${of.id}/${of.road}`; hits.push(...at.stretches); if (!up && ['same', 'part'].includes(kind)) home = { id: of.id, name: of.name, there: true };
    const holds = kind === 'longer' && !up && [of.line[0], of.line.at(-1)].every((p) => Math.min(...line.map((q) => metres(p, q)), nearestTo(p, line)) < 40);
    if (up && ['same', 'part', 'longer'].includes(kind)) { say.push(`It is ${name} the other way round, so mostly uphill.`); best ||= 'leave'; }
    else if (kind === 'same') { const more = measured(line).at(-1)[3] - at.metres; say.push(`You have this road: ${name}${more >= 150 ? `, all but ${km(more)} of it` : ''}.`); best ||= stops ? `marks:${id}` : 'leave'; if (stops) add(`marks:${id}`, `Only add its checkpoints to ${name}`); }
    else if (kind === 'part') { say.push(`It is a piece of ${name}. Its top and bottom can become checkpoints there, with no build.`); best ||= `stops:${id}`; add(`stops:${id}`, `Add its top, bottom and checkpoints to ${name}`); }
    else if (holds && !longer.has(id)) { say.push(`It is ${name}, but longer: ${km(at.metres)} of ${km(measured(line).at(-1)[3])} are built.`); best ||= `longer:${id}`; add(`longer:${id}`, `Make ${name} longer, today's run stays`); }
    else if (kind === 'near') say.push(`It is next to ${name}, but no part of it.`);
    else { if (holds) say.push('Another request makes that road longer already.'); say.push(`${km(at.metres)} of it are ${name}. As its own level that stretch would be there twice.`); best ||= `road:${of.id}`; }
    if (kind !== 'same' && kind !== 'part') add(`road:${of.id}`, `Another road in the level ${of.name}`);
  }
  if (as) {
    const { of, kind, up } = as; if (kind !== 'near') hits.push(...as.stretches);
    if (!up && ['same', 'part'].includes(kind)) { say.push(`${kind === 'same' ? 'The same road as' : 'A piece of'} ${of.name}${of.by ? ` from ${of.by}` : ''}, further up in this list.`); best ||= 'leave'; }
    else if (kind === 'near') { if (!beside) say.push(`It is next to ${of.name}, which is asked for too.`); } else { say.push(`It shares ${km(as.metres)} with ${of.name}${of.by ? ` from ${of.by}` : ''}, which is asked for too.`); best ||= of.joins ? `with:${of.key}` : ''; }
    if (of.joins) add(`with:${of.key}`, `In one level with ${of.name}`);
  }
  if (beside) { const to = beside.into ? `road:${beside.into.id}` : `with:${beside.key}`; if (!best) { say.push(`It is close to ${beside.name}${beside.by ? ` from ${beside.by}` : ''}${beside.into ? `, which ${beside.into.there ? 'is in' : 'goes into'} the level ${beside.into.name}` : ''}, so both fit in one level, and players choose the road.`); best = to; } add(to, beside.into ? `Another road in the level ${beside.into.name}` : `In one level with ${beside.name}`); }
  if (line && !at && !as && !say.length) say.push('New. You have no road like it.');
  does.unshift(['new', 'Build it as a new level']); does.push(['leave', 'Leave it out']);
  return { say, does, best: best || 'new', hits, home };
}
const AROUND = 5000; // m: how far from each other roads can be that he puts into one level by hand
/// How far two lines are from each other, in metres.
const apart = (a, b) => { const some = (l) => l.filter((_, i) => i % Math.ceil(l.length / 40) === 0 || i === l.length - 1); return Math.min(...some(a).map((p) => nearestTo(p, b)), ...some(b).map((p) => nearestTo(p, a))); };
/// What he can choose by hand beyond what judge() offers: one level with any request or level around it. -> judge()'s answer with more to choose from
export function byHand(j, road, levels, others) {
  const line = road.line.length > 1 ? road.line : road.points.map((p) => p.at), extra = [], offer = (v, words, m) => { if (m <= AROUND && !j.does.some((d) => d[0] === v)) extra.push([m, [v, `${words}, ${km(m)} away`]]); }, near = new Map();
  for (const o of others) if (o.joins) offer(`with:${o.key}`, `In one level with ${o.name}`, apart(line, o.line.length > 1 ? o.line : o.points.map((p) => p.at)));
  for (const l of levels) if (l.id !== SF_ENTRY.id && l.line?.length > 1) { const m = apart(line, l.line); if (!(near.get(l.id)?.m <= m)) near.set(l.id, { m, name: l.name }); }
  for (const [id, { m, name }] of near) offer(`road:${id}`, `Another road in the level ${name}`, m);
  const more = extra.sort((a, b) => a[0] - b[0]).map((e) => e[1]); return more.length ? { ...j, does: [...j.does.slice(0, -1), ...more, j.does.at(-1)] } : j;
}
const nearestTo = (p, line) => { let best = Infinity; const kx = 111320 * Math.cos(p[0] * Math.PI / 180); for (let i = 1; i < line.length; i++) { const [a, b] = [line[i - 1], line[i]], dx = (b[1] - a[1]) * kx, dy = (b[0] - a[0]) * 110574, x = (p[1] - a[1]) * kx, y = (p[0] - a[0]) * 110574, t = Math.min(1, Math.max(0, (x * dx + y * dy) / (dx * dx + dy * dy || 1))); best = Math.min(best, Math.hypot(x - dx * t, y - dy * t)); } return best; };
/// What the computer is told about a road: where it goes, and its checkpoints with their names. Ends: also its top and bottom, for a road that is a piece of one that is there.
export const orderOf = (r, ends = false) => ({ name: r.name, waypoints: r.points.filter((p, i, a) => i === 0 || i === a.length - 1 || p.way).map((p) => ll(p.at)), top: r.points[0].name, bottom: r.points.at(-1).name,
  spots: r.points.filter((p, i, a) => p.stop || (ends && (i === 0 || i === a.length - 1))).map((p, _, a) => ({ name: p.name || (ends && p === r.points[0] ? `Top of ${r.name}` : ends && p === r.points.at(-1) ? `Bottom of ${r.name}` : `Checkpoint ${a.indexOf(p) + 1}`), at: ll(p.at) })) });
/// The road whose level a road goes into, along the chain of those that go with another.
function rootOf(k, roads, chosen, seen = new Set()) { const c = chosen(k); if (!c.startsWith('with:') || seen.has(k)) return k; seen.add(k); const to = c.slice(5); return roads.some((r) => r.key === to) && ['new', 'with'].includes(chosen(to).split(':')[0]) ? rootOf(to, roads, chosen, seen) : k; }
/// What is suggested for each request, one after the other, as each depends on those before it. roads: as for judge(), with by and choice (what was chosen by hand, or nothing) -> key -> judge()'s answer, and chosen(key).
export function judgeAll(roads, levels) {
  const seen = new Map(), before = [], groups = together(roads.map((r) => r.line)).map((g) => g.map((i) => roads[i])), chosen = (k) => { const r = roads.find((q) => q.key === k), j = seen.get(k); return r?.choice && j?.does.some((d) => d[0] === r.choice) ? r.choice : j?.best || 'leave'; };
  const homes = new Map(roads.map((r) => [r.key, r.choice && !/^(marks|stops):/.test(r.choice) ? null : judge(r, levels).home])); // those that are there already: what is beside them goes into their level, wherever in the list they are
  for (const r of roads) {
    const size = new Map(); for (const o of before) { const k = rootOf(o.key, before, chosen); size.set(k, (size.get(k) || 0) + 1); }
    const others = before.map((o) => ({ ...o, act: chosen(o.key).split(':')[0] })).filter((o) => ['new', 'with', 'road', 'longer'].includes(o.act)).map((o) => ({ ...o, joins: ['new', 'with'].includes(o.act) && size.get(rootOf(o.key, before, chosen)) < TOGETHER.roads }));
    const mine = groups.find((g) => g.includes(r)), home = mine.find((o) => o !== r && homes.get(o.key)), into = (o) => levels.find((l) => l.id === chosen(o.key).split(/[:/]/)[1]), mate = others.find((o) => mine.some((q) => q.key === o.key) && (o.joins || ['road', 'longer'].includes(o.act)));
    const longer = new Set(before.map((o) => chosen(o.key)).filter((c) => c.startsWith('longer:')).map((c) => c.slice(7)));
    seen.set(r.key, byHand(judge(r, levels, others, longer, home ? { ...home, into: homes.get(home.key) } : mate && { ...mate, into: mate.joins ? null : into(mate) }), r, levels, others)); before.push(r);
  }
  return { seen, chosen };
}
/// The steps that put all chosen roads on the list: [{ keys, url, body }]. do_: key -> what was chosen. A road that goes with one that isn't built itself becomes a level of its own.
/// level of a road: the name that the level it begins has, where he gave one.
export function stepsOf(roads, chosen, lidar = true) {
  const root = (k) => rootOf(k, roads, chosen), groups = new Map(), out = [];
  for (const r of roads) {
    const [act, at = ''] = chosen(r.key).split(/:(.*)/s), [id, road] = at.split('/');
    if (act === 'new' || act === 'with') { const k = root(r.key); if (!groups.has(k)) { groups.set(k, []); out.push({ group: k }); } groups.get(k)[r.key === k ? 'unshift' : 'push'](r); }
    else if (act === 'stops' || act === 'marks') out.push({ keys: [r.key], url: '/api/level', body: { id, do: 'spots', road, ...orderOf(r, act === 'stops') } });
    else if (act === 'road') out.push({ keys: [r.key], url: '/api/level', body: { id, do: 'build', wait: true, add: r.name, ...orderOf(r) } });
    else if (act === 'longer') out.push({ keys: [r.key], url: '/api/level', body: { id, do: 'build', wait: true, road, keep: true, ...orderOf(r) } });
  }
  return out.map((s) => { if (!s.group) return s; const [first, ...more] = groups.get(s.group); return { keys: [first.key, ...more.map((r) => r.key)], url: '/api/batch', body: { do: 'add', lidar, ...(first.level?.trim() ? { level: first.level.trim() } : {}), ...orderOf(first), more: more.map((r) => orderOf(r)) } }; });
}

/** go = { pane, post(url, body), builds() the bar about builds, code: a list that comes with the address or '', leave() back to the levels, fitPoints(points), queueDraw(), worldToScreen(lat, lon, w, h), lines() every road of every level, inUS(lat, lon) }. Drawn and touched as overworld_level.js. */
export function createInbox(go) {
  const { pane, post, queueDraw } = go, el = document.createElement('div'); el.className = 'lv'; pane.replaceChildren(el);
  let lists = [], levels = [], cur = '', said = '', bad = false, busy = false, sure = true, typed = '', lidar = true; // lists: [{ code, by, note, roads: [{ key, state: '' or 'done', told, choice, .. }] }]; sure: the levels could be read
  const $ = (q) => el.querySelector(q), every = () => lists.flatMap((l) => l.roads.map((r) => ({ ...r, by: l.by, own: r }))), waiting = () => every().filter((r) => r.state !== 'done');
  let seen = new Map(); const chosen = (k) => { const r = every().find((q) => q.key === k), j = seen.get(k); return r?.choice && j?.does.some((d) => d[0] === r.choice) ? r.choice : j?.best || 'leave'; };
  function look() {
    const all = waiting(), inside = (r) => r.points.every((p) => go.inUS(...p.at)); seen = judgeAll(all.filter(inside), levels).seen;
    for (const r of all) if (!inside(r)) { const j = judge(r, levels); j.say.unshift('Outside the United States: there are no aerial photos that a level may use.'); j.best = 'leave'; seen.set(r.key, j); }
  }

  // @sec: keeping them. Only the link and what became of each road: the rest is read, and checked, anew each time
  const keep = () => { try { localStorage.setItem(KEPT, JSON.stringify(lists.map((l) => ({ code: l.code, roads: l.roads.map((r) => [r.key, r.state, r.told, r.choice || '', r.level || '']) })))); } catch { /* not kept */ } };
  const codeKey = (code, i) => { let h = 2166136261; for (const c of `${code}/${i}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return `r${(h >>> 0).toString(36)}`; };
  async function put(list) { const code = await pack(list), clean = await unpack(code); if (lists.some((l) => l.code === code)) return false; lists.push({ code, ...clean, roads: clean.roads.map((r, i) => ({ ...r, key: codeKey(code, i), state: '', told: '' })) }); return true; }
  async function restore() {
    let kept = []; try { kept = JSON.parse(localStorage.getItem(KEPT)) || []; } catch { /* none */ }
    for (const k of kept) try { await put(await unpack(k.code)); const l = lists.at(-1); l.roads = l.roads.filter((r) => k.roads.some((q) => q[0] === r.key)); for (const [key, state, told, choice, level] of k.roads) Object.assign(l.roads.find((r) => r.key === key) || {}, { state, told, choice, level }); } catch { /* it cannot be read any more */ }
  }
  async function takeIn(texts) {
    let n = 0, twice = 0; const no = []; for (const t of texts) { const got = await findLists(t); no.push(...got.bad); for (const l of got.lists) if (await put(l)) n += l.roads.length; else twice++; }
    if (n || twice) typed = ''; look(); keep(); say([n && `${n} road${n > 1 ? 's' : ''} added.`, twice && `${twice} list${twice > 1 ? 's were' : ' was'} here already.`, ...new Set(no)].filter(Boolean).join(' '), !n && !twice); show(); if (n) all();
  }

  // @sec: the pane
  const say = (text, isBad = false) => { said = text; bad = isBad; };
  function card(r) {
    const j = seen.get(r.key), on = r.key === cur, done = r.state === 'done', stops = r.points.filter((p) => p.stop), facts = [r.length && km(r.length), r.drop && `${height(r.drop)} down`, stops.length && `${stops.length} checkpoint${stops.length > 1 ? 's' : ''}`].filter(Boolean).join(', ');
    return `<div class="asked${on ? ' on' : ''}${done ? ' gone' : ''}" data-key="${r.key}"><button type="button" class="lv-fold" data-do="pick">${esc(r.name)}<small>${facts}</small></button>
      ${done ? `<p>${esc(r.told)}</p>` : `<p>${esc(j.say.join(' '))}</p><select class="ow-route-pick" data-choice aria-label="What to do with ${esc(r.name)}">${j.does.map(([v, t]) => `<option value="${esc(v)}"${v === chosen(r.key) ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>${r.told ? `<p class="bad">${esc(r.told)}</p>` : ''}`}
      ${on ? `${r.note ? `<p>${esc(r.note)}</p>` : ''}<ul class="lv-rows">${r.points.map((p, i, a) => `<li><i class="lv-dot ${i === 0 ? '' : i === a.length - 1 ? 'end' : p.stop ? 'stop' : 'way'}"></i><b>${esc(p.name || (i === 0 ? 'Top' : i === a.length - 1 ? 'Bottom' : p.stop ? 'Checkpoint' : 'Goes through here'))}</b><a class="ow-chip" href="${esc(streetView(p.at))}" target="_blank" rel="noopener noreferrer">Street View</a></li>`).join('')}</ul>` : ''}
      <div class="lv-acts"><button type="button" class="ow-chip" data-do="off">Take off</button></div></div>`;
  }
  /* what the one button will do, before he presses it */
  const plan = () => { const now = waiting(), steps = stepsOf(now, chosen, lidar); return { now, steps, fresh: steps.filter((s) => s.body.do === 'add'), there: new Set(steps.filter((s) => s.body.do === 'build').map((s) => s.body.id)), marks: steps.filter((s) => s.body.do === 'spots') }; };
  /* the new roads that one press puts into a single level: all but the first, or none when they can't */
  function joinable(p) { const mine = p.now.filter((r) => ['new', 'with'].includes(chosen(r.key).split(':')[0])), [first, ...more] = mine; return p.fresh.length > 1 && mine.length <= TOGETHER.roads && more.every((r) => p.fresh.every((s) => s.keys[0] !== r.key) || seen.get(r.key).does.some((d) => d[0] === `with:${first.key}`)) ? more.filter((r) => p.fresh.some((s) => s.keys[0] === r.key)).map((r) => [r, first]) : []; }
  function ready() {
    const p = plan(), n = p.fresh.length + p.there.size, nameOf = (k) => p.now.find((r) => r.key === k).name, old = go.builds?.()?.old, words = n ? `Build ${n} level${n > 1 ? 's' : ''}` : p.marks.length ? 'Add the checkpoints' : 'Nothing to build';
    const made = p.fresh.map((s) => `<label class="ow-field"><span>New level with ${s.keys.length > 1 ? `${s.keys.length} roads: ` : ''}${esc(s.keys.map(nameOf).join(', '))}</span><input data-level="${s.keys[0]}" value="${esc(p.now.find((r) => r.key === s.keys[0]).level || '')}" placeholder="${esc(nameOf(s.keys[0]))}" maxlength="80" aria-label="Name of the new level"></label>`).join('');
    const also = [p.there.size && `${[...p.there].map((id) => levels.find((l) => l.id === id)?.name || id).join(', ')} ${p.there.size > 1 ? 'are' : 'is'} built anew with more road.`, p.marks.length && `${p.marks.length} road${p.marks.length > 1 ? 's' : ''} only bring${p.marks.length > 1 ? '' : 's'} checkpoints, with no build.`].filter(Boolean).join(' ');
    return `<section><h2>What this makes</h2>${made}${joinable(p).length ? '<div class="lv-acts"><button type="button" class="ow-btn" data-do="one">Put them all in one level</button></div>' : ''}${also ? `<p class="lv-note">${esc(also)}</p>` : ''}
      ${p.fresh.length ? `<label class="ow-check"><input type="checkbox" data-lidar${lidar ? ' checked' : ''}><span><b>Use laser scans where there are any</b><small>Finer ground, but a longer build</small></span></label>` : ''}${old ? `<p class="bad">${esc(old)}</p>` : ''}
      <div class="lv-acts"><button type="button" class="ow-btn primary" data-do="go"${p.steps.length && sure && !busy ? '' : ' disabled'}>${busy ? 'Starting…' : words}</button></div><p class="lv-note">${n ? 'The build starts at once, and the top of this list says how it goes. It stays on this computer until you send it. ' : ''}Use nicknames: names from here become public with the level.</p></section>`;
  }
  function show() {
    const a = document.activeElement, writing = a?.matches?.('textarea') && el.contains(a) ? [a.selectionStart, a.selectionEnd] : null, top = pane.scrollTop, field = a?.dataset?.level && el.contains(a) ? [a.dataset.level, a.selectionStart] : null, done = every().some((r) => r.state === 'done');
    el.innerHTML = `<div class="lv-head"><button type="button" class="ow-chip" data-do="leave">All levels</button><h2>Build an ask</h2></div><section><p class="lv-note">Give others this address: <a class="ow-chip" href="https://deathfog-beta.dgcnpbvrvf.workers.dev/v3/request.html" target="_blank" rel="noopener noreferrer">the page for asking</a>. What they send back goes in here.</p>
      <textarea rows="3" placeholder="Paste their messages here, as many as you like" aria-label="Messages with links">${esc(typed)}</textarea><div class="lv-acts"><button type="button" class="ow-btn" data-do="add">Add</button><label class="ow-chip">Open files<input type="file" accept=".json,application/json" multiple hidden></label></div>
      <p class="ow-status${bad ? ' bad' : ''}"${said ? '' : ' hidden'} role="status">${esc(said)}</p>${sure ? '' : '<p class="bad">Your levels could not be read, so nothing is compared with them. Reload the page.</p>'}</section>
      ${lists.filter((l) => l.roads.length).map((l) => `<section><h2>${esc(l.by || 'Without a name')}</h2>${l.note ? `<p class="lv-note">${esc(l.note)}</p>` : ''}${l.roads.map(card).join('')}</section>`).join('')}
      ${waiting().length ? ready() : ''}
      ${done ? '<div class="lv-acts"><button type="button" class="ow-chip" data-do="tidy">Take off what is done</button></div>' : ''}`;
    pane.scrollTop = top; if (writing) { const t = $('textarea'); t.focus({ preventScroll: true }); t.setSelectionRange(...writing); } if (field) { const t = $(`[data-level="${field[0]}"]`); t?.focus({ preventScroll: true }); t?.setSelectionRange(field[1], field[1]); } queueDraw();
  }
  const lineOf = (r) => (r.line.length > 1 ? r.line : r.points.map((p) => p.at)), all = () => { const pts = waiting().flatMap(lineOf); if (pts.length) go.fitPoints(pts); };
  const pick = (key, move = true) => { cur = cur === key && move ? '' : key; show(); const r = every().find((q) => q.key === cur); if (r && move) go.fitPoints(lineOf(r)); };

  // @sec: what the buttons do
  async function doAll() {
    if (busy) return; busy = true; show(); let ok = 0, no = 0, build = false; const now = waiting(), told = (keys, state, text) => { for (const r of now) if (keys.includes(r.key)) Object.assign(r.own, { state, told: text }); };
    for (const s of stepsOf(now, chosen, lidar)) try { const o = await post(s.url, s.body); if (o.jobs) go.builds?.()?.take(o); build ||= s.body.do !== 'spots'; told(s.keys, 'done', s.body.do === 'spots' ? o.say || 'Its checkpoints are added.' : 'Handed to the builder. The top of this list says how it goes.'); ok += s.keys.length; } catch (e) { told(s.keys, '', e.message); no += s.keys.length; }
    const going = build && await go.builds?.()?.start(); busy = false; await read(); look(); keep(); say([ok && (build ? (going ? 'The build has started.' : 'It is on the list, but the build did not start.') : 'Done.'), no && `${no} road${no > 1 ? 's' : ''} could not be taken: see there why.`].filter(Boolean).join(' '), no > 0 || (build && !going)); show(); pane.scrollTop = 0;
  }
  async function read() { try { const o = await go.lines(); sure = o.ok === true; levels = o.ok ? o.levels.flatMap((l) => l.roads.map((r) => ({ id: l.id, name: l.name, road: r.id, roadName: r.name, line: r.line }))) : []; } catch { sure = false; } }
  const DO = { add: () => { const t = $('textarea').value.trim(); if (t) takeIn([t]); }, pick: (e) => pick(e.target.closest('[data-key]').dataset.key), go: doAll, leave: () => go.leave(), one: () => { for (const [r, first] of joinable(plan())) r.own.choice = `with:${first.key}`; look(); keep(); show(); },
    off: (e) => { const k = e.target.closest('[data-key]').dataset.key; for (const l of lists) l.roads = l.roads.filter((r) => r.key !== k); lists = lists.filter((l) => l.roads.length); look(); keep(); show(); }, tidy: () => { for (const l of lists) l.roads = l.roads.filter((r) => r.state !== 'done'); lists = lists.filter((l) => l.roads.length); look(); keep(); show(); } };
  el.addEventListener('click', (e) => { const b = e.target.closest('[data-do]'); if (b && !b.disabled && !busy) DO[b.dataset.do](e); });
  el.addEventListener('input', (e) => { const t = e.target; if (t.matches('textarea')) typed = t.value; if (t.dataset.level) { every().find((r) => r.key === t.dataset.level).own.level = t.value; keep(); } });
  el.addEventListener('change', async (e) => {
    const t = e.target; if (t.type === 'file') { const fs = [...t.files]; takeIn(await Promise.all(fs.map((f) => (f.size > 600000 ? '' : f.text())))); return; }
    if ('lidar' in t.dataset) lidar = t.checked;
    if ('choice' in t.dataset) { every().find((r) => r.key === t.closest('[data-key]').dataset.key).own.choice = t.value; look(); keep(); show(); }
  });
  return {
    async open() { show(); await Promise.all([read(), restore()]); look(); if (go.code) await takeIn([`#r=${go.code}`]); else { show(); all(); } },
    close() { pane.replaceChildren(); },
    draw(ctx, w, h, pin) {
      const path = (line, color, wide) => { ctx.save(); ctx.lineJoin = 'round'; ctx.strokeStyle = color; ctx.lineWidth = wide; ctx.beginPath(); line.forEach((p, i) => { const q = go.worldToScreen(p[0], p[1], w, h); if (i) ctx.lineTo(...q); else ctx.moveTo(...q); }); ctx.stroke(); ctx.restore(); };
      for (const r of waiting()) { const on = r.key === cur; path(lineOf(r), on ? '#ffffff' : 'rgba(255, 255, 255, .7)', on ? 5 : 3); if (seen.has(r.key)) for (const s of seen.get(r.key).hits) path(s, '#ff9d8a', on ? 5 : 3); }
      for (const r of waiting()) if (r.key !== cur) { const [x, y] = go.worldToScreen(...r.points[0].at, w, h); pin(x, y, '#ffffff', r.name, 5.5, true); }
      const r = waiting().find((q) => q.key === cur); if (r) r.points.forEach((p, i, a) => { const [x, y] = go.worldToScreen(...p.at, w, h); pin(x, y, i === 0 ? '#5ef2ff' : i === a.length - 1 ? '#f2c230' : '#ffffff', p.name || (i === 0 ? r.name : ''), p.stop || !i || i === a.length - 1 ? 7 : 4.5, true); });
    },
    hit: () => null, move() {}, drop() {},
    tap(la, lo) { const near = waiting().map((r) => [nearestTo([la, lo], lineOf(r)), r.key]).sort((a, b) => a[0] - b[0])[0], [x0, y0] = go.worldToScreen(la, lo, 0, 0), [x1, y1] = go.worldToScreen(la + 0.001, lo, 0, 0); if (near && near[0] / 110.574 * Math.hypot(x1 - x0, y1 - y0) < 24) pick(near[1], false); },
    get lists() { return lists; },
  };
}
