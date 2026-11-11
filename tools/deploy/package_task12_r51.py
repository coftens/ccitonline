"""Prepare the verified r50 -> r51 farming/UI delta without including player data."""
import argparse
import hashlib
import io
import json
from pathlib import Path
import re
import subprocess
import tarfile


ROOT = Path(__file__).resolve().parents[2]
BASELINES = {
    "source": [
        ("output/deploy-farming-20261110/release-055d68a.tar.gz", "494c7e7bdbd2b4e81adf4400ecf57423e52f64d5e6d16ed9a27edca3cb5b9d37"),
        ("output/deploy-hunger-r50/source-r50-final.tar.gz", "9d76d8d22ad85d102b9cdf51df9288c67e22f5a536f36ddae417b03593f9ce66"),
    ],
    "static": [
        ("output/deploy-farming-20261110/static-r49.tar.gz", "bf7e4b5d942ce595a6c41915137bb23f68f3d27bd006485e5a2a8c59c0d28146"),
        ("output/deploy-hunger-r50/static-r50-realtime.tar.gz", "555129a8a3ddc177fb6afb9172e4c78e3873896d4d88931395ccd400b814e030"),
    ],
}
CLIENT_SOURCE = [
    "apps/client/src/WorldScene.ts", "apps/client/src/style.css",
    "apps/client/src/ui/FarmHover.ts", "apps/client/src/ui/FarmMastery.css",
    "apps/client/src/ui/FarmSharing.css", "apps/client/src/ui/FarmSharing.ts",
    "apps/client/src/ui/FarmStarterGift.css", "apps/client/src/world/FarmEntranceLayer.ts",
    "apps/client/src/world/FarmGardenLayer.ts", "apps/client/src/world/FarmGiantsLayer.ts",
    "apps/client/src/world/FarmingLayer.ts",
]
RUNTIME_SOURCE = {"apps/server/src/farming.ts", "packages/shared/src/farming.ts"}
FIXED_RUNTIME = {"package.json", "package-lock.json", "apps/server/package.json",
                 "packages/shared/package.json", "packages/shared/classes.json"}
RUNTIME_PREFIXES = ("apps/server/src/", "packages/shared/src/", "apps/client/public/campus/")


def sha(data):
    return hashlib.sha256(data).hexdigest()


def baseline(role):
    records = {}
    for name, expected in BASELINES[role]:
        archive_path = ROOT / name
        if sha(archive_path.read_bytes()) != expected:
            raise ValueError("Published baseline archive does not match its recorded SHA256")
        # r49 package helpers use .tar.manifest.json; r50 delta uses .manifest.json.
        candidates = [archive_path.with_suffix(".manifest.json"),
                      archive_path.with_name(archive_path.name.removesuffix(".tar.gz") + ".manifest.json")]
        manifest_path = next(p for p in candidates if p.is_file())
        listed = json.loads(manifest_path.read_text(encoding="utf-8"))
        with tarfile.open(archive_path) as archive:
            members = archive.getmembers()
            by_name = {m.name: m for m in members}
            if len(by_name) != len(members) or set(by_name) != {r["path"] for r in listed}:
                raise ValueError("Baseline manifest and archive paths differ")
            for record in listed:
                member = by_name[record["path"]]
                size = record.get("bytes", record.get("size", member.size))
                if not member.isfile() or member.size != size:
                    raise ValueError("Baseline archive contains an invalid file")
                if sha(archive.extractfile(member).read()) != record["sha256"]:
                    raise ValueError("Baseline manifest hash differs from its archive")
                records[record["path"]] = {"path": record["path"], "bytes": size, "sha256": record["sha256"]}
    return records


