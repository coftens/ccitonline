"""Verify public release assets with strict TLS; optionally check each active entry and health."""
from __future__ import annotations
import argparse
import gzip
import hashlib
from http.client import HTTPMessage
import json
from pathlib import Path
import urllib.error
import urllib.parse
import urllib.request
import zlib

from deploy_route_release import load_manifest, validate_release

MIME_TYPES = {
    ".html": ("text/html",), ".js": ("application/javascript", "text/javascript"),
    ".css": ("text/css",), ".woff2": ("font/woff2", "application/font-woff2"),
    ".bin": ("application/octet-stream",),
    ".mp3": ("audio/mpeg", "audio/mp3"),
}


def fetch(url: str) -> tuple[bytes, HTTPMessage]:
    request = urllib.request.Request(url, headers={
        "Accept-Encoding": "identity", "Cache-Control": "no-cache",
    })
    with urllib.request.urlopen(request, timeout=30) as response:
        assert response.status == 200
        body, headers = response.read(), response.headers
    encoding = headers.get("Content-Encoding", "identity").lower()
    if encoding == "gzip":
        body = gzip.decompress(body)
    elif encoding == "deflate":
        body = zlib.decompress(body)
    else:
        assert encoding == "identity", "Unexpected response encoding"
    return body, headers


def check(manifest_path: Path, active: bool, story_audio: bool = False) -> dict:
    release = validate_release(json.loads(manifest_path.read_text(encoding="utf-8"))["release"])
    manifest = load_manifest(manifest_path, release)
    records = {record["path"]: record for record in manifest["files"]}
    font = next(path for path in records if path.endswith(".woff2"))
    paths = ["index.html", manifest["entry"]["module"], *manifest["entry"]["css"], font, "route-probe.bin"]
    if story_audio:
        audio = ["music/brave.mp3", *[f"music/wonder-{name}.mp3" for name in
                 ("chase", "dread", "explore", "mystery", "night", "other")]]
        assert set(audio).issubset(records), "Missing story audio in release manifest"
        paths.extend(audio)
    results = []
    for base in manifest["routes"]["assets"]:
        origin = urllib.parse.urlsplit(base)
        public = f"{origin.scheme}://{origin.netloc}"
        checked = []
        for path in paths:
            body, headers = fetch(base + path)
            record = records[path]
            assert len(body) == record["bytes"] and hashlib.sha256(body).hexdigest() == record["sha256"], path
            assert headers.get("Access-Control-Allow-Origin") == "*", path
            assert "immutable" in headers.get("Cache-Control", ""), path
            mime = headers.get("Content-Type", "").split(";", 1)[0].strip().lower()
            expected = MIME_TYPES[Path(path).suffix]
            assert mime in expected, f"Unexpected MIME for {path}"
            checked.append({"path": path, "bytes": len(body), "sha256": record["sha256"], "mime": mime})
        missing = urllib.request.Request(base + f"assets/qa-not-present-{release}.js", headers={"Accept-Encoding": "identity"})
        try:
            with urllib.request.urlopen(missing, timeout=30):
                raise AssertionError("Missing asset unexpectedly exists")
        except urllib.error.HTTPError as error:
            assert error.code == 404
            assert "immutable" not in error.headers.get("Cache-Control", "")
        result = {"origin": public, "assets": checked, "missingAssetNoImmutable": True}
        if active:
            body, _ = fetch(public + "/")
            assert hashlib.sha256(body).hexdigest() == records["index.html"]["sha256"], "Active entry differs from manifest"
            health, _ = fetch(public + "/campus/api/health")
            assert json.loads(health).get("ok") is True
            result.update(activeEntry=True, healthOk=True)
        results.append(result)
    return {"passed": True, "release": release, "sourceCommit": manifest["sourceCommit"],
            "strictTls": True, "active": active, "responses": len(paths) * len(results), "nodes": results}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest", type=Path)
    parser.add_argument("--active", action="store_true")
    parser.add_argument("--story-audio", action="store_true", help="Also verify all seven story tracks on each node")
    parser.add_argument("--output", type=Path, help="New public-metadata-only evidence file")
    args = parser.parse_args()
    report = check(args.manifest, args.active, args.story_audio)
    if args.output:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        with args.output.open("x", encoding="utf-8") as stream:
            json.dump(report, stream, indent=2)
            stream.write("\n")
    print(json.dumps({"passed": report["passed"], "release": report["release"], "responses": report["responses"],
                      "active": report["active"], "strictTls": report["strictTls"]}))
