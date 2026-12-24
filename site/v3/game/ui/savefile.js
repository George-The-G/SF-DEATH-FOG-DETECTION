/* Hand the player a file. On a claude.ai page that goes through the page's downloads capability, which asks first; elsewhere it is a plain download. */
export function createFileSaver({ win = window, doc = win.document, what = 'Ride' /* what it calls the file */ } = {}) {
  const hosted = typeof win.claude?.use === 'function'; let api = null;
  if (hosted) win.claude.use('downloads').then((d) => { api = d; }, () => {});
  /// Call inside a tap. Resolves to what to tell the player.
  return async (filename, text) => {
    if (hosted) {
      if (!api) return 'Saving is not available here';
      try { await api.save({ filename, data: text }); return `${what} saved`; } catch (e) { console.warn('save ride:', e && (e.code || e.message)); return 'Not saved'; }
    }
    const url = win.URL.createObjectURL(new Blob([text], { type: 'application/json' })), a = doc.createElement('a'); a.href = url; a.download = filename; a.click(); setTimeout(() => win.URL.revokeObjectURL(url), 60000); return `${what} saved`;
  };
}
