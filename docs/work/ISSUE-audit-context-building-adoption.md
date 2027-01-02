# Adoption proposal: audit-context-building (Tier 2)

Status: integrated on `chore/upstream-repin-2027-01` (behavioral validation pending before merge; OpenCode subagent adaptation added).

## Candidate
- Skill: `audit-context-building`, repo `trailofbits/skills`
- Path: `plugins/audit-context-building/skills/audit-context-building`
- Revision: `c8b882174a4a67ef0ff56ea9eb1f02fd62e764e5`
- Content hash: `6e6d6a6e5ad91ecfa64cacd296704d3ae2a1a21051fc76471a9c05592f4c823a`
- License: **CC-BY-SA-4.0** (Trail of Bits root `LICENSE`, `Attribution-ShareAlike 4.0 International`; 6 files, 24 KB, 0 scripts, 0 symlinks). The converted OpenCode subagent `.opencode/agents/function-analyzer.md` carries upstream attribution and CC-BY-SA-4.0 notice.

## Capability gap
`itp-architecture` maps module boundaries (`codebase-design`) and models threats (`security-threat-model`), but has no structured pre-audit function-level invariant/assumption dossier for unfamiliar, security-critical codebases.

## Integration route: conditional specialist + runtime adaptation
- Owner: `itp-architecture` (`conditional_children`)
- Trigger: starting a security audit, threat model, or architecture review on unfamiliar, dense, or security-critical code before vulnerability hunting.
- Non-trigger: familiar code, routine feature design, or vulnerability/fix triage (belongs to `itp-review` / `differential-review`).
- Runtime adaptation: upstream dispatches `audit-context-building:function-analyzer` (and `/audit-context-building:audit-context`). An OpenCode subagent `function-analyzer` is vendored at `.opencode/agents/function-analyzer.md` and installed per repo by `install.sh` (via `scripts/install-config.mjs`). If no such subagent is available at runtime, stop with `needs-human`; do not improvise.

## Dependencies and compatibility
- Declared child dependencies: none beyond the adapted `function-analyzer` subagent.
- Runtime tools: `Read`, `Grep`, `Glob`, `Write` (for the prose analysis output).

## Acceptance cases
- Positive trigger: architecture review of an unfamiliar auth/crypto module loads `audit-context-building` and dispatches `function-analyzer`.
- Non-trigger: familiar CRUD refactor does not load it.
- Blocked path: runtime lacking `function-analyzer` subagent returns `needs-human`.
- Behavioral validation pending in fresh session before merge.
