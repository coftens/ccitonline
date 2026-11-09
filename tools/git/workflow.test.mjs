import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { contentProblems, forbiddenPath, validMessage } from './workflow.mjs';

const tool = fileURLToPath(new URL('./workflow.mjs', import.meta.url));
const project = resolve(dirname(tool), '../..');
const fakeToken = 'gh' + 'p_' + 'a'.repeat(36);

function command(cwd, binary, args) {
  const result = spawnSync(binary, args, { cwd, encoding: 'utf8', timeout: 20_000, env: { ...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: process.platform === 'win32' ? 'NUL' : '/dev/null' } });
  if (result.error) throw result.error;
  return result;
}
function git(cwd, ...args) {
  const r = command(cwd, 'git', args);
  assert.equal(r.status, 0, `Git ${args[0]} failed: ${r.stderr}`);
  return r.stdout.trim();
}
function cli(cwd, ...args) { return command(cwd, process.execPath, [tool, ...args]); }
function write(cwd, file, value) {
  mkdirSync(dirname(join(cwd, file)), { recursive: true });
  writeFileSync(join(cwd, file), value);
}
function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'online-git-qa-'));
  t.after(() => {
    const absolute = resolve(dir), base = resolve(tmpdir());
    assert.ok(absolute.startsWith(base + sep) && basename(absolute).startsWith('online-git-qa-'));
    rmSync(absolute, { recursive: true, force: true });
  });
  const repo = join(dir, 'repo'); mkdirSync(repo);
  git(repo, 'init', '-b', 'feat/fixture');
  git(repo, 'config', 'user.name', 'Git Workflow Fixture');
  git(repo, 'config', 'user.email', 'fixture@local.invalid');
  git(repo, 'config', 'core.autocrlf', 'false');
  git(repo, 'config', 'core.quotepath', 'false');
  write(repo, 'hello.txt', 'initial\n'); git(repo, 'add', '--', 'hello.txt');
  git(repo, 'commit', '-q', '-m', 'chore: initial fixture');
  return { dir, repo };
}
function installFiles(repo) {
  for (const file of ['.githooks/pre-commit', '.githooks/pre-merge-commit', '.githooks/commit-msg', 'tools/git/workflow.mjs']) {
    mkdirSync(dirname(join(repo, file)), { recursive: true });
    copyFileSync(join(project, file), join(repo, file));
  }
}

test('local data paths are blocked without blocking source assets and authored dictionary', () => {
  for (const p of ['output/a.png', 'apps/server/data/photos/1.img', '.env.test', 'private.key', 'docs/本校学生/名单.json', 'a.sqlite-wal', 'node_modules/pkg/a.js']) assert.ok(forbiddenPath(p), p);
  for (const p of ['apps/server/data/badwords.txt', 'apps/client/public/campus/image.png', 'tools/git/workflow.mjs', 'docs/validation/检查记录.md']) assert.equal(forbiddenPath(p), null, p);
});

test('message policy accepts task commits, WIP and generated merge/revert messages', () => {
  for (const m of ['feat(campus-s02): 食堂备料', 'wip(farming): record unresolved animation type', 'Merge branch \'feat/a\'', 'Revert "feat: a"', 'chore!: migrate storage']) assert.equal(validMessage(m), true, m);
  for (const m of ['', 'update', 'feat: ', '# comment only']) assert.equal(validMessage(m), false, m);
});

test('text checks redact high confidence credentials and ignore binary bytes', () => {
  assert.equal(contentProblems(Buffer.from(fakeToken))[0].reason, 'provider credential');
  assert.equal(contentProblems(Buffer.from('-----BEGIN ' + 'PRIVATE KEY-----'))[0].reason, 'private key');
  assert.deepEqual(contentProblems(Buffer.from([137, 0, 255])), []);
});

test('index with a credential is rejected even if the working file was already repaired', t => {
  const { repo } = fixture(t); write(repo, 'demo.txt', `${fakeToken}\n`); git(repo, 'add', '--', 'demo.txt');
  write(repo, 'demo.txt', 'repaired locally\n');
  const r = cli(repo, 'check'); assert.notEqual(r.status, 0); assert.match(r.stderr, /provider credential/);
  assert.ok(!r.stderr.includes(fakeToken) && !r.stdout.includes(fakeToken));
});

