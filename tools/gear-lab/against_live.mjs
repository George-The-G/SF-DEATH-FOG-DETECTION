/* The bench beside the live game: the same boards, the same rider, the same rides. Guide: README.md beside this file, "Beside the live game".
     node tools/gear-test/gear.mjs run --only deck.wb,truck.angle,wheels,weight --full --save live.json    what the live game does (every run of gear.mjs also saves its three start boards under `bases`)
     node tools/gear-lab/against_live.mjs boards live.json                the three start boards: the bench at the live game's deck lean and speed, the most each turns, where each starts to shake (5 minutes)
     node tools/gear-lab/against_live.mjs settings live.json [--only wheels.duro,deck.wb]   each setting in that file turned over its usual range on the race board, in both (half a minute a line)
   Reads the saved numbers only; nothing of the live game is run or changed here.
   --lb 200, --share 0.6, --high 0.9 as in board_lab.mjs (settings: the weight is the file's). */
import { readFileSync } from 'node:fs';
import { boardOf, turn, limit } from './board.mjs';
import { wobbleOf, onset, grows } from './wobble.mjs';
import { summary } from './summary.mjs';
import { wheelSpecOf } from './board.mjs';
import { freshBuild } from '../../site/v3/game/skater/workshop.js';
const args = process.argv.slice(2), cmd = args.shift(), only = (() => { const i = args.indexOf('--only'); return i < 0 ? null : args.splice(i, 2)[1].split(','); })(), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args.splice(i, 2)[1]; }, lb = +opt('lb', 200), share = +opt('share', 0.6), high = +opt('high', 0.9);
const DEG = Math.PI / 180, MPH = 2.23694, G = 9.81, f = (v, n = 2, w = 0) => (v == null || !Number.isFinite(v) ? '-' : v.toFixed(n)).padStart(w), one = (v) => (Array.isArray(v) ? v.reduce((a, x) => a + x, 0) / v.length : v);
if (!['boards', 'settings'].includes(cmd) || !args[0]) { console.error('against_live.mjs boards|settings <file saved by tools/gear-test/gear.mjs run --save>'); process.exit(2); }
const saved = JSON.parse(readFileSync(args[0], 'utf8')), live = saved.bases, NAMES = { none: 'race board', single: 'single kick', double: 'double kick' };
/** The speed the game's board has when its radius is read: it slows in the held turn. Files saved before 2026-12-29 19:00 UTC don't have it. */
const held = (L, name) => { const v = one(L[`${name}SpeedMs`]); if (!Number.isFinite(v)) { console.error('This file has no speeds of the held turns: save it again with today\'s tools/gear-test/gear.mjs.'); process.exit(2); } return v; };
/** The deck lean at which the bench turns with `g` at V: null when it never does. */
const leanFor = (b, V, g, most) => { if (most.g < g) return null; let lo = 0, hi = most.lean; for (let k = 0; k < 12; k++) { const m = (lo + hi) / 2; if (turn(b, { lean: m, V }).g < g) lo = m; else hi = m; } return hi; };

if (cmd === 'boards') for (const k of Object.keys(NAMES)) { const L = live?.[k]; if (!L) continue; const b = boardOf(freshBuild(k), { lb, share, high });
  console.log(`\n${NAMES[k]}, ${lb} lb`);
  console.log('  a lean held: begun at, mph   read at, mph   deck lean   live game: radius m      g   |   bench at that lean and speed: radius m      g   |   lean the bench needs for the live game\'s g');
  for (const [name, mph] of [['slow', 9], ['mid', 18], ['fast', 31]]) { const V = held(L, name), lean = one(L[`${name}LeanDeg`]), R = one(L[`${name}RadiusM`]), g = V * V / R / G, t = turn(b, { lean: lean * DEG, V }), most = limit(b, V), need = leanFor(b, V, g, most);
    console.log(`  ${''.padEnd(13)}${f(mph, 0, 12)} ${f(V * MPH, 1, 14)} ${f(lean, 2, 11)} ${f(R, 2, 20)} ${f(g, 2, 6)}   | ${t.spins || !t.holds ? `  no steady turn: it holds ${f(most.g, 2)} g at ${f(most.lean / DEG, 1)} deg` : `${f(t.radius, 2, 38)} ${f(t.g, 2, 6)}  (${f((t.radius / R - 1) * 100, 0)} % wider)`}   | ${need == null ? `  none: the bench holds ${f(most.g, 2)} g at most` : f(need / DEG, 2, 8)}`); }
  const gs = [].concat(L.gripG ?? []), Vs = [9, 13, 17];
  console.log(`  the most it turns: live game ${f(Math.min(...gs), 2)} to ${f(Math.max(...gs), 2)} g (the highest in 2.5 s of full lean begun at 9 to 17 m/s, until it slips past 12.6 degrees; it slows meanwhile, so it holds that for about a second). Bench, last steady turn: ${Vs.map((V) => { const m = limit(b, V); return `${f(m.g, 2)} g at ${V} m/s (${m.by === 'spin' ? 'rear lets go' : m.by})`; }).join(', ')}.`);
  const p = wobbleOf(b), o = onset(p), o2 = onset(p, { per: Math.LN2 }), sp = (x) => (x ? (x.from ? 'from the start' : `${f(x.V * MPH, 0)} mph`) : 'not up to 90 mph');
  console.log(`  a shake grows by itself: live game from ${f(one(L.wobbleMph), 0)} mph${one(L.wobbleMph) >= 100 ? ' (not below 100)' : ''}. Bench, under a passenger: from ${sp(o)}, doubling within a swing from ${sp(o2)}.`);
  console.log(`  a slide slows him: live game ${f(one([].concat(L.slowG ?? []).filter(Number.isFinite)), 2)} g down a 6 % hill, where the air brakes about as much as the hill pushes (so about that from the road), slide angle held ${f(one([].concat(L.holdDeg ?? []).filter(Number.isFinite)), 0)} degrees, 9 to 19 m/s. Bench: board_time_lab.mjs slide ${k} --deg ${f(one([].concat(L.holdDeg ?? []).filter(Number.isFinite)), 0)}.`);
}

