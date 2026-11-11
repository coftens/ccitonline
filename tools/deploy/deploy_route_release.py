"""Stage/activate the immutable r52 client; preserve authoritative runtime, uploads and old releases."""
import argparse
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import shutil
import subprocess
import tarfile


LAYOUT = {
    "source": (Path("/srv/czcit"), "campus-20261111-r51", "routes-r52", "apps/client/dist"),
    "domestic": (Path("/srv/czcit-accel"), "static-r51", "r52", ""),
    "japan": (Path("/srv/czcit-jp"), "bootstrap", "r52", ""),
}


def load_manifest(path: Path) -> dict:
    m = json.loads(path.read_text())
    assert m["format"] == "campus-route-release-v1" and m["release"] == "r52"
    assert len(m["sourceCommit"]) == 40 and all(c in "0123456789abcdef" for c in m["sourceCommit"])
    records = m["files"]
    assert len(records) == len({r["path"] for r in records})
    for r in records:
        p = PurePosixPath(r["path"])
        assert not p.is_absolute() and ".." not in p.parts and "\\" not in r["path"]
        assert not r["path"].startswith(".") and not r["path"].endswith((".db", ".map", ".pem", ".key"))
        assert r["bytes"] >= 0 and len(r["sha256"]) == 64
    assert {"index.html", "route-boot.js", "route-probe.bin", m["entry"]["module"], *m["entry"]["css"]}.issubset({r["path"] for r in records})
    return m


def verify(root: Path, m: dict) -> None:
    root = root.resolve(strict=True)
    for r in m["files"]:
        p = root / r["path"]
        assert not p.is_symlink() and p.resolve(strict=True).is_relative_to(root)
        assert p.is_file() and p.stat().st_size == r["bytes"], r["path"]
        assert hashlib.sha256(p.read_bytes()).hexdigest() == r["sha256"], r["path"]
    html = (root / "index.html").read_text()
    assert "window.__CAMPUS_ROUTES__=" in html and "window.__CAMPUS_ENTRY__=" in html
    assert "https://jp.czcit.online:9443/releases/r52/" in html


def switch(base: Path, destination: Path, label: str) -> None:
    pending = base / ("current.r52-" + label)
    assert not pending.exists() and not pending.is_symlink()
    pending.symlink_to(destination, target_is_directory=True)
    os.replace(pending, base / "current")


def health(role: str) -> None:
    if role == "source":
        url = "http://127.0.0.1/campus/api/health"
    elif role == "domestic":
        url = "https://47.100.217.181/campus/api/health"
    else:
        url = "https://jp.czcit.online:9443/campus/api/health"
    import urllib.request
    with urllib.request.urlopen(url, timeout=12) as response:
        assert json.load(response).get("ok") is True


def deploy(args) -> None:
    base, old_name, new_name, sub = LAYOUT[args.role]
    previous = base / "releases" / old_name
    release = base / "releases" / new_name
    assert base.is_dir() and (base / "current").is_symlink()
    assert (base / "current").resolve(strict=True) == previous.resolve(strict=True)
    assert previous.is_dir() and not previous.is_symlink()
    if args.phase == "stage":
        assert not release.exists() and not release.is_symlink()
        m = load_manifest(args.manifest)
        assert hashlib.sha256(args.archive.read_bytes()).hexdigest() == m["archiveSha256"]
        with tarfile.open(args.archive) as archive:
            members = archive.getmembers()
            records = {r["path"]: r for r in m["files"]}
            assert len(members) == len(records) and {p.name for p in members} == set(records)
            for p in members:
                assert p.isfile() and p.size == records[p.name]["bytes"]
                assert hashlib.sha256(archive.extractfile(p).read()).hexdigest() == records[p.name]["sha256"]
        if args.role == "source":
            assert (previous / "apps/server/data").resolve(strict=True) == Path("/srv/czcit/shared/data")
            subprocess.run(["cp", "-a", "--reflink=auto", str(previous), str(release)], check=True)
        else:
            release.mkdir()
            if args.role == "domestic":
                # Retain old hashed entries still requested by already-open r51 pages.
                for path in previous.iterdir():
                    if path.is_dir() and not path.is_symlink():
                        shutil.copytree(path, release / path.name, symlinks=True)
                    elif path.is_file() and not path.name.startswith("."):
                        shutil.copy2(path, release / path.name)
        root = release / sub
        root.mkdir(parents=True, exist_ok=True)
        with tarfile.open(args.archive) as archive:
            for p in archive.getmembers():
                target = root / p.name
                assert target.resolve().is_relative_to(root.resolve()) and not target.is_symlink()
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_bytes(archive.extractfile(p).read())
                target.chmod(0o644)
        verify(root, m)
        shutil.copy2(args.manifest, release / ".route-release-manifest.json")
        if args.role == "source":
            assert (release / "apps/server/data").resolve(strict=True) == Path("/srv/czcit/shared/data")
        print(f"{args.role}: r52 staged and all {len(m['files'])} hashes verified; current retained")
        return
    m = load_manifest(release / ".route-release-manifest.json")
    verify(release / sub, m)
    subprocess.run(["systemctl", "is-active", "--quiet", "czcit-jp" if args.role == "japan" else "nginx"], check=True)
    if args.role == "source":
        subprocess.run(["systemctl", "is-active", "--quiet", "czcit"], check=True)
    health(args.role)
    try:
        switch(base, release, "next")
        health(args.role)
    except BaseException:
        switch(base, previous, "rollback")
        health(args.role)
        raise
    print(f"{args.role}: r52 active; no game service restart or data migration")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("role", choices=LAYOUT)
    parser.add_argument("phase", choices=("stage", "activate"))
    parser.add_argument("--archive", type=Path)
    parser.add_argument("--manifest", type=Path)
    args = parser.parse_args()
    if args.phase == "stage" and not (args.archive and args.manifest):
        parser.error("stage requires --archive and --manifest")
    deploy(args)
