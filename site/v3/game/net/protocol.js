/* What travels between a device and the relay (docs/game/NETWORK.md). Control messages and events are JSON text; poses, snapshots and
   finished runs are binary. Shared by the browser and the relay, so no DOM and no Node here. */
import { NET } from '../core/const.js';
import { MIND, NO_MIND } from '../core/inputlog.js';

export const PROTO = 23;
export const FRAME = Object.freeze({ POSES: 1, SNAPSHOT: 2, RUN: 3 }); // first byte of a binary message; one without it, isPose() long, is one pose
export const POSE_BYTES = 25, POSE_EVERY = 6;       // a device sends its pose every 6th tick
export const FIGURE = 135, FINE = 2000, LYING = 83, HEAD = 6, BODY_BYTES = POSE_BYTES + HEAD + 2 * FIGURE, UP_BYTES = POSE_BYTES + HEAD + 2 * LYING; // the new skater sends what his drawing needs too: body.figure (MORE numbers, skater/player.js) in steps of 1 / FINE. From LYING on they are his fall (FALL_AT there) and only sent during one
export const RELAY_DELAY = 30;                         // ticks from the relay's now to the moment everyone applies an event: 500 ms, so that one lost packet (200 to 300 ms) is not too late
export const MAX_NAME = 32, MAX_RUN_TICKS = 72000, MAX_MESSAGE = 512 * 1024, MAX_INPUTS = 400 * 1024; // a run with more inputs than that is not handed in: the relay would drop the connection
export const CREW_ID = 2e6, CREW_SPAN = 16;         // a player's own crew or rivals count as people CREW_ID + 16 * player + k in junctions
export const PARTY_MAX = 6, PARTY_REACH = 100;         // friends in one crew, and how near you must be to ask someone into yours (m)
/// A crew's code. The device that starts a crew makes it up and it goes into the link; whoever knows it is in, so it cannot be guessed. (In the code a crew of friends is a `party`: `crew` is the pack of a mode.)
export const isParty = (v) => typeof v === 'string' && /^[a-z0-9]{12,20}$/.test(v);
const KINDS = ['skater', 'bus', 'car'], PI = Math.PI;

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v === v ? v : 0);
const turn = (a) => a - 2 * PI * Math.round(a / (2 * PI));
const i24 = (d, o, v) => { v = Math.round(clamp(v, -8388607, 8388607)); d.setInt16(o, v >> 8, true); d.setUint8(o + 2, v & 255); };
const g24 = (d, o) => d.getInt16(o, true) * 256 + d.getUint8(o + 2);
const wrap16 = (a) => Math.round(clamp(turn(a || 0) / PI, -1, 1) * 32767);

// Never part of a name: control and format characters (among them the ones that reverse the writing), unassigned and lone halves, blanks that look like nothing, and markup.
const UNSEEN = /[\p{C}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}\u2800<>&"]/gu;
/// Name as shown to others: printable, one line, at most MAX_NAME characters, never markup. The relay runs it on whatever arrives.
export function cleanName(v, fallback = 'Skater') {
  const s = String(v ?? '').slice(0, 8 * MAX_NAME).normalize('NFC').replace(UNSEEN, '').replace(/\s+/g, ' ').replace(/(\p{M}{2})\p{M}+/gu, '$1').trim(); // no towers of accents over the line above
  const out = Array.from(s).slice(0, MAX_NAME).join('').trim(); return /[\p{L}\p{N}\p{P}\p{S}]/u.test(out) ? out : fallback;
}

