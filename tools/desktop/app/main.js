// The game as a program: one full-screen window around the website, so that Steam can start it and draw its overlay over it. It holds no part of the game. README.md says why each switch is there.
const { app, BrowserWindow, Menu, ipcMain, session, shell } = require('electron');
const fs = require('fs'), path = require('path');
const { GAME, channelOf, isWeb, startAt, allowed, plainAgent } = require('./places.js');

const SAVES = process.env.DESKTOP_APP_DATA || path.join(app.getPath('home'), 'Games', 'skate-saves'); // not named after the game and not beside it: a new name keeps what was saved
const AWAY = path.join(__dirname, 'away.html');
const WINDOW = process.argv.includes('--window'), QUIET = process.argv.includes('--quiet'); // for tests: not full screen; without taking the focus, silent
const STEAM = !!process.env.SteamOverlayGameId || process.argv.includes('--overlay');
app.setName(GAME.name); fs.mkdirSync(SAVES, { recursive: true }); app.setPath('userData', SAVES);

// Steam draws its overlay into the pictures of the process it started. Chromium draws in a process of its own, past it, without these two.
if (STEAM) { app.commandLine.appendSwitch('in-process-gpu'); app.commandLine.appendSwitch('disable-direct-composition'); }
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required'); // a controller's button is no click: without this there is no sound
app.userAgentFallback = plainAgent(app.userAgentFallback);

const KEPT = path.join(app.getPath('userData'), 'program.json');
const kept = () => { try { return JSON.parse(fs.readFileSync(KEPT, 'utf8')).channel; } catch { return null; } };
const keep = (channel) => { try { fs.writeFileSync(KEPT, JSON.stringify({ channel })); } catch { /* it then starts with the first one */ } };
let win = null, channel = startAt(kept());

const load = () => win.loadURL(GAME[channel]).catch(() => { /* did-fail-load answers */ });
const ours = (e) => { const f = e.senderFrame; if (!f || f !== win?.webContents.mainFrame) return null; if (f.url.startsWith('file:')) return channel; return channelOf(f.url); };
ipcMain.on('desk:info', (e) => { const c = ours(e); e.returnValue = c ? { channel: c, name: GAME.name } : null; });
ipcMain.on('desk:play', (e, to) => { if (!ours(e) || !GAME[to] || (to !== 'live' && to !== 'beta')) return; channel = to; load(); });
ipcMain.on('desk:ready', (e) => { const c = ours(e); if (c) keep(channel = c); }); // only a version whose menus have the way back is where the next start begins
ipcMain.on('desk:quit', (e) => { if (ours(e)) app.quit(); });

function open() {
  win = new BrowserWindow({
    title: GAME.name, width: 1600, height: 900, fullscreen: !WINDOW, show: false, backgroundColor: '#0b1020', autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), backgroundThrottling: !QUIET /* hidden, the page has to know: it pauses, saves and looks for a newer version */ },
  });
  const page = win.webContents;
  if (QUIET) { page.setAudioMuted(true); win.showInactive(); } else { win.show(); win.focus(); }
  win.on('page-title-updated', (e) => e.preventDefault());

  // Links out of the game go to the normal browser
  page.setWindowOpenHandler(({ url }) => { if (channelOf(url)) win.loadURL(url).catch(() => {}); else if (isWeb(url)) shell.openExternal(url); return { action: 'deny' }; });
  const stay = (e) => { if (!e.isMainFrame || channelOf(e.url)) return; e.preventDefault(); if (isWeb(e.url)) shell.openExternal(e.url); };
  page.on('will-navigate', stay); page.on('will-redirect', stay); // a server's redirect too
  page.on('did-fail-load', (e, code, why, url, main) => { if (main && code !== -3 /* another page was asked for meanwhile */ && !url.startsWith('file:')) win.loadFile(AWAY); });
  let fell = 0; page.on('render-process-gone', (e, d) => { if (d.reason === 'clean-exit') return; const now = Date.now(); if (now - fell < 20000) win.loadFile(AWAY); else load(); fell = now; });
  page.on('before-input-event', (e, k) => {
    if (k.type !== 'keyDown') return;
    if (k.key === 'F11') { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); } else if (k.key === 'F5' || (k.control && k.key.toLowerCase() === 'r')) { page.reload(); e.preventDefault(); } else if (k.key === 'F12' && k.control) page.toggleDevTools();
  });
  // The overlay moves only when a picture is drawn, and a map or a menu that stands still draws none
  if (STEAM) { const t = setInterval(() => { if (!win.isDestroyed()) page.invalidate(); }, 33); win.on('closed', () => clearInterval(t)); }
  load();
}

if (!app.requestSingleInstanceLock()) app.quit(); else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.on('window-all-closed', () => app.quit());
  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    session.defaultSession.setPermissionRequestHandler((wc, what, answer, d) => answer(allowed(what, d.requestingUrl || wc.getURL())));
    session.defaultSession.on('will-download', (e, item) => { // clips and rides, as a browser saves them
      const dir = app.getPath('downloads'), { name, ext } = path.parse(path.basename(item.getFilename())); let to = path.join(dir, name + ext); for (let i = 1; fs.existsSync(to); i++) to = path.join(dir, `${name} (${i})${ext}`); item.setSavePath(to);
    });
    open();
  });
}
