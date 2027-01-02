/* A page that will not be looked at any more but cannot go, because the page one looks at lives in a frame of it: San Francisco under the Overworld, on the way to another place (../overworld_lift.js). Nothing in it can be
   thrown away one by one, as everything still knows everything. So the memory is taken from under it: each long list of numbers that can be reached from the given things gives its bytes back and is empty from then on.
   Lists that only a function knows are not found; game/world/near.js, walls.js and roads.js name theirs as `lists`. No three.js. */
const LEAST = 16384; // bytes: shorter ones are not worth the trouble

/// Takes the bytes away from a buffer, whoever holds it. Shared ones and those of WebAssembly stay.
function empty(b) { try { if (b.transfer) b.transfer(0); else structuredClone(b, { transfer: [b] }); return true; } catch { return false; } }
const isPage = (o) => (typeof Node !== 'undefined' && o instanceof Node) || o.window === o || (typeof Promise !== 'undefined' && o instanceof Promise);

/// roots: where to begin. -> how many bytes were given back
export function letGo(...roots) {
  const seen = new Set(), open = [...roots], found = new Set(); let bytes = 0;
  while (open.length) {
    const o = open.pop(); if (!o || typeof o !== 'object' || seen.has(o)) continue; seen.add(o);
    if (ArrayBuffer.isView(o)) { if (o.buffer.byteLength >= LEAST) found.add(o.buffer); continue; } if (o instanceof ArrayBuffer) { if (o.byteLength >= LEAST) found.add(o); continue; }
    if (typeof ImageBitmap !== 'undefined' && o instanceof ImageBitmap) { o.close(); continue; } if (typeof HTMLCanvasElement !== 'undefined' && o instanceof HTMLCanvasElement) { o.width = o.height = 1; continue; } if (isPage(o)) continue;
    if (o instanceof Map) { for (const [k, v] of o) open.push(k, v); } else if (o instanceof Set) for (const v of o) open.push(v);
    if (Array.isArray(o)) { if (typeof o[0] !== 'number' && typeof o[0] !== 'string') for (const v of o) open.push(v); continue; }
    for (const k of Object.keys(o)) { let v; try { v = o[k]; } catch { continue; } if (v && typeof v === 'object') open.push(v); }
  }
  for (const b of found) { const n = b.byteLength; if (empty(b)) bytes += n; } return bytes;
}

/// Gives back all that a renderer has on the graphics card, at once. three.js's own dispose() for WebGPU takes several steps, which a page whose frame is being removed does not get to do. The page hears that the card is gone and has to know why.
export function dropChip(renderer) { try { if (renderer.forceContextLoss) renderer.forceContextLoss(); else if (renderer.backend?.device) renderer.backend.device.destroy(); else renderer.backend?.gl?.getExtension('WEBGL_lose_context')?.loseContext(); } catch (e) { console.warn('graphics memory:', e); } }
