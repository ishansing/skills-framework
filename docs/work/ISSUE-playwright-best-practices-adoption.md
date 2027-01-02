# Adoption proposal: playwright-best-practices (Tier 2)

Status: integrated on `chore/upstream-repin-2027-01` (behavioral validation pending before merge; new third-party upstream repo).

## Candidate
- Skill: `playwright-best-practices`, repo `currents-dev/playwright-best-practices-skill`
- Path: `playwright-best-practices`
- Revision: `0b75b5835a87de1fdd202ba965f3bc5a27738fdf`
- Content hash: `a3f85020daf82fc25272825fc7d3049fce1cbed9c1b302b4b34ddb972b94aaaf`
- License: MIT (`LICENSE.md`, `Copyright © 2026 Currents Software Inc.`; 59 files, 763 KB, 0 scripts, 0 symlinks). Grepped full bundle for shell-pipe installs, secret exfiltration, and prompt-injection patterns: clean.

## Capability gap
`playwright-generate-test` covers creating a durable Playwright test; it does not cover flaky-test debugging, Page Object Model refactoring, Playwright CI sharding/caching, auth/OAuth fixtures, or Playwright-specific a11y/security patterns.

## Integration route: conditional specialist
- Owner: `itp-implement` (`conditional_children`)
- Trigger: debugging flaky Playwright tests, refactoring Playwright suites (POM/fixtures), or configuring Playwright CI/CD, auth, or a11y checks.
- Non-trigger: generating a single new Playwright test (use `playwright-generate-test`) or quick ad-hoc browser checks (use `webapp-testing`).

## Dependencies and compatibility
- Declared child dependencies: none.
- Runtime tools: none beyond repo files / existing Playwright setup.
- Risk note: introduces a new third-party repository (`currents-dev/playwright-best-practices-skill`) and a 304-line `SKILL.md` (allowed for `installed-global` upstream skills). Re-review full reference bundle on upstream bumps.

## Acceptance cases
- Positive trigger: fixing a flaky Playwright test suite loads `playwright-best-practices`.
- Non-trigger: non-browser backend or unit-test task does not load it.
- Behavioral validation pending in fresh session before merge.
