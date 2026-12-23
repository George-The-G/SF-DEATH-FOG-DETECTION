/* The multiplayer relay on Cloudflare: one Durable Object holds the session, which is server/relay/room.mjs unchanged. Setup and limits: README.md.
   Finished runs go to a Worker of their own (check.mjs): objects of one Worker can share a thread, and a check would then stop the session for a second. */
import { DurableObject } from 'cloudflare:workers';
import { createRoom, LIMIT } from '../relay/room.mjs';
import { MAX_MESSAGE } from '../../site/v3/game/net/protocol.js';
import { cityFrom } from './parts.mjs';

const ROUND_MS = 50, HELLO_MS = 5000, MAX_PENDING = 32;
const QUIET_MS = 3000;              // a Worker cannot see how much waits on a socket, so whoever has been silent this long gets no poses until they speak
const TALK = 15, TALK_BURST = 300;  // messages a second: a phone sends about 11. One faulty page must not use up the day's allowance
const WEIGHT = 2048, MAX_TEXT = 4096; // bytes that count as one more message, so nobody can send more than 600 kB at once; only finished runs are large, and they are binary

export class Room extends DurableObject {
  room = null; loading = null; timer = null; pending = 0; busy = 0;

  load() {
    return this.loading ||= cityFrom(this.env.FILES, { walls: false }).then((city) => {
      const checker = { waiting: 0, check: (job) => this.check(job) };
      this.room = createRoom({ city, now: () => performance.now(), density: Number(this.env.DENSITY ?? 1), limit: { players: Number(this.env.PLAYERS ?? 20) }, checker, log: console.log });
    }).catch((e) => { this.loading = null; throw e; });
  }
  async check(job) {
    if (this.busy >= 4) return { ok: null, why: 'busy' }; this.busy++;
    try { return await this.env.CHECKER.getByName('checker').check(job); } catch (e) { console.log(`run checker: ${e.message}`); return { ok: null, why: 'the checker stopped' }; } finally { this.busy--; }
  }
  /// The rounds run while there is a session. Without one nothing keeps this object awake, and it costs nothing.
  wake() {
    this.timer ??= setInterval(() => { try { this.room.tick(); } catch (e) { console.log(`round failed: ${e.stack}`); } if (!this.room.session) { clearInterval(this.timer); this.timer = null; } }, ROUND_MS);
  }

  async fetch(request) {
    if (new URL(request.url).pathname === '/status') return Response.json(this.room ? this.room.status() : { players: 0 }, { headers: { 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' } });
    if (this.pending >= MAX_PENDING) return new Response('busy', { status: 503 });
    await this.load(); const [theirs, ours] = Object.values(new WebSocketPair()); this.attach(ours); return new Response(null, { status: 101, webSocket: theirs });
  }
  attach(ws) {
    ws.binaryType = 'arraybuffer'; ws.accept(); this.pending++;
    const room = this.room; let me = null, over = false, waiting = true, heardAt = performance.now(), talk = TALK_BURST;
    const settle = () => { if (waiting) { waiting = false; this.pending--; clearTimeout(timer); } }, timer = setTimeout(() => end(), HELLO_MS);
    const end = () => { if (over) return; over = true; settle(); room.drop(me); try { ws.close(1000); } catch { /* already gone */ } };
    const conn = { send(m) { if (!over && ws.readyState === WebSocket.OPEN) ws.send(m); }, waiting: () => (performance.now() - heardAt > QUIET_MS ? LIMIT.clogged + 1 : 0), close: () => setTimeout(end) }; // later, so that room.mjs is done with this player first
    ws.addEventListener('message', ({ data }) => {
      if (over) return; const t = performance.now(), text = typeof data === 'string', size = text ? data.length : data.byteLength; talk = Math.min(TALK_BURST, talk + (t - heardAt) * TALK / 1000) - 1 - size / WEIGHT; heardAt = t;
      try { if (talk < 0 || size > (text ? MAX_TEXT : MAX_MESSAGE)) throw new Error('too much'); me = room.message(conn, me, text ? data : new Uint8Array(data)); if (me) { settle(); this.wake(); } } catch (e) { console.log(`dropped a connection: ${e.message}`); end(); }
    });
    ws.addEventListener('close', end); ws.addEventListener('error', end);
  }
}

/// Pages of other sites may not spend the day's allowance. A page on this machine may, for trying things out; so may anything that is not a browser.
const welcome = (origin, env) => !origin || !env.ORIGINS || env.ORIGINS.split(',').includes(origin) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);

export default {
  fetch(request, env) {
    const { pathname } = new URL(request.url), live = pathname === '/relay' && request.headers.get('Upgrade') === 'websocket';
    if (!live && pathname !== '/status') return new Response('Not found', { status: 404 });
    if (live && !welcome(request.headers.get('Origin'), env)) return new Response('Not from here', { status: 403 });
    return env.ROOM.getByName('city').fetch(request);
  },
};
