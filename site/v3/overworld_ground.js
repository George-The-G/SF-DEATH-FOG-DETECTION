/* The place itself beside the list of the level tool: its own page on its own map screen (game/open/aloft.js) in a frame, so that a road is managed on what players ride, with the same camera. Only on George's computer.
     const g = createGround({ wrap, href, failed }); g.set({ pins, lines, adding }, go); g.look(points); g.close()
   The tool speaks in places [lat, lon]; the frame in metres of its scene. What pins and lines are: game/open/manage.js. The frame finds its host in window.__drop, as it does on the way down from the map (overworld_drop.js). */
import { groundOf } from './overworld_fly.js';

const SLOW = 90000; // ms until it is given up

export function createGround({ wrap, href, shown = () => {}, failed = () => {} }) {
  const frame = document.createElement('iframe'); let game = null, tool = null, ground = null, last = null, gone = false; Object.assign(frame, { title: 'The level in 3D', className: 'ow-ground3d' }); frame.allow = 'fullscreen; gamepad';
  const fail = (why) => { if (gone) return; close(); failed(why); }, late = setTimeout(() => fail('The 3D view did not start. The flat map is here instead.'), SLOW); let loads = 0;
  const host = {
    frame, soft: true, waits: false, here() { host.came = true; }, failed: () => fail('The 3D view could not start. The flat map is here instead.'), leave() {},
    async ready(g) { game = g; clearTimeout(late); try { await g.above?.(null); if (gone) return; ground = groundOf({ ...g.meta, ...g.middle }); tool = await g.manage(); } catch (e) { console.warn('level tool:', e); fail('The 3D view could not open its map. The flat map is here instead.'); return; } if (gone) return; g.fly(null); g.land(); wrap.classList.add('ground3d-on'); shown(); if (last) send(...last); last = null; },
  };
  frame.onload = () => { if (++loads > 3 || tool || !host.came) fail('The 3D view did not open. The flat map is here instead.'); }; // more than once: it starts anew by itself where WebGPU does not work
  const xz = ([la, lo]) => ground.to(la, lo), at = (q) => ({ at: ground.from(q.x, q.z), on: q.on });
  function send(o, go) {
    tool.set({ adding: o.adding, pins: o.pins.map(({ at: p, along, ...q }) => { const [x, z] = xz(p); return { ...q, x, z, along: along && along.map(xz) }; }), lines: o.lines && o.lines.map((l) => ({ ...l, points: l.points.map(xz) })) },
      { drag: (k, q) => go.drag(k, at(q)), drop: (k, q) => go.drop(k, at(q)), tap: (q) => go.tap(at(q)) });
  }
  function close() { if (gone) return; gone = true; clearTimeout(late); if (window.__drop === host) delete window.__drop; wrap.classList.remove('ground3d', 'ground3d-on'); frame.remove(); }
  window.__drop = host; wrap.classList.add('ground3d'); frame.src = href; wrap.append(frame);
  return { set(o, go) { if (tool) { send(o, go); return; } last = [{ ...o, lines: o.lines || last?.[0].lines || null }, go]; }, /** Look at a stretch of the road. */ look(points) { if (tool) tool.look(points.map(xz)); }, close, get ready() { return !!tool; } };
}
