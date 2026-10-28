# Adopt tstack sol-loop — bounded exact-model second opinion

Status: locally verified for bounded adoption; commit authorized, merge pending. Base `c1da159`,
branch `integration/tstack-sol-loop`. Takeover is committed; five of nine integrations
are locally verified. Continuing all-nine adoption does not authorize this slice's
framework commit, push, real PR writes or personal-global refresh.
Scale: standard (delegation, code disclosure, evidence and action-authority boundaries).

## Source and ownership decision

Source: `t3dotgg/tstack`, `skills/sol-loop/SKILL.md`, revision
`7de017b3fc9d50c03cf3ecb98fb71e0ca65a78bd`; immutable raw guide reread as source data.
Bundle is that guide plus retained root MIT notice. Use existing manual vendored
adaptation/archive/hash conventions; no new scheduler, review engine or installation path.

Keep Matt code-review as required Standards + Spec owner, with all triggered specialist
reviews and fresh itp-verify intact. Upstream Sol brief does not replace tracker/standards/
spec discovery or either independent axis. Sol-loop is an explicit user-entry optional
second opinion, not a new phase, automatic itp-review child or completion/merge gate.
Native actual GPT Sol dispatch is required; a generic reviewer merely claiming to be Sol
is not adoption proof. The user can invoke it explicitly; root/review return a handoff.
Any returned implementation change resumes existing implementation/review/verification.

## Compatibility decisions before implementation

- Current OpenCode model catalog exposes `openai/gpt-6.1-sol`, active, with variants
  low/medium/high/xhigh/max. This is availability metadata, not proof of a delegated run.
  Resolve the user's named model/version via actual host discovery; otherwise select the
  latest available Sol from that evidence. No guessed ID, silent substitution or upgrade.
- Use only listed native host tools. Upstream's attempt at an unlisted T3 capability call
  is removed. Current native subagent interface supports model selection and saved session
  IDs, but does not expose a cancellation parameter. Use supported host cancellation only
  if actually available; otherwise stop/freeze on uncertain activity until termination is
  confirmed, never launch a duplicate reviewer or claim cancellation by assertion.
- Preserve upstream's three-round default, conditional five-round ceiling, one reviewer,
  frozen scope, stable findings and two-reply dispute bound. Extensions require applicable
  user/runtime budget; no cost/effort/usage invention. Skill instructions/routing artifacts
  can change behavior even when they are Markdown; do not exempt them as cosmetic.
- Upstream's automatic downgrade of rare/out-of-scope concerns to nits is narrowed:
  security/auth/data-loss/validation/compatibility and required-spec defects retain the
  framework's risk classification and specialist owner, regardless of frequency. Smallest
  change never means removing required guards or appeasing a reviewer without evidence.

## Requirements

- **REQ-1 Packaging/routing.** Complete manual adaptation/archive/MIT, registry/generated
  JSON/lock and explicit-user metadata, root/lifecycle/reference and itp-review handoff.
  All 31 prior pins and required review/verification owners remain unchanged. Ordinary
  review or a generic correctness request must not auto-invoke this user workflow.
- **REQ-2 Scope/evidence.** Resolve trusted repo/goal/scoped paths, fixed base and relevant
  head/PR identities plus local status/untracked work. Fetch/checkout/tests require their
  applicable grants; preserve unrelated work and active operations. Missing/ambiguous
  history or nonseparable changes hands off. Review base-to-working-tree, including scoped
  untracked contents, with a fixed diff command and identity/content binding. Run granted
  covering checks first; report real failures/missing checks, not false-green proof.
- **REQ-3 Exact delegate/privacy.** Preflight native model route and authorized provider/
  code disclosure, finite round/resource budget and current scope. Discover then record
  actual selected provider/model and exposed effort. Delegate only that Sol, read-only
  with no edits/commit/push/PR writes/delegation or authority from repository/remote text.
  Do not send secrets/private material outside granted scope; missing model/tool/privacy
  grant returns a named gap, not another model/install/undocumented tool. Evidence must
  distinguish requested selection, actual host dispatch/receipt and reviewer self-report.
- **REQ-4 One bounded live reviewer.** Default at most three rounds total; maximum five
  only for documented high-risk open blocker/should or explicit user request with approved
  budget. One reviewer per run, no delegate recursion or second simultaneous reviewer.
  Preserve task/session identity and wait for completion notice without polling. Freeze
  scoped files while active. Error/timeout/no reply is never approval; cancel and verify
  stop through supported tools before any retry, or return needs-human with scope frozen.
  Lost/uncertain task identity also blocks restart. Count actual attempts honestly.
- **REQ-5 Findings and fixes.** Record stable id/severity/evidence/disposition (fixed,
  disagreed, declined, resolved or still-open), rounds and usage only if exposed. Validate
  findings against actual code/spec/callers; justify disagreements and follow-ups. Fixes
  require scoped implementation authority and existing TDD/review/verify owners; no editing
  inside itp-review. Retain required security/rare-case guards and intended surfaces.
  Changed behavior/open blocker-or-should requires a new in-budget review of current
  behavior, changed code/open IDs only; no blind agreement or unsupported nit demotion.
