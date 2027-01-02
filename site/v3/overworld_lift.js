/* From San Francisco's map up to the Overworld without a new page (?feat=-onetrip switches it off): overworld_drop.js the other way round.
   The page of the Overworld opens unchanged in a frame over the city. It loads the ground of San Francisco, stands it where the city's camera is, and shows itself; from there both go on together (overworld_flyover.js, rise()). The city then rests
   below, with its place on the street and its weather, and going to San Francisco is the same way back. Going to any other place on a device with little memory gives the city's memory back; after that San Francisco opens like every other place.
   Addresses belong to this page, the outermost one: `nav` is what the pages inside use for them. Whatever goes wrong ends in what happened before: the browser opens the Overworld's page.
     lift.warm()  the frame loads already, unseen, and makes its ground ready (overworld.js, riseHere()); open() then finds it there. lift.cool() lets go of it. Nothing is said when it can't.
     const lift = createLift({ game, url }); lift.open()      game: as overworld_drop.js knows it, plus back() (the camera stands again where one left), free()
   window.__lift is what the frame gets. */
const LATE = 30000; // ms: given up after

/** For an Overworld that was reloaded after it had come up over the city: it is the page itself now, and Back only changes the address. That is the city's then, so its page opens. */
export function onward(win = window) { const here = win.location.pathname; win.addEventListener('popstate', () => { if (win.location.pathname !== here && !win.history.state?.drop) win.location.reload(); }); }

export function createLift({ game, url, win = window }) {
  const doc = win.document, title = doc.title; let frame = null, dead = false, bad = false /* it did not come ahead: not tried again */, shown = false, homing = false, late = 0, pops = [], me = null;
  const plain = () => { clearTimeout(late); win.location.href = url; };
  function close() { clearTimeout(late); frame?.remove(); frame = null; pops = []; shown = homing = false; me = null; delete win.__lift; doc.title = title; }
  /** warm: nobody has asked for it yet. */
  function load(warm) {
    frame = doc.createElement('iframe'); frame.title = 'Overworld'; frame.inert = true; frame.allow = 'autoplay; fullscreen; gamepad; accelerometer; gyroscope; clipboard-write; screen-wake-lock'; frame.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;border:0;opacity:0;z-index:2147483000;background:none';
    let begun; const out = new Promise((ok) => { begun = ok; });
    const mine = win.__lift = me = {
      frame, game, nav: win, /** The city drifts outward, over its map. */ out, begun, waits: warm, get alive() { return !dead; }, skate: false, /** What the frame does when Back leads to the city. */ home: null, onpop(f) { pops.push(f); },
      failed: () => { if (!mine.waits) plain(); else if (me === mine) { bad = true; close(); } },
      /** It is there, and waits as long as it takes. */ ready() { if (mine.waits) clearTimeout(late); },
      /** The ground up there stands where the city is: over in ms. */
      show(ms) { clearTimeout(late); shown = true; win.history.pushState({ lift: 1 }, '', url); fade(ms, 1); },
      /** All the way up. */
      up() { if (!frame) return; game.rest(true); frame.inert = false; doc.title = frame.contentDocument.title; frame.contentWindow.focus(); },
      /** Down again: the city wakes, and shows from under the frame. */
      wake() { frame.inert = true; game.back(); game.rest(false); }, hide(ms) { fade(ms, 0); },
      landed() { const { skate } = me; close(); game.fly(null); game.land(); win.focus(); if (skate) game.skate(); },
      /** Its memory is needed for another place. */
      free() { if (dead) return; dead = true; game.free(); },
    };
    if (warm) late = setTimeout(mine.failed, LATE); frame.src = url; doc.body.append(frame);
  }
  function open() {
    if (me && !me.waits) return; if (dead) { plain(); return; } if (!me) load(false);
    const mine = me; mine.waits = false; clearTimeout(late); late = setTimeout(plain, LATE); Promise.resolve(game.out()).then((ok) => { if (ok) mine.begun(); else plain(); }, plain);
  }
  const cool = () => { if (me?.waits) close(); }, warm = () => { if (!me && !dead && !bad) load(true); };
  const fade = (ms, to) => { frame.style.transition = `opacity ${ms}ms ease-in-out`; frame.style.opacity = String(to); };
  win.addEventListener('popstate', () => {
    if (!frame || me.waits) return; for (const f of pops) f(); const s = win.history.state; if (s?.lift || s?.drop) { if (homing && s.lift) win.location.reload(); return; } /* Forward on the way down: the address is the Overworld's */ if (homing) return;
    if (!shown || dead || !me.home) win.location.reload(); else { homing = true; me.home(); }
  });
  return { open, warm, cool, get on() { return !!frame && !me.waits; } };
}
