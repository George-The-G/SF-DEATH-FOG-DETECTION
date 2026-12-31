/* The city for the relay and the run checker, loaded from site/v3 exactly as the page loads it, so both compute the same worldId and weatherId. */
import { readFile } from 'node:fs/promises';
import { loadParts } from '../../site/v3/game/wire.js';
import { buildCity, cityIds, levelIds } from './city.mjs';

export const SITE = new URL('../../site/v3/', import.meta.url);
const DRAWING = ['city', 'roads', 'sky', 'fx', 'entities', 'trafficView', 'camera', 'input', 'menu', 'hud', 'audio']; // stand-ins: nothing here draws
const read = async (u) => { const b = await readFile(new URL(u)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };

/// The city of city.mjs, from disk. town = the small made-up map, for tests. newSkater, sim2: for a player who rides as him; the relay and the checker need no telling.
export async function loadCity({ town = false, newSkater = false, sim2 = false, falls = false, level = '', city = '', walls = true } = {}) { return buildCity({ F: await loadParts({ newSkater, sim2, falls, stub: town ? ['world', ...DRAWING] : DRAWING }), base: SITE.href, read, town, level, city, walls }); }
export { cityIds };
/// The ids of the levels that can be ridden with others; all: of every level.
export const levels = (all = false) => levelIds({ base: SITE.href, read, all });
