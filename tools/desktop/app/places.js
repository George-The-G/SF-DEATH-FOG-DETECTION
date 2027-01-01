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
/** What the game's page may ask of the computer without a question: no camera, no microphone, and above all no other programs (openExternal). */
const MAY = ['fullscreen', 'pointerLock', 'keyboardLock', 'clipboard-sanitized-write', 'screen-wake-lock'];
const allowed = (what, url, game = GAME) => MAY.includes(what) && !!channelOf(url, game);
/** The browser's own name, without that of the program in it, whatever the game is called. */
const plainAgent = (agent) => agent.replace(/ (?!AppleWebKit\/|Chrome\/|Safari\/)[^\s()]+\/\S+/g, '');
module.exports = { GAME, channelOf, isWeb, startAt, allowed, plainAgent };
