/* Learning a trick by trying it: the motion it wants stays on the screen, and what your thumbs did is drawn over it, so you can see how far off you were.
     createTries(want)            keeps the last try and pairs each touch with the stroke it was meant to be. No DOM, tested by tests_js/game/coach.test.mjs.
     createCoach({ doc, root })   draws both: the wanted motion dashed and white with a dot running along it, yours in amber.
   want: [{ from, up: ms, pts: [[x, y, ms from its start], ...], id: 0 the thumb that steers, 1 the other one }, ...], px, as createStrokes() in hand.js keeps them. */
import { along } from './lessons.js';

const NEXT = 900, TWICE = 60; // ms with no thumb down after which a touch begins a new try; ms over which a swipe is timed
const span = (pts) => { let best = [0, 0], d = 0; for (const p of pts) { const x = p[0] - pts[0][0], y = p[1] - pts[0][1], l = Math.hypot(x, y); if (l > d) { d = l; best = [x, y]; } } return [best, d]; };
/** The quickest it went, px per ms. */
export function quickest(pts) { let q = 0, a = 0; for (let i = 1; i < pts.length; i++) { while (a < i - 1 && pts[i][2] - pts[a + 1][2] >= TWICE) a++; const dt = pts[i][2] - pts[a][2]; if (dt >= TWICE * 0.6) q = Math.max(q, Math.hypot(pts[i][0] - pts[a][0], pts[i][1] - pts[a][1]) / dt); } return q; }
/** The stretch of a wanted stroke with the same pace as quickest(): its corners alone say too little. */
const dense = (q) => { const out = [], end = q.pts.at(-1)[2]; for (let t = 0; t <= end; t += 12) out.push([...along(q.pts, t), t]); out.push([...q.pts.at(-1).slice(0, 2), end]); return out; };
/** What to do otherwise next time, in a word or two; '' when the motion was about right. Judged loosely: the trick itself says whether it worked. */
export function advice(q, got) {
  const want = dense(q), [w, wl] = span(want), [g, gl] = span(got); if (wl < 20) return gl > 40 ? 'Keep it still' : '';
  if (gl > 20 && (w[0] * g[0] + w[1] * g[1]) / (wl * gl) < 0.35) return 'Another way'; if (gl < wl * 0.55) return 'Go further';
  const wq = quickest(want); return wq > 0.45 && quickest(got) < wq * 0.4 ? 'Swipe quicker' : '';
}

export function createTries(want = []) {
  let mine = [], down = 0, lifted = -1e9; const line = { top: 0 };
  const api = {
    /** Touches of the last try: { id, pts: [[x, y, t], ...], up, q: the stroke it was meant to be or null }. */
    get mine() { return mine; }, ok: false, get down() { return down; }, want, line,
    /** kind: 0 down, 1 move, 2 up. */
    touch(kind, id, x, y, t) {
      if (kind === 0) {
        if (!down && t - lifted > NEXT) { mine = []; api.ok = false; } down++; const steers = y >= line.top - 6 && !mine.some((m) => m.up === null && !m.other), used = new Set(mine.map((m) => m.q));
        const other = !steers && want.some((q) => q.id === 1), q = want.find((o) => !used.has(o) && (o.id === 1) === other) || null; mine.push({ id, pts: [[x, y, t]], up: null, other, q });
      } else { const m = mine.findLast((o) => o.id === id && o.up === null); if (!m) return; if (kind === 1) { const l = m.pts.at(-1); if (Math.hypot(x - l[0], y - l[1]) > 1.5 || t - l[2] > 40) m.pts.push([x, y, t]); if (m.pts.length > 1500) m.pts.splice(1, 500); } else { m.up = t; down = Math.max(0, down - 1); lifted = t; } }
    },
    clear() { mine = []; api.ok = false; down = 0; lifted = -1e9; },
  };
  return api;
}

const NS = 'http://www.w3.org/2000/svg', KEY = 'deathfog.coach', AMBER = '#ffb42e', REST = 900;
/** What the learner wants to see, kept on the device: hint, the wanted motion while trying; swipes, their own. */
export function createChoice(storage = null) {
  const d = { hint: true, swipes: true }; try { const o = JSON.parse(storage?.getItem(KEY) || 'null'); for (const k in d) if (o && typeof o[k] === 'boolean') d[k] = o[k]; } catch { /* blocked, or not ours */ }
  return { get hint() { return d.hint; }, get swipes() { return d.swipes; }, flip(k) { d[k] = !d[k]; try { storage?.setItem(KEY, JSON.stringify(d)); } catch { /* blocked */ } return d[k]; } };
}

