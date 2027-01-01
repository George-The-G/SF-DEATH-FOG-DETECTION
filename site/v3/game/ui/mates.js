/* Where your crew is (docs/DESIGN_LANGUAGE.md): a friend's name over their head while they are in the picture, and at the edge of it, with an arrow, while they are not.
   A tap on the one who is far off goes to them. Under them the button that calls everyone to you. Names are only ever set as text, never as markup. */
import * as THREE from 'three';
import { farWords, findMate } from '../open/crew.js';
import { drawY } from '../render/scale.js';
import { HEAD } from './nametags.js';

const TAP = 400, STILL = 12; // a tap is over in this many ms and moves no further (px); anything else is a thumb that rides
const NEAR = 40, ROWS = 2; // no metres on one nearer than this; names at each edge, nearest first
export const APART = 60;                // a friend further than this (m) can be gone to with one tap, and called

/// onGo(id): a friend was tapped. onCall(): "Regroup" was tapped.
export function createMates({ doc = document, root = doc.body, camera, canvas, groundAt, onGo, onCall }) {
  const el = doc.createElement('div'), sides = {}; el.className = 'df-names df-mates'; root.appendChild(el);
  for (const k of ['left', 'right']) { sides[k] = doc.createElement('div'); sides[k].className = `df-mates-${k}`; el.append(sides[k]); }
  const call = doc.createElement('button'); call.type = 'button'; call.className = 'df-regroup'; call.textContent = 'Regroup'; call.hidden = true; sides.right.append(call);
  const tags = new Map(), at = new THREE.Vector3(), v = new THREE.Vector3(), order = []; let w = 1, h = 1;
  /* names lie where thumbs push and flick, so they never take a touch: the page listens for a short, still tap on one, and every swipe rides as if the name were not there. 'click' is the keyboard's */
  const does = new Map(), win = doc.defaultView, tap = (node, f) => { does.set(node, f); node.addEventListener('click', f); }; let down = null;
  const under = (e) => { for (const node of does.keys()) { if (node.hidden || !(node === call || node.classList.contains('go'))) continue; const r = node.getBoundingClientRect(); if (r.width && e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) return node; } return null; };
  const onDown = (e) => { const node = e.target === canvas || (e.target.closest?.('.df-touch') && !e.target.closest('button')) ? under(e) : null; if (node) down = { node, id: e.pointerId, x: e.clientX, y: e.clientY, at: e.timeStamp }; };
  const onUp = (e) => { const d = down; if (!d || e.pointerId !== d.id) return; down = null; if (e.timeStamp - d.at < TAP && Math.hypot(e.clientX - d.x, e.clientY - d.y) < STILL && !d.node.hidden) does.get(d.node)?.(); };
  tap(call, () => { call.hidden = true; onCall(); });
  win.addEventListener('pointerdown', onDown, true); win.addEventListener('pointerup', onUp, true);
  function make(id) {
    const node = doc.createElement('button'), arrow = doc.createElement('i'), text = doc.createElement('span'), name = doc.createElement('b'), far = doc.createElement('small'); node.type = 'button'; node.className = 'df-name-tag mate'; name.dir = 'auto'; arrow.textContent = '▲';
    text.append(name, far); node.append(arrow, text); tap(node, () => { if (node.classList.contains('go')) onGo(id); }); const t = { node, arrow, name, far, edge: '', home: null }; tags.set(id, t); return t;
  }
  const say = (node, s) => { if (node.textContent !== s) node.textContent = s; };
  const drop = (id, t) => { t.node.remove(); does.delete(t.node); tags.delete(id); };
  return {
    /** Once a frame after the camera has drawn. list = [{ id, name, map: they look at the map, p: { x, z, y?, air?, kind? } }], me = the player, can = they may be moved now, calls = "Regroup" may be offered */
    update(list, me, can, calls) {
      w = canvas.clientWidth || innerWidth; h = canvas.clientHeight || innerHeight; order.length = 0; let apart = false;
      for (const [id, t] of tags) if (!list.some((q) => q.id === id)) drop(id, t);
      for (const q of list) {
        const { p } = q, t = tags.get(q.id) || make(q.id), d = Math.hypot(p.x - me.x, p.z - me.z); if (d > APART || q.map) apart = true;
        at.set(p.x, drawY(p.y ?? groundAt(p.x, p.z), p.air || 0) + (HEAD[p.kind] || HEAD.skater * (p.tall || 1)), p.z); v.copy(at.applyMatrix4(camera.matrixWorldInverse)); at.applyMatrix4(camera.projectionMatrix);
        const { edge, turn } = q.map ? { edge: 'right', turn: 0 } : findMate(v, at, t.edge); t.node.classList.toggle('away', !!q.map); t.edge = edge; const go = can && !q.map && d > APART && (!!edge || at.y > 0); order.push({ t, d, edge });
        say(t.name, q.name); say(t.far, q.map ? 'on the map' : d > NEAR || edge ? farWords(d) : ''); t.node.classList.toggle('edge', !!edge); t.node.classList.toggle('go', go); t.node.tabIndex = go ? 0 : -1; const label = go ? `Teleport to ${q.name}, ${farWords(d)}` : `${q.name}, ${q.map ? 'on the map' : farWords(d)}`; if (t.node.getAttribute('aria-label') !== label) t.node.setAttribute('aria-label', label);
        if (edge) { t.arrow.style.transform = `rotate(${turn.toFixed(2)}rad)`; t.node.style.transform = ''; } else t.node.style.transform = `translate(${((at.x + 1) * w / 2).toFixed(1)}px, ${((1 - at.y) * h / 2).toFixed(1)}px) translate(-50%, -100%)`;
      }
      order.sort((a, b) => a.d - b.d); const used = { left: 0, right: 0 };
      for (const { t, edge } of order) { const home = edge ? sides[edge] : el; if (t.home !== home) { t.home = home; home.append(t.node); } t.node.hidden = !!edge && used[edge]++ >= ROWS; }
      const show = apart && can && calls; if (call.hidden === show) call.hidden = !show;
    },
    /// Nothing to show: off the street, or not online.
    clear() { for (const [id, t] of tags) drop(id, t); call.hidden = true; },
    destroy() { win.removeEventListener('pointerdown', onDown, true); win.removeEventListener('pointerup', onUp, true); el.remove(); },
  };
}
