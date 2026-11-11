"""Stage/activate an immutable client release; preserve authoritative runtime, uploads and old releases."""
from __future__ import annotations
import argparse
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import shutil
import subprocess
import tarfile


RELEASE = "r52"
LAYOUT = {
    "source": (Path("/srv/czcit"), "campus-20261111-r51", "routes-r52", "apps/client/dist"),
    "domestic": (Path("/srv/czcit-accel"), "static-r51", "r52", ""),
    "japan": (Path("/srv/czcit-jp"), "bootstrap", "r52", ""),
}


def validate_release(value: str) -> str:
    if not isinstance(value, str) or len(value) > 64 or not re.fullmatch(r"r[1-9][0-9]*", value):
        raise ValueError("Use a release such as r52 or r53")
    return value


def validate_directory(value: str, role: str | None = None) -> str:
    if not isinstance(value, str) or not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_-]{0,63}", value):
        raise ValueError("Use one release directory name, without paths or whitespace")
    patterns = {
        "source": r"(?:campus-[0-9]{8}-r[1-9][0-9]*|routes-r[1-9][0-9]*)",
        "domestic": r"(?:static-r[1-9][0-9]*|r[1-9][0-9]*)",
        "japan": r"(?:bootstrap|r[1-9][0-9]*)",
    }
    if role is not None and not re.fullmatch(patterns[role], value):
        raise ValueError(f"Unexpected previous release directory for {role}")
    return value


def verify_routes(routes: dict, release: str) -> None:
    assert routes == {
        "release": release,
        "assets": [f"https://{host}/releases/{release}/" for host in
                   ("47.100.217.181", "jp.czcit.online:9443", "czcit.online")],
        "realtime": [
            {"id": "domestic", "url": "wss://47.100.217.181/campus/ws"},
            {"id": "japan", "url": "wss://jp.czcit.online:9443/campus/ws"},
            {"id": "cdn", "url": "wss://czcit.online/campus/ws"},
        ],
        "probePath": "route-probe.bin",
    }, "Manifest routes do not match the requested release"


def load_manifest(path: Path, release: str = RELEASE) -> dict:
    release = validate_release(release)
    m = json.loads(path.read_text(encoding="utf-8"))
    assert m["format"] == "campus-route-release-v1" and m["release"] == release
    verify_routes(m["routes"], release)
    assert len(m["sourceCommit"]) == 40 and all(c in "0123456789abcdef" for c in m["sourceCommit"])
    records = m["files"]
    assert len(records) == len({r["path"] for r in records})
    for r in records:
        p = PurePosixPath(r["path"])
        assert r["path"] and p.as_posix() == r["path"] and not p.is_absolute() and ".." not in p.parts and "\\" not in r["path"]
        assert not r["path"].startswith(".") and not r["path"].endswith((".db", ".map", ".pem", ".key"))
        assert isinstance(r["bytes"], int) and r["bytes"] >= 0 and re.fullmatch(r"[0-9a-f]{64}", r["sha256"])
    assert {"index.html", "route-boot.js", "route-probe.bin", m["entry"]["module"], *m["entry"]["css"]}.issubset({r["path"] for r in records})
    return m


def client_root(release: Path, sub: str) -> Path:
    parent = release
    for part in PurePosixPath(sub).parts:
        assert part not in (".", "..")
        parent /= part
        assert not parent.is_symlink()
    assert parent.resolve().is_relative_to(release.resolve(strict=True))
    return parent


def verify(root: Path, m: dict) -> None:
    assert not root.is_symlink()
    release = validate_release(m["release"])
    verify_routes(m["routes"], release)
    root = root.resolve(strict=True)
    for r in m["files"]:
        p = root / r["path"]
        assert not p.is_symlink() and p.resolve(strict=True).is_relative_to(root)
        assert p.is_file() and p.stat().st_size == r["bytes"], r["path"]
        assert hashlib.sha256(p.read_bytes()).hexdigest() == r["sha256"], r["path"]
    html = (root / "index.html").read_text(encoding="utf-8")
    for name, expected in (("ROUTES", m["routes"]), ("ENTRY", m["entry"])):
        marker = f"window.__CAMPUS_{name}__="
        assert html.count(marker) == 1, f"Missing or repeated embedded {name}"
        source = html.split(marker, 1)[1]
        actual, end = json.JSONDecoder().raw_decode(source)
        assert actual == expected and source[end:].startswith(";"), f"Embedded {name} differs from manifest"


