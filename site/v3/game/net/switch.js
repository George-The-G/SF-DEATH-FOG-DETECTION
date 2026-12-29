/* The "Online" switch: off until the player turns it on, and remembered. Holds at most one joined session (online.js) and says when it comes or goes;
   app.js then lets the player ride on in the other city. No DOM. */
const KEY = 'deathfog.online';

/// Remember for the next visit whether the player wants to be online.
export function keepWanted(storage, v) { try { storage()?.setItem(KEY, v ? '1' : '0'); } catch { /* private mode */ } }

/** A page may load itself again once to get a city that did not load whole. The second time in a tab it stays as it is, or it would go on for as long as the file is missing.
    storage() -> sessionStorage; where that is blocked nobody would remember, so never. */
const TRIED = 'deathfog.loadedAgain';
export function mayReload(storage) { try { const s = storage(); if (s.getItem(TRIED)) return false; s.setItem(TRIED, '1'); return s.getItem(TRIED) === '1'; } catch { return false; } }
/// The city is whole: another time it may try again.
export function loadedWhole(storage) { try { storage().removeItem(TRIED); } catch { /* blocked */ } }

/** dial() -> Promise of what online.js join() gives. always: on whatever was remembered, for an address with ?online=. onChange(error) after every change.
    storage() -> localStorage; a function because only asking for it already throws where it is blocked. */
export function createSwitch({ dial, storage = () => null, always = false, onChange = () => {} }) {
  let kept = null; try { kept = storage()?.getItem(KEY); } catch { /* blocked */ }
  let wanted = always || kept === '1', session = null, state = 'off', turn = 0; // turn: an answer to an older call is dropped
  const api = {
    get session() { return session; }, get state() { return state; }, get wanted() { return wanted; },
    /// Join if the player wants to. Resolves when that has worked or failed.
    async open() {
      if (!wanted || session || state === 'joining' || state === 'old' || state === 'spent') return;
      const mine = ++turn; state = 'joining'; onChange(); let got = null, error = null; try { got = await dial(); } catch (e) { error = e; }
      if (mine !== turn) { if (got) got.leave(); return; }
      session = got; state = got ? 'on' : error && error.old ? 'old' : error && error.spent ? 'spent' : 'failed'; onChange(error);
    },
    /// The server was updated and this page was not: only a reload helps.
    old() { turn++; const s = session; session = null; state = 'old'; if (s) s.leave(); onChange(); },
    /// The server has no hours left today: ride on alone, and do not ask again unless the player does.
    spent() { turn++; const s = session; session = null; state = 'spent'; if (s) s.leave(); onChange(); },
    /// Leave, but come back at the next open(): out of the street, or a hidden page.
    rest() { turn++; const s = session; session = null; if (state !== 'old' && state !== 'spent') state = 'off'; if (s) s.leave(); onChange(); },
    toggle() { wanted = !(wanted && state !== 'failed' && state !== 'spent'); if (state === 'spent') state = 'off'; keepWanted(storage, wanted); if (wanted) api.open(); else api.rest(); },
    label() {
      if (state !== 'on') return { off: 'off', joining: 'joining', failed: 'no answer', old: 'reload the page', spent: 'used up for today' }[state];
      const n = session.net.names.size; return !session.net.up ? 'joining' : n ? `on, ${n + 1} here` : 'on, just you';
    },
  };
  return api;
}
