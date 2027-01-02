"""The button "Ready for beta": puts one finished level in line for review, as a pull request into the branch that feeds beta.

Only the folder of the level and its entry in the list of levels are sent, with the git and the GitHub sign-in (gh) this computer has already. Nothing goes to beta by this: somebody reviews it first and merges it.
The commit is made beside the checkout, in an index of its own, so no file, no branch and nothing that waits to be committed here is touched.
look() says what would be sent and gives its `tree`; send() sends only that very tree, so what was read on the page is what goes out."""
from __future__ import annotations

import contextlib
import json
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import unicodedata
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [p for p in [str(REPO_ROOT / "tools"), str(REPO_ROOT / "tools" / "tracks")] if p not in sys.path]
from batch import BUILDING, ID, MAX_FILE_MB, _raw  # noqa: E402
from levels import gives_away, name_faults, read_spec  # noqa: E402
from newest import fetch, git  # noqa: E402
from release import REPO, SIDE_BRANCH  # noqa: E402
from sources import AUTO  # noqa: E402

TRACKS = "site/v3/game/tracks"
MAY_GO = {".bin", ".json", ".jpg", ".webp", ".toml"}  # what a built level is made of. Recordings, photos and videos of his own are none of these, and lie outside the folder anyway
TEXTS = {".json", ".toml"}
PRIVATE = "data/raw/private_names.txt"  # as the page names it: one name a line that must never become public. Git ignores that folder, so the list itself stays on this computer
ASK_AGAIN = 120  # seconds between two looks at how the pull requests stand
_states: dict[str, tuple[float, str]] = {}


class NotSent(ValueError):
    """Why a level is not sent, in words for the page."""


def _gh(*args: str, root: Path) -> str:
    exe = shutil.which("gh")
    if not exe:
        raise NotSent("The program that talks to GitHub (gh) is not on this computer. Tell Claude in the project that the level is ready.")
    done = subprocess.run([exe, *args], cwd=root, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=120)
    if done.returncode:
        raise NotSent(f"GitHub did not take it: {(done.stderr or done.stdout).strip()[-300:]}")
    return done.stdout.strip()


# @sec: what would be sent
def _folder(root: Path, tid: str) -> Path:
    d = root / TRACKS / tid
    if not ID.fullmatch(tid) or not (d / "meta.json").exists():
        raise NotSent(f"There is no level {tid}")
    if (d / BUILDING).exists():
        raise NotSent("This level is being built. Wait until it is done.")
    return d


def _listed(text: str, tid: str, own: dict) -> str:
    """Beta's list of levels with this one in it, or in the place of its older self. The other levels stay as they are there. Empty when it is there just like this."""
    cat = json.loads(text)
    rows = cat["tracks"]
    at = next((i for i, t in enumerate(rows) if t["id"] == tid), None)
    if at is None:
        rows.append(own)
        rows.sort(key=lambda t: t["id"])
    elif rows[at] == own:
        return ""
    else:
        rows[at] = own
    return json.dumps(cat, indent=1)


def _tree(root: Path, tid: str, base: str) -> str:
    """Beta's files with this level as it is here. -> the id of that tree"""
    own = next((t for t in json.loads((root / TRACKS / "catalog.json").read_text(encoding="utf-8"))["tracks"] if t["id"] == tid), None)
    if not own:
        raise NotSent("This level is not in the list of levels yet. Build it again.")
    with tempfile.TemporaryDirectory() as tmp:
        env = {"GIT_INDEX_FILE": str(Path(tmp) / "index")}
        git("read-tree", base, root=root, env=env)
        git("rm", "-r", "-f", "-q", "--cached", "--ignore-unmatch", "--", f"{TRACKS}/{tid}", root=root, env=env)
        git("add", "--", f"{TRACKS}/{tid}", root=root, env=env)
        listed = _listed(git("show", f"{base}:{TRACKS}/catalog.json", root=root), tid, own)
        if listed:
            blob = git("hash-object", "-w", "--stdin", root=root, data=listed.encode("utf-8"))
            git("update-index", "--add", "--cacheinfo", f"100644,{blob},{TRACKS}/catalog.json", root=root, env=env)
        return git("write-tree", root=root, env=env)


def _own_tree(root: Path, commit: str, tid: str) -> str:
    with contextlib.suppress(subprocess.CalledProcessError):
        return git("rev-parse", "--verify", "--quiet", f"{commit}:{TRACKS}/{tid}", root=root)
    return ""


def _names(spec: dict) -> list[str]:
    """Every name that goes out with the level, each once."""
    rows = [spec["track"], *spec["route"], *spec.get("checkpoint", []), *spec.get("run", [])]
    return list(dict.fromkeys(str(r[k]) for r in rows for k in ("name", "start_label", "end_label") if r.get(k)))


def _files(root: Path, tree: str, folder: str) -> dict[str, tuple[str, str, int]]:
    """Every file under a folder of a tree, as git has it: {path: (mode, blob, bytes)}."""
    out = {}
    for row in filter(None, git("ls-tree", "-r", "-l", "-z", tree, "--", folder, root=root).split("\0")):
        about, path = row.split("\t", 1)
        mode, _, blob, size = about.split()
        out[path] = (mode, blob, int(size))
    return out


