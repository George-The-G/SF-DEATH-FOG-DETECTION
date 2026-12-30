/* The switch to WebGPU. gpu/map.js has decided which three.js the page gets: WebGPU for beta where it works, and by the word gpu= in the address. Without it nothing in this folder is loaded but this file. */
const way = globalThis.__gpu || ''; export const GPU = !!way;
const START = 8000; // ms a graphics chip may take to answer
/// Beta chose WebGPU by itself and it does not work here: the page starts again with today's renderer, and does so for a week. False when WebGPU was asked for in the address, or is not in use: then nothing happens.
export function fallBack(why) {
  if (way !== 'auto') return false; console.warn('WebGPU does not work here, back to WebGL:', why);
  let kept = false; try { localStorage.setItem('deathfog.nogpu', Date.now()); kept = localStorage.getItem('deathfog.nogpu') !== null; } catch { /* blocked */ }
  if (kept) location.reload(); else { const u = new URL(location.href); u.searchParams.set('gpu', '0'); location.replace(u.href); } return true;
}
/// The renderer of a page. opt as for THREE.WebGLRenderer.
export async function createRenderer(THREE, opt) {
  if (!GPU) return new THREE.WebGLRenderer(opt); const make = async () => (await import('./renderer.js')).createGPURenderer(THREE, opt, way === 'webgl');
  if (way !== 'auto') return make();
  let late; const slow = new Promise((_, no) => { late = setTimeout(() => no(new Error('no answer')), START); });
  try {
    if (!(await Promise.race([navigator.gpu.requestAdapter({ powerPreference: opt.powerPreference }), slow]))) throw new Error('no adapter');
    const r = await Promise.race([make(), slow]); if (r.gpu.name !== 'webgpu') throw new Error('no device'); return r; // three.js takes its own WebGL 2 fallback without a word, and that is slower than 0.160
  } catch (e) { fallBack(e); return new Promise(() => {}); /* the page is on its way out */ } finally { clearTimeout(late); }
}
