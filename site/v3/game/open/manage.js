/* Pins on the map of a level that can be dragged along its road: what George's level tool (../../overworld_level.js) shows its top, bottom and checkpoints with, in the place's own 3D. Loaded only for that tool.
   It knows nothing of levels or of the computer behind the tool: the tool says which pins and lines there are, and is told where one was dropped. Places are metres of the level's scene, { x, z }.
     const m = createManage({ camera, controls, under, heightAt, nearest, drawLines, V }); m.set({ pins, lines, adding }, go); every frame: m.frame(); m.tap(x, y); m.close()
   pins: [{ key, x, z, name, color, small, along: [[x, z], ..] or null }]: along = it stays on this line (a checkpoint); without it, it goes to the street under the pointer, and loose where there is none.
   go = { drag(key, at) -> words beside the pin, drop(key, at), tap(at) }, at = { x, z, on: is a street of the level there }.
   under(x, y) -> the ground under that pixel, { x, z, d: how far off }, or null. nearest(x, z, reach) -> { x, z } on a street, or null. V: three's Vector3. lines: [{ points: [[x, z], ..], color, loose: no street is built there }], drawn by drawLines(list) -> { show(), dispose() }. */
import { groundUnder } from '../../city/guide.js';
import { createRoadLines } from '../render/lead.js';
import { overLand } from './aloft.js';
import { layWay } from './lead.js';

const REACH = 34, MOVED = 4; // so near to a street the pointer means it (px); less than this is a tap and no drag (px)

/** The nearest place of a line to (x, z). */
export function onto(line, x, z) {
  let best = { x, z, d: Infinity };
  for (let i = 1; i < line.length; i++) { const [ax, az] = line[i - 1], dx = line[i][0] - ax, dz = line[i][1] - az, l2 = dx * dx + dz * dz || 1e-9, t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / l2)), d = Math.hypot(ax + dx * t - x, az + dz * t - z); if (d < best.d) best = { x: ax + dx * t, z: az + dz * t, d }; }
  return best;
}