test('clean partial staging passes even if the worktree later has a credential', t => {
  const { repo } = fixture(t); write(repo, '中文 目录/备料.txt', 'clean staged version\n'); git(repo, 'add', '--', '中文 目录/备料.txt');
  write(repo, '中文 目录/备料.txt', `${fakeToken}\n`);
  assert.equal(cli(repo, 'check').status, 0);
});

test('force-staged ignored runtime files are blocked but deleting one is allowed', t => {
  const { repo } = fixture(t); write(repo, '.gitignore', '*.db\n'); write(repo, 'local.db', 'fixture only');
  git(repo, 'add', '--', '.gitignore'); git(repo, 'add', '-f', '--', 'local.db');
  assert.notEqual(cli(repo, 'check').status, 0);
  git(repo, 'commit', '-q', '-m', 'chore: seed bad historical fixture before hooks');
  git(repo, 'rm', '--', 'local.db'); assert.equal(cli(repo, 'check').status, 0);
});

test('unresolved markers and new trailing whitespace fail, legacy CRLF passes', t => {
  const { repo } = fixture(t);
  write(repo, 'hello.txt', '<'.repeat(7) + ' HEAD\nleft\n' + '='.repeat(7) + '\nright\n' + '>'.repeat(7) + ' next\n');
  git(repo, 'add', '--', 'hello.txt'); assert.notEqual(cli(repo, 'check').status, 0);
  write(repo, 'hello.txt', 'bad trailing spaces   \n'); git(repo, 'add', '--', 'hello.txt'); assert.notEqual(cli(repo, 'check').status, 0);
  write(repo, 'hello.txt', 'clean CRLF\r\n'); git(repo, 'add', '--', 'hello.txt'); assert.equal(cli(repo, 'check').status, 0);
});

test('binary assets pass, large new files and direct main commits fail', t => {
  const { repo } = fixture(t); write(repo, 'art.png', Buffer.from([137, 80, 0, 255])); git(repo, 'add', '--', 'art.png');
  assert.equal(cli(repo, 'check').status, 0);
  write(repo, 'large.bin', Buffer.alloc(50 * 1024 * 1024 + 1)); git(repo, 'add', '--', 'large.bin');
  assert.match(cli(repo, 'check').stderr, /50 MiB/);
  git(repo, 'restore', '--staged', '--', 'large.bin');
  git(repo, 'switch', '-c', 'main'); assert.match(cli(repo, 'check').stderr, /task branch/);
});

test('setup is repeatable, hooks run in real Git commits and a new clone needs setup', t => {
  const { repo, dir } = fixture(t); installFiles(repo);
  assert.equal(cli(repo, 'setup').status, 0); assert.equal(cli(repo, 'setup').status, 0);
  git(repo, 'add', '--', '.githooks', 'tools');
  git(repo, 'update-index', '--chmod=+x', '--', '.githooks/pre-commit', '.githooks/pre-merge-commit', '.githooks/commit-msg');
  const invalid = command(repo, 'git', ['commit', '-m', 'update']); assert.notEqual(invalid.status, 0);
  git(repo, 'commit', '-q', '-m', 'wip(fixture): install actual hooks');
  assert.equal(cli(repo, 'doctor').status, 0);
  write(repo, '.env.local', 'fixture=synthetic\n'); git(repo, 'add', '--', '.env.local');
  assert.notEqual(command(repo, 'git', ['commit', '-m', 'chore: rejected local environment']).status, 0);
  git(repo, 'restore', '--staged', '--', '.env.local');
  const clone = join(dir, 'clone'); git(dir, 'clone', '-q', repo, clone);
  assert.notEqual(cli(clone, 'doctor').status, 0); assert.equal(cli(clone, 'setup').status, 0);
  assert.equal(cli(clone, 'doctor').status, 0);
});

test('existing custom hooks and worktrees missing workflow files prevent silent setup', t => {
  const { repo, dir } = fixture(t); installFiles(repo);
  git(repo, 'config', 'core.hooksPath', '../custom-hooks');
  assert.notEqual(cli(repo, 'setup').status, 0); assert.equal(git(repo, 'config', '--get', 'core.hooksPath'), '../custom-hooks');
  git(repo, 'config', '--unset', 'core.hooksPath');
  const peer = join(dir, 'peer'); git(repo, 'worktree', 'add', '-b', 'feat/peer', peer);
  assert.match(cli(repo, 'setup').stderr, /lacks/);
  installFiles(peer); assert.equal(cli(repo, 'setup').status, 0);
});

