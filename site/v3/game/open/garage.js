/* The boards a player built, kept on this device: the ones saved, the one on the bench, which of them is ridden, and what the player weighs. No DOM. What a board is: skater/workshop.js; the page: bench.js.
     data = { lb: number or null, boards: [{ id, ...build }], on: '' | 'bench' | id, bench: { build, of: id or null, was: build } or null, parts: single parts kept by name (parts.js), fresh: true only when wheels don't wear, fine: true when he wants the fine tuning open }
   Wheels wear while he rides (skater/wheel_wear.js): app.js hands in how far with wear(), and it is kept with the board they are on. Each set of wheels has its number, `sets`; a board on the bench and the saved one it came from share theirs until he changes the wheels.
   fresh: he would rather not look after wheels. He rides new ones every time, and what was worn stays kept for when wear is on again.
   on '' is a ready-made board (gear.js, setup). lb null: never set, so everybody is the rider his board was measured with. A board on the bench is ridden while it is worked on, saved or not. */
import { cleanBuild, cleanName, freshBuild, newWheels, fit, bushingsFor, LIGHTEST, STOCK_LB } from '../skater/workshop.js';
import { take, cleanPart, cleanParts, MOST_PARTS } from './parts.js';

export const MOST = 12;
const copy = (b) => structuredClone(b), told = (b) => JSON.stringify({ ...cleanBuild(b), worn: 0, sets: 0 }), same = (a, b) => told(a) === told(b), rolls = (b) => JSON.stringify(b.wheels); // wear is nothing he changed

