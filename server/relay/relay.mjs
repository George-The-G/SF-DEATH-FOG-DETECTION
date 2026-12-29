/* The multiplayer server: serves the game page and relays players on one port. Setup and options: README.md.
   node relay.mjs [--port 8787] [--host 127.0.0.1] [--density 0..3] [--players 60] [--tod 1290] [--no-check] [--max-memory MB] */
import { createServer } from 'node:http';
import { readFile, stat, realpath } from 'node:fs/promises';
import { gzip } from 'node:zlib';
import { promisify } from 'node:util';
import { extname, sep, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';
import { WebSocketServer } from 'ws';
import { createRoom } from './room.mjs';
import { createChecker } from './validate.mjs';
import { loadCity, levels, cityIds, SITE } from './world.mjs';
import { LEVEL_ROOM } from './city.mjs';
import { MAX_MESSAGE } from '../../site/v3/game/net/protocol.js';

const ROOT = await realpath(fileURLToPath(SITE)), zip = promisify(gzip);
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.glb': 'model/gltf-binary' };
const HELLO_MS = 5000, ROUND_MS = 50, MAX_PENDING = 32; // time to say hello, the regular round, and connections that have not said it yet

// @sec: files: the public site folder and nothing else
const kept = new Map(); // one copy of each file as sent, shared by all downloads and thrown away when the file changes
async function file(req, res, status) {
  const done = (code, head = {}, body = '') => { res.writeHead(code, { 'X-Content-Type-Options': 'nosniff', ...head }); res.end(req.method === 'HEAD' ? '' : body); };
  if (req.method !== 'GET' && req.method !== 'HEAD') return done(405);
  let path; try { path = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { return done(400); }
  if (path === '/') return done(302, { Location: '/game.html?online=1' });
  if (path === '/status') return done(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, JSON.stringify(status()));
  if (path.includes('\0') || path.split(/[\\/]/).some((p) => p.startsWith('.'))) return done(404);
  try {
    const full = await realpath(join(ROOT, path)); if (!full.startsWith(ROOT.endsWith(sep) ? ROOT : ROOT + sep)) return done(404);
    const st = await stat(full); if (!st.isFile()) return done(404);
    const tag = `"${st.size.toString(36)}-${Math.floor(st.mtimeMs).toString(36)}"`, ext = extname(full).toLowerCase(), head = { 'Content-Type': TYPES[ext] || 'application/octet-stream', ETag: tag, 'Cache-Control': 'no-cache', Vary: 'Accept-Encoding' };
    if (req.headers['if-none-match'] === tag) return done(304, head);
    const gz = /\bgzip\b/.test(req.headers['accept-encoding'] || '') && !['.png', '.jpg', '.webp'].includes(ext), key = (gz ? 'gz:' : '') + full;
    let c = kept.get(key); if (!c || c.tag !== tag) { c = { tag, body: gz ? readFile(full).then((b) => zip(b, { level: 6 })) : readFile(full) }; kept.set(key, c); c.body.catch(() => kept.delete(key)); }
    return done(200, gz ? { ...head, 'Content-Encoding': 'gzip' } : head, await c.body);
  } catch { return res.headersSent ? res.end() : done(404); }
}

// @sec: the server
/// Start it. Returns { port, room, close() }. options as on the command line; town uses the small test map.
export async function startRelay({ port = 8787, host = '127.0.0.1', density = 1, players = 60, tod = 1290, check = true, town = false, limit = {}, seed, allLevels = false, maxMemory = 0, log = console.log, quit = () => process.exit(1) } = {}) {
  const city = await loadCity({ town }), checker = check ? createChecker({ town }) : null, now = () => performance.now();
  const room = createRoom({ city, now, density, todStartMin: tod, checker, seed, limit: { players, ...limit }, log }), known = town ? [] : await levels(allLevels);
  /* a session for each level somebody is on (/relay?level=<id>) and for the measured city (/relay?city=<id>), made when the first one asks for it */
  const others = new Map(), roomOf = (q) => { const level = q.get('level') || '', city = level ? '' : q.get('city') || '', id = level ? `level:${level}` : `city:${city}`; if (!level && !city) return room; if (level ? !known.includes(level) : town || !cityIds().includes(city)) return null; const how = level ? LEVEL_ROOM : { todStartMin: tod }; let r = others.get(id); if (!r) others.set(id, r = loadCity({ level, city, walls: false }).then((c) => createRoom({ city: c, now, density, checker: checker && { get waiting() { return checker.waiting; }, check: (job) => checker.check({ ...job, level, city }) }, seed, ...how, limit: { players, ...how.limit, ...limit }, log })).then((o) => (r.room = o))); return r; };
  const http = createServer((q, s) => { file(q, s, () => ({ ...room.status(), memoryMB: Math.round(process.memoryUsage().rss / 1e6), upHours: +(process.uptime() / 3600).toFixed(2) })).catch(() => { s.destroy(); }); });
  const wss = new WebSocketServer({ server: http, path: '/relay', maxPayload: MAX_MESSAGE, perMessageDeflate: false }); let pending = 0;
  wss.on('connection', async (ws, req) => {
    if (pending >= MAX_PENDING) { ws.terminate(); return; } pending++;
    let me = null, waiting = true, room = null; const settle = () => { if (waiting) { waiting = false; pending--; clearTimeout(timer); } }, timer = setTimeout(() => ws.terminate(), HELLO_MS);
    ws.on('error', () => ws.terminate()); ws.on('close', () => { settle(); if (room) room.drop(me); });
    const early = [], keep = (m, b) => { if (early.push([m, b]) > 9) ws.terminate(); }; ws.on('message', keep); // a level somebody asks for first takes a moment to load
    const r = await Promise.resolve(roomOf(new URL(req.url, 'http://x').searchParams)).catch((e) => { log(`not opened: ${e.message}`); return null; }); if (!r || ws.readyState !== ws.OPEN) { ws.terminate(); return; } room = r;
    const conn = { send(m) { if (ws.readyState === ws.OPEN) ws.send(m); }, waiting: () => ws.bufferedAmount, close() { ws.close(); setTimeout(() => ws.terminate(), 1000).unref(); } };
    const hear = (m, binary) => {
      try { me = room.message(conn, me, binary ? new Uint8Array(m) : m.toString()); if (me) settle(); } catch (e) { log(`dropped a connection: ${e.message}`); ws.terminate(); }
    };
    ws.off('message', keep); ws.on('message', hear); for (const [m, b] of early) hear(m, b);
  });
  await new Promise((ok, no) => { http.once('error', no); http.listen(port, host, ok); });
  const round = setInterval(() => { for (const r of [room, ...[...others.values()].map((o) => o.room)]) try { r?.tick(); } catch (e) { log(`round failed: ${e.stack}`); } }, ROUND_MS);
  // stop rather than take memory from whatever else runs here: Raspberry Pi OS ships with systemd's own memory limits switched off
  const guard = maxMemory ? setInterval(() => { const mb = process.memoryUsage().rss / 1e6; if (mb > maxMemory) { log(`using ${Math.round(mb)} MB, over the limit of ${maxMemory}: stopping`); quit(); } }, 2000) : null;
  return { port: http.address().port, room, async close() { clearInterval(round); clearInterval(guard); for (const c of wss.clients) c.terminate(); wss.close(); if (checker) await checker.close(); http.closeAllConnections?.(); await new Promise((ok) => http.close(ok)); } };
}

function options(argv) {
  const o = {}, num = (k, v, lo, hi) => { const n = Number(v); if (!Number.isInteger(n) || n < lo || n > hi) throw new Error(`--${k} must be a whole number from ${lo} to ${hi}`); return n; };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i].replace(/^--/, ''); if (k === 'no-check') { o.check = false; continue; } if (k === 'all-levels') { o.allLevels = true; continue; } const v = argv[++i];
    if (k === 'port') o.port = num(k, v, 0, 65535); else if (k === 'host' && v) o.host = v; else if (k === 'density') o.density = num(k, v, 0, 3); else if (k === 'players') o.players = num(k, v, 1, 200); else if (k === 'tod') o.tod = num(k, v, 0, 1439); else if (k === 'max-memory') o.maxMemory = num(k, v, 200, 65536);
    else throw new Error(`unknown option ${argv[i - 1] ?? k}`);
  }
  return o;
}
if (process.argv[1] && (await realpath(process.argv[1])) === (await realpath(fileURLToPath(import.meta.url)))) { // both resolved: Windows keeps the letter case a folder was typed in
  try {
    const o = options(process.argv.slice(2)), r = await startRelay(o); console.log(`Death Fog relay on http://${o.host || '127.0.0.1'}:${r.port}/`);
    for (const s of ['SIGINT', 'SIGTERM']) process.once(s, () => { r.close().finally(() => process.exit(0)); });
  } catch (e) { console.error(e.message); process.exit(1); }
}
