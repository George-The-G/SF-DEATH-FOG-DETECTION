/* From the map down into the street without a new page (beta, ?feat=-drop switches it off).
   The page of the game opens unchanged in a frame under the map: game.html for a road, index.html for San Francisco. Both pages keep their own scripts and their own three.js; only plain numbers of the camera go between them.
     map: warm(href)             a place is looked at: its frame loads already and then rests (game.rest), unseen
     map: open(href)             the frame loads if it has not, the map's camera sets off at once: one zoom to the start of the road, slower while the game is not there yet
     game: here()                its script runs; waits: nobody has asked for it yet, so it makes no sound and offers nothing
     game: ready(game)           it has drawn its first pictures; game = { eye: where its camera stands, fly(view) puts it somewhere else (null: its own again), land(), rest(on): no pictures }
     map: both cameras go on together, and close to the ground the map fades; then it rests and gives its memory back
     game: leave()               back up to the map; the browser's Back does the same
     One trip (?feat=-onetrip switches it off): open(href, ..., view) goes down only to the map of the level (game.above(view), game/open/aloft.js) or, with view = 'skate', on from San Francisco's map to its street; and the way back up is
     flown too: game.out() -> it is at its map now; then its own camera flies out until the flat map lies over it (soft.up(id, game, fly(view), show(ms), then), overworld_trip.js). LATE ms without that: it cuts, as without the switch.
   The address is the game's, so a reload opens the game's page by itself. Whatever goes wrong on the way (SLOW ms, a failed start, another page in the frame) ends in what happened before: the browser opens the page. */
const LATE = 12000, SLOW = 90000, FADE = 700, LONG = 5000, SETTLE = 2500; // ms: given up after; the map's fading where there is no flight; until a way back is offered; how long a game that waits under the map goes on, to finish what it builds bit by bit