test('bundle can restore all branches and tags and omits dirty or ignored files', t => {
  const { repo, dir } = fixture(t);
  git(repo, 'branch', 'main'); git(repo, 'tag', 'checkpoint/test');
  write(repo, 'hello.txt', 'uncommitted\n'); write(repo, '.env.local', 'synthetic\n');
  assert.notEqual(cli(repo, 'backup', join(repo, 'backup')).status, 0);
  const r = cli(repo, 'backup', join(dir, 'backup')); assert.equal(r.status, 0, r.stderr);
  const report = JSON.parse(r.stdout); assert.equal(report.sourceHasUncommittedChanges, true);
  assert.ok(report.refs.some(s => s.endsWith('refs/heads/main')));
  const restored = join(dir, 'restored'); git(dir, 'clone', '-q', report.file, restored);
  assert.equal(readFileSync(join(restored, 'hello.txt'), 'utf8'), 'initial\n');
  assert.equal(existsSync(join(restored, '.env.local')), false);
  assert.equal(git(restored, 'tag', '--list'), 'checkpoint/test');
});

test('unavailable Windows backup drive exits instead of looping at its root', { skip: process.platform !== 'win32' }, t => {
  const { repo } = fixture(t);
  const drive = [...'ZYXWVUTSRQPONMLKJIHGFED'].find(letter => !existsSync(`${letter}:\\`));
  if (!drive) { t.skip('Every candidate drive is mounted'); return; }
  const r = cli(repo, 'backup', `${drive}:\\online-git-backup`);
  assert.notEqual(r.status, 0); assert.match(r.stderr, /unavailable/);
});

test('setup preserves other custom hooks, not just the two commit hooks', t => {
  const { repo } = fixture(t); installFiles(repo);
  write(repo, '.git/hooks/post-checkout', '#!/bin/sh\necho custom-hook\n');
  assert.match(cli(repo, 'setup').stderr, /Existing local hooks retained/);
  assert.equal(readFileSync(join(repo, '.git/hooks/post-checkout'), 'utf8'), '#!/bin/sh\necho custom-hook\n');
  assert.notEqual(command(repo, 'git', ['config', '--get', 'core.hooksPath']).status, 0);
});

test('automatic non-fast-forward merges run staged checks, including on main', t => {
  const { repo } = fixture(t);
  git(repo, 'switch', '-c', 'feat/incoming');
  write(repo, 'incoming.txt', 'valid incoming change\n'); git(repo, 'add', '--', 'incoming.txt');
  git(repo, 'commit', '-q', '-m', 'feat: valid incoming');
  git(repo, 'switch', 'feat/fixture'); installFiles(repo);
  git(repo, 'add', '--', '.githooks', 'tools');
  git(repo, 'update-index', '--chmod=+x', '--', '.githooks/pre-commit', '.githooks/pre-merge-commit', '.githooks/commit-msg');
  git(repo, 'commit', '-q', '-m', 'chore: workflow files');
  assert.equal(cli(repo, 'setup').status, 0);
  git(repo, 'switch', '-c', 'main'); git(repo, 'merge', '--no-ff', 'feat/incoming');
  assert.equal(readFileSync(join(repo, 'incoming.txt'), 'utf8'), 'valid incoming change\n');
  const { repo: rejected } = fixture(t);
  git(rejected, 'switch', '-c', 'feat/incoming'); write(rejected, '.env.local', 'synthetic=fixture\n');
  git(rejected, 'add', '--', '.env.local'); git(rejected, 'commit', '-q', '-m', 'chore: bad branch before hooks');
  git(rejected, 'switch', 'feat/fixture'); installFiles(rejected);
  git(rejected, 'add', '--', '.githooks', 'tools');
  git(rejected, 'update-index', '--chmod=+x', '--', '.githooks/pre-commit', '.githooks/pre-merge-commit', '.githooks/commit-msg');
  git(rejected, 'commit', '-q', '-m', 'chore: workflow files'); assert.equal(cli(rejected, 'setup').status, 0);
  const head = git(rejected, 'rev-parse', 'HEAD');
  const r = command(rejected, 'git', ['merge', '--no-ff', 'feat/incoming']);
  assert.notEqual(r.status, 0); assert.match(r.stderr, /local environment/);
  assert.equal(git(rejected, 'rev-parse', 'HEAD'), head);
});
