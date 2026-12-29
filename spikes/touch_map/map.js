/* Touch map: beta's skater (skater/player2.js) on a straight hill, driven by the real thumb reader (ui/thumb.js). The pad has the coordinates of a phone 390 px wide. */
import { createBody } from './game/skater/player2.js';
import { newThumb } from './game/ui/hand.js';

const G = 0.09, ny = 1 / Math.hypot(1, G), LINE = 590, BOT = 844, PW = 390, DEG = 180 / Math.PI;
const hill = { minute: 0, surface(x, z, a, b, o) { o.y = -G * x; o.nx = G * ny; o.ny = ny; o.nz = 0; o.wet = 0; o.onRoad = true; o.edge = 0; o.node = 0; return o; }, collide(x, z, r, o) { o.x = x; o.z = z; o.nx = o.nz = o.hits = 0; o.wedged = false; return o; }, nearestRoad: (x) => ({ x, z: 0, tx: 1, tz: 0, edge: 0 }) };
const mix = (a, b, q) => a + (b - a) * Math.min(1, Math.max(0, q)), $ = (id) => document.getElementById(id);
// x: px out from the middle, y: px on the phone, over ms
const go = (y, ...pts) => { const p = [[0, 0, 745], [350, 0, y], [600, 0, y], ...pts.map(([t, x, yy]) => [t, x, yy ?? y])]; return p; };
const DEMOS = [
  ['Glove down', 'Thumb a little up, then swipe out. The hand goes to the road and the angle stays where you stop.', go(690, [710, 95], [2300, 95], [2500, 0])],
  ['Trim', 'Small moves out and back change the angle a little at a time.', go(745, [700, 85], [1100, 85], [1400, 115], [1800, 115], [2200, 62], [2700, 62], [2900, 0])],
  ['Follow through', 'The thumb keeps going outward: his shoulders go with it and the board comes all the way round.', go(790, [700, 90], [1150, 90], [1600, 170], [2700, 170])],
  ['Catch it', 'Out toward a 180, then a little back before the board is square. He holds it as a check.', go(790, [700, 90], [1150, 90], [1500, 135], [1760, 112], [2500, 112], [2700, 0])],
  ['Fine tuning', 'Out and back in small moves with the hand on the road: the drift angle, and with it his line.', go(680, [710, 105], [1100, 105], [1500, 52], [1900, 108], [2300, 52], [2700, 108], [2900, 0])],
  ['Pendulum, glove down', 'On past sideways to about 130 degrees, still sliding, then home: he swings back to regular on the same hand.', go(670, [710, 90], [1100, 90], [1400, 152], [2000, 152], [2400, 50], [2700, 0], [3300, 0])],
  ['Pendulum, standing', 'The same standing up.', go(790, [710, 90], [1100, 90], [1400, 152], [2000, 152], [2400, 50], [2700, 0], [3300, 0])],
  ['Backwards on his hand', 'All the way out: he rolls backwards with the hand down, a little back leans him in harder, then home and he swings back to regular.', go(660, [710, 90], [1100, 90], [1500, 182], [2300, 182], [2450, 174], [3100, 174], [3500, 50], [3800, 0], [4600, 0])],
  ['Out into switch', 'Past sideways, then lift: he finishes the 180 and rides on backwards.', go(700, [710, 90], [1100, 90], [1400, 160], [1950, 160])],
  ['Glove to standing', 'Slide low, then draw the thumb down: he stands up without letting go of the slide.', go(680, [710, 95], [1300, 95], [1900, 95, 805], [2700, 95, 805], [2900, 0, 805])],
];
let body, thumb, neu = true, demo = 0, clock = 0, wait = 0, mine = null, trail = [], marks = [], last = 0, acc = 0, side = 1, was = null, turning = 0;
const start = () => { body = createBody(hill, 'skater'); body.setPreset('freeride'); body.place(0, 0, 0, 12.5); thumb = newThumb(); thumb.follow = neu; thumb.size(PW, BOT, LINE, 1); clock = 0; marks = []; trail = []; was = null; };
const along = (p, t) => { let i = p.findIndex((q) => q[0] >= t); if (i < 1) return i === 0 ? p[0].slice(1) : p.at(-1).slice(1); const [a, b] = [p[i - 1], p[i]], q = (t - a[0]) / (b[0] - a[0]); return [mix(a[1], b[1], q), mix(a[2], b[2], q)]; };

