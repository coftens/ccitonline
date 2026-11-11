"""Probe public static/API/real game WebSocket routes without an account.

No credentials, moves, chat, roster, or other player fields are saved. TLS
verification stays enabled. --connect is a terminal diagnostic only; browsers
cannot override DNS in the same way. This is a single-vantage measurement.
"""
import argparse
import base64
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
import hashlib
import http.client
import ipaddress
import json
import math
import os
from pathlib import Path
import re
import socket
import ssl
import statistics
import struct
import time
from urllib.parse import urlsplit

MAX_BODY = 128 * 1024
MAX_FRAME = 1024 * 1024
GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"


def endpoint(value):
    label, separator, raw = value.partition("=")
    parsed = urlsplit(raw)
    if (not separator or not re.fullmatch(r"[a-z0-9-]{1,40}", label)
            or parsed.scheme != "https" or not parsed.hostname
            or parsed.username or parsed.password or parsed.query or parsed.fragment):
        raise argparse.ArgumentTypeError("Use label=https://public-host/ without credentials or query")
    try:
        parsed.port
    except ValueError as error:
        raise argparse.ArgumentTypeError("Invalid HTTPS port") from error
    return label, parsed


def open_tls(parsed, target, timeout):
    connection = socket.create_connection((target or parsed.hostname, parsed.port or 443), timeout)
    try:
        tls = ssl.create_default_context().wrap_socket(connection, server_hostname=parsed.hostname)
    except Exception:
        connection.close()
        raise
    tls.settimeout(timeout)
    return tls


def public_get(parsed, target, path, timeout, origin, limit):
    start = time.perf_counter()
    tls = open_tls(parsed, target, timeout)
    cert = tls.getpeercert()
    connected = time.perf_counter()
    connection = http.client.HTTPSConnection(parsed.hostname, parsed.port or 443, timeout=timeout)
    connection.sock = tls
    try:
        headers = {"Host": parsed.netloc, "User-Agent": "campus-route-probe/1.0",
                   "Cache-Control": "no-cache", "Accept-Encoding": "identity", "Origin": origin}
        connection.request("GET", path, headers=headers)
        response = connection.getresponse()
        first = time.perf_counter()
        body = bytearray()
        deadline = first + timeout
        while len(body) <= limit:
            remaining = deadline - time.perf_counter()
            if remaining <= 0:
                raise TimeoutError("HTTP body deadline")
            tls.settimeout(remaining)
            chunk = response.read1(min(65536, limit + 1 - len(body)))
            if not chunk:
                break
            body.extend(chunk)
        complete = len(body) <= limit
        body = bytes(body[:limit])
        elapsed = time.perf_counter() - start
        selected = {name: response.getheader(name) for name in (
            "content-type", "cache-control", "age", "etag",
            "access-control-allow-origin", "access-control-allow-headers",
            "access-control-allow-methods", "vary")}
        return {"status": response.status, "tlsVerified": True, "notAfter": cert.get("notAfter"),
                "subjectAltName": cert.get("subjectAltName"),
                "connectTlsMs": round((connected - start) * 1000, 1),
                "ttfbMs": round((first - start) * 1000, 1),
                "totalMs": round(elapsed * 1000, 1), "bytes": len(body),
                "completeBody": complete, "headers": selected}, body
    finally:
        connection.close()


def summary(values):
    ordered = sorted(values)
    return {"samples": len(values), "medianMs": round(statistics.median(values), 1),
            "p95Ms": round(ordered[math.ceil(len(values) * .95) - 1], 1),
            "minMs": round(ordered[0], 1), "maxMs": round(ordered[-1], 1)}


