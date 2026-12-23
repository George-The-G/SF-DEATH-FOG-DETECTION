/* Title screen, pause and finish panels. Modes and routes come in from the integrator; only the goals (goals.js) name a mode. */
import { GOAL_MODE, goals, earned, recordGoals, nextRank, betterRank } from './goals.js';
const DEFAULT_MODES = [{ id: 'run', name: 'Downhill run', blurb: 'Beat the clock to the bottom. Tricks score.' }, { id: 'freeskate', name: 'Free skate', blurb: 'No clock. Learn the hill.' }];
const DEFAULT_ROUTES = [{ id: 'potrero', name: 'Potrero Hill', blurb: '20th & Kansas to 15th & Rhode Island' }];
const CONTROLS = [
  ['Drift (hold + steer)', 'Space', 'RB or A', 'DRIFT'], ['Steer', 'A D or arrows', 'Left stick', 'Left thumb'], ['Push / brake', 'W / S', 'Triggers or stick', 'Stick up / down'],
  ['Boost', 'Shift', 'LB', 'BOOST'], ['Ollie (hold, let go)', 'J', 'B', 'OLLIE'], ['Flip in air / manual', 'K', 'X', 'TRICK'], ['Grab (hold)', 'L', 'Y', 'GRAB'],
  ['Back on street', 'R', 'Back', '↻'], ['Pause', 'Esc', 'Start', '❚❚'],
];

const THUMB_CONTROLS = [
  ['Push', 'Swipe down at either side of the screen, by the foot. A longer, faster swipe is a harder push'], ['Steer', 'Thumb along the bottom, left and right'], ['Low and tall', 'Thumb forward is low, back is tall. Rolling: forward tucks, and it stays; right back puts the arms out, an air brake that bites when fast'],
  ['Carve', 'Lean further and the wheels start to tremble, then slip out. Ease off and they grip'], ['Slide', 'Swipe to a side and stay out there. Past the mark by the middle the wheels grip'], ['Hand down, squat, stand-up', 'Thumb forward, in the middle or back, before or during a slide. Low is steady at speed; standing is loose, and shaky when very fast'],
  ['180', 'Lean one way with the thumb forward, then swipe to the other side as you pull it back. Forward again to catch it. The further you leaned, the further it goes round'],
  ['Catch, pendulum', 'Ease back while the board goes round to stop it there: late in a 360 that is a 270 check. A fast swipe back swings any slide to the other side'],
  ['Ollie', 'Swipe up above the line. From the steering area, throw the thumb up past the line and off the screen. Tuck just before to go higher'], ['Turn in the air', 'Swipe up, keep hold and move to a side'], ['Flip', 'Flick up and to a side, and let go'], ['Flip with a 180', 'Flick, then touch again and hold; or turn into it'],
];
const STICK_CONTROLS = [
  ['Steer', 'Left stick. Up crouches, down stands tall and brakes'], ['Push', 'The Push button, one shove a tap'], ['Slide', 'Flick the right stick to a side and hold it there. The left stick forward gets low in it, back stands up'], ['Check, 180', 'Lean the left stick one way and pull the right one down to crouch, then throw both to the other side'],
  ['Ollie', 'Pull the right stick down, then flick it up'], ['Turn in the air', 'Keep hold after the flick and move to a side'], ['Flip', 'Flick up and to a side, and let go'],
];
const TOUCH_CONTROLS = { thumb: THUMB_CONTROLS, sticks: STICK_CONTROLS }; // by scheme; the stick and buttons are in the table with keys and gamepad

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/** m:ss.cc */
export function formatTime(ms) {
  const cs = Math.max(0, Math.floor((ms || 0) / 10));
  return `${Math.floor(cs / 6000)}:${String(Math.floor(cs / 100) % 60).padStart(2, '0')}.${String(cs % 100).padStart(2, '0')}`;
}

/** Best score and best time per mode and route. Storage may be missing or blocked; then nothing is kept. */
export function recordBest(storage, key, { score, timeMs, rank, failed }) {
  if (failed) timeMs = 0; // a run that did not finish sets no best time
  let old = null;
  try { old = JSON.parse(storage.getItem(key)); } catch { /* none */ }
  const best = { score: Math.max(old?.score || 0, score || 0), timeMs: timeMs > 0 ? Math.min(old?.timeMs || Infinity, timeMs) : old?.timeMs || 0 };
  const top = failed ? old?.rank : betterRank(old?.rank, typeof rank === 'string' && /^[SABCD]$/.test(rank) ? rank : undefined);
  if (top) best.rank = top;
  try { storage.setItem(key, JSON.stringify(best)); } catch { /* private mode */ }
  return { ...best, newScore: (score || 0) > (old?.score || 0), newTime: timeMs > 0 && !!old?.timeMs && timeMs < old.timeMs };
}

