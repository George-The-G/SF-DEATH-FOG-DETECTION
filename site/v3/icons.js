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
