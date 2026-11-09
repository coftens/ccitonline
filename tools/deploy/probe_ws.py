"""Measure real WebSocket ping round trips without creating an account."""
import base64
import json
import os
import socket
import ssl
import statistics
import struct
import sys
import time
from urllib.parse import urlsplit


def main():
    url = urlsplit(sys.argv[1])
    port = url.port or (443 if url.scheme == 'wss' else 80)
    connection = socket.create_connection((url.hostname, port), 8)
    if url.scheme == 'wss':
        connection = ssl.create_default_context().wrap_socket(connection, server_hostname=url.hostname)
    connection.settimeout(8)
    key = base64.b64encode(os.urandom(16)).decode()
    request = f'GET {url.path or "/campus/ws"} HTTP/1.1\r\nHost: {url.netloc}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\n\r\n'
    connection.sendall(request.encode())
    pending = bytearray()
    while b'\r\n\r\n' not in pending:
        pending.extend(connection.recv(8192))
    header, rest = pending.split(b'\r\n\r\n', 1)
    if b' 101 ' not in header.split(b'\r\n')[0]:
        raise RuntimeError(header.split(b'\r\n')[0].decode())
    pending = bytearray(rest)

    def read(n):
        while len(pending) < n:
            chunk = connection.recv(8192)
            if not chunk:
                raise RuntimeError('Connection closed')
            pending.extend(chunk)
        result = bytes(pending[:n])
        del pending[:n]
        return result

    def send(opcode, data):
        mask = os.urandom(4)
        length = len(data)
        prefix = bytes([0x80 | opcode, 0x80 | length]) if length < 126 else bytes([0x80 | opcode, 0xfe]) + struct.pack('!H', length)
        connection.sendall(prefix + mask + bytes(value ^ mask[i % 4] for i, value in enumerate(data)))

    def frame():
        a, b = read(2)
        length = b & 127
        if length == 126:
            length = struct.unpack('!H', read(2))[0]
        elif length == 127:
            length = struct.unpack('!Q', read(8))[0]
        mask = read(4) if b & 128 else None
        data = read(length)
        if mask:
            data = bytes(value ^ mask[i % 4] for i, value in enumerate(data))
        if a & 15 == 8:
            raise RuntimeError('WebSocket closed')
        if a & 15 == 9:
            send(10, data)
        return a & 15, data

    send(1, json.dumps({'t': 'hello', 'name': '延迟测量', 'x': 558, 'y': 622}).encode())
    while True:
        opcode, data = frame()
        if opcode == 1:
            message = json.loads(data)
            if message.get('t') == 'welcome':
                player = message['me']['id']
                break
    samples = []
    for n in range(20):
        start = time.perf_counter()
        # A guest emote is echoed privately by the game server. CDN-level pong
        # frames may be answered at the edge and do not measure the origin trip.
        send(1, json.dumps({'t': 'emote', 'e': n % 10}).encode())
        while True:
            opcode, received = frame()
            message = json.loads(received) if opcode == 1 else {}
            if message.get('t') == 'emote' and message.get('id') == player and message.get('e') == n % 10:
                samples.append((time.perf_counter() - start) * 1000)
                break
        time.sleep(.1)
    send(8, struct.pack('!H', 1000))
    connection.close()
    ordered = sorted(samples)
    print(json.dumps({'url': sys.argv[1], 'kind': 'application echo', 'samples': len(samples), 'medianMs': round(statistics.median(samples), 1),
                      'p95Ms': round(ordered[18], 1), 'minMs': round(min(samples), 1), 'maxMs': round(max(samples), 1)}))


if __name__ == '__main__':
    main()
