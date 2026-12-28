"""Verify true LiDAR road camber preservation (roadshape.true_bank) and non-clipping bankQ packing."""
from __future__ import annotations

import json
import struct
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / "tools" / "game")]

try:
    import numpy as np

    from build_roads import BANK_Q, pack
    from roadshape import shape_roads
except ImportError as e:
    raise unittest.SkipTest(f"needs the map packages: {e}") from e


def _make_curved_edge():
    """Return a single curved 140m road edge + node positions for camber shaping tests."""
    s = np.linspace(0.0, 140.0, 71)
    theta = s / 45.0
    xy = np.column_stack([45.0 * np.sin(theta), 45.0 * (1.0 - np.cos(theta))])
    edge = {
        "a": 0, "b": 1, "xy": xy, "hw": 4.0, "cls": 2, "lf": 1, "lb": 1,
        "mph": 35, "name": "Test Rd", "flags": 0, "lvl": 0, "layer": 0,
    }
    pos = {0: xy[0].copy(), 1: xy[-1].copy()}
    return [edge], pos


def test_true_bank_preserves_steep_off_camber_and_ignores_cliff_wall():
    """true_bank=True should measure true interior asphalt camber (~10 deg = 0.176) without synthetic super_bank overwrite or edge cliff bleed."""
    edges, pos = _make_curved_edge()
    # Road bends toward +z (right); apply an OFF-CAMBER cross-slope (+0.176 toward right normal) across asphalt
    # plus a steep 40-deg cut-bank cliff starting outside 3.1 m from centerline.
    xy_ref = edges[0]["xy"]
    t_ref = np.gradient(xy_ref, axis=0)
    t_len = np.hypot(t_ref[:, 0], t_ref[:, 1])[:, None]
    r_ref = np.column_stack([-t_ref[:, 1] / t_len[:, 0], t_ref[:, 0] / t_len[:, 0]])

    def dem(x, z):
        x_a = np.asarray(x, dtype=float)
        z_a = np.asarray(z, dtype=float)
        out = np.zeros_like(x_a, dtype=float)
        for idx in np.ndindex(x_a.shape):
            dx = x_a[idx] - xy_ref[:, 0]
            dz = z_a[idx] - xy_ref[:, 1]
            k = int(np.argmin(dx * dx + dz * dz))
            lat = dx[k] * r_ref[k, 0] + dz[k] * r_ref[k, 1]
            # True asphalt camber +0.176 (10.0 deg), cliff jump beyond |lat| > 3.1m
            y = 100.0 + 0.176 * lat
            if lat > 3.1:
                y += 1.2 * (lat - 3.1)
            out[idx] = y
        return out

    shape_roads(
        edges, pos, dem,
        max_bank=0.25, smooth_m=8.0, smooth_plan=True,
        true_bank=True, bank_smooth_m=12.0,
    )
    mid_bank = edges[0]["pts"][15:-15, 3]
    # Synthetic mode would overwrite bend toward negative super_bank; true_bank must keep ~+0.176!
    assert float(np.median(mid_bank)) > 0.15, f"expected true off-camber ~+0.176, got {float(np.median(mid_bank)):.3f}"
    assert float(np.max(mid_bank)) < 0.22, f"cliff outside 3.1m bled into true_bank: max={float(np.max(mid_bank)):.3f}"


def test_pack_autoscales_bankq_above_9deg_and_keeps_default_below():
    """pack() preserves exact BANK_Q=1/800 below 0.158 and auto-scales bankQ cleanly for steeper true banking."""
    def _pack_with_bank(val: float):
        edges, pos = _make_curved_edge()
        nodes, arms, _, _ = shape_roads(edges, pos, lambda x, z: np.full_like(np.asarray(x, float), 50.0), max_bank=0.25)
        edges[0]["pts"][:, 3] = val
        # Minimal junction control fields expected by pack()
        for n in nodes:
            nodes[n]["ctl"] = 0
            nodes[n]["arm"] = [0] * len(arms[n])
        homes = [[] for _ in edges]
        buf, _, head, _ = pack(edges, nodes, pos, arms, homes, np.zeros((0, 2)), np.zeros(0, np.uint32))
        hl = struct.unpack_from("<I", buf, 4)[0]
        base = 8 + hl
        bank_arr = None
        for name, typ, off, n in head["arrays"]:
            if name == "bank":
                bank_arr = np.frombuffer(buf, np.int8, n, base + off)
        return head["bankQ"], bank_arr * head["bankQ"]

    q_norm, b_norm = _pack_with_bank(0.08)
    assert abs(q_norm - BANK_Q) < 1e-12
    assert np.allclose(b_norm, 0.08, atol=0.002)

    q_steep, b_steep = _pack_with_bank(0.21)
    assert q_steep > BANK_Q
    assert np.allclose(b_steep, 0.21, atol=0.003)


def load_tests(loader, tests, pattern):
    """Lets `python -m unittest` run the plain functions above too."""
    return unittest.TestSuite(unittest.FunctionTestCase(f) for name, f in sorted(globals().items()) if name.startswith("test_"))
