import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { lstat, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Deliberately read-only: no file removal, moving, or rewriting.
export async function scan(root) {
  root = path.resolve(root);
  const rootInfo = await lstat(root);
  if (!rootInfo.isDirectory() || rootInfo.isSymbolicLink()) {
    throw new Error('Root must be a directory, not a symbolic link.');
  }
  const sizes = new Map();
  const errors = [];
  const seen = new Set();
  let filesScanned = 0;
  async function walk(dir) {
    let entries;
    try { entries = await readdir(dir, { withFileTypes: true }); }
    catch (e) { errors.push({ path: dir, message: e.message }); return; }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) {
        if (!['.git', 'node_modules'].includes(entry.name)) await walk(full);
        continue;
      }
      if (!entry.isFile()) continue;
      try {
        const st = await lstat(full);
        if (!st.isFile() || st.isSymbolicLink()) continue;
        // Hard links are the same underlying file, not reclaimable copies.
        const identity = `${st.dev}:${st.ino}`;
        if (st.ino && seen.has(identity)) continue;
        if (st.ino) seen.add(identity);
        filesScanned++;
        if (!st.size) continue;
        const bucket = sizes.get(st.size) ?? [];
        bucket.push({ path: full, stat: st });
        sizes.set(st.size, bucket);
      } catch (e) { errors.push({ path: full, message: e.message }); }
    }
  }
  await walk(root);
  const groups = [];
  for (const [size, files] of sizes) {
    if (files.length < 2) continue;
    const hashes = new Map();
    for (const file of files) {
      try {
        const hash = createHash('sha256');
        for await (const chunk of createReadStream(file.path)) hash.update(chunk);
        const after = await lstat(file.path);
        if (!after.isFile() || after.isSymbolicLink() || after.size !== file.stat.size ||
            after.mtimeMs !== file.stat.mtimeMs || after.ctimeMs !== file.stat.ctimeMs ||
            after.ino !== file.stat.ino || after.dev !== file.stat.dev) {
          throw new Error('File changed during scan; skipped.');
        }
        const digest = hash.digest('hex');
        const bucket = hashes.get(digest) ?? [];
        bucket.push(file.path);
        hashes.set(digest, bucket);
      } catch (e) { errors.push({ path: file.path, message: e.message }); }
    }
    for (const [sha256, paths] of hashes) {
      if (paths.length > 1) groups.push({ size, sha256, paths: paths.sort(), potentialSavings: size * (paths.length - 1) });
    }
  }
  groups.sort((a, b) => b.potentialSavings - a.potentialSavings || a.paths[0].localeCompare(b.paths[0]));
  return { root, filesScanned, groups, potentialSavings: groups.reduce((sum, g) => sum + g.potentialSavings, 0), errors };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args.includes('--help')) {
    console.log('Usage: node scan.mjs <directory> [--json]\nRead-only SHA-256 duplicate report. Skips symlinks, empty files, .git and node_modules.');
  } else if (args.filter(a => a !== '--json').length !== 1 || args.some(a => a.startsWith('--') && a !== '--json')) {
    console.error('Usage: node scan.mjs <directory> [--json]');
    process.exitCode = 1;
  } else {
    try {
      const report = await scan(args.find(a => a !== '--json'));
      if (args.includes('--json')) console.log(JSON.stringify(report, null, 2));
      else {
        console.log(`Scanned ${report.filesScanned} files; ${report.groups.length} duplicate groups.`);
        console.log(`Potential savings: ${report.potentialSavings} bytes (logical size estimate).`);
        for (const g of report.groups) {
          console.log(`\n${g.size} bytes each | SHA-256 ${g.sha256}`);
          for (const p of g.paths) console.log(`  ${JSON.stringify(p)}`);
        }
        for (const e of report.errors) console.error(JSON.stringify(e));
      }
      if (report.errors.length) process.exitCode = 2;
    } catch (e) { console.error(e.message); process.exitCode = 1; }
  }
}
