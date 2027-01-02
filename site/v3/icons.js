// Pill play-button icons for SF Death Fog v3.
// viewBox 0 0 46 24: [themed line-art glyph, ~24 wide] [6-7 px gap] [rounded play triangle or pause bars, 14 wide, 18 tall].
// stroke-based, currentColor, stroke 1.75, round caps/joins, aria-hidden. CSS `color` recolours / hovers / disables.
// Use: btn.querySelector('.ic').innerHTML = ICON_SKATE_PLAY;  CSS: .pb svg{height:24px;width:auto}

const open = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 46 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">';
const svg = (body) => open + body + '</svg>';

const TRI = '<path d="M32 5.2Q32 3 34 4.2L44 10.8Q46 12 44 13.2L34 19.8Q32 21 32 18.8Z" fill="currentColor" fill-opacity=".15"/>';
const BARS = '<path d="M33.5 4.5V19.5M42.5 4.5V19.5" stroke-width="2.4"/>';

// Skateboard, side view: kicked deck, two trucks, two wheels (shifted down to centre on the 24 px row)
const BOARD = '<g transform="translate(-1 1.2)"><path d="M2 7.5Q3 12 7 12H21Q25 12 26 7.5"/><circle cx="8" cy="17.5" r="2.5"/><circle cx="20" cy="17.5" r="2.5"/></g>';
// Cloud outline
const CLOUD = '<path d="M5.5 20.5a4.6 4.6 0 0 1-.55-9.2 6.8 6.8 0 0 1 12.9-1.3A5.3 5.3 0 0 1 19 20.5Z" transform="translate(.8 .2)"/>';

