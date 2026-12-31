/* Runs first in the game's frame, before any script of the game: the address, the screen's rhythm, scripts to try, and a count of what is asked of the graphics chip. ride.js does the riding. */
(function () {
  var J = {}; try { J = JSON.parse(window.name) || {}; } catch (e) { /* opened by hand */ }
  var P = window.__phone = { id: J.id, spec: J.spec || {}, n: {}, post: function (m) { m.of = J.id; parent.postMessage(m, '*'); } }, spec = P.spec;
  if (spec.q && !location.search) { var S = URLSearchParams; window.URLSearchParams = class extends S { constructor(a) { super(a === location.search || a === undefined ? spec.q : a); } }; P.noAddress = true; }
  ['error', 'warn'].forEach(function (k) { var was = console[k]; console[k] = function () { was.apply(console, arguments); P.post({ log: k + ': ' + Array.prototype.map.call(arguments, function (a) { return String((a && a.message) || a); }).join(' ').slice(0, 300) }); }; });
  addEventListener('error', function (e) { P.post({ log: 'error: ' + (e.message || (e.target && (e.target.src || e.target.href))) }); }, true);
  addEventListener('unhandledrejection', function (e) { P.post({ log: 'promise: ' + String((e.reason && e.reason.message) || e.reason) }); });

  /* The outer page calls this when the test is over. Without it the game goes on in the page's own rhythm after its frame is gone, unseen and with all its memory: a few tests later the phone closes the page */
  var stop = [], devices = []; P.close = function () { stop.forEach(function (f) { f(); }); devices.forEach(function (d) { try { d.destroy(); } catch (e) { /* gone already */ } }); Object.keys(map).forEach(function (u) { URL.revokeObjectURL(map[u]); }); };
  if (window.GPUAdapter) { var ask = GPUAdapter.prototype.requestDevice; GPUAdapter.prototype.requestDevice = function () { return ask.apply(this, arguments).then(function (d) { devices.push(d); return d; }); }; }

  var real = window.fetch.bind(window);
  window.fetch = function (u, o) {
    var to = String((u && u.url) || u), href = new URL(to, document.baseURI).href.split(/[?#]/)[0], base = new URL('./', document.baseURI).href, f = href.indexOf(base) ? '' : href.slice(base.length), b = f && parent.__files.bytes(f);
    if (b) return Promise.resolve(new Response(b, { status: 200, headers: { 'content-type': /json$/.test(f) ? 'application/json' : 'application/octet-stream' } }));
    return /open-meteo\.com/.test(href) ? made().then(function (get) { return get(to); }) : real(u, o);
  };
  /* the forecast is made up, the same for every test: a published page cannot ask for one */
  var day = null; function made() { return day || (day = import(new URL('clouds/madeup.js', document.baseURI).href).then(function (m) { return m.forecast(spec.day || 'broken'); })); }

  try { var up = parent.__screen, off = parent.performance.timeOrigin - performance.timeOrigin; if (up) { var gone = false; window.requestAnimationFrame = function (f) { return gone ? 0 : up(function (t) { if (!gone) f(t + off); }); }; stop.push(function () { gone = true; }); P.shared = true; } } catch (e) { P.shared = false; }

  /* the game's files are in the page around this frame (bench.js). Every script becomes one from memory, with the addresses inside it those of the file; J.code has changed ones to try */
  var F = parent.__files, code = J.code || {}, map = {}, base = new URL('./', document.baseURI).href;
  F.names().filter(function (p) { return /\.js$/.test(p); }).forEach(function (p) {
    var url = base + p, abs = function (all, a, q, s) { return a + q + new URL(s, url).href + q; };
    var text = (code[p] || F.text(p)).replace(/(\bfrom\s*|\bimport\s*)(['"])(\.[^'"]+)\2/g, abs).replace(/\bimport\s*\(/g, '__load(' + JSON.stringify(url) + ', ').replace(/\bimport\.meta\.url\b/g, JSON.stringify(url));
    map[url] = URL.createObjectURL(new Blob([text, '\n//# sourceURL=' + url], { type: 'text/javascript' }));
  });
  window.__load = function (from, s) { return import(/^\.{0,2}\//.test(s) || s instanceof URL ? new URL(s, from).href : s); };
  Object.keys(code).forEach(function (p) { if (!map[base + p]) throw new Error('no such script: ' + p); }); P.code = Object.keys(code);
  var tag = document.createElement('script'); tag.type = 'importmap'; tag.textContent = JSON.stringify({ imports: map }); document.currentScript.after(tag);

  /* what is made anew and sent to the chip in a picture: counts, and the milliseconds the page waits for it */
  var n = P.n, add = function (k, v) { n[k] = (n[k] || 0) + v; }, size = function (d) { return (d && (d.byteLength !== undefined ? d.byteLength : 0)) || 0; };
  function hook(proto, name, key, weigh) { if (!proto || !proto[name]) return; var was = proto[name]; proto[name] = function () { var t = performance.now(), r = was.apply(this, arguments); add(key, 1); add(key + 'Ms', performance.now() - t); if (weigh) add(key + 'B', weigh.apply(null, arguments) || 0); return r; }; }
  if (window.GPUDevice) {
    hook(GPUDevice.prototype, 'createRenderPipeline', 'pipe'); hook(GPUDevice.prototype, 'createRenderPipelineAsync', 'pipeLater'); hook(GPUDevice.prototype, 'createShaderModule', 'shader'); hook(GPUDevice.prototype, 'createBuffer', 'buf', function (d) { return d.size; }); hook(GPUDevice.prototype, 'createTexture', 'tex'); hook(GPUDevice.prototype, 'createBindGroup', 'bind');
    hook(GPUQueue.prototype, 'writeBuffer', 'send', function (b, o, d, a, l) { return l !== undefined ? l * (d.BYTES_PER_ELEMENT || 1) : size(d); }); hook(GPUQueue.prototype, 'writeTexture', 'sendTex', function (a, d) { return size(d); }); hook(GPUQueue.prototype, 'copyExternalImageToTexture', 'sendTex'); hook(GPUQueue.prototype, 'submit', 'submit');
  }
  P.take = function () { var o = {}; for (var k in n) { if (n[k]) o[k] = Math.round(n[k] * 10) / 10; n[k] = 0; } return o; };
})();
