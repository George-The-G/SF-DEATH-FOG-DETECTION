/* Every panel of the game: what other files put up (showPanel: the pause screen of pause.js, the top of a run, friends), Settings (settings.js), Help, Tricks, and the result of a run. All stand on the same panel, made of the same parts (../../ui/parts.js, parts.css).
   Modes and routes come in from the integrator; only the goals (goals.js) name a mode. */
import { GOAL_MODE, recordGoals, nextRank, betterRank } from './goals.js';
import { FLIPS } from './thumb.js';
import { MENU_ICONS } from '../../icons.js';
import { padHelp, padInUse, padLesson, PAD_DRIVING } from './pad.js';
import { padNav } from '../../ui/padnav.js';
import { deskActs } from '../../desk.js';
import { keepRows } from './rows.js';
import { createSettings } from './settings.js';
import { esc, row, tile, pick, slide, share, partsHtml, onParts, again } from '../../ui/parts.js';
import { CATEGORIES, under } from './lessons.js';
const CONTROLS = [
  ['Drift (hold + steer)', 'Space', 'RB or A', 'DRIFT'], ['Steer', 'A D or arrows', 'Left stick', 'Left thumb'], ['Push / brake', 'W / S', 'Triggers or stick', 'Stick up / down'],
  ['Boost', 'Shift', 'LB', 'BOOST'], ['Ollie (hold, let go)', 'J', 'B', 'OLLIE'], ['Flip in air / manual', 'K', 'X', 'TRICK'], ['Grab (hold)', 'L', 'Y', 'GRAB'],
  ['Back on street', 'R', 'Back', '↻'], ['Pause', 'Esc', 'Start', '❚❚'],
];

const FLIP_ROWS = 'flips'; // the flips stand here, drawn for the skater's own stance
const THUMB_CONTROLS = [
  ['Push', 'Swipe down at either side of the screen, by the foot. The kick lasts as long as your swipe: short and quick is a small one, long is a big one'], ['Steer', 'Thumb along the bottom, left and right'], ['Low and tall', 'Thumb forward is low, back is tall. A little forward leans, further crouches, all the way is a tuck. Pull right back and hold it there to put the arms out and brake'],
  ['Carve', 'Lean further and the wheels start to tremble, then slip out. Ease off and they grip'], ['Slide', 'Swipe to a side and stay out there. Past the mark by the middle the wheels grip'], ['Hand down, squat, stand-up', 'Thumb forward, in the middle or a little back, before or during a slide. Low is steady at speed; standing is loose, and shaky when very fast'],
  ['180', 'Lean one way with the thumb forward, then swipe to the other side as you pull it back. Forward again to catch it. The further you leaned, the further it goes round'],
  ['Catch, pendulum', 'Ease back while the board goes round to stop it there: late in a 360 that is a 270 check. A fast swipe back swings any slide to the other side'],
  ['Ollie', 'Swipe up above the line. From the steering area, throw the thumb up past the line and off the screen. Tuck just before to go higher'], ['Turn in the air', 'Swipe up, keep hold and move to a side'], FLIP_ROWS, ['Flip with a 180', 'Flick, then touch again and hold; or turn into it'],
];
/* what differs with the new skater (skater/player.js) */
const NEW_THUMB = { 'Low and tall': 'Thumb forward is low, back is tall. All the way forward is a tuck', Slide: 'Swipe to a side and stay out there. To end it, bring the thumb back to the middle before you lift it', Push: 'Swipe down at the side of the screen, and the foot on that side pushes: the back one, or the front one for a mongo push. A short swipe is a small push, a long one is a big one', Ollie: 'Throw the thumb up over the line and let go. Holding or moving it up there is only a deep tuck. The line lights up and names the trick when letting go would do it. Tuck just before to go higher', 180: 'Swipe to a side, curve round like drawing a U, and lift out there. In a slide you already hold, a quick stroke up or down and a lift does it', 'Catch, pendulum': 'Touch again to stop the board where it is' };
const NEW_KEYS = CONTROLS.filter((r) => !/^(Boost|Grab)/.test(r[0])).map((r) => (r[0] === 'Push / brake' ? ['Push, then crouch / stand tall', ...r.slice(1)] : r)).concat([['Off the board, back on (open city, no faster than a run)', 'F', 'Right stick in', 'Walk / Skate']]);
const newThumb = THUMB_CONTROLS.flatMap((r) => (NEW_THUMB[r[0]] ? [[r[0], NEW_THUMB[r[0]]], ...(r[0] === 'Low and tall' ? [['Pivot', 'Rolling slowly, lean hard with the thumb back. The nose comes up and the board swings round on its back wheels']] : []), ...(r[0] === '180' ? [['360', 'Start the same way and keep going round, a full circle'], ['270 check', 'Stop the circle at three quarters and stay there: he holds the slide until you lift'], ['Grab the board', 'Rest your other thumb on the screen, then slide. Move it up for the nose, down for the tail, to a side for the other edges']] : [])] : [r]));
const STICK_CONTROLS = [
  ['Steer', 'Left stick. Up crouches, down stands tall and brakes'], ['Push', 'The Push button, one shove a tap'], ['Slide', 'Flick the right stick to a side and hold it there. The left stick forward gets low in it, back stands up'], ['Check, 180', 'Lean the left stick one way and pull the right one down to crouch, then throw both to the other side'],
  ['Ollie', 'Pull the right stick down, then flick it up'], ['Turn in the air', 'Keep hold after the flick and move to a side'], ['Kickflip', 'Flick up and to the right, and let go. To the left is a heelflip. Regular: the other way round'], ['Pop shove-it', 'Flick up, then snap flat to the right as you let go. To the left is a 360 flip'],
];
/* How to play, short (tidy): what one needs to ride. The tricks are taught one at a time on the Tricks page */
const BASICS = [
  ['Push', 'Swipe down at the side of the screen, by the foot'], ['Steer', 'Thumb along the bottom, left and right'], ['Tuck', 'Thumb all the way forward'],
  ['Slide, to slow down', 'Swipe to a side and stay out there. Bring the thumb back to the middle before you lift it'], ['Ollie', 'Throw the thumb up over the line and let go'],
  ['Grab', 'Rest your other thumb on the screen, then slide. Still is Melon, up Nose, down Tail, left Indy, right Stalefish'],
  ['Walk', 'The Walk button, once you are slow enough'], ['Stuck', 'Tap the message at the top, or Pause, then Reset'],
];
const SPOT = ['Practise one spot', 'Go back in time to where it begins and tap Save spot. The flag beside the arrow then takes you back there at once'];
const BACK_IN_TIME = ['Go back in time', 'The arrow beside Pause. Slide the bar to a moment, then Skate from here, and touch the screen to ride on. Drag the road to look around, pinch to zoom'];
/* the realistic skater (skater/player2.js): the thumb keeps turning him all through a slide */
const IN_A_SLIDE = [
  ['Turn the slide', 'In a slide, thumb further out turns the board further, back closes it. Small moves near where the thumb rests do little'],
  ['Pendulum', 'Keep going out toward the edge of the screen and he rides backwards. All the way back swings him round again. Lift out there and he stays in switch'],
];
/* the same for whoever is at the wheel: what it is, one thumb, keys, gamepad. bus: only there */
const DRIVING = [
  ['Gas', 'Thumb up', 'W', 'Right trigger'], ['Brake, reverse', 'Thumb back', 'S', 'Left trigger'], ['Steer', 'Thumb left and right', 'A D', 'Left stick'], ['Drift', 'Flick to a side', 'Space', 'RB or A'],
  ['Boost', 'Swipe up, above the line', 'Shift', 'LB'], ['Doors', 'Swipe sideways, above the line', 'L', 'Y', 'bus'], ['Horn', 'Horn button', 'H', 'Left stick in'], ['Stuck', 'Pause, then Reset', 'R', 'Back'], ['Get out', 'Top right', 'F', 'Pause, then Get out'],
];
/* where the stick and the buttons say it differently from one thumb */
const DRIVING_STICK = { Gas: 'Stick up', 'Brake, reverse': 'Stick back', Steer: 'Stick left and right', Drift: 'Drift button', Boost: 'Boost button' }; // and it has no button for the doors
const TOUCH_CONTROLS = { thumb: THUMB_CONTROLS, sticks: STICK_CONTROLS }; // by scheme; the stick and buttons are in the table with keys and gamepad


