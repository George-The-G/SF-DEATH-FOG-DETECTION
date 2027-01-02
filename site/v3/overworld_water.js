/* The water of the USGS "Hydro" pictures without the names that are printed on them. The dark map draws only its shape, so a name would stand there as dark lettering cut into the land.
   Names are dark blue letters with a pale rim; both go, and what was under them is taken from the nearest pixel that is no lettering. No DOM. */
const WATER = 1, LAND = 2;

/** px: RGBA bytes of a picture w wide. Changes its alpha in place: 0 where there is land, as it was where there is water. -> whether anything was changed. */
export function unletter(px, w) {
  const n = px.length / 4, is = new Uint8Array(n), next = []; let odd = 0;
  for (let i = 0, o = 0; i < n; i++, o += 4) {
    if (!px[o + 3]) { is[i] = LAND; continue; } const r = px[o], g = px[o + 1], b = px[o + 2];
    if ((r > 196 && r < 209 && g > 224 && g < 234 && b > 248) || (b > 232 && r < 196 && b - r > 60)) is[i] = WATER; else odd++; // a lake or the sea, or the line of a stream; a softened edge between the two as well
  }
  if (!odd) return false;
  for (let i = 0; i < n; i++) if (is[i] && ((i % w && !is[i - 1]) || (i % w < w - 1 && !is[i + 1]) || (i >= w && !is[i - w]) || (i + w < n && !is[i + w]))) next.push(i);
  for (let k = 0; k < next.length; k++) { // from the edges of the lettering inwards
    const i = next[k], x = i % w, to = (j) => { if (!is[j]) { is[j] = is[i]; px[j * 4 + 3] = is[i] === WATER ? 255 : 0; next.push(j); } };
    if (x) to(i - 1); if (x < w - 1) to(i + 1); if (i >= w) to(i - w); if (i + w < n) to(i + w);
  }
  return true;
}
