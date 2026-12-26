// Cloudflare Worker: Overworld on-demand track catalog + GitHub Actions dispatch proxy.
// Mirrors edge/cron-trigger (GH_DISPATCH_TOKEN secret never leaves Authorization header) and serves cached R2 tracks/catalog.json.

const TRACK_ID_RE = /^[a-z0-9][a-z0-9-]{1,63}$/;

function corsHeaders(request, env) {
  const origin = request.headers.get('Origin') || '';
  const allowed = String(env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
  return {
    'Access-Control-Allow-Origin': allowed.includes(origin) ? origin : 'null',
    Vary: 'Origin',
    'Cache-Control': 'no-store',
  };
}

function validateWaypoints(raw) {
  if (!Array.isArray(raw) || raw.length < 2 || raw.length > 12) return 'Expected 2 to 12 waypoints';
  const pts = [];
  for (const w of raw) {
    const parts = String(w).split(',').map((s) => Number(s.trim()));
    if (parts.length !== 2 || !Number.isFinite(parts[0]) || !Number.isFinite(parts[1])) return 'Invalid lat,lon coordinate';
    if (parts[0] < -85 || parts[0] > 85 || parts[1] < -180 || parts[1] > 180) return 'Coordinate out of range';
    pts.push(parts);
  }
  let spanKm = 0;
  for (let i = 1; i < pts.length; i++) {
    const [a0, o0] = pts[i - 1], [a1, o1] = pts[i];
    const kx = Math.cos(((a0 + a1) * 0.5) * Math.PI / 180) * 111.32;
    spanKm += Math.hypot((o1 - o0) * kx, (a1 - a0) * 110.57);
  }
  if (spanKm < 0.15) return 'Start and finish must be at least 150 m apart';
  if (spanKm > 45) return 'Route span exceeds 45 km limit';
  return null;
}

export async function handle(request, env, deps = {}) {
  const fetchFn = deps.fetch || fetch;
  const url = new URL(request.url);
  const cors = corsHeaders(request, env);
  const H = { ...cors, 'Content-Type': 'application/json' };
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: { ...cors, 'Access-Control-Allow-Methods': 'GET, POST', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '600' } });
  }

  const r2Base = String(env.R2_PUBLIC_URL || '').replace(/\/$/, '');

  if (url.pathname === '/api/catalog') {
    if (!r2Base) return new Response(JSON.stringify({ version: 1, tracks: [] }), { headers: H });
    const r = await fetchFn(`${r2Base}/tracks/catalog.json`, { headers: { 'Cache-Control': 'no-cache' } });
    return new Response(r.ok ? await r.text() : JSON.stringify({ version: 1, tracks: [] }), { headers: H });
  }

  if (url.pathname === '/api/status') {
    const id = url.searchParams.get('id') || '';
    if (!TRACK_ID_RE.test(id)) return new Response(JSON.stringify({ ok: false, error: 'bad track id' }), { status: 400, headers: H });
    if (r2Base) {
      const r = await fetchFn(`${r2Base}/tracks/${id}/meta.json`, { method: 'HEAD' });
      if (r.ok) return new Response(JSON.stringify({ ok: true, status: 'ready', id, baseUrl: `${r2Base}/tracks/${id}/` }), { headers: H });
    }
    return new Response(JSON.stringify({ ok: true, status: 'building', id }), { headers: H });
  }

  if (url.pathname === '/api/build' && request.method === 'POST') {
    if (cors['Access-Control-Allow-Origin'] === 'null') return new Response(JSON.stringify({ ok: false, error: 'unknown origin' }), { status: 403, headers: H });
    let body;
    try { body = await request.json(); } catch { return new Response(JSON.stringify({ ok: false, error: 'invalid JSON' }), { status: 400, headers: H }); }
    const id = String(body.id || '').trim();
    const name = String(body.name || id).replace(/[^\p{L}\p{N} .,'()&-]/gu, ' ').trim().slice(0, 80);
    if (!TRACK_ID_RE.test(id)) return new Response(JSON.stringify({ ok: false, error: 'invalid track id' }), { status: 400, headers: H });
    const err = validateWaypoints(body.waypoints);
    if (err) return new Response(JSON.stringify({ ok: false, error: err }), { status: 400, headers: H });

    // Deduplicate: if this exact coordinate slug is already compiled in R2, serve it immediately
    if (r2Base) {
      const hit = await fetchFn(`${r2Base}/tracks/${id}/meta.json`, { method: 'HEAD' });
      if (hit.ok) return new Response(JSON.stringify({ ok: true, status: 'ready', id, baseUrl: `${r2_base_url(r2Base, id)}` }), { headers: H });
    }

    if (!env.GH_DISPATCH_TOKEN) {
      return new Response(JSON.stringify({ ok: false, error: 'builder secret GH_DISPATCH_TOKEN not configured' }), { status: 503, headers: H });
    }
    const dispatchUrl = `https://api.github.com/repos/${env.REPO}/actions/workflows/${env.WORKFLOW || 'build-track.yml'}/dispatches`;
    const r = await fetchFn(dispatchUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.GH_DISPATCH_TOKEN}`,
        Accept: 'application/vnd.github+json',
        'User-Agent': 'deathfog-track-builder',
        'Content-Type': 'application/json',
        'X-GitHub-Api-Version': '2022-11-28',
      },
      body: JSON.stringify({
        ref: env.REF || 'v3-dev',
        inputs: {
          track_id: id,
          name,
          waypoints: body.waypoints.join(' '),
          lidar: body.lidar ? 'true' : 'false',
        },
      }),
    });
    if (r.status !== 204) {
      return new Response(JSON.stringify({ ok: false, error: `workflow dispatch failed (${r.status})` }), { status: 502, headers: H });
    }
    return new Response(JSON.stringify({ ok: true, status: 'queued', id }), { status: 202, headers: H });
  }

  return new Response(JSON.stringify({ ok: false, error: 'not found' }), { status: 404, headers: H });
}

function r2_base_url(r2Base, id) { return `${r2Base}/tracks/${id}/`; }

export default {
  fetch: (request, env) => handle(request, env),
};