export function createCoach({ doc = document, root = doc.body, choice = createChoice() } = {}) {
  const el = doc.createElementNS(NS, 'svg'); el.setAttribute('aria-hidden', 'true'); el.setAttribute('style', 'position:fixed;inset:0;width:100%;height:100%;overflow:visible;pointer-events:none;z-index:11;display:none;fill:none;stroke-linecap:round;stroke-linejoin:round'); root.append(el);
  const add = (tag, style) => { const e = doc.createElementNS(NS, tag); e.setAttribute('style', style); el.append(e); return e; }, at = (e, x, y) => { e.setAttribute('cx', x.toFixed(1)); e.setAttribute('cy', y.toFixed(1)); }, path = (pts) => `M${pts.map((p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('L')}`;
  let tries = createTries(), hints = [], own = [], t0 = 0, key = '', live = false;
  const clear = () => { tries.clear(); for (const o of own) for (const e of Object.values(o)) e.remove(); own = []; };
  const drop = () => { clear(); for (const h of hints) for (const e of Object.values(h)) e.remove(); hints = []; live = false; key = ''; el.style.display = 'none'; };
  return {
    choice, get tries() { return tries; }, clear, hide: drop, get on() { return live; },
    /** The motion to show from now on. k names it: the same k keeps the try that is drawn. */
    set(want, { k = '', top = 0 } = {}) {
      if (k && k === key) { tries.line.top = top; return; } drop(); key = k; live = true; tries = createTries(want); tries.line.top = top; t0 = 0; el.style.display = '';
      hints = want.map(() => ({ under: add('path', 'stroke:#0b1a22;stroke-width:8;opacity:.35'), line: add('path', 'stroke:#fff;stroke-width:3;stroke-dasharray:3 9;opacity:.95'), ring: add('circle', 'stroke:#fff;stroke-width:2.5'), end: add('circle', 'fill:#fff;opacity:.9'), dot: add('circle', 'fill:#fff;stroke:#0b1a22;stroke-width:3') })); for (const h of hints) { h.ring.setAttribute('r', 17); h.end.setAttribute('r', 4); h.dot.setAttribute('r', 11); }
    },
    touch(kind, id, x, y, t) { if (live) tries.touch(kind, id, x, y, t); },
    /** The try that is drawn did the trick: nothing to correct. */
    worked() { if (tries.mine.length) tries.ok = true; },
    /** Once a frame. t: the clock of touch(), ms. W: px across. */
    draw(t, { W = 1e4 } = {}) {
      if (!live) return; const { mine, want } = tries, first = mine.find((m) => m.q), end = Math.max(0, ...want.map((q) => q.up)); if (!t0) t0 = t;
      // with nothing touched the dots run round and round; from the first touch they keep the time it should be done in
      const now = first ? first.q.from + t - first.pts[0][2] : (t - t0) % (end + REST);
      want.forEach((q, i) => {
        const h = hints[i], m = mine.find((o) => o.q === q), dx = m ? m.pts[0][0] - q.pts[0][0] : 0, dy = m ? m.pts[0][1] - q.pts[0][1] : 0, p = q.pts.map(([x, y]) => [x + dx, y + dy]); for (const e of Object.values(h)) e.style.display = choice.hint ? '' : 'none'; if (!choice.hint) return; // drawn from where this thumb came down
        h.under.setAttribute('d', path(p)); h.line.setAttribute('d', path(p)); at(h.ring, ...p[0]); at(h.end, ...p.at(-1)); const [x, y] = along(q.pts, Math.max(0, now - q.from)); at(h.dot, x + dx, y + dy); h.dot.style.opacity = now >= q.from && now < q.up ? 1 : 0;
      });
      mine.forEach((m, i) => {
        const o = own[i] || (own[i] = { under: add('path', 'stroke:#0b1a22;stroke-width:10;opacity:.5'), line: add('path', `stroke:${AMBER};stroke-width:5`), from: add('circle', `fill:${AMBER}`), lift: add('circle', `stroke:${AMBER};stroke-width:4`), word: add('text', `fill:${AMBER};stroke:#0b1a22;stroke-width:4;paint-order:stroke;font:600 17px "Barlow Semi Condensed",system-ui,sans-serif;text-anchor:middle`) }), show = choice.swipes ? '' : 'none'; for (const e of Object.values(o)) e.style.display = show; if (show) return;
        const d = m.pts.length > 1 ? path(m.pts) : ''; o.under.setAttribute('d', d); o.line.setAttribute('d', d); o.from.setAttribute('r', 6); at(o.from, ...m.pts[0]); const l = m.pts.at(-1); o.lift.style.display = m.up === null ? 'none' : ''; o.lift.setAttribute('r', 13); at(o.lift, l[0], l[1]);
        if (m.up !== null && m.say === undefined) m.say = m.q ? advice(m.q, m.pts) : ''; const w = m.up === null ? '' : !tries.ok ? m.say : i ? '' : 'Got it'; if (o.word.textContent !== w) o.word.textContent = w; o.word.setAttribute('x', Math.min(W - 62, Math.max(62, l[0])).toFixed(1)); o.word.setAttribute('y', (l[1] - 26).toFixed(1));
      });
      while (own.length > mine.length) for (const e of Object.values(own.pop())) e.remove();
    },
    destroy() { drop(); el.remove(); },
  };
}
