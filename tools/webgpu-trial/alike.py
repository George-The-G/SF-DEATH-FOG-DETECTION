"""Is a ported shader's picture as good as today's? For any shader of the game. python3 alike.py <a.raw> <b.raw> [out.png] [width height]
George's bar (2026-12-29): similar visual fidelity and no noticeable new artifacts, not the same pixels. So single pixels may differ; what must not is
  tone:   the picture blurred to 16 pixels (a cloud that is brighter, thinner or elsewhere), in steps of 255
  detail: how much fine structure there is, tile by tile (blur, or new grain)
  spots:  the worst 32-pixel tile (a hole, a block, a seam)
Raw files are RGBA8 with the first row on top. Exit code 1 when one of the limits is passed. The limits are first guesses: look at the picture as well."""
import sys
import numpy as np
from PIL import Image

LIMIT = {'tone': 4.0, 'detail': 0.25, 'spots': 12.0}


def tiles(x, n):
    h, w = x.shape[0] // n * n, x.shape[1] // n * n
    return x[:h, :w].reshape(h // n, n, w // n, n, -1).mean((1, 3))


def grain(x):  # how much neighbours differ
    g = x.mean(2)
    return np.abs(np.diff(g, axis=0))[:, :-1] + np.abs(np.diff(g, axis=1))[:-1]


def compare(a, b):
    e = np.abs(a - b)
    ga, gb = (tiles(grain(x)[..., None], 32)[..., 0] for x in (a, b))
    return {'tone': float(np.percentile(np.abs(tiles(a, 16) - tiles(b, 16)).max(2), 99)),
            'detail': float(np.percentile(np.abs(ga - gb) / (np.maximum(ga, gb) + 1.0), 95)),
            'spots': float(tiles(e, 32).max()),
            'mean': float(e.mean()), 'off10': float((e.max(2) > 10).mean() * 100)}


def main():
    w, h = (int(sys.argv[4]), int(sys.argv[5])) if len(sys.argv) > 5 else (550, 1050)
    a, b = (np.fromfile(f, np.uint8).reshape(h, w, 4)[:, :, :3].astype(float) for f in sys.argv[1:3])
    r = compare(a, b)
    bad = [k for k, v in LIMIT.items() if r[k] > v]
    print(' '.join(f'{k} {v:.2f}' for k, v in r.items()), 'DIFFERENT: ' + ', '.join(bad) if bad else 'alike')
    if len(sys.argv) > 3:
        Image.fromarray(np.concatenate([a, b, np.minimum(255, np.abs(a - b) * 4)], 1).astype(np.uint8)).save(sys.argv[3])
    return bool(bad)


if __name__ == '__main__':
    sys.exit(main())
