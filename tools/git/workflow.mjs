import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const maxFileBytes = 50 * 1024 * 1024;
const whitespace = 'blank-at-eol,blank-at-eof,space-before-tab,cr-at-eol';
const hookFiles = ['.githooks/pre-commit', '.githooks/pre-merge-commit', '.githooks/commit-msg', 'tools/git/workflow.mjs'];
const localSettings = {
  'core.autocrlf': 'false',
  'core.quotepath': 'false',
  'core.whitespace': whitespace,
  'pull.ff': 'only',
  'fetch.prune': 'true',
  'push.default': 'simple',
  'merge.conflictStyle': 'zdiff3',
  'rerere.enabled': 'true',
  'rerere.autoupdate': 'false',
};

function git(cwd, args, options = {}) {
  const result = spawnSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, ...options });
  if (result.error) throw new Error(`Git could not run: ${result.error.message}`);
  if (result.status !== 0 && !options.allowFailure) {
    // Do not echo arbitrary Git output; it may contain staged credentials or credential URLs.
    throw new Error(`Git ${args[0]} failed (exit ${result.status}). Inspect that command locally.`);
  }
  return result;
}

function rootOf(cwd) { return git(cwd, ['rev-parse', '--show-toplevel']).stdout.trim(); }
function config(cwd, key) { return git(cwd, ['config', '--get', key], { allowFailure: true }).stdout.trim(); }
function branchOf(cwd) { return git(cwd, ['branch', '--show-current']).stdout.trim(); }
function worktrees(cwd) {
  return git(cwd, ['worktree', 'list', '--porcelain', '-z']).stdout.split('\0')
    .filter(s => s.startsWith('worktree ')).map(s => s.slice(9));
}

