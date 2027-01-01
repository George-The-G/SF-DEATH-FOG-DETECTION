/* No line with a single leftover (George, 2027-01-01): choices that wrap share their lines out. First they try to stand in one line, a little closer together; then the lines are made even; cards in columns take another number of columns, or end in a line of three.
     keepRows(root) -> stop(): now and whenever something in root is drawn again, unfolded or gets another width, before it is seen
     tidy(root): once. What takes part: the lists in WRAPS and CARDS. Styles: .df-snug, .df-even, .df-thirds in game.css; .df-full and .df-thirds also in overworld.css and party.css. Rule: docs/DESIGN_LANGUAGE.md, "Lines of choices" */
export const WRAPS = '.df-ward-picks, .df-ward-colours, .df-cards.tight, .df-stats, .lv-seg, .cl-acts, .lv-acts, .ow-presets, #shapes', CARDS = '.df-rack-cards, .df-cards:not(.tight), .df-row, .df-acts, #places', FILL = '.ow-pin-actions, .ow-build-actions, #panel .row';
/** How many stand in each line, from their middles top to bottom. */
export function linesOf(mids, tol = 8) { const l = []; let at = null; for (const m of mids) { if (at === null || Math.abs(m - at) > tol) { l.push(0); at = m; } l[l.length - 1]++; } return l; }
export const leftover = (l) => l.length > 1 && l[l.length - 1] === 1 && l.some((n) => n > 1);
/** Columns for n cards where c fit: the most that leave no card alone; 0: two columns with the last three in one line. */
export function columns(n, c) { if (n <= c || c < 2) return c; for (let k = c; k > 1; k--) if (n % k !== 1) return k; return 0; }

const kids = (el) => [...el.children].filter((c) => c.getBoundingClientRect().width), lines = (el) => linesOf(kids(el).map((c) => { const r = c.getBoundingClientRect(); return r.top + r.height / 2; }));
function wrapped(el) {
  if (el.querySelector(':scope > .ow-btn')) { buttons(el); return; }
  el.classList.remove('df-snug', 'df-even'); el.style.maxWidth = ''; if (el.children.length < 3 || !el.clientWidth) return; let l = lines(el); if (l.length < 2) return;
  el.classList.add('df-snug'); l = lines(el); if (l.length < 2) return; el.classList.remove('df-snug'); l = lines(el); if (!leftover(l)) return;
  evened(el, l);
}
function evened(el, l, single = false) { // single: true where no line may hold just one
  /* narrower, as far as it takes, but never into one line more */
  const wide = el.clientWidth, most = l.length; el.classList.add('df-even'); for (let w = wide - 8; w > wide * 0.4; w -= 8) { el.style.maxWidth = `${w}px`; l = lines(el); if (l.length > most) break; if (!(single ? l.includes(1) : leftover(l))) return true; }
  el.classList.remove('df-even'); el.style.maxWidth = ''; return false;
}
/* buttons in words: even lines if there are any, or else every line is filled from edge to edge */
function buttons(el) { el.classList.remove('df-even', 'df-full'); el.style.maxWidth = ''; const k = kids(el).length; if (k < 3 || !el.clientWidth) return; const l = lines(el); if (leftover(l) && !evened(el, l, true)) el.classList.add('df-full'); }
function cards(el) {
  el.classList.remove('df-thirds'); el.style.gridTemplateColumns = ''; if (el.children.length < 3 || !el.clientWidth) return;
  const l = lines(el), lead = l[0] === 1 && l.length > 1, c = lead ? l[1] : l[0], n = el.children.length - lead, k = columns(n, c); // lead: the main button has the first line to itself
  if (k === c) return; if (k) el.style.gridTemplateColumns = `repeat(${k}, 1fr)`; else if (el.querySelector('.df-rack-drop')) el.style.gridTemplateColumns = '1fr'; else el.classList.add('df-thirds'); // his own, with a × each: too tight for three, so one under the other
}
export function tidy(root) { for (const el of root.querySelectorAll(WRAPS)) wrapped(el); for (const el of root.querySelectorAll(CARDS)) cards(el); for (const el of root.querySelectorAll(FILL)) buttons(el); }
export function keepRows(root) {
  const win = root.ownerDocument?.defaultView; if (!win?.MutationObserver) return () => {};
  const go = () => tidy(root), seen = new win.MutationObserver(go), sized = win.ResizeObserver && new win.ResizeObserver(go); seen.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] }); sized?.observe(root); root.addEventListener('toggle', go, true); const type = win.document.fonts; type?.addEventListener?.('loadingdone', go); go();
  return () => { type?.removeEventListener?.('loadingdone', go); seen.disconnect(); sized?.disconnect(); root.removeEventListener('toggle', go, true); };
}
