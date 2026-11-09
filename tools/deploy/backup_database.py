"""Create a private, consistent snapshot of the production SQLite database."""
import argparse
import os
import sqlite3
from datetime import datetime, timezone
from pathlib import Path


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--database", type=Path, default=Path("/srv/czcit/shared/data/cziu.db"))
    parser.add_argument("--directory", type=Path, default=Path("/srv/czcit/backups"))
    args = parser.parse_args()
    database = args.database.resolve(strict=True)
    directory = args.directory.resolve()
    os.umask(0o077)
    directory.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%fZ")
    snapshot = directory / f"cziu-{stamp}.db"
    with snapshot.open("xb"):
        pass
    try:
        with sqlite3.connect(database.as_uri() + "?mode=ro", uri=True, timeout=30) as source:
            with sqlite3.connect(snapshot) as target:
                source.backup(target)
                if target.execute("pragma integrity_check").fetchall() != [("ok",)]:
                    raise RuntimeError("Snapshot integrity check failed")
    except Exception:
        snapshot.unlink(missing_ok=True)
        raise
    print(f"Backup created: {snapshot.name} ({snapshot.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
