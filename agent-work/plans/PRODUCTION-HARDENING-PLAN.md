# Production Hardening Plan (post-`v4.2.0`)

Status: proposed 2027-01-02 (`master@8f0a7c2`, `v4.2.0`), reviewed against ECC
(`ECC-I2P-COMPETITIVE-ANALYSIS.md`), `obra/superpowers`, and `vercel-labs/skills`.
Grounded in [validation and support scope](../../docs/validation.md),
[Custom Harness inputs](CUSTOM-HARNESS.md), and findings surfaced during PR #28 / PR #29.

Today, Idea-to-Production's lifecycle gates (`itp-review`, `itp-verify`, recursion bounds,
trust boundaries) are **prompt instructions + artifact contracts**, not mechanically enforced
runtime code. Hardening closes concrete supply-chain and boundary gaps first, then
graduates the smallest useful enforcement and host-lifecycle layer.

## P0 — Security & Trust Boundaries (highest risk, low effort)

| # | Gap (verified in repo) | Hardening action | Done when |
|---|---|---|---|
| P0.1 | **`gh` CLI download unpinned in workflows** — [release.yml](../../.github/workflows/release.yml#L29-L36) and [upstream-check.yml](../../.github/workflows/upstream-check.yml#L23-L30) fetch `cli/cli` `releases/latest` tarball with no checksum verification (unlike `actionlint` in [ci.yml](../../.github/workflows/ci.yml#L41-L45)). | Pin exact `gh` version + SHA-256 checksum (or use pre-installed runner `gh`) in both workflows. | Zero unverified remote binary downloads in `.github/workflows/`. |
| P0.2 | **`upstream-check.yml` conflates errors with drift** — [upstream-check.yml](../../.github/workflows/upstream-check.yml#L51-L65) maps *any* non-zero exit from `repin.mjs --all` to `drift=true`. | Separate exit codes in [repin.mjs](../../scripts/repin.mjs): e.g. `1` = API/rate-limit/fatal error (fail workflow loudly), `2` = rename/delete/history-rewrite drift (open drift issue). | Simulated 403/network error fails the job instead of opening a drift issue. |
| P0.3 | **Input validation gaps at fetch/install boundaries** — [fetch-skill.mjs](../../scripts/fetch-skill.mjs#L16-L19) validates `sparsePath` but not `repo` (`owner/repo`) or `commit` (40-hex SHA); [install.sh](../../install.sh#L151-L162) reads loop-global `$sha` inside `install_upstream`. | Add strict `repo` and `commit` regex validation + disable git hooks/smudge filters (`core.hooksPath=/dev/null`, matching `adopt-skill.mjs`); pass `$sha` explicitly as arg `$5` in `install_upstream`. | Regression tests reject malformed `repo`/`commit`; `bash -n` + install smoke pass. |
| P0.4 | **Release integrity is checksum-only, no publisher authenticity** — [bootstrap.sh](../../bootstrap.sh#L33-L41) verifies `SHA256SUMS` from the same origin as the archive. | Generate GitHub artifact attestations (`actions/attest-build-provenance`) + SBOM (CycloneDX/SPDX) in [release.yml](../../.github/workflows/release.yml); document optional `gh attestation verify` in `bootstrap.sh` / [reference.md](../../docs/reference.md). | Release assets carry verifiable provenance attestations; docs cover opt-in verification. |
| P0.5 | **Third-party license consolidation** — upstream skills span MIT, Apache-2.0, and CC-BY-SA-4.0 (`trailofbits/skills` adaptations). | Add `THIRD_PARTY_NOTICES.md` listing each vendored/adapted artifact, upstream repo/commit, license SPDX, and attribution (included in `build-install-bundle.mjs`). | All vendored/adapted entries have notices verified in source and release tarball. |
| P0.6 | **`gh-fix-ci` `--pr` / raw-log boundary** — upstream `inspect_pr_checks.py` passes `--pr` directly to `gh pr checks` without `--` / format check and emits raw CI logs. | Keep untrusted-data rule in [itp-incident](../../.agents/skills/itp-incident/SKILL.md#L45-L49); optionally add a thin wrapper/preflight check rejecting `--pr` values that aren't positive integers or GitHub PR URLs. | Flag-shaped `--pr` input rejected before invoking `gh`. |
| P0.7 | **Blind monthly re-pin risk (ToCToU / upstream compromise)** — `upstream-check.yml` opens PRs with commit subjects only; new scripts, `allowed-tools` escalations, or URLs aren't surfaced. | Have `repin.mjs` / `upstream-check.yml` emit a security diff summary in the PR body (new scripts, `allowed-tools` changes, external URLs, Unicode/bidi check) before human merge. | Monthly PR body flags capability/script changes automatically. |

## P1 — Contract Checks, Install Lifecycle & Minimal Enforcement Harness MVP

### P1.1 Strengthen static contract checks ([check-contracts.mjs](../../tests/skills/check-contracts.mjs))
- Fail if any `.opencode/agents/*.md` or `.agents/skills/**` contains unresolved `{baseDir}` tokens, control/bidi Unicode, or non-ASCII homoglyph skill IDs.
- Verify every `.md` file in `.opencode/agents/` is installed by [install-config.mjs](../../scripts/install-config.mjs#L63-L66) (prevents silently skipping a future 3rd agent).
- Report (warn, don't fail) adapters declaring >6 total children (`itp-review`: 8, `itp-implement`: 9) to keep runtime load pressure visible.
- Add negative unit tests for `fetch-skill.mjs`, `repin.mjs` exit codes, and `install.sh` explicit `$sha`.

### P1.2 Environment `doctor` & safe `uninstall` (closing gap vs. ECC / `ECC-I2P-COMPETITIVE-ANALYSIS.md` §2.1.C & §4.6)
- Add `bash install.sh --doctor [TARGET]`: re-hashes all installed global and local skills against `skills.lock.json` and `.itp/install.json`, detects **global vs. repo-local duplicate name collisions**, checks `.opencode/agents/` and prerequisite tools (`node >= 20`, `gh`, `python3`), and reports drift clearly.
- Add `bash install.sh --uninstall [TARGET]`: cleanly removes only unchanged, `.itp/install.json`-owned files/skills and the `<!-- idea-to-production:begin/end -->` block in `AGENTS.md`, refusing to clobber user edits.

### P1.3 Minimal enforcement harness MVP + optional host hook shims (graduating [CUSTOM-HARNESS.md](CUSTOM-HARNESS.md))
Start small and file-based (no server/daemon, stdlib Node 20+):
1. **Run-scoped ledger validator & completion gate** (`scripts/itp-gate.mjs`):
   - Bind `.itp/run.md`, `docs/work/review.md`, and `docs/work/verification.md` to a `run_id` + `fixed_point` + `head_sha` so stale artifacts from an earlier task cannot pass a later gate.
   - Validate `.itp/run.md` schema, monotonic phase transitions, and `loaded_skills` count (≤6 per adapter invocation).
   - Refuse `next_phase: complete` unless `docs/work/verification.md` matches the current `run_id`/`head_sha` and records a passing check run.
2. **Thin optional host hook shims** (closing prose-only gap vs. ECC / `obra/superpowers`):
   - Ship optional opt-in hook configs (e.g., Claude Code `PreToolUse` / `Stop` calling `node scripts/itp-gate.mjs`) so `itp-gate.mjs` executes mechanically on hosts with hook runtimes — without duplicating adapter prose per runtime or ECC-style prefix auto-approval.
3. **Workspace lease lock** (`.itp/lock.json`):
   - Atomic `wx` file creation with `{pid, session, branch, startedAt, expiresAt}` to prevent concurrent sessions mutating the same working tree; stale-lock recovery only after expiry/dead PID.
4. **Append-only audit log** (`.itp/audit.jsonl`):
   - Record high-risk actions (PR create/comment/merge, branch rebase/rewrite, release dispatch, `--refresh-upstream`) with timestamp, actor, action, target, and command exit status (never secrets).
5. **Execution sandbox contract** (optional follow-on):
   - Document and test a container/bwrap profile meeting `agent-owasp-compliance` ASI05 (separate process, non-root, no network by default, read-only repo / scratch dir, CPU/mem/wall-clock limits, discarded per run) for running untrusted skill scripts or evaluation harnesses.

## P2 — Runtime Verification, Discovery Health & Release Operations

| # | Area | Action | Done when |
|---|---|---|---|
| P2.1 | **Multi-host live validation matrix** | Run `v4.2.0` golden (`small`, `standard`, `greenfield`) + the 5 PR #28 specialists (`security-best-practices`, `vercel-composition-patterns`, `gh-fix-ci` against a real failing test PR, `playwright-best-practices` with real Playwright, `audit-context-building` dispatching OpenCode `function-analyzer`) in actual **OpenCode** sessions, plus 1 smoke each on **Codex** and **Claude Code**; record under `tests/skills/results/`. | Dated native results cover OpenCode + secondary hosts in [validation.md](../../docs/validation.md). |
| P2.2 | **Cross-OS & upgrade-path CI smoke** | Add `macos-latest` (`shasum -a 256`, BSD `tar`/`mktemp`) alongside `ubuntu-latest` for `bootstrap.sh` / `install.sh` smoke, and test `v4.1.0` → `v4.2.0` upgrades (`global`, `repo`, and scope switches) asserting `AGENTS.md` / `.itp/run.md` user edits survive. | Linux + macOS install and upgrade checks green in CI. |
| P2.3 | **Skill Watch source health** | `discovery:skillsmp` fails continuously with HTTP 403 (`last success never`). Either switch to a supported feed/API or set `"enabled": false` in [skill-watch.json](../../skill-watch.json) with a reason. | All enabled Skill Watch sources succeed cleanly. |
| P2.4 | **Repository governance** | Add `CODEOWNERS` covering `.github/workflows/`, `skills.lock.json`, `dependency.md`, `install.sh`, `bootstrap.sh`, and `.opencode/agents/`. Confirm `master` branch protection requires `CI/checks`, no force-push, and linear/reviewed history. | Governance rules active and documented in [MAINTAINERS.md](../../MAINTAINERS.md). |
| P2.5 | **Rollback drill & pending re-pin** | Document single-skill pin rollback (`repin.mjs --id <skill> --commit <prev>` + `install.sh --refresh-upstream`) in [MAINTAINERS.md](../../MAINTAINERS.md); review and resolve open [PR #31](https://github.com/ishansing/skills-framework/pull/31) (`codebase-design` `7739eaed7f8f` → `31cbe8df0ed5`). | Rollback tested once in an isolated temp home; PR #31 dispositioned. |

## Sequencing

```text
Phase 1: P0 Security & Boundaries (pin gh, exit codes, input checks, attestations, repin diff summary, notices)
  -> Phase 2: P1.1-1.2 Checks & Install UX (baseDir/Unicode, agent list, --doctor, --uninstall)
  -> Phase 3: P1.3 Harness MVP & Hooks (run_id, itp-gate, optional hook shims, lease lock, audit.jsonl)
  -> Phase 4: P2 Multi-Host & Ops (OpenCode/Codex/Claude matrix, macOS CI, skillsmp, CODEOWNERS)
```

## Explicitly Deferred (compared against ECC & Superpowers)
- Distributed multi-host worker orchestration or persistent database server (file-based `.itp/` locks/logs cover single-repo CLI usage; no premature Rust/SQLite rewrite).
- ECC-style background learning daemons that silently alter pinned behavior, prefix-based command auto-approval, or 300+ overlapping skill catalogs.
- Superpowers-style always-on `using-superpowers` hooks hijacking unrelated small tasks (explicit `idea-to-production` invocation + `small`-scale fast path stays).
- Auto-merging upstream skill re-pins (human review + behavioral checks remain mandatory).
