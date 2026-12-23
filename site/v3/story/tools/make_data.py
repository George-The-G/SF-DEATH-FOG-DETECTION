"""Data of the 3D model on the "how it works" page -> site/v3/story/data/. Run by hand on the PC that holds the wind library; nothing in the weather build or a release uses it.

  python site/v3/story/tools/make_data.py model              terrain, wind of the 15 directions, fog by inflow height (from data/library and the walls tables)
  python site/v3/story/tools/make_data.py night 2026-10-09 7          one real night through today's beta code: satellite scans, one sky, city fog; 7 = hours after 18:00 shown in the step by step
  python site/v3/story/tools/make_data.py night 2026-10-01 3 streets  ... and the wetness of the streets

`night` calls the modules of the live build (skyobs, skyfield, fog3d, fogbase, wetness), so the page shows what the code of today makes of that night.
Two differences from a live run, also said on the page: a past night has no station fit and no fog top fusion (the top comes from the forecast profile alone)."""
import datetime as dt
import json
import os
import sys
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[4]
sys.path.insert(0, str(ROOT))
MAIN = ROOT.parent.parent if ROOT.parent.name == "_worktrees" else ROOT
D = Path(os.environ.get("DEATHFOG_DATA", MAIN / "data"))
WALLS = D / "scratch/release_walls_k20v8"          # the *_walls.npz release assets that beta runs on
OUT = ROOT / "site/v3/story/data"
NX, NY = 855, 811                                  # 20 m cells
PHYSICS = ("sun_clear", "film", "cloud_base", "lag_uniform", "drizzle", "insitu_fog")      # beta's list without pavement, which needs carried road temperatures


def png(a, name, **kw):
    OUT.mkdir(parents=True, exist_ok=True)
    Image.fromarray(np.asarray(a, np.uint8), "L").save(OUT / name, optimize=True, **kw)
    print(name, (OUT / name).stat().st_size)


def atlas(vol, name):
    """[24, H, W] uint8 -> 6 x 4 atlas, the layout of the live fog3d files."""
    from microclimate.live import fog3d
    fog3d.atlas(vol).save(OUT / name, optimize=True)
    print(name, (OUT / name).stat().st_size)