/** o: what was kept, of any age or damaged. changed(): called after every change. */
export function createGarage(o, changed = () => {}) {
  const lbOf = (v) => fit({ min: LIGHTEST, max: Infinity }, v, null), seen = new Set();
  const boards = (Array.isArray(o?.boards) ? o.boards : []).filter((b) => b && typeof b.id === 'string' && /^b\d{1,6}$/.test(b.id) && !seen.has(b.id) && seen.add(b.id)).slice(0, MOST).map((b) => ({ id: b.id, ...cleanBuild(b) }));
  const has = (id) => boards.find((b) => b.id === id), bench = o?.bench?.build ? { build: cleanBuild(o.bench.build), of: has(o.bench.of) ? o.bench.of : null, was: cleanBuild(o.bench.was || o.bench.build) } : null;
  const data = { lb: lbOf(o?.lb), boards, on: o?.on === 'bench' && bench ? 'bench' : has(o?.on) ? o.on : '', bench, parts: cleanParts(o?.parts) };
  if (o?.fresh === true) data.fresh = true;
  if (o?.fine === true) data.fine = true;
  let offered = true; const off = () => offered && !!data.fresh; // where the choice isn't offered it doesn't count, and stays kept
  const all = () => [...data.boards, ...(data.bench ? [data.bench.build, data.bench.was] : [])];
  /* new wheels on a board, with a number no other set has */
  const reshod = (b) => { b.sets = 1 + all().reduce((n, q) => Math.max(n, q.sets), 0); b.worn = newWheels(); return b; };
  boards.forEach((b, i) => { if (boards.findIndex((q) => q.sets === b.sets) !== i) { const { sets, worn } = b; reshod(b); b.worn = worn; if (bench?.of === b.id) for (const q of [bench.build, bench.was]) if (q.sets === sets) q.sets = b.sets; } }); // kept before sets had numbers
  if (bench) { const { build, was } = bench, of = has(bench.of), theirs = (q, b) => q.sets === b.sets && rolls(q) === rolls(b), taken = (q) => boards.some((b) => b.sets === q.sets && !(b === of && theirs(q, b))), renumber = (q) => { const { worn } = q; reshod(q); q.worn = worn; };
    const pair = theirs(build, was); if (taken(build)) { renumber(build); if (pair) was.sets = build.sets; } if (taken(was) || was.sets === build.sets && !theirs(build, was)) renumber(was); } // nor does one on the bench wear a saved board's wheels, but for those it shares with the board it came from
  const fresh = () => { let n = 1; while (has(`b${n}`)) n++; return `b${n}`; };
  const called = () => { let n = boards.length + 1; while (boards.some((b) => b.name === `Board ${n}`)) n++; return `Board ${n}`; };
  const api = {
    get data() { return data; }, get boards() { return boards; }, get bench() { return data.bench; }, get on() { return data.on; }, get full() { return boards.length >= MOST; },
    get lb() { return data.lb ?? STOCK_LB; }, get weighed() { return data.lb !== null; },
    setWeight(v) { data.lb = lbOf(v); changed(); },
    /// The build being ridden, or null.
    get riding() { return data.on === 'bench' ? data.bench.build : has(data.on) || null; },
    /// For setPreset of skater/player2.js.
    get own() { const build = api.riding; return build || data.lb !== null ? { build: build && api.shown(build), lb: build ? api.lb : data.lb, ...(build && off() && { fresh: true }) } : null; },
    /// Do wheels wear? Off: always new ones.
    get wears() { return !off(); },
    /// The page without the choice (no beta): wheels wear there, whatever was chosen on the other.
    offer(v) { offered = !!v; },
    /// Does he want the fine tuning of each part open?
    get fine() { return !!data.fine; },
    setFine(on) { if (on === !!data.fine) return; if (on) data.fine = true; else delete data.fine; changed(); },
    // @sec: single parts
    /// What he kept of one kind, [{ name, part }].
    parts: (kind) => data.parts[kind],
    /// Keep a part of the board on the bench under this name; the same name again replaces that one. The name it got, or '' when there is no name or no room.
    keepPart(kind, end, name) { const n = cleanName(name), l = data.parts[kind], at = l.findIndex((q) => q.name === n); if (!n || !data.bench || (at < 0 && l.length >= MOST_PARTS)) return ''; l.splice(at < 0 ? l.length : at, 1, { name: n, part: cleanPart(kind, take(kind, data.bench.build, end)) }); changed(); return n; },
    dropPart(kind, name) { const l = data.parts[kind], at = l.findIndex((q) => q.name === name); if (at >= 0) { l.splice(at, 1); changed(); } },
    // @sec: wear
    setWears(on) { if (on === !data.fresh) return; if (on) delete data.fresh; else data.fresh = true; changed(); },
    /// A board as it is ridden and shown: with new wheels where they don't wear.
    shown(b) { return off() ? { ...b, worn: newWheels() } : b; },
    /// A new board on the bench. What lay there and was not saved is gone.
    begin(shape) { const build = freshBuild(shape); build.name = called(); if (api.weighed) Object.assign(build, bushingsFor(build, api.lb)); reshod(build); data.bench = { build, of: null, was: copy(build) }; data.on = 'bench'; changed(); },
    /// A saved one onto the bench, as a copy.
    tune(id) { const b = has(id); if (!b) return false; data.bench = { build: cleanBuild(b), of: id, was: cleanBuild(b) }; data.on = 'bench'; changed(); return true; },
    /// Is there work on the bench that would be lost?
    get dirty() { const q = data.bench; return !!q && (!q.of || !same(q.build, has(q.of))); },
    /// Another build onto the bench in place of the one there (bushings for a weight, one truck copied to the other).
    /// Other wheels are new ones.
    put(build) { const was = data.bench.build, b = cleanBuild(build); data.bench.build = b; if (rolls(b) !== rolls(was)) reshod(b); changed(); },
    /// How worn the wheels are that he rides, body.wear of skater/player2.js. True when that is news.
    wear(w) { let news = false; if (w?.worn && !off()) for (const b of all()) if (b.sets === w.set) for (let i = 0; i < 4; i++) for (const k in b.worn[i]) { const v = Math.round(w.worn[i][k] * 1e4) / 1e4; if (b.worn[i][k] !== v) { b.worn[i][k] = v; news = true; } } return news; },
    /// New wheels like the old ones, on the board that is ridden, also where it lies on the bench or was saved.
    reshoe() { const b = api.riding || data.bench?.build; if (!b) return; const old = b.sets, on = all().filter((q) => q.sets === old); reshod(b); for (const q of on) { q.sets = b.sets; q.worn = newWheels(); } changed(); },
    back() { data.bench.build = copy(data.bench.was); changed(); },
    /// Keep it. asNew: beside the one it came from. False when there is no room.
    save(asNew = false) {
      const q = data.bench; if (!q) return false; const to = !asNew && q.of && has(q.of);
      if (!to && api.full) return false; const build = cleanBuild(q.build); build.name ||= called(); if (!to && boards.some((b) => b.name === build.name)) build.name = called();
      if (to) Object.assign(to, build); else { if (q.of) reshod(build); q.of = fresh(); boards.push({ id: q.of, ...build }); } // a second board has wheels of its own
      data.on = q.of; data.bench = null; changed(); return true;
    },
    ride(id) { if (id !== 'bench' ? !has(id) : !data.bench) return false; data.on = id; changed(); return true; },
    remove(id) { const i = boards.findIndex((b) => b.id === id); if (i < 0) return; boards.splice(i, 1); if (data.bench?.of === id) data.bench = null; if (data.on === id || !data.bench && data.on === 'bench') data.on = ''; changed(); },
    /// Clear the bench without keeping what is on it.
    drop() { const of = data.bench?.of; data.bench = null; if (data.on === 'bench') data.on = has(of) ? of : ''; changed(); },
    /// A ready-made board is ridden now.
    leave() { data.on = ''; },
  };
  return api;
}