// @sec: poses
/// Write one body state (body.s) at byte o of a DataView.
export function packPose(d, o, tick, s, kind = 'skater') {
  d.setUint16(o, tick & 65535, true); i24(d, o + 2, s.x * 100); i24(d, o + 5, s.z * 100);
  const y = Math.round(clamp(s.y * 100, -8388607, 8388607)); d.setUint16(o + 8, y & 65535, true); d.setInt8(o + 24, y >> 16); // cm, as far up and down as x and z go (84 km): two bytes end at 655 m, and roads go higher
  d.setUint8(o + 10, Math.round(clamp((s.air || 0) * 10, 0, 255)));
  d.setInt16(o + 11, wrap16(s.h), true); d.setInt16(o + 13, wrap16(s.yaw === undefined ? s.h : s.yaw), true); d.setUint8(o + 15, Math.round(clamp(s.speed * 4, 0, 255)));
  d.setInt8(o + 16, Math.round(clamp((s.pitch || 0) * 80, -127, 127))); d.setInt8(o + 17, Math.round(clamp((s.lean || 0) * 80, -127, 127)));
  d.setUint8(o + 18, (s.state & 7) | (Math.max(0, KINDS.indexOf(kind)) << 3) | ((s.gesture & 3) << 5) | (s.boosting ? 128 : 0));
  d.setUint8(o + 19, clamp((s.grab ? +s.grab : s.trick) || 0, 0, 255)); // the grab flag below says which of the two this is
  d.setUint8(o + 20, Math.round(clamp(s.flip || 0, 0, 1) * 255));
  d.setUint8(o + 21, (s.chargeLvl & 3) | (s.burst > 0 ? 4 : 0) | (s.tuck > 0.5 ? 8 : 0) | (s.grab ? 16 : 0) | (Math.round(clamp(s.crouch || 0, 0, 1) * 7) << 5));
  d.setUint8(o + 22, Math.round(clamp(s.kick || 0, 0, 1) * 15) | (Math.round(clamp(s.wobble || 0, 0, 1) * 15) << 4));
  d.setInt8(o + 23, Math.round(clamp(s.gesture ? turn(s.aim || 0) / PI : s.bal || 0, -1, 1) * 127));
}
/// The same with the whole body of the new skater behind it, for a state with `figure`. Says how long it is: UP_BYTES, or BODY_BYTES in a fall.
export function packBody(d, o, tick, s, kind) {
  packPose(d, o, tick, s, kind); o += POSE_BYTES; d.setUint8(o, (s.fakie ? 1 : 0) | (s.stance < 0 ? 2 : 0) | (s.move === 'walk' ? 4 : 0) | (s.warp ? 8 : 0)); d.setUint16(o + 4, s.back || 0, true); // warp: outside of time (open/rewind.js); back: he went back to what he was this many ticks ago, so what came after is undone
  d.setInt8(o + 1, Math.round(clamp(s.low || 0, -1.5, 1.5) * 80)); d.setUint8(o + 2, Math.round(clamp(s.light || 0, 0, 1) * 255)); d.setInt8(o + 3, Math.round(clamp(s.slideV || 0, -12, 12) * 10));
  const n = s.figure[LYING] ? FIGURE : LYING; for (let i = 0; i < n; i++) d.setInt16(o + HEAD + 2 * i, Math.round(clamp(s.figure[i], -16, 16) * FINE), true); return POSE_BYTES + HEAD + 2 * n;
}
function unpackBody(d, o, p, n) {
  const a = d.getUint8(o); p.fakie = (a & 1) > 0; p.stance = a & 2 ? -1 : 1; p.move = a & 4 ? 'walk' : undefined; p.warp = (a & 8) > 0; p.back = d.getUint16(o + 4, true); p.low = d.getInt8(o + 1) / 80; p.light = d.getUint8(o + 2) / 255; p.slideV = d.getInt8(o + 3) / 10;
  const f = p.figure ||= new Float32Array(FIGURE); for (let i = 0; i < FIGURE; i++) f[i] = i < n ? d.getInt16(o + HEAD + 2 * i, true) / FINE : 0; p.slide = turn(p.yaw - p.h - (p.fakie ? PI : 0)); return p;
}
/// Is this how long a pose may be?
export const isPose = (n) => n === POSE_BYTES || n === UP_BYTES || n === BODY_BYTES;
/// Read a pose. near is any recent tick, used to restore the full tick from its low 16 bits.
export function unpackPose(d, o, near, p = {}) {
  const t = d.getUint16(o, true); p.tick = near + (((t - near) & 65535) << 16 >> 16);
  p.x = g24(d, o + 2) / 100; p.z = g24(d, o + 5) / 100; p.y = (d.getInt8(o + 24) * 65536 + d.getUint16(o + 8, true)) / 100; p.air = d.getUint8(o + 10) / 10;
  p.h = d.getInt16(o + 11, true) / 32767 * PI; p.yaw = d.getInt16(o + 13, true) / 32767 * PI; p.speed = d.getUint8(o + 15) / 4;
  p.pitch = d.getInt8(o + 16) / 80; p.lean = d.getInt8(o + 17) / 80;
  const a = d.getUint8(o + 18), b = d.getUint8(o + 21), c = d.getUint8(o + 22), e = d.getInt8(o + 23) / 127;
  p.state = a & 7; p.kind = KINDS[(a >> 3) & 3] || 'skater'; p.gesture = (a >> 5) & 3; p.boosting = a > 127;
  const id = d.getUint8(o + 19); p.trick = b & 16 ? 0 : id; p.grab = b & 16 ? id : 0; p.flip = d.getUint8(o + 20) / 255; p.chargeLvl = b & 3; p.burst = b & 4 ? 1 : 0; p.tuck = b & 8 ? 1 : 0; p.crouch = (b >> 5) / 7;
  p.kick = (c & 15) / 15; p.wobble = (c >> 4) / 15; p.aim = p.gesture ? e * PI : undefined; p.bal = p.gesture ? 0 : e;
  p.slide = turn(p.yaw - p.h); return p;
}
/// Several players' poses in one message: list of { id, raw }, raw as it came. Each goes behind its player's number and its length in one byte, 255 for BODY_BYTES.
export function packPoses(list) {
  const out = new Uint8Array(list.reduce((n, p) => n + 3 + p.raw.length, 1)); out[0] = FRAME.POSES; let o = 1;
  for (const p of list) { out[o] = p.id & 255; out[o + 1] = p.id >> 8; out[o + 2] = Math.min(255, p.raw.length); out.set(p.raw, o + 3); o += 3 + p.raw.length; } return out;
}
export function readPoses(bytes, near, fn) {
  const d = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let o = 1, n; o + 3 <= bytes.length && isPose(n = bytes[o + 2] === 255 ? BODY_BYTES : bytes[o + 2]) && o + 3 + n <= bytes.length; o += 3 + n) { const p = unpackPose(d, o + 3, near); fn(d.getUint16(o, true), n > POSE_BYTES ? unpackBody(d, o + 3 + POSE_BYTES, p, (n - POSE_BYTES - HEAD) / 2) : p); }
}

