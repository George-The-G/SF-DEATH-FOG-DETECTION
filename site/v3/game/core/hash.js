/* 32-bit state hashes. Values are hashed by their exact bits, so any drift between devices shows. */
const f = new Float64Array(1), b = new DataView(f.buffer);
export const HASH0 = 0x811c9dc5;
/// Mix one 32-bit integer into hash h.
export function hashInt(h, v) { h = Math.imul(h ^ v, 0x5bd1e995); h ^= h >>> 15; return Math.imul(h, 0x01000193) >>> 0; }
/// Mix one number into hash h. All NaNs hash alike, and so do 0 and -0.
export function hashNum(h, v) {
  if (v !== v) return hashInt(h, 0x7ff80000);
  f[0] = v === 0 ? 0 : v;
  return hashInt(hashInt(h, b.getInt32(0, true)), b.getInt32(4, true));
}
/// Hash the first n values of an array of numbers.
export function hashArray(h, a, n = a.length) { for (let i = 0; i < n; i++) h = hashNum(h, a[i]); return h; }
/// Hash a string.
export function hashStr(h, s) { for (let i = 0; i < s.length; i++) h = hashInt(h, s.charCodeAt(i)); return h; }
/// Short id of a file's bytes, for session.worldId and weatherId.
export function hashBytes(buffer) { const a = new Uint8Array(buffer); let h = HASH0; for (let i = 0; i < a.length; i++) h = Math.imul(h ^ a[i], 0x01000193); return (h >>> 0).toString(16); }
