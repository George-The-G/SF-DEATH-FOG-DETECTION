/* The chosen road on the Overworld map. A stem rises from its place and opens into a line, the name stands on the line, the road draws its own shape above and the drop
   and length hang below. As the map flies in, the little shape grows into the road itself and the name moves to the head of the map, where it stays as the title. */
const STEM = 52, NAME = 32, FIGS = 28, TALL = 82, WIDE = 176, LEAST = 36; // from the place to the line; room for the name above it and the figures below; the road's shape
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), mix = (a, b, t) => a + (b - a) * t;
export const ease = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : 1 - (1 - t) ** 3);
const part = (k, a, b) => ease((k - a) / (b - a));
/** 0 while the road is a speck on the map (on screen `span` px across), 1 once it shows as a road. The map starts to tip into 3D when it is about this big. */
export const grown = (span) => { const t = clamp((span - 30) / 50, 0, 1); return t * t * (3 - 2 * t); };

/** Where the parts stand. pin: the place; w: of the map; top, bottom: what of its height is free; wide: of the widest line of text; shape: whether there is a road to draw; side: where it stood before.
    -> { side: 'up' | 'down', cx, half, rule: y of the line, road: the box for its shape or null, text: the box of the lettering, box: of lettering and shape } */
export function layout({ pin, w, top, bottom, wide, shape = true, side = null }) {
  const half = Math.min(w / 2 - 8, Math.max(96, wide / 2 + 4)), cx = clamp(pin.x, half + 8, w - half - 8);
  const room = { up: pin.y - STEM - NAME - top - 4, down: bottom - (pin.y + STEM + FIGS) - 4 };
  const fits = (s) => (s === 'up' ? pin.y - STEM - NAME >= top && pin.y - STEM + FIGS <= bottom : pin.y + STEM - NAME >= top && pin.y + STEM + FIGS <= bottom);
  const best = side && fits(side) && (!shape || room[side] >= LEAST) ? side : fits('up') && (room.up >= TALL || room.up >= room.down || !fits('down')) ? 'up' : fits('down') ? 'down' : 'up';
  const rule = best === 'up' ? pin.y - STEM : pin.y + STEM, high = Math.min(TALL, room[best]);
  const road = shape && high >= LEAST ? { x: cx - Math.min(WIDE, 2 * half) / 2, y: best === 'up' ? rule - NAME - 4 - high : rule + FIGS, w: Math.min(WIDE, 2 * half), h: high } : null;
  return { side: best, cx, half, rule, road, text: { x0: cx - half, x1: cx + half, y0: rule - NAME, y1: rule + FIGS }, box: { x0: cx - half, x1: cx + half, y0: Math.min(rule - NAME, road?.y ?? Infinity), y1: Math.max(rule + FIGS, road ? road.y + road.h : 0) } };
}
/** The road's shape, fitted into its box and then drawn towards where the road really is: m = 0 the small drawing, 1 the road. from: [[x, y], ..] in any even scale, real: the same points on the screen. */
export function shapeOf(from, box, real, m) {
  const xs = from.map((p) => p[0]), ys = from.map((p) => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), k = Math.min(box.w / Math.max(1e-9, x1 - x0), box.h / Math.max(1e-9, y1 - y0));
  return from.map(([x, y], i) => [mix(box.x + box.w / 2 + (x - (x0 + x1) / 2) * k, real[i][0], m), mix(box.y + box.h / 2 + (y - (y0 + y1) / 2) * k, real[i][1], m)]);
}

