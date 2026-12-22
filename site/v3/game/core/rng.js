/* Seeded random numbers. The same (seed, stream, index) gives the same numbers on every device. */
function mix(h) { h = Math.imul(h ^ (h >>> 16), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35); return (h ^ (h >>> 16)) >>> 0; }
/// A generator for one purpose: stream says what for (core/const.js STREAM), index says which car, skater or event.
export function rng(seed, stream = 0, index = 0) {
  let a = mix(seed ^ 0x9e3779b9), b = mix(Math.imul(stream + 1, 0x6c8e9cf5) ^ a), c = mix(Math.imul(index + 1, 0x2545f491) ^ b), d = 1;
  const u32 = () => { // sfc32
    const t = (((a + b) | 0) + d) | 0; d = (d + 1) | 0;
    a = b ^ (b >>> 9); b = (c + (c << 3)) | 0; c = (c << 21) | (c >>> 11); c = (c + t) | 0;
    return t >>> 0;
  };
  for (let i = 0; i < 8; i++) u32();
  const f = () => u32() / 4294967296, int = (n) => Math.floor(f() * n);
  return { u32, f, int, pick: (arr) => arr[int(arr.length)], save: () => [a | 0, b | 0, c | 0, d | 0], load: (s) => { a = s[0]; b = s[1]; c = s[2]; d = s[3]; } };
}
