// Which addresses are the game. No Electron in here: tested by tests_js/desk.test.mjs.
const GAME = require('./game.json');

/** 'live' or 'beta' for an address of the game, null for any other. */
function channelOf(url, game = GAME) {
  let u; try { u = new URL(url); } catch { return null; }
  for (const c of ['live', 'beta']) { const g = new URL(game[c]); if (u.origin === g.origin && u.pathname.startsWith(g.pathname)) return c; }
  return null;
}
/** What may be opened in the normal browser. */
const isWeb = (url) => /^https?:\/\//i.test(String(url));
/** Where to start: the version chosen last, if there is such a one. */
const startAt = (kept, game = GAME) => (kept === 'live' || kept === 'beta' ? kept : game.first);
module.exports = { GAME, channelOf, isWeb, startAt };