def pool(a, n):
    """Mean over n x n cells of the last two axes (the rest at the edge is dropped)."""
    h, w = a.shape[-2] // n * n, a.shape[-1] // n * n
    a = a[..., :h, :w]
    return a.reshape(*a.shape[:-2], h // n, n, w // n, n).mean((-3, -1))


def model():
    ter = np.load(D / "grids/terrain_20m.npy")
    ter = ter.T if ter.shape == (NX, NY) else ter
    ter = np.nan_to_num(ter[::-1])                  # row 0 = north from here on
    png(np.rint(np.clip(pool(ter, 2), 0, 380) / 1.5), "terrain.png")
    solid = np.load(D / "grids/solid_20m.npz")["solid"]
    k = np.clip(solid.sum(2) + 2, 0, solid.shape[2] - 1)          # two cells above the surface
    I, J = np.meshgrid(np.arange(NX), np.arange(NY), indexing="ij")
    dirs, rows = [], []
    for f in sorted((D / "library").glob("wind_????.npz")):
        with np.load(f) as z:
            u = z["u"].astype(np.float32)
        uv = np.stack([u[c][I, J, k].T[::-1] for c in (0, 1)])
        rows.append(np.clip(np.rint(pool(uv, 8) * 80 + 128), 0, 255).astype(np.uint8))
        dirs.append(int(f.stem[5:]) / 10)
        print(f.name, "median ratio", float(np.median(np.hypot(*uv))))
    a = np.stack(rows)                              # [15, 2, 101, 106]
    png(a.reshape(-1, a.shape[-1]), "wind.png")
    t = np.load(WALLS / "live_tracer3d_walls.npz")
    tr = t["tr3d"][list(t["dirs"]).index(270.0)].astype(np.float32)
    b = np.rint(pool(tr, 2)).astype(np.uint8)       # [11, 24, 101, 107]
    png(b.transpose(0, 2, 1, 3).reshape(11 * b.shape[2], 24 * b.shape[3]), "bands.png")
    meta = dict(terrain_step_m=1.5, wind=dict(dirs=dirs, h=a.shape[2], w=a.shape[3], scale=80), bands=dict(h=b.shape[2], w=b.shape[3], edges=[float(e) for e in t["band_edges_m"]]))
    (OUT / "model.json").write_text(json.dumps(meta), newline="\n")


def night(day, hero, streets):
    global OUT
    OUT = OUT / day
    from concurrent.futures import ThreadPoolExecutor

    from microclimate import city, dirlib, fogtop, weather, wetness
    from microclimate.live import build, fog3d, fogbase, skyfield, skyobs
    from microclimate.live import config as C
    t0 = dt.datetime.fromisoformat(day + "T18:00:00-07:00").astimezone(dt.timezone.utc)
    n_h = 19                                        # 18:00 to noon
    data = weather.fetch(37.76, -122.4, D / "raw/weather_37.76_-122.4.json")
    ser = weather.series(data, t0, t0 + dt.timedelta(hours=n_h - 1), 10)
    top, info = fogtop.estimate_fog_top(ser)
    print("fog top", [round(float(v)) for v in top[::6]], info["source"])
    # ---- the satellite, through beta's own reader; scans are kept so a second run is quick
    cache = D / "scratch/story"
    store, st = cache / f"scans_{day}.npz", skyobs.load_static()
    scans, sampler = skyobs.load(store), skyobs.Sampler()

    def one(u):
        t = dt.datetime.fromtimestamp(u, tz=dt.timezone.utc)
        try:
            return u, skyobs.read_scan(st, sampler, t, skyobs.scan_keys(t))
        except Exception as e:  # noqa: BLE001
            print(t, "skipped", repr(e)[:120])
            return u, None
    want = [int(t0.timestamp()) + 3600 * k for k in range(n_h)]
    with ThreadPoolExecutor(8) as ex:
        for u, f in ex.map(one, [u for u in want if u not in scans]):
            if f is not None:
                scans[u] = f
                skyobs.save(store, scans)
    # ---- fog source: half model, half what the satellite saw off the coast (forcing.py)
    s_model = np.asarray(wetness.fog_inflow(ser["temperature_2m"], ser["dew_point_2m"], ser["cloud_cover_low"], ser["wind_dir"], use_gap=False), float)
    ok = [u for u in want if u in scans and scans[u]["conf"][120:160, 104:140].mean() > 100]
    s_obs = np.interp(np.arange(len(s_model)) * 600 + want[0], ok, [min(1.0, float(scans[u]["low"][120:160, 104:140].mean()) / 100.0) for u in ok])
    s = C.W_MODEL * s_model + C.W_OBS * s_obs
    S = np.load(WALLS / "live_static_walls.npz")
    dirs = np.asarray(S["dirs"], float)
    T3, why = fog3d.load(WALLS / "live_tracer3d_walls.npz", dirs)
    assert T3 is not None, why
    tr80 = S["tr80"]
    now = t0 + dt.timedelta(hours=n_h - 1)
    F = dict(ser=ser, s_series=s, fog_top=top)
    OUT.mkdir(parents=True, exist_ok=True)
    tmp = cache / f"out_{day}"
    tmp.mkdir(parents=True, exist_ok=True)
    tracer_dir = lambda d: np.tensordot(dirlib.weights(np.array([d]), dirs)[0], tr80, axes=1)  # noqa: E731
    res, _ = skyfield.run(tmp, F, t0, now, tracer_dir, n_h, scans=scans, st=st)
    idx = {f["t"]: f for f in json.loads((tmp / "sky/index.json").read_text())["frames"]}
    hours = []
    base_h = wetness.LCL_M_PER_K * np.maximum(np.asarray(ser["temperature_2m"]) - np.asarray(ser["dew_point_2m"]), 0)
    for h in range(n_h):
        i, u = h * 6, want[h]
        W = dirlib.weights(np.array([float(ser["wind_dir"][i])]), dirs)[0]
        trb = np.tensordot(W, tr80, axes=1)
        amp, kind, _ = res.city_amp(float(u), trb)
        rows = fog3d.dir_rows(dirs, W, T3["dirs"])
        a = fog3d.band_weights(top[i])
        base = fogbase.guard(np.full(amp.shape, base_h[i], np.float32), top[i], amp)
        w3, lid = fogbase.weight3d(base, T3["z_m"], T3["fluid"]), fog3d.lid_weight(T3["z_m"], top[i], C.LID_MARGIN_M, C.LID_FADE_M)
        steps = [fog3d.encode(fog3d.volume(T3, rows, a, np.ones_like(amp))), fog3d.encode(fog3d.volume(T3, rows, a, amp)), fog3d.encode(fog3d.volume(T3, rows, a, amp, w3)),
                 fog3d.encode(fog3d.volume(T3, rows, a, amp, w3 * lid))]
        atlas(steps[3], f"fog_{h:02d}.png")
        score = float(steps[3].mean())
        if h == hero:
            for k, name in enumerate(("steer", "amount", "base")):
                atlas(steps[k], f"step_{name}.png")
        f = idx[dt.datetime.fromtimestamp(u, tz=dt.timezone.utc).isoformat()]
        (OUT / f"sky_{h:02d}.webp").write_bytes((tmp / "sky" / f["file"]).read_bytes())
        hours.append(dict(t=dt.datetime.fromtimestamp(u, tz=weather.PT).isoformat(), temp=round(float(ser["temperature_2m"][i]), 1), dew=round(float(ser["dew_point_2m"][i]), 1),
                          wind=round(float(ser["wind_speed_10m"][i]), 1), dir=round(float(ser["wind_dir"][i])), top=round(float(top[i])), base=round(float(np.median(base))),
                          model=round(float(s_model[i]), 2), seen=round(float(s_obs[i]), 2), used=round(float(s[i]), 2), sky=f["kind"], uv=f["wind"], fog=round(score, 1)))
    out = dict(day=day, hero=hero, hours=hours)
    if streets:
        # ---- wetness of the streets, beta's physics
        pts = build.point_table(dict(S, dirs=dirs), city.load_extra(D / "live/live_extra.npz", len(S["x"]), S["x"]))
        pts["tracer_ref"] = wetness.table_tracer_ref(S["tracer"], dirs)
        W, _ = wetness.simulate(pts, ser, 10, tracer_dirs=S["tracer"], dirs_deg=dirs, lag_block_h=3, out_every=6, keep_lit=False, s_series=s, fog_top=top, use_dirs=True, physics=PHYSICS)
        pick = np.arange(0, W.shape[1], 7)
        x, y = (S["x"][pick] - 540100.0) / 17100 * 65535, (S["y"][pick] - 4171500.0) / 16220 * 65535
        head = np.stack([x, y, S["z"][pick] * 100]).clip(0, 65535).astype("<u2")
        (OUT / "streets.bin").write_bytes(np.array([len(pick), len(W)], "<u4").tobytes() + head.tobytes() + np.rint(W[:, pick]).clip(0, 100).astype(np.uint8).tobytes())
        for h, w in zip(hours, W):
            h["wet"] = round(float(w.mean()), 1)
        out.update(tracer_ref=pts["tracer_ref"], streets=int(len(pick)))
    (OUT / "night.json").write_text(json.dumps(out, indent=0), newline="\n")


if __name__ == "__main__":
    if sys.argv[1:2] == ["model"]:
        model()
    elif sys.argv[1:2] == ["night"] and len(sys.argv) >= 4:
        night(sys.argv[2], int(sys.argv[3]), "streets" in sys.argv)
    else:
        print(__doc__)
