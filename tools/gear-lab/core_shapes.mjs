/* Wheels with drawn cores, for core3d.mjs. One wheel, one change of its core at a time, so that a difference belongs to that change. Lengths in mm.
   [MEASURED] core sizes named after a maker: printed on seismicskate.com (read 2026-12-31): Fusion 46 x 44 mm (Tailwind 83 mm, Alpha 80.5 mm), Turbine 53 x 46 (Megawatt 90 mm), EC 57 x 37 (Speed Vent 85 mm), trimmed EC 37 x 37 (Encore 64.5 mm); "85D fiber-reinforced thermoplastic", eight beams, a deep saddle that "supports the edges".
   [GUESS] everything else: the plastic's stiffness (2 GPa; filled plastics run from about 1 to 8), 3 mm of rim, an 8 mm disc, ribs over a fifth of the way round, how deep a saddle is, how thick a lip is, the side wall's curve. */
import { youngOf } from './urethane.mjs';
export const DURO = 78, thaneMPa = youngOf(DURO) / 1e6, LOAD = 233; // N: a quarter of a 95 kg rider and board
const WHEEL = { R: 36, patch: 52, lipR: 1.5, width: 56, lipThick: 8 }, CORE = { dia: 44, width: 36, y: 0, rim: 3, edge: 3, hub: 14, web: { width: 8, y: 0 }, fill: 1, beams: { n: 8, fill: 0.2 }, gpa: 2 };
/** A wheel: changes to the core, changes to the wheel. */
export const drawn = (core = {}, wheel = {}) => { const { gpa, ...c } = { ...CORE, ...core }; return { ...WHEEL, ...wheel, core: { ...c, ratio: gpa * 1e3 / thaneMPa } }; };
const saddle = (deep, edge = 0.75) => [[-1, 0], [-edge, 0], [-0.35, deep], [0.35, deep], [edge, 0], [1, 0]];
const ROUND = { lipR: 9, patch: 44, lipThick: 11 }, maker = (R, width, core) => drawn(core, { R, width, patch: width - 3 });
export const SHAPES = {
  base: { says: '44 x 36 mm, centred', w: drawn() },
  ...Object.fromEntries([36, 40, 48, 52, 54].map((d) => [`dia${d}`, { says: `${d} mm across`, w: drawn({ dia: d, rim: d < 40 ? 2.5 : 3 }) }])),
  ...Object.fromEntries([26, 30, 42, 48].map((d) => [`width${d}`, { says: `${d} mm wide`, w: drawn({ width: d }) }])),
  offset6: { says: '6 mm toward the board', w: drawn({ y: 6 }) }, inset6: { says: '6 mm toward the outside', w: drawn({ y: -6 }) },
  ...Object.fromEntries([[0.1, 'hard urethane, 0.1 GPa'], [0.4, 'soft plastic, 0.4 GPa'], [1, 'plastic, 1 GPa'], [5, 'filled plastic, 5 GPa'], [70, 'aluminium']].map(([g, says]) => [`gpa${g}`, { says, w: drawn({ gpa: g }) }])),
  rim1: { says: 'rim 1 mm thick, eight ribs under it', w: drawn({ rim: 1, edge: 1 }) }, rimBare: { says: 'rim 1.5 mm, only the disc under it', w: drawn({ rim: 1.5, edge: 1.5, beams: undefined }) }, noRibs: { says: 'rim 3 mm, only the disc under it', w: drawn({ beams: undefined }) }, solid: { says: 'solid block', w: drawn({ web: { width: 99, y: 0 }, beams: undefined }) },
  valley3: { says: 'valley 3 mm deep in the middle', w: drawn({ profile: saddle(3) }) }, valley45: { says: 'valley 4.5 mm deep', w: drawn({ profile: saddle(4.5) }) },
  groove4: { says: 'narrow groove 4 mm deep', w: drawn({ profile: [[-1, 0], [-0.3, 0], [-0.2, 4], [0.2, 4], [0.3, 0], [1, 0]] }) },
  grooves: { says: 'three grooves 2 mm deep', w: drawn({ profile: [[-1, 0], [-0.75, 0], [-0.55, 2], [-0.4, 0], [-0.2, 0], [0, 2], [0.2, 0], [0.4, 0], [0.55, 2], [0.75, 0], [1, 0]] }) },
  raised3: { says: 'edges raised 3 mm', w: drawn({ profile: [[-1, -3], [-0.8, -3], [-0.5, 0], [0.5, 0], [0.8, -3], [1, -3]] }) }, drooped3: { says: 'edges lowered 3 mm', w: drawn({ profile: [[-1, 3], [-0.8, 2], [-0.5, 0], [0.5, 0], [0.8, 2], [1, 3]] }) },
  narrowThin: { says: 'core 28 mm wide, lips 6 mm thick', w: drawn({ width: 28 }, { lipThick: 6 }) }, narrowThick: { says: 'core 28 mm wide, lips 11 mm thick', w: drawn({ width: 28 }, { lipThick: 11 }) }, narrowRound: { says: 'core 28 mm wide, round lips', w: drawn({ width: 28 }, ROUND) },
  wideThin: { says: 'core 46 mm wide, lips 6 mm thick', w: drawn({ width: 46 }, { lipThick: 6 }) }, wideThick: { says: 'core 46 mm wide, lips 11 mm thick', w: drawn({ width: 46 }, { lipThick: 11 }) }, wideRound: { says: 'core 46 mm wide, round lips', w: drawn({ width: 46 }, ROUND) },
  fusion: { says: 'size of Seismic\'s Fusion core, 46 x 44, on an 80.5 mm wheel', w: maker(40.25, 58, { dia: 46, width: 44, profile: saddle(3) }) }, ecTrim: { says: 'size of Seismic\'s trimmed EC core, 37 x 37, on the same wheel', w: maker(40.25, 58, { dia: 37, width: 37, rim: 2.5 }) },
  block: { says: 'the 40 x 30 mm block every wheel had so far, on the same wheel', w: maker(40.25, 58, { dia: 40, width: 30, web: { width: 99, y: 0 }, beams: undefined }) },
};
/** Spokes and windows, solved all the way round: the disc open between `n` spokes that take `fill` of the way. */
export const SPOKED = {
  eightRibs: { says: 'closed disc, eight ribs, rim 1.5 mm', n: 8, w: drawn({ rim: 1.5, edge: 1.5 }) },
  eight: { says: 'eight spokes', n: 8, w: drawn({ fill: 0.35, beams: undefined }) }, five: { says: 'five spokes', n: 5, w: drawn({ fill: 0.35, beams: undefined }) }, three: { says: 'three spokes', n: 3, w: drawn({ fill: 0.35, beams: undefined }) },
  fiveBig: { says: 'five spokes, 52 mm core, rim 2 mm', n: 5, w: drawn({ dia: 52, rim: 2, edge: 2, fill: 0.3, beams: undefined }) }, threeBig: { says: 'three spokes, 52 mm core, rim 2 mm', n: 3, w: drawn({ dia: 52, rim: 2, edge: 2, fill: 0.3, beams: undefined }) },
};
/** The forms the board page offers (`face` and `disc` in site/v3/game/skater/workshop.js), one change at a time from a flat face over a closed disc with eight ribs. Spokes are smeared round: what a wheel gives on average, not how it hums. */
const OPEN = { rim: 2.5, edge: 2.5, beams: undefined };
export const FORMS = { plain: {}, valley: { profile: saddle(3) }, grooves: { profile: SHAPES.grooves.w.core.profile }, spokes8: { ...OPEN, fill: 0.4 }, spokes5: { ...OPEN, fill: 0.3 }, spokes3: { ...OPEN, fill: 0.2 } };
