"""Offline checks for the public route probe; never connects to a remote host."""
import argparse
import base64
import hashlib
import importlib.util
import json
from pathlib import Path
import socket
import struct
import threading

SCRIPT = Path(__file__).with_name("probe_routes.py")
SPEC = importlib.util.spec_from_file_location("probe_routes", SCRIPT)
probe = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(probe)


def check_frame_exchange(visible=False, bad_accept=False):
    client, server = socket.socketpair()
    server.settimeout(3)
    failures = []

    def read(size):
        body = bytearray()
        while len(body) < size:
            chunk = server.recv(size - len(body))
            if not chunk:
                raise ConnectionError("Fixture closed")
            body.extend(chunk)
        return bytes(body)

    def frame():
        a, b = read(2)
        assert b & 128, "Client must mask"
        size = b & 127
        if size == 126:
            size = struct.unpack("!H", read(2))[0]
        elif size == 127:
            size = struct.unpack("!Q", read(8))[0]
        mask = read(4)
        body = read(size)
        return a & 15, bytes(value ^ mask[index % 4] for index, value in enumerate(body))

    def send(flags, body):
        assert len(body) < 126
        server.sendall(bytes((flags, len(body))) + body)

    def serve():
        try:
            request = bytearray()
            while b"\r\n\r\n" not in request:
                chunk = server.recv(8192)
                if not chunk:
                    raise ConnectionError("Fixture handshake closed")
                request.extend(chunk)
            assert b"GET /campus/ws HTTP/1.1" in request
            assert b"Origin: https://czcit.online" in request
            key = request.split(b"Sec-WebSocket-Key: ")[1].split(b"\r\n")[0].decode("ascii")
            accept = base64.b64encode(hashlib.sha1((key + probe.GUID).encode("ascii")).digest()).decode("ascii")
            if bad_accept:
                accept = "mismatch"
            server.sendall(("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\n"
                            "Connection: Upgrade\r\nSec-WebSocket-Accept: " + accept + "\r\n\r\n").encode("ascii"))
            if bad_accept:
                opcode, _ = frame()
                assert opcode == 8
                return
            opcode, body = frame()
            hello = json.loads(body)
            assert opcode == 1 and hello == {"t": "hello", "name": "线路测量"}
            welcome = json.dumps({"t": "welcome", "ghost": not visible}).encode("ascii")
            middle = len(welcome) // 2
            send(1, welcome[:middle])
            send(0x80, welcome[middle:])
            if visible:
                opcode, _ = frame()
                assert opcode == 8, "Visible guest must not send a latency request"
                return
            opcode, body = frame()
            received = json.loads(body)
            assert opcode == 1 and received == {"t": "latency", "seq": 1}
            send(0x89, b"fixture")
            opcode, body = frame()
            assert opcode == 10 and body == b"fixture"
            send(0x82, b"discarded-fixture-snapshot")
            send(0x81, json.dumps({"t": "latency", "seq": 1, "loopLagMs": 1, "tickMs": .1}).encode("ascii"))
            opcode, body = frame()
            assert opcode == 8 and struct.unpack("!H", body)[0] == 1000
        except BaseException as error:
            failures.append(type(error).__name__)
        finally:
            server.close()

    thread = threading.Thread(target=serve)
    thread.start()
    original = probe.open_tls
    probe.open_tls = lambda *_: client
    try:
        _, parsed = probe.endpoint("fixture=https://example.test/")
        if bad_accept:
            try:
                probe.websocket_probe(parsed, None, 2, "https://czcit.online", 1, 2)
            except ValueError:
                pass
            else:
                raise AssertionError("Bad WebSocket accept was accepted")
        else:
            result = probe.websocket_probe(parsed, None, 2, "https://czcit.online", 1, 2)
            if visible:
                assert result["result"] == "refused-visible-guest"
            else:
                assert result["result"] == "application-latency"
                assert result["rtt"]["samples"] == 1 and result["ghost"] is True
                assert result["serverLoopLag"]["medianMs"] == 1
    finally:
        probe.open_tls = original
        client.close()
        thread.join(4)
    assert not thread.is_alive() and not failures, failures


def main():
    for endpoint in ("x=http://example.test/", "x=https://user:pass@example.test/",
                     "x=https://example.test/?token=placeholder", "x=https://example.test:bad/"):
        try:
            probe.endpoint(endpoint)
        except argparse.ArgumentTypeError:
            pass
        else:
            raise AssertionError("Invalid endpoint accepted")
    assert probe.summary([10, 20, 30])["medianMs"] == 20
    assert probe.summary(list(range(20)))["p95Ms"] == 18
    check_frame_exchange()
    check_frame_exchange(visible=True)
    check_frame_exchange(bad_accept=True)
    print("Route probe checks passed: input, percentiles, mask, accept, fragments, ping/pong, binary discard and visible-guest refusal")


if __name__ == "__main__":
    main()
