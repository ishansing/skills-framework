# Adoption evaluation: perfect-docs (Tier 2 — deferred)

Status: **held at proposal** (not added to `dependency.md` / `skills.lock.json`).

## Candidate
- Skill: `perfect-docs`, repo `mattpocock/skills`
- Path: `skills/in-progress/perfect-docs`
- Revision: `558baad362af1352fb24c7998d758ba15ed8d581`
- Content hash: `e866804e69ece2de1be40e424c359c5cd5c91709a2b278c5de07bfefd013f50d`
- License: MIT (8 files, 13.2 KB, 0 scripts, 0 symlinks)

## Why deferred
1. Lives under `skills/in-progress/` in `mattpocock/skills`, so its path and contract are explicitly unstable (any promotion/rename triggers `check-upstream.mjs` drift).
2. Targets full library **documentation sites** (Quick starts, Learn, Guides, Reference, redirects, link checks) — broader than ITP's per-slice documentation-impact check.

## Promotion trigger
Re-evaluate once `perfect-docs` graduates out of `skills/in-progress/` in `mattpocock/skills`; likely best as a conditional `itp-review` or user-entry specialist scoped to repos with a docs site.
