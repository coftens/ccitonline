"""Build a source/runtime release archive from the last client build; excludes all player and local test data."""
import argparse
import hashlib
import json
import tarfile
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]
FILES = [
    "package.json", "package-lock.json", "apps/client/package.json", "apps/server/package.json",
    "apps/server/tsconfig.json", "apps/server/data/badwords.txt", "packages/shared/package.json",
    "packages/shared/classes.json",
]
DIRECTORIES = ["apps/server/src", "packages/shared/src", "apps/client/public/campus", "apps/client/dist"]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path, help="New release archive (.tar.gz)")
    args = parser.parse_args()
    output = args.output.resolve()
    if output.exists():
        raise SystemExit(f"Archive already exists: {output}")
    if not (ROOT / "apps/client/dist/index.html").is_file():
        raise SystemExit("Run npm run build before packaging")
    campus = ROOT / "apps/client/public/campus"
    buildings = {b['id']: b for b in json.loads((campus / 'campus.json').read_text(encoding='utf-8'))['buildings']}
    for manifest_file in (campus / 'baked-buildings').glob('*/*.json'):
        baked = json.loads(manifest_file.read_text(encoding='utf-8'))
        if buildings[baked['id']] != baked['building']:
            raise SystemExit(f"Stale baked building: {baked['id']}; run node --import tsx tools/mapgen/bake_buildings.mts")
    files = [ROOT / p for p in FILES]
    for directory in DIRECTORIES:
        files.extend(sorted(p for p in (ROOT / directory).rglob("*") if p.is_file()))
    for file in files:
        if not file.is_file():
            raise SystemExit(f"Required runtime file missing: {file.relative_to(ROOT)}")
    for file in (ROOT / "apps/client/public/campus").rglob("*"):
        if file.is_file() and file.read_bytes() != (ROOT / "apps/client/dist/campus" / file.relative_to(ROOT / "apps/client/public/campus")).read_bytes():
            raise SystemExit(f"Client build has stale map data: {file.name}")
    output.parent.mkdir(parents=True, exist_ok=True)
    with tarfile.open(output, "w:gz") as archive:
        for file in files:
            archive.add(file, arcname=file.relative_to(ROOT).as_posix(), recursive=False)
    manifest = [{"path": p.relative_to(ROOT).as_posix(), "bytes": p.stat().st_size,
                 "sha256": hashlib.sha256(p.read_bytes()).hexdigest()} for p in files]
    output.with_suffix(".manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(json.dumps({"archive": str(output), "files": len(files), "bytes": output.stat().st_size,
                      "sha256": hashlib.sha256(output.read_bytes()).hexdigest()}))


if __name__ == "__main__":
    main()
