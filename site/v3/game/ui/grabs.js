/* What the other thumb is doing in a slide, for the player to see: a ring where it rests, and above it the grabs by name, each on the side it is moved to. The one he does is bold.
   Before the slide the ring says that he is ready to grab; in a slide without one it shows where the thumb could go. Reads the thumb (view of thumb.js) and the ride, changes neither. */
import { TRICKS, GRAB_AT } from '../sim/tricks.js';

const TAUGHT = 4, NS = 'http://www.w3.org/2000/svg', SHORT = { Nosegrab: 'Nose', Tailgrab: 'Tail' }, WAYS = ['mid', 'up', 'down', 'right', 'left']; // TAUGHT: grabs until an empty slide no longer says where the thumb goes
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), named = (id) => SHORT[TRICKS[id].name] || TRICKS[id].name;
/** The names round the thumb, { mid, up, down, left, right }. out: the way the slide went, 1 right. Not known before it: heels null. */
export function around(heels, out) {
  if (heels == null) return { mid: 'Grab', up: 'Nose', down: 'Tail', left: '', right: '' };
  const g = heels ? GRAB_AT.heel : GRAB_AT.toe, lean = g[3] === g[0] ? '' : named(g[3]), off = named(g[4]);
  return { mid: named(g[0]), up: named(g[1]), down: named(g[2]), left: out > 0 ? off : lean, right: out > 0 ? lean : off };
}
/** Which of them the thumb asks for. way: as in thumb.js, 3 with the slide and 4 against it. */
export const place = (way, out) => (way < 3 ? WAYS[way] : (way === 3) === (out > 0) ? 'right' : 'left');

/** Where the names go, 200 by 78, for a thumb at x, y: over it, which would cover them. A thumb too high for that under the score and what a slide earns has them beside it, on the side with room, or
    under it in the middle of an upright phone. */
export function spot(x, y, W, H) {
  const free = H > W ? 236 : 156, film = x - 100 < 98 && H > W ? 276 : free; // px from the top that the score needs, and the film button on the left under it
  if (y - 136 >= film) return [clamp(x - 100, 2, W - 202), y - 136];
  const top = Math.max(free, y - 39), right = x + 44, left = x - 244, fits = [right + 200 <= W - 2, left >= 2]; if (fits[0] || fits[1]) return [fits[0] && (x < W / 2 || !fits[1]) ? right : left, top];
  return [clamp(x - 100, 2, W - 202), Math.max(free, y + 44)];
}

export function createGrabs({ doc = document, root = doc.body } = {}) {
  const el = doc.createElement('div'), svg = doc.createElementNS(NS, 'svg'), add = (tag, style, at = {}) => { const e = doc.createElementNS(NS, tag); e.setAttribute('style', `fill:none;stroke-linecap:round;${style}`); for (const k in at) e.setAttribute(k, at[k]); svg.append(e); return e; };
  el.setAttribute('aria-hidden', 'true'); el.setAttribute('style', 'position:fixed;inset:0;pointer-events:none;z-index:12;display:none;color:#fff;font:500 17px/1.25 "Barlow Semi Condensed",system-ui,sans-serif;text-shadow:0 1px 4px #0b1a22d0,0 0 2px #0b1a22a0'); svg.setAttribute('style', 'position:absolute;inset:0;width:100%;height:100%;overflow:visible');
  const under = add('circle', 'stroke:#0b1a22;opacity:.4', { r: 34 }), ring = add('circle', 'stroke:#fff', { r: 34 }), line = add('path', 'stroke:#fff;stroke-width:4'), box = doc.createElement('div'), ask = doc.createElement('b');
  box.setAttribute('style', 'position:absolute;left:0;top:0;width:200px;display:grid;column-gap:8px;grid-template:repeat(3,26px)/1fr auto 1fr;place-items:center;white-space:nowrap'); ask.setAttribute('style', 'position:absolute;left:0;top:0;white-space:nowrap;font-weight:600');
  ask.textContent = 'Other thumb: grab'; const AT = { up: '1/2', left: '2/1', mid: '2/2', right: '2/3', down: '3/2' }, names = {}; for (const k in AT) { const n = names[k] = doc.createElement('span'); n.style.gridArea = AT[k]; box.append(n); }
  el.append(svg, box, ask); root.append(el); let done = 0, was = 0, told = '';
  const hide = () => { el.style.display = 'none'; was = 0; };
  return {
    /** view: of thumb.js. s: { sliding, grab, heels }. W, H: the screen, top: the white line. hints: may it say where the thumb goes? */
    draw(view, { sliding, grab = 0, heels = false }, { W, H, top, hints = true }) {
      const o = view.hand, ask1 = !o && sliding && hints && done < TAUGHT && !!view.deck; if (grab && !was) done++; was = grab; if (!o && !ask1) { hide(); return; }
      const x = o ? o.ox : view.deck.x > W / 2 ? W * 0.2 : W * 0.8, y = o ? o.oy : top - 60, on = !!grab; el.style.display = ''; box.style.display = o ? 'grid' : 'none'; ask.style.display = ask1 ? '' : 'none';
      for (const c of [under, ring]) { c.setAttribute('cx', x.toFixed(1)); c.setAttribute('cy', y.toFixed(1)); } ring.style.strokeWidth = on ? 6 : 2; ring.style.strokeDasharray = on ? '' : '5 7'; under.style.strokeWidth = on ? 11 : 6;
      line.setAttribute('d', o ? `M${x.toFixed(1)} ${y.toFixed(1)}L${o.x.toFixed(1)} ${o.y.toFixed(1)}` : 'M0 0'); if (ask1) { ask.style.transform = `translate(${clamp(x, 72, W - 72).toFixed(1)}px,${(y - 54).toFixed(1)}px) translate(-50%,-50%)`; return; }
      const list = around(sliding ? heels : null, o.out), way = place(o.way, o.out), key = Object.values(list).join() + way + on, [bx, by] = spot(x, y, W, H); box.style.transform = `translate(${bx.toFixed(1)}px,${by.toFixed(1)}px)`;
      if (key !== told) { told = key; for (const k in names) { const n = names[k], me = k === way; n.textContent = list[k]; n.style.fontWeight = me ? 600 : 500; n.style.opacity = me ? 1 : 0.7; n.style.fontSize = me && on ? '24px' : '17px'; } }
    },
    hide, destroy() { el.remove(); },
  };
}