export function forbiddenPath(path) {
  const p = path.replaceAll('\\', '/').toLowerCase();
  const name = p.split('/').at(-1);
  if (/(^|\/)(node_modules|dist|output|\.playwright-cli|\.playwright-mcp|playwright-report|test-results|\.worktrees|__pycache__)(\/|$)/.test(p)) return 'generated files or browser state';
  if (p.startsWith('data/build/')) return 'generated map build';
  if (p.startsWith('apps/server/data/') && p !== 'apps/server/data/badwords.txt') return 'server runtime data';
  if (p.startsWith('docs/本校学生/') || name === 'student-roster.json') return 'student identities';
  if (/^(使用或参考星露谷素材|信息学院平面图（cad）|学校平面图（ai）|unused-test-photos)\//.test(p)) return 'local reference collection';
  if (name.startsWith('.env') || /\.(?:db|sqlite|sqlite3)(?:-.*)?$/.test(name)) return 'local environment or database';
  if (/\.(?:pem|pfx|p12|key|har|log)$/.test(name) || /^(?:admin-token\.txt|credentials(?:\.json)?|id_(?:rsa|ed25519))$/.test(name)) return 'credential, archive of requests, or local log';
  return null;
}

export function contentProblems(buffer) {
  if (buffer.includes(0)) return []; // Binary content has path and size checks, not text scanning.
  const text = buffer.toString('utf8');
  const checks = [
    ['private key', /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/],
    ['provider credential', /\b(?:gh[pousr]_[A-Za-z0-9_]{30,}|github_pat_[A-Za-z0-9_]{50,}|AKIA[A-Z0-9]{16}|xox[baprs]-[A-Za-z0-9-]{20,})\b/],
    ['provider credential', /\bsk-(?:proj-)?[A-Za-z0-9_-]{40,}\b/],
    ['unresolved conflict', /^(?:<{7}(?: .*)?|={7}|>{7}(?: .*)?|\|{7} .*)\r?$/m],
  ];
  return checks.flatMap(([reason, regex]) => {
    const match = regex.exec(text);
    return match ? [{ reason, line: text.slice(0, match.index).split('\n').length }] : [];
  });
}

export function validMessage(message) {
  const title = message.replace(/^\uFEFF/, '').split(/\r?\n/).find(line => line.trim() && !line.startsWith('#')) ?? '';
  return /^(?:feat|fix|docs|refactor|perf|test|build|ci|chore|revert|wip)(?:\([^()\r\n]+\))?!?: \S/.test(title)
    || /^Merge\s/.test(title) || /^Revert ".+"$/.test(title);
}

export function check(cwd = process.cwd(), { mergeHook = false } = {}) {
  const root = rootOf(cwd), problems = [];
  const merging = mergeHook || git(root, ['rev-parse', '--verify', 'MERGE_HEAD'], { allowFailure: true }).status === 0;
  if (branchOf(root) === 'main' && !merging) problems.push('main: use a task branch for direct commits.');
  if (!branchOf(root)) problems.push('HEAD: create or select a task branch before committing.');
  if (git(root, ['ls-files', '--unmerged', '-z']).stdout) problems.push('index: unresolved merge entries.');
  const paths = git(root, ['diff', '--cached', '--name-only', '--diff-filter=ACMRT', '-z', '--']).stdout.split('\0').filter(Boolean);
  // Read blobs from the index, never the potentially different working-tree file.
  const index = new Map(git(root, ['ls-files', '--stage', '-z']).stdout.split('\0').filter(Boolean).map(entry => {
    const at = entry.indexOf('\t'), [mode, hash, stage] = entry.slice(0, at).split(' ');
    return [entry.slice(at + 1), { mode, hash, stage }];
  }));
  for (const path of paths) {
    const forbidden = forbiddenPath(path);
    if (forbidden) { problems.push(`${JSON.stringify(path)}: ${forbidden}.`); continue; }
    const entry = index.get(path);
    if (!entry || entry.stage !== '0') continue; // Unmerged entries are reported above.
    if (entry.mode === '160000') { problems.push(`${JSON.stringify(path)}: embedded repository; integrate explicitly.`); continue; }
    const size = Number(git(root, ['cat-file', '-s', entry.hash]).stdout.trim());
    if (size > maxFileBytes) { problems.push(`${JSON.stringify(path)}: exceeds 50 MiB; review asset storage first.`); continue; }
    const blob = git(root, ['cat-file', 'blob', entry.hash], { encoding: null }).stdout;
    for (const issue of contentProblems(blob)) problems.push(`${JSON.stringify(path)}:${issue.line}: ${issue.reason}.`);
  }
  const diffCheck = git(root, ['-c', `core.whitespace=${whitespace}`, 'diff', '--cached', '--check', '--'], { allowFailure: true });
  if (diffCheck.status !== 0) problems.push('index: whitespace or conflict check failed; inspect git diff --cached --check locally.');
  if (problems.length) throw new Error(`Commit checks failed:\n${problems.join('\n')}`);
  console.log(`Staged checks passed (${paths.length} added/modified paths; no game tests run).`);
  return { checkedPaths: paths.length };
}

export function setup(cwd = process.cwd()) {
  const root = rootOf(cwd), previous = config(root, 'core.hooksPath');
  if (previous && previous !== '.githooks') throw new Error('Existing custom core.hooksPath retained. Integrate hooks explicitly before setup.');
  if (!previous) {
    const oldHooks = resolve(root, git(root, ['rev-parse', '--git-path', 'hooks']).stdout.trim());
    const existingHooks = existsSync(oldHooks) ? readdirSync(oldHooks, { withFileTypes: true }) : [];
    if (existingHooks.some(entry => (entry.isFile() || entry.isSymbolicLink()) && !entry.name.endsWith('.sample'))) {
      throw new Error('Existing local hooks retained. Review them before changing core.hooksPath.');
    }
  }
  for (const path of worktrees(root)) {
    for (const file of hookFiles) if (!existsSync(resolve(path, file))) {
      throw new Error(`Hook setup deferred: ${JSON.stringify(path)} lacks ${file}. Integrate workflow files in every active worktree first.`);
    }
  }
  for (const [key, value] of Object.entries(localSettings)) git(root, ['config', '--local', key, value]);
  git(root, ['config', '--local', 'core.hooksPath', '.githooks']);
  console.log('Repository-local Git settings and hooks installed. Global identity/signing settings unchanged.');
}

export function doctor(cwd = process.cwd()) {
  const root = rootOf(cwd), issues = [];
  if (config(root, 'core.hooksPath') !== '.githooks') issues.push('Run npm run git:setup to activate the tracked hooks.');
  const activeTrees = worktrees(root);
  for (const path of activeTrees) for (const file of hookFiles) {
    if (!existsSync(resolve(path, file))) issues.push(`${JSON.stringify(path)} lacks ${file}.`);
  }
  for (const path of git(root, ['ls-files', '-z']).stdout.split('\0').filter(Boolean)) {
    const reason = forbiddenPath(path);
    if (reason) issues.push(`${JSON.stringify(path)} tracked: ${reason}.`);
  }
  const refs = git(root, ['for-each-ref', '--format=%(refname:short)', 'refs/heads', 'refs/tags']).stdout.trim().split('\n').filter(Boolean);
  const summary = {
    root, branch: branchOf(root) || '(detached)', head: git(root, ['rev-parse', 'HEAD']).stdout.trim(),
    clean: !git(root, ['status', '--porcelain', '--untracked-files=normal']).stdout.trim(),
    hooksActive: config(root, 'core.hooksPath') === '.githooks', worktrees: activeTrees, refs,
    remotes: git(root, ['remote']).stdout.trim().split('\n').filter(Boolean), // Names only; URLs may embed credentials.
    settings: Object.fromEntries(Object.keys(localSettings).map(key => [key, config(root, key)])), issues,
  };
  console.log(JSON.stringify(summary, null, 2));
  if (issues.length) throw new Error('Git workflow needs the corrections listed above.');
  return summary;
}

export function backup(destination, cwd = process.cwd()) {
  if (!destination || !isAbsolute(destination)) throw new Error('Supply an absolute destination outside all worktrees, e.g. npm run git:backup -- D:\\git-backups\\online');
  const root = rootOf(cwd);
  // Resolve existing ancestors as well as symlinks/junctions before accepting a new destination.
  let existing = resolve(destination);
  while (!existsSync(existing)) {
    const parent = dirname(existing);
    if (parent === existing) throw new Error('Backup drive or root is unavailable. Choose an existing accessible drive.');
    existing = parent;
  }
  const target = resolve(realpathSync(existing), relative(existing, resolve(destination)));
  for (const tree of worktrees(root)) {
    const rel = relative(realpathSync(tree), target);
    if (!rel || (!rel.startsWith(`..${sep}`) && rel !== '..' && !isAbsolute(rel))) throw new Error('Choose a backup directory outside all active worktrees.');
  }
  mkdirSync(target, { recursive: true });
  const head = git(root, ['rev-parse', '--short=12', 'HEAD']).stdout.trim();
  const stamp = new Date().toISOString().replaceAll(':', '-');
  const file = resolve(target, `online-${stamp}-${head}.bundle`);
  if (existsSync(file)) throw new Error('Backup path already exists; never overwrite an earlier backup.');
  git(root, ['bundle', 'create', file, '--all']);
  git(root, ['bundle', 'verify', file]);
  const report = {
    file, bytes: statSync(file).size, sha256: createHash('sha256').update(readFileSync(file)).digest('hex'),
    createdAtUtc: new Date().toISOString(), head: git(root, ['rev-parse', 'HEAD']).stdout.trim(),
    refs: git(root, ['bundle', 'list-heads', file]).stdout.trim().split('\n'),
    sourceHasUncommittedChanges: !!git(root, ['status', '--porcelain']).stdout.trim(),
    scope: 'Committed objects and refs only; excludes uncommitted work, database, uploads, ignored output, local configuration and hooks activation.',
  };
  writeFileSync(`${file}.json`, `${JSON.stringify(report, null, 2)}\n`, { flag: 'wx' });
  console.log(JSON.stringify(report, null, 2));
  return report;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const [command, arg] = process.argv.slice(2);
    if (command === 'setup') setup();
    else if (command === 'check') check(process.cwd(), { mergeHook: arg === '--merge' });
    else if (command === 'doctor') doctor();
    else if (command === 'backup') backup(arg);
    else if (command === 'message') {
      if (!arg || !validMessage(readFileSync(arg, 'utf8'))) throw new Error('Use type(scope): description (feat/fix/docs/refactor/perf/test/build/ci/chore/revert/wip).');
    } else throw new Error('Commands: setup | check | doctor | backup <absolute-directory> | message <file>');
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
