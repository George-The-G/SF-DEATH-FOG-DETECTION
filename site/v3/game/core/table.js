/* Rows of numbers made small, for what is recorded all the time (core/reel.js). A column that never changes is one number; whole numbers and finely spread ones
   are kept in 16 bits, never further than FINE / 2 from what they were; the rest stays as it is. NaN, "not there", comes back as NaN. No DOM. */
const FINE = 0.002, MOST = 65534, NONE = 65535; // the coarsest step that is still not seen: 2 mm, or a tenth of a degree; NONE stands for NaN

/// rows: a Float32Array of n rows of w numbers. Gives plain data that can be stored.
export function packTable(rows, n, w) {
  const lo = new Float64Array(w), step = new Float64Array(w), how = new Uint8Array(w); let fine = 0, plain = 0; // how: 0 one number, 1 16 bits, 2 as it is
  for (let c = 0; c < w; c++) {
    let min = Infinity, max = -Infinity, whole = true, gaps = 0;
    for (let i = c, k = 0; k < n; k++, i += w) { const v = rows[i]; if (v !== v) { gaps++; continue; } if (v < min) min = v; if (v > max) max = v; if (whole && v !== Math.trunc(v)) whole = false; }
    if (gaps === n) { lo[c] = NaN; continue; } lo[c] = min; if (min === max && !gaps) continue;
    const s = whole ? 1 : (max - min) / MOST || 1; if ((whole && max - min <= MOST) || (!whole && s <= FINE)) { how[c] = 1; step[c] = s; fine++; } else { how[c] = 2; plain++; }
  }
  const small = new Uint16Array(fine * n), full = new Float32Array(plain * n); let a = 0, b = 0;
  for (let c = 0; c < w; c++) {
    if (how[c] === 1) for (let i = c, k = 0; k < n; k++, i += w) { const v = rows[i]; small[a++] = v !== v ? NONE : Math.round((v - lo[c]) / step[c]); }
    else if (how[c] === 2) for (let i = c, k = 0; k < n; k++, i += w) full[b++] = rows[i];
  }
  return { n, w, lo, step, how, small, full };
}

/// Puts the rows back, into `out` from place `at` on.
export function openTable({ n, w, lo, step, how, small, full }, out = new Float32Array(n * w), at = 0) {
  let a = 0, b = 0;
  for (let c = 0; c < w; c++) for (let i = at + c, k = 0; k < n; k++, i += w) { if (how[c] === 0) out[i] = lo[c]; else if (how[c] === 1) { const v = small[a++]; out[i] = v === NONE ? NaN : lo[c] + v * step[c]; } else out[i] = full[b++]; }
  return out;
}
