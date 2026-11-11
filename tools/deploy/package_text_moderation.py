"""Package the reviewed r52 -> r53 authority delta without writing through the shared data link."""
import argparse
import hashlib
import io
import json
from pathlib import Path
import subprocess
import tarfile


ROOT = Path(__file__).resolve().parents[2]
BASELINE = "833ee92f801dde046de167cb0e0a1ea1f71940f6"
CODE = {
    "apps/server/src/api-band.ts", "apps/server/src/api-play.ts", "apps/server/src/api.ts",
    "apps/server/src/band.ts", "apps/server/src/farming.ts", "apps/server/src/farmingProduction.ts",
    "apps/server/src/filter.ts", "apps/server/src/game.ts", "apps/server/src/inventory.ts",
    "apps/server/src/main.ts", "apps/server/src/playerText.ts", "apps/server/src/stalls.ts",
    "packages/shared/src/clubs.ts",
}
SUPPORT = {
    "apps/server/scripts/check-word-filter.ts", "apps/server/scripts/check-text-moderation-http-ws.ts",
    "docs/licenses/Sensitive-lexicon-MIT.txt",
}
WORDS = ".moderation-stage/badwords.txt"
FIXED = {
    "package.json", "package-lock.json", "apps/client/package.json", "apps/server/package.json",
    "apps/server/tsconfig.json", "packages/shared/package.json", "packages/shared/classes.json",
}
PREFIXES = ("apps/server/src/", "packages/shared/src/", "apps/client/public/campus/")


def digest(data):
    return hashlib.sha256(data).hexdigest()


def record(path, data):
    return {"path": path, "bytes": len(data), "sha256": digest(data)}


def package(output):
    output = output.resolve()
    if output.exists() or not output.is_relative_to(ROOT / "output"):
        raise ValueError("Use a new directory inside the ignored output folder")
    if subprocess.check_output(["git", "status", "--porcelain", "--untracked-files=no"], cwd=ROOT).strip():
        raise ValueError("Commit tracked changes before packaging")
    commit = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip()
    tracked = set(subprocess.check_output(["git", "ls-files", "-z"], cwd=ROOT).decode("utf-8").split("\0")) - {""}
    if not CODE.union(SUPPORT, {"apps/server/data/badwords.txt"}).issubset(tracked):
        raise ValueError("All release inputs must already be tracked")
    baseline_tar = subprocess.check_output([
        "git", "archive", BASELINE, *sorted(FIXED), *(p.rstrip("/") for p in PREFIXES),
    ], cwd=ROOT)
    with tarfile.open(fileobj=io.BytesIO(baseline_tar)) as archive:
        previous = {m.name: archive.extractfile(m).read() for m in archive.getmembers() if m.isfile()}
    current_paths = FIXED | {p for p in tracked if p.startswith(PREFIXES)}
    changed = {p for p in current_paths if p not in previous or digest((ROOT / p).read_bytes()) != digest(previous[p])}
    if changed != CODE or set(previous) - current_paths:
        raise ValueError("Runtime delta exceeds the thirteen reviewed moderation source files")
    files = {p: (ROOT / p).read_bytes() for p in CODE | SUPPORT}
    files[WORDS] = (ROOT / "apps/server/data/badwords.txt").read_bytes()
    output.mkdir(parents=True)
    archive_path = output / "authority-r53.tar.gz"
    with tarfile.open(archive_path, "w:gz") as archive:
        for path, data in sorted(files.items()):
            member = tarfile.TarInfo(path)
            member.size, member.mode, member.mtime = len(data), 0o644, 0
            archive.addfile(member, io.BytesIO(data))
    manifest = {
        "format": "campus-text-moderation-v1", "release": "r53", "previous": "routes-r52",
        "sourceCommit": commit, "baselineCommit": BASELINE,
        "files": [record(p, data) for p, data in sorted(files.items())],
        "previousFiles": [record(p, data) for p, data in sorted(previous.items())],
        "archiveSha256": digest(archive_path.read_bytes()),
    }
    manifest_path = output / "authority-r53.manifest.json"
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    result = {"archive": str(archive_path), "manifest": str(manifest_path), "sourceCommit": commit,
              "files": len(files), "bytes": archive_path.stat().st_size, "sha256": manifest["archiveSha256"]}
    (output / "release.json").write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    print(json.dumps(package(parser.parse_args().output), ensure_ascii=False))
