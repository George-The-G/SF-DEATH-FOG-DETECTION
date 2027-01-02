/* Who sits where on a split screen (party.js): the controllers, the shape of the screen, and what each copy of the game sees of the browser. No DOM; tested by tests_js/party.test.mjs. */
export const MAX_SEATS = 4, KEYS = 'keys'; // KEYS: the keyboard, as a player's controls

/** The seats. who: the number of a controller, or KEYS. A seat keeps its number for as long as it is taken, also while its controller is away (who null). */
export function createSeats(max = MAX_SEATS) {
  const list = []; // { n, who }, by number
  const api = {
    list, of: (who) => list.find((s) => s.who === who) || null,
    /// Somebody presses A: { seat, back }, or null when they sit already or all is full. back: they took a seat that had lost its controller.
    press(who) {
      if (api.of(who)) return null; const lost = list.find((s) => s.who === null); if (lost) { lost.who = who; return { seat: lost, back: true }; }
      if (list.length >= max) return null; let n = 1; while (list.some((s) => s.n === n)) n++;
      const seat = { n, who }; list.push(seat); list.sort((a, b) => a.n - b.n); return { seat, back: false };
    },
    /// The controller went away: its seat waits for it, or for another one.
    lost(who) { const s = api.of(who); if (s) s.who = null; return s; },
    leave(seat) { const i = list.indexOf(seat); if (i >= 0) list.splice(i, 1); },
  };
  return api;
}

export const LAYOUTS = [['grid', '2\u00a0×\u00a02'], ['side', 'Side by side']];
/// A layout by what the players see: of two views the grid puts one above the other.
export const layoutName = (kind, n) => (kind === 'grid' && n === 2 ? 'Top and bottom' : LAYOUTS.find((l) => l[0] === kind)[1]);
/// The layout after this one, round again.
export const nextLayout = (kind) => LAYOUTS[(LAYOUTS.findIndex((l) => l[0] === kind) + 1) % LAYOUTS.length][0];
/// How many views stand beside and above each other. side: upright views, like phones next to each other.
export function layoutOf(kind, n) { if (n < 2) return { cols: 1, rows: 1 }; return kind === 'side' ? { cols: n, rows: 1 } : n === 2 ? { cols: 1, rows: 2 } : { cols: 2, rows: 2 }; }

/// A shelf of its own in the browser's storage. alone: keys the player's usual settings do not shine through for; everything else is read from there until it is changed here, and nothing is ever written there.
export function shelf(real, name, alone = () => false) {
  const at = (k) => `${name}${k}`, mine = () => { const l = []; for (let i = 0; i < real.length; i++) { const k = real.key(i); if (k.startsWith(name)) l.push(k.slice(name.length)); } return l; };
  return {
    getItem(k) { const v = real.getItem(at(k)); return v !== null || alone(String(k)) ? v : real.getItem(String(k)); },
    setItem(k, v) { real.setItem(at(k), String(v)); }, removeItem(k) { real.removeItem(at(k)); },
    clear() { for (const k of mine()) real.removeItem(at(k)); }, key: (i) => mine()[i] ?? null, get length() { return mine().length; },
  };
}

/// The browser's database with names of its own, so that clips saved in a party don't push out the usual ones.
export const cellar = (idb, name) => ({ open: (n, ...v) => idb.open(name + n, ...v), deleteDatabase: (n) => idb.deleteDatabase(name + n), cmp: (a, b) => idb.cmp(a, b), databases: async () => (await idb.databases()).filter((d) => d.name.startsWith(name)).map((d) => ({ ...d, name: d.name.slice(name.length) })) });

/** What is a player's own: the skater, the name, where they last stood. The first player is whoever uses this browser anyway, so their skater and name shine through. */
const OWN = ['deathfog.me', 'deathfog.name'], PLACE = ['deathfog.trail', 'deathfog.reloads', 'deathfog.online'];
export const aloneFor = (n) => (k) => PLACE.includes(k) || (n > 1 && OWN.includes(k));

const TOPS = ['orange', 'teal', 'rose', 'violet'];
/// Before a seat's game loads: no place to go back to, a name, and a top nobody else has by default. first: what the first player wears.
/// fresh: a new party. What the last one left goes, or it would hide the usual settings for good; the others keep their skater and name, the first player is again who they are outside.
export function furnish(box, n, first = 'orange', fresh = false) {
  if (fresh) for (const k of Array.from({ length: box.length }, (_, i) => box.key(i))) if (n < 2 || !OWN.includes(k)) box.removeItem(k);
  box.removeItem('deathfog.trail'); if (n < 2) return;
  if (box.getItem('deathfog.name') === null) box.setItem('deathfog.name', `Player ${n}`);
  if (box.getItem('deathfog.me') === null) box.setItem('deathfog.me', JSON.stringify({ v: 1, look: { jacket: TOPS.filter((t) => t !== first)[n - 2] } }));
  if (box.getItem('deathfog.music') !== '0') box.setItem('deathfog.music', '0'); // one song in the room is enough
}