if (cmd === 'settings') {
  /* The same levels the gear test rode, built by its own list of settings, on the race board. Turn for a lean: the radius one degree of deck lean gives. The live game's is its radius times its deck lean in the half-lean turn begun at 18 mph (about two degrees, taken as in proportion), the bench's is at one degree and the speed the game's board has by then. Sideways g would mix in how much each board slows (at the live game's lean the race board is close to where its rear lets go, and there a radius says little). */
  const { settings, baseOf } = await import('../../site/v3/game/open/settings.js'), clean = (v) => one([].concat(v ?? []).filter(Number.isFinite));
  console.log('Race board. Live game | bench. turn: the radius one degree of deck lean gives, m, in the turn begun at 18 mph (game: its radius times its deck lean; bench: at one degree and the speed the game\'s board has when its radius is read, about 15.5 mph). Smaller turns tighter. most: hardest turn held, g (live: full lean at 9 to 17 m/s; bench: last steady turn at 13 m/s). slide: what a slide slows him, g (live, on a 6 % hill) | one wheel\'s side force over its load at 40 to 60 degrees, 10 m/s (bench). limit: one wheel\'s most side force over its load (bench only). shake: grows by itself from, mph (live: the game\'s rider; bench: a passenger), and how fast at 15 m/s, 1/s (bench only).');
  console.log(`${''.padEnd(30)}turn            most           slide          limit   shake from     grows`);
  for (const s of settings()) { const S = saved.settings?.[s.key]; if (!S || (only && !only.includes(s.key))) continue; const way = s.ways.find((w) => w.way === '' || w.way === 'both'), L = S.ways[way.way]?.none; if (!L) continue;
    console.log(`${s.name}${s.unit ? `, ${s.unit}` : ''}`);
    for (const [i, q] of way.at.entries()) { if (!q.usual) continue; const m = (L.find((x) => x.v === q.v) ?? L[i]).m, setup = q.setup(baseOf('none')), b = boardOf(setup.build, { lb: setup.lb, share, high }), p = wobbleOf(b), o = onset(p), w = summary(wheelSpecOf(setup.build.wheels), { load: b.kg * G / 4 }), lean = clean(m.midLeanDeg), V = held(m, 'mid');
      console.log(`  ${String(q.name ?? `${q.by && q.v > 0 ? '+' : ''}${q.v}`).padEnd(26)}${f(clean(m.midRadiusM) * lean, 1, 7)} |${f(turn(b, { lean: DEG, V }).radius, 1, 6)} ${f(clean(m.gripG), 2, 7)} |${f(limit(b, 13).g, 2, 5)} ${f(clean(m.slowG), 2, 7)} |${f(w.slide, 2, 5)} ${f(w.peak, 2, 7)}${w.solved ? ' ' : '*'} ${f(clean(m.wobbleMph), 0, 6)} |${f(o ? o.V * MPH : null, 0, 4)} ${f(grows(p, 15), 2, 8)}`); } }
  console.log('* this wheel\'s shape was not solved in 3D: its strips stand on springs of their own.');
}
