/* The thumb of an example: shown where it touches, how it moves and when it lifts. Two parts, so that any page can use them:
     createStrokes(strokes, opt)  a thumb that plays by itself. What it draws goes through the game's own reader (thumb.js), and what that sends drives the example, so the picture and the ride can't differ.
     createHand({ doc, root })    draws it: a ring where it touched down, a fading trail, a filled dot while it touches, an open ring that widens where it lifts. Needs no style sheet.
   A stroke is written as a lesson is (lessons.js): { from: ms, at: 'deck' | 'above' | 'side' | 'other' (a second finger, away from a slide to side: 1 right, -1 left), path: [[x, y, ms], ...], hold: ms }. On the deck x 1 is a full lean across, y 1 all the way forward and -1 all the way back; elsewhere px, up is +; at 'other' right is right for every rider. */
import { createThumb } from './thumb.js';
import { pathOf, along } from './lessons.js';

/** The thumb as the new skater reads it. */
export const newThumb = () => Object.assign(createThumb({ rise: true }), { letGo: true, steady: true, travel: 1 });
/** And the right one of two sticks (flick_ui.js). */
export const newRight = () => Object.assign(createThumb({ right: true, rise: true }), { letGo: true });
/** What pathOf() needs to know of a reader's screen. */
export function deckOf(thumb, W, H) { const v = thumb.view, h = v.home; return { W, H, top: v.top, home: h ? [h.x, h.y] : [W / 2, (v.top + H) / 2 + 6], held: null, reach: v.reach, rise: v.rise, ...(h ? { fore: thumb.fore, bak: h.bak } : {}) }; }

/** W, H, top: the screen and the white line, px. tall: as in thumb.size(). thumb: a reader of its own, never the player's. */
export function createStrokes(strokes, { W, H, top, tall = 1, stance = 1, thumb = newThumb() }) {
  thumb.size(W, H, top, tall); thumb.stance = stance; const deck = deckOf(thumb, W, H), T0 = 1000;
  const list = strokes.map((q) => { const { pts, end } = pathOf(q, deck, stance); return { from: q.from, up: q.from + end + (q.hold || 0), pts, id: q.at === 'other' ? 1 : 0, down: false, done: false }; });
  const hand = { x: 0, y: 0, down: false, n: 0, other: null }, hands = [hand]; // n: how many times it has touched. other: the same for a second finger, strokes at 'other'
  if (strokes.some((q) => q.at === 'other')) hands.push(hand.other = { x: 0, y: 0, down: false, n: 0 });
  return {
    hand, end: Math.max(0, ...list.map((q) => q.up)), thumb, want: list.map(({ from, up, pts, id }) => ({ from, up, pts, id })), // want: for coach.js
    /** What the reader sends at ms from the start, with what the skater is doing; ask once a tick, in order. */
    read(ms, flying = false, sliding = false) {
      const t = T0 + ms; thumb.feel(flying, sliding);
      for (const q of list) {
        if (q.done || ms < q.from) continue; if (!q.down) { q.down = true; hands[q.id].n++; thumb.down(q.id + 1, q.pts[0][0], q.pts[0][1], T0 + q.from); }
        const [x, y] = along(q.pts, Math.min(ms, q.up) - q.from), h = hands[q.id]; h.x = x; h.y = y; h.down = ms < q.up; thumb.move(q.id + 1, x, y, t); if (!h.down) { thumb.up(q.id + 1, t); q.done = true; }
      }
      return thumb.read(t);
    },
  };
}

const NS = 'http://www.w3.org/2000/svg', TRAIL = 520, LIFT = 480, MARK = 'fill:none;stroke-linecap:round;stroke-linejoin:round';
/** line: draw the white line too, for a page that has none. */
export function createHand({ doc = document, root = doc.body, line = false } = {}) {
  const el = doc.createElementNS(NS, 'svg'), add = (tag, style, at = {}) => { const e = doc.createElementNS(NS, tag); e.setAttribute('style', style); for (const k in at) e.setAttribute(k, at[k]); el.append(e); return e; };
  el.setAttribute('aria-hidden', 'true'); el.setAttribute('style', 'position:fixed;inset:0;width:100%;height:100%;overflow:visible;pointer-events:none;z-index:12;display:none');
  const edge = line ? add('path', `${MARK};stroke:#fff;stroke-width:2;opacity:.7`) : null;
  const under = add('path', `${MARK};stroke:#0b1a22;stroke-width:12;opacity:.45`), trail = add('path', `${MARK};stroke:#fff;stroke-width:6;opacity:.85`), from = add('circle', `${MARK};stroke:#fff;stroke-width:2`, { r: 15 });
  const dot = add('circle', 'fill:#fff;stroke:#0b1a22;stroke-width:3', { r: 20 }), lift = add('circle', `${MARK};stroke:#fff;stroke-width:4`), word = add('text', 'fill:#fff;stroke:#0b1a22;stroke-width:4;paint-order:stroke;font:600 17px "Barlow Semi Condensed",system-ui,sans-serif;text-anchor:middle');
  root.append(el); let two = null, pts = [], n = 0, was = false, liftAt = -1e9, told = '';
  const put = (e, x, y) => { e.setAttribute('cx', x.toFixed(1)); e.setAttribute('cy', y.toFixed(1)); };
  return {
    /** hand: { x, y, down, n } as createStrokes keeps it. now: ms of the example, not of the clock, so that slow motion is slow here too. top: the white line, px. */
    draw(hand, now, { W = 0, top = 0 } = {}) {
      if (hand.other) (two ||= createHand({ doc, root })).draw(hand.other, now, { W }); else two?.hide();
      el.style.display = ''; if (edge) edge.setAttribute('d', `M0 ${top}H${W}`);
      if (hand.n !== n || now < (pts.at(-1)?.[2] ?? -1)) { n = hand.n; pts = []; was = false; liftAt = -1e9; if (hand.down) put(from, hand.x, hand.y); }
      if (hand.down || was) pts.push([hand.x, hand.y, now]); if (was && !hand.down) { liftAt = now; put(lift, hand.x, hand.y); } was = hand.down; while (pts.length > 1 && now - pts[0][2] > TRAIL) pts.shift();
      const d = pts.length > 1 ? `M${pts.map((p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('L')}` : ''; under.setAttribute('d', d); trail.setAttribute('d', d);
      const k = (now - liftAt) / LIFT, up = k >= 0 && k < 1; dot.style.display = from.style.display = hand.down ? '' : 'none'; put(dot, hand.x, hand.y); lift.style.display = up ? '' : 'none'; if (up) { lift.setAttribute('r', (20 + 26 * k).toFixed(1)); lift.style.opacity = 1 - k; }
      const say = up ? 'Lift' : ''; if (say !== told) word.textContent = told = say; if (up) { word.setAttribute('x', Math.min(Math.max(hand.x, 24), (W || 1e4) - 24).toFixed(1)); word.setAttribute('y', (hand.y - 40).toFixed(1)); }
    },
    hide() { two?.hide(); el.style.display = 'none'; pts = []; n = -1; was = false; liftAt = -1e9; },
    destroy() { two?.destroy(); el.remove(); },
  };
}
