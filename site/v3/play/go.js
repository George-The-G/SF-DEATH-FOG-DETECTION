/* Opens the page again with other words in its address. A published page has no address of its own, so there it goes through the tab's storage (tools/play/road.mjs). */
export function go(query, page = 'game.html') {
  if (!window.__playq) { location.href = `${page}?${query}`; return; }
  try { sessionStorage.setItem('deathfog.play', String(query)); } catch (e) { /* storage blocked: it stays here */ }
  window.__ready = false; location.reload(); // __ready: or play.js keeps the playground for the next start
}
