"""Cache-busting stamp for the published viewer (run by live_ci/refresh.sh on the deploy copy of site/v3, never on the repository files).

The viewer's files are served from plain addresses, so a phone or browser can keep running an old script against new ones for a while. This gives every script, style and
game data file a ?v=<hash of all of them> address: the hash changes exactly when one of them changes, so a change reaches everyone whole with the next deploy, and nothing is
downloaded again in between. Stamped, wherever they are named as a quoted path in index.html, game.html, overworld.html, party.html and the scripts of the viewer, city/, clouds/, play/, gpu/ and game/: relative .js paths,
.css paths, and game/data/ files, also those that game/data/roads.json names. Every place that loads a script must get the same address, or the browser runs it twice.
Also writes version.json ({version, commit, changed}), which the "(i)" pop-up shows; the commit comes from $DEATHFOG_COMMIT as "<hash> <ISO date>".
Also writes game/tracks/files.json, what a level needs with sizes and hashes (site/v3/held.js), and names the scripts of a level in game.html, so that on beta they are asked for all at once instead of one finding the next.
Idempotent (an existing ?v= is replaced). Usage: python3 live_ci/stamp_version.py [site/v3]"""
import hashlib
import json
import os
import re
import sys

STAMP = re.compile(r"\?v=[0-9a-f]+")
CODE = ("", "ui", "city", "game", "clouds", "play", "animations", "gpu")      # "": the files of the viewer itself, without its other folders
TEXT = (".js", ".css", ".json")
PAGES = ("index.html", "game.html", "animations.html", "overworld.html", "party.html")
NAMED = re.compile(r"""(['"])(\.{1,2}/[\w./-]+\.js|[\w./-]+\.css|game/data/[\w.-]+)(?:\?v=[0-9a-f]+)?\1""")
BESIDE = re.compile(r"""(")([\w-]+\.bin)(?:\?v=[0-9a-f]+)?(")""")     # a file named inside game/data/*.json: the ground of each district
TAGS = re.compile(r"""(src=")([\w./-]+\.js)(?:\?v=[0-9a-f]+)?(")""")


def files(root):
    """Every file that gets a stamped address, as sorted paths relative to root."""
    out = []
    for top in CODE:
        for d, dirs, names in os.walk(os.path.join(root, top)):
            if not top:
                dirs[:] = []
            for n in names:
                rel = os.path.relpath(os.path.join(d, n), root).replace(os.sep, "/")
                if n.endswith((".js", ".css")) or rel.startswith("game/data/"):
                    out.append(rel)
    return sorted(out)


AHEAD = re.compile(r"<!-- scripts ahead.*?-->(?:\n<script>.*?</script>)?", re.S)
LINKS = re.compile(r"""(['"])(\.{1,2}/[\w./-]+\.js)(?:\?v=[0-9a-f]+)?\1""")
APART = ("play/", "game/stubs/", "clouds/film.js", "clouds/switch.js", "clouds/spill.js", "gpu/renderer.js", "gpu/lost.js", "gpu/air.js")      # opened by hand only; those of gpu/ are named by gpu/map.js, for pages that draw with WebGPU


def scripts(root, first="game/main.js"):
    """Every script a level can come to, from the first one on, in the order they are found."""
    out, todo = [], [first]
    while todo:
        name = todo.pop(0)
        if name in out or name.startswith(APART) or not os.path.isfile(os.path.join(root, name)):
            continue
        out.append(name)
        with open(os.path.join(root, name), encoding="utf-8") as f:
            todo += [os.path.normpath(os.path.join(os.path.dirname(name), m[2])).replace(os.sep, "/") for m in LINKS.finditer(f.read())]
    return out


def roads(root):
    """{level: {file: [bytes, hash]}}: what the game reads of each level. Its picture for the list and what it was made from are not among it, nor the plain trees where the standing ones are."""
    out, top = {}, os.path.join(root, "game", "tracks")
    for d in sorted(os.listdir(top)) if os.path.isdir(top) else []:
        if not os.path.isfile(os.path.join(top, d, "meta.json")):
            continue
        names = [n for n in sorted(os.listdir(os.path.join(top, d))) if os.path.isfile(os.path.join(top, d, n)) and n != "preview.jpg"]
        out[d] = {}
        for n in [n for n in names if n != "trees.bin" or "stand.bin" not in names]:
            with open(os.path.join(top, d, n), "rb") as f:
                raw = f.read()
            out[d][n] = [len(raw), hashlib.sha1(raw).hexdigest()[:16]]
    return out


def ahead(root, q):
    """game/tracks/files.json, and the scripts of a level in game.html."""
    page = os.path.join(root, "game.html")
    if not os.path.exists(page):
        return
    with open(page, "rb") as f:
        text = f.read().decode("utf-8")
    code = [n + q for n in scripts(root)] + re.findall(r'"three": "([^"]+)"', text)
    with open(os.path.join(root, "game", "tracks", "files.json"), "w", encoding="utf-8", newline="\n") as f:
        json.dump({"v": q[3:], "code": code, "roads": roads(root)}, f, separators=(",", ":"))
    tell = "<!-- scripts ahead -->\n<script>if (/[?&]beta=1(&|$)/.test(location.search) && !/-ahead/.test(location.search)) for (const u of %s) if (!window.__gpu || !/\\/three@/.test(u)) document.head.append(Object.assign(document.createElement('link'), { rel: 'modulepreload', href: u }));</script>" % json.dumps(code, separators=(",", ":"))
    with open(page, "wb") as f:
        f.write(AHEAD.sub(lambda m: tell, text, count=1).encode("utf-8"))


def version(root):
    h = hashlib.sha1()
    for name in files(root):
        with open(os.path.join(root, name), "rb") as f:
            raw = f.read()
        h.update(name.encode())
        h.update(STAMP.sub("", raw.decode("utf-8")).encode() if name.endswith(TEXT) else raw)
    return h.hexdigest()[:10]


def stamp(root="site/v3"):
    v = version(root)
    q = "?v=" + v
    for name in [n for n in files(root) if n.endswith((".js", ".json"))] + [n for n in PAGES if os.path.exists(os.path.join(root, n))]:
        path = os.path.join(root, name)
        with open(path, "rb") as f:
            old = f.read().decode("utf-8")
        swap = lambda m: m[1] + m[2] + q + m[3]  # noqa: E731
        text = BESIDE.sub(swap, old) if name.endswith(".json") else NAMED.sub(lambda m: m[1] + m[2] + q + m[1], old)
        if name.endswith(".html"):
            text = TAGS.sub(swap, text)
        if text != old:
            with open(path, "wb") as f:      # bytes: keep LF
                f.write(text.encode("utf-8"))
    ahead(root, q)
    commit, _, changed = os.environ.get("DEATHFOG_COMMIT", "").strip().partition(" ")
    with open(os.path.join(root, "version.json"), "w", encoding="utf-8", newline="\n") as f:
        json.dump({"version": v, "commit": commit[:10], "changed": changed}, f)
    return v


if __name__ == "__main__":
    print("viewer version", stamp(sys.argv[1] if len(sys.argv) > 1 else "site/v3"))
