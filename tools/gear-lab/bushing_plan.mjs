/* Which bushings the slow solver works out, so that every setting on the tuning page can be answered at once (bushing_fast.mjs). Each entry differs from BASE in what it names. */
import { placed } from './bushing_solve.mjs';
export const BASE = {};
/** One setting at a time, and the pairs that act on each other. */
export const STEPS = {
  base: {}, cone: { shape: 'cone' }, fatcone: { shape: 'fatcone' }, chubby: { shape: 'chubby' }, eliminator: { shape: 'eliminator' },
  dia20: { dia: 20 }, dia23: { dia: 23 }, dia28: { dia: 28 }, high11: { high: 11 }, high19: { high: 19 },
  small_flat: { washer: 'small_flat' }, cup2: { washer: 'large_cup', cupH: 2 }, cup4: { washer: 'large_cup' }, cup7: { washer: 'large_cup', cupH: 7 }, steep: { washer: 'large_cup', wall: 0 }, open: { washer: 'large_cup', wall: 35 }, loose: { washer: 'large_cup', dia: 23 },
  flat: { seat: 'flat' }, chamfer: { seat: 'chamfer' }, deep4: { seatDepth: 4 }, deep6: { seatDepth: 6 },
  coneInCup: { shape: 'cone', washer: 'cup' },
  flatSmall: { seat: 'flat', washer: 'small_flat' }, flatCup: { seat: 'flat', washer: 'large_cup' }, coneSmall: { shape: 'cone', washer: 'small_flat' }, coneFlat: { shape: 'cone', seat: 'flat' },
  insert: { insert: true }, slick: { mu: 0.3 }, sticky: { mu: 0.8 },
};
/** Not used for the fast form: they tell how far off it is. */
export const HELD = {
  /* the tuning page's own boards: race front (barrel, cone), race rear (barrel in a cup), freeride and cruiser (three) */
  raceBarrel: { dia: 24, high: 17, washer: 'small_flat', seat: 'flat' }, raceCone: { shape: 'cone', dia: 24, high: 17, washer: 'small_flat', seat: 'flat' }, raceCup: { dia: 24, high: 17, washer: 'large_cup', seat: 'flat' },
  rideLarge: { dia: 24, high: 14, seat: 'chamfer' }, rideSmall: { dia: 24, high: 14, washer: 'small_flat', seat: 'chamfer' }, rideCone: { shape: 'cone', dia: 24, high: 14, washer: 'small_flat', seat: 'chamfer' },
  coneMixed: { shape: 'cone', dia: 24, high: 14, washer: 'cup', cupH: 3, seat: 'chamfer' }, barrelMixed: { dia: 24.5, high: 17, washer: 'large_cup', cupH: 5, seatDepth: 3 }, chubbyMixed: { shape: 'chubby', dia: 24, high: 14, washer: 'small_flat', seat: 'flat' }, fatconeMixed: { shape: 'fatcone', dia: 26, high: 18, washer: 'large_cup', seatDepth: 3 }, eliminatorMixed: { shape: 'eliminator', dia: 23, high: 16, seatDepth: 4 },
};
export const PLACED = Object.fromEntries(Object.entries({ ...STEPS, ...HELD }).map(([k, v]) => [k, placed(v, v)]));