def websocket_probe(parsed, target, timeout, origin, samples, interval):
    start = time.perf_counter()
    connection = open_tls(parsed, target, timeout)
    pending = bytearray()

    def read(size, deadline):
        while len(pending) < size:
            remaining = deadline - time.perf_counter()
            if remaining <= 0:
                raise TimeoutError("WebSocket probe deadline")
            connection.settimeout(min(timeout, remaining))
            chunk = connection.recv(8192)
            if not chunk:
                raise ConnectionError("WebSocket closed")
            pending.extend(chunk)
        result = bytes(pending[:size])
        del pending[:size]
        return result

    def send(opcode, body):
        mask = os.urandom(4)
        size = len(body)
        header = bytes((0x80 | opcode, 0x80 | size)) if size < 126 else (
            bytes((0x80 | opcode, 0xfe)) + struct.pack("!H", size))
        connection.sendall(header + mask + bytes(v ^ mask[i % 4] for i, v in enumerate(body)))

    def message(deadline):
        pieces = bytearray()
        message_opcode = None
        while True:
            a, b = read(2, deadline)
            if a & 0x70 or b & 0x80:
                raise ValueError("Unexpected server frame flags")
            opcode = a & 15
            size = b & 127
            if size == 126:
                size = struct.unpack("!H", read(2, deadline))[0]
            elif size == 127:
                size = struct.unpack("!Q", read(8, deadline))[0]
            if size > MAX_FRAME or len(pieces) + size > MAX_FRAME:
                raise ValueError("Probe frame limit")
            body = read(size, deadline)
            if opcode == 8:
                raise ConnectionError("WebSocket closed")
            if opcode == 9:
                send(10, body)
                continue
            if opcode == 10:
                continue
            if opcode in (1, 2):
                if message_opcode is not None:
                    raise ValueError("Unexpected fragmented message")
                message_opcode = opcode
            elif opcode != 0 or message_opcode is None:
                raise ValueError("Unexpected WebSocket opcode")
            pieces.extend(body)
            if a & 0x80:
                # Binary position snapshots are discarded. No player fields are retained.
                return json.loads(pieces) if message_opcode == 1 else {}

    try:
        key = base64.b64encode(os.urandom(16)).decode("ascii")
        path = parsed.path.rstrip("/") + "/campus/ws"
        request = (f"GET {path} HTTP/1.1\r\nHost: {parsed.netloc}\r\n"
                   "Upgrade: websocket\r\nConnection: Upgrade\r\n"
                   f"Sec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\n"
                   f"Origin: {origin}\r\n\r\n")
        connection.sendall(request.encode("ascii"))
        deadline = time.perf_counter() + timeout
        while b"\r\n\r\n" not in pending:
            if len(pending) > 16384:
                raise ValueError("Handshake header limit")
            remaining = deadline - time.perf_counter()
            if remaining <= 0:
                raise TimeoutError("WebSocket handshake")
            connection.settimeout(min(timeout, remaining))
            chunk = connection.recv(8192)
            if not chunk:
                raise ConnectionError("WebSocket handshake closed")
            pending.extend(chunk)
        header, rest = pending.split(b"\r\n\r\n", 1)
        pending[:] = rest
        lines = header.decode("iso-8859-1").split("\r\n")
        status = int(lines[0].split()[1])
        if status != 101:
            return {"result": "http-rejected", "status": status}
        fields = {name.strip().lower(): value.strip()
                  for name, value in (line.split(":", 1) for line in lines[1:] if ":" in line)}
        expected = base64.b64encode(hashlib.sha1((key + GUID).encode("ascii")).digest()).decode("ascii")
        if fields.get("sec-websocket-accept") != expected:
            raise ValueError("WebSocket accept mismatch")
        handshake = time.perf_counter()
        send(1, json.dumps({"t": "hello", "name": "线路测量"}, ensure_ascii=False).encode("utf-8"))
        deadline = time.perf_counter() + timeout
        while True:
            received = message(deadline)
            if received.get("t") == "welcome":
                if received.get("ghost") is not True:
                    return {"result": "refused-visible-guest"}
                break
        welcome_at = time.perf_counter()
        rtts, lag, ticks = [], [], []
        for number in range(samples):
            seq = number + 1
            sent = time.perf_counter()
            send(1, json.dumps({"t": "latency", "seq": seq}).encode("ascii"))
            while True:
                received = message(sent + timeout)
                if received.get("t") == "latency" and received.get("seq") == seq:
                    rtts.append((time.perf_counter() - sent) * 1000)
                    for key_name, bucket in (("loopLagMs", lag), ("tickMs", ticks)):
                        value = received.get(key_name)
                        if isinstance(value, (int, float)) and math.isfinite(value):
                            bucket.append(value)
                    break
            if number + 1 < samples:
                # The production latency handler accepts at most one probe per second.
                time.sleep(max(0, interval - (time.perf_counter() - sent)))
        return {"result": "application-latency", "ghost": True, "handshakeMs": round((handshake - start) * 1000, 1),
                "welcomeMs": round((welcome_at - start) * 1000, 1), "rtt": summary(rtts),
                "serverLoopLag": summary(lag) if lag else None,
                "serverTick": summary(ticks) if ticks else None}
    finally:
        try:
            send(8, struct.pack("!H", 1000))
        except (OSError, ValueError):
            pass
        connection.close()


