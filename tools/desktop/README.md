# The game as a program for Windows and Steam

One full-screen window around the website, so that Steam can start it from Big Picture and draw its overlay over it. It holds no part of the game: what changes on the website changes here.

```powershell
.\install.ps1        # into %USERPROFILE%\Games\<name>; again now and then, for a newer browser inside
.\add-to-steam.ps1   # once, with Steam closed
```

- **Name and addresses** are in `app/game.json`, and nowhere else. After a new name, install and add to Steam again: folder, program and library entry are called by it.
- **Menus** are the game's own. The page sees `deathFogApp` and adds "Play live" or "Play beta" and "Quit game" (`site/v3/desk.js`). The program starts with the version played last, but only stays with one whose page has those menus.
- **Always a way out:** hold View + Menu on one controller for 1.5 seconds, or Alt+F4. F11 leaves full screen, Ctrl+R loads again, Ctrl+F12 opens the developer tools.
- **Saves** are in `%USERPROFILE%\Games\skate-saves`, whatever the game is called. They are not the browser's.

## Why it is built this way

- Steam's overlay draws into the pictures of the process Steam started. Chromium draws in a process of its own, so under Steam the program runs with `in-process-gpu` and `disable-direct-composition`. Tried on George's PC on 2026-12-31 with Electron 45: the overlay shows. WebView2 (and so Tauri on Windows) can't do this.
- The overlay moves only when the page draws, and a map that stands still does not. Under Steam a picture is asked for 30 times a second.
- `autoplay-policy`: a controller's button does not count as the click that allows sound.
- The page gets four functions, and of the computer only what `MAY` in `app/places.js` names. Only the game's two addresses get them, and links to anywhere else open in the normal browser.

Tests: `node --test tests_js/desk.test.mjs`. By hand, without full screen, focus or sound, and with the overlay's switches: `"<name>.exe" --window --quiet --overlay`.
