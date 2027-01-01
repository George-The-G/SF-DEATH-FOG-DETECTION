#!/usr/bin/env python3
"""Put work on beta with one command, and release the live page: see what is live, test, publish, check it, undo it. The procedure: docs/runbooks/RELEASE.md.

    python tools/release.py beta "what is new" --reviewed "..."      your branch goes on beta: merge it into the side branch, wait until beta has it

    python tools/release.py status                                    what is live, what is waiting
    python tools/release.py check                                     every test, then a play-through of a deploy copy of this checkout
    python tools/release.py prepare                                   check side branch + v3-dev together, then open the release pull request
    python tools/release.py publish --pr N --sha HEAD --approved "George, ..."   merge it, wait for the deploy, check the live page
    python tools/release.py verify [--wait MIN]                       check that the live page is v3-dev and works
    python tools/release.py undo --pr N                               open the pull request that takes release N back (publish it like any other)

Nothing goes live without George's own go: `publish` needs --approved, his words, which it writes on the pull request, and --sha, the commit he
said go to, so that work added later cannot go live with it.
Needs git, node, npm, a Chrome, Edge or Chromium, and `gh` signed in for everything except `check` and `verify`."""
from __future__ import annotations

import argparse
import contextlib
import json
import os
import re
import shutil
import subprocess
import sys
import tarfile
import tempfile
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "live_ci"))
import stamp_version  # noqa: E402

REPO = "George-The-G/SF-DEATH-FOG-DETECTION"
API = f"repos/{REPO}"
LIVE = "https://george-the-g.github.io/SF-DEATH-FOG-DETECTION/v3/"
BETA = "https://deathfog-beta.dgcnpbvrvf.workers.dev/v3/"
LIVE_BRANCH, SIDE_BRANCH = "v3-dev", "claude/project-thread-3tee9c"
SHIPPED = ("site/v3", "live_ci", "microclimate")       # what the collect workflow copies from v3-dev
NODE_TOOLS = ("three@0.160.0", "three-gpu@npm:three@0.187.0", "playwright-core@1.63.0")    # three-gpu: what beta draws WebGPU with (site/v3/gpu/map.js)
MAX_WEATHER_AGE_MIN = 120


class Stop(Exception):
    """A reason not to go on, in words for the person who ran the command."""


# @sec: helpers
def run(*cmd, cwd=None, env=None, ok=False, timeout=600) -> subprocess.CompletedProcess:
    """Run a program and return the result; raises Stop with its last lines when it fails, unless ok=True."""
    exe = shutil.which(cmd[0]) or cmd[0]                # finds npm.cmd on Windows
    p = subprocess.run([exe, *map(str, cmd[1:])], cwd=cwd or ROOT, env={**os.environ, **(env or {})}, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=timeout)
    if p.returncode and not ok:
        raise Stop(f"`{' '.join(map(str, cmd[:4]))}` failed:\n" + "\n".join((p.stdout + p.stderr).strip().splitlines()[-25:]))
    return p


def git(*args, cwd=None) -> str:
    return run("git", *args, cwd=cwd).stdout.strip()


def gh(path, *args):
    """One GitHub REST call through the signed-in gh program."""
    out = run("gh", "api", path, *args).stdout
    return json.loads(out) if out.strip() else None


def get(url, method="GET") -> tuple[int, bytes]:
    try:
        with urllib.request.urlopen(urllib.request.Request(url, method=method, headers={"User-Agent": "deathfog-release-check"}), timeout=30) as r:
            return r.status, r.read()
    except urllib.error.HTTPError as e:
        return e.code, b""
    except (urllib.error.URLError, TimeoutError, ConnectionError):
        return 0, b""


def fetch(*branches) -> None:
    git("fetch", "-q", "origin", *(f"+refs/heads/{b}:refs/remotes/origin/{b}" for b in branches or (LIVE_BRANCH, SIDE_BRANCH)))


@contextlib.contextmanager
def deploy_copy(ref=None, tree=ROOT):
    """A temporary folder with site/v3 as the deploy makes it, stamped: from a commit (ref) or from the files in `tree`. Gives (folder, version, stamped files)."""
    with tempfile.TemporaryDirectory(prefix="deathfog-release-") as d:
        if ref:
            tar = Path(d) / "v3.tar"
            git("archive", "-o", tar, ref, "site/v3")
            with tarfile.open(tar) as t:
                t.extractall(d, **({"filter": "data"} if hasattr(tarfile, "data_filter") else {}))
        else:
            skip = shutil.ignore_patterns("live", "live_beta", "replay_synth")
            shutil.copytree(tree / "site" / "v3", Path(d) / "site" / "v3", ignore=lambda p, names: skip(p, names) if Path(p) == tree / "site" / "v3" else [])
        v3 = Path(d) / "site" / "v3"
        version = stamp_version.stamp(str(v3))
        yield Path(d) / "site", version, stamp_version.files(str(v3))


