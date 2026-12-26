/* SPIKE. Stands at the skater's eye along a run and draws the same picture with and without the hiding. */
export default async function ({ host, q, draw, step, picture, aim, gl, renderer }) {
  const out = [], at = {}, H = window.__city.userData.hider, runs = (q.get('runs') || 'potrero').split(','), n = +q.get('spots') || 10, eye = +q.get('eye') || 2.6, B = window.__city, size = host.vec2();
  const read = () => { renderer.setRenderTarget(null); const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, a = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, a); return a; };
  const jpg = (a) => { const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'), m = x.createImageData(w, h); for (let y = 0; y < h; y++) m.data.set(a.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4); for (let i = 3; i < m.data.length; i += 4) m.data[i] = 255; x.putImageData(m, 0, 0); return c.toDataURL('image/jpeg', .9); };
  host.hour = .5; const world = (await host.view()).world, sf = {}, top = (x, z) => { world.surface(x, z, 0, 0, sf); return Math.max(host.heightAt(x, z), sf.y * host.EX); };
  for (const id of runs) { const R = host.route(id);
    for (let i = 0; i < n; i++) {
      const s = q.get('s') ? +q.get('s') + i * 4 : R.len * (i + .5) / n; R.at(s, at); const x = at.x, z = at.z; R.at(Math.min(R.len, s + 18), at); const y = top(x, z) + eye * host.EX; aim.x = x; aim.y = y; aim.z = z; aim.lx = at.x; aim.lz = at.z; aim.ly = top(at.x, at.z) + 1.4 * host.EX;
      const row = { run: id, s: Math.round(s) }; let base = null;
      H.set({ turn: false, hide: false }); for (let k = 0; k < (i ? 6 : 45); k++) { await picture(); step(); draw(); } host.fog.setVisible(false);
      for (const [name, o] of [['off', { turn: false, hide: false }], ['turn', { turn: true, hide: false }], ['both', { turn: true, hide: true }]]) {
        H.set(o); await picture(); draw(); const a = draw(); const st = { ...H.stats }; const px = read(); B.visible = false; const w = draw(); B.visible = true;
        let bad = 0; if (!base) base = px; else for (let k = 0; k < px.length; k += 4) if (Math.abs(px[k] - base[k]) + Math.abs(px[k + 1] - base[k + 1]) + Math.abs(px[k + 2] - base[k + 2]) > 24) bad++;
        H.set(o); await picture(); draw(); const t = { ...H.stats };
        row[name] = { calls: a.calls, tri: a.tri, bcalls: a.calls - w.calls, btri: a.tri - w.tri, bad, of: px.length / 4, ms: t.ms, sky: t.sky, groups: t.groups, hidden: t.hidden, aside: t.aside, boxes: H.boxes };
        if (q.get('keep') && (q.get('s') || i % Math.ceil(n / 4) === 1)) (window.__benchKept ||= []).push([`${id}-${i}-${name}`, jpg(px)]);
      }
      if (q.get('parts')) { row.parts = {}; const sc = B.parent, full = draw(); for (const o of sc.children) { if (!o.visible) continue; o.visible = false; const w = draw(); o.visible = true; const n = o === B ? 'buildings' : o.name || o.type; const p = row.parts[n] ||= [0, 0]; p[0] += full.calls - w.calls; p[1] += full.tri - w.tri; } }
      host.fog.setVisible(true); out.push(row);
    } }
  return out;
}
