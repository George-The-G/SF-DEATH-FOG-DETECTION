"""Spike: write pruned trees as bytes, and list the roof pieces that a phone would draw."""
import struct

import brotli
import numpy as np

from fit import FLAT, ROUND, S, prune


def varint(x):
    out = b""
    while x > 127:
        out += bytes([x & 127 | 128]); x >>= 7
    return out + bytes([x])


def pack(trees, plain=False):
    """Separate streams (places, ops, cuts, heights, rises), each with its length, then brotli. -> bytes."""
    ops, cuts, hs, rs, head = b"", b"", b"", b"", b""
    trees = sorted(trees, key=lambda t: (int(t["lo2"][0] // 100), t["lo2"][1]))
    px = py = 0
    zz = lambda v: varint(v * 2 if v >= 0 else -v * 2 - 1)

    def walk(n):
        nonlocal ops, cuts, hs, rs
        if "k" in n:
            ops += bytes([8 + n["x"]]); cuts += varint(n["p"] - n["r"][0 if n["x"] == 0 else 2])
            for k in n["k"]: walk(k)
        else:
            ops += bytes([n["t"]])
            if n["t"]: hs += struct.pack("<H", round(n["a"] * 10))
            if n["t"] > 1: rs += zz(round(n["b"] * 5))
    for t in trees:
        x, y = (round(v / .25) for v in t["lo2"])
        head += zz(x - px) + zz(y - py) + bytes([round(t["ang"] / np.pi * 256) & 255]) + varint(t["n"][0]) + varint(t["n"][1]) + struct.pack("<H", max(0, round(t["base"] * 10)))
        px, py = x, y
        walk(t["tree"])
    hh = np.frombuffer(hs, "u1").reshape(-1, 2).T.tobytes() if hs else b""
    out = b"".join(struct.pack("<I", len(s)) + s for s in (head, ops, cuts, hh, rs))
    return out if plain else brotli.compress(out, quality=11)


def pack_solids(trees, D):
    """The part after a square's recipes, for the game: how many solids, then for each the building (its place in pack()'s order, from the one before), east and north from the building's corner,
    both half sizes, turn, height at the rim, how much higher the top is (0.5 m steps), and share + 17 x roundness + 102 x profile. D: {id: {"S": rows of solids.py}}"""
    zz = lambda v: varint(v * 2 if v >= 0 else -v * 2 - 1); trees = sorted(trees, key=lambda t: (int(t["lo2"][0] // 100), t["lo2"][1])); out, n, old = b"", 0, 0
    for k, t in enumerate(trees):
        for x, y, a, b, an, lo, hi, share, power, profile, _ in D.get(int(t["id"]), {"S": []})["S"]:
            if hi < 1: continue
            out += varint(k - old) + zz(round(x - t["lo2"][0] * 2)) + zz(round(y - t["lo2"][1] * 2)) + varint(a) + varint(b) + bytes([an % 128]) + varint(lo) + varint(hi - lo) + struct.pack("<H", share + 17 * power + 102 * profile); n += 1; old = k
    out = varint(n) + out; return struct.pack("<I", len(out)) + out if n else b""


def at_price(raw, price):
    out = []
    for r in raw:
        if "gone" in r: continue
        c, s = np.cos(r["ang"]), np.sin(r["ang"]); lo = r["lo"]
        out.append({**r, "lo2": (lo[0] * c - lo[1] * s, lo[0] * s + lo[1] * c), "tree": prune(r["tree"], price)[1]})
    return out


def leaves(n):
    if "k" in n:
        for k in n["k"]: yield from leaves(k)
    elif n["t"]: yield n


def pieces(trees):
    """One row per roof piece: middle east, north, angle, width, depth, base, eaves height, rise, type."""
    out = []
    for t in trees:
        c, s = np.cos(t["ang"]), np.sin(t["ang"])
        for n in leaves(t["tree"]):
            a0, a1, b0, b1 = n["r"]; u, v = t["lo"][0] + (a0 + a1) / 2 * S, t["lo"][1] + (b0 + b1) / 2 * S
            row = (u * c - v * s, u * s + v * c, t["ang"], (a1 - a0) * S, (b1 - b0) * S, t["base"])
            if n["t"] == ROUND:  # drawn as the flat part and the tower
                if n["a"] > 0: out.append((*row, n["a"], 0, FLAT, t["id"]))
                out.append((*row, n["a"] + n["b"], 0, ROUND, t["id"]))
            else: out.append((*row, n["a"], n["b"], n["t"], t["id"]))
    return np.array(out)