def live_version() -> str | None:
    m = re.search(rb'app\.js\?v=([0-9a-f]+)', get(f"{LIVE}index.html?t={int(time.time())}")[1])
    return m[1].decode() if m else None


def waiting(base=f"origin/{LIVE_BRANCH}", head=f"origin/{SIDE_BRANCH}") -> list[str]:
    """The pull requests merged into the side branch that are not live yet, oldest first."""
    log = git("log", "--merges", "--reverse", "--format=%s%x1f%b%x1e", f"{base}..{head}")
    out = []
    for item in filter(str.strip, log.split("\x1e")):
        subject, _, body = item.strip().partition("\x1f")
        m = re.match(r"Merge pull request #(\d+)", subject)
        if m:
            out.append(f"#{m[1]} {(body.strip().splitlines() or [''])[0]}".strip())
    return out


def undone(base=f"origin/{LIVE_BRANCH}", head=f"origin/{SIDE_BRANCH}") -> list[str]:
    """Undo commits that only the live branch has. While one is there, merging the side branch again would silently leave the undone work out."""
    log = git("log", "--no-merges", "--format=%h %s", f"{head}..{base}")
    return [line for line in log.splitlines() if re.match(r"\w+ Revert\b", line)]


# @sec: check
def node_tools() -> Path:
    """three.js and playwright-core for the tests and the browser, kept in artifacts/release (ignored by git)."""
    d = ROOT / "artifacts" / "release"
    want = "\n".join(NODE_TOOLS)
    mark = d / "installed.txt"
    if not mark.exists() or mark.read_text() != want:
        d.mkdir(parents=True, exist_ok=True)
        run("npm", "install", "--prefix", d, "--no-save", "--no-audit", "--no-fund", *NODE_TOOLS)
        mark.write_text(want)
    return d / "node_modules"


def tests(tree: Path, tools: Path) -> list[str]:
    """Every JavaScript and Python test of `tree`, in parallel. Returns what failed."""
    if not (tree / "server" / "relay" / "node_modules").exists():
        run("npm", "ci", "--no-audit", "--no-fund", cwd=tree / "server" / "relay")
    env = {"THREE_PATH": str(tools / "three" / "build" / "three.module.js")}
    js = sorted(p.relative_to(tree).as_posix() for p in (tree / "tests_js").rglob("*.mjs") if p.name.endswith(".test.mjs") or p.name.startswith("test_"))
    limit = {"JavaScript tests": 1200}                  # s: 6 to 7 minutes on most of GitHub's machines, over 10 on a slow one
    jobs = {"JavaScript tests": ("node", "--test", "--test-reporter=tap", *js), "Python tests": (sys.executable, "-m", "unittest", "discover", "-s", "tests")}
    bad = []
    with ThreadPoolExecutor() as ex:
        for name, p in zip(jobs, ex.map(lambda k: run(*jobs[k], cwd=tree, env=env, ok=True, timeout=limit.get(k, 600)), jobs)):
            text = p.stdout + p.stderr
            count = re.findall(r"^# (?:pass|fail|skipped) \d+|^Ran \d+ tests", text, re.M)
            print(f"  {name}: {'ok' if p.returncode == 0 else 'FAILED'} ({', '.join(c.strip('# ') for c in count)})", flush=True)
            if p.returncode:
                lines = [x for x in text.splitlines() if re.match(r"\s*not ok|(FAIL|ERROR):", x)]
                bad.append(f"{name} failed:\n" + "\n".join(lines[:20] or text.splitlines()[-20:]))
    return bad


