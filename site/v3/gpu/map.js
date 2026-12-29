/* gpu=1 or gpu=webgl in the address (see gpu/index.js): this page gets a three.js with the WebGPU renderer. The page loads this plain script ahead of its own import map; the first map wins. */
(function () {
  var at = 'https://cdn.jsdelivr.net/npm/three@0.187.0/', me = document.currentScript, s = document.createElement('script');
  s.type = 'importmap'; s.textContent = JSON.stringify({ imports: { three: new URL('three.js' + new URL(me.src).search, me.src).href, 'three/webgpu': at + 'build/three.webgpu.js', 'three/addons/': at + 'examples/jsm/' } }); me.after(s);
})();