function tick() {
  clock += 1000 / 60; let at = null;
  if (mine) at = mine.up ? null : [mine.x, mine.y];
  else if (demo >= 0) { const p = DEMOS[demo][2], end = p.at(-1)[0]; if (clock <= end) { const [x, y] = along(p, clock); at = [PW / 2 + side * x, y]; } else if (clock > end + 1300) { side = -side; start(); return; } }
  if (at && !was) thumb.down(1, at[0], at[1], clock); else if (at) thumb.move(1, at[0], at[1], clock); else if (was) thumb.up(1, clock);
  was = at; if (at) trail.push([at[0], at[1], clock]); while (trail.length && clock - trail[0][2] > 700) trail.shift();
  thumb.feel(body.s.air > 0, body.s.on, body.sim.s.round || 0); const i = thumb.read(clock), it = thumb.intent(clock, body.s.speed); turning = it.turn || 0;
  body.step({ steer: i.steer, thr: i.thr, btn: i.btn, ...(was ? { intent: it } : {}) }, {});
  const b = body.sim.s; if (Math.abs(b.slide) > 0.25 && b.speed > 1) marks.push([b.x, b.z, b.psi]); if (marks.length > 500) marks.shift();
  if (mine && b.speed < 3.2 && !was) { if (++wait > 50) { wait = 0; start(); } } else wait = 0;
}

const V = $('view'), P = $('pad'), v = V.getContext('2d'), p = P.getContext('2d'); let w = 0, k = 1, vh = 0;
function size() { w = V.clientWidth; k = w / PW; vh = Math.round(Math.min(330, innerHeight * 0.46)); const d = Math.min(3, devicePixelRatio || 1); for (const [c, h] of [[V, vh], [P, Math.round((BOT - LINE + 26) * k)]]) { c.width = w * d; c.height = h * d; c.style.height = h + 'px'; c.getContext('2d').setTransform(d, 0, 0, d, 0, 0); } }
const text = (c, s, x, y, px = 15, fill = '#f4f2ec', al = 'left', wt = 600) => { c.font = `${wt} ${px}px "Barlow Semi Condensed",system-ui,sans-serif`; c.textAlign = al; c.fillStyle = fill; c.fillText(s, x, y); };

