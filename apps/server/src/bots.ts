/**
 * Load test: N bots wander (with the real collision) around one spot, chat and emote now and then.
 *
 *   npm run bots -w @cziu/server -- [count=200] [radius_m=60] [at=south_gate]
 *   BOTS_URL=ws://host:8787/campus/ws to aim at another server.
 *   Bots join as guests, and guests are ghosts (nobody sees them): start the server with GUESTS_VISIBLE=1 so the
 *   snapshots carry them and the numbers below mean something.
 *
 * Every 5 s prints connected bots, inbound traffic, snapshot size and delay, and position fixes.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import WebSocket from 'ws';
import {
  EMOTES, NET, PLAYER_RADIUS, WALK_SPEED, World, decodeSnap, encodeMove, moveWithCollision, packState,
  type CampusMeta, type ServerMsg,
} from '@cziu/shared';

const HERE = dirname(fileURLToPath(import.meta.url));
const CAMPUS = join(HERE, '..', '..', 'client', 'public', 'campus');
const meta = JSON.parse(readFileSync(join(CAMPUS, 'campus.json'), 'utf8')) as CampusMeta;
const world = new World(meta, new Uint8Array(inflateSync(readFileSync(join(CAMPUS, 'campus.bin')))));

const COUNT = Number(process.argv[2] ?? 200);
const RADIUS = Number(process.argv[3] ?? 60);
const AT = process.argv[4] ?? 'south_gate';
const URL = process.env.BOTS_URL ?? `ws://127.0.0.1:${NET.PORT}${NET.PATH}`;
const centre = meta.spawns.find((s) => s.id === AT) ?? meta.labels.find((l) => l.id === AT) ?? meta.spawns[0];
const LINES = ['有人去图书馆吗', '食堂几点关门', '今天好热', '求带路去体育馆', '哈哈哈', '我在南门这边', '晚上打球吗', '刚下课'];

const stats = { bytes: 0, snaps: 0, entries: 0, delay: 0, maxDelay: 0, fixes: 0, chats: 0, closed: 0 };

function freeSpot(): { x: number; y: number } {
  for (let k = 0; k < 500; k++) {
    const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * RADIUS;
    const x = centre.x + Math.cos(a) * r, y = centre.y + Math.sin(a) * r;
    if (!world.circleBlocked(x, y, PLAYER_RADIUS)) return { x, y };
  }
  return world.nearestFree(centre.x, centre.y, PLAYER_RADIUS) ?? { x: centre.x, y: centre.y };
}

class Bot {
  ws: WebSocket;
  open = false;
  x: number;
  y: number;
  heading = Math.random() * Math.PI * 2;
  turnAt = 0;
  idleUntil = 0;

  constructor(readonly n: number) {
    ({ x: this.x, y: this.y } = freeSpot());
    this.ws = new WebSocket(URL);
    this.ws.binaryType = 'arraybuffer';
    this.ws.on('open', () => {
      this.ws.send(JSON.stringify({ t: 'hello', name: `机器人${n}`, look: 1 + ((n * 7919) % 999998), x: this.x, y: this.y }));
    });
    this.ws.on('message', (data, isBinary) => {
      if (isBinary) {
        const buf = data as ArrayBuffer;
        stats.bytes += buf.byteLength;
        const s = decodeSnap(new DataView(buf));
        if (!s) return;
        const d = ((Date.now() >>> 0) - s.t + 2 ** 32) % 2 ** 32; // t is ms mod 2^32
        stats.snaps++;
        stats.entries += s.list.length;
        stats.delay += d;
        stats.maxDelay = Math.max(stats.maxDelay, d);
        return;
      }
      const text = String(data);
      stats.bytes += text.length;
      const m = JSON.parse(text) as ServerMsg;
      if (m.t === 'welcome') {
        this.open = true;
        this.x = m.x; this.y = m.y;
      } else if (m.t === 'fix') {
        stats.fixes++;
        this.x = m.x; this.y = m.y;
      }
    });
    this.ws.on('close', () => {
      this.open = false;
      stats.closed++;
    });
    this.ws.on('error', () => {});
  }

  tick(now: number) {
    if (!this.open) return;
    if (now < this.idleUntil) return void this.ws.send(encodeMove(this.x, this.y, packState(0, false, false)));
    if (now > this.turnAt) {
      this.turnAt = now + 2000 + Math.random() * 4000;
      if (Math.random() < 0.25) this.idleUntil = now + 1000 + Math.random() * 3000;
      // drift back towards the centre when far out
      const back = Math.atan2(centre.y - this.y, centre.x - this.x);
      this.heading = Math.hypot(centre.x - this.x, centre.y - this.y) > RADIUS ? back : Math.random() * Math.PI * 2;
    }
    const dx = Math.cos(this.heading) * WALK_SPEED / NET.TICK_HZ, dy = Math.sin(this.heading) * WALK_SPEED / NET.TICK_HZ;
    const r = moveWithCollision(world, this.x, this.y, dx, dy);
    if (Math.hypot(r.x - this.x, r.y - this.y) < 0.3 * Math.hypot(dx, dy)) this.turnAt = 0; // stuck: turn next tick
    this.x = r.x; this.y = r.y;
    const dir = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 1 : 2) : dy < 0 ? 3 : 0; // DIRS order: down left right up
    this.ws.send(encodeMove(this.x, this.y, packState(dir, true, false)));
    // ~one chat per bot every 2 minutes, an emote every minute
    if (Math.random() < 1 / (NET.TICK_HZ * 120)) {
      stats.chats++;
      this.ws.send(JSON.stringify({ t: 'chat', text: LINES[Math.floor(Math.random() * LINES.length)], scope: 'near' }));
    } else if (Math.random() < 1 / (NET.TICK_HZ * 60)) {
      this.ws.send(JSON.stringify({ t: 'emote', e: Math.floor(Math.random() * EMOTES.length) }));
    }
  }
}

const bots: Bot[] = [];
let made = 0;
// connect 20 a second, like a crowd arriving
const ramp = setInterval(() => {
  for (let k = 0; k < 2 && made < COUNT; k++) bots.push(new Bot(++made));
  if (made >= COUNT) clearInterval(ramp);
}, 100);
setInterval(() => {
  const now = Date.now();
  for (const b of bots) b.tick(now);
}, 1000 / NET.TICK_HZ);
setInterval(() => {
  const up = bots.filter((b) => b.open).length;
  const s = stats;
  console.log(
    `[bots] ${up}/${COUNT} up  in ${(s.bytes / 5 / 1024).toFixed(0)} KB/s` +
      `  snap ${s.snaps ? (s.entries / s.snaps).toFixed(0) : 0} ppl, delay avg ${s.snaps ? (s.delay / s.snaps).toFixed(1) : 0} max ${s.maxDelay} ms` +
      `  fixes ${s.fixes}  chats ${s.chats}  closed ${s.closed}`,
  );
  Object.assign(stats, { bytes: 0, snaps: 0, entries: 0, delay: 0, maxDelay: 0, fixes: 0, chats: 0 });
}, 5000);
