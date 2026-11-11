"""Exercise actual r52 bootstrap/manifest/stage/rollback functions with new isolated fixtures."""
import hashlib
import importlib.util
import io
import json
from pathlib import Path
from types import SimpleNamespace
import tarfile
import tempfile
from unittest.mock import patch


ROOT = Path(__file__).resolve().parents[2]


def module(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    loaded = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(loaded)
    return loaded


def rejected(run):
    try:
        run()
    except (AssertionError, ValueError, FileNotFoundError):
        return
    raise AssertionError("Unsafe fixture was unexpectedly accepted")


def main():
    build = module("route_package", ROOT / "tools/deploy/package_route_release.py")
    deploy = module("route_deploy", ROOT / "tools/deploy/deploy_route_release.py")
    index = '<html><head><script type="module" crossorigin src="/assets/index-example.js"></script><link rel="modulepreload" href="/assets/phaser-x.js"><link rel="stylesheet" crossorigin href="/assets/index-example.css"></head><body></body></html>'
    html, entry = build.bootstrap(index, "window.bootReady=true;")
    assert 'src="/assets/' not in html and "modulepreload" not in html and 'rel="stylesheet"' not in html
    assert html.count("window.__CAMPUS_ROUTES__=") == 1 and entry["module"] == "assets/index-example.js"
    assert 'https://jp.czcit.online:9443/releases/r52/' in html
    rejected(lambda: build.bootstrap(index.replace("index-example.js", "../unsafe.js"), ""))
    rejected(lambda: build.bootstrap(index.replace("</head>", '<script type="module" src="/assets/second.js"></script></head>'), ""))
    print("PASS actual bootstrap selects a unique entry and removes fixed/static tags")
    with tempfile.TemporaryDirectory(prefix="czcit-route-release-") as temporary:
        root = Path(temporary)
        files = {"index.html": html.encode(), "route-boot.js": b"window.bootReady=true;",
                 "route-probe.bin": b"probe", entry["module"]: b"export const ok=true;", entry["css"][0]: b"body{color:tan}"}
        archive_path = root / "client.tar.gz"
        with tarfile.open(archive_path, "w:gz") as archive:
            for name, data in files.items():
                info = tarfile.TarInfo(name)
                info.size, info.mode = len(data), 0o644
                archive.addfile(info, io.BytesIO(data))
        manifest = {"format": "campus-route-release-v1", "release": "r52", "sourceCommit": "a" * 40,
                    "entry": entry, "routes": build.ROUTES,
                    "files": [{"path": name, "bytes": len(data), "sha256": hashlib.sha256(data).hexdigest()} for name, data in files.items()],
                    "archiveSha256": hashlib.sha256(archive_path.read_bytes()).hexdigest()}
        manifest_path = root / "manifest.json"
        manifest_path.write_text(json.dumps(manifest))
        deploy.load_manifest(manifest_path)
        unsafe = dict(manifest)
        unsafe["files"] = [*manifest["files"], {"path": "../outside", "bytes": 1, "sha256": "0" * 64}]
        unsafe_path = root / "unsafe.json"
        unsafe_path.write_text(json.dumps(unsafe))
        rejected(lambda: deploy.load_manifest(unsafe_path))
        unsafe["files"][-1]["path"] = "campus/private.key"
        unsafe_path.write_text(json.dumps(unsafe))
        rejected(lambda: deploy.load_manifest(unsafe_path))
        print("PASS real manifest validation rejects traversal and key files")
        for role in ("domestic", "japan"):
            base = root / role
            previous = base / "releases" / "previous"
            previous.mkdir(parents=True)
            (previous / "index.html").write_text("old page")
            if role == "domestic":
                (previous / "assets").mkdir()
                (previous / "assets/old-r51.js").write_text("retained r51")
            (base / "current").symlink_to(previous, target_is_directory=True)
            layout = {role: (base, "previous", "r52", "")}
            args = SimpleNamespace(role=role, phase="stage", archive=archive_path, manifest=manifest_path)
            with patch.object(deploy, "LAYOUT", layout):
                deploy.deploy(args)
                assert (base / "current").resolve() == previous
                new = base / "releases/r52"
                deploy.verify(new, manifest)
                if role == "domestic":
                    assert (new / "assets/old-r51.js").read_text() == "retained r51"
                args.phase = "activate"
                calls = []
                def fake_health(_):
                    calls.append((base / "current").resolve())
                    if len(calls) == 2:
                        raise RuntimeError("Injected post-switch outage")
                with patch.object(deploy, "health", fake_health), patch.object(deploy.subprocess, "run", return_value=None):
                    try:
                        deploy.deploy(args)
                    except RuntimeError:
                        pass
                    else:
                        raise AssertionError("Injected health failure did not reject activation")
                assert calls == [previous, new, previous] and (base / "current").resolve() == previous
                with patch.object(deploy, "health", return_value=None), patch.object(deploy.subprocess, "run", return_value=None):
                    deploy.deploy(args)
                assert (base / "current").resolve() == new
                (new / entry["module"]).write_text("tampered")
                rejected(lambda: deploy.verify(new, manifest))
        print("PASS real local stage/atomic switch/rollback retain old hashes and reject tampering")
    print("All r52 deployment fixture checks passed; no production server or database accessed")


if __name__ == "__main__":
    main()
