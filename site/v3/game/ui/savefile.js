/* Hand the player a file. On a claude.ai page that goes through the page's downloads capability, which asks first; on a phone through the share sheet (an iPhone may open a download as a page whose address works nowhere else); elsewhere it is a plain download. */
export function createFileSaver({ win = window, doc = win.document, what = 'Ride' /* what it calls the file */ } = {}) {
  const hosted = typeof win.claude?.use === 'function'; let api = null;
  if (hosted) win.claude.use('downloads').then((d) => { api = d; }, () => {});
  const touch = !!win.matchMedia?.('(pointer: coarse)').matches;
  /* a File the phone can share, or null. JSON goes as .txt, which every browser shares and every chat takes */
  const shareable = (filename, text) => {
    if (!touch || !win.navigator?.canShare) return null;
    try { const f = typeof text === 'string' ? new win.File([text], `${filename}.txt`, { type: 'text/plain' }) : text; return win.navigator.canShare({ files: [f] }) ? f : null; } catch { return null; }
  };
  /// text: a string (JSON), or a File. Call inside a tap. Resolves to what to tell the player.
  return async (filename, text) => {
    if (hosted) {
      if (!api) return 'Saving is not available here';
      try { await api.save({ filename, data: text }); return `${what} saved`; } catch (e) { console.warn('save ride:', e && (e.code || e.message)); return 'Not saved'; }
    }
    const f = shareable(filename, text);
    if (f) try { await win.navigator.share({ files: [f] }); return `${what} shared`; } catch (e) { if (e && e.name === 'AbortError') return 'Not saved'; console.warn('share:', e && (e.name || e.message)); }
    const url = win.URL.createObjectURL(typeof text === 'string' ? new Blob([text], { type: 'application/json' }) : text), a = doc.createElement('a'); a.href = url; a.download = filename; a.click(); setTimeout(() => win.URL.revokeObjectURL(url), 60000); return `${what} saved`;
  };
}