// @sec: frames with a JSON head and a binary body
export function packFrame(type, head, body) {
  const h = new TextEncoder().encode(JSON.stringify(head)), out = new Uint8Array(5 + h.length + body.length);
  out[0] = type; new DataView(out.buffer).setUint32(1, h.length, true); out.set(h, 5); out.set(body, 5 + h.length); return out;
}
export function readFrame(bytes) {
  const n = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(1, true); if (5 + n > bytes.length) throw new Error('short frame');
  return { head: JSON.parse(new TextDecoder().decode(bytes.subarray(5, 5 + n))), body: bytes.subarray(5 + n) };
}
/// Two arrays of numbers as one run of bytes, and back (exact: float64). Every device the game runs on is little-endian.
export function packState({ traffic, npc }) { const f = new Float64Array(traffic.length + npc.length); f.set(traffic); f.set(npc, traffic.length); return new Uint8Array(f.buffer); }
export function readState(bytes, nTraffic) { const f = new Float64Array(bytes.slice().buffer); return { traffic: f.subarray(0, nTraffic), npc: f.subarray(nTraffic) }; }

/// Input log runs (count, steer, thr, btn) as 5 bytes each.
/// minds: the intents of the realistic skater (core/inputlog.js). Then each run is followed by which numbers of MIND differ from the run before (bit 15: it has no intent), and those.
export function packInputs(runs, minds = []) {
  if (minds.length) return packMinds(runs, minds);
  const n = runs.length / 4, out = new Uint8Array(n * 5), d = new DataView(out.buffer);
  for (let i = 0; i < n; i++) { d.setUint16(i * 5, runs[4 * i], true); d.setInt8(i * 5 + 2, runs[4 * i + 1]); d.setInt8(i * 5 + 3, runs[4 * i + 2]); d.setUint8(i * 5 + 4, runs[4 * i + 3]); } return out;
}
function packMinds(runs, minds) {
  const N = MIND.length, n = runs.length / 4, d = new DataView(new ArrayBuffer(n * (7 + N))), was = new Int8Array(N); let o = 0;
  for (let i = 0; i < n; i++) {
    d.setUint16(o, runs[4 * i], true); d.setInt8(o + 2, runs[4 * i + 1]); d.setInt8(o + 3, runs[4 * i + 2]); d.setUint8(o + 4, runs[4 * i + 3]); let mask = 0, at = o + 7;
    if (minds[i * N] === NO_MIND) mask = 1 << 15; else for (let k = 0; k < N; k++) { const v = minds[i * N + k]; if (v !== was[k]) { mask |= 1 << k; d.setInt8(at++, was[k] = v); } }
    d.setUint16(o + 5, mask, true); o = at;
  } return new Uint8Array(d.buffer, 0, o).slice();
}
/// { runs, minds } from packInputs(runs, minds).
export function readMinds(bytes) {
  const N = MIND.length, d = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), runs = [], minds = [], was = new Array(N).fill(0);
  for (let o = 0; o < bytes.length;) {
    runs.push(d.getUint16(o, true), d.getInt8(o + 2), d.getInt8(o + 3), d.getUint8(o + 4)); const mask = d.getUint16(o + 5, true); o += 7; if (mask >> N && mask !== 1 << 15) throw new Error('bad input log');
    if (mask >> 15) { minds.push(NO_MIND); for (let k = 1; k < N; k++) minds.push(0); } else for (let k = 0; k < N; k++) { if (mask & (1 << k)) was[k] = d.getInt8(o++); minds.push(was[k]); }
  } return { runs, minds: Int8Array.from(minds) };
}
export function readInputs(bytes) {
  if (bytes.length % 5) throw new Error('bad input log'); const d = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), out = [];
  for (let o = 0; o < bytes.length; o += 5) out.push(d.getUint16(o, true), d.getInt8(o + 2), d.getInt8(o + 3), d.getUint8(o + 4)); return out;
}

// @sec: ordered events
/// Person numbers a player may speak for: themselves and their own crew.
export const ownsWho = (id, who) => who === id || (Number.isInteger(who) && who >= CREW_ID + CREW_SPAN * id && who < CREW_ID + CREW_SPAN * (id + 1));
/// The payload an event may carry, rebuilt field by field, or null if the event is not one players may send.
export function cleanEvent(type, p, nNodes) {
  if (!Object.hasOwn(NET, type) || type === NET.CARS || !p || typeof p !== 'object') return null;
  const node = p.node; if (!Number.isInteger(node) || node < 0 || node >= nNodes) return null;
  const out = { node };
  if (type === NET.BLOCK_ON) { if (Number.isInteger(p.edge)) out.edge = p.edge; if (Number.isFinite(p.x) && Number.isFinite(p.z)) { out.x = p.x; out.z = p.z; } } // where the blocker stands
  if (type === NET.PASS) { if (!Number.isInteger(p.at) || p.at < 0) return null; out.at = p.at; }
  return out;
}
