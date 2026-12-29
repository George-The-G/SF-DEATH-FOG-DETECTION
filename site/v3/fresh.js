/* A page that stays open, or that the phone brings back from memory, still is the version it was opened with. This asks, when somebody comes back to it, whether the site has a newer one.
   The version of a page is the ?v= that live_ci/stamp_version.py puts into its addresses; without one, as on a computer that serves the files itself, nothing is asked. */
const EVERY = 20000, WAIT = 5000, AGAIN = 3000; // ms: not asked more often; an answer that takes longer comes too late; asked once more after this when there was none, as a phone that wakes up may not be online yet

/** then() runs when somebody comes back and the site is newer than this page. win, get, now, mine, again: for tests. */
export function onNewer(then, { win = globalThis, get = (u) => win.fetch(u, { cache: 'no-store', signal: AbortSignal.timeout(WAIT) }), now = Date.now, mine = new URL(import.meta.url).searchParams.get('v'), again = AGAIN } = {}) {
  if (!mine) return;
  let asked = -Infinity;
  const ask = async (more) => {
    let v = ''; asked = now();
    try { const r = await get(new URL('version.json', import.meta.url).href); if (r.ok) v = (await r.json()).version; } catch { /* offline */ }
    if (win.document.hidden) { if (!v) asked = -Infinity; return; }
    if (v && v !== mine) then(); else if (!v) { asked = -Infinity; if (more) setTimeout(() => { if (!win.document.hidden && now() - asked >= EVERY) ask(false); }, again); }
  };
  const back = () => { if (now() - asked >= EVERY) ask(true); };
  win.document.addEventListener('visibilitychange', () => { if (!win.document.hidden) back(); });
  win.addEventListener('pageshow', (e) => { if (e.persisted) back(); });
}
