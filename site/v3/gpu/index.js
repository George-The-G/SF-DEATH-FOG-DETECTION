/* The switch to WebGPU. gpu/map.js has decided which three.js the page gets: WebGPU for beta where it works, and by the word gpu= in the address. Without it nothing in this folder is loaded but this file. */
const way = globalThis.__gpu || ''; export const GPU = !!way;
const START = 8000; // ms a graphics chip may take to answer
const NO = 'deathfog.nogpu'; let leaving = false;
/// Keep v on the device under NO (null: forget it) and start the page again, without the word gpu= in the address, which would win. word: what the address says instead where nothing can be kept, or for one visit only (v undefined).
function again(v, word) {
  leaving = true; let kept = false; if (v !== undefined) try { if (v === null) localStorage.removeItem(NO); else localStorage.setItem(NO, v); kept = localStorage.getItem(NO) === v; } catch { /* blocked */ }
  const u = new URL(location.href), was = u.searchParams.get('gpu'); if (kept) u.searchParams.delete('gpu'); else u.searchParams.set('gpu', word); if (u.searchParams.get('gpu') === was) location.reload(); else location.replace(u.href);
}
/// Beta chose WebGPU by itself and it does not work here: the page starts again with today's renderer, and does so for a week, or only for this visit (once). False when WebGPU was asked for in the address, or is not in use: then nothing happens.
export function fallBack(why, once = false) {
  if (way !== 'auto') return false; if (leaving) return true; console.warn('WebGPU does not work here, back to WebGL:', why); again(once ? undefined : String(Date.now()), '0'); return true;
}
/// The player's own choice, in the settings of the map and of the pause menu, on beta where the browser has WebGPU; else null. set() starts the page again.
export const engine = globalThis.__gpuPick ? { get: () => (GPU ? 'new' : 'old'), set: (v) => { if (!leaving && v !== engine.get()) again(v === 'old' ? 'chosen' : null, v === 'old' ? '0' : '1'); } } : null;
/// Counts pictures that could not be drawn. bad(e) -> true when it was the last straw and the page changes over; good() after each picture that was drawn.
export function straws(most = 60) { let n = 0; return { good() { n = 0; }, bad: (e) => ++n > most && fallBack(e) }; }
/// The renderer of a page. opt as for THREE.WebGLRenderer.
export async function createRenderer(THREE, opt) {
  if (!GPU) return new THREE.WebGLRenderer(opt); const out = () => new Promise(() => {}); // the page is on its way out
  let R; try { R = await import('./renderer.js'); } catch (e) { if (fallBack(e, true)) return out(); throw e; } // a bad connection says nothing about the device
  const make = () => R.createGPURenderer(THREE, opt, way === 'webgl'); if (way !== 'auto') return make();
  let late; const slow = new Promise((_, no) => { late = setTimeout(() => no(new Error('no answer')), START); });
  try {
    if (!(await Promise.race([navigator.gpu.requestAdapter({ powerPreference: opt.powerPreference }), slow]))) throw new Error('no adapter');
    const r = await Promise.race([make(), slow]); if (r.gpu.name !== 'webgpu') throw new Error('no device'); return r; // three.js takes its own WebGL 2 fallback without a word, and that is slower than 0.160
  } catch (e) { fallBack(e); return out(); } finally { clearTimeout(late); }
}