def play(tools: Path, target: str, version: str, shots: Path) -> list[str]:
    """Open `target` (a folder with v3/ in it, or a web address) in a phone-sized browser: map, street, map. Returns what was wrong."""
    shots.mkdir(parents=True, exist_ok=True)
    env = {"NODE_PATH": str(tools), "NODE_USE_ENV_PROXY": "1"}
    p = run("node", ROOT / "tools" / "release_play.cjs", target, version, shots, env=env, ok=True, timeout=480)
    try:
        r = json.loads(p.stdout.strip().splitlines()[-1])
    except (IndexError, ValueError):
        return ["the browser check did not finish:\n" + (p.stderr or p.stdout)[-800:]]
    print(f"  Browser: {'ok' if not r['problems'] else 'FAILED'} (map ready in {r['readySeconds']} s, {r['files']} files, {r.get('drawn')}, {json.dumps(r.get('times', {}))}; pictures in {shots})", flush=True)
    return r["problems"]


def check(tree: Path = ROOT) -> str:
    """Every test and one play-through of the deploy copy of `tree`. Returns the version it would get; raises Stop when something is wrong."""
    tools = node_tools()
    bad = tests(tree, tools)
    with deploy_copy(tree=tree) as (site, version, _):  # after the tests: both together make the browser too slow to judge
        bad += play(tools, str(site), version, ROOT / "artifacts" / "release" / "check")
    if bad:
        raise Stop("Not ready to release.\n- " + "\n- ".join(bad))
    print(f"Ready. This would be version {version}.")
    return version


# @sec: beta
BETA_HEAD = """<meta name="robots" content="noindex"><script>{ const q = new URLSearchParams(location.search); if (!q.has('beta')) { q.set('beta', '1'); history.replaceState(history.state, '', '?' + q + location.hash); } }</script>"""


def beta_files(out: Path, tree: Path = ROOT) -> str:
    """Beta's page for its own address: the deploy copy of `tree`, which opens as beta without ?beta=1. Put in `out` only if it opens and plays. Returns its version."""
    os.environ["DEATHFOG_COMMIT"] = git("log", "-1", "--format=%H %cI", cwd=tree)      # goes into version.json, which publish.mjs waits for
    with deploy_copy(tree=tree) as (site, version, _):
        page = site / "v3" / "index.html"
        text = page.read_text(encoding="utf-8")
        if text.count("<head>") != 1:
            raise Stop("site/v3/index.html has no <head> to mark as beta.")
        page.write_text(text.replace("<head>", "<head>\n" + BETA_HEAD), encoding="utf-8", newline="\n")
        bad = play(node_tools(), str(site), version, ROOT / "artifacts" / "release" / "beta")
        if bad:
            raise Stop("The page does not open, so beta stays as it was.\n- " + "\n- ".join(bad))
        shutil.rmtree(out, ignore_errors=True)
        shutil.copytree(site, out)
    return version


def beta_run(sha: str, wait_min: float) -> dict:
    """The finished beta run of a merge, or of a newer merge that replaced it."""
    end, url = time.time() + wait_min * 60, f"{API}/actions/runs?branch={SIDE_BRANCH}&event=push&per_page=30"
    while time.time() < end:
        runs = [r for r in (gh(url) or {}).get("workflow_runs") or [] if r["name"] == "beta"]      # newest first
        at = next((i for i, r in enumerate(runs) if r["head_sha"] == sha), None)
        for r in runs[: at + 1][::-1] if at is not None else []:
            job = next((j for j in gh(f"{API}/actions/runs/{r['id']}/jobs")["jobs"] if j["name"] == "beta"), {})
            if job.get("conclusion") not in (None, "cancelled"):
                return job
        time.sleep(15)
    raise Stop(f"Beta has not finished after {wait_min:g} minutes: https://github.com/{REPO}/actions/workflows/beta.yml")


def unnamed(tree: Path) -> str:
    """The levels of a tree that still go by a real road's name, one a line."""
    sys.path.insert(0, str(tree / "tools" / "tracks"))
    import levels
    d = tree / "site" / "v3" / "game" / "tracks"
    found = {p.parent.parent.name: levels.name_faults(p.parent.parent.name, d) for p in sorted(d.glob("*/source/level.toml"))}
    return "\n".join(f"{tid}: {', '.join(names)}" for tid, names in found.items() if names)


