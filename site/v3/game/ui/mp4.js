/* Puts encoded pictures into an MP4 file: one video track, no sound, the index in front so that it plays while it loads. No DOM.
     muxMp4({ width, height, fps, codec, description, samples: [{ data: Uint8Array, key, at }] }) -> array of byte pieces for a Blob; at = the number of the picture in showing order. */
const text = (s) => Array.from(s, (c) => c.charCodeAt(0)), u16 = (v) => [(v >> 8) & 255, v & 255], u32 = (v) => [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255], zero = (n) => new Array(n).fill(0);
function box(type, ...parts) { let n = 8; for (const p of parts) n += p.length; const o = new Uint8Array(n); o.set(u32(n)); o.set(text(type), 4); let at = 8; for (const p of parts) { o.set(p, at); at += p.length; } return o; }
const full = (type, version, flags, ...parts) => box(type, u32(version * 0x1000000 + flags), ...parts);
const list = (values) => { const o = new Uint8Array(values.length * 4); values.forEach((v, i) => o.set(u32(v), i * 4)); return o; };
const MATRIX = [0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000].flatMap(u32);

/* what the pictures are: H.264 with the record the encoder gives, or VP9 where a browser has no H.264 encoder */
function entry({ width, height, codec, description }) {
  const head = [...zero(6), ...u16(1), ...zero(16), ...u16(width), ...u16(height), ...u32(0x480000), ...u32(0x480000), ...zero(4), ...u16(1), ...zero(32), ...u16(24), 255, 255];
  const colr = box('colr', text('nclx'), u16(1), u16(1), u16(1), [0]);
  if (/^avc/.test(codec)) { if (!description) throw new Error('no H.264 description'); return box('avc1', head, box('avcC', description), colr); }
  const [, profile, level, depth] = codec.split('.').map(Number); return box('vp09', head, full('vpcC', 1, 0, [profile || 0, level || 31, (depth || 8) << 4 | 1 << 1, 1, 1, 1, 0, 0]), colr);
}

export function muxMp4(o) {
  const { samples, width, height, fps } = o, n = samples.length, STEP = 512, scale = fps * STEP, secs = Math.round(n * 1000 / fps), bytes = samples.reduce((s, q) => s + q.data.length, 0);
  const shift = samples.map((q, i) => q.at - i), early = Math.min(0, ...shift), moved = shift.some((v) => v !== 0); // pictures may come out of the encoder in another order than they are shown
  const index = (offset) => box('moov',
    full('mvhd', 0, 0, zero(8), u32(1000), u32(secs), u32(0x10000), [1, 0], zero(10), MATRIX, zero(24), u32(2)),
    box('trak',
      full('tkhd', 0, 3, zero(8), u32(1), zero(4), u32(secs), zero(8), zero(8), MATRIX, u32(width * 65536), u32(height * 65536)),
      ...(early ? [box('edts', full('elst', 0, 0, u32(1), u32(secs), u32(-early * STEP), u32(0x10000)))] : []),
      box('mdia',
        full('mdhd', 0, 0, zero(8), u32(scale), u32(n * STEP), u16(0x55c4), u16(0)),
        full('hdlr', 0, 0, zero(4), text('vide'), zero(12), text('Death Fog'), [0]),
        box('minf', full('vmhd', 0, 1, zero(8)), box('dinf', full('dref', 0, 0, u32(1), full('url ', 0, 1))),
          box('stbl',
            full('stsd', 0, 0, u32(1), entry(o)),
            full('stts', 0, 0, u32(1), u32(n), u32(STEP)),
            ...(moved ? [full('ctts', 0, 0, u32(n), list(shift.flatMap((v) => [1, (v - early) * STEP])))] : []),
            full('stss', 0, 0, u32(samples.filter((q) => q.key).length), list(samples.flatMap((q, i) => (q.key ? [i + 1] : [])))),
            full('stsc', 0, 0, u32(1), u32(1), u32(n), u32(1)),
            full('stsz', 0, 0, u32(0), u32(n), list(samples.map((q) => q.data.length))),
            full('stco', 0, 0, u32(1), u32(offset)))))));
  const ftyp = box('ftyp', text('isom'), u32(512), text('isomiso2avc1mp41')), head = index(0).length;
  return [ftyp, index(ftyp.length + head + 8), new Uint8Array([...u32(bytes + 8), ...text('mdat')]), ...samples.map((q) => q.data)];
}
