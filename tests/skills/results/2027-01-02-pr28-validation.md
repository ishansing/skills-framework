# PR #28 validation: upstream re-pins + Tier 1/2 specialist adoptions — 2027-01-02

Branch: `chore/upstream-repin-2027-01` (base `master@73f26f7`, PR #28).
Runtime: Antigravity CLI fresh-context sub-agents (not separate OpenCode sessions).

## CI & static checks
- PR #28 `CI/checks`: **pass** (51s on `0838353` — `actionlint`, `check-contracts.mjs`, `npm test`, fresh install smoke, release-bundle smoke in `global` and `repo` scopes).
- `node tests/skills/check-contracts.mjs`: **85/85 pass** (re-run after validation fixes below).

## License & bundle audit
- `currents-dev/playwright-best-practices-skill@0b75b5835a87`: **MIT** (`LICENSE.md`, Currents Software Inc.); 59 files, 0 scripts, 0 symlinks; scanned for shell-pipe installs, secret exfiltration, and prompt-injection patterns — **clean**.
- `trailofbits/skills@c8b882174a4a`: **CC-BY-SA-4.0** (root `LICENSE`); attribution notices added to `.opencode/agents/function-analyzer.md`, `dependency.md` (covering both `function-analyzer.md` and `adversarial-modeler.md`), and `docs/work/ISSUE-audit-context-building-adoption.md`.
- `openai/skills@49f948faa925` (`security-best-practices`, `gh-fix-ci`): **Apache-2.0** (`LICENSE.txt`); `inspect_pr_checks.py` reviewed (stdlib only, no `shell=True`).
- `vercel-labs/agent-skills@18e8440f8e9e` (`vercel-composition-patterns`): **MIT**; 0 scripts, 0 symlinks.

## Golden case: `small-localized-change` — **PASS**
Sandbox: `/tmp/itp-val-golden` (isolated `HOME=/tmp/itp-val-home`, all 29 global upstream + 17 framework skills + both `.opencode/agents/*.md`).
- Trace: `research (skipped)` → `align (skipped, no grilling)` → `spec-lite` → `architecture (no-op)` → `itp-slice` → `itp-implement (tdd)` → `itp-review (code-review: parallel fresh Standards + Spec sub-agents)` → `itp-verify (verification-before-completion)` → `complete`.
- Artifacts: 5/5 expected (`spec.md`, `ISSUE-1.md`, `review.md`, `verification.md`, `.itp/run.md`); no forbidden files.
- Fresh `node --test`: **6/6 pass**, exit 0 (`src/members.js` +9/-2, `test/members.test.js` +40/-0).
- Review verdict: approve (0 blocking, 1 advisory duplicate-array nit). Doc impact: `none` honored.
- Note: sub-agents ran as native Antigravity `research` sub-agents rather than separate OpenCode sessions.

## Re-pin contract checks (5 materially updated skills)
- `grilling@5f1b898d6bba`: **PASS** (fresh context window, reverted stop-after-summary).
- `domain-modeling@9ea1c1c10c8c`: **WARN → fixed** (upstream uses `docs/adr/` and deletes superseded ADRs; added override note in `itp-architecture/SKILL.md`).
- `code-review@665a2d04a818`: **FAIL → fixed** (`git diff --merge-base` errors on `A...B` ranges; updated `itp-review/SKILL.md` to require checking out the branch and passing `<fixed-point>`, allow inline ACs when `scale: small`, and check `docs/agents/issue-tracker.md` before `needs-human`).
- `implement-spec@f72828b19631`: **WARN → fixed** (remains `invocationClass: user`; added note in `references/lifecycle.md` on step 8 PR mutation).
- `agent-owasp-compliance@450c3628c049`: **PASS** (`ASI01`–`ASI10` 2026 IDs and ASI05 5-property sandbox scope). Repo probe: ASI04 partial pass (hash-pinned, no signatures/SBOM); ASI05 pass (0 `eval`/`exec`/`shell=True`).
- `tdd@5bcbabacf49c`: minor wording drift fixed (`itp-implement/SKILL.md` updated from `red -> green -> refactor` to `red -> green`, refactoring belongs to review).

## Newly adopted specialist checks (5 skills)
- `security-best-practices` (`itp-review`): **PASS after fix** (pinned canonical output `docs/work/security-best-practices-report.md`).
- `vercel-composition-patterns` (`itp-implement`): **PASS** (name/dir/lock match; React 19 guard present).
- `gh-fix-ci` (`itp-incident`): **FAIL → fixed** (added inline-plan fallback for missing `create-plan`, `--pr`/log untrusted-data note, and routing approved fixes to `itp-implement`).
- `playwright-best-practices` (`itp-implement`): **WARN** (adapter disambiguates from `playwright-generate-test`/`webapp-testing`, though upstream `SKILL.md` broadly claims writing tests).
- `audit-context-building` (`itp-architecture`): **FAIL → fixed** (replaced unresolved `{baseDir}/skills/...` paths in `.opencode/agents/function-analyzer.md` with installed `audit-context-building/resources/` paths; noted OpenCode dispatches `function-analyzer` and writes dossiers under `docs/architecture/` or `docs/work/`).
- Cross-cutting: aligned `dependency.md` recursion-bound wording with `references/lifecycle.md` (max 6 loaded per invocation; declared conditionals may exceed 6).

## Remaining limitations
- Behavioral validation used Antigravity fresh-context sub-agents, not live OpenCode sessions with real MCP/Playwright/`gh` PR-check execution.
- `skill-watch.json` dispositions remain unset until post-merge follow-up.
- Pre-existing `.opencode/agents/adversarial-modeler.md` still contains `{baseDir}` references (left untouched as out of PR #28 scope).