def probe(entry, settings, targets):
    label, parsed = entry
    target = targets.get(label)
    result = {"entry": label, "httpsBase": parsed.geturl(), "connectOverride": target,
              "browserAddressable": target is None, "originHeader": settings.origin}
    base = parsed.path.rstrip("/")
    try:
        page, body = public_get(parsed, target, base + "/", settings.timeout, settings.origin, MAX_BODY)
        if page["completeBody"] and page["status"] == 200:
            text = body.decode("utf-8", "replace")
            page["scripts"] = re.findall(r'<script\b[^>]*\bsrc=["\x27]([^"\x27]+)', text)
            page["realtime"] = re.findall(r'<meta\b[^>]*name=["\x27]campus-realtime["\x27][^>]*content=["\x27]([^"\x27]+)', text)
        result["page"] = page
    except Exception as error:
        result["page"] = {"result": "error", "error": type(error).__name__}
    try:
        health, body = public_get(parsed, target, base + "/campus/api/health", settings.timeout, settings.origin, MAX_BODY)
        # Discard the response except its public boolean health signal.
        health["ok"] = json.loads(body).get("ok") is True if health["completeBody"] else False
        result["health"] = health
    except Exception as error:
        result["health"] = {"result": "error", "error": type(error).__name__}
    if settings.download:
        try:
            transfer, body = public_get(parsed, target, base + "/" + settings.download.lstrip("/"),
                                        settings.timeout, settings.origin, settings.max_download_mib * 1024 * 1024)
            transfer["path"] = settings.download
            transfer["sha256"] = hashlib.sha256(body).hexdigest() if transfer["completeBody"] else None
            transfer["observedMbps"] = round(len(body) * 8 / max(1, transfer["totalMs"]) / 1000, 2)
            result["download"] = transfer
        except Exception as error:
            result["download"] = {"result": "error", "error": type(error).__name__}
    try:
        result["websocket"] = websocket_probe(parsed, target, settings.timeout, settings.origin,
                                             settings.samples, settings.interval)
    except Exception as error:
        result["websocket"] = {"result": "error", "error": type(error).__name__}
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--entry", action="append", type=endpoint, required=True,
                        help="label=https://public-host/, repeat for candidates")
    parser.add_argument("--connect", action="append", default=[], help="label=IP for terminal direct-origin diagnostic")
    parser.add_argument("--origin", default="https://czcit.online", help="Browser Origin to reproduce")
    parser.add_argument("--samples", type=int, default=10)
    parser.add_argument("--interval", type=float, default=2, help="Seconds between sends; 2 s matches the client")
    parser.add_argument("--timeout", type=float, default=8)
    parser.add_argument("--region", default="not-recorded", help="Vantage region, not inferred")
    parser.add_argument("--carrier", default="unknown", choices=("telecom", "unicom", "mobile", "other", "unknown"))
    parser.add_argument("--download", help="Optional public asset path for a capped single-transfer sample")
    parser.add_argument("--max-download-mib", type=int, default=4)
    parser.add_argument("--output", type=Path, help="Write sanitized JSON; refuses to overwrite")
    args = parser.parse_args()
    if not 1 <= args.samples <= 30 or not 1 <= args.interval <= 5 or not 1 <= args.timeout <= 15:
        parser.error("samples=1..30, interval=1..5 seconds, timeout=1..15 seconds")
    if not 1 <= args.max_download_mib <= 16 or len(args.entry) > 4:
        parser.error("At most four candidates and 1..16 MiB per download")
    if len({label for label, _ in args.entry}) != len(args.entry):
        parser.error("Candidate labels must be unique")
    origin = urlsplit(args.origin)
    if (origin.scheme != "https" or not origin.hostname or origin.username or origin.password
            or origin.path not in ("", "/") or origin.query or origin.fragment):
        parser.error("Origin must be a public HTTPS origin without credentials")
    args.origin = f"https://{origin.netloc}"
    if args.download and (urlsplit(args.download).scheme or "?" in args.download or "#" in args.download
                          or ".." in args.download.split("/")):
        parser.error("Download must be a public relative asset path without query")
    targets = {}
    for override in args.connect:
        label, separator, target = override.partition("=")
        if not separator or label not in {name for name, _ in args.entry}:
            parser.error("--connect must name a configured entry")
        try:
            ipaddress.ip_address(target)
        except ValueError:
            parser.error("--connect requires an IP address")
        targets[label] = target
    if args.output and args.output.exists():
        parser.error("Refusing to overwrite existing output")
    with ThreadPoolExecutor(max_workers=len(args.entry)) as pool:
        results = list(pool.map(lambda entry: probe(entry, args, targets), args.entry))
    report = {"observedAtUtc": datetime.now(timezone.utc).isoformat(),
              "vantage": {"region": args.region, "carrier": args.carrier},
              "kind": "single-vantage public HTTPS and application WebSocket",
              "positionSnapshotTransfer": "not-measured", "threeCarrierComparison": False,
              "sampling": {"samples": args.samples, "intervalS": args.interval, "timeoutS": args.timeout},
              "entries": results}
    encoded = json.dumps(report, ensure_ascii=False, indent=2) + "\n"
    if args.output:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        with args.output.open("x", encoding="utf-8", newline="\n") as output:
            output.write(encoded)
    # ASCII transport avoids Windows console code-page failures; the file is UTF-8.
    print(json.dumps(report, ensure_ascii=True, indent=2))


if __name__ == "__main__":
    main()
