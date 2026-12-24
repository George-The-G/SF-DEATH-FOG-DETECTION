/* Two cloud techniques at once behind the one fog controller the app holds (playground only). The app keeps calling the same object; every call goes on to side A and side B.
   A side made later is told everything the app has said so far, in the order the app says it when it starts. */
import { cloudById, makeCloud } from './registry.js';
import { DEFAULTS } from '../fog2.js';

const REPLAY = ['setMsaa', 'setData3d', 'setTravel', 'setSky', 'build', 'setVisible', 'setDensity', 'setLight', 'setWeather', 'setFrame', 'setMix', 'setStreet'];
const GETTERS = ['ready', 'tier', 'data3d', 'travel', 'oneSky', 'params', 'topM'], ASK = ['skyInfo', 'travelKind', 'stats', 'info', 'bench'];

/// fog: the controller the app already holds; it is turned into the switch in place. ctx: what clouds/registry.js create() needs. id: the technique that fog is.
export function createSwitch(fog, ctx, id) {
  const said = new Map(), sides = { A: { id, ctl: Object.defineProperties({}, Object.getOwnPropertyDescriptors(fog)), set: {} }, B: null };
  let show = 'A', cut = .5, overhead = true;
  sides.A.ctl.setParams({ ...DEFAULTS, auto: false }); // not what somebody saved in the old fog menu
  const alive = () => ['A', 'B'].map((k) => sides[k]).filter(Boolean), main = () => sides[show === 'B' && sides.B ? 'B' : 'A'];
  const tell = (s, name, args) => {
    if (name === 'setDensity') args = [args[0] * cloudById(s.id).density];
    if (name === 'setMix' && overhead) args = [1]; // the map hides the clouds on the way down to the street unless there is fog on the ground (city/oneworld.js)
    return s.ctl[name] ? s.ctl[name](...args) : undefined;
  };
  for (const name of REPLAY) fog[name] = (...args) => { said.set(name, args); return Promise.all(alive().map((s) => tell(s, name, args))).then((r) => r[0]); };
  fog.setParams = (p) => { for (const s of alive()) { s.ctl.setParams(p); if (s.set.tier) s.ctl.setTier(s.set.tier); } };
  fog.setTier = (...a) => { for (const s of alive()) s.ctl.setTier(...a); };
  fog.clear = () => { for (const s of alive()) s.ctl.clear(); };
  fog.update = (...a) => { for (const s of alive()) s.ctl.update(...a); };
  fog.busy = () => alive().some((s) => s.ctl.busy());
  for (const name of ASK) fog[name] = (...a) => main().ctl[name](...a);
  for (const name of GETTERS) Object.defineProperty(fog, name, { configurable: true, enumerable: true, get: () => main().ctl[name] });
  fog.renderFrame = (renderer, scene, camera, plain) => {
    if (show !== 'both' || !sides.B) return main().ctl.renderFrame(renderer, scene, camera, plain);
    const s = renderer.getSize(new ctx.THREE.Vector2()), x = Math.round(s.x * cut); // each side draws its part of the canvas, one after the other
    renderer.setScissorTest(true);
    renderer.setScissor(0, 0, x, s.y); sides.A.ctl.renderFrame(renderer, scene, camera, plain);
    renderer.setScissor(x, 0, s.x - x, s.y); sides.B.ctl.renderFrame(renderer, scene, camera, plain);
    renderer.setScissorTest(false);
  };
  fog.setDensity(1); // 100 % = what was measured, whatever number that is to a technique
  const again = (name) => { if (said.has(name)) for (const s of alive()) tell(s, name, said.get(name)); };
  return {
    /// Put a technique on a side. Resolves when it has its data; rejects, with the side as it was, when the technique cannot be loaded.
    async use(next, side) {
      if (sides[side] && sides[side].id === next) return;
      const s = { id: next, ctl: await makeCloud(cloudById(next), ctx), set: {} }, old = sides[side]; s.ctl.setParams({ auto: false });
      sides[side] = s; if (old) old.ctl.dispose();
      for (const name of REPLAY) if (said.has(name)) { const r = tell(s, name, said.get(name)); if (name === 'build') await r; if (sides[side] !== s) return; }
    },
    /// Settings of one side: { tier, ...settings of fog2.js }.
    set(side, values) { const s = sides[side]; if (!s) return; const { tier, ...rest } = values; Object.assign(s.set, values); s.ctl.setParams(rest); if (s.set.tier) s.ctl.setTier(s.set.tier); } /* setParams goes back to the device's own level */,
    values: (side) => { const s = sides[side]; return s ? { ...s.ctl.params, tier: s.ctl.tier } : {}; },
    id: (side) => (sides[side] ? sides[side].id : null), ctl: (side) => (sides[side] ? sides[side].ctl : null),
    show(mode, at) { show = mode; if (at !== undefined) cut = at; },
    get overhead() { return overhead; }, set overhead(v) { overhead = v; again('setMix'); },
  };
}
