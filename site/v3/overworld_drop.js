/* From the map down into the street without a new page (beta, ?feat=-drop switches it off).
   The page of the game opens unchanged in a frame under the map: game.html for a road, index.html for San Francisco. Both pages keep their own scripts and their own three.js; only plain numbers of the camera go between them.
     map: open(href)             the frame loads, the map's camera sets off at once: one zoom to the start of the road, slower while the game is not there yet
     game: here()                its script runs
     game: ready(game)           it has drawn its first pictures; game = { eye: where its camera stands, fly(view) puts it somewhere else (null: its own again), land() }
     map: both cameras go on together, and close to the ground the map fades; then it rests and gives its memory back
     game: leave()               back up to the map; the browser's Back does the same
   The address is the game's, so a reload opens the game's page by itself. Whatever goes wrong on the way (SLOW ms, a failed start, another page in the frame) ends in what happened before: the browser opens the page. */
const SLOW = 90000, FADE = 700, LONG = 5000; // ms: given up after; the map's fading where there is no flight; until a way back is offered

export function createDrop({ wrap, stage, stay, back }) { // stage(): the 3D ground (overworld_flyover.js) or null; stay(): not down after all; back(id): the map is there again
  let now = null, seq = 0;
  const plain = (href) => { location.href = href; };
  function close() { if (!now) return; clearTimeout(now.late); clearTimeout(now.long); now.way?.remove(); now.frame.remove(); now = null; delete window.__drop; wrap.classList.remove('dropping'); wrap.style.cssText = ''; wrap.inert = false; }
  function open(href, id, calm, light = null) {
    if (now) return; const mine = ++seq, frame = document.createElement('iframe'), url = new URL(href, location.href).href, me = now = { frame, id, in: false }; let loads = 0;
    const lost = (to = url) => { if (now !== me) return; const pushed = me.in; close(); if (pushed) location.replace(to); else plain(to); };
    me.late = setTimeout(lost, SLOW); frame.title = 'Skate'; frame.allow = 'autoplay; fullscreen; gamepad; accelerometer; gyroscope; clipboard-write; screen-wake-lock'; frame.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;border:0;opacity:0;background:#0b1020';
    frame.onload = () => { if (++loads === 1 && !me.here) lost(); /* its script did not come */ if (loads > 1) { let to = url; try { to = frame.contentWindow.location.href; } catch { /* another site */ } if (!me.in && to.split(/[?#]/)[0] === url.split(/[?#]/)[0]) return; /* it only started anew, with other words in its address */ lost(to); } }; // it went on to another page: that is the browser's to show
    window.__drop = {
      frame, here() { me.here = true; },
      ready(game) {
        if (now !== me || me.in) return; clearTimeout(me.late); clearTimeout(me.long); me.way?.remove(); me.in = true; me.game = game; frame.style.opacity = ''; history.pushState({ drop: mine }, '', url); wrap.inert = true;
        const s = stage(), done = () => { if (now !== me) return; wrap.style.visibility = 'hidden'; s?.rest(); game.fly(null); game.land(); document.title = frame.contentDocument.title; frame.contentWindow.focus(); };
        if (calm) { done(); return; }
        const fade = (ms) => { if (now === me) { wrap.style.transition = `opacity ${ms}ms ease-in-out`; wrap.style.opacity = '0'; } };
        if (me.dive && !me.dive.lost) me.dive.meet(game.eye, (view) => { if (now === me) game.fly(view); }, fade, () => { fade(0); done(); }); else { fade(FADE); setTimeout(done, FADE); }
      },
      failed: (late) => { if (late || !me.in) lost(); },
      leave: () => { if (history.state?.drop === mine) history.back(); else leave(); },
    };
    frame.src = url; wrap.before(frame); const s = !calm && stage(); if (!s?.on || s.id !== id) return;
    wrap.classList.add('dropping'); me.way = document.createElement('button'); Object.assign(me.way, { className: 'ow-pill ow-stay', textContent: 'Back to the map', type: 'button', hidden: true, onclick: stay }); wrap.append(me.way); me.long = setTimeout(() => { me.way.hidden = false; }, LONG);
    me.dive = s.dive(Promise.resolve(light));
  }
  function leave() { if (!now) return; const { id, dive } = now; close(); dive?.up(true); /* also in the middle of the way */ document.title = title; back(id); }
  const title = document.title; addEventListener('popstate', () => { if (now?.in) leave(); else if (!now && history.state?.drop) location.reload(); }); // Forward again: the address is the game's, so its page opens
  return { open, /** Another place was chosen while the game was still loading. */ cancel() { if (now && !now.in) { const { dive } = now; close(); dive?.up(); } }, get on() { return !!now; }, get state() { return now && { id: now.id, in: now.in }; } };
}
