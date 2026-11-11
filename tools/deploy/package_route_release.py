"""Package one immutable client build and its same-origin failover bootstrap (no player data)."""
from __future__ import annotations
import argparse
import hashlib
import io
import json
from pathlib import Path
import re
import subprocess
import tarfile


ROOT = Path(__file__).resolve().parents[2]
RELEASE = "r52"


def validate_release(value: str) -> str:
    if not isinstance(value, str) or len(value) > 64 or not re.fullmatch(r"r[1-9][0-9]*", value):
        raise ValueError("Use a release such as r52 or r53")
    return value


def release_routes(release: str = RELEASE) -> dict:
    release = validate_release(release)
    return {
        "release": release,
        "assets": [
            f"https://47.100.217.181/releases/{release}/",
            f"https://jp.czcit.online:9443/releases/{release}/",
            f"https://czcit.online/releases/{release}/",
        ],
        "realtime": [
            {"id": "domestic", "url": "wss://47.100.217.181/campus/ws"},
            {"id": "japan", "url": "wss://jp.czcit.online:9443/campus/ws"},
            {"id": "cdn", "url": "wss://czcit.online/campus/ws"},
        ],
        "probePath": "route-probe.bin",
    }


ROUTES = release_routes()


def digest(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def bootstrap(index: str, boot: str, routes: dict | None = None) -> tuple[str, dict]:
    modules = re.findall(r'<script\b[^>]*\btype="module"[^>]*\bsrc="([^"]+)"[^>]*></script>', index)
    css = re.findall(r'<link\b[^>]*\brel="stylesheet"[^>]*\bhref="([^"]+)"[^>]*>', index)
    if len(modules) != 1 or not css:
        raise ValueError("Cannot identify the unique client entry and styles")
    paths = [modules[0], *css]
    if any(not re.fullmatch(r"/assets/[A-Za-z0-9_-]+\.(js|css)", p) for p in paths):
        raise ValueError("Unexpected build entry path")
    index = re.sub(r'<script\b[^>]*\btype="module"[^>]*\bsrc="[^"]+"[^>]*></script>', "", index)
    index = re.sub(r'<link\b[^>]*\brel="(?:stylesheet|modulepreload)"[^>]*>', "", index)
    # The loading overlay must remain visible while all external styles are still being recovered.
    loading_style = '<style>html,body{margin:0;background:#22382a}#loading{position:fixed;inset:0;z-index:100;display:grid;place-items:center;background:#22382a;color:#3e2512}#loading .panel{padding:18px 26px;background:#f9dca0;border:2px solid #5a2a0c;text-align:center;max-width:calc(100vw - 24px)}#loading-detail{font-size:12px;line-height:20px}#loading .btn{min-height:44px;min-width:88px;padding:8px 16px;font-size:12px;margin-top:12px}</style>'
    index = index.replace("</head>", loading_style + "</head>")
    entry = {"module": modules[0].lstrip("/"), "css": [p.lstrip("/") for p in css]}
    # Escape the HTML closing delimiter even if a future boot string happens to contain it.
    source = ("window.__CAMPUS_ROUTES__=" + json.dumps(routes or ROUTES, separators=(",", ":")) + ";\n" +
              "window.__CAMPUS_ENTRY__=" + json.dumps(entry, separators=(",", ":")) + ";\n" + boot)
    source = source.replace("</script", "<\\/script")
    if index.count("</body>") != 1:
        raise ValueError("Unexpected HTML body")
    index = index.replace("</body>", '<script type="module">\n' + source + "\n</script>\n</body>")
    if "campus-realtime" in index or "/src/main.ts" in index:
        raise ValueError("The release still contains a development or fixed realtime entry")
    return index, entry


def package(output: Path, release: str = RELEASE) -> dict:
    release = validate_release(release)
    routes = release_routes(release)
    if output.exists() or not output.resolve().is_relative_to(ROOT / "output"):
        raise ValueError("Use a new directory inside the ignored output folder")
    if subprocess.check_output(["git", "status", "--porcelain", "--untracked-files=no"], cwd=ROOT).strip():
        raise ValueError("Commit tracked changes before packaging")
    commit = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip()
    dist = ROOT / "apps/client/dist"
    boot = (dist / "route-boot.js").read_text(encoding="utf-8")
    html, entry = bootstrap((dist / "index.html").read_text(encoding="utf-8"), boot, routes)
    files = {}
    for path in sorted(p for p in dist.rglob("*") if p.is_file()):
        relative = path.relative_to(dist).as_posix()
        if path.is_symlink() or relative.endswith((".map", ".db")) or relative.startswith("."):
            raise ValueError("Unexpected artifact in client build")
        files[relative] = html.encode("utf-8") if relative == "index.html" else path.read_bytes()
    # Deterministic incompressible bytes: throughput samples cannot become misleading gzip size tests.
    files["route-probe.bin"] = b"".join(hashlib.sha256(f"campus-{release}-probe-{i}".encode()).digest() for i in range(8192))
    for path in [entry["module"], *entry["css"]]:
        if path not in files:
            raise ValueError("Missing client entry file")
    output.mkdir(parents=True)
    archive_path = output / f"client-{release}.tar.gz"
    with tarfile.open(archive_path, "w:gz") as archive:
        for name, data in sorted(files.items()):
            info = tarfile.TarInfo(name)
            info.size, info.mode, info.mtime = len(data), 0o644, 0
            archive.addfile(info, io.BytesIO(data))
    manifest = {"format": "campus-route-release-v1", "release": release, "sourceCommit": commit,
                "entry": entry, "routes": routes,
                "files": [{"path": name, "bytes": len(data), "sha256": digest(data)} for name, data in sorted(files.items())],
                "archiveSha256": digest(archive_path.read_bytes())}
    (output / f"client-{release}.manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    summary = {"archive": str(archive_path), "manifest": str(output / f"client-{release}.manifest.json"),
               "files": len(files), "bytes": archive_path.stat().st_size, "sourceCommit": commit,
               "sha256": manifest["archiveSha256"], "entry": entry}
    (output / "release.json").write_text(json.dumps(summary, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return summary


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("--release", type=validate_release, default=RELEASE)
    args = parser.parse_args()
    print(json.dumps(package(args.output.resolve(), args.release), ensure_ascii=False))