const icon = (id) => (MENU_ICONS[id] ? `${MENU_ICONS[id]}` : '');
/** A button's word, beside its icon if it has one. */
export const relabel = (b, text) => { (b.querySelector?.('span') || b).textContent = text; };
/** m:ss, for a clock that counts down or needs no more */
export const wholeTime = (ms) => { const s = Math.max(0, Math.ceil((ms || 0) / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
/** m:ss.cc */
export function formatTime(ms) {
  const cs = Math.max(0, Math.floor((ms || 0) / 10));
  return `${Math.floor(cs / 6000)}:${String(Math.floor(cs / 100) % 60).padStart(2, '0')}.${String(cs % 100).padStart(2, '0')}`;
}

/** Best score and best time per mode and route. Storage may be missing or blocked; then nothing is kept. */
export function recordBest(storage, key, { score, timeMs, rank, failed, rewinds }) {
  if (failed) timeMs = 0; // a run that did not finish sets no best time
  let old = null;
  try { old = JSON.parse(storage.getItem(key)); } catch { /* none */ }
  if (rewinds > 0) return { score: 0, timeMs: 0, ...old, newScore: false, newTime: false }; // time was turned back in it (open/rewind.js), so it does not count against a run in one go
  const best = { score: Math.max(old?.score || 0, score || 0), timeMs: timeMs > 0 ? Math.min(old?.timeMs || Infinity, timeMs) : old?.timeMs || 0 };
  const top = failed ? old?.rank : betterRank(old?.rank, typeof rank === 'string' && /^[SABCD]$/.test(rank) ? rank : undefined);
  if (top) best.rank = top;
  try { storage.setItem(key, JSON.stringify(best)); } catch { /* private mode */ }
  return { ...best, newScore: (score || 0) > (old?.score || 0), newTime: timeMs > 0 && !!old?.timeMs && timeMs < old.timeMs };
}

/** What the menus show and do. onHold: stop the game, to look at a result. skaterPage: there is one, and the name is set there. rides(): is there a ride behind the panel, to see the camera's settings in. The rest: settings.js.
    root: where a result's line goes, over the game; over: where the panels go, when root is out of sight while the map is up. */
export function createMenu({ doc = document, root = doc.body, over = root, modes = [], routes = [], onResume = () => {}, onSaveRide = null, onRideFile = null, clips = null, lessons = null, online = null, nickname = null, steering = null, stance = () => 1, onRestart = () => {}, onQuit = () => {}, onHold = null, audio = null, input = null, newSkater = false, real = false, rewind = false, spots = false, onPractise = null, camera = null, engine = null, graphics = null, fps = null, people = null, bench = null, rides = () => true } = {}) {
  const win = doc.defaultView;
  const el = doc.createElement('div'); el.className = 'df-menu'; el.hidden = true; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true');
  over.appendChild(el);
  let screen = '', modeId = [...modes].filter((m) => !m.hidden).sort((a, b) => (a.order || 0) - (b.order || 0))[0]?.id, routeId = routes[0]?.id;
  let storage = null; try { storage = win.localStorage; } catch { /* blocked */ }
  const kindOf = () => modes.find((x) => x.id === modeId)?.kind || 'skater';
  const settings = createSettings({ audio, input, lessons, camera, steering, graphics, fps, people, engine, bench, rides, rideFile: onRideFile, thumb: () => kindOf() === 'skater' && !!input?.schemes?.() && input.scheme() === 'thumb' });

  // @sec: the panel
  /* a panel never covers the world (../../ui/parts.css): its heading and the one way out above, what scrolls, and the one solid button below */
  const body = () => el.querySelector('.pt-body'), offRows = keepRows(el);
  const more = () => { const b = body(); b?.classList.toggle('more', b.scrollHeight - b.clientHeight - b.scrollTop > 8); };
  const out = (word = 'Back') => `<button type="button" class="pt-out" data-a="back">${esc(word)}</button>`;
  const top = (head, { tag = '', before = '', back = 'Back' } = {}) => `<div class="pt-top"><div>${before ? `<p class="pt-before">${esc(before)}</p>` : ''}<h2>${esc(head)}</h2></div>${back ? out(back) : ''}${tag ? `<p class="pt-tag">${esc(tag)}</p>` : ''}</div>`;
  /* same: the page was there already and is written again; then it stays where one had scrolled to, and nothing moves */
  const open = (name, { head, body: main = '', foot = '', same = false, cls = '', focus = '' }) => {
    keepName(); const y = same ? body()?.scrollTop || 0 : 0; screen = name; el.dataset.screen = name;
    el.innerHTML = `<div class="pt-panel${same ? '' : ' fresh'}${cls ? ` ${cls}` : ''}">${head}<div class="pt-body">${main}</div><div class="pt-foot">${foot}</div></div>`; el.hidden = false; if (y) body().scrollTop = y; more();
    (el.querySelector(focus || '.primary') || el.querySelector('.pt-body :is(button, input, summary)') || el.querySelector('.pt-out'))?.focus({ preventScroll: !focus || same });
  };
  const hide = () => { keepName(); el.hidden = true; screen = ''; };
  /* puts up again what is there now, as it was; a page that says something else since then is written again */
  const keep = () => { const html = el.innerHTML.replace(' fresh"', '"'), was = screen, of = custom, y = body()?.scrollTop || 0; return (focus) => { keepName(); custom = of; if (was === 'panel' && of?.again) { of.again(focus); if (body()) body().scrollTop = y; return; } screen = was; el.dataset.screen = was; el.innerHTML = html; el.hidden = false; if (body()) body().scrollTop = y; more(); el.querySelector(focus || '.primary')?.focus({ preventScroll: true }); refreshOnline(); }; };
  const button = (b) => `<button type="button" class="df-btn${b.primary ? ' primary' : ''}" ${b.a ? `data-a="${b.a}"` : `data-custom="${esc(b.id)}"`}>${icon(b.icon)}<span>${esc(b.label)}</span></button>`;
  const foot = (all) => { const main = all.filter((b) => b.primary), rest = all.filter((b) => !b.primary); return main.map(button).join('') + (rest.length ? `<div class="pt-rest">${rest.map(button).join('')}</div>` : ''); };
  const press = (kind, id, sel) => `data-pick="${esc(kind)}" data-id="${esc(id)}"${sel === undefined ? '' : ` aria-pressed="${sel === id}"`}`;
  const sw = (m) => (m.color ? `<i class="df-sw" style="background:${esc(m.color)}"></i>` : '');
  /* one section of a panel. choice: a few words side by side, with what the chosen one means under the title; list: names with a word at the right; else what one can do, each with a line under it */
  const section = (s) => {
    if (s.slide) { const q = s.slide; return slide({ id: q.id, label: s.title, sub: '', lo: q.lo, hi: q.hi, min: q.min, max: q.max, step: q.step, value: q.value, words: q.words(q.value), attrs: `data-slide="${esc(q.id)}"` }); }
    if (s.choice || s.tight) return pick({ label: s.title, sub: s.cards.find((c) => c.id === s.sel)?.blurb || '', sel: s.sel, of: s.cards, attrs: (c) => press(s.kind, c.id) });
    const one = (c) => `<button type="button" class="pt-row${s.list ? ' slim' : ''}${c.minor ? ' minor' : ''}" ${press(s.kind, c.id, s.sel)}>${icon(c.icon) ? `<i class="pt-i">${icon(c.icon)}</i>` : ''}<span class="pt-t"><b>${sw(c)}${esc(c.name)}</b>${(s.list ? c.note : c.blurb) ? `<small>${esc(s.list ? c.note : c.blurb)}</small>` : ''}</span>${(s.list ? c.blurb : c.note) ? `<em>${esc(s.list ? c.blurb : c.note)}</em>` : ''}</button>`;
    return `${s.title && !s.fold ? `<h3 class="pt-head">${esc(s.title)}</h3>` : ''}${s.cards.map(one).join('')}`;
  };
  /* what stands behind Edit stays open while the same panel is written again. Sections with the same fold stand behind one line */
  let folds = new Set();
  const sections = (all) => { const done = new Set(); return all.map((s) => { if (!s.fold) return `<section class="pt-part">${section(s)}</section>`; if (done.has(s.fold.id)) return ''; done.add(s.fold.id); return `<section class="pt-part"><details class="pt-fold" data-fold="${esc(s.fold.id)}"${folds.has(s.fold.id) ? ' open' : ''}><summary><span class="pt-t"><b>${esc(s.fold.label)}</b></span>${s.fold.value ? `<em>${esc(s.fold.value)}</em>` : ''}</summary><div>${all.filter((o) => o.fold?.id === s.fold.id).map(section).join('')}</div></details></section>`; }).join(''); };
  let tapped = null; el.addEventListener('click', (e) => { tapped = e.target.closest?.('summary')?.parentNode || null; }, true);
  el.addEventListener('toggle', (e) => { const id = e.target.dataset?.fold; if (id) { if (e.target.open) { folds.add(id); const b = body(), up = e.target.getBoundingClientRect().top - b.getBoundingClientRect().top; if (tapped === e.target && e.target.scrollHeight + up > b.clientHeight) b.scrollTo({ top: b.scrollTop + up, behavior: 'smooth' }); } else folds.delete(id); } more(); }, true); // what opened below the edge comes up into view
  el.addEventListener('scroll', more, { capture: true, passive: true }); const sized = win.ResizeObserver && new win.ResizeObserver(more); sized?.observe(el);

  /* a panel another file puts up. { head, key: which panel it is, if its heading may change, before: a small line over it, tag: one under it, sections (above), online: with the switch for online play and the name, buttons: [{ id, label, icon, primary }]; 'back' stands at the upper right, the one way out }.
     pause: the pause screen's items (pause.js) in place of sections; again(focus): writes it again. onPick(kind, id), onButton(id, button), onSlide(id, v), onBack() */
  let custom = null;
  const panel = (p, focus) => {
    const same = screen === 'panel' && (custom?.key || custom?.head) === (p.key || p.head) && !el.hidden; if (!same) folds = new Set((p.sections || []).filter((s) => s.fold?.open).map((s) => s.fold.id)); custom = p;
    const back = (p.buttons || []).find((b) => b.id === 'back'), rest = (p.buttons || []).filter((b) => b !== back);
    open('panel', p.pause ? { ...pausePage(p), same, focus } : { same, focus, cls: p.cls || '', head: top(p.head, { tag: p.tag, before: p.before, back: back ? back.label : '' }).replace('data-a="back"', 'data-custom="back"'), body: (p.online ? onlineRows() : '') + (p.html ?? sections(p.sections || [])), foot: foot(rest) });
  };
  let net1 = ''; const netWords = () => (online ? online.label() === 'off' ? 'Offline' : big(online.label().replace(/^on, /, '')) : '');
  const pausePage = (p) => {
    net1 = netWords();
    const at = (w) => p.pause.filter((b) => b.at === w), tiles = [...at('tile').map((b) => tile({ ...b, icon: icon(b.icon), attrs: b.id === 'settings' || b.id === 'how' ? `data-a="${b.id}"` : `data-custom="${esc(b.id)}"` })), ...desk.map((d) => tile({ ...d, icon: icon(d.icon), attrs: `data-a="${d.id}"` }))];
    return { cls: 'pause', head: top(p.head, { tag: p.tag, before: p.before, back: '' }), body: `<section class="pt-part">${at('row').map((b) => row({ ...b, icon: icon(b.icon), attrs: `data-custom="${esc(b.id)}"` })).join('')}</section>`, foot: `<div class="pt-strip">${tiles.join('')}</div>${foot(at('main').map((b) => ({ ...b, primary: true })))}` };
  };
  const desk = deskActs(win); // in the program for the computer only

  // @sec: online and the name
  /* online = { label() -> 'off', 'joining', 'on, 3 here' .., on(), toggle() }; the name others see goes with it */
  const big = (s) => s && s[0].toUpperCase() + s.slice(1);
  const onlineRows = () => (online ? `<section class="pt-part" data-net>${netRows()}</section>` : '');
  const netRows = () => `<button type="button" class="pt-row pt-switch" role="switch" aria-checked="${online.on()}" data-a="online"><span class="pt-t"><b>Online</b><small>${esc(online.on() ? big(online.label().replace(/^on,? ?/, '')) || 'You are online' : online.label() === 'off' ? 'See and meet others on the street' : big(online.label()))}</small></span><u aria-hidden="true"></u></button>` + (nickname && online.on() ? row({ label: 'Your name', value: nickname.get() || 'Not set', attrs: 'data-a="name"' }) : '');
  const refreshOnline = () => {
    const b = online && el.querySelector('[data-net]'); if (b) { again(b, netRows()); return; }
    const r = online && el.querySelector('.pause [data-custom="crew"] em'); if (r && r.textContent === net1) r.textContent = net1 = netWords(); // else it says how the crew stands
  };
  /* nickname = { get(), set(v) -> as kept, max }: what other players online see over your head */
  const nameField = () => `<label class="df-nick"><input type="text" data-name aria-label="Your name" maxlength="${nickname.max}" value="${esc(nickname.get())}" placeholder="Shown to others online" autocomplete="nickname" autocapitalize="words" spellcheck="false" enterkeyhint="done"></label>`;
  const keepName = () => { const f = el.querySelector('[data-name]'); if (!f || el.hidden) return; /* hidden: what an earlier screen left, saved when it was closed */ const kept = nickname.set(f.value); f.setAttribute('value', kept); f.value = kept; };
  /* the name on a page of its own. done(): what comes after, when it was not opened from a panel */
  const openName = (done = null) => {
    const back = keep(); leaveSub = done ? () => { keepName(); done(); } : () => back('[data-a="name"]');
    open('name', { head: top('Your name', { tag: 'Other players see it over your head.' }), body: nameField(), foot: foot([{ a: 'back', label: 'Done', primary: true }]), focus: '[data-name]' });
    const t = Date.now(); if (done) el.addEventListener('mousedown', (e) => { if (Date.now() - t < 600 && e.target.dataset?.name === undefined) e.preventDefault(); }, { once: true }); // the tap that led here ends in a mouse press on this page, which would take the focus, and the keyboard, away again
  };

  // @sec: settings and help
  let leaveSub = null, tab = 'game';
  /* back(): what comes after; left out: the panel it was opened from */
  const openSettings = (back = null) => { const before = back ? null : keep(); leaveSub = back || (() => before('[data-a="settings"]')); settingsPage(); };
  const settingsPage = (same = false, focus = '') => {
    const tabs = settings.tabs(); if (!tabs.some((t) => t.id === tab)) tab = tabs[0]?.id;
    open('settings', { same, focus, cls: 'tabbed', head: top('Settings') + `<div class="pt-tabs" role="tablist">${tabs.map((t) => `<button type="button" role="tab" data-tab="${t.id}" aria-selected="${t.id === tab}">${esc(t.name)}</button>`).join('')}</div>`, body: partsHtml(settings.parts(tab)) });
  };
  const at = (id, v) => `[data-part="${id}"]${v === undefined || typeof v !== 'string' ? '' : `[data-v="${v}"]`}`;
  const offParts = onParts(el, {
    set(id, v) { audio?.unlock?.(); if (settings.set(id, v)) settingsPage(true, at(id, v)); },
    slide(id, v) { if (settings.slide(id, v)) el.classList.add('df-peek'); }, // the panel thins out so that the new view shows behind it
    act(id, b) { const r = settings.act(id); if (r === true) settingsPage(true, at(id)); else r?.then?.((said) => { const s = b.querySelector('small'); if (s) s.textContent = said; }); },
  });
  for (const t of ['change', 'pointerup', 'pointercancel', 'focusout']) el.addEventListener(t, () => el.classList.remove('df-peek'));

  const table = (all) => all.map((r) => `<tr>${r.map((c, i) => (i ? `<td>${c}</td>` : `<th>${c}</th>`)).join('')}</tr>`).join('');
  /* a flip and its swipe: a dot where the thumb goes down, an arrow where it lets go */
  const flipRow = (q) => { const i = stance() < 0 ? 1 : 0; return [q.name, `<span class="df-swipe"><svg viewBox="0 0 24 24" aria-hidden="true"><g${i ? ' transform="matrix(-1 0 0 1 24 0)"' : ''}><path d="${q.path}" marker-start="url(#df-dot)" marker-end="url(#df-tip)"/></g></svg>Above the line, swipe ${q.say[i]}, and let go</span>`]; };
  const MARKS = '<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs><marker id="df-dot" viewBox="0 0 6 6" refX="3" refY="3" markerWidth="3" markerHeight="3"><circle cx="3" cy="3" r="3" fill="currentColor"/></marker><marker id="df-tip" viewBox="0 0 8 8" refX="5" refY="4" markerWidth="4" markerHeight="4" orient="auto"><path d="M0 0L8 4L0 8Z" fill="currentColor" stroke="none"/></marker></defs></svg>';
  const controlRows = () => (input?.schemes?.() && TOUCH_CONTROLS[input.scheme()] ? table((newSkater ? newThumb : TOUCH_CONTROLS[input.scheme()]).flatMap((r) => (r === FLIP_ROWS ? FLIPS.map(flipRow) : [r]))) : table([['', 'Keys', 'Gamepad', 'Touch'], ...(newSkater ? NEW_KEYS : CONTROLS), ...(rewind ? [['Go back in time', 'Z', 'D-pad left', 'Beside Pause'], ...(spots ? [['Save spot, while choosing', 'C', 'Y', 'Save spot'], ['Back to spot', 'C', 'D-pad right', 'The flag']] : [])] : [])].map((r) => (r[3] === '↻' ? [...r.slice(0, 3), 'In Pause'] : r))));
  const helpRows = (short) => {
    const pad = padInUse(doc), skater = kindOf() === 'skater', thumb = !!input?.schemes?.();
    if (pad) return skater ? table([...padHelp(stance()), ['Buttons on the screen, while you ride', 'D-pad up, then A'], ...(rewind ? [['Go back in time', 'D-pad left. Then the left stick or the D-pad, and A. The right stick looks around, the triggers zoom, X shows the whole path'], ...(spots ? [['Save spot', 'Y, while you choose'], ['Back to spot', 'D-pad right']] : [])] : [])]) : table(DRIVING.filter((r) => !r[4] || r[4] === kindOf()).map((r) => [r[0], PAD_DRIVING[r[0]]]));
    if (short) return table([...BASICS, ...(real ? IN_A_SLIDE : []), ...(rewind ? [BACK_IN_TIME, ...(spots ? [SPOT] : [])] : [])]);
    return skater ? controlRows() : table(DRIVING.filter((r) => !r[4] || (r[4] === kindOf() && !(thumb && input.scheme() !== 'thumb'))).map((r) => (thumb ? [r[0], input.scheme() === 'thumb' ? r[1] : DRIVING_STICK[r[0]] || r[1]] : [r[0], r[2], r[3]])));
  };
  /* one thumb: the basics, and on to Tricks for the rest; any other controls: their table */
  const openHow = () => {
    const short = !padInUse(doc) && newSkater && teaches(), tricksToo = short && !!el.querySelector('[data-custom="tricks"]'), before = keep(); leaveSub = () => before('[data-a="how"]');
    open('how', { head: top('Help'), body: `${MARKS}<div class="df-help"><table>${helpRows(short)}</table></div>${tricksToo ? row({ icon: icon('tricks'), label: 'Tricks', sub: 'Flips, spins and slides, one at a time', attrs: 'data-a="how-tricks"' }) : ''}` });
  };

  // @sec: tricks
  /* the lessons, in order. Where they can be drawn, riding with one thumb; and with a controller in hand, to read */
  const teaches = () => !!lessons && kindOf() === 'skater' && (padInUse(doc) || (!!input?.schemes?.() && input.scheme() === 'thumb'));
  const learned = () => (lessons ? `${lessons.progress.list.filter(lessons.progress.done).length} of ${lessons.progress.list.length}` : '');
  let bookY = 0;
  /* one long scroll under headings (CATEGORIES in lessons.js), with "Jump to" in the bar that stays at the top. A controller's LB and RB go from heading to heading: each block is a section (padnav.js). With a controller a lesson says its sticks and buttons, in place of the thumb's way */
  const tricks = (back, sel, focus) => {
    const bookAt = bookY; // where the page was left
    const pad = padInUse(doc), p = lessons.progress, list = p.list, now = p.byId(sel) || p.now || list[0];
    const heads = CATEGORIES.map((c) => ({ ...c, all: under(list, c) })).filter((c) => c.all.length), got = (all) => `${all.filter(p.done).length} of ${all.length}`; // every card counts, each grab too: the headings add up to the total
    const card = (q) => `<button type="button" class="pt-row df-move${p.done(q) ? ' done' : ''}" ${press('lesson', q.id, now.id)}><i class="pt-i">${p.done(q) ? '★' : '☆'}</i><span class="pt-t"><b>${esc(q.name)}</b><small>${esc(pad ? padLesson(q.id, stance()) : q.say)}</small></span>${p.done(q) || !p.count(q) ? '' : `<em>${p.count(q)} of ${p.need(q)}</em>`}</button>`;
    const title = (id, word, all) => `<div class="df-book-head" data-head="${id}"><h3>${esc(word)}</h3><small>${got(all)}</small></div>`;
    const blocks = heads.map((c, i) => (c.group && heads[i - 1]?.group !== c.group ? title(c.id, c.group, heads.filter((o) => o.group === c.group).flatMap((o) => o.all)) : '') +
      (c.group ? `<h4 data-head="${c.id}">${esc(c.name)}</h4>` : title(c.id, c.name, c.all)) + `<section class="pt-part">${c.all.map(card).join('')}</section>`).join('');
    const jumps = heads.map((c) => row({ label: c.name, attrs: press('jump', c.id) })).join('');
    const $ = (q) => el.querySelector(q), list_ = () => $('.df-jumps'), shut = () => { list_().hidden = true; $('[data-pick="jumps"]').setAttribute('aria-expanded', 'false'); };
    panel({ head: 'Tricks', tag: `★ ${got(list)} learned${pad ? '. D-pad up reaches Reset and Stop' : ''}`, cls: 'tabbed', html: `<div class="df-book"><div class="df-book-top"><button type="button" class="pt-out" data-pick="jumps" aria-expanded="false">Jump to</button><div class="df-jumps" hidden>${jumps}</div></div>${blocks}</div>`,
      buttons: [{ id: 'go', label: `Practise: ${now.name}`, primary: true }, { id: 'back', label: 'Back' }], onBack: () => { if (list_() && !list_().hidden) { shut(); $('[data-pick="jumps"]').focus({ preventScroll: true }); } else { bookY = body()?.scrollTop || 0; back(); } },
      onPick: (kind, id) => {
        if (kind === 'lesson') { tricks(back, id, `[data-pick="lesson"][data-id="${id}"]`); return; } // picked where it stands
        if (kind === 'jumps') { const open = list_().hidden; list_().hidden = !open; $('[data-pick="jumps"]').setAttribute('aria-expanded', String(open)); if (open) $('.df-jumps button').focus({ preventScroll: true }); return; }
        shut(); const to = $(`[data-head="${id}"]`); body().scrollTop += to.getBoundingClientRect().top - $('.df-book-top').getBoundingClientRect().bottom - 8; $(`[data-head="${id}"] ~ .pt-part .df-move`).focus({ preventScroll: true });
      },
      onButton: (id) => { bookY = body().scrollTop; if (id === 'back') { back(); return; } lessons.practise(now.id, !onPractise); hide(); onResume(); onPractise?.(now); } }, focus || '.primary');
    if (!focus) { body().scrollTop = bookAt; more(); }
  };
  /* the "Jump to" list shuts when the press or the ring goes elsewhere */
  for (const t of ['focusin', 'pointerdown']) el.addEventListener(t, (e) => { const list = el.querySelector('.df-jumps:not([hidden])'); if (!list || list.contains(e.target) || e.target.closest?.('[data-pick="jumps"]')) return; list.hidden = true; el.querySelector('[data-pick="jumps"]').setAttribute('aria-expanded', 'false'); });

  // @sec: results
  let quitLabel = '', againLabel = 'Again';
  /* skating bests are kept under `real.`: they were set with real speeds. Those from before stay where they were and still count for stars (open/me.js). Buses and cars drive as they did */
  const bestKey = (route) => `deathfog.best.${kindOf() === 'skater' ? 'real.' : ''}${modeId}.${route}`;
  const goalList = (list) => `<ul class="df-goals">${list.map((g) => `<li class="${g.done ? 'done' : ''}">${g.done ? '★' : '☆'} ${esc(g.text)}${g.fresh ? ' <em>New!</em>' : ''}</li>`).join('')}</ul>`;
  const rideBtns = () => [clips && clips.count() && { a: 'clips', icon: 'clips', label: 'Clips' }, onSaveRide && kindOf() === 'skater' && { a: 'ride', icon: 'save', label: 'Save ride' }].filter(Boolean); // only a ride on the board is kept (core/reel.js)
  const finish = (r = {}) => { const best = recordBest(storage, bestKey(routeId), r); open('finish', { head: top(r.title || 'Finished', { back: '' }), body: sheet(r, best), foot: foot([{ a: 'restart', icon: 'again', label: againLabel, primary: true }, ...rideBtns(), { a: 'quit', icon: 'out', label: quitLabel || 'Back to the street' }]) }); };
  const rewound = (r) => (r.rewinds === 1 ? '1 rewind' : `${r.rewinds} rewinds`);
  /* a result with everything there is to say about it */
  const sheet = (r, best) => {
    const next = nextRank(r.ranks, r.score || 0);
    const chase = r.failed ? '' : next ? `${next.need.toLocaleString('en-US')} more points for rank ${next.letter}` : r.ranks ? 'Top rank. Beat your best score.' : r.next || '';
    const hill = modeId === GOAL_MODE && r.stats && !r.rewinds ? goalList(best.goals || recordGoals(storage, routeId, r)) : '';
    const stat = (label, value, isNew) => `<div class="df-stat"><span>${label}</span><b>${value}</b>${isNew ? '<em>New best</em>' : ''}</div>`;
    const did = (r.tricks || []).slice(-8).map((t) => `<li>${esc(t.name ?? t)}${t.points ? ` <b>${Math.round(t.points)}</b>` : ''}</li>`).join('');
    return '<div class="df-stats">' +
      (r.timeMs > 0 ? stat('Time', formatTime(r.timeMs), best.newTime) : '') + stat('Score', Math.round(r.score || 0).toLocaleString('en-US'), best.newScore) +
      (r.bestCombo ? stat('Best combo', Math.round(r.bestCombo).toLocaleString('en-US')) : '') +
      (r.rank != null ? stat('Rank', esc(r.rank)) : '') + (r.rows || []).map(([label, value]) => stat(esc(label), esc(value))).join('') + '</div>' +
      (did ? `<ul class="df-tricks">${did}</ul>` : '') +
      (r.rewinds ? `<p class="pt-note">With ${rewound(r)}, so it does not count as a best.</p>` : '') + (chase ? `<p class="df-chase">${esc(chase)}</p>` : '') + hill +
      `<p class="pt-note">Best: ${Math.round(best.score).toLocaleString('en-US')}${best.timeMs ? ` · ${formatTime(best.timeMs)}` : ''}</p>`;
  };

  /* in the open world a run ends in a line of text at the top, and you ride on under it. It goes away by itself */
  const done = doc.createElement('div'); done.className = 'df-way df-done'; done.hidden = true; done.setAttribute('role', 'status'); root.appendChild(done);
  let doneTimer = 0, onAgain = null, onWatch = null, onMore = null, onceMore = null, onLost = null; const endPassing = () => { clearTimeout(doneTimer); done.hidden = true; onAgain = onWatch = onMore = onLost = null; };
  const replace = () => { const lost = onLost; endPassing(); lost?.(); };
  /* a line of news with one thing to do about it: { title, words, label }, or nothing without a label. stay: ms until it goes by itself. lost(): other news took its place before it was answered */
  const notice = (title, words, label, go, stay = 12000, lost = null) => { done.innerHTML = `<span><b>${esc(title)}</b><small>${esc(words)}</small></span>${label ? `<button type="button" class="df-again">${esc(label)}</button>` : ''}<button type="button" aria-label="Close">×</button>`; replace(); onAgain = go; onLost = lost; done.hidden = false; doneTimer = setTimeout(endPassing, stay); };
  const keepBest = (r) => { const best = recordBest(storage, bestKey(routeId), r); return modeId === GOAL_MODE && r.stats && !r.rewinds ? { ...best, goals: recordGoals(storage, routeId, r) } : best; };
  const passing = (r, again, label, watch = null) => {
    const best = keepBest(r), full = onHold && (r.rows || r.stats) ? sheet(r, best) : '', next = nextRank(r.ranks, r.score || 0);
    const facts = [r.timeMs > 0 ? formatTime(r.timeMs) : '', `${Math.round(r.score || 0).toLocaleString('en-US')} points`, r.rewinds ? rewound(r) : best.newScore || best.newTime ? 'New best' : next && !r.failed ? `${next.need.toLocaleString('en-US')} more for ${next.letter}` : ''];
    const line = `<b>${esc(r.title || 'Finished')}${r.rank != null ? `, rank ${esc(r.rank)}` : ''}${full ? ' <i aria-hidden="true">›</i>' : ''}</b><small>${facts.filter(Boolean).map(esc).join(' · ')}</small>`;
    done.innerHTML = `${full ? `<button type="button" class="df-more">${line}</button>` : `<span>${line}</span>`}${watch ? '<button type="button" class="df-again watch">Watch clip</button>' : ''}<button type="button" class="df-again">${esc(label)}</button><button type="button" aria-label="Close">×</button>`;
    replace(); onAgain = again; onWatch = watch; onMore = full ? () => { onHold(); open('result', { head: top(`${r.title || 'Finished'}${r.rank != null ? `, rank ${r.rank}` : ''}`, { back: '' }), body: full, foot: foot([{ a: 'resume', icon: 'resume', label: 'Resume', primary: true }, { a: 'once-more', icon: 'again', label }]) }); onceMore = again; } : null; done.hidden = false; doneTimer = setTimeout(endPassing, 12000);
  };
  done.addEventListener('pointerup', (e) => { const b = e.target.closest('button'); if (!b) return; e.preventDefault(); audio?.unlock(); audio?.play('ui'); const go = b.classList.contains('watch') ? onWatch : b.classList.contains('df-more') ? onMore : b.className ? onAgain : null; endPassing(); go?.(); }); // not 'click': the other thumb may be on the stick

  // @sec: what is pressed
  const acts = {
    resume: () => { hide(); onResume(); },
    'once-more': () => { hide(); onceMore?.(); },
    back: () => leaveSub?.(),
    restart: () => { hide(); onRestart(); },
    quit: () => { hide(); onQuit(); },
    online: () => { online.toggle(); refreshOnline(); },
    name: () => openName(), settings: () => openSettings(), how: openHow,
    'how-tricks': () => { leaveSub(); el.querySelector('[data-custom="tricks"]').click(); }, // as its own row would, so that Back there is the pause screen
    clips: () => clips.show(keep()), ride: (b) => onSaveRide(keep()).then((said) => { relabel(b, said); }), // a result is put back as it was: making it again would count the run twice
    ...Object.fromEntries(desk.map((d) => [d.id, d.go])),
  };
  el.addEventListener('change', (e) => { if (e.target.dataset?.name !== undefined) keepName(); });
  el.addEventListener('input', (e) => { const i = e.target, own = i.dataset?.slide; if (!own) return;
    const v = +i.value, words = custom?.sections?.find((s) => s.slide?.id === own)?.slide.words(v) || ''; i.style.setProperty('--at', share(i.value, i.min, i.max)); i.setAttribute('aria-valuetext', words); i.closest('.pt-slide').querySelector('output').textContent = words; custom?.onSlide?.(own, v); });
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
    audio?.unlock(); audio?.play('ui'); keepName(); // a tap on a button does not always take the focus from the name first
    if (d.pick !== undefined) custom?.onPick?.(d.pick, d.id);
    else if (d.custom !== undefined) custom?.onButton?.(d.custom, b);
    else if (d.tab !== undefined) { tab = d.tab; settingsPage(true, `[data-tab="${tab}"]`); body().scrollTop = 0; more(); }
    else acts[d.a]?.(b);
  });

  const SUBS = ['settings', 'how', 'name'];
  const back = () => { if (SUBS.includes(screen)) acts.back(); else if (screen === 'result') acts.resume(); else if (screen === 'finish') acts.quit(); else if (screen === 'panel') custom?.onBack?.(); };
  const focusables = () => [...el.querySelectorAll('button, summary, a[href], input[type=range], [data-name]')].filter((e) => !e.closest('[hidden]') && !e.disabled && e.getClientRects().length);
  const step = (d) => { const f = focusables(); if (f.length) f[(f.indexOf(doc.activeElement) + d + f.length) % f.length].focus(); };
  const key = (e) => {
    if (el.hidden || e.defaultPrevented) return;
    if (e.target?.dataset?.name !== undefined) { if (e.isComposing || e.keyCode === 229) return; if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); keepName(); e.target.blur(); if (screen === 'name') acts.back(); } return; } // every other key is typing
    if (e.target?.type === 'range' && (e.code === 'ArrowLeft' || e.code === 'ArrowRight')) return;
    if (/^(Arrow|Tab)/.test(e.code)) el.dataset.keys = '';
    if (e.code === 'ArrowDown' || e.code === 'ArrowRight') { e.preventDefault(); step(1); }
    else if (e.code === 'ArrowUp' || e.code === 'ArrowLeft') { e.preventDefault(); step(-1); }
    else if ((e.code === 'Escape' || e.code === 'KeyP') && !e.repeat && screen !== 'finish' && (screen !== 'panel' || custom?.onBack)) { e.preventDefault(); back(); }
  };
  win.addEventListener('keydown', key); el.addEventListener('pointermove', () => { delete el.dataset.keys; }); // the yellow frame is for who goes through a menu with the keys
  /* a controller goes from section to section (../../ui/padnav.js); B is the way back */
  const offPad = padNav(win).layer({ el, z: 20, back, tabs: '.pt-tabs button', zones: ['.pt-top', '.pt-part', '.pt-pick', '.pt-strip', '.pt-foot', '.df-jumps', '.df-nick'] });

  return {
    showFinish: finish, showPanel: panel, hide,
    /// The lessons; back() puts up what was there before. teaches(): is there anything to show? learned: '2 of 31'.
    showTricks: tricks, teaches, get learned() { return teaches() ? learned() : ''; },
    /// Everything that can be set, over whatever is there: from a map too. back() comes after.
    showSettings: openSettings,
    /// Ask for the player's name; done() comes after.
    showName: openName,
    /// The result of an activity in the open world, over the game while it goes on. again() plays it once more; label is what that is called.
    showPassing: passing, endPassing, /** The same when the player leaves the street: news not yet answered may be told again */ dropPassing: replace,
    /// Something happened that the player may want to act on: a clip is ready.
    showNotice: notice,
    /// Keep a result as the best on this hill without showing it.
    keepBest,
    /// Is such a line, or a result, still up?
    get passing() { return !done.hidden; },
    /// Someone came or went, or the connection did.
    refreshOnline, /** Online play in a word or two, for the pause screen */ get onlineWords() { return netWords(); },
    /// What is being played, for the best scores.
    select(mode, route) { modeId = mode; routeId = route; },
    /// What leaving the game is called on the finish panel.
    setQuit(label) { quitLabel = label; },
    /// What going again is called on the finish panel.
    setAgain(label) { againLabel = label; },
    get screen() { return screen; }, /** The camera is being set: the picture is the one of the game */ get sees() { return screen === 'settings' && tab === 'camera'; },
    destroy() { hide(); offPad(); offRows(); offParts(); sized?.disconnect(); endPassing(); done.remove(); win.removeEventListener('keydown', key); el.remove(); },
  };
}
