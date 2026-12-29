/* The switch to WebGPU: gpu=1 in the address (gpu=webgl tries the WebGL 2 fallback of the same renderer). gpu/map.js then gives the page a newer three.js, before any module loads. Without it nothing in this folder is loaded but this file. */
const word = /[?&]gpu=(1|webgl)(?:&|$)/.exec(typeof location === 'undefined' ? '' : location.search); export const GPU = !!word;
/// The renderer of a page. opt as for THREE.WebGLRenderer.
export async function createRenderer(THREE, opt) { if (!GPU) return new THREE.WebGLRenderer(opt); return (await import('./renderer.js')).createGPURenderer(THREE, opt, word[1] === 'webgl'); }