def cmd_beta(a) -> None:
    """Merge the current branch into the side branch and wait until beta has it."""
    branch = git("branch", "--show-current")
    if branch in ("", "main", LIVE_BRANCH, SIDE_BRANCH):
        raise Stop("Run this from the branch that holds your work.")
    if not a.reviewed.strip():
        raise Stop("--reviewed needs what the review found and what was fixed.")
    if git("status", "--porcelain", "--untracked-files=no"):
        raise Stop("Commit your work first.")
    if said := unnamed(ROOT):
        raise Stop(f"Players must not see a road's real name. Give these a nickname (Manage, or source/level.toml and a new list):\n{said}")
    fetch(SIDE_BRANCH)
    if run("git", "merge", "-q", "--no-edit", f"origin/{SIDE_BRANCH}", ok=True).returncode:
        files = git("diff", "--name-only", "--diff-filter=U")
        run("git", "merge", "--abort", ok=True)
        raise Stop(f"Your branch and beta changed the same lines. Run `git merge origin/{SIDE_BRANCH}`, settle these files, commit, and run this again:\n{files}")
    if not git("diff", "--name-only", f"origin/{SIDE_BRANCH}", "HEAD"):
        raise Stop("Beta already has all of this branch.")
    git("push", "-q", "-u", "origin", branch)
    head, owner = git("rev-parse", "HEAD"), REPO.split("/")[0]
    open_ = gh(f"{API}/pulls?state=open&base={SIDE_BRANCH}&head={owner}:{branch}")
    body = Path(a.body).read_text(encoding="utf-8") if a.body else a.what
    pr = open_[0] if open_ else gh(f"{API}/pulls", "-f", f"title={a.what}", "-f", f"body={body}", "-f", f"base={SIDE_BRANCH}", "-f", f"head={branch}")
    gh(f"{API}/issues/{pr['number']}/comments", "-f", f"body=Review: {a.reviewed.strip()}\n\nMerged at {head[:7]} with `tools/release.py beta`.\n\n---\n_Generated by [Claude Code](https://claude.ai/code)_")
    sha = gh(f"{API}/pulls/{pr['number']}/merge", "-X", "PUT", "-f", "merge_method=merge", "-f", f"sha={head}")["sha"]
    print(f"Merged #{pr['number']}. Beta follows in a few minutes.", flush=True)
    job = beta_run(sha, a.wait)
    if job["conclusion"] != "success":
        raise Stop(f"Beta stays as it was, because the new page did not pass: {job['html_url']}\nFix it on your branch and run this again.")
    print(f"On beta: {BETA}")


# @sec: live page
def verify(wait_min: float = 0, ref: str = f"origin/{LIVE_BRANCH}") -> None:
    """The live page runs the version of `ref`, every file of it is there, the weather is fresh, and it plays."""
    with deploy_copy(ref) as (_, want, names):
        pass
    end = time.time() + wait_min * 60
    print(f"Expecting version {want} on {LIVE}", flush=True)
    while (have := live_version()) != want:
        if time.time() > end:
            raise Stop(f"The live page is version {have}, not {want}. Look at the last collect run: https://github.com/{REPO}/actions/workflows/collect.yml")
        time.sleep(20)
    with ThreadPoolExecutor(8) as ex:
        codes = list(ex.map(lambda n: get(f"{LIVE}{n}?v={want}", "HEAD")[0], names))
    bad = [f"{n} answers {c}" for n, c in zip(names, codes) if c != 200]
    print(f"  Files: {len(names) - len(bad)} of {len(names)} there", flush=True)
    bad += weather()
    bad += play(node_tools(), LIVE, want, ROOT / "artifacts" / "release" / "live")
    if bad:
        raise Stop("The live page has a problem. To take the release back: python tools/release.py undo --pr N\n- " + "\n- ".join(bad))
    print(f"Live and working: version {want}, {LIVE}")


def weather() -> list[str]:
    try:
        s = json.loads(get(f"{LIVE}live/status.json?t={int(time.time())}")[1])
        made = re.sub(r"\.\d+", "", s["generated_iso"]).replace("Z", "+00:00")
        from datetime import datetime, timezone
        age = (datetime.now(timezone.utc) - datetime.fromisoformat(made)).total_seconds() / 60
    except (ValueError, KeyError):
        return ["the weather file live/status.json cannot be read"]
    print(f"  Weather: {'ok' if s.get('ok') else 'FAILED'}, {age:.0f} minutes old", flush=True)
    return [] if s.get("ok") and age < MAX_WEATHER_AGE_MIN else [f"the live weather is {age:.0f} minutes old (ok: {s.get('ok')})"]


