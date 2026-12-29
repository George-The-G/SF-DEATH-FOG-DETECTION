/* The small drawings of the Board tab: what a board does, solid, and what it did before the change, dashed. Each takes the two numbers and a size in CSS pixels and gives an SVG. White lines only. The numbers come from the ride (skater/turning.js, rides.js); nothing is worked out here but where a line goes. */
const DEG = Math.PI / 180, n = (v) => String(Math.round(v * 10) / 10);
const svg = (w, h, body) => `<svg class="df-draw" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true">${body}</svg>`;
const line = (d, cls = '') => `<path${cls ? ` class="${cls}"` : ''} d="${d}"/>`;

/** From above: both start at the same place and turn round to the right. now, was: radius in m, Infinity when it slides out, null when there is nothing to compare with. bar: with a length to go by. */
export function turnDrawing(now, was, w, h, bar = false) {
  const top = 6, low = h - (bar ? 24 : 6), all = [now, was].filter((r) => r && Number.isFinite(r)), most = Math.max(1, ...all), k = Math.min((w - 20) / (2 * most), (low - top) / most), x = Math.max(8, (w - 2 * most * k) / 2);
  const arc = (r, cls) => { const q = r * k; return line(`M${n(x)} ${n(low)}A${n(q)} ${n(q)} 0 0 1 ${n(x + 2 * q)} ${n(low)}`, cls) + (cls ? '' : line(`M${n(x + 2 * q - 5)} ${n(low - 7)}l5 7 5 -7`)); };
  const out = Number.isFinite(now) ? '' : line(`M${n(x)} ${n(low)}Q${n(x)} ${n(low - 0.5 * (low - top))} ${n(x + 16)} ${top}`) + line(`M${n(x + 8)} ${top + 9}l8 -9 3 11`), m = [0.5, 1, 2, 5, 10, 20, 50].find((q) => q * k > 34) || 50;
  return svg(w, h, (was && Number.isFinite(was) ? arc(was, 'was') : '') + (now && Number.isFinite(now) ? arc(now) : now ? out : '') + (bar && all.length ? line(`M${n(x)} ${h - 13}v6h${n(m * k)}v-6`, 'thin') + `<text x="${n(x + m * k + 8)}" y="${h - 4}">${m} m</text>` : ''));
}
/** From behind, the deck tipped to one side: three times as steep as it is, or one couldn't tell two boards apart. now, was: degrees. */
export function leanDrawing(now, was, w, h) {
  const low = h - 6, r = h * 0.12, cx = w / 2, half = Math.min(w * 0.42, h * 0.85), y = low - 2 * r - h * 0.2, deck = (deg) => { const a = 3 * deg * DEG, x1 = Math.cos(a) * half, y1 = Math.sin(a) * half; return `M${n(cx - x1)} ${n(y - y1)}L${n(cx + x1)} ${n(y + y1)}`; };
  const wheel = (x) => `<circle cx="${n(x)}" cy="${n(low - r)}" r="${n(r)}"/>`, at = half * 0.62;
  return svg(w, h, line(`M4 ${low}H${w - 4}`, 'thin') + wheel(cx - at) + wheel(cx + at) + line(`M${n(cx - at + r)} ${n(low - r)}H${n(cx + at - r)}M${n(cx)} ${n(low - r)}V${n(y)}`, 'thin') + (was === null ? '' : line(deck(was), 'was')) + (now === null ? '' : line(deck(now))));
}
/** The mark a slide leaves from one speed down to another. now, was: m. */
export function slideDrawing(now, was, w, h) {
  const most = 40, y = h * 0.62, x = 6, k = (w - 26) / most, long = (m) => x + Math.min(most, m) * k;
  return svg(w, h, line(`M4 ${h - 6}H${w - 4}`, 'thin') + (was === null ? '' : line(`M${x} ${n(y - h * 0.32)}H${n(long(was))}m0 -5v10`, 'was')) + (now === null ? '' : line(`M${x} ${n(y - 3)}H${n(long(now))}M${x} ${n(y + 3)}H${n(long(now))}`) + line(`M${n(long(now) + 5)} ${n(y - 9)}v18`, 'fat')));
}
/** Faster and faster to the right: straight as long as the board is calm, then it swings. now, was: mph. */
export function wobbleDrawing(now, was, w, h) {
  const from = 20, to = 100, x = (v) => 6 + ((Math.min(to, v) - from) / (to - from)) * (w - 12), y = h * 0.45, end = w - 6; let d = '';
  if (now !== null) { const a = x(now), step = 1.5; d = `M6 ${n(y)}H${n(a)}`; for (let q = a; q < end; q += step) d += `L${n(q)} ${n(y + Math.sin((q - a) * 0.75) * Math.min(h * 0.32, (q - a) * 0.3))}`; }
  return svg(w, h, line(`M6 ${h - 6}H${n(end)}M6 ${h - 10}v4M${n((6 + end) / 2)} ${h - 10}v4M${n(end)} ${h - 10}v4`, 'thin') + (d ? line(d) : '') + (was === null ? '' : line(`M${n(x(was))} 3V${h - 9}`, 'was')));
}
