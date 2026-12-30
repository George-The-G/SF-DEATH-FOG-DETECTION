/* Which three.js this page gets, decided before any module loads. The page runs this plain script ahead of its own import map (the first map wins), on beta or with gpu= in the address:
     gpu=1 the WebGPU renderer, gpu=webgl its WebGL 2 fallback, gpu=0 three.js 0.160 as always; without the word beta takes WebGPU ('auto') where the browser has it.
   A device where WebGPU did not start, or kept losing the picture, is remembered for a week (gpu/index.js, fallBack) and gets 0.160 meanwhile. The benchmark of the map and the playgrounds (bench=, play=) keep 0.160: they read its pictures back. */
(function () {
  var q = new URLSearchParams(location.search), word = q.get('gpu'), beta = q.has('beta') && q.get('beta') !== '0', way = word === '1' || word === 'webgl' ? word : '';
  if (word === null && beta && navigator.gpu && !q.has('play') && (!q.has('bench') || q.get('bench') === 'ride')) {
    way = 'auto'; try { if (Date.now() - localStorage.getItem('deathfog.nogpu') < 7 * 864e5) way = ''; } catch (e) { /* nothing is kept here: fallBack puts gpu=0 in the address */ }
  }
  window.__gpu = way; if (!way) return;
  var at = 'https://cdn.jsdelivr.net/npm/three@0.187.0/', me = document.currentScript, s = document.createElement('script');
  s.type = 'importmap'; s.textContent = JSON.stringify({ imports: { three: new URL('three.js' + new URL(me.src).search, me.src).href, 'three/webgpu': at + 'build/three.webgpu.js', 'three/addons/': at + 'examples/jsm/' } }); me.after(s);
  [at + 'build/three.webgpu.js'].concat(['./renderer.js', './bridge.js', './glsl.js', './wgsl.js', './chunks.js', './objects.js', './pool.js', './fallback.js', './lost.js'].map(function (f) { return new URL(f, me.src).href; })).reverse().forEach(function (u) { var l = document.createElement('link'); l.rel = 'modulepreload'; l.href = u; s.after(l); }); // all at once, not one after the other
})();
