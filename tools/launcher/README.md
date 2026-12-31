# PC launcher

A full-screen "Live, Beta or Split screen?" screen for Windows and Steam Big Picture. It opens the
websites in Edge, so there is nothing to update when the game changes.

```powershell
.\build.ps1          # builds into %USERPROFILE%\Games\DeathFogLauncher
.\add-to-steam.ps1   # once, with Steam closed
```

- Controller: stick or d-pad to choose, A to play, B to quit.
- Split screen (beta): each player presses A on their own controller to take a seat,
  then Menu starts.
- Keyboard and mouse: arrows and Enter, Esc to quit, or click.
- To leave the game: hold View + Menu for 1.5 seconds, or press Alt+F4.
- To change an address without rebuilding, put `links.txt` next to the exe with lines
  like `BETA=https://...` or `LIVE=https://...` (also `SPLIT SCREEN=https://...`).

The launcher uses its own Edge profile (`edge-profile` next to the exe), so the game's
saved settings stay apart from everyday browsing.
