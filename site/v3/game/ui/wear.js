/* The wheels of your own board at a glance, while you ride: a wheel drawn as far as it is worn, and a word. The faint ring is the wheel as it was new, the solid one what is left of it, and a flat spot is a flat on it. Tapping it opens the boards, where new wheels are put on.
     icon = createWearIcon({ doc, root, onTap }); icon.show(state) with what wearState gives, null to hide; icon.destroy()
     wearState(board, worn): what to show for a build of skater/workshop.js whose wheels are `worn` (body.wear.worn). The worst of the four counts. */
import { wornOf } from '../skater/workshop.js';

const WORDS = { new: 'New', lips: 'Lipped', sharp: 'Sharp', thin: 'Thin', core: 'Cored', cored: 'Cored' };
/** { left: 0 to 1 of the urethane, word, tone: '' | 'warn' | 'bad', flat: has a flat spot } */
export function wearState(board, worn) {
  const b = { ...board, worn }, w = wornOf(b), ring = Math.max(1, (b.wheels.dia - b.wheels.coreDia) / 2), left = Math.max(0, Math.min(1, 1 - Math.max(...w.gone) / ring));
  const flat = Math.max(...w.flat) >= 0.1, cored = w.kind === 'core' || w.kind === 'cored';
  return { left, flat, word: cored ? WORDS[w.kind] : flat ? 'Flat spot' : WORDS[w.kind], tone: cored ? 'bad' : flat || w.kind === 'thin' ? 'warn' : '' };
}

const R = 15, CORE = 6; // of the drawing: a new wheel, and its core
/** The urethane that is left, as a path round the middle of a 36 by 36 drawing: a circle, with its underside cut straight where there is a flat spot. */
export function wheelPath({ left, flat }) {
  const r = +(CORE + 1.5 + (R - CORE - 1.5) * left).toFixed(1);
  if (!flat) return `M18 ${18 - r}a${r} ${r} 0 1 1 0 ${2 * r}a${r} ${r} 0 1 1 0 ${-2 * r}z`;
  const x = +(r * 0.66).toFixed(1), y = +(18 + r * 0.75).toFixed(1); // far flatter than in life, so that it is seen
  return `M${18 - x} ${y}A${r} ${r} 0 1 1 ${18 + x} ${y}z`;
}

export function createWearIcon({ doc = document, root = doc.body, onTap = () => {} } = {}) {
  const el = doc.createElement('button'); el.type = 'button'; el.className = 'df-wear'; el.hidden = true;
  el.innerHTML = `<svg viewBox="0 0 36 36" aria-hidden="true"><circle class="was" cx="18" cy="18" r="${R}"/><path class="now"/><circle class="core" cx="18" cy="18" r="${CORE}"/><circle class="axle" cx="18" cy="18" r="2"/></svg><span><b></b><small></small></span>`;
  root.appendChild(el);
  const now = el.querySelector('.now'), word = el.querySelector('b'), pct = el.querySelector('small');
  let shown = '';
  el.addEventListener('click', (e) => { e.stopPropagation(); el.blur(); onTap(); });
  for (const n of ['pointerdown', 'touchstart']) el.addEventListener(n, (e) => e.stopPropagation(), { passive: true }); // a tap here is no thumb on the board
  return {
    el,
    show(s) {
      el.hidden = !s; if (!s) return;
      const left = Math.round(s.left * 100), k = `${left} ${s.word} ${s.tone} ${s.flat}`; if (k === shown) return; shown = k;
      now.setAttribute('d', wheelPath(s)); word.textContent = s.word; pct.textContent = `${left}%`; el.dataset.tone = s.tone;
      el.setAttribute('aria-label', `Wheels: ${s.word}, ${left} percent left. Open your boards`);
    },
    destroy() { el.remove(); },
  };
}
