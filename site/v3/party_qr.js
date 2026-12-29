/* A QR code for a short text (a link), as rows of true for dark. Byte mode, error correction M, versions 1 to 10: up to 213 bytes. No DOM; tests_js/party.test.mjs compares it with codes made by another program. */
const PARITY = [10, 16, 26, 18, 24, 16, 18, 22, 22, 26], BLOCKS = [1, 1, 1, 2, 2, 4, 4, 4, 5, 5], TOTAL = [26, 44, 70, 100, 134, 172, 196, 242, 292, 346]; // by version: parity bytes a block, blocks, bytes in all
const MARKS = [[], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];

const times = (x, y) => { let z = 0; for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11d); z ^= ((y >>> i) & 1) * x; } return z & 255; };
function divisor(n) { const r = new Array(n).fill(0); r[n - 1] = 1; let root = 1; for (let i = 0; i < n; i++) { for (let j = 0; j < n; j++) { r[j] = times(r[j], root); if (j + 1 < n) r[j] ^= r[j + 1]; } root = times(root, 2); } return r; }
function parity(data, div) { const r = div.map(() => 0); for (const b of data) { const f = b ^ r.shift(); r.push(0); div.forEach((d, i) => { r[i] ^= times(d, f); }); } return r; }

/// The bytes as they stand in the code: data and parity, block by block, woven together.
function woven(bytes, v) {
  const all = TOTAL[v - 1], k = BLOCKS[v - 1], ec = PARITY[v - 1], room = all - k * ec, bits = [], put = (x, n) => { for (let i = n - 1; i >= 0; i--) bits.push((x >>> i) & 1); };
  put(4, 4); put(bytes.length, v < 10 ? 8 : 16); for (const b of bytes) put(b, 8); put(0, Math.min(4, room * 8 - bits.length)); put(0, (8 - (bits.length % 8)) % 8);
  const data = []; for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2)); for (let pad = 0xec; data.length < room; pad ^= 0xec ^ 0x11) data.push(pad);
  const div = divisor(ec), short = Math.floor(room / k), longs = room % k, D = [], E = []; let at = 0;
  for (let i = 0; i < k; i++) { const d = data.slice(at, at += short + (i < k - longs ? 0 : 1)); D.push(d); E.push(parity(d, div)); }
  const out = []; for (let i = 0; i <= short; i++) for (const d of D) if (i < d.length) out.push(d[i]); for (let i = 0; i < ec; i++) for (const e of E) out.push(e[i]); return out;
}
const MASKS = [(x, y) => (x + y) % 2, (x, y) => y % 2, (x) => x % 3, (x, y) => (x + y) % 3, (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2, (x, y) => ((x * y) % 2) + ((x * y) % 3), (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2];

/// How hard a pattern is to read, by the four rules of the standard.
function badness(q) {
  const n = q.length; let bad = 0, dark = 0; const FIND = ['10111010000', '00001011101'];
  for (const line of [...q, ...q.map((_, x) => q.map((r) => r[x]))]) {
    const s = line.map((c) => (c ? 1 : 0)).join(''); for (const m of s.matchAll(/0{5,}|1{5,}/g)) bad += m[0].length - 2;
    for (const f of FIND) for (let i = s.indexOf(f); i >= 0; i = s.indexOf(f, i + 1)) bad += 40;
  }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { if (q[y][x]) dark++; if (x && y && q[y][x] === q[y][x - 1] && q[y][x] === q[y - 1][x] && q[y][x] === q[y - 1][x - 1]) bad += 3; }
  return bad + 10 * Math.floor(Math.abs(dark * 20 - n * n * 10) / (n * n));
}

export function qrOf(text, mask = -1) {
  const bytes = [...new TextEncoder().encode(text)]; let v = 1; while (v <= 10 && TOTAL[v - 1] - BLOCKS[v - 1] * PARITY[v - 1] < bytes.length + (v < 10 ? 2 : 3)) v++; if (v > 10) throw new Error('too long for a QR code');
  const n = 17 + 4 * v, q = Array.from({ length: n }, () => new Array(n).fill(false)), fixed = q.map((r) => r.slice()), set = (x, y, d) => { q[y][x] = !!d; fixed[y][x] = true; };
  for (let i = 0; i < n; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  for (const [cx, cy] of [[3, 3], [n - 4, 3], [3, n - 4]]) for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const x = cx + dx, y = cy + dy, d = Math.max(Math.abs(dx), Math.abs(dy)); if (x >= 0 && x < n && y >= 0 && y < n) set(x, y, d !== 2 && d !== 4); }
  const M = MARKS[v - 1], last = M.length - 1; M.forEach((cx, i) => M.forEach((cy, j) => { if ((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0)) return; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1); }));
  const format = (m) => { // level M is 00
    let r = m; for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537); const b = ((m << 10) | r) ^ 0x5412, bit = (i) => (b >>> i) & 1;
    for (let i = 0; i <= 5; i++) set(8, i, bit(i)); set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8)); for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) set(n - 1 - i, 8, bit(i)); for (let i = 8; i < 15; i++) set(8, n - 15 + i, bit(i)); set(8, n - 8, 1);
  };
  format(0);
  if (v >= 7) { let r = v; for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1f25); const b = (v << 12) | r; for (let i = 0; i < 18; i++) { const a = n - 11 + (i % 3), c = Math.floor(i / 3); set(a, c, (b >>> i) & 1); set(c, a, (b >>> i) & 1); } }
  const code = woven(bytes, v); let i = 0;
  for (let right = n - 1; right >= 1; right -= 2) { if (right === 6) right = 5; for (let k = 0; k < n; k++) for (let j = 0; j < 2; j++) { const x = right - j, y = ((right + 1) & 2) === 0 ? n - 1 - k : k; if (!fixed[y][x] && i < code.length * 8) { q[y][x] = !!((code[i >>> 3] >>> (7 - (i & 7))) & 1); i++; } } }
  const flip = (m) => { for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!fixed[y][x] && MASKS[m](x, y) === 0) q[y][x] = !q[y][x]; };
  if (mask < 0) { let best = Infinity; for (let m = 0; m < 8; m++) { flip(m); format(m); const b = badness(q); if (b < best) { best = b; mask = m; } flip(m); } }
  flip(mask); format(mask); return q;
}
/// The code as the path of an SVG, one unit a square.
export const qrPath = (q) => q.map((r, y) => r.map((d, x) => (d ? `M${x} ${y}h1v1h-1z` : '')).join('')).join('');
