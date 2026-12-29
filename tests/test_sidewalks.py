"""The city's list of sidewalk widths (tools/game/sidewalks.py)."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from microclimate.live.roadnet import X0, Y0  # noqa: E402
from tools.game.sidewalks import pack, pieces  # noqa: E402


def block(side, feet, a=(0, 0), b=(100, 0)):
    return {"side": side, "sidewalk_f": str(feet), "shape": {"type": "LineString", "coordinates": [a, b]}}


def plain(e, n):  # metres east and north of the game's corner
    return [X0 + v for v in e], [Y0 + v for v in n]


def test_a_width_lands_on_its_own_side_whichever_way_the_block_was_drawn():
    for a, b in [((0, 0), (100, 0)), ((100, 0), (0, 0))]:
        got = pieces([block("N", 10, a, b), block("S", 15, a, b)], plain)
        assert got == {(0, 0, 1000, 0): [30, 46]}  # to the east, north is on the left


def test_both_sides_one_unknown_and_one_that_varies():
    assert pieces([block("Both", 12)], plain) == {(0, 0, 1000, 0): [37, 37]}
    assert pieces([block("Both", 0), block("Both", -9), block(None, "")], plain) == {}


def test_the_file_holds_what_the_page_reads():
    raw = pack({(1, -2, 3, 4): [30, 0]})
    assert raw[:4] == b"SFSW" and len(raw) == 8 + 16 + 2 and raw[-2:] == bytes([30, 0])