def _sort_of(path: str) -> str:
    """A file by its place in a level's folder, all pieces of the ground as one."""
    return re.sub(r"^terrain_p\d+\.bin$", "terrain_p<n>.bin", path.removeprefix(f"{TRACKS}/").partition("/")[2])


def private_file() -> Path:
    return _raw().parent / Path(PRIVATE).name


def _private() -> list[re.Pattern]:
    """The names that must never go out, as patterns: in any case, and with any space or dash between their words. Raises NotSent without a list, for then nothing was checked."""
    p = private_file()
    lines = [q.strip() for q in p.read_text(encoding="utf-8-sig").splitlines()] if p.exists() else []
    names = [q for q in lines if q and not q.startswith("#")]
    if not names:
        raise NotSent(f"The list of private names is missing on this computer ({PRIVATE}), so nothing was checked against it and nothing is sent. Tell Claude in the project.")
    return [re.compile(r"[\W_]*".join(re.escape(w) for w in re.findall(r"[^\W_]+", _plain(n)))) for n in names if re.search(r"[^\W_]", n)]


def _plain(text: str) -> str:
    """Text to look for names in: \\u00e4 of a JSON file as the letter it stands for, and no capitals."""
    return unicodedata.normalize("NFKC", re.sub(r"\\u([0-9a-fA-F]{4})", lambda m: chr(int(m[1], 16)), text)).casefold()


SAYS = {"filmed_by": "made by", "local": "file name", "url": "link", "note": "note", "credit": "credit", "camera": "camera", "lens": "lens", "taken": "taken", "license": "licence", "permission": "their yes"}


def _source(s: dict) -> str:
    """All that the public list of sources says about one of his own, in one line."""
    more = [f"{say}: {s[k]}" for k, say in SAYS.items() if s.get(k)] + [f"note: {c['note']}" for k in ("clips", "cover") for c in s.get(k) or [] if c.get("note")]
    return f"{s.get('name') or s['kind']}{' (' + '; '.join(more) + ')' if more else ''}"


def look(tid: str, root: Path = REPO_ROOT) -> dict:
    """What "Ready for beta" would send: {tree, base, files, bytes, names, address: the part of a new level's id that gives the real road away, extra: files of a kind that no level on beta has, sources: what the public list says of his own, where}. Raises NotSent when it is not ready, or beta has all of it. Sends nothing."""
    d = _folder(root, tid)
    if bad := name_faults(tid, root / TRACKS):
        raise NotSent(f"Give it a nickname first. Everybody could read these names: {', '.join(bad)}")
    try:
        base = fetch(root)
    except (OSError, subprocess.SubprocessError):
        raise NotSent("GitHub can't be reached just now. Try again later.") from None
    theirs, before = _own_tree(root, base, tid), _own_tree(root, "HEAD", tid)
    tree = _tree(root, tid, base)
    rows = [r for r in git("diff", "--name-only", "--no-renames", "-z", base, tree, root=root).split("\0") if r]  # -z: names just as they are, without quotes
    if not rows:
        raise NotSent("Beta has this level already, just as it is here.")
    if theirs and theirs != before:
        raise NotSent("Somebody changed this level on beta after your copy was made, and sending yours would undo that. Tell Claude in the project that your version is ready.")
    files, beta = _files(root, tree, f"{TRACKS}/{tid}"), _files(root, base, TRACKS)  # all of it from git, which is what goes out
    there = [r for r in rows if r in files or (r != f"{TRACKS}/catalog.json" and r not in beta)]  # the rest was taken out
    if odd := [Path(r).name for r in there if r not in files or files[r][0] not in ("100644", "100755") or Path(r).suffix not in MAY_GO or files[r][2] > MAX_FILE_MB * 1024 * 1024]:
        raise NotSent(f"There are files in the folder of the level that don't belong to it: {', '.join(odd)}")
    entry = next(t for t in json.loads((root / TRACKS / "catalog.json").read_text(encoding="utf-8"))["tracks"] if t["id"] == tid)
    texts = {"the list of levels": json.dumps(entry), "its address or a file name": "\n".join([tid, *files]), **{r.split("/", 5)[-1]: git("cat-file", "blob", files[r][1], root=root) for r in files if Path(r).suffix in TEXTS}}
    private = _private()
    if held := [where for where, text in texts.items() if any(n.search(_plain(text)) for n in private)]:
        raise NotSent(f"A name from your private list is in it: {', '.join(held)}. Take it out first, then press this again.")
    usual = {_sort_of(r) for r in beta}
    own = json.loads((d / "source" / "sources.json").read_text(encoding="utf-8"))["sources"] if (d / "source" / "sources.json").exists() else []
    address = tid.rpartition("-")[0] or tid
    streets = json.loads((d / "roads.json").read_text(encoding="utf-8")).get("streets") or [] if (d / "roads.json").exists() else []
    return {"address": address if not theirs and gives_away(address.replace("-", " "), streets) else "", "tree": tree, "base": base, "files": len(rows), "bytes": sum(files[r][2] for r in there), "names": _names(read_spec(d / "source" / "level.toml")), "new": not theirs,
            "extra": [q for r in there if (q := _sort_of(r)) not in usual], "sources": [_source(s) for s in own if s["kind"] not in AUTO], "where": REPO, "sent": next((s for s in _kept(root) if s["id"] == tid), None)}


