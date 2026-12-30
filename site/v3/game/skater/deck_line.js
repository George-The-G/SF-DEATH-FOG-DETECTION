/* How the wood of a deck runs from nose to tail, seen from the side: rocker or camber, and the micro drop. The one place that says so, for the picture (render/board.js) and the deck model (tools/gear-lab/deck.mjs). No DOM, deterministic.
     const L = deckLine(build); L.at(x)   how high the wood stands (mm) at x mm ahead of the middle between the trucks, over a deck that is flat there. Kicks and concave come on top.
   Rocker is one smooth dip: `rocker` mm deep at `rockAt`, and `rockF` ahead and `rockR` behind of that it has run out (inches). The two sides may differ, it may run on past the trucks, and below 0 it is camber.
   The trucks sit on flat, level mounts however the wood runs there (George, 2026-12-29 and 30), so heights are counted from the line through the two mounts, and `level` says where wood is cut away or left standing for them. */
import { cos, PI } from '../core/dmath.js';

const IN = 25.4, clamp = (v, a, b) => Math.min(b, Math.max(a, v));
/** mm from the closest bolts to the two ends of a baseplate, and to its middle; how thick the wood is, and how much of it a mount leaves at least. */
export const MOUNT = { from: -13, to: 67, mid: 27 }, WOOD = 11, LEFT = 2;
/** Where a rocker and a micro drop are on a deck nobody said it for: all of the wood between the trucks (in). */
export const usualLine = (wb) => ({ rockAt: 0, rockF: Math.floor((wb / 2 - 0.47) * 4) / 4, rockR: Math.floor((wb / 2 - 0.47) * 4) / 4, dropLen: Math.floor((wb - 1.5) * 4) / 4, dropAt: 0 });

export function deckLine(build) {
  const b = { ...usualLine(build.wb), rocker: 0, micro: 0, flush: 0, ...build }, inner = (b.wb * IN) / 2, low = b.rockAt * IN, ahead = Math.max(1, b.rockF * IN), behind = Math.max(1, b.rockR * IN);
  const bend = (x) => { if (!b.rocker) return 0; const u = x > low ? (x - low) / ahead : (low - x) / behind; const c = u < 1 ? cos((PI * u) / 2) : 0; return -b.rocker * c * c || 0; };
  /* a mount is cut level as high as the wood goes over the plate, so that nothing has to be filled up; where that would cut through the deck it is lower, and the gap is filled */
  const mount = (s) => { let hi = -Infinity, lo = Infinity; for (let i = 0; i <= 16; i++) { const y = bend(s * (inner + MOUNT.from + ((MOUNT.to - MOUNT.from) * i) / 16)); hi = Math.max(hi, y); lo = Math.min(lo, y); } return Math.min(hi, lo + WOOD - LEFT - b.flush); };
  const f = mount(1), r = mount(-1), span = 2 * (inner + MOUNT.mid), flat = (x) => -(r + ((f - r) * (x + span / 2)) / span) || 0;
  const mid = b.dropAt * IN, half = (b.dropLen * IN) / 2, drop = (x, wide = 10) => { if (!b.micro) return 0; const t = clamp((half - Math.abs(x - mid)) / wide + 0.5, 0, 1); return -b.micro * t * t * (3 - 2 * t); };
  return {
    /// Rocker alone; the same deck without it (the straight line it is measured from); the micro drop alone, its step `wide` mm long.
    bend: (x) => bend(x) + flat(x), flat, drop,
    at: (x) => bend(x) + flat(x) + drop(x),
    /// mm: where the rocker is deepest and where it has run out; where the drop's two edges are.
    low, ends: [low + ahead, low - behind], edges: [mid + half, mid - half],
  };
}