export const ICON_SKATE_PLAY = svg(BOARD + TRI);
export const ICON_FOG_PLAY = svg(CLOUD + TRI);
export const ICON_FOG_PAUSE = svg(CLOUD + BARS);
/* Bare view (ui/bare.css): plain 24 px line icons, one weight, no fill except play */
const line = (body) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${body}</svg>`;
export const ICON_PLAY = line('<path d="M8 5.5v13l10-6.5z" fill="currentColor"/>');
export const ICON_PAUSE = line('<path d="M8.5 6v12M15.5 6v12" stroke-width="3"/>');
export const ICON_FOG = line('<path d="M6 15a4 4 0 0 1 .3-8 5.6 5.6 0 0 1 10.6 1.2A3.5 3.5 0 0 1 18 15M4 19h11M18.5 19H20"/>');
export const ICON_WORLD = line('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c5 5 5 13 0 18M12 3c-5 5-5 13 0 18"/>');
export const ICON_SKATER = line('<circle cx="13" cy="4.5" r="2"/><path d="M12.5 8l-2.5 5 4 2 .5 4M12.5 8l4 2.5M12 8.5l-4.5 1M4 19.5q1 1.5 3 1.5h10q2 0 3-1.5"/>');
export const ICON_LAYERS = line('<path d="M12 4l9 5-9 5-9-5zM3.5 13.5L12 18l8.5-4.5"/>');
export const ICONS = { ICON_SKATE_PLAY, ICON_FOG_PLAY, ICON_FOG_PAUSE };
/* In front of a word in the game's menus (game/ui/menu.js), by what the button does */
export const MENU_ICONS = {
  resume: ICON_PLAY,
  reset: line('<path d="M5 5v5h5M5.5 10A7.5 7.5 0 1 1 4.6 14"/>'),
  again: line('<path d="M19 5v5h-5M18.5 10A7.5 7.5 0 1 0 19.4 14"/>'),
  drop: line('<path d="M12 4v9M7.5 9L12 13.500 16.500 9M4 20c3-3.500 5-3.500 8-3.500s5 0 8 3.500"/>'), // where to drop in
  top: line('<path d="M12 20V8M6.5 13.5L12 8l5.5 5.5M5 4h14"/>'),
  skater: ICON_SKATER,
  tricks: line('<path d="M12 4l2.4 5 5.6.7-4.1 3.8 1.1 5.5-5-2.8-5 2.8 1.1-5.5L4 9.700l5.600-.7z"/>'),
  friends: line('<circle cx="9" cy="8" r="3"/><path d="M3.5 19c.5-3.500 2.500-5 5.500-5s5 1.500 5.500 5M15.500 5.500a3 3 0 0 1 0 5M17 14.300c2 .6 3.200 2.200 3.500 4.700"/>'),
  teleport: line('<path d="M17 20.500c-2.700-2.800-4-4.800-4-6.700a4 4 0 0 1 8 0c0 1.900-1.300 3.900-4 6.700z"/><path d="M17 13.800v.1M3 12.500a8 8 0 0 1 12.500-6.600M15.800 2.500v3.700h-3.700"/>'),
  run: line('<path d="M6 21V4M6 5c4-2.500 7 2.500 12 0v8c-5 2.500-8-2.500-12 0"/>'),
  race: line('<path d="M5 6l5 6 -5 6M12 6l5 6-5 6"/>'),
  car: line('<path d="M4 16v-3.500l2-1 2-4.500h7.500l2.500 4.500 2.500 1V16zM7 11.500h10.500"/><circle cx="7.500" cy="16.500" r="1.800"/><circle cx="16.500" cy="16.500" r="1.800"/>'),
  bus: line('<path d="M4 6h16v11H4zM4 12h16M9.300 6v6M14.700 6v6"/><circle cx="8" cy="17.500" r="1.800"/><circle cx="16" cy="17.500" r="1.800"/>'),
  clips: line('<path d="M4 6h16v12H4zM8.500 6v12M15.500 6v12M4 12h4.500M15.500 12H20"/>'),
  save: line('<path d="M12 4v11M7 10.500l5 5 5-5M5 20h14"/>'),
  screen: line('<path d="M3 5h18v14H3zM12 5v14"/>'),
  online: ICON_WORLD,
  split: line('<path d="M3 5h18v14H3zM12 5v14M3 12h18"/>'),
  name: line('<path d="M4 20l1-4L16.500 4.500l3 3L8 19zM14 7l3 3"/>'),
  out: line('<path d="M13 4H5v16h8M10 12h10M16 8l4 4-4 4"/>'),
  map: line('<path d="M9 5L3.500 7.500v12L9 17l6 2.500 5.500-2.500V5L15 7.500zM9 5v12M15 7.500v12"/>'),
  settings: line('<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>'),
  camera: line('<path d="M4 8h3l1.5-2.5h7L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>'),
  more: line('<path d="M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7"/>'),
  less: line('<path d="M19 11h-6V5M13 11l7-7M5 13h6v6M11 13l-7 7"/>'),
  help: line('<circle cx="12" cy="12" r="9"/><path d="M9.500 9.500a2.500 2.500 0 1 1 3.500 2.300c-.7.3-1 .8-1 1.700M12 16.800v.1"/>'),
};
/* The parts of a board, on the workbench of the skater page (game/open/bench.js) */
export const PART_ICONS = {
  deck: line('<path d="M3 12c0-2.500 1.800-3.500 4-3.500h10c2.200 0 4 1 4 3.500s-1.800 3.500-4 3.500H7c-2.200 0-4-1-4-3.500zM7 11v2M9 11v2M15 11v2M17 11v2"/>'),
  trucks: line('<path d="M8.500 6h7M12 6v5M7 14.500l5-3.500 5 3.500zM5 14.500h14"/><path d="M2.500 11.500h3v6h-3zM18.500 11.500h3v6h-3z"/>'),
  bushings: line('<path d="M7 4.500h10l-1.500 6h-7zM8.500 13.500h7l1.500 6H7zM5.500 12h13"/>'),
  wheels: line('<circle cx="12" cy="12" r="8.500"/><circle cx="12" cy="12" r="3"/>'),
  ride: line('<path d="M5 20v-6a7 7 0 0 1 14 0v3M15.500 14l3.500 3.500 3-3.500"/>'),
};
