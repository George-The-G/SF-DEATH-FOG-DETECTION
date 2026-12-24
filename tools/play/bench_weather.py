"""Make the recorded weather of the benchmark flight (site/v3/play/weather/) from a snapshot of the beta channel.

    node tools/play/snapshot.mjs <snapshot dir>
    python tools/play/bench_weather.py <snapshot dir>

The benchmark is only comparable between two runs when this folder stays the same, so make it anew only together with a new BENCH number in site/v3/play/bench.js.
It is an ordinary live folder of 11 hours, 11:00 to 21:00, whose weather is put together from hours of the snapshot (PLAN). The ground fog is made: a recorded
overcast hour, lowered to the ground, because no recorded hour has thick fog on the streets. Written for the snapshot of 2026-12-24 08:22 UTC.
"""
import json
import shutil
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

import numpy as np
from PIL import Image

OUT = Path(__file__).resolve().parents[2] / "site/v3/play/weather"
START = datetime(2026, 12, 24, 11, tzinfo=timezone(timedelta(hours=-8)))
# hour of the snapshot shown in each hour here, and metres the cloud is lowered
PLAN = [(0, 0), (1, 0), (69, 0), (70, 0), (69, 200), (70, 200), (64, 0), (64, 0), (64, 0), (64, 0), (65, 0)]


def lowered(img, info, metres):
    """The 3D fog of one hour, moved down by whole layers; what was lowest is under the ground."""
    n, w, h, cols = round(metres / info["dz_m"]), info["w"], info["h"], info["cols"]
    a = np.asarray(img)
    out = np.zeros_like(a)

    def cell(k):
        return slice(k // cols * h, (k // cols + 1) * h), slice(k % cols * w, (k % cols + 1) * w)

    for k in range(info["nz"] - n):
        out[cell(k)] = a[cell(k + n)]
    ground = np.max([out[cell(k)] for k in range(8)], axis=0)  # the first 200 m: what the streets of the hills stand in
    return Image.fromarray(out), ground


def main(src):
    """Write the folder."""
    src = Path(src)
    idx = json.loads((src / "index.json").read_text())
    info, grid = idx["fog3d"], idx["fog_grid"]
    shutil.rmtree(OUT, ignore_errors=True)
    (OUT / "sky").mkdir(parents=True)

    def day(f):
        d = next(i for i, (a, b) in enumerate(idx["frame_ranges"]) if a <= f < b)
        return d, f - idx["frame_ranges"][d][0]

    size = idx["ribbons_n"] + idx["ribbons_city_n"]
    streets, sheet = [], Image.new("L", (grid["cols"] * grid["w"], 2 * grid["h"]))
    files, tops, bases = [], [], []
    for i, (f, down) in enumerate(PLAN):
        d, k = day(f)
        streets.append(np.fromfile(src / idx["frame_files"][d], np.uint8).reshape(-1, size)[k])
        x, y = k % grid["cols"] * grid["w"], k // grid["cols"] * grid["h"]
        tile = Image.open(src / idx["fog_files"][d]).convert("L").crop((x, y, x + grid["w"], y + grid["h"]))
        name = info["files"][f]
        if down:
            img, ground = lowered(Image.open(src / name), info, down)
            tile, name = Image.fromarray(ground), f"low_{name}"
            img.save(OUT / name, optimize=True)
        else:
            shutil.copy(src / name, OUT / name)
        files.append(name)
        tops.append(max(0, info["top_layer"][f] - round(down / info["dz_m"])))
        bases.append(max(0.0, info["base_m"][f] - down))
        sheet.paste(tile, (i % grid["cols"] * grid["w"], i // grid["cols"] * grid["h"]))
    np.stack(streets).tofile(OUT / "day.u8")
    sheet.save(OUT / "fog.png", optimize=True)

    wx = json.loads((src / "weather.json").read_text())
    wx = {k: [v[f] for f, _ in PLAN] if isinstance(v, list) and len(v) == idx["n_frames"] else v for k, v in wx.items()}
    wx["fog_top_m"] = [max(60, t - down) for t, (_, down) in zip(wx["fog_top_m"], PLAN)]
    times = [START + timedelta(hours=i) for i in range(len(PLAN))]
    wx["t"] = [t.isoformat() for t in times]
    (OUT / "weather.json").write_text(json.dumps(wx))

    sky = json.loads((src / "sky/index.json").read_text())
    at0 = datetime.fromisoformat(idx["start_iso"])
    by_time = {datetime.fromisoformat(f["t"]): f for f in sky["frames"]}
    frames = []
    for t, (f, down) in zip(times, PLAN):
        fr = dict(by_time[(at0 + timedelta(hours=f)).astimezone(timezone.utc)])
        fr.update(t=t.astimezone(timezone.utc).isoformat(), base=max(0, fr["base"] - down), top=max(60, fr["top"] - down))
        shutil.copy(src / "sky" / fr["file"], OUT / "sky" / fr["file"])
        frames.append(fr)
    sky["frames"] = frames
    (OUT / "sky/index.json").write_text(json.dumps(sky))

    n, stamp = len(PLAN), idx["data_as_of"]
    keep = {k: idx[k] for k in ("schema", "live", "id", "kind", "step_min", "ribbons_n", "ribbons_city_n", "constants")}
    (OUT / "index.json").write_text(json.dumps({
        **keep, "label": "Recorded weather for the benchmark", "n_frames": n, "start_iso": times[0].isoformat(), "end_iso": times[-1].isoformat(),
        "frame_files": ["day.u8"], "frame_ranges": [[0, n]], "fog_files": ["fog.png"], "fog": "fog.png",
        "fog_grid": {**grid, "rows": [2], "tiles_per_file": [n]}, "weather": "weather.json", "observed_until_frame": 5, "data_as_of": stamp,
        "fog3d": {**{k: v for k, v in info.items() if k != "bytes"}, "files": files, "top_layer": tops, "base_m": bases, "lift_m": [None] * n}, "sky": {"index": "sky/index.json"},
    }))
    label = "recorded weather"
    (OUT / "status.json").write_text(json.dumps({"ok": True, "generated_iso": stamp, "mode": "observations_nudged", "promoted": {"label": label}, "beta": {"label": label}}))
    print(sum(p.stat().st_size for p in OUT.rglob("*") if p.is_file()), "bytes")


if __name__ == "__main__":
    main(sys.argv[1])