def switch(base: Path, destination: Path, label: str, release: str = RELEASE) -> None:
    release = validate_release(release)
    assert label in ("next", "rollback")
    pending = base / (f"current.{release}-" + label)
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
    requested_release = getattr(args, "release", None)
    release_id = validate_release(RELEASE if requested_release is None else requested_release)
    requested_previous = getattr(args, "previous", None)
    old_name = validate_directory(old_name if requested_previous is None else requested_previous,
                                  None if requested_previous is None else args.role)
    if requested_release is not None:
        new_name = f"routes-{release_id}" if args.role == "source" else release_id
    new_name = validate_directory(new_name)
    assert args.phase in ("stage", "activate")
    assert base.is_dir() and not base.is_symlink() and (base / "current").is_symlink()
    releases = base / "releases"
    assert releases.is_dir() and not releases.is_symlink()
    assert releases.resolve(strict=True).is_relative_to(base.resolve(strict=True))
    previous = releases / old_name
    release = releases / new_name
    assert previous.is_dir() and not previous.is_symlink()
    assert previous.resolve(strict=True).is_relative_to(releases.resolve(strict=True))
    assert (base / "current").resolve(strict=True) == previous.resolve(strict=True)
    assert not release.is_symlink()
    for label in ("next", "rollback"):
        pending = base / f"current.{release_id}-{label}"
        assert not pending.exists() and not pending.is_symlink()
    if args.phase == "stage":
        assert not release.exists() and not release.is_symlink()
        m = load_manifest(args.manifest, release_id)
        assert hashlib.sha256(args.archive.read_bytes()).hexdigest() == m["archiveSha256"]
        with tarfile.open(args.archive) as archive:
            members = archive.getmembers()
            records = {r["path"]: r for r in m["files"]}
            assert len(members) == len(records) and {p.name for p in members} == set(records)
            for p in members:
                assert p.isfile() and p.size == records[p.name]["bytes"]
                assert hashlib.sha256(archive.extractfile(p).read()).hexdigest() == records[p.name]["sha256"]
        if args.role == "source":
            assert (previous / "apps/server/data").is_symlink()
            assert (previous / "apps/server/data").resolve(strict=True) == (base / "shared/data").resolve(strict=True)
            subprocess.run(["cp", "-a", "--reflink=auto", str(previous), str(release)], check=True)
        else:
            release.mkdir()
            if args.role == "domestic":
                # Retain old hashed entries still requested by already-open pages.
                for path in previous.iterdir():
                    if path.is_dir() and not path.is_symlink():
                        shutil.copytree(path, release / path.name, symlinks=True)
                    elif path.is_file() and not path.name.startswith("."):
                        shutil.copy2(path, release / path.name)
        root = client_root(release, sub)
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
            assert (release / "apps/server/data").is_symlink()
            assert (release / "apps/server/data").resolve(strict=True) == (base / "shared/data").resolve(strict=True)
        print(f"{args.role}: {release_id} staged and all {len(m['files'])} hashes verified; current retained")
        return
    assert release.is_dir()
    assert release.resolve(strict=True).is_relative_to(releases.resolve(strict=True))
    m = load_manifest(release / ".route-release-manifest.json", release_id)
    verify(client_root(release, sub), m)
    subprocess.run(["systemctl", "is-active", "--quiet", "czcit-jp" if args.role == "japan" else "nginx"], check=True)
    if args.role == "source":
        subprocess.run(["systemctl", "is-active", "--quiet", "czcit"], check=True)
    health(args.role)
    try:
        switch(base, release, "next", release_id)
        health(args.role)
    except BaseException:
        switch(base, previous, "rollback", release_id)
        health(args.role)
        raise
    print(f"{args.role}: {release_id} active; no game service restart or data migration")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("role", choices=LAYOUT)
    parser.add_argument("phase", choices=("stage", "activate"))
    parser.add_argument("--release", type=validate_release, default=RELEASE)
    parser.add_argument("--previous", help="Previous directory inside the selected role's releases folder")
    parser.add_argument("--archive", type=Path)
    parser.add_argument("--manifest", type=Path)
    args = parser.parse_args()
    if args.phase == "stage" and not (args.archive and args.manifest):
        parser.error("stage requires --archive and --manifest")
    deploy(args)
