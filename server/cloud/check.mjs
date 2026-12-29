/* Replays finished runs for the relay, in a Worker without a public address. See relay.mjs. */
import { DurableObject } from 'cloudflare:workers';
import { checkRun } from '../relay/check.mjs';
import { cityFrom } from './parts.mjs';

export class Checker extends DurableObject {
  town = null; cache = {};
  async check(job) {
    this.town ||= cityFrom(this.env.FILES, { level: job.level || '', city: job.city || '' }).catch((e) => { this.town = null; throw e; });
    const town = await this.town; try { return checkRun(town, job, this.cache); } catch (e) { return { ok: false, why: `replay failed: ${e.message}` }; }
  }
}
export default { fetch: () => new Response('Not found', { status: 404 }) };
