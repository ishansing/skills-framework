# Adoption evaluation: write-discoverable-code (Tier 2 — deferred)

Status: **held at proposal** (not added to `dependency.md` / `skills.lock.json`).

## Candidate
- Skill: `write-discoverable-code`, repo `modem-dev/skills`
- Path: `write-discoverable-code`
- Revision: `adf5adad00c3d2c81ee6cf45947494ce11c18504`
- Content hash: `87babc0ea6ec440cb027464d4a95a2bd95d05d6af9aab1b533e7d2e2a76b6e62`
- License: MIT (1 file, 6.8 KB, 0 scripts, 0 symlinks)

## Why deferred from conditional adapter wiring
Its stated trigger ("whenever writing or renaming code: functions, types, constants, files, error messages, doc comments") is always-on rather than conditional, and overlaps `codebase-design` and repo coding standards (`CODING_STANDARDS.md` / `AGENTS.md`). Registering it as a conditional child would either fire on every slice (constant token cost + competing naming guidance) or never fire cleanly.

## Recommended path
1. Incorporate any desired rules (e.g., 2–4 word exported symbol names, avoiding bare-role filenames) directly into a project's coding-standards doc where `code-review` already reads them, **or**
2. Approve explicit user-entry / opt-in adoption if a team wants it loaded on demand.
