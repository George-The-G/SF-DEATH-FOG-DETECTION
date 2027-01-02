/* The one pause screen: what stands on it and in which order, for San Francisco and every level, skating freely, on a run and in a vehicle (George, 2027-01-02). ../open/street.js puts it up and does what is tapped.
   Something new goes in here and nowhere else. What a place or moment does not have is left out; the rest keeps its order. Rule: docs/DESIGN_LANGUAGE.md, "One pause screen". Tests: tests_js/game/pause.test.mjs.
   Each has a place: 'main' the solid button, 'row' a line that leads somewhere and says at the right how it stands, 'tile' an icon in the line under them: what is done at once. */
/** c = {
      event: null while skating freely, or what one is on: { kind: 'skater' | 'car' | 'bus', up: on the way back up, reset: may be put back, skater: may open the skater page, quit: what leaving it is called }
      riding: a passenger on a bus while skating freely; update: the site has a newer version; top: a level, with a top to go back to; places: what the list of places to start from is called, '' without one
      reset, teach, clips, save, map, split, settings: is there such a thing here; teleport, screen, level, crew: what these say, '' without them; exit: the way out of the game, '' without one
      now: { places, me, tricks, crew, clips, level }: how each stands, in a word or two
    } -> [{ id, icon, label, at, value }] */
export function pauseItems(c) {
  const e = c.event, free = !e, board = free ? !c.riding : e.kind === 'skater', now = c.now || {};
  return [
    ['resume', 'resume', 'Resume', 'main'],
    ['update', 'again', c.update && 'Update', 'row'],
    ['off', 'out', c.riding && 'Get off', 'row'],
    ['places', 'drop', free && c.places, 'row'],
    ['teleport', 'teleport', c.teleport, 'row'],
    ['me', 'skater', (free || (board && e.skater)) && 'Skater', 'row'],
    ['tricks', 'tricks', board && c.teach && 'Tricks', 'row'],
    ['crew', 'friends', c.crew, 'row'],
    ['level', 'online', !c.riding && c.level, 'row'],
    ['clips', 'clips', c.clips && 'Clips', 'row'],
    ['screen', 'screen', c.screen, 'row'],
    ['split', 'split', free && !c.riding && c.split && 'Split screen', 'row'],
    ['up', 'map', free && !c.riding && c.map && 'Map', 'row'],
    free ? ['quit', c.exit === 'Map' ? 'map' : 'online', c.exit, 'row'] : ['quit', 'out', e.quit, 'row'],
    free ? ['top', 'top', c.top && 'To the top', 'tile'] : ['restart', e.up ? 'top' : 'again', e.up ? 'To the top' : 'Restart', 'tile'],
    ['respawn', 'reset', !c.riding && c.reset && (free || e.reset) && (board ? 'Reset' : `Reset ${e.kind}`), 'tile'],
    ['ride', 'save', board && c.save && 'Save ride', 'tile'],
    ['settings', 'settings', c.settings !== false && 'Settings', 'tile'],
    ['how', 'help', c.settings !== false && 'Help', 'tile'],
  ].filter(([, , label]) => label).map(([id, icon, label, at]) => ({ id, icon, label, at, value: String(now[id] ?? '') }));
}
