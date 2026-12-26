/* What the other thumb is doing in a slide, for the player to see: a ring where it rests, and above it the grabs by name, each on the side it is moved to, in the same place every time. The one he does is bold, one he can't do on this edge is dim.
   Kept quiet, for a rider who knows it: before the slide only a faint ring, in the slide faint names, gone again once he has held a grab for a moment. In full in examples and while practising a grab.
   Reads the thumb (view of thumb.js) and the ride, changes neither. */
import { TRICKS, GRAB_AT, canGrab } from '../sim/tricks.js';

const TAUGHT = 4, SETTLED = 700, KEPT = 'deathfog.grabs', WIDE = 186, NS = 'http://www.w3.org/2000/svg', SHORT = { Nosegrab: 'Nose', Tailgrab: 'Tail', Stalefish: 'Stale' }, WAYS = ['mid', 'up', 'down', 'right', 'left']; // TAUGHT: grabs, on this phone, until an empty slide no longer says where the thumb goes. SETTLED: ms
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
/** The names round the thumb, { mid, up, down, right, left }: the same cross always. */
export const NAMES = Object.fromEntries(WAYS.map((k, i) => [k, SHORT[TRICKS[GRAB_AT[i]].name] || TRICKS[GRAB_AT[i]].name]));
/** The place in it that is lit. way: as in thumb.js. grab: the one he is doing, 0 none yet. heels: null before the slide. */
export const lit = (way, grab, heels) => WAYS[grab ? GRAB_AT.indexOf(grab) : heels === false && !canGrab(GRAB_AT[way], false) ? 0 : way];

/** Where the names go, WIDE by 78, for a thumb at x, y: over it, always. The score and what a slide earns make room instead: under says what lies behind the names, 'left' or 'right' for the half of the
    screen, with 'top' when they reach the score itself, '' for nothing. Up there they keep to one half, so that the other one is free. */
export function spot(x, y, W, H) {
  const free = H > W ? 276 : 156, t = Math.max(4, y - 136, Math.min(84, y - 116)), l = clamp(x - WIDE / 2, 2, W - WIDE - 2); if (t >= free) return { l, t, under: '' };
  const left = x < W / 2, gap = H > W ? 2 : 90; return { l: left ? Math.min(l, W / 2 - gap - WIDE) : Math.max(l, W / 2 + gap), t, under: (left ? 'left' : 'right') + (t < 112 ? ' top' : '') }; // sideways the score is only as wide as the gap in the middle
}

/** How much of it shows: 'full', 'faint', or 'ring' alone. held: ms since he last took a grab or changed it, 0 without one. hints: as set in the menu; without them no names. */
export const amount = ({ sliding, held = 0, full = false, hints = true }) => (full ? 'full' : hints && sliding && held < SETTLED ? 'faint' : 'ring');

