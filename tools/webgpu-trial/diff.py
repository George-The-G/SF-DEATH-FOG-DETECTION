"""Compare two pictures of shots.cjs. python3 diff.py <dir> <a> <b> [flip]: share of pixels that differ and by how much; writes a side by side with the difference."""
import sys, numpy as np
from PIL import Image
d, a, b = sys.argv[1:4]; W, H = 550, 1050
def rd(n):
    q = np.fromfile(f'{d}/{n}.raw', np.uint8)
    if q.size == W * H * 4: q = q.reshape(H, W, 4)
    else: s = q.size // H if q.size % H == 0 else (W * 4 + 255) // 256 * 256; q = np.pad(q, (0, max(0, s * H - q.size)))[:s * H].reshape(H, s)[:, :W * 4].reshape(H, W, 4)
    return q[::-1, :, :3].astype(int) if n.startswith('today') else q[:, :, :3].astype(int)
x, y = rd(a), rd(b); e = np.abs(x - y).max(2)
print(f'{a} / {b}: mean {np.abs(x-y).mean():.3f} of 255; pixels off by >2: {(e>2).mean()*100:.2f}%  >10: {(e>10).mean()*100:.2f}%  >40: {(e>40).mean()*100:.2f}%')
Image.fromarray(np.concatenate([x, y, np.repeat(np.minimum(255, e * 4)[..., None], 3, 2)], 1).astype(np.uint8)).save(f'{d}/{a}-{b}.png')
