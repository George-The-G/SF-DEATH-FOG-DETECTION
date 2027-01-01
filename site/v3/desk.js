/* The game as a program on the computer (tools/desktop): a window around this very page, for Steam's Big Picture. It hands the page `deathFogApp` = { channel: 'live' | 'beta', play(channel), quit(), ready() }, and the
   menus then get what only a program has: the other version of the game, and Quit. In a browser there is no such thing and nothing changes. Not in the views of a split screen either: the panel of that page has them.
   Used by game/ui/menu.js (both Pause menus), menus.js (the map's View), overworld.js and party.js. Tests: tests_js/desk.test.mjs. */
const appOf = (win) => { const a = win.deathFogApp; return a && typeof a.quit === 'function' && typeof a.play === 'function' ? a : null; };

/** What the menus add: [{ id, icon (MENU_ICONS), label, go() }], empty in a browser. */
export function deskActs(win = globalThis) {
  const a = appOf(win); if (!a) return []; const other = a.channel === 'live' ? 'beta' : 'live';
  return [{ id: 'desk-other', icon: 'again', label: other === 'beta' ? 'Play beta' : 'Play live', go: () => a.play(other) }, { id: 'desk-quit', icon: 'out', label: 'Quit game', go: () => a.quit() }];
}
/** The same as buttons, for the pages that build their own. more: others before them, in the same form. */
export const deskButtons = (className = '', more = [], win = globalThis) => { const own = deskActs(win); return own.length ? [...more, ...own].map((d) => { const b = win.document.createElement('button'); b.type = 'button'; b.className = className; b.dataset.desk = d.id; b.textContent = d.label; b.onclick = d.go; return b; }) : []; };

appOf(globalThis)?.ready?.(); // the program only stays with a version whose menus lead out of it again
