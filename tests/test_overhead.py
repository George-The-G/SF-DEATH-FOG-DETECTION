"""Poles and wires out of laser points (tools/tracks/overhead.py)."""
import json
import unittest
from pathlib import Path

try:
    import numpy as np
    import pytest

    from tools.tracks import overhead as O
except ImportError as e:  # the release check has neither pytest nor the map packages
    raise unittest.SkipTest(f"needs pytest and the map packages: {e}") from e

TRACKS = Path(__file__).resolve().parents[1] / "site/v3/game/tracks"


def survey(poles, top=10.0, sag=0.0008, seed=3, posts=True):
    """Flat ground at 100 m with wires between poles, a post under each, a round tree and a high line on steel towers."""
    rng = np.random.default_rng(seed)
    g = np.column_stack([rng.uniform(-20, 220, 60_000), rng.uniform(-60, 60, 60_000), np.full(60_000, 100.0)])
    rows = [np.column_stack([g, np.full(len(g), 100), np.full(len(g), 2)])]

    def wire(a, b, h, bend):
        L = np.hypot(*(np.subtract(b, a)))
        t = np.sort(rng.uniform(0, 1, int(L * 3)))
        xz = np.outer(1 - t, a) + np.outer(t, b)
        return np.column_stack([xz + rng.normal(0, 0.03, xz.shape), 100 + h - bend * L * L * t * (1 - t) + rng.normal(0, 0.03, len(t))])

    air = [wire(a, b, top, sag) for a, b in zip(poles, poles[1:])]
    air += [np.column_stack([np.full(40, p[0]) + rng.normal(0, 0.08, 40), np.full(40, p[1]) + rng.normal(0, 0.08, 40), 100 + np.linspace(1.6, top, 40)]) for p in poles if posts]
    air.append(wire((-20.0, -50.0), (220.0, -45.0), 38.0, 0.0004))
    v = rng.normal(size=(4000, 3))
    air.append(v / np.linalg.norm(v, axis=1)[:, None] * 4 * rng.uniform(0.6, 1, (4000, 1)) + [40, 40, 108])
    a = np.concatenate(air)
    rows.append(np.column_stack([a, np.full(len(a), 50), np.full(len(a), 1)]))
    return np.concatenate(rows)


def test_finds_the_poles_and_only_the_low_wires():
    poles = [(0.0, 10.0), (60.0, 12.0), (115.0, 30.0), (180.0, 30.0)]
    net = O.find_overhead(survey(poles), [], lambda s: None)
    assert len(net["poles"]) == len(poles)
    for p in poles:
        d = min(np.hypot(q[0] - p[0], q[1] - p[1]) for q in net["poles"])
        assert d < 1.0
    assert len(net["wires"]) == 3
    assert all(abs(p[2] - 110) < 1 for p in net["poles"])  # tops, and nothing of the line at 138 m
    for w in net["wires"]:
        L = np.hypot(w[3] - w[0], w[5] - w[2])
        assert w[6] == pytest.approx(0.0008 * L * L / 4, abs=0.15)


def loose_ends(net):
    """Ends of wires that touch neither a pole nor a crossarm."""
    bad = []
    for w in net["wires"]:
        for x, y, z in (w[:3], w[3:6]):
            for p in net["poles"]:
                way = np.array([-np.sin(p[4]), -np.cos(p[4])])
                t = np.dot([x - p[0], z - p[1]], way)
                aside = np.hypot(*(np.array([x - p[0], z - p[1]]) - way * t))
                if aside < 0.05 and (abs(t) < 0.05 and y <= p[2] or any(abs(y - h) < 0.1 and abs(t) <= half for h, half in p[5])):
                    break
            else:
                bad.append((x, y, z))
    return bad


def test_every_wire_begins_and_ends_on_a_pole_or_its_crossarm():
    poles = [(0.0, 10.0), (60.0, 12.0), (115.0, 30.0), (180.0, 30.0)]
    one = survey(poles)
    both = [one]
    for side in (-1.4, 1.4):  # two more wires, on crossarms
        q = [np.array(p) + side * np.array([-0.2, 1.0]) for p in poles]
        more = survey([tuple(p) for p in q], top=9.0, seed=5, posts=False)
        both.append(more[(more[:, 4] == 1) & (more[:, 2] > 104) & (more[:, 2] < 109.5) & (np.hypot(more[:, 0] - 40, more[:, 1] - 40) > 6)])
    net = O.find_overhead(np.concatenate(both), [], lambda s: None)
    assert len(net["wires"]) >= 6 and any(p[5] for p in net["poles"])
    assert loose_ends(net) == []


def test_nothing_from_trees_alone():
    pts = survey([(0.0, 10.0), (60.0, 12.0)])
    tree = pts[(pts[:, 4] == 2) | (np.hypot(pts[:, 0] - 40, pts[:, 1] - 40) < 6)]
    assert O.find_overhead(tree, [], lambda s: None) == {"poles": [], "wires": []}


@pytest.mark.parametrize("level", [p.parent for p in TRACKS.glob("*/overhead.json")], ids=lambda p: p.name)
def test_poles_of_a_level_stand_beside_the_road(level):
    net = json.loads((level / "overhead.json").read_text())
    assert json.loads((level / "roads.json").read_text())["overhead"] == "overhead.json"
    assert loose_ends(net) == []
    spots = np.array([p[:2] for p in net["poles"]])
    for s in O.level_streets(level):
        if "node" in s or s["tunnel"] or s["bridge"]:
            continue
        p = np.asarray(s["pts"], float)
        a = np.r_[0, np.cumsum(np.hypot(*np.diff(p[:, :2], axis=0).T))]
        q = np.column_stack([np.interp(np.arange(0, a[-1], 0.5), a, p[:, c]) for c in range(3)])
        tree = O.cKDTree(q[:, :2])
        d = tree.query(spots)[0]
        assert (d > s["hw"] + 0.2).all()
        # and the wires hang high over the asphalt
        for w in net["wires"]:
            t = np.linspace(0, 1, 60)
            xz = np.outer(1 - t, [w[0], w[2]]) + np.outer(t, [w[3], w[5]])
            y = w[1] + (w[4] - w[1]) * t - 4 * w[6] * t * (1 - t)
            e, k = tree.query(xz)
            over = e < s["hw"]
            assert (y[over] - q[k[over], 2] > 3.5).all(), (w, y[over] - q[k[over], 2])


def test_a_street_wire_that_is_a_piece_of_a_long_line_goes_with_its_poles():
    from tools.tracks.overhead import without
    wire = [0, 20, 0, 100, 20, 0, 2.0]
    net = {"poles": [[0, 0, 0], [100, 0, 0], [0, 50, 0], [100, 50, 0]], "wires": [wire, [0, 20, 50, 100, 20, 50, 2.0]]}
    line = np.array([[x, 1.0, 18.5] for x in range(0, 101, 5)], float)
    got = without(net, line)
    assert got["wires"] == [net["wires"][1]] and got["poles"] == net["poles"][2:]
    assert without(net, np.zeros((0, 3))) == net
