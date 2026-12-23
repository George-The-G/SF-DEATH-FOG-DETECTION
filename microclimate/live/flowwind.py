"""Terrain-aware wind of the fog layer, for carrying the fog (the same model as site/v3/fogflow.js solveWind, so the page and the build move fog alike).
The layer is a sheet under the fog top: a cell is open (1) where the ground is low and closed (0) where the terrain reaches the top. The uniform wind is
projected onto the flows that neither pile up nor vanish: div(phi grad p) = div(phi u*), u = phi (u* - grad p). Fog so goes round Twin Peaks and
Marin and through the Golden Gate instead of straight across. Used on two grids: the wide one (480 m) and, inside it, the city's (80 m), whose open edges take the
wide solution as their boundary values. Fields are per unit speed; rows run north to south, u = east, v = north."""
from functools import lru_cache

import numpy as np

BLOCK_FRAC = 0.4        # the layer starts to close where the ground is above this share of the fog top (fogflow.js blockFrac)


def openness(ground_m, top_m, block_frac=BLOCK_FRAC):
    """1 = the layer is free, 0 = the terrain reaches the fog top."""
    t = np.clip((np.asarray(ground_m, float) - block_frac * top_m) / max((1.0 - block_frac) * top_m, 1e-6), 0.0, 1.0)
    return 1.0 - t * t * (3.0 - 2.0 * t)


def solve(phi, u0, v0):
    """phi [H, W] openness, u0, v0 the wind without terrain (scalars or [H, W]) -> (u, v) float32 [H, W] cell-centre velocities, 0 in closed cells."""
    from scipy.sparse import coo_matrix
    from scipy.sparse.linalg import splu
    H, W = phi.shape
    u0, v0 = np.broadcast_to(np.asarray(u0, float), phi.shape), np.broadcast_to(np.asarray(v0, float), phi.shape)
    pad = lambda a: np.pad(a, 1, mode="edge")  # noqa: E731
    P, U, V = pad(phi), pad(u0), pad(v0)
    tx = np.minimum(P[1:-1, :-1], P[1:-1, 1:])                       # faces [H, W + 1], west to east
    ty = np.minimum(P[:-1, 1:-1], P[1:, 1:-1])                       # faces [H + 1, W], north to south
    fx = tx * 0.5 * (U[1:-1, :-1] + U[1:-1, 1:])
    fy = ty * -0.5 * (V[:-1, 1:-1] + V[1:, 1:-1])                    # flux towards larger rows (south)
    div = fx[:, 1:] - fx[:, :-1] + fy[1:] - fy[:-1]
    eps = 1e-4                                                       # keeps enclosed pockets solvable; they stay still
    cx, cy = tx + eps, ty + eps
    n = H * W
    k = np.arange(n).reshape(H, W)
    diag = cx[:, 1:] + cx[:, :-1] + cy[1:] + cy[:-1]
    r = [k.ravel(), k[:, 1:].ravel(), k[:, :-1].ravel(), k[1:].ravel(), k[:-1].ravel()]
    c = [k.ravel(), k[:, :-1].ravel(), k[:, 1:].ravel(), k[:-1].ravel(), k[1:].ravel()]
    v = [diag.ravel(), -cx[:, 1:-1].ravel(), -cx[:, 1:-1].ravel(), -cy[1:-1].ravel(), -cy[1:-1].ravel()]
    A = coo_matrix((np.concatenate(v), (np.concatenate(r), np.concatenate(c))), shape=(n, n)).tocsc()
    p = np.pad(splu(A, permc_spec="MMD_AT_PLUS_A").solve(-div.ravel()).reshape(H, W), 1)   # pressure 0 outside: open edges
    gx, gy = fx - tx * (p[1:-1, 1:] - p[1:-1, :-1]), fy - ty * (p[1:, 1:-1] - p[:-1, 1:-1])
    return (0.5 * (gx[:, 1:] + gx[:, :-1])).astype(np.float32), (-0.5 * (gy[1:] + gy[:-1])).astype(np.float32)


class Flow:
    """Unit-speed flows by wind direction and fog top, solved once each. ground [H, W] m; outer = (Flow, sample) gives the edge winds of a nested grid:
    sample(field) reads a field of the outer grid at this grid's cells."""

    def __init__(self, ground, outer=None):
        self.ground, self.outer = np.asarray(ground, float), outer
        self._unit = lru_cache(maxsize=64)(self._solve)

    def _solve(self, d10, t50):
        r = np.radians(d10 * 10.0)
        u0, v0 = -np.sin(r), -np.cos(r)
        if self.outer is not None:
            flow, sample = self.outer
            u0, v0 = (sample(a) for a in flow._unit(d10, t50))
        return solve(openness(self.ground, t50 * 50.0), u0, v0)

    def wind(self, speed, dir_from, top_m):
        """(u, v) m/s for a wind speed, a direction it comes from and a fog top; mixed between the two nearest 10-degree solutions."""
        d = (float(dir_from) % 360.0) / 10.0
        a, w = int(np.floor(d)), d - np.floor(d)
        t = int(np.clip(round(float(top_m) / 50.0), 3, 18))
        ua, va = self._unit(a % 36, t)
        if w < 1e-3:
            return ua * speed, va * speed
        ub, vb = self._unit((a + 1) % 36, t)
        return (ua * (1 - w) + ub * w) * speed, (va * (1 - w) + vb * w) * speed
