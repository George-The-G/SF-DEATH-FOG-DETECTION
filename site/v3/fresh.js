/* A page that stays open, or that the phone brings back from memory, still is the version it was opened with. This asks, when somebody comes back to it, whether the site has a newer one.
   The version of a page is the ?v= that live_ci/stamp_version.py puts into its addresses; without one, as on a computer that serves the files itself, nothing is asked. */
const EVERY = 20000; // ms: not asked more often

/** then(away) runs when somebody comes back and the site is newer than this page. away: ms the page was out of sight. win, get, now, mine: for tests. */
export function onNewer(then, { win = globalThis, get = (u) => win.fetch(u, { cache: 'no-store' }), now = Date.now, mine = new URL(import.meta.url).searchParams.get('v') } = {}) {
  if (!mine) return;
  let left = now(), asked = -Infinity;
  const back = async () => {
    const away = now() - left; if (now() - asked < EVERY) return; asked = now();
    try { const r = await get(new URL('version.json', import.meta.url).href), v = r.ok && (await r.json()).version; if (v && v !== mine && !win.document.hidden) then(away); } catch { /* offline: next time */ }
  };
  win.document.addEventListener('visibilitychange', () => { if (win.document.hidden) left = now(); else back(); });
  win.addEventListener('pageshow', (e) => { if (e.persisted) back(); });
}