export function createManage({ camera, controls, under, heightAt, nearest, drawLines, V }) {
  const box = document.createElement('div'), all = new Map(), v = new V(); box.className = 'mg-pins'; document.body.append(box); let held = null, go = null, drawn = null, adding = false;
  /* how many metres one pixel is at a distance */
  const pixel = (d) => 2 * d * Math.tan(camera.fov * Math.PI / 360) / innerHeight;
  function place(x, y, along) { const g = under(x, y); if (!g) return null; if (along) { const q = onto(along, g.x, g.z); return { x: q.x, z: q.z, on: true }; } const r = nearest(g.x, g.z, Math.max(10, REACH * pixel(g.d))); return r ? { x: r.x, z: r.z, on: true } : { x: g.x, z: g.z, on: false }; }
  function start(p, e) {
    if (e.button || held) return; e.preventDefault(); e.stopPropagation(); p.el.setPointerCapture(e.pointerId); const d = p.dot.getBoundingClientRect(); // it does not jump to the pointer
    held = { p, id: e.pointerId, x0: e.clientX, y0: e.clientY, ox: d.left + d.width / 2 - e.clientX, oy: d.top + d.height / 2 - e.clientY, at: null }; controls.enabled = false;
  }
  function drag(e) {
    const h = held; if (!h || e.pointerId !== h.id || (!h.at && Math.hypot(e.clientX - h.x0, e.clientY - h.y0) < MOVED)) return; const at = place(e.clientX + h.ox, e.clientY + h.oy, h.p.along); if (!at) return;
    h.at = at; Object.assign(h.p, { x: at.x, z: at.z }); h.p.el.classList.add('held'); h.p.el.classList.toggle('loose', !at.on); h.p.note.textContent = go.drag?.(h.p.key, at) || '';
  }
  function end(e, off = false) {
    const h = held; if (!h || e.pointerId !== h.id) return; held = null; controls.enabled = true; h.p.el.classList.remove('held', 'loose'); h.p.note.textContent = '';
    if (off || !h.at) { Object.assign(h.p, { x: h.p.home[0], z: h.p.home[1] }); return; } go.drop(h.p.key, h.at);
  }
  /* with the keyboard: along the line on the screen, a step at a time */
  function nudge(p, e) {
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!d) return; e.preventDefault(); const r = p.dot.getBoundingClientRect(), k = e.shiftKey ? 40 : 8, at = place(r.left + r.width / 2 + d[0] * k, r.top + r.height / 2 + d[1] * k, p.along); if (at) go.drop(p.key, at);
  }
  function make(key) {
    const el = document.createElement('button'), dot = document.createElement('i'), b = document.createElement('b'), note = document.createElement('small'); el.type = 'button'; el.append(dot, b, note); box.append(el); const p = { key, el, dot, b, note };
    el.onpointerdown = (e) => start(p, e); el.onpointermove = drag; el.onpointerup = (e) => end(e); el.onpointercancel = (e) => end(e, true); el.onkeydown = (e) => nudge(p, e); return p;
  }
  box.addEventListener('wheel', (e) => { e.preventDefault(); controls.domElement.dispatchEvent(new WheelEvent('wheel', e)); }, { passive: false }); // a name under the mouse does not stop the zoom
  return {
    set(o, hooks) {
      go = hooks; adding = !!o.adding; box.classList.toggle('adding', adding); const left = new Set(all.keys()); if (held) { held = null; controls.enabled = true; }
      for (const q of o.pins) { const p = all.get(q.key) || make(q.key); all.set(q.key, p); left.delete(q.key); Object.assign(p, q, { home: [q.x, q.z], along: q.along || null }); p.b.textContent = q.name; p.note.textContent = ''; p.el.setAttribute('aria-label', `${q.name || 'Point to pass'}: drag it along the road`); p.el.style.setProperty('--c', q.color); p.el.className = q.small ? 'small' : ''; }
      for (const k of left) { all.get(k).el.remove(); all.delete(k); }
      if (o.lines) { drawn?.dispose(); drawn = drawLines(o.lines); }
    },
    tap(x, y) { const at = place(x, y, null); if (at) go?.tap(at); },
    frame() {
      for (const p of all.values()) {
        v.set(p.x, heightAt(p.x, p.z) + 1, p.z).project(camera); const seen = v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1; p.el.hidden = !seen; if (!seen) continue; const x = (v.x + 1) / 2 * innerWidth, flip = x > innerWidth * .72; // near the right edge its name stands on the left
        p.el.classList.toggle('flip', flip); p.el.style.transform = `translate(${x.toFixed(1)}px, ${((1 - v.y) / 2 * innerHeight).toFixed(1)}px)${flip ? ' translateX(calc(-100% + 24px))' : ''}`;
      }
      drawn?.show();
    },
    get busy() { return !!held; },
    close() { drawn?.dispose(); drawn = null; box.remove(); all.clear(); held = null; controls.enabled = true; },
  };
}

/** The same on a map with its streets: a level's (aloft.js) or San Francisco's (../../app.js). heightAt = of the ground as it is drawn. */
export function toolOn({ THREE, scene, camera, controls, world, heightAt }) {
  const at = new THREE.Vector3(), of = (list, loose) => createRoadLines({ THREE, scene, camera, pixels: () => innerHeight, ways: list.filter((l) => !!l.loose === loose && l.points.length > 1).map((l) => ({ way: loose ? overLand(l.points, heightAt) : layWay(world, l.points, 0), color: l.color, over: l.main ? 2 : 0 })) });
  const drawLines = (list) => { const built = of(list, false), not = of(list, true); return { show() { built.show(1); not.show(0.75); }, dispose() { built.dispose(); not.dispose(); } }; };
  return createManage({ camera, controls, heightAt, drawLines, V: THREE.Vector3, under: (x, y) => groundUnder(camera, heightAt, x, y, at), nearest: (x, z, reach) => world.nearestRoad(x, z, reach) });
}
