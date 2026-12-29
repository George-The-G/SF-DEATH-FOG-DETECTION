# Split screen (on trial, beta only)

Up to four players on one computer, a controller each: `party.html` on beta's address. George's yes to the trial: 2026-12-29.

- **How it is built.** The page holds one frame per player, and each frame is the whole game (`index.html`), opened by the party's crew link. All of them are online players of the same crew on today's server, so friends elsewhere join by the same link or the QR code. A crew holds six, so two more beside four at one screen.
- **What a frame gets** (`sit()` in `site/v3/party.js`). `index.html` asks `parent.__party` before its first script. The frame then has a gamepad list with its own controller only, its own storage (name, jacket, last place; everything else is read from the player's usual settings and never written there), and a share of the sound. The game's own code does not know about seats, apart from `__seat.ratio()` in `streetRatio()` (`app.js`): each view draws fewer pixels.
- **Files.** `party_seats.js`: seats, screen layouts, storage. `party_qr.js`: the QR code. Tests: `tests_js/party.test.mjs`.
- **Controls.** A takes a seat, also in the middle of a game. Left or right: 2 × 2 or side by side. Menu starts. In the game a short press of Menu pauses that player's game, and holding it opens the party's panel. A seat whose controller is lost can be taken by any free controller with A.
- **Traps.** Moving a frame in the page loads it again, so views are ordered by style. A frame needs its size before its address, or the game draws nothing. The game ignores the first press of a controller it has not seen, so the page blinks the Guide button until it has.
- **Not in the trial.** A crew of eight, player hosting, levels other than San Francisco.
