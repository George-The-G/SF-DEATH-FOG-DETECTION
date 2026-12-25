/* Turns drawn pictures into a video file on the device itself, picture by picture, so that a slow phone still gets a smooth video: it only takes longer.
     const film = await createVideo({ width, height, fps }); film.add(canvas) for every picture; const file = await film.finish(name);
   Needs WebCodecs (iPhone: iOS 16.4 or later). createVideo gives null where the device cannot do it. */
import { muxMp4 } from './mp4.js';

export const FPS = 30, LONG = 1280, SHORT = 720;
const KEY_EVERY = 60, MOST = 4; // pictures between two that stand alone; most waiting in the encoder
/* H.264 first, because every phone and messenger plays it; the last is for browsers built without it */
const CODECS = ['avc1.640028', 'avc1.4d0028', 'avc1.42e028', 'avc1.640020', 'avc1.42e01f', 'vp09.00.31.08'];

/// The share of a w x h screen that ends up in a video of width x height: the middle.
export function cropOf(w, h, width, height) { const s = Math.min(w / width, h / height), cw = width * s, ch = height * s; return [(w - cw) / 2, (h - ch) / 2, cw, ch]; }
export const sizeFor = (w, h) => (w < h ? { width: SHORT, height: LONG } : { width: LONG, height: SHORT });

export async function createVideo({ width, height, fps = FPS, win = globalThis }) {
  if (!win.VideoEncoder || !win.VideoFrame) return null; let config = null;
  for (const codec of CODECS) {
    const c = { codec, width, height, bitrate: 6e6, framerate: fps, latencyMode: 'quality', ...(codec.startsWith('avc') ? { avc: { format: 'avc' } } : {}) };
    try { if ((await win.VideoEncoder.isConfigSupported(c)).supported) { config = c; break; } } catch { /* not known here */ }
  }
  if (!config) return null;
  const samples = [], page = win.document.createElement('canvas'), at = page.getContext('2d', { alpha: false }); page.width = width; page.height = height; let n = 0, failed = null, description = null;
  const enc = new win.VideoEncoder({
    output(chunk, meta) { const data = new Uint8Array(chunk.byteLength); chunk.copyTo(data); const d = meta && meta.decoderConfig && meta.decoderConfig.description; if (d && !description) description = new Uint8Array(ArrayBuffer.isView(d) ? d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength) : d.slice(0)); samples.push({ data, key: chunk.type === 'key', at: Math.round(chunk.timestamp * fps / 1e6) }); },
    error(e) { failed = e; },
  });
  enc.configure(config);
  return {
    codec: config.codec, width, height, get count() { return n; },
    /// False while the encoder has enough to do: draw nothing new until it is true again.
    get ready() { if (failed) throw failed; return enc.encodeQueueSize < MOST; },
    /// The picture now on a canvas. Call in the same task in which it was drawn, or in a microtask of it.
    add(canvas) {
      at.drawImage(canvas, ...cropOf(canvas.width, canvas.height, width, height), 0, 0, width, height);
      const f = new win.VideoFrame(page, { timestamp: Math.round(n * 1e6 / fps), duration: Math.round(1e6 / fps) }); enc.encode(f, { keyFrame: n % KEY_EVERY === 0 }); f.close(); n++;
    },
    async finish(name) {
      await enc.flush(); if (failed) throw failed; enc.close(); if (!samples.length) throw new Error('no pictures');
      return new win.File(muxMp4({ width, height, fps, codec: config.codec, description, samples }), name, { type: 'video/mp4' });
    },
    drop() { try { enc.close(); } catch { /* closed by an error */ } samples.length = 0; },
  };
}
