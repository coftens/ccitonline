import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { contentProblems, forbiddenPath } from './workflow.mjs';

// Inspect committed blobs only. Never read working-tree credentials or print matched content.
export function auditHistory(cwd = process.cwd()) {
  function git(args, options = {}) {
    const result = spawnSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, ...options });
    if (result.error || result.status !== 0) throw new Error(`Git history audit failed at ${args[0]}; no content printed.`);
    return result.stdout;
  }
  const scope = ['--branches', '--tags', 'HEAD'];
  const rows = git(['rev-list', '--objects', ...scope]).trim().split('\n');
  const objects = rows.map(row => {
    const at = row.indexOf(' ');
    return { id: at < 0 ? row : row.slice(0, at), path: at < 0 ? '' : row.slice(at + 1) };
  });
  const paths = new Map(objects.map(object => [object.id, object.path]));
  const metadata = git(['cat-file', '--batch-check=%(objectname) %(objecttype) %(objectsize)'],
    { input: objects.map(object => object.id).join('\n') + '\n' }).trim().split('\n');
  const blobs = metadata.map(row => {
    const [id, type, size] = row.split(' ');
    if (!/^[0-9a-f]{40,64}$/.test(id) || !Number.isSafeInteger(Number(size))) throw new Error('Invalid Git object metadata.');
    return { id, type, size: Number(size) };
  }).filter(object => object.type === 'blob');
  const issues = [];

  // Walk changed paths separately: rev-list reports only one name for shared blob content.
  const changed = git(['log', ...scope, '--format=', '--raw', '-m', '-z', '--no-renames']).split('\0');
  const seenPaths = new Set();
  for (let index = 0; index < changed.length; index++) {
    if (!changed[index].replace(/^\n+/, '').startsWith(':')) continue;
    const path = changed[++index];
    if (!path || seenPaths.has(path)) continue;
    seenPaths.add(path);
    const reason = forbiddenPath(path);
    if (reason) issues.push({ path: reason === 'student identities' ? '[restricted identity path]' : path, reason });
  }

  for (let index = 0; index < blobs.length;) {
    const batch = [];
    let bytes = 0;
    while (index < blobs.length && (!batch.length || bytes + blobs[index].size <= 16 * 1024 * 1024)) {
      const object = blobs[index++];
      batch.push(object); bytes += object.size;
    }
    const buffer = git(['cat-file', '--batch'], { encoding: null,
      input: batch.map(object => object.id).join('\n') + '\n', maxBuffer: bytes + batch.length * 256 + 1024 });
    let offset = 0;
    for (const object of batch) {
      const end = buffer.indexOf(10, offset);
      if (end < 0 || buffer.subarray(offset, end).toString() !== `${object.id} blob ${object.size}`)
        throw new Error('Unexpected Git batch framing.');
      offset = end + 1;
      const data = buffer.subarray(offset, offset + object.size);
      if (data.length !== object.size || buffer[offset + object.size] !== 10) throw new Error('Incomplete Git blob.');
      offset += object.size + 1;
      const path = paths.get(object.id);
      if (object.size > 50 * 1024 * 1024) issues.push({ path, blob: object.id, reason: 'exceeds 50 MiB' });
      for (const issue of contentProblems(data).filter(issue => issue.reason !== 'unresolved conflict'))
        issues.push({ path, blob: object.id, ...issue });
    }
    if (offset !== buffer.length) throw new Error('Trailing Git batch content.');
  }
  const refs = git(['for-each-ref', '--format=%(refname) %(objectname)', 'refs/heads', 'refs/tags']).trim().split('\n');
  return { passed: issues.length === 0, head: git(['rev-parse', 'HEAD']).trim(), refs,
    objects: objects.length, blobs: blobs.length, historicalPaths: seenPaths.size,
    blobBytes: blobs.reduce((total, object) => total + object.size, 0), issues,
    scope: 'All local branches, tags and HEAD; prohibited historical paths, blob sizes and high-confidence credential patterns. Binary text, generic passwords and uncommitted files are outside this scan.' };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const args = process.argv.slice(2);
    if (args.length && (args.length !== 2 || args[0] !== '--output')) throw new Error('Use --output <new-report.json> or no arguments.');
    const report = auditHistory();
    if (args.length) {
      const output = resolve(args[1]);
      mkdirSync(dirname(output), { recursive: true });
      writeFileSync(output, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
    }
    console.log(JSON.stringify({ ...report, refs: report.refs.length }, null, 2));
    if (!report.passed) process.exitCode = 1;
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
