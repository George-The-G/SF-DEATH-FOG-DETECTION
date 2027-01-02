// What the game's page gets from the program: site/v3/desk.js is the other side.
const { contextBridge, ipcRenderer } = require('electron');

const info = ipcRenderer.sendSync('desk:info'); // null unless this page is the game or the program's own
if (info) contextBridge.exposeInMainWorld('deathFogApp', {
  channel: info.channel, name: info.name,
  play: (channel) => ipcRenderer.send('desk:play', String(channel)),
  quit: () => ipcRenderer.send('desk:quit'),
  ready: () => ipcRenderer.send('desk:ready'),
});

/* The way out that always works, also on a page without the menus: View + Menu held on one controller. Counted only while the window has the focus, so not behind Steam's overlay. */
const HOLD = 1500; let since = 0;
setInterval(() => {
  const held = document.hasFocus() && [...navigator.getGamepads()].some((g) => g && g.buttons[8]?.pressed && g.buttons[9]?.pressed);
  if (!held) since = 0; else if (!since) since = Date.now(); else if (Date.now() - since > HOLD) { since = Infinity; ipcRenderer.send('desk:quit'); }
}, 100);
