/* The lesson beside an example, on both test pages: its name, what the thumb does step by step with the step of this moment in bold, and one button. The example plays round and round until
   Go lets you try it, with the steps still there; Show me plays it again. how: [[ms, text], ...], each from when it is the one to do. */
const STYLE = `#tutor{position:fixed;left:16px;right:16px;z-index:2;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:0 14px;align-items:center;max-width:460px;text-shadow:0 1px 5px #0b1a22d0;pointer-events:none}
#tutor h2{font-size:22px;font-weight:600;line-height:1.1;margin:0}#tutor button{pointer-events:auto;background:#fff;color:#14222b;opacity:1;border:0;border-radius:4px;min-height:44px;min-width:76px;padding:0 16px;font-weight:600;font-size:18px;text-shadow:none}
#tutor ol{grid-column:1/-1;list-style:none;margin:4px 0 0;padding:0;font-size:16px;line-height:1.3}#tutor li{opacity:.78}#tutor li.now{opacity:1;font-weight:600}
@media(orientation:landscape){#tutor{right:auto;width:44%}}`;
export function createTutor({ doc = document, top = '104px', onGo, onShow }) {
  const css = doc.createElement('style'), el = doc.createElement('section'), name = doc.createElement('h2'), go = doc.createElement('button'), list = doc.createElement('ol'); css.textContent = STYLE; doc.head.append(css);
  el.id = 'tutor'; el.hidden = true; el.style.top = `calc(${top} + env(safe-area-inset-top))`; el.setAttribute('aria-label', 'How to do it'); el.append(name, go, list); doc.body.prepend(el); let steps = [], trying = false, on = -1;
  const mark = (k) => { if (k === on) return; on = k; [...list.children].forEach((li, i) => li.classList.toggle('now', i === k)); };
  const label = () => { go.textContent = trying ? 'Show me' : 'Go'; };
  go.addEventListener('click', () => { trying = !trying; label(); mark(-1); if (trying) onGo(); else onShow(); });
  return {
    /** An example begins, or begins again. */
    show(title, how = []) { trying = false; el.hidden = false; name.textContent = title; steps = how; on = -2; list.replaceChildren(...how.map(([, say]) => { const li = doc.createElement('li'); li.textContent = say; return li; })); mark(-1); label(); },
    /** ms of the example, once a frame. */
    at(ms) { if (el.hidden || trying) return; let k = -1; steps.forEach(([from], i) => { if (ms >= from) k = i; }); mark(k); },
    get trying() { return trying && !el.hidden; }, get open() { return !el.hidden; },
    hide() { el.hidden = true; trying = false; },
  };
}
