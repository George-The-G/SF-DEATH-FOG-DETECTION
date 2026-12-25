/* The test bed of the test page: pick a slide, ride it from the same start as every other time, say how it was, and only then see what was measured. Each kept attempt is one record in the
   page's database (attempts/...), with the thumb, the inputs, the settings and the build, so it can be ridden again after a change (replay.mjs).
   The three questions say what the rider noticed, not where the cause is: a slide that slips too soon may be the thumb's reading, the body's or the wheels'. */
import { SLIDES, SAME, MPH, seen, finished, measure, report } from './attempts.js';

const ASK = [['did', 'How well did you do it?', 'missed it', 'nailed it'], ['skater', 'How real did the skater move?', 'not at all', 'just like it'], ['slide', 'How real did the board slide?', 'not at all', 'just like it']];
const SURE = ['a guess', 'fairly', 'certain']; // 1 to 3: how much the answer itself can be leaned on
const el = (tag, props = {}, ...kids) => { const e = document.createElement(tag); for (const k in props) if (k in e) e[k] = props[k]; else e.setAttribute(k, props[k]); e.append(...kids); return e; };

/** createBed({ root, now, opts, settings, store, build, fresh, screen }): now() is the slider; opts(slide) puts the same board under every attempt; settings() what is set; store() the database or null; fresh() clears trails and camera. */
export function createBed({ root, now, put, course, opts, settings, store, build, fresh, screen }) {
  let slide = null, phase = 'list', rows = [], ticks = [], points = [], t0 = 0, x0 = 0, down = false, quiet = 0, at = 0, rec = null, kept = [], tried = {}, loaded = false;
  const show = (...kids) => { root.replaceChildren(...kids); root.className = phase === 'ready' || phase === 'ride' || phase === 'again' ? 'slim' : ''; root.scrollTop = 0; document.body.classList.toggle('riding', root.className === 'slim'); };
  const button = (text, on, main) => el('button', { textContent: text, onclick: on, className: main ? 'main' : '' });

  async function load() { // attempts kept on earlier visits, for the counts
    if (loaded) return; try { const db = await store(); if (!db) return; const all = await db.collection('attempts').limit(500).get(); loaded = true; const have = new Set(kept.map((k) => k.id)); for (const d of all.docs) if (!have.has(d.id)) { const v = d.data(); kept.push({ id: d.id, slide: v.slide, rate: v.rate || {}, build: v.build }); } if (phase === 'list') list(); } catch (e) { console.warn(e); }
  }
  function list() {
    phase = 'list'; slide = null; fresh();
    show(el('h2', { textContent: 'Pick a slide' }), el('p', { textContent: 'Every try starts the same: plain board, ordinary wheels, set speed and hill. Three tries of each is a good start.' }),
      el('ul', {}, ...SLIDES.map((s) => { const mine = kept.filter((k) => k.slide === s.id), mean = (k) => { const v = mine.map((m) => m.rate[k]).filter(Boolean); return v.length ? (v.reduce((a, b) => a + b, 0) / v.length).toFixed(1) : '–'; };
        return el('li', {}, el('button', { onclick: () => ready(s) }, el('b', { textContent: s.name }), el('small', { textContent: s.say }), el('i', { textContent: mine.length ? `${mine.length} ${mine.length === 1 ? 'try' : 'tries'}\nyou ${mean('did')}\nskater ${mean('skater')}\nslide ${mean('slide')}` : 'not tried', style: 'white-space:pre-line' }))); }))); load();
  }
  function ready(s) {
    slide = s; phase = 'ready'; opts(s); fresh(); rows = []; ticks = []; points = []; down = false; quiet = 0; at = 0; put(s.road ? 4 : 0, s.road ? 0 : s.mph / MPH);
    show(el('h2', { textContent: s.name }), el('p', { textContent: s.road ? `${s.say} Touch to set off.` : s.say }), el('div', { className: 'acts' }, button('Back to the list', list)));
  }
  const go = (x) => { rows = []; x0 = x; put(x, slide.mph / MPH); };

  function over() {
    const m = measure(slide, rows, ticks, points); rec = { slide: slide.id, made: new Date().toISOString(), v: 2, build, set: settings(), screen: screen(), x0, ticks: JSON.stringify(ticks), points: JSON.stringify(points), measured: m, rate: {}, sure: {}, notes: {} }; tried[slide.id] = (tried[slide.id] || 0) + 1; ask();
  }
  function ask() {
    phase = 'rate'; const facts = el('dl'), blind = el('p', { textContent: 'Say how it was first. What was measured shows once all three are answered.' }); for (const [name, value, goal, met] of report(slide, rec.measured)) facts.append(el('dt', { textContent: name }), el('dd', { textContent: value, className: met === null ? '' : met ? 'yes' : 'no' }), el('dd', { textContent: goal ? (met ? `as asked, ${goal}` : `asked: ${goal}`) : '' }));
    const keep = button('Keep it, try again', () => save(true), true), next = button('Keep it, back to the list', () => save(false)), say = el('p', { role: 'status' }), ok = () => { const all = ASK.every(([k]) => rec.rate[k] && rec.sure[k]); keep.disabled = next.disabled = !all; facts.hidden = !all; blind.hidden = all; if (all) rec.first ||= { rate: { ...rec.rate }, sure: { ...rec.sure } }; }; // the numbers must not lead the answer; first is what was said before seeing them
    const rate = ASK.map(([k, q, lo, hi]) => { const seg = el('div', { className: 'seg' }); for (let v = 1; v <= 5; v++) seg.append(el('button', { textContent: v, ariaLabel: `${v} of 5${v === 1 ? `, ${lo}` : v === 5 ? `, ${hi}` : ''}`, ariaPressed: String(rec.rate[k] === v), onclick: (e) => { rec.rate[k] = v; for (const b of seg.children) b.ariaPressed = String(b === e.currentTarget); ok(); } }));
      const sure = el('div', { className: 'seg' }, ...SURE.map((word, i) => el('button', { textContent: word, ariaPressed: String(rec.sure[k] === i + 1), onclick: (e) => { rec.sure[k] = i + 1; for (const b of sure.children) b.ariaPressed = String(b === e.currentTarget); ok(); } }))); sure.setAttribute('role', 'group'); sure.setAttribute('aria-label', `${q} How sure are you?`);
      const note = el('textarea', { id: `note-${k}`, rows: 1, maxLength: 1500, placeholder: 'What did you notice?', ariaLabel: `${q} Notes`, value: rec.notes[k] || '' }); note.oninput = () => { rec.notes[k] = note.value; }; return el('div', {}, el('div', { className: 'rate' }, el('span', { textContent: q }), seg, el('span'), el('span', { className: 'ends', textContent: `1 ${lo}, 5 ${hi}` })), el('div', { className: 'sure' }, el('span', { textContent: 'How sure?' }), sure), note); });
    async function save(more) {
      keep.disabled = next.disabled = true; say.textContent = 'Saving'; const id = `a${Date.now()}`;
      try { const db = await store(); if (!db) throw new Error('no storage'); await db.doc(`attempts/${id}`).set(rec); kept.push({ id, slide: rec.slide, rate: { ...rec.rate }, build }); if (more) ready(slide); else list(); } catch (e) { console.warn(e); say.textContent = 'It did not save. Your answers are still here, so try again.'; ok(); }
    }
    show(el('h2', { textContent: `${slide.name}, how was it?` }), blind, ...rate, facts, el('div', { className: 'acts' }, keep, next, button('Watch it again', replay), button('Throw it away', () => ready(slide))), say); ok();
  }
  function replay() { phase = 'again'; at = 0; fresh(); opts(slide); put(x0, slide.mph / MPH); show(el('h2', { textContent: 'The same ride again' }), el('div', { className: 'acts' }, button('Stop', ask))); }

  return {
    get on() { return phase === 'ready' || phase === 'ride' || phase === 'again'; }, get phase() { return phase; },
    open: list, leave() { phase = 'list'; slide = null; },
    /** The thumb, as it comes from the glass. Rolling along, the first touch is the start. */
    touch(kind, x, y, t) { if (phase === 'ready' && kind === 0) { phase = 'ride'; t0 = t; go(slide.road ? 4 : now().s.x); show(el('div', { className: 'acts' }, button('Done', () => over()))); } if (phase !== 'ride') return; if (kind === 0) down = true; if (kind === 2) down = false; points.push([Math.round((t - t0) * 10) / 10, kind, Math.round(x * 10) / 10, Math.round(y * 10) / 10]); },
    /** One tick; read() is the thumb's input. Gives the input used. */
    tick(t, read) {
      if (phase === 'ready') { if (slide.road) return { steer: 0, thr: 0, btn: 0 }; put(now().s.x + slide.mph / MPH / 60, slide.mph / MPH); return { steer: 0, thr: 0, btn: 0 }; }
      if (phase === 'again') { const q = ticks[at++]; if (!q) { ask(); return null; } const i = { steer: q[1], thr: q[2], btn: q[3] }; now().step(i, null); return i; }
      if (phase !== 'ride') return null; const i = read(); now().step(i, null); ticks.push([Math.round((t - t0) * 10) / 10, i.steer, i.thr, i.btn]); rows.push(seen(now().s, course())); quiet = down ? 0 : quiet + 1; if (finished(rows, quiet, slide)) over(); return i;
    },
  };
}
export { SAME };
