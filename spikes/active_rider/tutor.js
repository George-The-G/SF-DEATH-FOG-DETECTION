/* The lesson beside an example, on both test pages: its name, what the thumb does step by step with the step of this moment in bold, and one button. The example plays round and round until
   Go lets you try it. Then the steps stay, Reset puts you back at the start as often as you like, and coach.js shows the motion it wants and your own swipes, each of which can be turned off.
   how: [[ms, text], ...], each from when it is the one to do. */
const STYLE = `#tutor{position:fixed;left:16px;right:16px;z-index:13;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:0 14px;align-items:center;max-width:460px;text-shadow:0 1px 5px #0b1a22d0;pointer-events:none}
#tutor h2{font-size:22px;font-weight:600;line-height:1.1;margin:0}#tutor .go{pointer-events:auto;background:#fff;color:#14222b;opacity:1;border:0;border-radius:4px;min-height:44px;min-width:76px;padding:0 16px;font-weight:600;font-size:18px;text-shadow:none}
#tutor ol{grid-column:1/-1;list-style:none;margin:4px 0 0;padding:0;font-size:16px;line-height:1.3}#tutor li{opacity:.78}#tutor li.now{opacity:1;font-weight:600}
#tutor div{grid-column:1/-1;display:flex;gap:20px}#tutor div[hidden]{display:none}#tutor div button{pointer-events:auto;background:none;color:inherit;border:0;border-bottom:2px solid transparent;border-radius:0;min-height:44px;min-width:0;padding:0;font:inherit;font-size:17px;font-weight:600;opacity:.8;text-shadow:inherit}#tutor div button[aria-pressed=true]{opacity:1;border-color:#fff}#tutor div button:last-child{border-color:#ffb42e00}#tutor div button:last-child[aria-pressed=true]{border-color:#ffb42e}
@media(max-height:620px){#tutor:not(.try) li:not(.now){display:none}#tutor.try ol{display:none}}
@media(orientation:landscape){#tutor{right:auto;width:44%}}`;
/** coach: createCoach() of ui/coach.js. want(): the strokes of the example that is picked. */
export function createTutor({ doc = document, top = '104px', onGo, onShow, coach = null, want = () => [], line = () => 0 }) {
  const css = doc.createElement('style'), el = doc.createElement('section'), name = doc.createElement('h2'), go = doc.createElement('button'), list = doc.createElement('ol'), more = doc.createElement('div'); css.textContent = STYLE; doc.head.append(css); go.className = 'go';
  el.id = 'tutor'; el.hidden = true; el.style.top = `calc(${top} + env(safe-area-inset-top))`; el.setAttribute('aria-label', 'How to do it'); el.append(name, go, list, more); doc.body.prepend(el); let steps = [], trying = false, on = -1;
  const mark = (k) => { if (k === on) return; on = k; [...list.children].forEach((li, i) => li.classList.toggle('now', i === k)); };
  const add = (text, press) => { const b = doc.createElement('button'); b.type = 'button'; b.textContent = text; b.addEventListener('click', () => press(b)); more.append(b); return b; }, pick = (b, v) => b.setAttribute('aria-pressed', v);
  add('Show me', () => { set(false); onShow(); }); if (coach) for (const [k, text] of [['hint', 'Thumb hint'], ['swipes', 'My swipes']]) pick(add(text, (b) => pick(b, coach.choice.flip(k))), coach.choice[k]);
  const set = (v) => { trying = v; go.textContent = v ? 'Reset' : 'Go'; more.hidden = !v; el.classList.toggle('try', v); mark(-1); if (!v) coach?.hide(); };
  go.addEventListener('click', () => { set(true); onGo(); coach?.clear(); coach?.set(want(), { k: name.textContent, top: line() }); });
  return {
    /** An example begins, or begins again. */
    show(title, how = []) { el.hidden = false; name.textContent = title; steps = how; on = -2; list.replaceChildren(...how.map(([, say]) => { const li = doc.createElement('li'); li.textContent = say; return li; })); set(false); },
    /** ms of the example, once a frame. */
    at(ms) { if (el.hidden || trying) return; let k = -1; steps.forEach(([from], i) => { if (ms >= from) k = i; }); mark(k); },
    get trying() { return trying && !el.hidden; }, get open() { return !el.hidden; },
    hide() { el.hidden = true; trying = false; coach?.hide(); },
  };
}
