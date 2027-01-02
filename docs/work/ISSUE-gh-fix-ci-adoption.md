# Adoption proposal: gh-fix-ci (Tier 1)

Status: integrated on `chore/upstream-repin-2027-01` (behavioral validation pending before merge).

## Candidate
- Skill: `gh-fix-ci`, repo `openai/skills`
- Path: `skills/.curated/gh-fix-ci`
- Revision: `49f948faa9258a0c61caceaf225e179651397431`
- Content hash: `b12b5aea5ec3e954258fc4669a9a512de9e8631d66bbb68be7aeff0e1c4ca150`
- License: Apache-2.0 (`LICENSE.txt` in bundle; 6 files, 0 symlinks, 1 read-only script `scripts/inspect_pr_checks.py`)

## Capability gap
`itp-incident` diagnoses runtime/test failures via `diagnosing-bugs`, but has no specialist for inspecting failing GitHub Actions PR checks and extracting concise failure snippets from `gh`.

## Integration route: conditional specialist
- Owner: `itp-incident` (`conditional_children`)
- Trigger: failing GitHub Actions PR checks needing `gh` log inspection and an approval-gated fix plan.
- Non-trigger: external CI providers (report details URL only), local-only test failures, or AI workflow security audits (use `agentic-actions-auditor`).

## Dependencies and compatibility
- Declared child dependencies: none (optional Codex `create-plan` falls back to inline plan).
- Runtime tools: authenticated `gh` CLI and Python 3 (stdlib only; reviewed `scripts/inspect_pr_checks.py` runs read-only `gh` commands with no `shell=True`).
- Blocked path: unauthenticated `gh` or missing tool → `needs-human`.

## Acceptance cases
- Positive trigger: failing GitHub Actions check routes to `gh-fix-ci`, summarizes failure, and waits for approval before fixing.
- Non-trigger: Buildkite/external check reports URL only without attempting provider calls.
- Behavioral validation pending in fresh session before merge.