# @sec: commands
def cmd_status(_a) -> None:
    fetch()
    with deploy_copy(f"origin/{LIVE_BRANCH}") as (_, want, _n):
        pass
    have = live_version()
    print(f"Live page:   version {have}, {LIVE}")
    print(f"{LIVE_BRANCH}:      version {want}, last change {git('log', '-1', '--format=%h %s (%cr)', f'origin/{LIVE_BRANCH}')}")
    print("             " + ("the live page is up to date" if have == want else "not live yet: the next collect run publishes it, or run `deploy`"))
    run_ = (gh(f"{API}/actions/workflows/collect.yml/runs?per_page=1") or {}).get("workflow_runs") or []
    if run_:
        print(f"Last deploy: {run_[0]['status']} {run_[0]['conclusion'] or ''} {run_[0]['html_url']}")
    todo = waiting()
    print(f"Waiting on the side branch: {len(todo) or 'nothing'}" + "".join(f"\n  {t}" for t in todo))
    for u in undone():
        print(f"Undone on the live branch: {u}")


def stop_if_undone() -> None:
    fetch()
    if undone():
        raise Stop(f"{LIVE_BRANCH} carries an undo that the side branch does not have:\n  " + "\n  ".join(undone()) + "\nA new release would leave that work out. Do section \"After an undo\" of docs/runbooks/RELEASE.md first.")


def cmd_check(_a) -> None:
    if os.environ.get("GITHUB_HEAD_REF") == SIDE_BRANCH and os.environ.get("GITHUB_BASE_REF") == LIVE_BRANCH:
        stop_if_undone()                                # on GitHub, for a release pull request that George merges by button
    check()


def cmd_test(_a) -> None:
    bad = tests(ROOT, node_tools())
    if bad:
        raise Stop("\n- ".join(bad))


def cmd_prepare(_a) -> None:
    stop_if_undone()
    side, items = git("rev-parse", f"origin/{SIDE_BRANCH}"), waiting()
    if not git("diff", "--name-only", f"origin/{LIVE_BRANCH}...{side}"):
        raise Stop("Nothing to release: the side branch has nothing that is not live.")
    with tempfile.TemporaryDirectory(prefix="deathfog-release-") as d:
        tree = Path(d) / "tree"
        git("worktree", "add", "-q", "--detach", tree, f"origin/{LIVE_BRANCH}")
        try:
            git("-c", "user.name=release", "-c", "user.email=release@localhost", "merge", "-q", "--no-edit", side, cwd=tree)
            version = check(tree)
        finally:
            run("git", "worktree", "remove", "--force", tree, ok=True)
    body = f"Puts version `{version}` on {LIVE}\n\n" + "\n".join(f"- {i}" for i in items) + (
        f"\n\nTested at {side[:7]} together with `{LIVE_BRANCH}`: every test, and a play-through of the deploy copy.\n\n"
        "**Merging this puts it live** in about 10 minutes, so George merges it, or says go. Undo: the Revert button here, then merge what it makes.")
    owner = REPO.split("/")[0]
    open_ = gh(f"{API}/pulls?state=open&base={LIVE_BRANCH}&head={owner}:{SIDE_BRANCH}")
    args = ("-f", f"title=Release: {len(items)} updates to the live page", "-f", f"body={body}")
    pr = gh(f"{API}/pulls/{open_[0]['number']}", "-X", "PATCH", *args) if open_ else gh(f"{API}/pulls", *args, "-f", f"base={LIVE_BRANCH}", "-f", f"head={SIDE_BRANCH}")
    print(f"Release pull request: {pr['html_url']}\nAfter George's go: python tools/release.py publish --pr {pr['number']} --sha {side[:7]} --approved \"...\"")


def cmd_publish(a) -> None:
    if not a.approved.strip():
        raise Stop("--approved needs George's own words, and where he said them.")
    pr = gh(f"{API}/pulls/{a.pr}")
    head = pr["head"]["sha"]
    if pr["base"]["ref"] != LIVE_BRANCH or pr["state"] != "open":
        raise Stop(f"#{a.pr} is not an open pull request into {LIVE_BRANCH}.")
    if len(a.sha) < 7 or not head.startswith(a.sha.lower()):
        raise Stop(f"#{a.pr} is at {head[:7]}, not at {a.sha}. If work was added after George's go, he has to say go again.")
    note = f"Approved: {a.approved.strip()}\n\nMerged at {head[:7]} with `tools/release.py publish`."
    gh(f"{API}/issues/{a.pr}/comments", "-f", f"body={note}")
    merged = gh(f"{API}/pulls/{a.pr}/merge", "-X", "PUT", "-f", "merge_method=merge", "-f", f"sha={head}")
    print(f"Merged #{a.pr} as {merged['sha'][:7]}.", flush=True)
    cmd_deploy(a)


