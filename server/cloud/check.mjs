/* Replays finished runs for the relay, in a Worker without a public address. See relay.mjs. */
import { DurableObject } from 'cloudflare:workers';
import { checkRun } from '../relay/check.mjs';
import { cityFrom } from './parts.mjs';

/* The map of the last run, for all objects that Cloudflare keeps in one Worker: they share its 128 MB, and one that was put to sleep and comes back would otherwise load the city a second time beside the first.
   The one before is let go before the next is loaded. */
let held = null;
function mapFor(files, { level = '', city = '' }) {
  const key = `${city}|${level}`; if (held?.key === key) return held; held = null;
  const mine = held = { key, cache: {}, town: cityFrom(files, { level, city }) }; mine.town.catch(() => { if (held === mine) held = null; }); return mine;
}
export class Checker extends DurableObject {
  async check(job) {
    const { town: coming, cache } = mapFor(this.env.FILES, job), town = await coming; try { return checkRun(town, job, cache); } catch (e) { return { ok: false, why: `replay failed: ${e.message}` }; }
  }
}
export default { fetch: () => new Response('Not found', { status: 404 }) };
