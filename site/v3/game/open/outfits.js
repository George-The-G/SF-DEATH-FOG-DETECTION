/* Outfits: which choices of gear.js belong to one, ready-made ones to start from, those a player made (kept on the device), and an outfit as a short code to hand on. No DOM.
     closet = createCloset(storage); closet.list -> [{ name, look }]; closet.save(name, look); closet.drop(i)
     lookOf(get) -> what is worn, only what differs from how it comes; putOn(look, choose) sets it row by row and returns the rows that were refused (stars) */
import { FRESH, TABS, cleanLook } from './gear.js';

const rows = TABS[0].rows, row = (k) => rows.find((r) => r.key === k);
/** The choices an outfit is made of; the garments first, because another garment lets go of its lengths. */
export const PIECES = ['top', 'legs', 'fit', 'neck', 'toplen', 'sleeves', 'cuffs', 'hem', 'legfit', 'rise', 'leglen', 'shape', 'ankles', 'fabric', 'jacket', 'pants', 'shoes', 'gloves', 'pads'];
const first = (k) => (k in FRESH ? FRESH[k] : row(k).from);
const only = (o) => { const l = cleanLook(o); return Object.fromEntries(PIECES.filter((k) => k in l).map((k) => [k, l[k]])); };
/** Ready-made: [name, look]. */
export const READY = [
  ['Baggy street', {}],
  ['Storm shell', { top: 'shell', cuffs: 'elastic', hem: 'elastic', legfit: 'relaxed', ankles: 'elastic', jacket: 'teal', pants: 'black' }],
  ['Hoodie and joggers', { fit: 'relaxed', cuffs: 'rib', hem: 'rib', legfit: 'relaxed', ankles: 'rib', fabric: 'heavy', jacket: 'rose', pants: 'grey' }],
  ['Bomber', { top: 'open', neck: 'collar', toplen: 0.55, cuffs: 'rib', hem: 'rib', legfit: 'fitted', jacket: 'teal', pants: 'black' }],
  ['Long sleeve', { top: 'tee', fit: 'relaxed', sleeves: 1, legfit: 'relaxed', leglen: 0.55, shape: 0.35, jacket: 'orange', pants: 'black' }],
  ['Flares', { top: 'tee', fit: 'fitted', neck: 'vee', toplen: 0.5, legfit: 'fitted', shape: 1, rise: 0.7, jacket: 'rose', pants: 'navy' }],
  ['Cropped hoodie', { toplen: 0.25, hem: 'cord', rise: 0.75, jacket: 'teal', pants: 'grey' }],
  ['Close fit', { top: 'tee', fit: 'fitted', legfit: 'fitted', jacket: 'rose', pants: 'navy' }],
  ['Scissor crop', { top: 'tee', fit: 'relaxed', hem: 'raw', legfit: 'relaxed', rise: 0.35, jacket: 'orange', pants: 'black' }],
];
export const lookOf = (get) => only(Object.fromEntries(PIECES.map((k) => [k, get(k)])));
export function putOn(look, choose) { const l = only(look), no = []; for (const k of PIECES) if (choose(k, k in l ? l[k] : first(k)) === false) no.push(k); return no; }
export const same = (a, b) => JSON.stringify(only(a)) === JSON.stringify(only(b));

/** Something new, that could have come from a shop. stars: which colours he has; dice: () => 0..1. */
export function shuffled(stars = 0, dice = Math.random) {
  const one = (l) => l[Math.floor(dice() * l.length)], near = (at, by) => Math.round(20 * Math.min(1, Math.max(0, at + (dice() * 2 - 1) * by))) / 20, colour = (k) => one(row(k).list.filter((c) => (c[3] || 0) <= stars && c[0] !== 'none'))[0], edge = () => one(['open', 'open', 'rib', 'elastic', 'cord']), top = one(['hoodie', 'tee', 'shell', 'open']), legs = one(['long', 'long', 'shorts']), held = edge();
  return only({ top, legs, fit: one(['baggy', 'relaxed', 'fitted']), neck: dice() < 0.5 ? null : one(row('neck').list)[0], toplen: dice() < 0.5 ? null : near(0.55, 0.3), sleeves: dice() < 0.6 ? null : near(top === 'tee' ? 0.4 : 0.8, 0.3), cuffs: held, hem: dice() < 0.6 ? held : one(['open', 'rib', 'elastic', 'cord', 'raw']), legfit: one(['baggy', 'relaxed', 'fitted']), rise: near(0.5, 0.2), leglen: dice() < 0.6 ? null : near(legs === 'long' ? 0.8 : 0.3, 0.2), shape: near(0.5, 0.5), ankles: legs === 'long' ? edge() : 'open', fabric: one(['medium', 'medium', 'heavy', 'extra']), jacket: colour('jacket'), pants: colour('pants'), shoes: colour('shoes'), gloves: colour('gloves') });
}

const MARK = 'DF1.';
/** An outfit as letters to send to somebody; and back, or null when that is no outfit. What it can't know is left out. */
export const codeOf = (look) => MARK + btoa(JSON.stringify(only(look))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export function fromCode(s) { const t = String(s).trim(); if (!t.startsWith(MARK) || t.length > 1200) return null; try { const o = JSON.parse(atob(t.slice(MARK.length).replace(/-/g, '+').replace(/_/g, '/'))); return o && typeof o === 'object' && !Array.isArray(o) ? only(o) : null; } catch { return null; } }

const KEY = 'deathfog.outfits', MOST = 24, LONG = 24;
export function createCloset(storage = null) {
  let list = []; try { const l = JSON.parse(storage.getItem(KEY)); if (Array.isArray(l)) list = l.filter((o) => o && typeof o.name === 'string' && o.look).slice(0, MOST).map((o) => ({ name: o.name.slice(0, LONG), look: only(o.look) })); } catch { /* none, blocked or damaged */ }
  const keep = () => { try { storage.setItem(KEY, JSON.stringify(list)); return true; } catch { return false; } };
  return {
    max: LONG, get list() { return list; }, get full() { return list.length >= MOST; },
    /** The same name again replaces that one. Returns whether it will still be there next time. */
    save(name, look) { const n = String(name).trim().replace(/\s+/g, ' ').slice(0, LONG) || `Outfit ${list.length + 1}`, o = { name: n, look: only(look) }, i = list.findIndex((x) => x.name === n); if (i >= 0) list[i] = o; else if (list.length < MOST) list.push(o); else return false; return keep(); },
    drop(i) { list.splice(i, 1); keep(); },
  };
}