def record(path, data):
    return {"path": path, "bytes": len(data), "sha256": sha(data)}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path, help="A new local output directory")
    args = parser.parse_args()
    output = args.output.resolve()
    if output.exists():
        raise SystemExit("Refusing to overwrite an existing release directory")
    if not output.is_relative_to(ROOT / "output"):
        raise SystemExit("Release archives must stay in the ignored local output directory")
    if subprocess.check_output(["git", "status", "--porcelain", "--untracked-files=no"], cwd=ROOT).strip():
        raise SystemExit("Commit tracked changes before packaging")
    commit = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip()
    source_base, static_base = baseline("source"), baseline("static")
    runtime = {p for p in source_base if p in FIXED_RUNTIME or p.startswith(RUNTIME_PREFIXES)}
    changed = {p for p in runtime if sha((ROOT / p).read_bytes()) != source_base[p]["sha256"]}
    added = {p.relative_to(ROOT).as_posix() for prefix in RUNTIME_PREFIXES
             for p in (ROOT / prefix).rglob("*") if p.is_file() and p.relative_to(ROOT).as_posix() not in runtime}
    if changed != RUNTIME_SOURCE or added:
        raise SystemExit("Runtime delta exceeds the two reviewed farming/shared files")
    dist = ROOT / "apps/client/dist"
    index = (dist / "index.html").read_bytes()
    if b"campus-realtime" in index or index.count(b"<head>") != 1:
        raise SystemExit("Unexpected client realtime metadata")
    js = re.findall(rb'src="/assets/(index-[^"/]+\.js)"', index)
    css = re.findall(rb'href="/assets/(index-[^"/]+\.css)"', index)
    if len(js) != 1 or len(css) != 1:
        raise SystemExit("Cannot identify the client build")
    static_files, source_files = {}, {}
    for file in sorted(p for p in dist.rglob("*") if p.is_file()):
        relative, data = file.relative_to(dist).as_posix(), file.read_bytes()
        source_path = "apps/client/dist/" + relative
        if source_path not in source_base or sha(data) != source_base[source_path]["sha256"]:
            source_files[source_path] = data
        if relative == "index.html":
            data = data.replace(b"<head>", b'<head>\n<meta name="campus-realtime" content="wss://czcit.online/campus/ws">', 1)
        if relative not in static_base or sha(data) != static_base[relative]["sha256"]:
            static_files[relative] = data
    expected_static = {"index.html", "assets/" + js[0].decode(), "assets/" + css[0].decode()}
    if set(static_files) != expected_static or set(source_files) != {"apps/client/dist/" + p for p in expected_static}:
        raise SystemExit("Client build delta exceeds the three reviewed files")
    for path in CLIENT_SOURCE + sorted(RUNTIME_SOURCE):
        source_files[path] = (ROOT / path).read_bytes()
    tracked = set(subprocess.check_output(
        ["git", "ls-files", "--", "apps/client/src", "apps/server/src", "packages/shared/src"],
        cwd=ROOT, text=True).splitlines())
    if not set(CLIENT_SOURCE).union(RUNTIME_SOURCE).issubset(tracked):
        raise SystemExit("Release source files must already be tracked by Git")
    output.mkdir(parents=True)
    summary = {"sourceCommit": commit, "js": js[0].decode(), "css": css[0].decode(), "bundles": {}}
    for role, files, previous in (("source", source_files, source_base), ("static", static_files, static_base)):
        archive_path = output / f"{role}-r51.tar.gz"
        with tarfile.open(archive_path, "w:gz") as archive:
            for path, data in sorted(files.items()):
                info = tarfile.TarInfo(path)
                info.size, info.mode = len(data), 0o644
                archive.addfile(info, io.BytesIO(data))
        # Exclude even the public dictionary from remote checks of shared/data.
        previous = [r for p, r in sorted(previous.items()) if not p.startswith("apps/server/data/")]
        manifest = {"format": "task12-r51-v1", "role": role, "sourceCommit": commit,
                    "js": summary["js"], "css": summary["css"], "previousFiles": previous,
                    "files": [record(p, data) for p, data in sorted(files.items())]}
        manifest_path = output / f"{role}-r51.manifest.json"
        manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        summary["bundles"][role] = {"archive": str(archive_path), "manifest": str(manifest_path),
                                    "files": len(files), "bytes": archive_path.stat().st_size,
                                    "sha256": sha(archive_path.read_bytes())}
    (output / "release.json").write_text(json.dumps(summary, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(summary, ensure_ascii=False))


if __name__ == "__main__":
    main()