function drawView() {
  const b = body.sim.s, r = body.sim.bio.s, S = 62, cx = w / 2, cy = vh * 0.6; v.fillStyle = '#2b2f31'; v.fillRect(0, 0, w, vh);
  const c = Math.cos(b.h), n = Math.sin(b.h), to = (x, z) => { const dx = x - b.x, dz = z - b.z; return [cx + (dz * c - dx * n) * S, cy - (dx * c + dz * n) * S]; }; // his way is up the picture
  v.strokeStyle = 'rgba(244,242,236,.35)'; v.lineWidth = 5; for (let m = Math.floor(b.x / 3) * 3 - 6; m < b.x + 9; m += 3) for (const z of [-2.2, 2.2]) { v.beginPath(); v.moveTo(...to(m, z)); v.lineTo(...to(m + 1.4, z)); v.stroke(); }
  v.lineWidth = 2.5; v.strokeStyle = 'rgba(12,13,14,.6)'; for (const e of [-0.32, 0.32]) { v.beginPath(); let o = null; for (const q of marks) { const a = to(q[0] + Math.cos(q[2]) * e, q[1] + Math.sin(q[2]) * e); if (o && Math.hypot(a[0] - o[0], a[1] - o[1]) < 40) v.lineTo(...a); else v.moveTo(...a); o = a; } v.stroke(); }
  const rel = b.psi - b.h, up = body.s.fakie ? -1 : 1; v.save(); v.translate(cx, cy); v.rotate(rel);
  v.fillStyle = 'rgba(0,0,0,.3)'; v.beginPath(); v.roundRect(-14 + 4, -48 + 5, 28, 96, 14); v.fill(); v.fillStyle = '#d9a760'; v.beginPath(); v.roundRect(-14, -48, 28, 96, 14); v.fill(); v.fillStyle = '#17191a'; v.beginPath(); v.moveTo(-6, -34); v.lineTo(6, -34); v.lineTo(0, -44); v.fill(); // the arrow is the nose
  v.restore();
  const mx = Math.sin(r.thetaLat) * 58 , my = -Math.sin(r.thetaLon) * 50; v.save(); v.translate(cx + mx, cy + my); v.rotate(rel + r.psiUpper + (up < 0 ? Math.PI : 0)); // shoulders, along the board when he rides
  v.strokeStyle = '#f4f2ec'; v.lineCap = 'round'; v.lineWidth = 15; v.beginPath(); v.moveTo(0, -21); v.lineTo(0, 21); v.stroke(); v.fillStyle = '#17191a'; v.beginPath(); v.arc(0, 0, 9.5, 0, 7); v.fill(); v.restore();
  if (r.gloveLoad > 20) { const a = Math.sign(r.gloveSide) || 1, x = cx + a * 62, y = cy - 14; v.strokeStyle = '#f4f2ec'; v.lineWidth = 6; v.beginPath(); v.moveTo(cx + mx, cy + my); v.lineTo(x, y); v.stroke(); v.fillStyle = '#ff6a4d'; v.beginPath(); v.arc(x, y, 8, 0, 7); v.fill(); }
  const deg = Math.round(Math.max(b.round || 0, Math.abs(b.slide)) * DEG), out = turning * Math.sign(b.slide || 1), slides = Math.abs(b.slide) > 0.22 || b.round > 1.6;
  text(v, `${deg}°`, 16, 46, 42, '#f4f2ec', 'left', 700); text(v, `${Math.round(b.speed * 2.237)} mph`, 16, 70, 17, '#b9bcb8');
  text(v, !slides ? 'Rolling' : r.gloveLoad > 20 ? 'Glove down' : r.hCom > 0.8 ? 'Standing' : 'Squat', w - 16, 32, 19, slides && r.gloveLoad > 20 ? '#ff6a4d' : '#f4f2ec', 'right', 700);
  if (slides && neu) text(v, out > 0.25 ? 'Shoulders follow through' : out < -0.25 ? 'Shoulders hold against it' : 'Shoulders still', w - 16, 54, 16, '#b9bcb8', 'right');
}

