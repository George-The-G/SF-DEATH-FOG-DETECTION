/* Shared constants. Values here are part of the network and replay format: append, never change. */
export const TICK_HZ = 60;
export const DT = 1 / 60;
export const SLOW_EVERY = 6;              // traffic and NPCs step every 6th tick (10 Hz)
export const SLOW_DT = 0.1;
export const EVENT_DELAY = 12;            // ticks between sending an ordered event and everyone applying it (200 ms)

export const BTN = Object.freeze({ JUMP: 'jump', TRICK: 'trick', SLIDE: 'slide', BOOST: 'boost', GRAB: 'grab', RESPAWN: 'respawn', HORN: 'horn' });
export const STATE = Object.freeze({ RIDE: 0, AIR: 1, SLIDE: 2, MANUAL: 3, BAIL: 4, STOPPED: 5, BLOCKING: 6 });
export const KIND = Object.freeze({ CAR: 0, WAYMO: 1, BUS: 2, VAN: 3 });              // traffic.view().kind
export const DENSITY = Object.freeze([0, 300, 900, 1800]);                             // cars per density setting
export const STREAM = Object.freeze({ TRIPS: 1, LOOKS: 2, NPC: 3, WEATHER: 4, MODE: 5, SIGNALS: 6 });

/* Local happenings a body, score or mode reports through emit(type, a, b). For HUD, sound and effects; they never change another sim. */
export const EV = Object.freeze({
  JUMP: 1,            // a = take-off speed up (m/s)
  LAND: 2,            // a = impact (m/s), b = 1 clean, 0 sketchy
  BAIL: 3,            // a = speed
  PUSH: 4,
  TRICK: 5,           // a = trick id, b = points
  COMBO_BANK: 6,      // a = points banked, b = multiplier
  COMBO_LOST: 7,      // a = points lost
  SLIDE_ON: 8, SLIDE_OFF: 9,
  WALL_HIT: 10,       // a = impact (m/s)
  CAR_HIT: 11,        // a = impact (m/s), b = car id
  BOOST_ON: 12, BOOST_OFF: 13,
  RESPAWN: 14,
  HORN: 15,           // a = car id, or -1 for the player
  CHECKPOINT: 16,     // a = index
  START: 17, FINISH: 18, // FINISH: a = score, b = time in ms
  BLOCK_ON: 19,       // a = node, b = 1 palm, 2 finger
  BLOCK_OFF: 20,      // a = node
  BLOCK_SCORE: 21,    // a = points, b = multiplier
  PASS_SCORE: 22,     // a = points
  MANUAL_ON: 23, MANUAL_OFF: 24,
  PICKUP: 25, DROPOFF: 26, // bus modes: a = passengers, b = points
});

/* Ordered events that go through net.send and reach every device at the same tick. */
export const NET = Object.freeze({ OCCUPY: 'OCCUPY', VACATE: 'VACATE', BLOCK_ON: 'BLOCK_ON', BLOCK_OFF: 'BLOCK_OFF' });