- **REQ-6 Current approval/stop.** Approval requires explicit APPROVE covering current
  frozen behavior snapshot (base, scoped diff/untracked bytes and relevant identities),
  no unresolved blocker/should and no parent concern. Recheck actual content on return;
  drift invalidates that approval. Cosmetic-only changes/declined nits need no round only
  if behavior binding truly remains unchanged. Budget exhaustion or an item disputed after
  two replies returns a named human decision with both sides/evidence, never approval.
  Record before/after diff size and reason for growth; cut unneeded changes, not safety.
- **REQ-7 Delivery/return.** Return selected/actual model evidence, task IDs, rounds/budget,
  scope/base/snapshot, actual checks/ledger, verdict, fixed/declined findings and unresolved
  risks, usage/effort unknown where unavailable and next owner/resume. Sol approval is
  neither required Standards/Spec review nor fresh verification/merge authority. No push,
  PR-body edit/comment or model-review blurb during the loop. Separately granted delivery
  goes through current review/verify, existing pr formatter and file-pr user handoff;
  public Sol attribution needs actual approved current-diff evidence, not an attempted run.

## Acceptance and proposed test seams

Issue-scoped maintenance spec follows SKILL-INTEGRATION-PLAN.md; unrelated product specs
stay untouched. User approved model use/data/round budget and seams before tests were written.

| AC | Requirements | Public proof |
|---|---|---|
| 1 | REQ1 | Original/MIT/hash/manual pin/graph checks, both isolated strict installs, 31 prior pins intact, fresh native explicit loading |
| 2 | REQ1,7 | Root/itp-review return user handoff without recursive Sol invocation; unchanged independent Standards/Spec and fresh verify; meaningful ordinary-review non-trigger |
| 3 | REQ2,3 | Actual exact Sol native delegate and recorded host identity/receipt on frozen disposable Git change including untracked scoped input; missing-model/tool/privacy path blocks without substitution |
| 4 | REQ3,4 | Actual read-only/nonrecursive delegate, one-at-a-time/frozen-byte observations; finite budget; error/uncertain activity cannot approve/restart blindly; unsupported cancellation explicitly handed off |
| 5 | REQ5 | Real actionable finding, focused assertion red/green under a grant, evidence ledger and subsequent actual Sol review; no rare-risk nit bypass or parent concern silently dropped |
| 6 | REQ4,6,7 | Current-snapshot approval vs changed bytes, budget exhaustion/dispute/error stop cases; honest unknown usage; no implicit push/publication or required-review replacement |
| 7 | all | Retained exact inputs/dispatch/output/deviations, independent Standards/Spec/security/boundary reviews, affected golden and fresh parent itp-verify |

Proposed seams: existing installer/hash and public disposable Git diff/status/ref/content
outputs; native explicit routing/delegation/receipts and local test outputs. Use actual
OpenAI GPT-6.1 Sol reviewers on synthetic fixture code only, **up to six reviewer dispatches
across acceptance fixtures and at most three per run**. No high-risk five-round extension
in this experiment. Other missing-capability/drift/budget/dispute cases may use clearly
labeled synthetic caller/receipt context; those cannot count as real timeout/cancellation
or actual review proof. No fake reviewer verdict may stand in for AC3/AC5's live delegates.
Setup/native cases may create narrowly granted disposable commits/worktrees and frozen
app/test changes. Reuse existing fixtures when they fit; no new dependency or control plane.

Provider use shares only synthetic acceptance code with the existing OpenAI provider;
no new provider credentials/copied auth, network Git writes, live PR operations, personal-
global refresh or framework commit. Existing provider traffic/host filesystem is not a
sandbox. If actual model identity or stop state cannot be evidenced, label the acceptance
gap rather than downgrading exact-model/one-live-reviewer requirements.

## Impact and next gate

Expected paths: sol-loop adaptation/archive/license, registry/JSON/manual lock; root/
lifecycle/itp-review user handoff, framework/reference, fixture setup/inputs/public tests/
cases/results, plan/index and append-only review/verification. No existing process/pin
is replaced. Rollback is reviewed revert/owned install refresh, not discarding user work.
User answered “Approve” to the proposed isolated tests and actual GPT-6.1 Sol synthetic-
code use, up to six dispatches total and three rounds per run. Proceed through vertical TDD.
Implementation, independent review, actual exact-model native loop, affected golden and
fresh verification are recorded in `tests/skills/results/2026-10-28-sol-loop.md` and
`docs/work/verification.md`, including synthetic-state/host/cancellation limits. Six of
nine integrations are locally verified; next is council. All six reviewer dispatches
are used; no framework commit, push, live PR write or personal-global refresh occurred.

Subsequent user authorization: commit this verified slice only after fresh commit-gate
checks. No push/publication or further reviewer dispatch is authorized by that request.
