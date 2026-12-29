/* Fills the published server with scripted players and says if it held: node load.mjs [--at https://deathfog-relay.<account>.workers.dev] [--n 20] [--sec 240] [--skater new|real] [--city <name>|beta].
   An object that runs out of memory is started anew. That shows as a session that begins again, lost connections, or "the checker stopped". */
import { execFile } from 'node:child_process';
import { appendFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { DEFAULT } from '../../site/v3/city/cities.js';
import { cityUrl } from '../../site/v3/game/net/server.js';

const opt = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; }, at = opt('at'), n = +opt('n', 20), sec = +opt('sec', 240), parts = 2, city = opt('city', '') === 'beta' ? DEFAULT.beta.replace('today', '') : opt('city', '');
const seen = []; let over = false; const status = () => fetch(cityUrl(`${at}/status`, city)).then((r) => r.json()).then((s) => seen.push(s), (e) => seen.push({ error: `${Math.round(performance.now() / 1000)} s: ${e.message} ${e.cause?.message ?? ''}` }));
const bots = (i) => new Promise((ok) => execFile(process.execPath, [fileURLToPath(new URL('../relay/bots.mjs', import.meta.url)), '--url', at.replace(/^http/, 'ws') + '/relay', '--n', n / parts, '--from', i * n / parts, '--sec', sec, ...(city ? ['--city', city] : []), ...(opt('skater') ? ['--skater', opt('skater')] : [])], { timeout: (sec + 120) * 1000 }, (e, out, err) => {
  try { ok(JSON.parse(out.slice(out.indexOf('{')))); } catch { ok({ failed: (err || (e && e.message) || out).slice(-600) }); }
}));
/* a session left over from the test of a publish just before still runs the old code, and is started anew in the middle of this one: wait until it is over, a minute after its last player */
const session = () => fetch(cityUrl(`${at}/status`, city)).then((r) => r.json()).then((s) => s.tick > 0, () => false); for (let i = 0; i < 20 && await session(); i++) await new Promise((d) => setTimeout(d, 5000));
(async () => { while (!over) { await status(); await new Promise((d) => setTimeout(d, 5000)); } })();
const got = await Promise.all([...Array(parts).keys()].map(bots)); over = true;
const ticks = seen.filter((s) => !s.error).map((s) => s.tick || 0), full = seen.reduce((a, s) => ((s.players || 0) >= (a.players || 0) ? s : a), {}), bad = [];
if (got.some((g) => g.failed)) bad.push('scripted players could not play: ' + got.map((g) => g.failed).filter(Boolean).join(' | '));
if (ticks.some((t, i) => i && t < ticks[i - 1])) bad.push('the session began again in the middle');
if ((full.players || 0) < n) bad.push(`only ${full.players || 0} of ${n} players were in at once`);
if (got.some((g) => Object.keys(g.said || {}).some((t) => /lost/i.test(t)))) bad.push('connections were lost');
if (got.some((g) => (g.notConfirmed || []).length)) bad.push('runs were not confirmed'); if (!got.some((g) => g.confirmed)) bad.push('no run was finished and confirmed');
if (seen.some((s) => s.resyncs)) bad.push('a player had a different city than the server');
if (seen.some((s) => s.error)) bad.push(`the server did not answer ${seen.filter((s) => s.error).length} times: ${seen.map((s) => s.error).filter(Boolean).join('; ')}`);
const text = `${bad.length ? 'It did not hold:\n- ' + bad.join('\n- ') : `It held: ${n} players for ${sec} seconds.`}\n\nServer when fullest: ${JSON.stringify(full)}\n\nPlayers: ${JSON.stringify(got, null, 1)}\n`;
console.log(text); if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, text); process.exit(bad.length ? 1 : 0);
