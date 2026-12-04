# Duplicate File Report

A small, dependency-free Node.js command-line tool that reports files with identical SHA-256 hashes. Useful for reviewing copied downloads, exported assets, and backup folders before deciding what to keep.

This is an initial release. It never deletes, moves, or rewrites scanned files.

## Quick start

Requires Node.js 20 or later. Clone or download this repository, then run:

```sh
node scan.mjs "/path/to/folder"
node scan.mjs "C:\Users\you\Downloads" --json
```

No package installation is needed. To save a machine-readable report, redirect output to a file **outside** the scanned directory:

```sh
node scan.mjs ./photos --json > report.json
```

## What it reports

- Groups of equal-size files with matching SHA-256 hashes.
- Full paths and the logical bytes potentially saved by keeping one copy.
- Files or directories that could not be read.

Files are grouped by size before hashing, so unique-size files are never read in full. Hashing streams data rather than loading entire files into memory.

Symbolic links, empty files, `.git`, and `node_modules` directories are skipped. Hard links are counted once where the filesystem provides inode identities. A scan with read errors returns partial results and exit code 2; usage errors return 1; a complete scan returns 0.

## Limits

Run on a stable folder you control. This is not a filesystem snapshot or an adversarial-filesystem security tool. Files can change during traversal; metadata checks catch many changes, but cannot guarantee an atomic scan. Hash matches are not a byte-for-byte proof against a deliberate collision. Space savings are estimates: compression, deduplication, sparse files, and filesystem allocation affect physical disk usage. Review each file's purpose before removing anything yourself.

Reports contain local file paths; review them before sharing.

## Development

```sh
npm test
```

Tests cover nested duplicate discovery, same-size different content, ignored folders, read-only behavior, hard links, JSON output, and invalid input. Contributions welcome: include a reproducible example and tests for behavior changes. Possible future work includes configurable exclusions and progress reporting.

## License

MIT. See [LICENSE](LICENSE).
