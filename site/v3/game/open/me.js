/* Your own skater, kept on this device: how they look, what they have done, and where they last stood.
   Bests and goals stay where ui/menu.js and ui/goals.js keep them; stars are counted from those, so earlier runs count too.
   No DOM. Storage may be missing, blocked or damaged; then you simply start fresh. */
import { earned } from '../ui/goals.js';
import { gearOf, allowed, wearOf, rideOf, styleOf, BOARDS } from './gear.js';

const KEY = 'deathfog.me', RANK_STARS = { S: 5, A: 4, B: 3, C: 2, D: 1 };
/* [id, name, colour, stars needed] */
export const JACKETS = [['orange', 'Orange', 0xff7a2f, 0], ['teal', 'Teal', 0x35c7b8, 0], ['rose', 'Rose', 0xe0527a, 0], ['violet', 'Violet', 0x8d6cf0, 5], ['lime', 'Lime', 0x9be04a, 12], ['ice', 'Ice', 0xcfefff, 25], ['gold', 'Gold', 0xffc83d, 45]];
export const DECKS = [['maple', 'Maple', 0xefe6cf, 0], ['red', 'Red', 0xe0403a, 0], ['blue', 'Blue', 0x3a7be0, 3], ['green', 'Green', 0x37c26b, 8], ['pink', 'Hot pink', 0xff5ec8, 18], ['cyan', 'Neon', 0x5ef2ff, 35]];

/* which foot goes in front: the number is what the simulation calls it */
export const STANCES = [['goofy', 'Goofy', 1, 'Right foot forward'], ['regular', 'Regular', -1, 'Left foot forward']];

/* how slidy the wheels are, 0 to 1, until the player moves the slider */
export const WHEELS = 0.4;

/* what a board is, for the day a player can own more than one. steer: the share of the screen that steers with one thumb. A tall one is a longboard, easy to
   steer and slow to pop; a short one a street deck, twitchier, with more room for tricks. */
export const BOARD = { steer: 0.3 }, STEER = [0.12, 0.4];

/* the riding camera, set in Settings: each -1 to 1, 0 = the game's own view (render/camera.js, VIEW) */
export const VIEW_KEYS = ['tilt', 'lens', 'reach'];
const num = (v, or = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : or), count = (v) => Math.max(0, num(v));
const known = (list, id) => (list.some((q) => q[0] === id) ? id : list[0][0]);

/// storage: localStorage or null. levels: the ids of the runs. modes: the ids of everything with a rank.
export function createMe({ storage = null, levels = [], modes = [] }) {
  const read = (k) => { try { return JSON.parse(storage.getItem(k)); } catch { return null; } };
  const o = read(KEY) || {}, at = o.at && [o.at.x, o.at.z, o.at.h].every(Number.isFinite) ? { x: o.at.x, z: o.at.z, h: o.at.h } : null;
  const me = { v: 1, view: Object.fromEntries(VIEW_KEYS.map((k) => [k, Math.min(1, Math.max(-1, num(o.view?.[k])))])), look: { jacket: known(JACKETS, o.look?.jacket), deck: known(DECKS, o.look?.deck), stance: known(STANCES, o.look?.stance), wheels: Math.min(1, count(o.look?.wheels ?? WHEELS)) }, board: { steer: Math.min(STEER[1], Math.max(STEER[0], num(o.board?.steer, BOARD.steer))) }, gear: gearOf(o.gear), metres: count(o.metres), drifts: count(o.drifts), bestCombo: count(o.bestCombo), rides: count(o.rides), finished: count(o.finished), at };
  let wears = null, moves = null; // worked out when first asked for, and again after a change: the drawing asks every frame
  const api = {
    get data() { return me; },
    /// True the first time somebody plays on this device.
    fresh: !o.v,
    save() { try { storage.setItem(KEY, JSON.stringify(me)); } catch { /* private mode */ } },
    /// Add to the counts: { metres, drifts, rides, finished }, and keep the best combo.
    add(d) { for (const k of ['metres', 'drifts', 'rides', 'finished']) me[k] += count(d[k]); if (d.combo > me.bestCombo) me.bestCombo = d.combo; },
    stand(x, z, h) { if ([x, z, h].every(Number.isFinite)) me.at = { x, z, h }; },
    /// The best rank in one activity on one run, or ''.
    rank(modeId, levelId) { const r = read(`deathfog.best.${modeId}.${levelId}`)?.rank; return RANK_STARS[r] ? r : ''; },
    /// 1 star for rank D up to 5 for S in every activity on every run, and 1 for each hill goal.
    stars() { let n = 0; for (const l of levels) { for (const m of modes) n += RANK_STARS[api.rank(m, l)] || 0; n += earned(storage, l).filter(Boolean).length; } return n; },
    /// Colours for drawing.
    get color() { return JACKETS.find((q) => q[0] === me.look.jacket)[2]; }, get deck() { return DECKS.find((q) => q[0] === me.look.deck)[2]; },
    /// 1 goofy, -1 regular.
    get stance() { return STANCES.find((q) => q[0] === me.look.stance)[2]; },
    setStance(id) { me.look.stance = known(STANCES, id); api.save(); },
    get wheels() { return me.look.wheels; },
    setWheels(v) { me.look.wheels = Math.min(1, count(v)); api.save(); },
    /// The riding camera, { tilt, lens, reach }.
    get view() { return me.view; },
    setView(k, v) { if (VIEW_KEYS.includes(k)) { me.view[k] = Math.min(1, Math.max(-1, num(v))); api.save(); } },
    resetView() { for (const k of VIEW_KEYS) me.view[k] = 0; api.save(); },
    /// The board being ridden, { steer }.
    get board() { return me.board; },
    setBoard(b) { if (b.steer !== undefined) me.board.steer = Math.min(STEER[1], Math.max(STEER[0], num(b.steer, BOARD.steer))); api.save(); },
    /// Put on a jacket or deck. False when it still needs stars.
    wear(kind, id) { const q = (kind === 'jacket' ? JACKETS : DECKS).find((r) => r[0] === id); if (!q || api.stars() < q[3]) return false; me.look[kind] = id; api.save(); return true; },
    // @sec: the skater page (gear.js)
    /// What a row of the page is set to.
    chosen: (key) => (key in me.gear ? me.gear[key] : me.look[key]),
    /// Set it. False when it still needs stars.
    choose(key, v) {
      if (key === 'stance') api.setStance(v); else if (key === 'wheels') api.setWheels(v); else if (key === 'jacket' || key === 'deck') return api.wear(key, v);
      else if (key in me.gear) { me.gear[key] = allowed(key, v); if (key === 'board') me.gear.trucks = BOARDS.find((b) => b[0] === me.gear.board)[2]; wears = moves = null; api.save(); }
      return true;
    },
    /// Everything the drawing of this skater needs, put on p: colours and kit.
    dressUp(p) { p.color = api.color; p.deck = api.deck; return Object.assign(p, wears ||= wearOf(me.gear)); },
    /// The same, to be kept with a clip.
    get outfit() { return { ...(wears ||= wearOf(me.gear)), style: api.style }; },
    /// How they move, for createPose. The same object until something changes.
    get style() { return moves ||= styleOf(me.gear); },
    /// What the ride has to know, as fields of body.s.
    get ride() { return { stance: api.stance, slick: me.look.wheels, ...rideOf(me.gear) }; },
  };
  return api;
}
