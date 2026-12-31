/* San Francisco builds itself up in view. Before, a cover with a spinner hid the page until the streets, the weather and the fog were in, although ground and houses had long been drawn.
   Now the cover goes with the first picture of the ground; the houses grow out of it, the streets come up, then the menus, once there is a time to show, and the finer ground and the fog last, when nobody flies or drags. Off with ?feat=-rise. */
const HOUSES = 1200, STREETS = 700, FOG = 2400; // ms to come up
const ease = (t) => t * t * (3 - 2 * t);
const CSS = 'html.df-rise body > :not(#mid, #overlay, iframe), html.df-rise #stage > :not(#gl) { opacity: 0 !important; pointer-events: none !important; } html.df-risen body > :not(#mid, #overlay, iframe), html.df-risen #stage > :not(#gl) { animation: df-risen .6s ease-out; } @keyframes df-risen { from { opacity: 0; } }';

/** Work in small steps, a few ms at a time, with pictures in between; also where no pictures are drawn. */
export async function inSteps(g, ms = 7, now = () => performance.now(), pause = () => new Promise((ok) => setTimeout(ok, 0))) { for (;;) { const end = now() + ms; do { if (g.next().done) return; } while (now() < end); await pause(); } }
/** Heavy work waits for a still moment: nobody touches the picture and the camera is not flying. most: ms after which it goes on anyway. */
export const stillMoment = ({ busy, hands, hurried = () => false, now = () => performance.now(), wait = (f) => setTimeout(f, 100) }) => (most = 8000) => new Promise((ok) => {
  const end = now() + most; const look = () => (hurried() || now() >= end || (!busy() && hands.for(300)) ? ok() : wait(look)); look();
});

/** on: build up in view. fog(k): how much of the fog is laid over the picture, 0..1. draw(): something changed. uncover(): takes the cover away. */
export function createRise({ on, fog, draw, uncover, root = globalThis.document?.documentElement, next = (f) => requestAnimationFrame(f), now = () => performance.now(), wait = 400 }) {
  let mixed = 1, share = 1, shown = false, over = false;
  const run = (ms, set) => { let t0 = null; const step = () => { const t = now(); t0 ??= t; const k = Math.min(1, (t - t0) / ms); set(ease(k)); draw(); if (k < 1) next(step); }; set(0); next(step); };
  const lay = () => fog(mixed * share);
  return {
    on,
    /// The cover goes once the first picture is drawn; the menus wait. A tab in the background draws none, and the page loads on all the same.
    async show() {
      if (!on || shown) return; shown = true;
      if (!root.ownerDocument.getElementById('df-rise-css')) { const st = root.ownerDocument.createElement('style'); st.id = 'df-rise-css'; st.textContent = CSS; root.ownerDocument.head.appendChild(st); }
      root.classList.add('df-rise'); draw(); await new Promise((ok) => { next(() => next(ok)); setTimeout(ok, wait); }); uncover();
    },
    /// Is one looking at it already?
    get open() { return shown && !over; },
    houses(set) { if (on) run(HOUSES, set); else set(1); },
    streets(set) { if (on) run(STREETS, set); else set(1); },
    /// New fog is on its way: none is drawn until fog().
    veil() { if (on) { share = 0; lay(); } },
    /// New fog is in: it thickens instead of standing there from one picture to the next.
    fog() { if (on) run(FOG, (k) => { share = k; lay(); }); },
    /// What the way down to the street asks for (city/oneworld.js), times how far the fog has come up.
    mix(k) { mixed = k; lay(); },
    /// There is a time and weather to show: the menus come in.
    done() { if (!shown || over) return; over = true; root.classList.replace('df-rise', 'df-risen'); setTimeout(() => root.classList.remove('df-risen'), 700); },
  };
}
