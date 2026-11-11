import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createServer as createNetServer } from 'node:net';
import { createServer } from 'vite';
import { Store } from '../../apps/server/src/store';
import { Game } from '../../apps/server/src/game';
import { Farming } from '../../apps/server/src/farming';
import { Invitations } from '../../apps/server/src/invitations';
import { readFileSync } from 'node:fs';
import type { CampusMeta } from '@cziu/shared';

/** Launch the existing first-claim browser check with private accounts, paths and ports. */
const out = resolve('output/playwright/farm-starter-task12');
mkdirSync(out, { recursive: true });
const dir = mkdtempSync(join(tmpdir(), 'cziu-starter-task12-'));
const store = new Store(join(dir, 'test.db'));
try {
  const meta = JSON.parse(readFileSync('apps/client/public/campus/campus.json', 'utf8')) as CampusMeta;
  const game = new Game(store.db, meta, join(dir, 'photos'));
  new Farming(store.db, game);
  const invitations = new Invitations(store.db, game);
  for (const mode of ['desktop', 'phone']) {
    const account = invitations.register(store, 'gift_' + randomUUID().slice(0, 8), randomUUID(),
      '新手核对' + randomUUID().slice(0, 4), '', 'undisclosed', null);
    assert(typeof account !== 'string');
    invitations.seen(account.account.id);
    writeFileSync(join(out, 'gift-' + mode + '.json'),
      JSON.stringify({ acct: account.account.id, token: account.token }));
  }
} finally { store.db.close(); }
const port = await new Promise<number>((yes, no) => {
  const net = createNetServer(); net.once('error', no); net.listen(0, '127.0.0.1', () => {
    const at = net.address(); assert(at && typeof at !== 'string'); net.close(() => yes(at.port));
  });
});
let server: ReturnType<typeof spawn> | undefined, vite: Awaited<ReturnType<typeof createServer>> | undefined, serverLog = '';
try {
  server = spawn(process.execPath, ['--import', 'tsx', 'apps/server/src/main.ts'], {
    windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env: {
      ...process.env, PORT: String(port), BIND_HOST: '127.0.0.1', DB_FILE: join(dir, 'test.db'),
      LOG_DIR: join(dir, 'logs'), PHOTO_DIR: join(dir, 'photos'), BAND_MUSIC_DIR: join(dir, 'music'),
      STUDENT_ROSTER_FILE: join(dir, 'no-roster.json'), ADMIN_TOKEN: randomUUID(),
    },
  });
  server.stdout!.on('data', d => serverLog += String(d)); server.stderr!.on('data', d => serverLog += String(d));
  const deadline = Date.now() + 20000;
  while (!serverLog.includes('grid, ws://')) {
    assert(server.exitCode === null && Date.now() < deadline, 'isolated server not ready');
    await new Promise(r => setTimeout(r, 40));
  }
  process.env.GAME_PORT = String(port);
  vite = await createServer({ root: resolve('apps/client'), configFile: resolve('apps/client/vite.config.ts'),
    logLevel: 'error', server: { host: '127.0.0.1', port: 0 } });
  await vite.listen();
  const address = vite.httpServer!.address(); assert(address && typeof address !== 'string');
  const child = spawn(process.execPath, ['--import', 'tsx', 'apps/client/scripts/check-farm-starter-gift-ui.cjs'], {
    windowsHide: true, stdio: 'inherit', env: { ...process.env,
      FARM_ENTRY_QA_OUT: out, FARM_ENTRY_QA_DB: join(dir, 'test.db'),
      BASE: `http://127.0.0.1:${address.port}/?noreport=1`,
    },
  });
  const code = await new Promise<number | null>((res, rej) => { child.once('error', rej); child.once('exit', res); });
  process.exitCode = code ?? 1;
} finally {
  await vite?.close();
  if (server) {
    server.kill();
    await new Promise<void>(res => server!.exitCode !== null || server!.signalCode !== null ? res() : server!.once('exit', () => res()));
  }
}
