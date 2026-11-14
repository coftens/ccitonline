import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve, sep } from 'node:path';
import { auditHistory } from './audit-history.mjs';

function fixture(t) {
  const cwd = mkdtempSync(join(tmpdir(), 'online-history-qa-'));
  t.after(() => {
    assert(resolve(cwd).startsWith(resolve(tmpdir()) + sep) && basename(cwd).startsWith('online-history-qa-'));
    rmSync(cwd, { recursive: true, force: true });
  });
  const git = (...args) => {
    const result = spawnSync('git', args, { cwd, encoding: 'utf8', env: { ...process.env,
      GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: process.platform === 'win32' ? 'NUL' : '/dev/null' } });
    assert.equal(result.status, 0, `Fixture Git ${args[0]} failed`);
  };
  git('init', '-b', 'main'); git('config', 'user.name', 'History Fixture');
  git('config', 'user.email', 'fixture@local.invalid'); git('config', 'core.autocrlf', 'false');
  const commit = (path, data) => {
    writeFileSync(join(cwd, path), data); git('add', '--', path); git('commit', '-q', '-m', 'chore: fixture');
  };
  commit('hello.txt', 'clean source\n');
  return { cwd, git, commit };
}

test('clean history passes and uncommitted files are not read', t => {
  const { cwd, commit } = fixture(t);
  commit('image.bin', Buffer.from([137, 0, 255, 10]));
  writeFileSync(join(cwd, '.env.local'), 'uncommitted=local-only\n');
  const result = auditHistory(cwd);
  assert.equal(result.passed, true); assert.equal(result.blobs, 2); assert.deepEqual(result.issues, []);
});

test('deleted historical credential is detected without exposing its value', t => {
  const { cwd, git, commit } = fixture(t);
  const credential = 'gh' + 'p_' + 'x'.repeat(36);
  commit('legacy.txt', credential + '\n');
  git('rm', '--', 'legacy.txt'); git('commit', '-q', '-m', 'chore: remove fixture');
  const result = auditHistory(cwd);
  assert.equal(result.passed, false);
  assert(result.issues.some(issue => issue.reason === 'provider credential' && issue.path === 'legacy.txt'));
  assert(!JSON.stringify(result).includes(credential));
});

test('unmerged branch and tag histories are checked', t => {
  const { cwd, git, commit } = fixture(t);
  git('switch', '-c', 'feat/unmerged'); commit('.env.fixture', 'fixture-only\n');
  git('tag', 'checkpoint/fixture'); git('switch', 'main'); git('branch', '-D', 'feat/unmerged');
  const result = auditHistory(cwd);
  assert.equal(result.passed, false);
  assert(result.issues.some(issue => issue.path === '.env.fixture' && issue.reason === 'local environment or database'));
});

test('forbidden historical path is found even when its blob equals an allowed file', t => {
  const { cwd, git, commit } = fixture(t);
  commit('.env.fixture', 'clean source\n');
  git('rm', '--', '.env.fixture'); git('commit', '-q', '-m', 'chore: remove fixture');
  const result = auditHistory(cwd);
  assert.equal(result.passed, false);
  assert(result.issues.some(issue => issue.path === '.env.fixture'));
});