const CYAN = '#5ef2ff', GOLD = '#f2c230', NIGHT = 'rgba(9, 15, 30, ';
export const NAME_FONT = '600 22px "Barlow Semi Condensed", "Arial Narrow", system-ui, sans-serif', FIG_FONT = '600 15px "Barlow Semi Condensed", "Arial Narrow", system-ui, sans-serif';
/** A round place: its colour in a dark rim. */
export function dot(ctx, x, y, color, r = 5) {
  ctx.beginPath(); ctx.arc(x, y, r + 2, 0, 2 * Math.PI); ctx.fillStyle = `${NIGHT}.85)`; ctx.fill();
  ctx.beginPath(); ctx.arc(x, y, r, 0, 2 * Math.PI); ctx.fillStyle = color; ctx.fill();
}
/** A path drawn as far as share q of its length. -> where it got to. */
function trace(ctx, pts, q, width, style) {
  let all = 0; for (let i = 1; i < pts.length; i++) all += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  let left = all * q, at = pts[0]; ctx.beginPath(); ctx.moveTo(...at);
  for (let i = 1; i < pts.length && left > 0; i++) { const a = pts[i - 1], b = pts[i], d = Math.hypot(b[0] - a[0], b[1] - a[1]), k = Math.min(1, left / d || 0); at = [mix(a[0], b[0], k), mix(a[1], b[1], k)]; ctx.lineTo(...at); left -= d; }
  ctx.lineWidth = width; ctx.strokeStyle = style; ctx.stroke(); return at;
}
const line = (ctx, a, b) => { trace(ctx, [a, b], 1, 4.5, `${NIGHT}.75)`); trace(ctx, [a, b], 1, 2, '#fff'); };
function text(ctx, s, x, y, font, color, align = 'center') {
  ctx.font = font; ctx.textAlign = align; ctx.textBaseline = 'alphabetic'; ctx.shadowColor = `${NIGHT}.95)`; ctx.shadowBlur = 8; ctx.fillStyle = color; ctx.fillText(s, x, y); ctx.fillText(s, x, y); ctx.shadowBlur = 0;
}
/** The dusk behind, so that the lettering reads over anything, with no box. a: how strong. */
export function dusk(ctx, at, a) {
  if (a <= 0) return; const x = at.cx, y = (at.box.y0 + at.box.y1) / 2, r = Math.max(at.half, (at.box.y1 - at.box.y0) / 2) * 1.5;
  const g = ctx.createRadialGradient(x, y, 8, x, y, r); g.addColorStop(0, `${NIGHT}${0.82 * a})`); g.addColorStop(0.6, `${NIGHT}${0.55 * a})`); g.addColorStop(1, `${NIGHT}0)`); ctx.fillStyle = g; ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
}
/** The stem, the line, the name and the figures. k: how far it has come up (0..1); m: how far it has become the title of the road, without stem and sight. */
export function callout(ctx, { at, pin, name, figs, k, m }) {
  const { cx, half, rule } = at; ctx.save(); ctx.lineCap = ctx.lineJoin = 'round';
  if (pin && m < 1) {
    ctx.globalAlpha = 1 - m; const up = at.side === 'up', x = clamp(pin.x, cx - half + 6, cx + half - 6), from = pin.y + (up ? -12 : 12), q = part(k, 0, 0.35);
    line(ctx, [pin.x, from], [mix(pin.x, x, q), mix(from, rule, q)]);
    const s = part(k, 0, 0.45); ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.shadowColor = `${NIGHT}.95)`; ctx.shadowBlur = 6;
    for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.arc(pin.x, pin.y, 12 + 10 * (1 - s), i * Math.PI / 2 - 0.55, i * Math.PI / 2 + 0.55); ctx.stroke(); }
    ctx.shadowBlur = 0; dot(ctx, pin.x, pin.y, pin.color, 6); ctx.globalAlpha = 1;
  }
  const o = part(k, 0.3, 0.65); if (o > 0) line(ctx, [cx - (half - 4) * o, rule], [cx + (half - 4) * o, rule]);
  const n = part(k, 0.45, 0.9); // the name comes up out of the line
  if (n > 0) { ctx.save(); ctx.beginPath(); ctx.rect(cx - half - 12, rule - NAME - 8, 2 * half + 24, NAME + 5); ctx.clip(); ctx.globalAlpha = n; text(ctx, name, cx, rule - 9 + 22 * (1 - n), NAME_FONT, '#fff'); ctx.restore(); }
  ctx.globalAlpha = part(k, 0.6, 1);
  if (figs.length > 1) { text(ctx, figs[0], cx - 9, rule + 20, FIG_FONT, CYAN, 'right'); text(ctx, figs[1], cx + 9, rule + 20, FIG_FONT, 'rgba(255, 255, 255, .84)', 'left'); } else text(ctx, figs[0], cx, rule + 20, FIG_FONT, CYAN);
  ctx.restore();
}
/** The road drawing itself from the top to the bottom. pts: its shape on the screen; k as above; m: how far it has become the road, which the map draws too. */
export function drawing(ctx, pts, k, m) {
  const q = part(k, 0.4, 1); if (q <= 0 || pts.length < 2) return; ctx.save(); ctx.lineCap = ctx.lineJoin = 'round';
  trace(ctx, pts, q, mix(5.5, 7, m), `${NIGHT}.8)`); ctx.shadowColor = 'rgba(94, 242, 255, .55)'; ctx.shadowBlur = 16 * (1 - m); const end = trace(ctx, pts, q, mix(2.75, 4.5, m), CYAN); ctx.shadowBlur = 0;
  dot(ctx, ...pts[0], '#fff', 3.5); dot(ctx, ...end, q < 1 ? '#fff' : GOLD, 3.5); ctx.restore();
}
