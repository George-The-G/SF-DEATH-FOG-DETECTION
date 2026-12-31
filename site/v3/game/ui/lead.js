/* The next corner in words: an arrow, the street and how far off it is. Shown from a few seconds before the corner, and all the while after a wrong turn. */
import { away } from '../core/units.js';
const SECS = 6, LEAST = 60;  // how long before a corner it shows (s, m)
const side = (a) => (a > 0 ? 'right' : 'left'), cap = (t) => t[0].toUpperCase() + t.slice(1);
const far = (m) => (m < 8 ? 'now' : away(m));

/// What to say for c (createLead().look()) at speed (m/s): { angle, name, note } or null. canReset: the reset button takes the rider back to the run.
export function leadWords(c, speed, canReset) {
  if (!c) return null;
  if (c.stuck) return canReset ? { angle: 180, name: 'Off the run', note: '\u21bb takes you back' } : null;
  if (c.around) return { angle: 180, name: 'Turn around', note: c.back ? 'to rejoin the run' : 'the run goes the other way' };
  const t = c.turn; if (!t || (!c.back && c.dist > Math.max(LEAST, speed * SECS))) return c.back ? { angle: 0, name: 'Straight on', note: 'to rejoin the run' } : null;
  const how = Math.abs(t.angle) < 40 ? `Keep ${side(t.angle)}` : Math.abs(t.angle) > 115 ? `Sharp ${side(t.angle)}` : cap(side(t.angle));
  const when = `${far(c.dist)}${c.then ? `, then ${side(c.then.angle)}` : c.back ? ' to rejoin' : ''}`; return { angle: t.angle, name: t.name || how, note: t.name ? `${how}, ${when}` : when };
}

export function createLeadHud({ doc, root }) {
  const el = doc.createElement('div'); el.className = 'df-turn'; el.hidden = true; el.innerHTML = '<svg viewBox="0 0 48 48" aria-hidden="true"><path class="u"/><path/></svg><span><b></b><small></small></span>'; root.appendChild(el);
  const paths = [...el.querySelectorAll('path')], name = el.querySelector('b'), note = el.querySelector('small'); let drawn = null;
  const say = (n, t) => { if (n.textContent !== t) n.textContent = t; };
  /* up from the bottom, then off at the angle of the corner */
  function arrow(a) {
    if (a === drawn) return; drawn = a; let d;
    if (Math.abs(a) >= 180) d = 'M33 42V18a9 9 0 0 0-18 0V34M7 26l8 9 8-9';
    else { const r = a * Math.PI / 180, L = Math.abs(a) > 100 ? 25 : 19, x0 = 24 - Math.sin(r) * 13, y0 = 21 + Math.cos(r) * 7, x = x0 + Math.sin(r) * L, y = y0 - Math.cos(r) * L, w = (q) => `${(x - Math.sin(r + q) * 11).toFixed(1)} ${(y + Math.cos(r + q) * 11).toFixed(1)}`; d = `M${x0.toFixed(1)} 44V${y0}L${x.toFixed(1)} ${y.toFixed(1)}M${w(0.7)}L${x.toFixed(1)} ${y.toFixed(1)}L${w(-0.7)}`; }
    for (const p of paths) p.setAttribute('d', d);
  }
  return {
    show(w) { el.hidden = !w; if (!w) return; arrow(Math.abs(w.angle) >= 180 ? 180 : Math.max(-150, Math.min(150, Math.round(w.angle / 15) * 15))); say(name, w.name); say(note, w.note); },
    destroy() { el.remove(); },
  };
}
