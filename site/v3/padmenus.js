/* San Francisco's map with a controller: what the buttons do there, for ui/padnav.js. app.js loads it once there is a controller, and hands in what it may do. */
import { padNav, orbitPad } from './ui/padnav.js';
import { VIEW_ZONES } from './ui/mapview.js';

/** h = { camera, controls, canvas, led() -> does something else hold the camera, city() -> the running city (city/join.js) or null, flying(), endFly(), closePicker(), closeSheet(), invalidate() } */
export function cityPad(h) {
  const $ = (id) => document.getElementById(id), nav = padNav(window), body = document.body, one = (q) => document.querySelector(q), press = (q) => { const e = typeof q === 'string' ? one(q) : q; if (e && !e.disabled && e.getClientRects().length) e.click(); };
  const above = () => !h.led() && !body.classList.contains('cl-on-street') && !body.classList.contains('cl-going') && !body.classList.contains('skating') && (!$('overlay') || $('overlay').classList.contains('hide')), seen = (q) => !!one(q)?.getClientRects().length;
  const map = orbitPad({ camera: h.camera, controls: h.controls, canvas: h.canvas, what: 'Choose', may: () => !h.flying(), moved: () => h.invalidate(3), pick: (x, y) => h.city()?.guide?.point(x, y) });
  nav.layer({
    el: () => body, open: above, z: 0, map, ordered: true, zones: ['#top', '.cl-pins', '#rail', '.cl-bar', '#dock'], not: '#rpop, .mv, .cl-card, .bspop, #foglab, .ab-root, .df-menu, .df-ward', first: '.cl-drop', lift: 6, room: () => innerWidth - $('dock').getBoundingClientRect().right - 24, again: () => one('.cl-drop'),
    back: () => { if (h.flying()) h.endFly(); }, menu: () => press('#gear'), keys: { X: [() => one('.cl-drop span')?.textContent || 'Start skating', () => press('.cl-drop'), () => seen('.cl-drop')], Y: ['Runs', () => press('#rbtn'), () => seen('#rbtn')] },
  });
  /* what opens over the map has the controller to itself; B closes it */
  const pop = (q, back, more = {}) => nav.layer({ el: () => { const e = one(q); return e && above() ? e : null; }, z: 5, back, ...more });
  pop('#rpop:not([hidden])', h.closePicker, { first: '.mv-run.on' });
  pop('.mv:not([hidden])', () => press('.mv [data-x]'), { zones: VIEW_ZONES });
  pop('.cl-card:not([hidden])', () => press('.cl-card [data-x]'), { zones: ['.cl-head', '.cl-acts'], first: '.cl-acts button' });
  pop('.bspop:not(.off)', () => press('.bspop:not(.off) .x'));
  pop('#foglab.open', () => press('#fogbtn'), { zones: ['label', '.look'] });
  pop('.bx-card:not([hidden])', () => press('.bx-card:not([hidden]) button'));
  nav.layer({ el: () => one('#overlay.err:not(.hide)'), z: 50 }); // Retry
  nav.layer({ el: () => one('.ab-root'), z: 40, back: () => press('.ab-close') });
}
