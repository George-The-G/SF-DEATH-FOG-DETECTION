/* A session: everything two devices must agree on before tick 0. */
import { hashStr, hashInt, hashNum, HASH0 } from './hash.js';

export const SESSION_V = 1;
const isU32 = (v) => Number.isInteger(v) && v >= 0 && v <= 0xffffffff;

/// Fill in defaults and check every field. Throws on a value that could make devices disagree.
export function makeSession(o = {}) {
  const s = { v: SESSION_V, seed: 1, epochMs: 0, weatherId: 'none', todStartMin: 1260, todRate: 1, density: 1, worldId: 'none' };
  for (const k in s) if (o[k] !== undefined) s[k] = o[k];
  if (s.v !== SESSION_V) throw new Error(`session version ${s.v}, expected ${SESSION_V}`);
  if (!isU32(s.seed)) throw new Error('session seed must be a 32-bit unsigned integer');
  if (!Number.isSafeInteger(s.epochMs)) throw new Error('session epochMs must be an integer');
  if (!Number.isInteger(s.todStartMin) || s.todStartMin < 0 || s.todStartMin >= 1440) throw new Error('session todStartMin must be 0..1439');
  if (!Number.isFinite(s.todRate) || s.todRate < 0 || s.todRate > 1440) throw new Error('session todRate must be 0..1440');
  if (![0, 1, 2, 3].includes(s.density)) throw new Error('session density must be 0..3');
  if (typeof s.weatherId !== 'string' || typeof s.worldId !== 'string') throw new Error('session weatherId and worldId must be strings');
  return Object.freeze(s);
}
/// 32-bit id of a session, field order fixed here.
export function sessionHash(s) {
  let h = hashInt(hashInt(HASH0, s.v), s.seed);
  h = hashNum(hashInt(hashNum(h, s.epochMs), s.todStartMin), s.todRate);
  return hashStr(hashInt(hashStr(hashInt(h, s.density), s.weatherId), 0), s.worldId);
}
/// Why two devices cannot play together, or '' if they can.
export function mismatch(a, b) {
  for (const k of ['v', 'worldId', 'weatherId', 'seed', 'epochMs', 'todStartMin', 'todRate', 'density']) if (a[k] !== b[k]) return k;
  return '';
}