function drawPad() {
  const X = (x) => x * k, Y = (y) => (y - LINE + 26) * k, vw = thumb.view, d = vw.deck, on = vw.sliding && d, s = on && d.x < d.ox ? -1 : 1, H = Y(BOT); p.fillStyle = '#1c1f21'; p.fillRect(0, 0, w, H + 40);
  const band = (a, b, f) => { p.fillStyle = f; p.fillRect(0, Y(a), w, Y(b) - Y(a)); };
  if (on) {
    const h = neu ? 710 : 668, low = 792; band(LINE, h, 'rgba(255,106,77,.34)'); band(h, low, 'rgba(244,242,236,.13)'); band(low, BOT, 'rgba(127,200,232,.32)');
    const lx = s > 0 ? 14 : w - 14, al = s > 0 ? 'left' : 'right'; text(p, 'Glove down', lx, Y(LINE) + 26, 17, '#ffd9d0', al); text(p, 'Squat', lx, Y(h) + 24, 17, '#f4f2ec', al); text(p, 'Stand up', lx, Y(low) + 24, 17, '#d5effa', al);
    p.setLineDash([5, 6]); p.strokeStyle = 'rgba(244,242,236,.7)'; p.lineWidth = 2; p.beginPath(); p.moveTo(X(d.ox + s * 24), Y(LINE) + 38); p.lineTo(X(d.ox + s * 24), H); p.stroke(); p.setLineDash([]);
    text(p, 'grips', X(d.ox + s * 24) - s * 6, H - 12, 14, '#f4f2ec', s > 0 ? 'right' : 'left');
    if (neu) { const y = Y(d.y), x = X(d.x), ar = (q, t) => { const e = x + q * 66 * k; p.strokeStyle = '#f4f2ec'; p.lineWidth = 3; p.beginPath(); p.moveTo(x + q * 26, y); p.lineTo(e, y); p.moveTo(e - q * 8, y - 7); p.lineTo(e, y); p.lineTo(e - q * 8, y + 7); p.stroke(); text(p, t, x + q * 27, y - 15, 15, '#f4f2ec', q > 0 ? 'left' : 'right'); }; ar(s, 'turn on'); ar(-s, 'hold'); }
  } else {
    const g = p.createLinearGradient(0, Y(LINE), 0, H); g.addColorStop(0, 'rgba(244,242,236,.24)'); g.addColorStop(0.7, 'rgba(244,242,236,.06)'); g.addColorStop(1, 'rgba(127,200,232,.26)'); p.fillStyle = g; p.fillRect(0, Y(LINE), w, H);
    text(p, 'Tuck', w / 2, Y(LINE) + 24, 17, '#f4f2ec', 'center'); text(p, 'Stand tall', w / 2, H - 14, 17, '#d5effa', 'center'); text(p, 'Swipe out to slide', 14, Y(728), 16); text(p, 'Swipe out to slide', w - 14, Y(728), 16, '#f4f2ec', 'right');
  }
  p.strokeStyle = '#f4f2ec'; p.lineWidth = 3; p.beginPath(); p.moveTo(0, Y(LINE) + 1); p.lineTo(w, Y(LINE) + 1); p.stroke();
  p.lineCap = 'round'; for (let i = 1; i < trail.length; i++) { p.strokeStyle = `rgba(244,242,236,${0.75 * (1 - (clock - trail[i][2]) / 700)})`; p.lineWidth = 7; p.beginPath(); p.moveTo(X(trail[i - 1][0]), Y(trail[i - 1][1])); p.lineTo(X(trail[i][0]), Y(trail[i][1])); p.stroke(); }
  if (was) { p.fillStyle = '#f4f2ec'; p.beginPath(); p.arc(X(was[0]), Y(was[1]), 17, 0, 7); p.fill(); }
}
function frame(t) { acc = Math.min(100, acc + t - last); last = t; while (acc > 1000 / 60) { acc -= 1000 / 60; tick(); } if (V.clientWidth !== w) size(); drawView(); drawPad(); requestAnimationFrame(frame); }

function say() {
  $('say').textContent = demo >= 0 ? DEMOS[demo][1] + (neu ? '' : ' With today\u2019s controls the same thumb does this.') : 'Your thumb. He starts again when he has nearly stopped.';
  $('demos').replaceChildren(...DEMOS.map(([n], i) => btn(n, demo === i, () => { demo = i; mine = null; side = 1; start(); say(); })));
  $('who').replaceChildren(btn('New idea', neu, () => pick(true)), btn('Today', !neu, () => pick(false)));
}
const pick = (x) => { neu = x; start(); say(); };
const btn = (n, on, f) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = n; b.setAttribute('aria-pressed', on); b.onclick = f; return b; };
const pt = (e) => { const r = P.getBoundingClientRect(); return { x: (e.clientX - r.left) / k, y: Math.min(BOT, (e.clientY - r.top) / k + LINE - 26) }; };
P.addEventListener('pointerdown', (e) => { e.preventDefault(); P.setPointerCapture(e.pointerId); if (!mine) { demo = -1; start(); say(); } mine = { ...pt(e), id: e.pointerId, up: false }; });
P.addEventListener('pointermove', (e) => { if (mine && !mine.up && mine.id === e.pointerId) Object.assign(mine, pt(e)); });
for (const n of ['pointerup', 'pointercancel']) P.addEventListener(n, (e) => { if (mine && mine.id === e.pointerId) mine.up = true; });
P.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
start(); say(); size(); requestAnimationFrame((t) => { last = t; frame(t); }); window.__map = { get deg() { const s = body.sim.s; return Math.max(s.round || 0, Math.abs(s.slide)) * DEG; }, get fakie() { return body.sim.s.fakie; }, get glove() { return body.sim.bio.s.gloveLoad; } };
