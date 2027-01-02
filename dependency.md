# Idea-to-Production - Dependency Map

Framework `idea-to-production@2`, spec `SKILL-FRAMEWORK.md`.
Adapter contracts (`consumes` / `required_children` / `conditional_children` / `produces` /
`exits`) live in each adapter's `SKILL.md`. This file is the authoritative registry of
upstream skills, their invocation classes, and installation status; adapters and
`tests/skills/check-contracts.mjs` read it.

## Capability map

| Capability | Approved skill(s) |
|---|---|
| provenance-backed research | `research` |
| ambiguity discovery | `grilling` |
| domain modeling | `domain-modeling` |
| module / interface design | `codebase-design` |
| feasibility experiment | `prototype` |
| test-driven implementation | `tdd`, `diagnosing-bugs` |
| agent-readable specs | `writing-for-agents` |
| human-performed operations | `wizard` |
| standards + spec review | `code-review` |
| security differential review | `differential-review` |
| language/framework security review | `security-best-practices` |
| pre-audit context building | `audit-context-building` |
| threat modeling | `security-threat-model` |
| database review | `postgresql-code-review` |
| UI guidance and review | `frontend-design`, `web-design-guidelines` |
| browser/end-to-end verification | `webapp-testing`, `playwright-generate-test`, `playwright-best-practices` |
| React composition patterns | `vercel-composition-patterns` |
| GitHub Actions CI diagnosis | `gh-fix-ci` |
| consequence proofing | `poka-yoke` |
| agent behavior evaluation | `agentic-eval` |
| agent trust-boundary review | `agent-owasp-compliance`, `agentic-actions-auditor` |
| completion evidence | `verification-before-completion` |
| authorized PR-body close-out | `pr` |
| authorized PR publication (user handoff) | `file-pr` |
| inherited work continuation (user handoff) | `takeover` |
| authorized PR-comment hygiene | `leaving-pr-comments` |
| bounded PR observation | `babysit-pr` |
| stale PR reassessment | `modernize` |
| whole-spec parallel implementation (user handoff) | `implement-spec` |
| session retrospective (user entry) | `retro` |

## Upstream inventory

| Skill ID | Source | Invocation class | Status | Used by |
|---|---|---|---|---|
| research | mattpocock/skills | model | installed-global | itp-research |
| grilling | mattpocock/skills | model | installed-global | itp-align, itp-architecture |
| domain-modeling | mattpocock/skills | model | installed-global | itp-align, itp-spec, itp-architecture |
| codebase-design | mattpocock/skills | model | installed-global | itp-spec, itp-architecture, itp-slice, itp-implement |
| prototype | mattpocock/skills | model | installed-global | itp-spec |
| tdd | mattpocock/skills | model | installed-global | itp-implement |
| diagnosing-bugs | mattpocock/skills | model | installed-global | itp-implement, itp-incident |
| code-review | mattpocock/skills | model | installed-global | itp-review |
| wizard | mattpocock/skills | model | installed-global | itp-incident |
| writing-for-agents | mattpocock/skills | model | installed-global | itp-spec |
| pr | mattpocock/skills | model | installed-global | itp-verify (authorized close-out only) |
| implement-spec | mattpocock/skills | user | installed-global | user handoff only |
| retro | mattpocock/skills | user | installed-global | user entry only |
| verification-before-completion | obra/superpowers | model | vendored-pinned | itp-verify |
| frontend-design | anthropics/skills | model | installed-global | itp-implement |
| differential-review | trailofbits/skills | model | installed-global | itp-review, itp-incident |
| postgresql-code-review | github/awesome-copilot | model | installed-global | itp-review |
| vercel-react-best-practices | vercel-labs/agent-skills | model | installed-global | itp-implement |
| webapp-testing | anthropics/skills | model | installed-global | itp-implement |
| playwright-generate-test | github/awesome-copilot | model | installed-global | itp-implement |
| web-design-guidelines | vercel-labs/web-interface-guidelines (pinned local adapter) | model | vendored-pinned | itp-review |
| poka-yoke | github/awesome-copilot | model | installed-global | itp-architecture, itp-slice |
| agentic-eval | github/awesome-copilot | model | installed-global | itp-review |
| agent-owasp-compliance | github/awesome-copilot | model | installed-global | itp-review |
| agentic-actions-auditor | trailofbits/skills | model | installed-global | itp-review, itp-incident |
| security-threat-model | openai/skills | model | installed-global | itp-architecture |
| security-best-practices | openai/skills | model | installed-global | itp-review |
| gh-fix-ci | openai/skills | model | installed-global | itp-incident |
| vercel-composition-patterns | vercel-labs/agent-skills | model | installed-global | itp-implement |
| playwright-best-practices | currents-dev/playwright-best-practices-skill | model | installed-global | itp-implement |
| audit-context-building | trailofbits/skills | model | installed-global | itp-architecture |
| leaving-pr-comments | t3dotgg/tstack (pinned local adaptation) | model | vendored-pinned | itp-verify |
| babysit-pr | t3dotgg/tstack (pinned local adaptation) | model | vendored-pinned | itp-verify |
| modernize | t3dotgg/tstack (pinned local adaptation) | user | vendored-pinned | user handoff only |
| file-pr | t3dotgg/tstack (pinned local adaptation) | user | vendored-pinned | user handoff only |
| takeover | t3dotgg/tstack (pinned local adaptation) | user | vendored-pinned | user handoff only |

