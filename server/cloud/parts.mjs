/* What site/v3/game/wire.js loads for a session without drawing, named one by one because a Worker is bundled ahead of time. The test compares the two. */
import { loadWorld, createWorld } from '../../site/v3/game/world/index.js';
import { createBody } from '../../site/v3/game/sim/rider.js';
import { createScore } from '../../site/v3/game/sim/score.js';
import { createTraffic } from '../../site/v3/game/traffic/cars.js';
import { createNpc } from '../../site/v3/game/npc/skaters.js';
import * as roam from '../../site/v3/game/modes/roam.js';
import * as run from '../../site/v3/game/modes/run.js';
import * as freeskate from '../../site/v3/game/modes/freeskate.js';
import * as race from '../../site/v3/game/modes/race.js';
import * as group from '../../site/v3/game/modes/group.js';
import * as busCrazy from '../../site/v3/game/modes/bus_crazy.js';
import * as busLine from '../../site/v3/game/modes/bus_line.js';
import * as film from '../../site/v3/game/modes/film.js';
import * as filmCrew from '../../site/v3/game/modes/film_crew.js';
import * as filmFriend from '../../site/v3/game/modes/film_friend.js';
import * as car from '../../site/v3/game/modes/car.js';
import * as driveUp from '../../site/v3/game/modes/drive_up.js';
import * as rideAlong from '../../site/v3/game/modes/ride_along.js';
import { buildCity, levelIds } from '../relay/city.mjs';
export { cityIds } from '../relay/city.mjs';

export const F = { loadWorld, createWorld, createBody, createScore, createTraffic, createNpc, modes: [roam, run, freeskate, race, group, busCrazy, busLine, film, filmCrew, filmFriend, car, driveUp, rideAlong].sort((a, b) => a.meta.order - b.meta.order) };
const BASE = 'https://files/';

/// The city from the Worker's own static files (files.mjs puts them there).
const reader = (files) => async (url) => { const r = await files.fetch(url); if (!r.ok) throw new Error(`${url}: ${r.status}`); return r.arrayBuffer(); };
export const cityFrom = (files, more) => buildCity({ ...more, F, base: BASE, read: reader(files) });
export const levelsIn = (files) => levelIds({ base: BASE, read: reader(files) });
