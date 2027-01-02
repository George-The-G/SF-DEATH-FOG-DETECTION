/* Title screen, pause and finish panels. Modes and routes come in from the integrator; only the goals (goals.js) name a mode. */
import { GOAL_MODE, goals, earned, recordGoals, nextRank, betterRank } from './goals.js';
import { FLIPS } from './thumb.js';
import { MENU_ICONS } from '../../icons.js';
import { padHelp, padInUse, padLesson, PAD_DRIVING } from './pad.js';
import { padNav } from '../../ui/padnav.js';
import { deskActs } from '../../desk.js';
import { keepRows } from './rows.js';
import { isMetric, setUnits, unitsName } from '../core/units.js';
import { CATEGORIES, under } from './lessons.js';
const DEFAULT_MODES = [{ id: 'run', name: 'Downhill run', blurb: 'Beat the clock to the bottom. Tricks score.' }, { id: 'freeskate', name: 'Free skate', blurb: 'No clock. Learn the hill.' }];
const DEFAULT_ROUTES = [{ id: 'potrero', name: 'Potrero Hill', blurb: '20th & Kansas to 15th & Rhode Island' }];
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

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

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

export function createMenu({ doc = document, root = doc.body, modes = DEFAULT_MODES, routes = DEFAULT_ROUTES, onStart = () => {}, onResume = () => {}, onSaveRide = null, onRideFile = null, clips = null, lessons = null, online = null, nickname = null, wheels = null, steering = null, stance = () => 1, onRestart = () => {}, onQuit = () => {}, onHold = null, audio = null, input = null, newSkater = false, real = false, rewind = false, spots = false, tidy = false, onPractise = null, onRespawn = null, camera = null, engine = null, graphics = null, fps = null, people = null, onSkater = null, level = () => null, canSkater = () => true, teleport = null } = {}) { // onHold: stop the game, to look at a result. teleport: { label() -> what the button to a friend says, '' for none, go(back) }
  const win = doc.defaultView;
  const el = doc.createElement('div'); el.className = 'df-menu'; el.hidden = true; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true');
  root.appendChild(el);
  const ordered = modes.filter((m) => !m.hidden).sort((a, b) => (a.order || 0) - (b.order || 0));
  let screen = '', modeId = ordered[0]?.id, routeId = routes[0]?.id;
  let storage = null; try { storage = win.localStorage; } catch { /* blocked */ }

  const routesFor = () => { const mode = modes.find((m) => m.id === modeId); if (mode?.needsRoute === false) return []; return mode?.routes ? routes.filter((r) => mode.routes.includes(r.id)) : routes; };
  const soundBtn = () => (audio ? `<button type="button" class="df-btn ghost" data-a="mute" aria-pressed="${!audio.muted()}">Sound: ${audio.muted() ? 'off' : 'on'}</button>` : '');
  const touchBtn = () => (Object.keys(input?.schemes?.() || {}).length > 1 ? `<button type="button" class="df-btn ghost" data-a="touch">Controls: ${input.schemes()[input.scheme()]}</button>` : '');
  const musicBtn = () => (audio?.setMusicMuted ? `<button type="button" class="df-btn ghost" data-a="music" aria-pressed="${!audio.musicMuted()}">Music: ${audio.musicMuted() ? 'off' : 'on'}</button>` : '');
  /* the page that shows how the fog is made (story/), in a new tab so the game stays as it is */
  const storyLink = '<a class="df-btn ghost df-story" href="story/" target="_blank" rel="noopener">How the fog is made</a>';
  /* online = { label() -> 'off', 'joining', 'on, 3 here' .., on(), toggle() } */
  const onlineBtn = () => (online ? `<button type="button" class="df-btn" data-a="online" aria-pressed="${online.on()}">${icon('online')}<span>Online: ${online.label()}</span></button>` : '');
  /* beside it while you are online: the name the others see, and the way to change it */
  const nameBtn = () => (nickname && online?.on() ? `<button type="button" class="df-btn df-named" data-a="name">${icon('name')}<span>${nickname.get() ? `Name: ${esc(nickname.get())}` : 'Set name'}</span></button>` : '');
  const refreshOnline = () => {
    const b = online && el.querySelector('[data-a="online"]'); if (!b) return; relabel(b, `Online: ${online.label()}`); b.setAttribute('aria-pressed', String(online.on()));
    if (!b.closest('.df-acts')) return; const n = el.querySelector('[data-a="name"]'), had = n && n === doc.activeElement; n?.remove(); b.insertAdjacentHTML('afterend', nameBtn()); if (had) (el.querySelector('[data-a="name"]') || b).focus({ preventScroll: true });
  };
  /* nickname = { get(), set(v) -> as kept, max }: what other players online see over your head */
  const nameField = (label = true) => (nickname ? `<label class="df-nick">${label ? '<span>Your name</span>' : ''}<input type="text" data-name aria-label="Your name" maxlength="${nickname.max}" value="${esc(nickname.get())}" placeholder="Shown to others online" autocomplete="nickname" autocapitalize="words" spellcheck="false" enterkeyhint="done"></label>` : '');
  const keepName = () => { const f = el.querySelector('[data-name]'); if (!f || el.hidden) return; /* hidden: what an earlier screen left, saved when it was closed */ const kept = nickname.set(f.value); f.setAttribute('value', kept); f.value = kept; }; // the attribute too: openSub puts screens back from their HTML
  /* skating bests are kept under `real.`: they were set with real speeds. Those from before stay where they were and still count for stars (open/me.js). Buses and cars drive as they did */
  const bestKey = (route) => `deathfog.best.${kindOf() === 'skater' ? 'real.' : ''}${modeId}.${route}`;
  const bestOf = (route) => { try { return JSON.parse(storage.getItem(bestKey(route))); } catch { return null; } };
  const stars = (route) => earned(storage, route).map((got) => (got ? '★' : '☆')).join('');
  /* a hill card also says what you have done there */
  const hillCards = (list) => cards(list.map((r) => {
    const rank = bestOf(r.id)?.rank, got = [rank ? `Best rank ${rank}` : '', modeId === GOAL_MODE ? stars(r.id) : ''].filter(Boolean).join(' · ');
    return { ...r, note: got };
  }), routeId, 'route');
  const goalList = (list) => `<ul class="df-goals">${list.map((g) => `<li class="${g.done ? 'done' : ''}">${g.done ? '★' : '☆'} ${esc(g.text)}${g.fresh ? ' <em>New!</em>' : ''}</li>`).join('')}</ul>`;
  const cards = (list, sel, kind) => list.map((m) => `<button type="button" class="df-card${m.id === sel ? ' sel' : ''}" data-${kind}="${esc(m.id)}" aria-pressed="${m.id === sel}"><b>${m.color ? `<i class="df-sw" style="background:${esc(m.color)}"></i>` : ''}${esc(m.name)}</b>${m.blurb ? `<span>${esc(m.blurb)}</span>` : ''}${m.note ? `<small>${esc(m.note)}</small>` : ''}</button>`).join('');
  const rows = (all) => all.map((r) => `<tr>${r.map((c, i) => (i ? `<td>${c}</td>` : `<th>${c}</th>`)).join('')}</tr>`).join('');
  /* a flip and its swipe: a dot where the thumb goes down, an arrow where it lets go */
  const flipRow = (q) => { const i = stance() < 0 ? 1 : 0; return [q.name, `<span class="df-swipe"><svg viewBox="0 0 24 24" aria-hidden="true"><g${i ? ' transform="matrix(-1 0 0 1 24 0)"' : ''}><path d="${q.path}" marker-start="url(#df-dot)" marker-end="url(#df-tip)"/></g></svg>Above the line, swipe ${q.say[i]}, and let go</span>`]; };
  const MARKS = '<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs><marker id="df-dot" viewBox="0 0 6 6" refX="3" refY="3" markerWidth="3" markerHeight="3"><circle cx="3" cy="3" r="3" fill="currentColor"/></marker><marker id="df-tip" viewBox="0 0 8 8" refX="5" refY="4" markerWidth="4" markerHeight="4" orient="auto"><path d="M0 0L8 4L0 8Z" fill="currentColor" stroke="none"/></marker></defs></svg>';
  const controlRows = () => (input?.schemes?.() && TOUCH_CONTROLS[input.scheme()] ? rows((newSkater ? newThumb : TOUCH_CONTROLS[input.scheme()]).flatMap((r) => (r === FLIP_ROWS ? FLIPS.map(flipRow) : [r]))) : rows([['', 'Keys', 'Gamepad', 'Touch'], ...(newSkater ? NEW_KEYS : CONTROLS), ...(rewind ? [['Go back in time', 'Z', 'D-pad left', 'Beside Pause'], ...(spots ? [['Save spot, while choosing', 'C', 'Y', 'Save spot'], ['Back to spot', 'C', 'D-pad right', 'The flag']] : [])] : [])].map((r) => (tidy && r[3] === '↻' ? [...r.slice(0, 3), 'In Pause'] : r))));
  const controlsTable = () => '<details class="df-help" data-read><summary>How to play</summary>' + MARKS + '<table>' + controlRows() + '</table></details>';

  const focusables = () => [...el.querySelectorAll(tidy ? 'button, summary, a[href], input[type=range], [data-name]' : 'button, summary, a[href], [data-slide], [data-name]')].filter((e) => !e.closest('[hidden]'));
  const offRows = keepRows(el);
  const open = (name, html, focus) => {
    keepName(); screen = name; el.dataset.screen = name; el.innerHTML = `<div class="df-panel">${html}</div>`; el.hidden = false;
    el.querySelector(focus || '.primary')?.focus({ preventScroll: true });
  };
  const hide = () => { keepName(); el.hidden = true; screen = ''; };

  const title = (focus) => {
    const list = routesFor(); if (list.length && !list.some((r) => r.id === routeId)) routeId = list[0].id;
    open('title', '<h1 class="df-logo">Death Fog</h1><p class="df-tag">Bomb San Francisco hills before the street dries.</p>' +
      `<h2>Mode</h2><div class="df-cards">${cards(ordered, modeId, 'mode')}</div>` +
      `<p class="df-blurb">${esc(modes.find((x) => x.id === modeId)?.blurb)}</p>` + // short screens hide the text on the cards
      (modeId === GOAL_MODE && routeId ? `<h2>Goals on this hill</h2>${goalList(goals().map((g, i) => ({ text: g.text, done: earned(storage, routeId)[i] })))}` : '') +
      (list.length ? `<h2>Hill</h2><div class="df-cards">${hillCards(list)}</div>` : '') +
      `<div class="df-foot"><button type="button" class="df-btn primary" data-a="start">Start</button></div><div class="df-row">${soundBtn()}${musicBtn()}${touchBtn()}${onlineBtn()}</div>${nameField()}${storyLink}${tidy ? `<div class="df-row">${howBtn()}</div>` : controlsTable()}`, focus);
  };
  const howBtn = () => `<button type="button" class="df-btn ghost" data-a="how">${icon('help')}<span>Help</span></button>`;
  let bookY = 0; let quitLabel = 'Main menu', againLabel = 'Again', custom = null; // custom: the panel another file put up with showPanel
  /* sections = [{ title, kind, sel, tight: names only, in rows, cards: [{ id, name, blurb, color, note }] }], or in place of cards slide: { id, lo, hi, min, max, step, value, words(v) } with onSlide(id, v); buttons = [{ id, label, primary, ghost }]. onPick(kind, id), onButton(id), onBack() */
  const panel = (p, focus) => {
    custom = p;
    open('panel', (p.html ?? (p.logo ? '<h1 class="df-logo">Death Fog</h1>' : `<h2 class="df-head">${esc(p.head)}</h2>`) + (p.tag ? `<p class="df-tag">${esc(p.tag)}</p>` : '') +
      (p.sections || []).map((s) => `${s.title ? `<h2>${esc(s.title)}</h2>` : ''}${s.slide ? slideRow(s) : `<div class="df-cards${s.tight ? ' tight' : ''}">${cards(s.cards, s.sel, `pick="${esc(s.kind)}" data-id`)}</div>`}`).join('')) +
      (p.wheels ? '' : settings(p)) + `<div class="${p.wheels ? 'df-acts' : 'df-foot'}">${(p.buttons || []).map((b) => `${b.id === 'quit' && p.wheels && tidy ? onlineBtn() + nameBtn() : ''}<button type="button" class="df-btn${b.primary ? ' primary' : ''}" data-custom="${esc(b.id)}">${icon(b.icon)}<span>${esc(b.label)}</span></button>`).join('')}</div>` +
      (p.wheels ? settings(p) + deskRow() : ''), focus || (p.buttons?.some((b) => b.primary) ? '.primary' : '.df-card'));
  };
  /* what can be set, under the buttons while paused. Nothing on the pause screen sticks to the bottom: it used to cover the sliders on a phone */
  const switches = (hints = true, net = true) => `<div class="df-row">${soundBtn()}${musicBtn()}${hints ? hintsBtn() : ''}${touchBtn()}${net ? onlineBtn() : ''}${unitsBtn()}</div>${onSkater ? '' : nameField()}`; // the skater page has the name
  /* graphics = { get() -> 'auto' | 'sharp' | 'saver' | 'custom' or null, set(v) }: the map's own choice. fps = { on(), set(v) }. people = { on(), set(v) }: the other skaters lifelike or plain (render/easy.js). engine = { get() -> 'new' | 'old', set(v) }: gpu/index.js */
  const PICTURE = { auto: 'Automatic', sharp: 'Sharpest', saver: 'Save battery', custom: 'Custom' };
  const performanceRow = () => {
    const q = graphics?.get(), row = (q ? `<button type="button" class="df-btn" data-a="picture">Picture: ${PICTURE[q]}</button>` : '') +
      (fps ? `<button type="button" class="df-btn" data-a="fps" aria-pressed="${fps.on()}">Frame rate: ${fps.on() ? 'on' : 'off'}</button>` : '') + (people ? `<button type="button" class="df-btn" data-a="people">Other skaters: ${people.on() ? 'lifelike' : 'simple'}</button>` : '');
    const how = engine ? `<button type="button" class="df-btn" data-a="engine">Graphics: ${engine.get() === 'new' ? 'New (WebGPU)' : 'Classic'}</button>` : ''; // tapped: the other one, and the page starts again
    return (row || how) && `<div class="df-row">${row}${how}</div>`;
  };
  /* camera = { get() -> { tilt, lens, reach } each -1 to 1, set(key, v), reset() } */
  const CAMERA = [['tilt', 'Camera angle', 'Low', 'High', 'Camera angle, from low behind the skater to high above'], ['lens', 'Field of view', 'Narrow', 'Wide', 'Field of view, from narrow to wide'], ['reach', 'Distance', 'Near', 'Far', 'How far behind the camera follows']];
  /* camera.feel, where there is one: the same three for the sliders of render/feel.js, 0 to 1.5 */
  const SPEED = [['ahead', 'Look ahead', 'How far the camera looks into a bend at most: little on a straight, all of it in a hairpin'], ['bank', 'Lean', 'Camera leans into turns'], ['slide', 'Slide zoom', 'How close the camera comes in a slide'], ['rush', 'Rush', 'How much lower, closer and wider the view gets with speed'], ['blur', 'Blur', 'Motion blur at speed'], ['wind', 'Wind', 'Wind streaks at speed'], ['shake', 'Shake', 'Camera shake near the edge of grip, in slides and on rough road']];
  /* camera.follow, where there is one: the preview that goes by the skater (their turn and head) instead of the road */
  const TIMING = [['turnTime', 'Turn timing', 'How long the new camera takes to follow a turn, from quick to slow'], ['headTime', 'Height timing', 'How long the new camera takes to go down and up with your head, from quick to slow']];
  const followBtn = () => (camera.follow ? `<button type="button" class="df-btn" data-a="cam-follow" aria-pressed="${camera.follow.get()}">New camera preview: ${camera.follow.get() ? 'on' : 'off'}</button><div class="df-tune" data-timing${camera.follow.get() ? '' : ' hidden'}>${TIMING.map(([k, name, say]) => slider(`cam-feel-${k}`, name, 'Quick', 'Slow', 0, 150, 5, camera.feel.get()[k], say)).join('')}</div>` : '');
  /* on beta (camera.feel) the camera has a screen of its own, with its own button beside Settings; without it the three sliders stay in Settings */
  const camBtn = () => (camera?.feel ? `<button type="button" class="df-btn ghost" data-a="camera">${icon('camera')}<span>Camera</span></button>` : '');
  const openCamera = () => openSub('camera', 'camera', `<h2 class="df-head">Camera</h2>${cameraRows()}`);
  const cameraRows = () => (camera ? `<div class="df-tune df-cam">${followBtn()}${CAMERA.map(([k, name, lo, hi, say]) => slider(`cam-${k}`, name, lo, hi, -100, 100, 5, camera.get()[k], say)).join('')}${camera.feel ? SPEED.map(([k, name, say]) => slider(`cam-feel-${k}`, name, 'Off', 'Max', 0, 150, 5, camera.feel.get()[k], say)).join('') : ''}<button type="button" class="df-btn ghost" data-a="cam-reset">Reset camera</button></div>` : '');
  /* tidy (beta): Settings and How to play, side by side; everything that is set stands behind the first. How the fog is made is left to the map's About */
  const settings = (p) => (tidy ? (p.wheels || p.settings ? `<div class="df-row"><button type="button" class="df-btn ghost" data-a="settings"${p.wheels ? ' data-wheels' : ''}>${icon('settings')}<span>Settings</span></button>${camBtn()}${p.settings ? howBtn() : ''}</div>` : '') : (p.wheels ? `<div class="df-tune">${wheelRow()}</div>` : '') + (p.settings ? `${switches()}${storyLink}${controlsTable()}` : ''));
  const desk = deskActs(win), deskRow = () => (desk.length ? `<div class="df-row">${desk.map((d) => btn(d.id, d.icon, d.label)).join('')}</div>` : ''); // under both Pause menus, in the program for the computer only
  const PAD_FIRST = '.df-panel :is(button, input):not(.primary)'; // B is the way back for a controller, so it begins at the first setting
  let leaveSub = null, restate = false; // restate: the units changed on a screen of its own, so the one put aside is out of date
  /* the title and the pause screen say lengths and drops: written again. false for any other screen */
  const redraw = (name, focus) => { if (name !== 'title' && name !== 'pause') return false; if (name === 'title') title(`[data-a="${focus}"]`); else { pauseScreen(); el.querySelector(`[data-a="${focus}"]`)?.focus({ preventScroll: true }); } return true; };
  /* a screen of its own, from the pause or title screen; Back puts up the one it was opened from, as it was */
  const openSub = (name, from, html, focus) => {
    const before = el.innerHTML, was = screen;
    leaveSub = () => {
      keepName();
      screen = was; el.dataset.screen = was; el.innerHTML = before;
      if (restate) { restate = false; if (redraw(was, from)) return; }
      el.querySelector(`[data-a="${from}"]`)?.focus({ preventScroll: true });
      refreshOnline(); // the screen is put back as it was, and the connection may have moved since
    };
    open(name, `${html}<div class="df-foot"><button type="button" class="df-btn primary" data-a="back">${name === 'name' ? 'Done' : 'Back'}</button></div>`, focus || (padNav(win).on ? PAD_FIRST : undefined));
  };
  /* the name on a screen of its own. done(): what comes after, when it was not opened from the pause screen */
  const openName = (done = null) => { openSub('name', 'name', `<h2 class="df-head">Your name</h2>${nameField(false)}<p class="df-tag">Other players see it over your head.</p>`, '[data-name]'); if (!done) return; leaveSub = () => { keepName(); done(); };
    const t = Date.now(); el.addEventListener('mousedown', (e) => { if (Date.now() - t < 600 && e.target.dataset?.name === undefined) e.preventDefault(); }, { once: true }); // the tap that led here ends in a mouse press on this screen, which would take the focus, and the keyboard, away again
  };
  /* Hints have a line to themselves */
  const openSettings = (paused) => openSub('settings', 'settings', `<h2 class="df-head">Settings</h2>${performanceRow()}${camera?.feel ? '' : cameraRows()}${paused ? `<div class="df-tune">${wheelRow()}</div>` : ''}<div class="df-row">${hintsBtn()}</div>${rumbleBtn()}${switches(false, !paused)}${paused && onRideFile ? '<div class="df-row"><button type="button" class="df-btn ghost" data-a="ride-file">Share ride file for a problem report</button></div>' : ''}`); // paused, Online is on the pause screen itself
  /* one thumb: the basics, and on to Tricks for the rest; any other controls: their table */
  const openHow = () => {
    if (padInUse(doc)) { openSub('how', 'how', `<h2 class="df-head">Help</h2><div class="df-help"><table>${kindOf() === 'skater' ? rows([...padHelp(stance()), ['Buttons on the screen, while you ride', 'D-pad up, then A'], ...(rewind ? [['Go back in time', 'D-pad left. Then the left stick or the D-pad, and A. The right stick looks around, the triggers zoom, X shows the whole path'], ...(spots ? [['Save spot', 'Y, while you choose'], ['Back to spot', 'D-pad right']] : [])] : [])]) : rows(DRIVING.filter((r) => !r[4] || r[4] === kindOf()).map((r) => [r[0], PAD_DRIVING[r[0]]]))}</table></div>`); return; }
    const short = newSkater && teaches(), tricksToo = short && !!el.querySelector('[data-a="tricks"], [data-custom="tricks"]');
    openSub('how', 'how', `<h2 class="df-head">Help</h2><div class="df-help"><table>${short ? rows([...BASICS, ...(real ? IN_A_SLIDE : []), ...(rewind ? [BACK_IN_TIME, ...(spots ? [SPOT] : [])] : [])]) : kindOf() !== 'skater' ? rows(DRIVING.filter((r) => !r[4] || (r[4] === kindOf() && !(input?.schemes?.() && input.scheme() !== 'thumb'))).map((r) => (input?.schemes?.() ? [r[0], input.scheme() === 'thumb' ? r[1] : DRIVING_STICK[r[0]] || r[1]] : [r[0], r[2], r[3]]))) : controlRows()}</table></div>` +
      (short ? '<p class="df-tag">Flips, spins and slides are taught one at a time under Tricks, where you can practise each.</p>' : '') +
      (tricksToo ? '<div class="df-row"><button type="button" class="df-btn" data-a="how-tricks">Tricks</button></div>' : ''));
  };
  const rumbleBtn = () => (typeof input?.rumble?.() === 'boolean' ? `<div class="df-row"><button type="button" class="df-btn" data-a="rumble" aria-pressed="${input.rumble()}">Controller rumble: ${input.rumble() ? 'on' : 'off'}</button></div>` : '');
  const unitsBtn = () => `<button type="button" class="df-btn" data-a="units">Units: ${unitsName()}</button>`;
  const hintsBtn = () => (lessons ? `<button type="button" class="df-btn" data-a="hints" aria-pressed="${lessons.hints}">Hints: ${lessons.hints ? 'on' : 'off'}</button>` : '');
  /* the lessons, in order. Where they can be drawn, riding with one thumb; and with a controller in hand, to read */
  const teaches = () => !!lessons && kindOf() === 'skater' && (padInUse(doc) || (!!input?.schemes?.() && input.scheme() === 'thumb'));
  /* a shelf at a time (CATEGORIES in lessons.js): a row of shelves, and the lessons on the one picked. Opens on the shelf of the lesson that is next */
  /* with a controller (pad) a lesson says its sticks and buttons, in place of the thumb's way */
  /* one long scroll under headings (CATEGORIES in lessons.js), with "Jump to" in the bar that stays at the top. A controller's LB and RB go from heading to heading: each block of cards is a section (padnav.js) */
  const tricks = (back, sel, focus) => {
    const bookAt = bookY; // where the page was left
    const pad = padInUse(doc), p = lessons.progress, list = p.list, now = p.byId(sel) || p.now || list[0];
    const heads = CATEGORIES.map((c) => ({ ...c, all: under(list, c) })).filter((c) => c.all.length);
    const learned = (all) => `${all.filter(p.done).length} of ${all.length}`; // every card counts, each grab too: the headings add up to the total
    const card = (q) => ({ id: q.id, name: `${p.done(q) ? '★' : '☆'} ${q.name}`, blurb: pad ? padLesson(q.id, stance()) : q.say, note: p.done(q) || !p.count(q) ? '' : `${p.count(q)} of ${p.need(q)}` });
    const title = (id, word, all) => `<div class="df-book-head" data-head="${id}"><h2>${esc(word)}</h2><small>${learned(all)}</small></div>`;
    const blocks = heads.map((c, i) => (c.group && heads[i - 1]?.group !== c.group ? title(c.id, c.group, heads.filter((o) => o.group === c.group).flatMap((o) => o.all)) : '') +
      (c.group ? `<h3 data-head="${c.id}">${esc(c.name)}</h3>` : title(c.id, c.name, c.all)) + `<div class="df-cards">${cards(c.all.map(card), now.id, 'pick="lesson" data-id')}</div>`).join('');
    const jumps = heads.map((c) => `<button type="button" class="df-card" data-pick="jump" data-id="${c.id}"><b>${esc(c.name)}</b></button>`).join('');
    const $ = (q) => el.querySelector(q), list_ = () => $('.df-jumps'), shut = () => { list_().hidden = true; $('[data-pick="jumps"]').setAttribute('aria-expanded', 'false'); };
    panel({ html: `<div class="df-book"><div class="df-book-top"><div><h2 class="df-head">Tricks</h2><p class="df-tag">★ ${learned(list)} learned</p></div><button type="button" class="df-btn" data-pick="jumps" aria-expanded="false">Jump to</button><div class="df-cards df-jumps" hidden>${jumps}</div></div>` +
        `<p class="df-tag">Practise one anywhere as you ride.${pad ? ' D-pad up reaches Reset and Stop.' : ''}</p>${blocks}</div>`,
      buttons: [{ id: 'go', label: `Practise: ${now.name}`, primary: true }, { id: 'back', label: 'Back' }], onBack: () => { if (list_() && !list_().hidden) { shut(); $('[data-pick="jumps"]').focus({ preventScroll: true }); } else back(); },
      onPick: (kind, id) => {
        if (kind === 'lesson') { const y = el.scrollTop; tricks(back, id, `[data-pick="lesson"][data-id="${id}"]`); el.scrollTop = y; return; } // picked where it stands
        if (kind === 'jumps') { const open = list_().hidden; list_().hidden = !open; $('[data-pick="jumps"]').setAttribute('aria-expanded', String(open)); if (open) $('.df-jumps button').focus({ preventScroll: true }); return; }
        shut(); const to = $(`[data-head="${id}"]`); el.scrollTop += to.getBoundingClientRect().top - $('.df-book-top').getBoundingClientRect().bottom - 8; $(`[data-head="${id}"] ~ .df-cards .df-card`).focus({ preventScroll: true });
      },
      onButton: (id) => { bookY = el.scrollTop; if (id === 'back') { back(); el.scrollTop = 0; return; } lessons.practise(now.id, !onPractise); hide(); onResume(); onPractise?.(now); } }, focus || '.primary');
    if (!focus) el.scrollTop = bookAt;
  };
  const btn = (a, ic, word, more = '') => `<button type="button" class="df-btn${more}" data-a="${a}">${icon(ic)}<span>${esc(word)}</span></button>`;
  const rideBtn = () => (clips && clips.count() ? btn('clips', 'clips', 'Clips') : '') + (onSaveRide && kindOf() === 'skater' ? btn('ride', 'save', 'Save') : ''); // only a ride on the board is kept (core/reel.js)
  /* wheels = { get() -> 0 grippy .. 1 slidy or null, set(v) }: the skater's, changed while paused */
  /* steering = { get() -> share of the screen that steers, set(v), range: [least, most] }: the board's */
  const slider = (key, name, lo, hi, min, max, step, v, say) => `<label class="df-wheels"><span>${name}</span><small>${lo}</small><input type="range" data-tune="${key}" min="${min}" max="${max}" step="${step}" value="${Math.round(v * 100)}" aria-label="${say}"><small>${hi}</small></label>`;
  const slideRow = ({ title, slide: q }) => `<div class="df-slide"><label><small>${esc(q.lo)}</small><input type="range" data-slide="${esc(q.id)}" min="${q.min}" max="${q.max}" step="${q.step}" value="${q.value}" aria-label="${esc(title)}" aria-valuetext="${esc(q.words(q.value))}"><small>${esc(q.hi)}</small></label><output>${esc(q.words(q.value))}</output></div>`;
  const wheelRow = () => (kindOf() !== 'skater' ? '' : (wheels && wheels.get() !== null && !(tidy && newSkater) ? slider('wheels', 'Wheels', 'Grippy', 'Slidy', 0, 100, 5, wheels.get(), 'Wheels, from grippy to slidy') : '')
    + (steering && input?.scheme && input.scheme() === 'thumb' && input.schemes() ? slider('steer', 'Steering area', 'Short', 'Tall', steering.range[0] * 100, steering.range[1] * 100, 2, steering.get(), 'Steering area, from short with more room for tricks to tall and easy to steer') : ''));
  const kindOf = () => modes.find((x) => x.id === modeId)?.kind || 'skater';
  /* on an activity. In a vehicle the way out is to get out of it; a drive up a level begins at the top instead of again */
  const pauseScreen = () => { const kind = kindOf(), up = modeId === 'drive_up' || modeId === 'ride_along';
    const screenWords = globalThis.__seat?.screen(); // several on one screen (party.js): the layout, as in the street's Pause (open/street.js)
    open('pause', `<h2 class="df-head">Paused</h2><div class="df-acts">${btn('resume', 'resume', 'Resume', ' primary')}${screenWords ? btn('screen', 'screen', screenWords) : ''}${level() ? btn('level', 'online', 'Change level') : ''}${onRespawn && modeId !== 'ride_along' ? btn('respawn', 'reset', kind === 'skater' ? 'Reset' : `Reset ${kind}`) : ''}` +
    `${teleport?.label() ? btn('teleport', 'teleport', teleport.label()) : ''}${up ? btn('restart', 'top', 'To the top') : btn('restart', 'again', 'Restart')}${teaches() ? btn('tricks', 'tricks', 'Tricks') : ''}${onSkater && kind === 'skater' && canSkater() ? btn('me', 'skater', 'Skater') : ''}${rideBtn()}${tidy ? onlineBtn() + nameBtn() : ''}${quitLabel ? btn('quit', 'out', quitLabel) : ''}</div>${settings({ wheels: true, settings: true })}${deskRow()}`); };
  const finish = (r = {}) => { const best = recordBest(storage, bestKey(routeId), r); open('finish', sheet(r, best) +
      `<div class="df-foot"><button type="button" class="df-btn primary" data-a="restart">${esc(againLabel)}</button>${rideBtn()}<button type="button" class="df-btn" data-a="quit">${esc(quitLabel || 'Back to the street')}</button></div>`); };
  const rewound = (r) => (r.rewinds === 1 ? '1 rewind' : `${r.rewinds} rewinds`);
  /* a result with everything there is to say about it */
  const sheet = (r, best) => {
    const next = nextRank(r.ranks, r.score || 0);
    const chase = r.failed ? '' : next ? `${next.need.toLocaleString('en-US')} more points for rank ${next.letter}` : r.ranks ? 'Top rank. Beat your best score.' : r.next || '';
    const hill = modeId === GOAL_MODE && r.stats && !r.rewinds ? goalList(best.goals || recordGoals(storage, routeId, r)) : '';
    const stat = (label, value, isNew) => `<div class="df-stat"><span>${label}</span><b>${value}</b>${isNew ? '<em>New best</em>' : ''}</div>`;
    const tricks = (r.tricks || []).slice(-8).map((t) => `<li>${esc(t.name ?? t)}${t.points ? ` <b>${Math.round(t.points)}</b>` : ''}</li>`).join('');
    return `<h2 class="df-head">${esc(r.title || 'Finished')}</h2><div class="df-stats">` +
      (r.timeMs > 0 ? stat('Time', formatTime(r.timeMs), best.newTime) : '') + stat('Score', Math.round(r.score || 0).toLocaleString('en-US'), best.newScore) +
      (r.bestCombo ? stat('Best combo', Math.round(r.bestCombo).toLocaleString('en-US')) : '') +
      (r.rank != null ? stat('Rank', esc(r.rank)) : '') + (r.rows || []).map(([label, value]) => stat(esc(label), esc(value))).join('') + '</div>' +
      (tricks ? `<ul class="df-tricks">${tricks}</ul>` : '') +
      (r.rewinds ? `<p class="df-tag">With ${rewound(r)}, so it does not count as a best.</p>` : '') + (chase ? `<p class="df-chase">${esc(chase)}</p>` : '') + hill +
      `<p class="df-tag">Best: ${Math.round(best.score).toLocaleString('en-US')}${best.timeMs ? ` · ${formatTime(best.timeMs)}` : ''}</p>`;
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
    replace(); onAgain = again; onWatch = watch; onMore = full ? () => { onHold(); open('result', `${full}<div class="df-foot">${btn('resume', 'resume', 'Resume', ' primary')}${btn('once-more', 'again', label)}</div>`); onceMore = again; } : null; done.hidden = false; doneTimer = setTimeout(endPassing, 12000);
  };
  done.addEventListener('pointerup', (e) => { const b = e.target.closest('button'); if (!b) return; e.preventDefault(); audio?.unlock(); audio?.play('ui'); const go = b.classList.contains('watch') ? onWatch : b.classList.contains('df-more') ? onMore : b.className ? onAgain : null; endPassing(); go?.(); }); // not 'click': the other thumb may be on the stick

  const acts = {
    start: () => { hide(); onStart({ modeId, routeId }); },
    resume: () => { hide(); onResume(); },
    respawn: () => { hide(); onResume(); onRespawn(); },
    'once-more': () => { hide(); onceMore?.(); },
    back: () => leaveSub?.(),
    restart: () => { hide(); onRestart(); },
    quit: () => { if (onQuit() !== false) title(); },
    ...Object.fromEntries(desk.map((d) => [d.id, d.go])),
  };
  /* Tricks: the "Jump to" list shuts when the press or the ring goes elsewhere */
  for (const t of ['focusin', 'pointerdown']) el.addEventListener(t, (e) => { const list = el.querySelector('.df-jumps:not([hidden])'); if (!list || list.contains(e.target) || e.target.closest?.('[data-pick="jumps"]')) return; list.hidden = true; el.querySelector('[data-pick="jumps"]').setAttribute('aria-expanded', 'false'); });
  el.addEventListener('change', (e) => { if (e.target.dataset?.name !== undefined) keepName(); });
  el.addEventListener('change', (e) => { const k = e.target.dataset?.tune; if (k && !k.startsWith('cam-')) (k === 'steer' ? steering : wheels).set(e.target.value / 100); });
  el.addEventListener('input', (e) => { const k = e.target.dataset?.tune, own = e.target.dataset?.slide;
    if (own) { const v = +e.target.value, words = custom?.sections?.find((s) => s.slide?.id === own)?.slide.words(v) || ''; e.target.setAttribute('aria-valuetext', words); e.target.closest('.df-slide').querySelector('output').textContent = words; custom?.onSlide?.(own, v); return; }
    if (k?.startsWith('cam-')) { if (k.startsWith('cam-feel-')) camera.feel.set(k.slice(9), e.target.value / 100); else camera.set(k.slice(4), e.target.value / 100); el.classList.add('df-peek'); } }); // the menu thins out so the new view shows behind it
  for (const t of ['change', 'pointerup', 'pointercancel', 'focusout']) el.addEventListener(t, () => el.classList.remove('df-peek'));
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    audio?.unlock(); audio?.play('ui'); keepName(); // a tap on a button does not always take the focus from the name first
    if (b.dataset.pick !== undefined) { custom?.onPick?.(b.dataset.pick, b.dataset.id); return; }
    if (b.dataset.custom !== undefined) { custom?.onButton?.(b.dataset.custom, b); return; }
    if (b.dataset.mode !== undefined) { modeId = b.dataset.mode; title(`[data-mode="${modeId}"]`); return; }
    if (b.dataset.route !== undefined) { routeId = b.dataset.route; title(`[data-route="${routeId}"]`); return; }
    if (b.dataset.a === 'touch') { const all = Object.keys(input.schemes()); input.setScheme(all[(all.indexOf(input.scheme()) + 1) % all.length]); b.textContent = `Controls: ${input.schemes()[input.scheme()]}`; const table = el.querySelector('.df-help tbody'); if (table) table.innerHTML = controlRows(); return; }
    if (b.dataset.a === 'music') { audio.setMusicMuted(!audio.musicMuted()); b.textContent = `Music: ${audio.musicMuted() ? 'off' : 'on'}`; b.setAttribute('aria-pressed', String(!audio.musicMuted())); return; }
    if (b.dataset.a === 'me') { onSkater(pauseScreen); return; }
    if (b.dataset.a === 'level') { level()?.(() => pauseScreen()); return; }
    if (b.dataset.a === 'teleport') { teleport.go(() => redraw('pause', 'teleport')); return; }
    if (b.dataset.a === 'screen') { globalThis.__seat.turn(); redraw('pause', 'screen'); return; }
    if (b.dataset.a === 'engine') { b.textContent = 'Starting again'; engine.set(engine.get() === 'new' ? 'old' : 'new'); return; }
    if (b.dataset.a === 'picture') { const all = ['auto', 'sharp', 'saver']; graphics.set(all[(all.indexOf(graphics.get()) + 1) % all.length]); b.textContent = `Picture: ${PICTURE[graphics.get()]}`; return; }
    if (b.dataset.a === 'people') { people.set(!people.on()); b.textContent = `Other skaters: ${people.on() ? 'lifelike' : 'simple'}`; return; }
    if (b.dataset.a === 'fps') { fps.set(!fps.on()); b.textContent = `Frame rate: ${fps.on() ? 'on' : 'off'}`; b.setAttribute('aria-pressed', String(fps.on())); return; }
    if (b.dataset.a === 'cam-follow') { const on = !camera.follow.get(); camera.follow.set(on); b.textContent = `New camera preview: ${on ? 'on' : 'off'}`; b.setAttribute('aria-pressed', on); el.querySelector('[data-timing]').hidden = !on; return; }
    if (b.dataset.a === 'cam-reset') { camera.reset(); camera.feel?.reset(); for (const i of el.querySelectorAll('[data-tune^="cam-"]')) { const k = i.dataset.tune.slice(4); i.value = Math.round((k.startsWith('feel-') ? camera.feel.get()[k.slice(5)] : camera.get()[k]) * 100); } return; }
    if (b.dataset.a === 'online') { online.toggle(); refreshOnline(); return; }
    if (b.dataset.a === 'name') { openName(); return; }
    if (b.dataset.a === 'hints') { lessons.setHints(!lessons.hints); b.textContent = `Hints: ${lessons.hints ? 'on' : 'off'}`; b.setAttribute('aria-pressed', String(lessons.hints)); return; }
    if (b.dataset.a === 'units') { setUnits(isMetric() ? 'imperial' : 'metric'); b.textContent = `Units: ${unitsName()}`; if (!redraw(screen, 'units')) restate = true; return; }
    if (b.dataset.a === 'rumble') { input.setRumble(!input.rumble()); b.textContent = `Controller rumble: ${input.rumble() ? 'on' : 'off'}`; b.setAttribute('aria-pressed', String(input.rumble())); return; }
    if (b.dataset.a === 'tricks') { tricks(pauseScreen); return; }
    if (b.dataset.a === 'settings') { openSettings(b.dataset.wheels !== undefined); return; }
    if (b.dataset.a === 'how') { openHow(); return; }
    if (b.dataset.a === 'camera') { openCamera(); return; }
    if (b.dataset.a === 'how-tricks') { leaveSub(); el.querySelector('[data-a="tricks"], [data-custom="tricks"]').click(); return; } // as its own button would, so that Back there is the pause screen
    if (b.dataset.a === 'ride-file') { onRideFile().then((said) => { b.textContent = said; }); return; }
    if (b.dataset.a === 'clips' || b.dataset.a === 'ride') { const again = el.innerHTML, was = screen, back = () => { if (was === 'pause') pauseScreen(); else { screen = was; el.dataset.screen = was; el.innerHTML = again; el.hidden = false; el.querySelector('.primary')?.focus({ preventScroll: true }); } }; if (b.dataset.a === 'clips') clips.show(back); else onSaveRide(back).then((said) => { relabel(b, said); }); return; } // the finish panel is put back as it was: making it again would count the run twice
    if (b.dataset.a === 'mute') { audio.setMuted(!audio.muted()); b.textContent = `Sound: ${audio.muted() ? 'off' : 'on'}`; b.setAttribute('aria-pressed', String(!audio.muted())); return; }
    acts[b.dataset.a]?.();
  });

  const step = (d) => { const f = focusables(); if (f.length) f[(f.indexOf(doc.activeElement) + d + f.length) % f.length].focus(); };
  const key = (e) => {
    if (el.hidden || e.defaultPrevented) return;
    if (e.target?.dataset?.name !== undefined) { if (e.isComposing || e.keyCode === 229) return; if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); keepName(); e.target.blur(); if (screen === 'name') acts.back(); } return; } // every other key is typing
    if ((tidy || e.target?.dataset?.slide) && e.target?.type === 'range' && (e.code === 'ArrowLeft' || e.code === 'ArrowRight')) return;
    if (e.code === 'ArrowDown' || e.code === 'ArrowRight') { e.preventDefault(); step(1); }
    else if (e.code === 'ArrowUp' || e.code === 'ArrowLeft') { e.preventDefault(); step(-1); }
    else if ((screen === 'settings' || screen === 'camera' || screen === 'how' || screen === 'name') && (e.code === 'Escape' || e.code === 'KeyP') && !e.repeat) { e.preventDefault(); acts.back(); }
    else if ((screen === 'pause' || screen === 'result') && (e.code === 'Escape' || e.code === 'KeyP') && !e.repeat) { e.preventDefault(); acts.resume(); }
    else if (screen === 'panel' && custom?.onBack && (e.code === 'Escape' || e.code === 'KeyP') && !e.repeat) { e.preventDefault(); custom.onBack(); }
  };
  win.addEventListener('keydown', key);

  /* a controller goes from section to section (../../ui/padnav.js); B is the way back */
  const back = () => { if (screen === 'settings' || screen === 'camera' || screen === 'how' || screen === 'name') acts.back(); else if (screen === 'pause' || screen === 'result') acts.resume(); else if (screen === 'finish') acts.quit(); else if (screen === 'panel') custom?.onBack?.(); };
  const offPad = padNav(win).layer({ el, z: 20, back, zones: ['.df-acts', '.df-foot', '.df-row', '.df-tune', '.df-cards', '.df-slide', '.df-help', '.df-nick'] });

  return {
    showTitle: () => title(), showPause: pauseScreen, showFinish: finish, showPanel: panel, hide,
    /// The lessons; back() puts up what was there before. teaches(): is there anything to show?
    showTricks: tricks, teaches,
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
    refreshOnline,
    /// What is being played, for the best scores, when it was not picked on the title screen.
    select(mode, route) { modeId = mode; routeId = route; },
    /// What leaving the game is called on the pause and finish panels.
    setQuit(label) { quitLabel = label; },
    /// What going again is called on the finish panel.
    setAgain(label) { againLabel = label; },
    get screen() { return screen; },
    destroy() { hide(); offPad(); offRows(); endPassing(); done.remove(); win.removeEventListener('keydown', key); el.remove(); },
  };
}
