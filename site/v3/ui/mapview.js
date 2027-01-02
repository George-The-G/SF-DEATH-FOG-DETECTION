/* What opens over a map, San Francisco's and a level's alike (George, 2027-01-02: one map screen for every place): the View panel and the list of runs. Whatever can be seen and chosen on a map goes through here, so that the two
   cannot drift apart; what a place has of its own it says in its parts. The same order everywhere: weather, time, what is on the streets, and Settings last. Looks: mapview.css; the parts: parts.js. Rules: docs/DESIGN_LANGUAGE.md, "The map".
     const v = createMapView({ parts() -> what stands on it (parts.js), set(id, v), slide(id, v), act(id) -> true: shut it first, changed(on), camera, drawn(): a picture is needed }); v.toggle(); v.redraw();
     runRows([{ i, name, stats, color, group, line: a CSS gradient, n: a number at the right }], sel) -> the HTML of the list */
import { esc, partsHtml, onParts, again } from './parts.js';

/** Its sections, for a controller (padnav.js). */
export const VIEW_ZONES = ['.pt-top', '.pt-pick', '.pt-fold'];

export function createMapView({ doc = document, parts, set = () => {}, slide = () => '', act = () => {}, changed = () => {}, camera = null, drawn = () => {} }) {
  const el = doc.createElement('div'); el.className = 'mv'; el.hidden = true; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'View');
  el.innerHTML = '<div class="pt-panel"><div class="pt-top"><h2>View</h2><button type="button" class="pt-out" data-x>Done</button></div><div class="pt-body"></div><div class="pt-foot"></div></div>'; doc.body.append(el);
  const panel = el.firstElementChild, body = el.querySelector('.pt-body'), more = () => body.classList.toggle('more', body.scrollHeight - body.clientHeight - body.scrollTop > 8);
  let stays = false; // the Settings page comes up in its place
  const folds = () => new Set([...body.querySelectorAll('details[open]')].map((d) => d.dataset.fold));
  const draw = () => { const open = folds(); again(body, partsHtml(parts().filter(Boolean).map((p) => (p.t === 'fold' && open.has(p.id) ? { ...p, open: true } : p)))); more(); };
  /* the map moves over into the free part of the picture while the panel is up, so that one sees what a choice does */
  let lean = 0, want = 0, run = 0; const step = () => {
    lean += (want - lean) * .22; if (Math.abs(want - lean) < .004) lean = want; const w = innerWidth, h = innerHeight, wide = w >= 700 || w > h;
    if (lean) camera.setViewOffset(w, h, wide ? w * .15 * lean : 0, wide ? 0 : h * .25 * lean, w, h); else camera.clearViewOffset(); drawn(); run = lean === want ? 0 : requestAnimationFrame(step);
  };
  const aside = (on) => { if (!camera) return; want = on ? 1 : 0; run ||= requestAnimationFrame(step); };
  let asked = 0; const redraw = () => { if (el.hidden || asked) return; asked = requestAnimationFrame(() => { asked = 0; if (!el.hidden) draw(); }); };
  const show = (on, at = '') => {
    if (on === !el.hidden) return; el.hidden = !on; aside(on || stays); if (on) { panel.classList.add('fresh'); body.textContent = ''; draw(); body.scrollTop = 0; const to = at && body.querySelector(`[data-part="${at}"], [data-fold="${at}"]`); if (to) { if (to.dataset.fold) to.open = true; to.scrollIntoView({ block: 'center' }); } } changed(on);
  };
  onParts(body, { set(id, v) { set(id, v); redraw(); }, slide, act(id) { stays = id === 'settings'; if (act(id)) show(false); else redraw(); stays = false; } });
  panel.addEventListener('animationend', () => panel.classList.remove('fresh')); body.addEventListener('scroll', more, { passive: true }); el.addEventListener('toggle', more, true);
  el.querySelector('[data-x]').onclick = () => show(false);
  const away = (e) => { if (!el.hidden && !e.target.closest?.('.mv, [data-view]')) show(false); }, key = (e) => { if (e.key === 'Escape' && !el.hidden) { e.preventDefault(); e.stopImmediatePropagation(); show(false); } };
  doc.addEventListener('pointerdown', away); doc.addEventListener('keydown', key, true);
  return { el, redraw, open: (at) => show(true, at), close: (stay = false) => { stays = stay; show(false); stays = false; }, toggle: (at) => show(el.hidden, at), get on() { return !el.hidden; },
    dispose() { doc.removeEventListener('pointerdown', away); doc.removeEventListener('keydown', key, true); el.remove(); } };
}

/** The list of runs at the top: all of the place first, then each run, under the part of the place it is in. */
export function runRows(runs, sel) {
  let group = '';
  return runs.map((r) => `${r.group && r.group !== group ? `<h3 class="pt-head">${esc(group = r.group)}</h3>` : ''}<button type="button" class="mv-run${r.i === sel ? ' on' : ''}" role="option" aria-selected="${r.i === sel}" data-i="${r.i}"><i${r.color ? ` style="background:${esc(r.color)}"` : ''}></i><span class="pt-t"><b>${esc(r.name)}</b><small>${esc(r.stats)}</small></span>${r.line ? `<u style="background:${esc(r.line)}"></u>` : ''}${r.n !== undefined && r.n !== '' ? `<em>${esc(r.n)}</em>` : ''}</button>`).join('');
}
