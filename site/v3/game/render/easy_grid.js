/* How the table of easy.js is laid out, for it and for tools/npc/bake_poses.mjs, which makes it. */
/** What a pose is looked up by: how low he is (0.2 standing to 1), how far he leans (rad, + over his toes), how far the board is sideways (rad, as a skater with stance 1 slides). */
export const GRID = [[0.2, 0.4, 0.6, 0.8, 1], [-0.7, -0.35, 0, 0.35, 0.7], [-1.2, -0.7, -0.3, 0, 0.3, 0.7, 1.2]];
/** Pictures of one push. */
export const KEYS = 20;
/** Numbers of a pose: 17 joints, how his back bends (mem.bow), which way up his head is (mem.top). */
export const WIDE = 56;