export function createGrabs({ doc = document, root = doc.body } = {}) {
  const el = doc.createElement('div'), svg = doc.createElementNS(NS, 'svg'), add = (tag, style, at = {}) => { const e = doc.createElementNS(NS, tag); e.setAttribute('style', `fill:none;stroke-linecap:round;${style}`); for (const k in at) e.setAttribute(k, at[k]); svg.append(e); return e; };
  el.setAttribute('aria-hidden', 'true'); el.setAttribute('style', 'position:fixed;inset:0;pointer-events:none;z-index:12;display:none;color:#fff;font:500 17px/1.25 "Barlow Semi Condensed",system-ui,sans-serif;text-shadow:0 1px 4px #0b1a22d0,0 0 2px #0b1a22a0'); svg.setAttribute('style', 'position:absolute;inset:0;width:100%;height:100%;overflow:visible');
  const under = add('circle', 'stroke:#0b1a22;opacity:.4', { r: 34 }), ring = add('circle', 'stroke:#fff', { r: 34 }), line = add('path', 'stroke:#fff;stroke-width:4'), box = doc.createElement('div'), ask = doc.createElement('b');
  box.setAttribute('style', `position:absolute;left:0;top:0;width:${WIDE}px;display:grid;column-gap:8px;grid-template:repeat(3,26px)/54px 62px 54px;place-items:center;white-space:nowrap;transition:opacity .25s`); ask.setAttribute('style', 'position:absolute;left:0;top:0;white-space:nowrap;font-weight:600');
  ask.textContent = 'Other thumb: grab'; const AT = { up: '1/2', left: '2/1', mid: '2/2', right: '2/3', down: '3/2' }, names = {}; for (const k in AT) { const n = names[k] = doc.createElement('span'); n.style.gridArea = AT[k]; n.textContent = NAMES[k]; box.append(n); }
  el.append(svg, box, ask); root.append(el); let done = 0; try { done = +doc.defaultView.localStorage.getItem(KEPT) || 0; } catch { /* blocked */ }
  let was = 0, since = 0, told = '', over = '';
  const behind = (v) => { if (v !== over) { over = v; if (v) doc.body.dataset.dfNames = v; else delete doc.body.dataset.dfNames; } }, hide = () => { el.style.display = 'none'; was = 0; behind(''); };
  return {
    /** view: of thumb.js. s: { sliding, grab, heels }. W, H: the screen, top: the white line. hints: may it say where the thumb goes? full: he is learning a grab. */
    draw(view, { sliding, grab = 0, heels = false }, { W, H, top, hints = true, full = false, now = performance.now() }) {
      const o = view.hand, ask1 = !o && sliding && hints && done < TAUGHT && !!view.deck; if (grab && !was && ++done <= TAUGHT) try { doc.defaultView.localStorage.setItem(KEPT, String(done)); } catch { /* blocked */ }
      if (grab !== was) since = now; was = grab; if (!o && !ask1) { hide(); return; }
      const x = o ? o.ox : view.deck.x > W / 2 ? W * 0.2 : W * 0.8, y = o ? o.oy : top - 60, on = !!grab, show = amount({ sliding, held: grab ? now - since : 0, full, hints }), loud = show === 'full'; el.style.display = ''; box.style.display = o ? 'grid' : 'none'; ask.style.display = ask1 ? '' : 'none';
      for (const c of [under, ring]) { c.setAttribute('cx', x.toFixed(1)); c.setAttribute('cy', y.toFixed(1)); } svg.style.opacity = loud || ask1 ? 1 : on ? 0.55 : 0.4; ring.style.strokeWidth = on ? (loud ? 6 : 3) : 2; ring.style.strokeDasharray = on ? '' : '5 7'; under.style.strokeWidth = on && loud ? 11 : 6;
      line.setAttribute('d', o ? `M${x.toFixed(1)} ${y.toFixed(1)}L${o.x.toFixed(1)} ${o.y.toFixed(1)}` : 'M0 0'); if (ask1) { behind(''); ask.style.transform = `translate(${clamp(x, 72, W - 72).toFixed(1)}px,${(y - 54).toFixed(1)}px) translate(-50%,-50%)`; return; }
      const edge = sliding ? heels : null, way = lit(o.way, grab, edge), key = way + on + edge + loud, at = spot(x, y, W, H); box.style.opacity = show === 'ring' ? 0 : 1; if (show !== 'ring') behind(`on ${at.under}`.trim()); else if (!grab) behind(''); /* names that faded under a held grab leave the score where it is: no jump in mid slide */ box.style.transform = `translate(${at.l.toFixed(1)}px,${at.t.toFixed(1)}px)`;
      if (key !== told) { told = key; WAYS.forEach((k, i) => { const n = names[k], me = k === way; n.style.fontWeight = me ? 600 : 500; n.style.opacity = me ? (loud ? 1 : 0.9) : edge === false && !canGrab(GRAB_AT[i], false) ? (loud ? 0.3 : 0.2) : loud ? 0.75 : 0.5; n.style.fontSize = me && on && loud ? '24px' : '17px'; }); }
    },
    hide, destroy() { hide(); el.remove(); },
  };
}