def cmd_deploy(a) -> None:
    """Start the collect workflow now instead of waiting for its next turn, then check the live page."""
    gh(f"{API}/actions/workflows/collect.yml/dispatches", "-f", "ref=main")
    print("Deploy started. It takes about 5 to 10 minutes.", flush=True)
    fetch(LIVE_BRANCH)
    verify(a.wait)


def cmd_undo(a) -> None:
    fetch()
    pr = gh(f"{API}/pulls/{a.pr}")
    if not pr.get("merged") or pr["base"]["ref"] != LIVE_BRANCH:
        raise Stop(f"#{a.pr} was not merged into {LIVE_BRANCH}, so there is nothing to undo.")
    sha, branch = pr["merge_commit_sha"], a.branch or f"undo-release-{a.pr}"
    parents = git("rev-list", "--parents", "-n", "1", sha).split()[1:]
    with tempfile.TemporaryDirectory(prefix="deathfog-release-") as d:
        tree = Path(d) / "tree"
        git("worktree", "add", "-q", "--detach", tree, f"origin/{LIVE_BRANCH}")
        try:
            git("-c", "user.name=release", "-c", "user.email=release@localhost", "revert", "--no-edit", *(["-m", "1"] if len(parents) > 1 else []), sha, cwd=tree)
            git("push", "-q", "origin", f"HEAD:refs/heads/{branch}", cwd=tree)
        finally:
            run("git", "worktree", "remove", "--force", tree, ok=True)
    new = gh(f"{API}/pulls", "-f", f"title=Undo release #{a.pr}", "-f", f"base={LIVE_BRANCH}", "-f", f"head={branch}",
             "-f", f"body=Takes #{a.pr} off the live page. Nothing is lost: the work stays on the side branch. Merging this puts the page back in about 10 minutes.")
    print(f"Undo pull request: {new['html_url']}\nAfter George's go: python tools/release.py publish --pr {new['number']} --sha {new['head']['sha'][:7]} --approved \"...\"")


def main(argv=None) -> int:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="cmd", required=True)
    b = sub.add_parser("beta", help="put the current branch on beta")
    b.add_argument("what", help="what is new, in one line: the title of the pull request")
    b.add_argument("--reviewed", required=True, help="what the review found and what was fixed; it is written on the pull request")
    b.add_argument("--body", metavar="FILE", help="text of the pull request (default: the same line)")
    b.add_argument("--wait", type=float, default=15, metavar="MIN", help="how long to wait for beta")
    b.set_defaults(fn=cmd_beta)
    f = sub.add_parser("beta-files", help="what beta.yml publishes")
    f.add_argument("--out", type=Path, required=True)
    f.set_defaults(fn=lambda a: print(f"Beta would be version {beta_files(a.out)}."))
    sub.add_parser("test", help="every test, without the browser").set_defaults(fn=cmd_test)
    sub.add_parser("status").set_defaults(fn=cmd_status)
    sub.add_parser("check").set_defaults(fn=cmd_check)
    sub.add_parser("prepare").set_defaults(fn=cmd_prepare)
    c = sub.add_parser("publish")
    c.add_argument("--pr", type=int, required=True)
    c.add_argument("--approved", required=True, help="George's own words and where he said them")
    c.add_argument("--sha", required=True, help="the commit George said go to, at least 7 characters")
    c.set_defaults(fn=cmd_publish)
    d = sub.add_parser("deploy", help="publish what is already on v3-dev now, and check it")
    d.set_defaults(fn=cmd_deploy)
    v = sub.add_parser("verify")
    v.set_defaults(fn=lambda a: (fetch(LIVE_BRANCH), verify(a.wait)))
    for x, minutes in ((c, 25), (d, 25), (v, 0)):
        x.add_argument("--wait", type=float, default=minutes, metavar="MIN", help="how long to wait for the new version")
    u = sub.add_parser("undo")
    u.add_argument("--pr", type=int, required=True, help="the release pull request to take back")
    u.add_argument("--branch", default="", help="branch name to push the undo to")
    u.set_defaults(fn=cmd_undo)
    a = p.parse_args(argv)
    try:
        a.fn(a)
    except Stop as e:
        print(f"\nSTOPPED: {e}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
