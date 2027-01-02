/* The parts every menu of the app is put together from: the map's View, Settings, Pause and its pages, the top of a run. One way to draw a choice, a switch, a slider or a row, wherever it stands (docs/DESIGN_LANGUAGE.md, "Parts").
   Each function gives HTML; looks: parts.css. attrs: what the page that uses it listens for, e.g. 'data-set="sound"'.
     partsHtml(list): a list of { t: 'head' | 'row' | 'switch' | 'pick' | 'slide' | 'fold' | 'note' | 'html', ... } one under the other
     onParts(root, { set(id, v), act(id, el), slide(id, v) }) -> stop(): what was changed. set: a switch, a choice or a slider let go; slide: while it moves; act: a row was pressed */
export const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/** In how many columns n short choices stand, so that no line holds a single one: 8 -> 4, 7 -> 4, 5 -> 3, 3 -> 3, and all on one line where the words are short enough (letters: of all of them together). long: words that need more room. */
export const columnsOf = (n, long = false, letters = Infinity) => { if (!long && letters * 8 + (n - 1) * 26 <= 330) return n; if (long) return [2, 3, 4].find((k) => n % k !== 1) || 2; for (const k of [4, 3]) if (n <= k || n % k !== 1) return Math.min(n, n === 6 || n === 5 ? 3 : k); return 3; };

const text = (label, sub) => `<span class="pt-t"><b>${esc(label)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</span>`;
/** A line that leads somewhere or does something: a word, and at the right how it stands now. */
export const row = ({ id, icon = '', label, sub = '', value = '', attrs = `data-part="${esc(id)}"`, cls = '' }) => `<button type="button" class="pt-row${cls ? ` ${cls}` : ''}" ${attrs}>${icon ? `<i class="pt-i">${icon}</i>` : ''}${text(label, sub)}${value !== '' ? `<em>${esc(value)}</em>` : ''}</button>`;
/** On or off. */
export const toggle = ({ id, icon = '', label, sub = '', on, attrs = `data-part="${esc(id)}"` }) => `<button type="button" class="pt-row pt-switch" role="switch" aria-checked="${!!on}" ${attrs}>${icon ? `<i class="pt-i">${icon}</i>` : ''}${text(label, sub)}<u aria-hidden="true"></u></button>`;
/** One of a few. of: [{ id, name, off: cannot be had now }] */
export const pick = ({ id, label = '', sub = '', sel, of, long = false, attrs = (q) => `data-part="${esc(id)}" data-v="${esc(q.id)}"` }) => `<div class="pt-pick${of.length < 4 && label && !long ? ' line' : ''}" role="group" aria-label="${esc(label)}">${label ? text(label, sub) : ''}<div class="pt-of" style="--n:${columnsOf(of.length, long, of.reduce((a, q) => a + q.name.length, 0))}">${of.map((q) => `<button type="button" ${attrs(q)} aria-pressed="${q.id === sel}"${q.off ? ' disabled' : ''}>${esc(q.name)}</button>`).join('')}</div></div>`;
/** More or less of something. words: what it stands at, at the right of its name; lo and hi: what its ends are. */
export const slide = ({ id, label, sub = '', lo = '', hi = '', min = 0, max = 100, step = 1, value, words = '', off = false, say = label, attrs = `data-part="${esc(id)}"` }) => `<label class="pt-slide${off ? ' off' : ''}">${text(label, sub)}<output>${esc(words)}</output><span class="pt-line">${lo ? `<small>${esc(lo)}</small>` : ''}<input type="range" ${attrs} min="${min}" max="${max}" step="${step}" value="${value}" style="--at:${share(value, min, max)}" aria-label="${esc(say)}"${words ? ` aria-valuetext="${esc(words)}"` : ''}>${hi ? `<small>${esc(hi)}</small>` : ''}</span></label>`;
export const share = (v, min, max) => ((v - min) / ((max - min) || 1)).toFixed(4);
/** What is needed now and then, behind a line that says how it stands. Edit and Done: ui/tokens.css. */
export const fold = ({ id, label, value = '', open = false, of }) => `<details class="pt-fold" data-fold="${esc(id)}"${open ? ' open' : ''}><summary>${text(label, value)}</summary><div>${partsHtml(of)}</div></details>`;
/** A word over its icon; a handful of them stand in a line. */
export const tile = ({ id, icon, label, attrs = `data-part="${esc(id)}"`, cls = '' }) => `<button type="button" class="pt-tile${cls ? ` ${cls}` : ''}" ${attrs}>${icon}<span>${esc(label)}</span></button>`;

const KINDS = { row, switch: toggle, pick, slide, fold, head: (p) => `<h3 class="pt-head">${esc(p.label)}</h3>`, note: (p) => `<p class="pt-note">${esc(p.label)}</p>`, html: (p) => p.html };
export const partsHtml = (list) => list.filter(Boolean).map((p) => KINDS[p.t](p)).join('');

export function onParts(root, { set = () => {}, act = () => {}, slide: moves = () => {} } = {}) {
  const mine = (e, q) => { const el = e.target.closest?.(q); return el && root.contains(el) ? el : null; };
  const click = (e) => { const b = mine(e, 'button[data-part]'); if (!b || b.disabled) return; const { part, v } = b.dataset; if (b.getAttribute('role') === 'switch') { const on = b.getAttribute('aria-checked') !== 'true'; b.setAttribute('aria-checked', String(on)); set(part, on, b); } else if (v !== undefined) { for (const o of b.parentElement.children) o.setAttribute('aria-pressed', String(o === b)); set(part, v, b); } else act(part, b); };
  const range = (e, f) => { const i = mine(e, 'input[type="range"][data-part]'); if (!i) return; i.style.setProperty('--at', share(i.value, i.min, i.max)); const words = f(i.dataset.part, +i.value, i); if (typeof words === 'string') { i.closest('label').querySelector('output').textContent = words; i.setAttribute('aria-valuetext', words); } };
  const input = (e) => range(e, moves), change = (e) => range(e, set), on = [['click', click], ['input', input], ['change', change]]; for (const [t, f] of on) root.addEventListener(t, f);
  return () => { for (const [t, f] of on) root.removeEventListener(t, f); };
}
/** Write a page again without moving what one has in hand: the scroll stays, and so does the focus. */
export function again(el, html, scroller = el) {
  const a = el.contains(el.ownerDocument.activeElement) ? el.ownerDocument.activeElement : null, key = a && ['part', 'v', 'a', 'custom', 'pick', 'id'].filter((k) => a.dataset[k] !== undefined).map((k) => `[data-${k}="${CSS.escape(a.dataset[k])}"]`).join(''), top = scroller.scrollTop;
  el.innerHTML = html; scroller.scrollTop = top; if (key) el.querySelector(key)?.focus({ preventScroll: true });
}
