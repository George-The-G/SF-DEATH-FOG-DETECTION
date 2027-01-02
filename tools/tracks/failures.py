"""Why a build failed, and what George can do about it, in words for the page (site/v3/overworld_builds.js).

Every failure has a sentence that says why, one that says what to do, and the buttons that help:
again: try once more. maps: build it without the laser scan. ask: change the road on the page for asking. claude: nothing he can do, it is for Claude to fix."""
from __future__ import annotations

import re
from dataclasses import dataclass


@dataclass(frozen=True)
class Failure:
    """One failure: why, what to do, the buttons for that, and what the program itself said."""
    why: str
    do: str = ""
    acts: tuple[str, ...] = ()
    detail: str = ""

    def row(self) -> dict:
        """As it is kept with the road on the list."""
        return {"do": self.do, "acts": list(self.acts), "detail": self.detail}


class Failed(RuntimeError):
    """A build that failed. str() says why, .told has the rest."""

    def __init__(self, told: Failure):
        super().__init__(told.why)
        self.told = told


SILENT = "did not answer, twice."
LATER = "These servers are often busy for a few minutes. Try again later; nothing is wrong with your road."
BUG = "The level builder itself has a fault. Your road is fine."
CLAUDE = "You can't fix this one. Tell Claude in the project which level failed; the details are on this computer."
MOVE = "Open it in Ask, move the top or the bottom, and build it again."
DESCENT = re.compile(r"(above its start|above its lowest point)")

KNOWN = (
    ("USGS has no aerial photo", Failure("USGS has no aerial photo of this area, and no other photos may be used.", "This road can't become a level. USGS photos cover only the United States.")),
    ("No public USGS 3DEP EPT dataset", Failure("USGS has no laser scan of this road.", "Build it from maps instead. Trees and houses are then made up from maps, so they are less exact.", ("maps",))),
    ("Overpass fetch failed", Failure(f"The OpenStreetMap server {SILENT}", LATER, ("again",))),
    ("No drivable OSM roads", Failure("OpenStreetMap has no paved road here.", "Open it in Ask and put the top and the bottom on a paved public road.", ("ask",))),
    ("No connected street path", Failure("On OpenStreetMap no road connects the top with the bottom.", MOVE, ("ask",))),
    ("clear_road.mjs", Failure("A tree still stands in the road, and the builder could not move it.", CLAUDE, ("claude",))),
    ("No space left on device", Failure("The disk of this computer is full.", "Free some space, then try again.", ("again",))),
    ("WinError 112", Failure("The disk of this computer is full.", "Free some space, then try again.", ("again",))),
    ("PermissionError", Failure("A file of this level is open in another program.", "Close the tabs and programs that show this level, then try again.", ("again",))),
)
NO_ANSWER = re.compile(r"timed out|Timeout|URLError|ConnectionError|Connection(Reset|Aborted)|RemoteDisconnected|IncompleteRead|HTTP Error (429|5\d\d)")


def descent(text: str) -> Failure:
    """A road that is no descent (levels.descent_faults): moving its ends helps."""
    return Failure(text, "Open it in Ask and press \"Turn it around\"." if "its start. Swap" in text else MOVE, ("ask",))


def explain(log: str) -> Failure:
    """Why a build failed, from what it printed, or from the text of an error."""
    lines = [q.strip() for q in log.splitlines() if q.strip()]
    errors = [q for q in lines if re.match(r"[\w.]*(Error|Exception|Refused)\b", q)]
    last = errors[-1] if errors else (lines[-1] if lines else "It stopped without a word")
    if last.split(":")[0].endswith("Refused"):
        return descent(last.split(":", 1)[1].strip())
    if DESCENT.search(last):
        return descent(re.sub(r"^[\w.]*(Error|Exception): ", "", last))
    known = next((f for key, f in KNOWN if key in last), None)
    if known:
        return Failure(known.why, known.do, known.acts, last[:600])
    if NO_ANSWER.search(last):
        return Failure(f"A server with map data {SILENT}", LATER, ("again",), last[:600])
    return Failure(BUG, CLAUDE, ("claude", "again"), last[:600])