Status values: `installed-global` (discovered from a global skill source), `installed-local`
(installed into the project's own `.agents/skills/`; self-contained, location verified by
the contract checker), `vendored-pinned`
(snapshot committed under `.agents/skills/` and locked), `installed-unpinned` (usable, but
must be pinned before Phase 5 validation; curation debt), `not-installed`.

## Conditional specialist triggers

| Skill | Load when |
|---|---|
| differential-review | medium/high-risk or security-sensitive diff; security regression; do not trigger for low-risk diffs (typos, formatting, message text) with no security surface |
| postgresql-code-review | PostgreSQL schema, query, or migration behavior changed |
| vercel-react-best-practices | React/Next.js code is written or reviewed |
| frontend-design | new UI or visual redesign |
| webapp-testing | a browser-based flow must be exercised |
| playwright-generate-test | a durable Playwright test is required |
| web-design-guidelines | UI review against the pinned Web Interface Guidelines |
| poka-yoke | high-consequence design where a mistake is costly; do not trigger for reversible, low-stakes choices |
| agentic-eval | agent/harness behavior changed; not for trust-boundary changes (that's agent-owasp-compliance) |
| agent-owasp-compliance | agent/tool/prompt trust boundary changed |
| agentic-actions-auditor | AI GitHub Actions workflow changed |
| security-threat-model | architecture touches auth, credentials, PII, trust boundaries, or external exposure; not for general summaries, code review, or non-security design |
| security-best-practices | explicit security best-practice guidance/review on Python, JS/TS, or Go code; not for general code review, debugging, or non-security tasks |
| gh-fix-ci | failing GitHub Actions PR checks needing `gh` log inspection and an approval-gated fix plan; external CI providers out of scope |
| vercel-composition-patterns | refactoring or designing React component APIs (compound components, boolean prop proliferation, context interfaces, React 19+ patterns); not for non-React code or perf-only tuning |
| playwright-best-practices | debugging flaky Playwright tests, POM/fixture refactors, or Playwright CI/auth/a11y setup; not for generating a single test (`playwright-generate-test`) or ad-hoc checks (`webapp-testing`) |
| audit-context-building | starting an audit, threat model, or architecture review on unfamiliar, dense, or security-critical code before vulnerability hunting; not for familiar code or bug triage |
| pr | after verification passes, when a PR body is requested or an explicitly authorized delivery workflow requires one; never create or publish a PR without authorization |
| leaving-pr-comments | after verification passes, explicitly authorized PR-comment/review-reply delivery; not PR descriptions, commit messages, draft-only work or explicitly verbatim unattributed text; formatting/verification never grants posting or resolution authority |
| babysit-pr | after verification passes, explicitly requested bounded PR observation with target, full head/base and finite budget; not automatic fixes, comments, resolution, rebase, push or merge; monitoring and verification outcomes stay separate |

Trigger rows state positive conditions; when ambiguous, do not load - record as
considered-not-triggered.

## User-entry skills (never load recursively)

`grill-with-docs`, `grill-me`, `to-spec`, `to-tickets`, `implement`, `triage`,
`improve-codebase-architecture`, `setup-matt-pocock-skills`, `ask-matt`, `wayfinder`,
`handoff`, `teach`, `to-questionnaire`, `wait-what`, `implement-spec`, `retro`, `modernize`, `file-pr`, `takeover`.

The `implement-spec` workflow is an optional parallel alternative for an approved spec with a ticket
dependency graph. Return a user handoff, not a child invocation. Its integration branch
must return through `itp-review` and fresh `itp-verify` before framework completion.
`retro` is optional post-session work on the agent environment, not a completion gate.
`modernize` is an explicit stale-PR assessment/rebase user entry, never an adapter child
or automatic behind-branch response. Establish separate local-rewrite/test/publication
grants, preserve work and original intent, and return changed work through review/fresh
verification. See the lifecycle user-handoff reference; assessment never grants merging.
`file-pr` consumes current verification, the prepared `pr` body and a scoped publication
grant as an explicit user entry. It does not replace the formatter or become an adapter
child; body-only requests never grant creation/update. Publication/verification and later
comments/monitoring have separate outcomes. See the lifecycle publication handoff.
`takeover` is explicit inherited-work continuation, not an automatic child or new phase.
It reconciles source/current work and credit, then returns to existing implementation/
review/verification and modernize/file-pr user handoffs. Delivery and bounded observation
remain separately granted outcomes; an inherited report or PR receipt is not completion.

If a user-entry workflow is preferable, return `needs-human` with
`recommended_user_skill`, a reason, and `resume_with` (artifact or next step).

## Global rules

- No runtime skill installation, upgrade, search, or silent substitution (spec §2.5).
  A missing required child stops the phase with `needs-human`.
- A triggered conditional child that is `not-installed`: record the trigger as a finding and
  return `needs-human` with an install recommendation. Do not improvise the missing review.
- One primary process skill per capability; approve a fallback only when the primary is
  unavailable, and say which was used.
- Recursion bounds: framework depth 5, same skill repeated 2 times max, at most 6 children
  loaded per adapter invocation (declared conditional triggers may exceed 6; load only what
  the trigger requires). The same failure without new evidence stops recursion.
- Specialists apply only on their trigger; see the table above.
- `verification-before-completion` is vendored at `.agents/skills/verification-before-completion/`
  from `obra/superpowers@b36e0829c6d0140e93cfef2ca599b1b07d4a7797` (MIT).
- Upstream content is pinned in `skills.lock.json` (repo, commit, content hash); that file is
  the only place pinned commits are recorded. The monthly `upstream-check` workflow keeps it
  current; see README, "Updating the framework".
- Runtime adaptations (deliberate deviations from verbatim upstream):
  - `differential-review` delegates high-risk analysis to the
    `differential-review:adversarial-modeler` subagent. An OpenCode subagent
    `adversarial-modeler` is vendored at `.opencode/agents/adversarial-modeler.md`
    (converted from `plugins/differential-review/agents/adversarial-modeler.md`,
    Trail of Bits, CC-BY-SA-4.0) and
    installed per repo by `install.sh`. If no such subagent is available at runtime, stop
    with `needs-human`; do not improvise the adversarial phase.
  - `audit-context-building` dispatches `audit-context-building:function-analyzer` for
    function-level invariant/assumption dossiers. An OpenCode subagent `function-analyzer`
    is vendored at `.opencode/agents/function-analyzer.md` (converted from
    `plugins/audit-context-building/agents/function-analyzer.md`, Trail of Bits, CC-BY-SA-4.0)
    and installed per repo
    by `install.sh`. If no such subagent is available at runtime, stop with `needs-human`;
    do not improvise the analysis subagent.
  - `web-design-guidelines` is a local pinned adapter (`.agents/skills/web-design-guidelines/`)
    over the vendored `command.md` snapshot; never fetch upstream `main`.
  - `leaving-pr-comments` is a vendored local adaptation over unchanged `upstream.md`
    and UI metadata, with the upstream MIT notice retained. It adds authorization,
    untrusted-input, receipt and delivery-status guards. `updateMode: manual` refuses
    explicit repin and is skipped by bulk repin; compare upstream deliberately and update the adapted bundle/hash
    together. The source path/revision tracks upstream, the hash covers installed bytes.
  - `babysit-pr` is likewise a manual vendored adaptation: its original guide/helper and
    MIT notice are archival, while the adapted helper enforces a finite observe-only watch,
    context binding and private local state. No ready/green or automatic-action authority.
  - `modernize` is a manual vendored user-entry adaptation with original guide/UI metadata
    and MIT notice retained. It separates assessment, local rewrite and remote-update
    grants and keeps the existing review/verification/publication ownership boundaries.
  - `file-pr` is a manual vendored user-entry publication adaptation, with original guide
    and MIT notice retained. Existing `pr` owns body formatting; create/update, draft state,
    fallback authority, target receipt and follow-up grants are explicit delivery concerns.
- Do not let a running skill modify `skills.lock.json` or this file.