export function createMenu({ doc = document, root = doc.body, modes = DEFAULT_MODES, routes = DEFAULT_ROUTES, onStart = () => {}, onResume = () => {}, onSaveRide = null, online = null, wheels = null, steering = null, onRestart = () => {}, onQuit = () => {}, audio = null, input = null } = {}) {
  const win = doc.defaultView;
  const el = doc.createElement('div'); el.className = 'df-menu'; el.hidden = true; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true');
  root.appendChild(el);
  const ordered = modes.filter((m) => !m.hidden).sort((a, b) => (a.order || 0) - (b.order || 0));
  let screen = '', modeId = ordered[0]?.id, routeId = routes[0]?.id, raf = 0, prev = 0;
  let storage = null; try { storage = win.localStorage; } catch { /* blocked */ }

  const routesFor = () => { const mode = modes.find((m) => m.id === modeId); if (mode?.needsRoute === false) return []; return mode?.routes ? routes.filter((r) => mode.routes.includes(r.id)) : routes; };
  const soundBtn = () => (audio ? `<button type="button" class="df-btn ghost" data-a="mute" aria-pressed="${!audio.muted()}">Sound: ${audio.muted() ? 'off' : 'on'}</button>` : '');
  const touchBtn = () => (input?.schemes?.() ? `<button type="button" class="df-btn ghost" data-a="touch">Controls: ${input.schemes()[input.scheme()]}</button>` : '');
  const musicBtn = () => (audio?.setMusicMuted ? `<button type="button" class="df-btn ghost" data-a="music" aria-pressed="${!audio.musicMuted()}">Music: ${audio.musicMuted() ? 'off' : 'on'}</button>` : '');
  /* online = { label() -> 'off', 'joining', 'on, 3 here' .., on(), toggle() } */
  const onlineBtn = () => (online ? `<button type="button" class="df-btn" data-a="online" aria-pressed="${online.on()}">Online: ${online.label()}</button>` : '');
  const refreshOnline = () => { const b = online && el.querySelector('[data-a="online"]'); if (b) { b.textContent = `Online: ${online.label()}`; b.setAttribute('aria-pressed', String(online.on())); } };
  const bestOf = (route) => { try { return JSON.parse(storage.getItem(`deathfog.best.${modeId}.${route}`)); } catch { return null; } };
  const stars = (route) => earned(storage, route).map((got) => (got ? '★' : '☆')).join('');
  /* a hill card also says what you have done there */
  const hillCards = (list) => cards(list.map((r) => {
    const rank = bestOf(r.id)?.rank, got = [rank ? `Best rank ${rank}` : '', modeId === GOAL_MODE ? stars(r.id) : ''].filter(Boolean).join(' · ');
    return { ...r, note: got };
  }), routeId, 'route');
  const goalList = (list) => `<ul class="df-goals">${list.map((g) => `<li class="${g.done ? 'done' : ''}">${g.done ? '★' : '☆'} ${esc(g.text)}${g.fresh ? ' <em>New!</em>' : ''}</li>`).join('')}</ul>`;
  const cards = (list, sel, kind) => list.map((m) => `<button type="button" class="df-card${m.id === sel ? ' sel' : ''}" data-${kind}="${esc(m.id)}" aria-pressed="${m.id === sel}"><b>${m.color ? `<i class="df-sw" style="background:${esc(m.color)}"></i>` : ''}${esc(m.name)}</b>${m.blurb ? `<span>${esc(m.blurb)}</span>` : ''}${m.note ? `<small>${esc(m.note)}</small>` : ''}</button>`).join('');
  const rows = (all) => all.map((r) => `<tr>${r.map((c, i) => (i ? `<td>${c}</td>` : `<th>${c}</th>`)).join('')}</tr>`).join('');
  const controlRows = () => (input?.schemes?.() && TOUCH_CONTROLS[input.scheme()] ? rows(TOUCH_CONTROLS[input.scheme()]) : rows([['', 'Keys', 'Gamepad', 'Touch'], ...CONTROLS]));
  const controlsTable = () => '<details class="df-help"><summary>How to play</summary><table>' + controlRows() + '</table></details>';

  const focusables = () => [...el.querySelectorAll('button, summary')];
  const open = (name, html, focus) => {
    screen = name; el.dataset.screen = name; el.innerHTML = `<div class="df-panel">${html}</div>`; el.hidden = false;
    el.querySelector(focus || '.primary')?.focus({ preventScroll: true });
    if (!raf && win.requestAnimationFrame) { prev = padMask(); raf = win.requestAnimationFrame(poll); }
  };
  const hide = () => { el.hidden = true; screen = ''; if (raf) win.cancelAnimationFrame(raf); raf = 0; };

  const title = (focus) => {
    const list = routesFor(); if (list.length && !list.some((r) => r.id === routeId)) routeId = list[0].id;
    open('title', '<h1 class="df-logo">Death Fog</h1><p class="df-tag">Bomb San Francisco hills before the street dries.</p>' +
      `<h2>Mode</h2><div class="df-cards">${cards(ordered, modeId, 'mode')}</div>` +
      `<p class="df-blurb">${esc(modes.find((x) => x.id === modeId)?.blurb)}</p>` + // short screens hide the text on the cards
      (modeId === GOAL_MODE && routeId ? `<h2>Goals on this hill</h2>${goalList(goals().map((g, i) => ({ text: g.text, done: earned(storage, routeId)[i] })))}` : '') +
      (list.length ? `<h2>Hill</h2><div class="df-cards">${hillCards(list)}</div>` : '') +
      `<div class="df-foot"><button type="button" class="df-btn primary" data-a="start">Start</button></div><div class="df-row">${soundBtn()}${musicBtn()}${touchBtn()}${onlineBtn()}</div>${controlsTable()}`, focus);
  };
  let quitLabel = 'Main menu', againLabel = 'Again', custom = null; // custom: the panel another file put up with showPanel
  /* sections = [{ title, kind, sel, cards: [{ id, name, blurb, color, note }] }], buttons = [{ id, label, primary, ghost }]. onPick(kind, id), onButton(id), onBack() */
  const panel = (p, focus) => {
    custom = p;
    open('panel', (p.logo ? '<h1 class="df-logo">Death Fog</h1>' : `<h2 class="df-head">${esc(p.head)}</h2>`) + (p.tag ? `<p class="df-tag">${esc(p.tag)}</p>` : '') +
      (p.sections || []).map((s) => `${s.title ? `<h2>${esc(s.title)}</h2>` : ''}<div class="df-cards">${cards(s.cards, s.sel, `pick="${esc(s.kind)}" data-id`)}</div>`).join('') +
      (p.wheels ? '' : settings(p)) + `<div class="${p.wheels ? 'df-acts' : 'df-foot'}">${(p.buttons || []).map((b) => `<button type="button" class="df-btn${b.primary ? ' primary' : ''}" data-custom="${esc(b.id)}">${esc(b.label)}</button>`).join('')}</div>` +
      (p.wheels ? settings(p) : ''), focus || (p.buttons?.some((b) => b.primary) ? '.primary' : '.df-card'));
  };
  /* what can be set, under the buttons while paused. Nothing on the pause screen sticks to the bottom: it used to cover the sliders on a phone */
  const settings = (p) => (p.wheels ? `<div class="df-tune">${wheelRow()}</div>` : '') + (p.settings ? `<div class="df-row">${soundBtn()}${musicBtn()}${touchBtn()}${onlineBtn()}</div>${controlsTable()}` : '');
  const rideBtn = () => (onSaveRide ? '<button type="button" class="df-btn" data-a="ride">Save this ride</button>' : '');
  /* wheels = { get() -> 0 grippy .. 1 slidy or null, set(v) }: the skater's, changed while paused */
  /* steering = { get() -> share of the screen that steers, set(v), range: [least, most] }: the board's */
  const slider = (key, name, lo, hi, min, max, step, v, say) => `<label class="df-wheels"><span>${name}</span><small>${lo}</small><input type="range" data-tune="${key}" min="${min}" max="${max}" step="${step}" value="${Math.round(v * 100)}" aria-label="${say}"><small>${hi}</small></label>`;
  const wheelRow = () => (kindOf() !== 'skater' ? '' : (wheels && wheels.get() !== null ? slider('wheels', 'Wheels', 'Grippy', 'Slidy', 0, 100, 5, wheels.get(), 'Wheels, from grippy to slidy') : '')
    + (steering && input?.scheme && input.scheme() === 'thumb' && input.schemes() ? slider('steer', 'Steering area', 'Short', 'Tall', steering.range[0] * 100, steering.range[1] * 100, 2, steering.get(), 'Steering area, from short with more room for tricks to tall and easy to steer') : ''));
  const kindOf = () => modes.find((x) => x.id === modeId)?.kind || 'skater';
  const pauseScreen = () => open('pause', '<h2 class="df-head">Paused</h2><div class="df-acts"><button type="button" class="df-btn primary" data-a="resume">Resume</button>' +
    `<button type="button" class="df-btn" data-a="restart">Restart</button>${rideBtn()}<button type="button" class="df-btn" data-a="quit">${esc(quitLabel)}</button></div>${settings({ wheels: true, settings: true })}`);
  const finish = (r = {}) => {
    const best = recordBest(storage, `deathfog.best.${modeId}.${routeId}`, r);
    const next = nextRank(r.ranks, r.score || 0);
    const chase = r.failed ? '' : next ? `${next.need.toLocaleString('en-US')} more points for rank ${next.letter}` : r.ranks ? 'Top rank. Beat your best score.' : r.next || '';
    const hill = modeId === GOAL_MODE && r.stats ? goalList(recordGoals(storage, routeId, r)) : '';
    const stat = (label, value, isNew) => `<div class="df-stat"><span>${label}</span><b>${value}</b>${isNew ? '<em>New best</em>' : ''}</div>`;
    const tricks = (r.tricks || []).slice(-8).map((t) => `<li>${esc(t.name ?? t)}${t.points ? ` <b>${Math.round(t.points)}</b>` : ''}</li>`).join('');
    open('finish', `<h2 class="df-head">${esc(r.title || 'Finished')}</h2><div class="df-stats">` +
      (r.timeMs > 0 ? stat('Time', formatTime(r.timeMs), best.newTime) : '') + stat('Score', Math.round(r.score || 0).toLocaleString('en-US'), best.newScore) +
      (r.bestCombo ? stat('Best combo', Math.round(r.bestCombo).toLocaleString('en-US')) : '') +
      (r.rank != null ? stat('Rank', esc(r.rank)) : '') + (r.rows || []).map(([label, value]) => stat(esc(label), esc(value))).join('') + '</div>' +
      (tricks ? `<ul class="df-tricks">${tricks}</ul>` : '') +
      (chase ? `<p class="df-chase">${esc(chase)}</p>` : '') + hill +
      `<p class="df-tag">Best: ${Math.round(best.score).toLocaleString('en-US')}${best.timeMs ? ` · ${formatTime(best.timeMs)}` : ''}</p>` +
      `<div class="df-foot"><button type="button" class="df-btn primary" data-a="restart">${esc(againLabel)}</button>${rideBtn()}<button type="button" class="df-btn" data-a="quit">${esc(quitLabel)}</button></div>`);
  };

  /* in the open world a run ends in a line of text at the top, and you ride on under it. It goes away by itself */
  const done = doc.createElement('div'); done.className = 'df-way df-done'; done.hidden = true; done.setAttribute('role', 'status'); root.appendChild(done);
  let doneTimer = 0, onAgain = null; const endPassing = () => { clearTimeout(doneTimer); done.hidden = true; onAgain = null; };
  const passing = (r, again, label) => {
    const best = recordBest(storage, `deathfog.best.${modeId}.${routeId}`, r), next = nextRank(r.ranks, r.score || 0); if (modeId === GOAL_MODE && r.stats) recordGoals(storage, routeId, r);
    const facts = [r.timeMs > 0 ? formatTime(r.timeMs) : '', `${Math.round(r.score || 0).toLocaleString('en-US')} points`, best.newScore || best.newTime ? 'New best' : next && !r.failed ? `${next.need.toLocaleString('en-US')} more for ${next.letter}` : ''];
    done.innerHTML = `<span><b>${esc(r.title || 'Finished')}${r.rank != null ? `, rank ${esc(r.rank)}` : ''}</b><small>${facts.filter(Boolean).map(esc).join(' · ')}</small></span><button type="button" class="df-again">${esc(label)}</button><button type="button" aria-label="Close">×</button>`;
    endPassing(); onAgain = again; done.hidden = false; doneTimer = setTimeout(endPassing, 12000);
  };
  done.addEventListener('pointerup', (e) => { const b = e.target.closest('button'); if (!b) return; e.preventDefault(); audio?.unlock(); audio?.play('ui'); const go = b.className ? onAgain : null; endPassing(); go?.(); }); // not 'click': the other thumb may be on the stick

  const acts = {
    start: () => { hide(); onStart({ modeId, routeId }); },
    resume: () => { hide(); onResume(); },
    restart: () => { hide(); onRestart(); },
    quit: () => { if (onQuit() !== false) title(); },
  };
  el.addEventListener('change', (e) => { const k = e.target.dataset?.tune; if (k) (k === 'steer' ? steering : wheels).set(e.target.value / 100); });
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    audio?.unlock(); audio?.play('ui');
    if (b.dataset.pick !== undefined) { custom?.onPick?.(b.dataset.pick, b.dataset.id); return; }
    if (b.dataset.custom !== undefined) { custom?.onButton?.(b.dataset.custom, b); return; }
    if (b.dataset.mode !== undefined) { modeId = b.dataset.mode; title(`[data-mode="${modeId}"]`); return; }
    if (b.dataset.route !== undefined) { routeId = b.dataset.route; title(`[data-route="${routeId}"]`); return; }
    if (b.dataset.a === 'touch') { const all = Object.keys(input.schemes()); input.setScheme(all[(all.indexOf(input.scheme()) + 1) % all.length]); b.textContent = `Controls: ${input.schemes()[input.scheme()]}`; el.querySelector('.df-help tbody').innerHTML = controlRows(); return; }
    if (b.dataset.a === 'music') { audio.setMusicMuted(!audio.musicMuted()); b.textContent = `Music: ${audio.musicMuted() ? 'off' : 'on'}`; b.setAttribute('aria-pressed', String(!audio.musicMuted())); return; }
    if (b.dataset.a === 'online') { online.toggle(); refreshOnline(); return; }
    if (b.dataset.a === 'ride') { onSaveRide().then((said) => { b.textContent = said; }); return; }
    if (b.dataset.a === 'mute') { audio.setMuted(!audio.muted()); b.textContent = `Sound: ${audio.muted() ? 'off' : 'on'}`; b.setAttribute('aria-pressed', String(!audio.muted())); return; }
    acts[b.dataset.a]?.();
  });

  const step = (d) => { const f = focusables(); if (f.length) f[(f.indexOf(doc.activeElement) + d + f.length) % f.length].focus(); };
  const key = (e) => {
    if (el.hidden || e.defaultPrevented) return;
    if (e.code === 'ArrowDown' || e.code === 'ArrowRight') { e.preventDefault(); step(1); }
    else if (e.code === 'ArrowUp' || e.code === 'ArrowLeft') { e.preventDefault(); step(-1); }
    else if (screen === 'pause' && (e.code === 'Escape' || e.code === 'KeyP') && !e.repeat) { e.preventDefault(); acts.resume(); }
    else if (screen === 'panel' && custom?.onBack && (e.code === 'Escape' || e.code === 'KeyP') && !e.repeat) { e.preventDefault(); custom.onBack(); }
  };
  win.addEventListener('keydown', key);

  /* Gamepad in menus: stick or d-pad moves, A presses, B or Start resumes. Edges only. */
  function padMask() {
    let m = 0;
    try {
      for (const g of win.navigator.getGamepads?.() || []) {
        if (!g) continue;
        const b = (i) => !!g.buttons[i]?.pressed;
        if (b(13) || b(15) || g.axes[1] > 0.6 || g.axes[0] > 0.6) m |= 1;
        if (b(12) || b(14) || g.axes[1] < -0.6 || g.axes[0] < -0.6) m |= 2;
        if (b(0)) m |= 4;
        if (b(1) || b(9)) m |= 8;
      }
    } catch { /* no gamepad API */ }
    return m;
  }
  function poll() {
    const m = padMask(), down = m & ~prev; prev = m;
    raf = win.requestAnimationFrame(poll);
    if (down & 1) step(1);
    if (down & 2) step(-1);
    if (down & 4) doc.activeElement?.closest?.('.df-menu') && doc.activeElement.click();
    if (down & 8 && screen === 'pause') acts.resume(); else if (down & 8 && screen === 'panel') custom?.onBack?.();
  }

  return {
    showTitle: () => title(), showPause: pauseScreen, showFinish: finish, showPanel: panel, hide,
    /// The result of an activity in the open world, over the game while it goes on. again() plays it once more; label is what that is called.
    showPassing: passing, endPassing,
    /// Someone came or went, or the connection did.
    refreshOnline,
    /// What is being played, for the best scores, when it was not picked on the title screen.
    select(mode, route) { modeId = mode; routeId = route; },
    /// What leaving the game is called on the pause and finish panels.
    setQuit(label) { quitLabel = label; },
    /// What going again is called on the finish panel.
    setAgain(label) { againLabel = label; },
    get screen() { return screen; },
    destroy() { hide(); endPassing(); done.remove(); win.removeEventListener('keydown', key); el.remove(); },
  };
}
