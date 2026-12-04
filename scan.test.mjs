import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm, link } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { scan } from './scan.mjs';

test('finds nested duplicates, ignores equal-size different content, and changes no files', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'duplicate-report-'));
  try {
    await mkdir(path.join(root, 'nested'));
    await mkdir(path.join(root, '.git'));
    await writeFile(path.join(root, 'a.txt'), 'hello');
    await writeFile(path.join(root, 'nested/b.txt'), 'hello');
    await writeFile(path.join(root, 'other.txt'), 'world');
    await writeFile(path.join(root, '.git/ignored'), 'hello');
    await writeFile(path.join(root, 'empty'), '');
    const r = await scan(root);
    assert.equal(r.groups.length, 1);
    assert.equal(r.groups[0].paths.length, 2);
    assert.equal(r.potentialSavings, 5);
    assert.equal(r.errors.length, 0);
    assert.equal(await readFile(path.join(root, 'a.txt'), 'utf8'), 'hello');
    assert.equal(await readFile(path.join(root, 'nested/b.txt'), 'utf8'), 'hello');
    const cli = spawnSync(process.execPath, ['scan.mjs', root, '--json'], { encoding: 'utf8' });
    assert.equal(cli.status, 0);
    assert.equal(JSON.parse(cli.stdout).potentialSavings, 5);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('does not count hard links as extra copies', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'duplicate-report-'));
  try {
    await writeFile(path.join(root, 'a'), 'same');
    await link(path.join(root, 'a'), path.join(root, 'hardlink'));
    assert.equal((await scan(root)).groups.length, 0);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('invalid directory produces a failing CLI exit code', () => {
  const result = spawnSync(process.execPath, ['scan.mjs', 'package.json'], { encoding: 'utf8' });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /directory/);
});

