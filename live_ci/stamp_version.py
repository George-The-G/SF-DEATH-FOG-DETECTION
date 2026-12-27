"""Cache-busting stamp for the published viewer (run by live_ci/refresh.sh on the deploy copy of site/v3, never on the repository files).

The viewer's files are served from plain addresses, so a phone or browser can keep running an old script against new ones for a while. This gives every script, style and
game data file a ?v=<hash of all of them> address: the hash changes exactly when one of them changes, so a change reaches everyone whole with the next deploy, and nothing is
downloaded again in between. Stamped, wherever they are named as a quoted path in index.html, game.html, overworld.html and the scripts of the viewer, city/, clouds/, play/ and game/: relative .js paths,
.css paths, and game/data/ files, also those that game/data/roads.json names. Every place that loads a script must get the same address, or the browser runs it twice.
Also writes version.json ({version, commit, changed}), which the "(i)" pop-up shows; the commit comes from $DEATHFOG_COMMIT as "<hash> <ISO date>".
Idempotent (an existing ?v= is replaced). Usage: python3 live_ci/stamp_version.py [site/v3]"""
import hashlib
import json
import os
import re
import sys

STAMP = re.compile(r"\?v=[0-9a-f]+")
CODE = ("", "ui", "city", "game", "clouds", "play", "animations")      # "": the files of the viewer itself, without its other folders
TEXT = (".js", ".css", ".json")
PAGES = ("index.html", "game.html", "animations.html", "overworld.html")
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
    commit, _, changed = os.environ.get("DEATHFOG_COMMIT", "").strip().partition(" ")
    with open(os.path.join(root, "version.json"), "w", encoding="utf-8", newline="\n") as f:
        json.dump({"version": v, "commit": commit[:10], "changed": changed}, f)
    return v


if __name__ == "__main__":
    print("viewer version", stamp(sys.argv[1] if len(sys.argv) > 1 else "site/v3"))
