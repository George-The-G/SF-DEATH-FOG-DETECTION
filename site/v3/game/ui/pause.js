/* The one pause screen: what stands on it and in which order, for San Francisco and every level, skating freely, on a run and in a vehicle (George, 2027-01-02). ../open/street.js puts it up and does what is tapped.
   A button for something new goes in here and nowhere else. What a place or moment does not have is left out; the rest keeps its order. Rule: docs/DESIGN_LANGUAGE.md, "One pause screen". Tests: tests_js/game/pause.test.mjs. */
/** c = {
      event: null while skating freely, or what one is on: { kind: 'skater' | 'car' | 'bus', up: on the way back up, reset: may be put back, skater: may open the skater page, quit: what leaving it is called }
      riding: a passenger on a bus while skating freely; update: the site has a newer version; top: a level, with a top to go back to; places: what the list of places to drop in at is called, '' without one
      reset, teach, clips, save, map, split: is there such a thing here; teleport, screen, level, crew: what these say, '' without them; exit: the way out of the game, '' without one
    } -> [{ id, icon, label, primary }] for showPanel (menu.js), which writes Online and the name itself */
export function pauseItems(c) {
  const e = c.event, free = !e, board = free ? !c.riding : e.kind === 'skater';
  return [
    ['resume', 'resume', 'Resume'],
    ['update', 'again', c.update && 'Update'],
    free ? ['top', 'top', c.top && 'To the top'] : ['restart', e.up ? 'top' : 'again', e.up ? 'To the top' : 'Restart'],
    ['places', 'drop', free && c.places],
    ['off', 'out', c.riding && 'Get off'],
    ['respawn', 'reset', !c.riding && c.reset && (free || e.reset) && (board ? 'Reset' : `Reset ${e.kind}`)],
    ['teleport', 'teleport', c.teleport],
    ['me', 'skater', (free || (board && e.skater)) && 'Skater'],
    ['screen', 'screen', c.screen],
    ['level', 'online', !c.riding && c.level],
    ['crew', 'friends', c.crew],
    ['tricks', 'tricks', board && c.teach && 'Tricks'],
    ['clips', 'clips', c.clips && 'Clips'],
    ['ride', 'save', board && c.save && 'Save'],
    ['split', 'split', free && !c.riding && c.split && 'Split screen'],
    ['online', 'online', 'Online'],
    ['up', 'map', free && !c.riding && c.map && 'Map'],
    free ? ['quit', c.exit === 'Map' ? 'map' : 'online', c.exit] : ['quit', 'out', e.quit],
  ].filter(([, , label]) => label).map(([id, icon, label]) => ({ id, icon, label, ...(id === 'resume' ? { primary: true } : {}) }));
}
