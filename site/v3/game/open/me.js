/* Your own skater, kept on this device: how they look, what they have done, and where they last stood.
   Bests and goals stay where ui/menu.js and ui/goals.js keep them; stars are counted from those, so earlier runs count too.
   No DOM. Storage may be missing, blocked or damaged; then you simply start fresh. */
import { earned } from '../ui/goals.js';
import { RECUT, DRAWN_AS, builtOf, JACKETS, DECKS, gearOf, allowed, wearOf, rideOf, styleOf, lookOf, setupOf, DRAWN, BOARDS } from './gear.js';
import { createGarage } from './garage.js';
import { FEEL, FEEL_KEYS, feelOf, LIKED } from '../render/feel.js';
export { JACKETS, DECKS };

const KEY = 'deathfog.me', RANK_STARS = { S: 5, A: 4, B: 3, C: 2, D: 1 };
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

/// away: on a road outside San Francisco, so the place in the city is neither used nor changed. storage: localStorage or null. levels: the ids of the runs. modes: the ids of everything with a rank. real: he rides the realistic boards, so the one chosen is drawn; his own stays as he left it. fast: with the fast follow cam of render/feel.js, which has a riding camera of its own to start from.
export function createMe({ storage = null, levels = [], modes = [], away = false, real = false, fast = false }) {
  const read = (k) => { try { return JSON.parse(storage.getItem(k)); } catch { return null; } };
  const o = read(KEY) || {}, at = o.at && [o.at.x, o.at.z, o.at.h].every(Number.isFinite) ? { x: o.at.x, z: o.at.z, h: o.at.h } : null;
  const viewOf = (v, or = {}) => Object.fromEntries(VIEW_KEYS.map((k) => [k, Math.min(1, Math.max(-1, num(v?.[k], or[k] || 0)))])), moved = VIEW_KEYS.some((k) => num(o.view?.[k])), start = fast || o.fastView ? viewOf(o.fastView || (moved ? o.view : LIKED), LIKED) : undefined; // who had set the camera before keeps it
  const me = { v: 1, follow: o.follow === true, feel: feelOf(o.feel), view: viewOf(o.view), fastView: start, look: { jacket: known(JACKETS, o.look?.jacket), deck: known(DECKS, o.look?.deck), stance: known(STANCES, o.look?.stance), wheels: Math.min(1, count(o.look?.wheels ?? WHEELS)) }, board: { steer: Math.min(STEER[1], Math.max(STEER[0], num(o.board?.steer, BOARD.steer))) }, gear: gearOf(o.gear), metres: count(o.metres), drifts: count(o.drifts), bestCombo: count(o.bestCombo), rides: count(o.rides), finished: count(o.finished), at };
  const seen = () => (real && garage.riding ? { ...me.gear, board: DRAWN_AS[garage.riding.shape] } : real && DRAWN[me.gear.setup] ? { ...me.gear, board: DRAWN[me.gear.setup] } : me.gear);
  const garage = createGarage(o.garage, () => { wears = null; api.save(); }); me.garage = garage.data;
  let wears = null, moves = null; // worked out when first asked for, and again after a change: the drawing asks every frame
  const dressed = () => { const w = wearOf(seen()); if (real && garage.riding) w.kit.built = builtOf(garage.riding, garage.lb); return w; }; // built: his own board, drawn as he measured it
  const api = {
    get data() { return me; },
    /// True the first time somebody plays on this device.
    fresh: !o.v,
    save() { try { storage.setItem(KEY, JSON.stringify(me)); } catch { /* private mode */ } },
    /// Add to the counts: { metres, drifts, rides, finished }, and keep the best combo.
    add(d) { for (const k of ['metres', 'drifts', 'rides', 'finished']) me[k] += count(d[k]); if (d.combo > me.bestCombo) me.bestCombo = d.combo; },
    get at() { return away ? null : me.at; }, stand(x, z, h) { if (!away && [x, z, h].every(Number.isFinite)) me.at = { x, z, h }; },
    /// The best rank in one activity on one run, or ''.
    rank(modeId, levelId) { let best = ''; for (const k of ['real.', '']) { const r = read(`deathfog.best.${k}${modeId}.${levelId}`)?.rank; if (RANK_STARS[r] > (RANK_STARS[best] || 0)) best = r; } return best; }, // from either physics: nobody loses a star or what it unlocked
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
    get view() { return fast ? me.fastView : me.view; },
    setView(k, v) { if (VIEW_KEYS.includes(k)) { api.view[k] = Math.min(1, Math.max(-1, num(v))); api.save(); } },
    resetView() { for (const k of VIEW_KEYS) api.view[k] = fast ? LIKED[k] : 0; api.save(); },
    /// How fast it looks, the sliders of render/feel.js.
    get feel() { return me.feel; },
    setFeel(k, v) { if (FEEL_KEYS.includes(k)) { me.feel = feelOf({ ...me.feel, [k]: v }); api.save(); } },
    resetFeel() { me.feel = { ...FEEL }; api.save(); },
    /// The camera preview: go by the skater instead of the road (render/camera.js setFollow). Off until the player turns it on.
    get follow() { return me.follow === true; },
    setFollow(on) { me.follow = !!on; api.save(); },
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
      else if (key in me.gear) { if (key === 'setup') garage.leave(); const was = me.gear[key]; me.gear[key] = allowed(key, v); if (me.gear[key] !== was) for (const k of RECUT[key] || []) me.gear[k] = null; if (key === 'board') me.gear.trucks = BOARDS.find((b) => b[0] === me.gear.board)[2]; wears = moves = null; api.save(); }
      return true;
    },
    /// Everything the drawing of this skater needs, put on p: colours and kit.
    dressUp(p) { p.color = api.color; p.deck = api.deck; return Object.assign(p, wears ||= dressed()); },
    /// The same, to be kept with a clip.
    get outfit() { return { ...(wears ||= dressed()), style: api.style }; },
    /// How they look, for the others online (lookOf in gear.js).
    get look() { return lookOf({ ...seen(), ...me.look }); },
    /// How they move, for createPose. The same object until something changes.
    get style() { return moves ||= styleOf(me.gear); },
    /// The boards he built (garage.js).
    garage,
    /// The realistic skater's board, { preset, own }: own { build, lb } is the one he built and what he weighs, null for a ready-made one under its own rider.
    get setup() { return { ...setupOf(me.gear), own: garage.own }; },
    /// What the ride has to know, as fields of body.s.
    get ride() { return { stance: api.stance, slick: me.look.wheels, ...rideOf(me.gear) }; },
  };
  return api;
}