# @sec: sending it
def _list(root: Path) -> Path:
    return root / "artifacts" / "level_sent.json"


def _kept(root: Path) -> list[dict]:
    with contextlib.suppress(OSError, ValueError):
        return json.loads(_list(root).read_text(encoding="utf-8"))
    return []


def _code(text: str) -> str:
    """A name that somebody else may have written, in the text of a pull request: as code, where no @ calls anybody and no # or link does anything."""
    return f"`{' '.join(text.replace('`', '').split()) or '-'}`"


def _body(name: str, seen: dict) -> str:
    return f"""George pressed "Ready for beta" in the level tool on his computer: {_code(name)} is ready for its review.

- {'A new level' if seen['new'] else 'A level that is on beta already, changed'}: {seen['files']} files, {seen['bytes'] / 1e6:.1f} MB, and its entry in `catalog.json`.
- Names in it: {', '.join(_code(n) for n in seen['names'])}.

Next: a review (`node tools/tracks/review_levels.mjs`, pictures, a ride; see docs/runbooks/LEVELS.md). Merging it puts it on beta."""


def send(tid: str, tree: str, root: Path = REPO_ROOT, gh=_gh) -> dict:
    """Send what look() showed: a branch of its own, and a pull request, or the next version of the one that is open. -> {url}"""
    seen = look(tid, root)
    if seen["tree"] != tree:
        raise NotSent("The level has changed since you looked. Look at what would be sent once more.")
    name, branch = read_spec(root / TRACKS / tid / "source" / "level.toml")["track"]["name"], f"level/{tid}"
    parents = [seen["base"]]
    try:
        if git("ls-remote", "--heads", "origin", f"refs/heads/{branch}", root=root):  # sent before: this goes on top of it, and nothing is overwritten
            git("fetch", "--quiet", "origin", f"refs/heads/{branch}", root=root)
            parents.insert(0, git("rev-parse", "FETCH_HEAD", root=root))
        commit = git("commit-tree", tree, *(q for p in parents for q in ("-p", p)), "-m", f"{'New level' if seen['new'] else 'Level changed'}: {tid}", root=root)
        git("push", "--quiet", "origin", f"{commit}:refs/heads/{branch}", root=root)
    except subprocess.CalledProcessError as ex:
        raise NotSent(f"GitHub did not take it: {ex.stderr.decode('utf-8', 'replace').strip()[-300:]}") from None
    open_ = json.loads(gh("pr", "list", "--repo", REPO, "--head", branch, "--base", SIDE_BRANCH, "--state", "open", "--json", "url,isCrossRepository", root=root) or "[]")
    open_ = [p for p in open_ if p["isCrossRepository"] is False]  # a fork can have a branch of the same name
    url = open_[0]["url"] if open_ else gh("pr", "create", "--repo", REPO, "--head", branch, "--base", SIDE_BRANCH, "--title", f"Ready for review: level {re.sub('[@#`]', '', name).strip() or tid}", "--body", _body(name, seen), root=root).splitlines()[-1]
    rows = [r for r in _kept(root) if r["id"] != tid] + [{"id": tid, "name": name, "url": url, "at": time.time(), "tree": git("rev-parse", f"{tree}:{TRACKS}/{tid}", root=root)}]
    _list(root).parent.mkdir(parents=True, exist_ok=True)
    _list(root).write_text(json.dumps(rows, indent=1), encoding="utf-8")
    _states.pop(url, None)
    return {"url": url, "sent": sent(root, gh)}


def sent(root: Path = REPO_ROOT, gh=_gh) -> list[dict]:
    """The levels that were sent, each with how its review stands: [{id, name, url, at, state}], state: OPEN, MERGED, CLOSED, or empty while that is not known."""
    def ask(url: str) -> None:
        state = _states.get(url, (0, ""))[1]
        with contextlib.suppress(Exception):
            state = json.loads(gh("pr", "view", url, "--json", "state", root=root))["state"]
        _states[url] = (time.time(), state)

    rows = _kept(root)
    for r in rows:
        when, state = _states.get(r["url"], (0.0, ""))
        if state not in ("MERGED", "CLOSED") and time.time() - when > ASK_AGAIN:
            _states[r["url"]] = (time.time(), state)  # asked beside the answer, which must not wait for GitHub
            threading.Thread(target=ask, args=(r["url"],), daemon=True).start()
    return [{**{k: r[k] for k in ("id", "name", "url", "at")}, "state": _states.get(r["url"], (0, ""))[1]} for r in rows]
