/* What travels between a device and the relay (docs/game/NETWORK.md). Control messages and events are JSON text; poses, snapshots and
   finished runs are binary. Shared by the browser and the relay, so no DOM and no Node here. */
import { NET } from '../core/const.js';

export const PROTO = 2;
export const FRAME = Object.freeze({ POSES: 1, SNAPSHOT: 2, RUN: 3 }); // first byte of a binary message; a bare 24-byte message is one pose
export const POSE_BYTES = 24, POSE_EVERY = 6;       // a device sends its pose every 6th tick
export const RELAY_DELAY = 30;                         // ticks from the relay's now to the moment everyone applies an event: 500 ms, so that one lost packet (200 to 300 ms) is not too late
export const MAX_NAME = 16, MAX_RUN_TICKS = 72000, MAX_MESSAGE = 512 * 1024;
export const CREW_ID = 2e6, CREW_SPAN = 16;         // a player's own crew or rivals count as people CREW_ID + 16 * player + k in junctions
const KINDS = ['skater', 'bus', 'car'], PI = Math.PI;

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v === v ? v : 0);
const turn = (a) => a - 2 * PI * Math.round(a / (2 * PI));
const i24 = (d, o, v) => { v = Math.round(clamp(v, -8388607, 8388607)); d.setInt16(o, v >> 8, true); d.setUint8(o + 2, v & 255); };
const g24 = (d, o) => d.getInt16(o, true) * 256 + d.getUint8(o + 2);
const wrap16 = (a) => Math.round(clamp(turn(a || 0) / PI, -1, 1) * 32767);

/// Name as shown to others: printable, short, never markup.
export function cleanName(v, fallback = 'Skater') { const s = String(v ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069<>&"]/g, '').trim(); return Array.from(s).slice(0, MAX_NAME).join('') || fallback; }

// @sec: poses
/// Write one body state (body.s) at byte o of a DataView.
export function packPose(d, o, tick, s, kind = 'skater') {
  d.setUint16(o, tick & 65535, true); i24(d, o + 2, s.x * 100); i24(d, o + 5, s.z * 100);
  d.setUint16(o + 8, Math.round(clamp((s.y + 50) * 100, 0, 65535)), true); d.setUint8(o + 10, Math.round(clamp((s.air || 0) * 10, 0, 255)));
  d.setInt16(o + 11, wrap16(s.h), true); d.setInt16(o + 13, wrap16(s.yaw === undefined ? s.h : s.yaw), true); d.setUint8(o + 15, Math.round(clamp(s.speed * 4, 0, 255)));
  d.setInt8(o + 16, Math.round(clamp((s.pitch || 0) * 80, -127, 127))); d.setInt8(o + 17, Math.round(clamp((s.lean || 0) * 80, -127, 127)));
  d.setUint8(o + 18, (s.state & 7) | (Math.max(0, KINDS.indexOf(kind)) << 3) | ((s.gesture & 3) << 5) | (s.boosting ? 128 : 0));
  d.setUint8(o + 19, clamp((s.grab ? +s.grab : s.trick) || 0, 0, 255)); // the grab flag below says which of the two this is
  d.setUint8(o + 20, Math.round(clamp(s.flip || 0, 0, 1) * 255));
  d.setUint8(o + 21, (s.chargeLvl & 3) | (s.burst > 0 ? 4 : 0) | (s.tuck > 0.5 ? 8 : 0) | (s.grab ? 16 : 0) | (Math.round(clamp(s.crouch || 0, 0, 1) * 7) << 5));
  d.setUint8(o + 22, Math.round(clamp(s.kick || 0, 0, 1) * 15) | (Math.round(clamp(s.wobble || 0, 0, 1) * 15) << 4));
  d.setInt8(o + 23, Math.round(clamp(s.gesture ? turn(s.aim || 0) / PI : s.bal || 0, -1, 1) * 127));
}
/// Read a pose. near is any recent tick, used to restore the full tick from its low 16 bits.
export function unpackPose(d, o, near, p = {}) {
  const t = d.getUint16(o, true); p.tick = near + (((t - near) & 65535) << 16 >> 16);
  p.x = g24(d, o + 2) / 100; p.z = g24(d, o + 5) / 100; p.y = d.getUint16(o + 8, true) / 100 - 50; p.air = d.getUint8(o + 10) / 10;
  p.h = d.getInt16(o + 11, true) / 32767 * PI; p.yaw = d.getInt16(o + 13, true) / 32767 * PI; p.speed = d.getUint8(o + 15) / 4;
  p.pitch = d.getInt8(o + 16) / 80; p.lean = d.getInt8(o + 17) / 80;
  const a = d.getUint8(o + 18), b = d.getUint8(o + 21), c = d.getUint8(o + 22), e = d.getInt8(o + 23) / 127;
  p.state = a & 7; p.kind = KINDS[(a >> 3) & 3] || 'skater'; p.gesture = (a >> 5) & 3; p.boosting = a > 127;
  const id = d.getUint8(o + 19); p.trick = b & 16 ? 0 : id; p.grab = b & 16 ? id : 0; p.flip = d.getUint8(o + 20) / 255; p.chargeLvl = b & 3; p.burst = b & 4 ? 1 : 0; p.tuck = b & 8 ? 1 : 0; p.crouch = (b >> 5) / 7;
  p.kick = (c & 15) / 15; p.wobble = (c >> 4) / 15; p.aim = p.gesture ? e * PI : undefined; p.bal = p.gesture ? 0 : e;
  p.slide = turn(p.yaw - p.h); return p;
}
/// Several players' poses in one message: list of { id, raw (24 bytes) }.
export function packPoses(list) {
  const out = new Uint8Array(1 + list.length * (2 + POSE_BYTES)); out[0] = FRAME.POSES; let o = 1;
  for (const p of list) { out[o] = p.id & 255; out[o + 1] = p.id >> 8; out.set(p.raw, o + 2); o += 2 + POSE_BYTES; } return out;
}
export function readPoses(bytes, near, fn) {
  const d = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let o = 1; o + 2 + POSE_BYTES <= bytes.length; o += 2 + POSE_BYTES) fn(d.getUint16(o, true), unpackPose(d, o + 2, near));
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
export function packInputs(runs) {
  const n = runs.length / 4, out = new Uint8Array(n * 5), d = new DataView(out.buffer);
  for (let i = 0; i < n; i++) { d.setUint16(i * 5, runs[4 * i], true); d.setInt8(i * 5 + 2, runs[4 * i + 1]); d.setInt8(i * 5 + 3, runs[4 * i + 2]); d.setUint8(i * 5 + 4, runs[4 * i + 3]); } return out;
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
  if (!Object.hasOwn(NET, type) || !p || typeof p !== 'object') return null;
  const node = p.node; if (!Number.isInteger(node) || node < 0 || node >= nNodes) return null;
  const out = { node };
  if (type === NET.BLOCK_ON) { if (Number.isInteger(p.edge)) out.edge = p.edge; if (Number.isFinite(p.x) && Number.isFinite(p.z)) { out.x = p.x; out.z = p.z; } } // where the blocker stands
  if (type === NET.PASS) { if (!Number.isInteger(p.at) || p.at < 0) return null; out.at = p.at; }
  return out;
}