const pageOf = (u) => u.split(/[?#]/)[0].replace(/\.html$/, ''); // a server may drop the ending from the address, as beta's does

export function createDrop({ wrap, stage, stay, back, soft = null, nav = null }) { // nav: whose addresses these are, when the Overworld is itself in a frame (overworld_lift.js): { nav: its window, onpop(f), free() }; // soft = { up() }: the way up is flown, and back(id, true) finds the flat map high above the place;
  // stage(): the 3D ground (overworld_flyover.js) or null; stay(): not down after all; back(id): the map is there again
  const top = nav?.nav || globalThis; let now = null, seq = 0, bad = null; // bad: what did not start under the map, and is not tried there again
  const plain = (href) => { top.location.href = href; }, full = (href) => new URL(href, location.href).href;
  function close() { if (!now) return; for (const t of [now.late, now.long, now.calm]) clearTimeout(t); now.way?.remove(); try { now.game?.dark?.(); } catch (e) { console.warn('memory:', e); } /* not when the browser gets round to it: the next place may come at once */ now.frame.remove(); now = null; delete window.__drop; wrap.classList.remove('dropping'); wrap.style.cssText = ''; wrap.inert = false; }
  const roomy = () => !!soft && !matchMedia('(pointer: coarse)').matches && !(navigator.deviceMemory < 8), withMap = (url) => { const u = new URL(url); u.searchParams.set('above', '1'); return u.href; }; // roomy: the ground of the map stays in memory while one skates
  function lost(me, to = me.url) { if (now !== me) return; const { in: pushed, warm } = me; if (warm) bad = me.url + me.key; close(); if (warm) return; if (pushed) top.location.replace(to); else plain(to); }
  /** The game's page starts in a frame that nobody sees. warm: nobody has asked for it yet. */
  function load(url, id, key, warm) {
    if (id !== 'sf' && !roomy()) nav?.free(); // on the way to another place San Francisco's memory comes first: a phone that had to hold both at once closed the page
    const mine = ++seq, frame = document.createElement('iframe'), me = now = { frame, id, url, key, warm, mine, in: false }; let loads = 0;
    me.late = setTimeout(lost, SLOW, me); frame.title = 'Skate'; frame.inert = warm; frame.allow = 'autoplay; fullscreen; gamepad; accelerometer; gyroscope; clipboard-write; screen-wake-lock'; frame.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;border:0;opacity:0;background:#0b1020';
    frame.onload = () => { if (++loads === 1 && !me.here) lost(me); /* its script did not come */ if (loads > 1) { let to = url; try { to = frame.contentWindow.location.href; } catch { /* another site */ } if (!me.in && pageOf(to) === pageOf(url)) return; /* it only started anew, with other words in its address */ lost(me, to); } }; // it went on to another page: that is the browser's to show
    window.__drop = {
      frame, soft: !!soft, get waits() { return me.warm; },
      here() { // while it waits the keyboard stays with the map
        me.here = true; const P = frame.contentWindow?.HTMLElement?.prototype, focus = P?.focus; if (warm && focus) P.focus = function (...a) { if (!me.warm) focus.apply(this, a); };
      },
      ready(game) { if (now !== me || me.game) return; clearTimeout(me.late); me.game = game; if (me.warm) me.calm = setTimeout(() => game.rest?.(true), SETTLE); else arrive(me); },
      failed: (late) => { if (late || !me.in) lost(me); },
      leave: () => { if (!me.in || me.asked) return; me.asked = true; /* the address changes a moment later: a second tap would go back twice */ if (top.history.state?.drop === mine) top.history.back(); else leave(); },
    };
    frame.src = url; wrap.before(frame); return me;
  }
  /** The game is there and wanted: its address, and the rest of the way. */
  async function arrive(me) {
    const { frame, game } = me; if (me.view && me.view !== 'skate') { try { await game.above(me.view.p ? me.view : null); } catch { lost(me, withMap(me.url)); return; } if (now !== me) return; }
    clearTimeout(me.long); clearTimeout(me.calm); me.way?.remove(); me.in = true; frame.style.opacity = ''; frame.inert = false; top.history.pushState({ drop: me.mine }, '', me.view && me.view !== 'skate' ? withMap(me.url) : me.url); wrap.inert = true;
    let awake = false; const wake = () => { if (!awake) { awake = true; game.rest?.(false); } }, s = stage(), done = () => { if (now !== me) return; wake(); wrap.style.visibility = 'hidden'; me.there = true; if (s) { if (roomy()) s.hide(); else s.rest(); } game.fly(null); game.land(); if (me.view === 'skate') game.skate?.(); top.document.title = frame.contentDocument.title; if (!roomy()) nav?.free(); frame.contentWindow.focus(); };
    if (me.still && !soft) { done(); return; } // on the one trip it fades where there is no flight
    const fade = (ms) => { if (now === me) { wake(); wrap.style.transition = `opacity ${ms}ms ease-in-out`; wrap.style.opacity = '0'; } };
    if (me.dive && !me.dive.lost) me.dive.meet(game.eye, (view) => { if (now === me) { wake(); game.fly(view); } }, fade, () => { fade(0); done(); }); else { fade(FADE); setTimeout(done, FADE); }
  }
  /** Down to href. key: what else the game reads when it starts (weather, time of day), as in warm(). */
  function open(href, id, calm, light = null, key = '', view = null, pose = null, way = null) { // view: { p, t } on the level's map, pose: the same for the stage; way() -> the flight down where it begins on the flat map, as stage.dive(), plus back(done): up to it again
    const url = full(href); if (now && !now.warm) return; if (now && (now.url !== url || now.key !== key)) close(); const me = now || load(url, id, key, false); if (me.warm) { me.warm = false; clearTimeout(me.late); me.late = me.game ? 0 : setTimeout(lost, SLOW, me); } me.still = calm; me.view = view;
    const s = !calm && stage(); if (!calm && way || s?.on && s.id === id) {
      wrap.classList.add('dropping'); if (!me.game) { me.way = document.createElement('button'); Object.assign(me.way, { className: 'ow-pill ow-stay', textContent: 'Back to the map', type: 'button', hidden: true, onclick: stay }); wrap.append(me.way); me.long = setTimeout(() => { me.way.hidden = false; }, LONG); }
      me.dive = way ? way() : s.dive(Promise.resolve(light), pose);
    }
    if (me.game) arrive(me);
  }
  /** The place is looked at: its game gets ready under the map, draws a few pictures and rests, so that open() finds it there. Nothing is said when it can't. */
  function warm(href, id, key = '') { const url = full(href); if ((now && !now.warm) || bad === url + key || (now && now.url === url && now.key === key)) return; close(); load(url, id, key, true); }
  /** Up from where one is, without a cut. */
  async function rise(me) {
    me.leaving = true; const { id, game, frame } = me, late = new Promise((ok) => { me.late = setTimeout(ok, LATE, false); }), ok = await Promise.race([game.out(), late]).catch(() => false); clearTimeout(me.late); if (now !== me) return;
    if (!ok) { cut(); return; } frame.inert = true; Object.assign(wrap.style, { visibility: '', opacity: '0' }); wrap.classList.add('dropping');
    const up = soft.up(id, game, (v) => { if (now === me) game.fly(v); }, (ms) => { wrap.style.transition = `opacity ${ms}ms ease-in-out`; wrap.style.opacity = '1'; }, () => { if (now !== me) return; wrap.classList.add('rising'); close(); setTimeout(() => wrap.classList.remove('rising'), 700); top.document.title = title; back(id, true); }); if (!up) cut();
  }
  function leave() { if (now?.in && !now.leaving) { if (soft && now.there && now.game.out) rise(now); else if (now.dive?.back && !now.dive.lost && !now.there) turn(now); else cut(); } }
  /** Back in the middle of the way down: up again from there. dive.back(done): done() once the frame is no longer seen. */
  function turn(me) { me.leaving = true; me.frame.inert = true; me.dive.back(() => { if (now !== me) return; close(); top.document.title = title; back(me.id, true); }); }
  function cut() { if (!now?.in) return; const { id, dive } = now; close(); dive?.up(true); /* also in the middle of the way */ top.document.title = title; back(id); }
  const title = document.title; const pops = nav ? nav.onpop : (f) => addEventListener('popstate', f); pops(() => { if (now?.leaving && top.history.state?.drop) top.location.reload(); /* Forward on the way up */ else if (now?.in) leave(); else if ((!now || now.warm) && top.history.state?.drop) top.location.reload(); }); // Forward again: the address is the game's, so its page opens
  return { open, warm, /** Nobody looks at the place any more. */ cool() { if (now?.warm) close(); }, /** Another place was chosen while the game was still loading. */ cancel() { if (now && !now.in) { const { dive } = now; close(); if (dive?.back) dive.back(() => {}); else dive?.up(); } }, get on() { return !!now && !now.warm; }, /** Where the ground of the game lies in the world. */ get meta() { return now?.game?.meta; }, get state() { return now && { id: now.id, in: now.in, warm: now.warm, ready: !!now.game }; } };
}
