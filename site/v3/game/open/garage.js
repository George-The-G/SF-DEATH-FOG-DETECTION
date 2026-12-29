/* The boards a player built, kept on this device: the ones saved, the one on the bench, which of them is ridden, and what the player weighs. No DOM. What a board is: skater/workshop.js; the page: bench.js.
     data = { lb: number or null, boards: [{ id, ...build }], on: '' | 'bench' | id, bench: { build, of: id or null, was: build } or null }
   on '' is a ready-made board (gear.js, setup). lb null: never set, so everybody is the rider his board was measured with. A board on the bench is ridden while it is worked on, saved or not. */
import { cleanBuild, freshBuild, fit, bushingsFor, LIGHTEST, STOCK_LB } from '../skater/workshop.js';

export const MOST = 12;
const copy = (b) => structuredClone(b), same = (a, b) => JSON.stringify(cleanBuild(a)) === JSON.stringify(cleanBuild(b));

/** o: what was kept, of any age or damaged. changed(): called after every change. */
export function createGarage(o, changed = () => {}) {
  const lbOf = (v) => fit({ min: LIGHTEST, max: Infinity }, v, null), seen = new Set();
  const boards = (Array.isArray(o?.boards) ? o.boards : []).filter((b) => b && typeof b.id === 'string' && /^b\d{1,6}$/.test(b.id) && !seen.has(b.id) && seen.add(b.id)).slice(0, MOST).map((b) => ({ id: b.id, ...cleanBuild(b) }));
  const has = (id) => boards.find((b) => b.id === id), bench = o?.bench?.build ? { build: cleanBuild(o.bench.build), of: has(o.bench.of) ? o.bench.of : null, was: cleanBuild(o.bench.was || o.bench.build) } : null;
  const data = { lb: lbOf(o?.lb), boards, on: o?.on === 'bench' && bench ? 'bench' : has(o?.on) ? o.on : '', bench };
  const fresh = () => { let n = 1; while (has(`b${n}`)) n++; return `b${n}`; };
  const called = () => { let n = boards.length + 1; while (boards.some((b) => b.name === `Board ${n}`)) n++; return `Board ${n}`; };
  const api = {
    get data() { return data; }, get boards() { return boards; }, get bench() { return data.bench; }, get on() { return data.on; }, get full() { return boards.length >= MOST; },
    get lb() { return data.lb ?? STOCK_LB; }, get weighed() { return data.lb !== null; },
    setWeight(v) { data.lb = lbOf(v); changed(); },
    /// The build being ridden, or null.
    get riding() { return data.on === 'bench' ? data.bench.build : has(data.on) || null; },
    /// For setPreset of skater/player2.js.
    get own() { const build = api.riding; return build || data.lb !== null ? { build, lb: build ? api.lb : data.lb } : null; },
    /// A new board on the bench. What lay there and was not saved is gone.
    begin(shape) { const build = freshBuild(shape); build.name = called(); if (api.weighed) Object.assign(build, bushingsFor(build, api.lb)); data.bench = { build, of: null, was: copy(build) }; data.on = 'bench'; changed(); },
    /// A saved one onto the bench, as a copy.
    tune(id) { const b = has(id); if (!b) return false; data.bench = { build: cleanBuild(b), of: id, was: cleanBuild(b) }; data.on = 'bench'; changed(); return true; },
    /// Is there work on the bench that would be lost?
    get dirty() { const q = data.bench; return !!q && (!q.of || !same(q.build, has(q.of))); },
    /// Another build onto the bench in place of the one there (bushings for a weight, one truck copied to the other).
    put(build) { data.bench.build = cleanBuild(build); changed(); },
    back() { data.bench.build = copy(data.bench.was); changed(); },
    /// Keep it. asNew: beside the one it came from. False when there is no room.
    save(asNew = false) {
      const q = data.bench; if (!q) return false; const to = !asNew && q.of && has(q.of);
      if (!to && api.full) return false; const build = cleanBuild(q.build); build.name ||= called(); if (!to && boards.some((b) => b.name === build.name)) build.name = called();
      if (to) Object.assign(to, build); else { q.of = fresh(); boards.push({ id: q.of, ...build }); }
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
