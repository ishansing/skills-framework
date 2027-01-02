# Maintaining Idea-to-Production

For contributing a change, start with [CONTRIBUTING.md](CONTRIBUTING.md).
This guide covers maintaining the repository; it does not grant merge, publication,
credential, or deployment authority.

## Triage and scope

- Ask for the framework version, runtime/model, selected skill, expected outcome and
  a redacted reproduction. Separate installation/discovery failures from model behavior.
- Check [active plans](agent-work/INDEX.md) before starting overlapping work.
  For issue operations and labels, use [tracker guidance](docs/agents/issue-tracker.md)
  and [triage roles](docs/agents/triage-labels.md).
- Agree on scope and testable acceptance criteria before substantial implementation.
  Shelved proposals are historical context, not an active implementation queue.
- Keep credentials, private project code and personal information out of public issues,
  fixtures, screenshots and logs. Do not request secrets to reproduce a failure.

## Review and merge

1. Inspect the actual diff against the current target branch, including bundled files,
   generated data and documentation. Preserve unrelated contributor work and credit.
2. Require the checks in [CONTRIBUTING.md](CONTRIBUTING.md#local-checks) and passing CI.
   CI also covers workflow lint and isolated source/release-bundle installations.
3. For lifecycle changes or upstream re-pins, require affected behavioral cases and a
   golden run. Record the runtime/model, revision, prompts, outcomes and limitations;
   a static contract pass is not behavioral proof.
4. Resolve blocking findings and confirm the PR describes its documentation impact,
   evidence and remaining risks. Changed behavior needs fresh relevant review and checks.
5. Merge only with the required repository approvals and checks. A green CI result,
   an agent review or an observation helper is not independent permission to merge.

## Skills and dependency updates

`dependency.md` is the approved inventory; `skills.lock.json` pins source revisions and
content. Generate `dependency.json` with `node scripts/generate-dependency-json.mjs`
after registry edits.

Use the [adoption plan](agent-work/plans/SKILL-INTEGRATION-PLAN.md) and
[maintenance reference](docs/reference.md#updating-the-framework) for proposals and
re-pins. Review ownership, invocation class, triggers, dependency closure, licenses and
the complete installed bytes. Preserve upstream notices. Discovery or a Skill Watch
report does not approve adoption; retain the existing pin when validation is incomplete.

Test installation changes in disposable projects and isolated homes, not personal
installed skills. Removing a skill from future bundles does not uninstall existing
copies; do not delete modified or unowned installations.

## Release

The [Release workflow](.github/workflows/release.yml) is a publishing operation,
not a preview. Dispatch it only with release authority and reviewed changes on `master`.

Before dispatch:

- Choose an unused `X.Y.Z` version and review the intended release scope.
- Confirm CI and any required behavioral evidence apply to that scope.
- Inspect the workflow currently on the dispatch ref; changes to release automation
  need their own review.

The current workflow creates or updates a release PR from `master`, changes `VERSION`,
waits for checks and attempts a squash merge. It then builds installation assets from
the merged commit, verifies checksums and both installation scopes, tags that commit
and publishes the GitHub release. Dispatch therefore authorizes more than PR creation.

Afterward, check the workflow result, merged commit, tag and published assets. A merge
can succeed before a later build or publication step fails; reconcile those receipts
before retrying. Do not bypass failed verification or manually publish unverified assets.

## Governance

`.github/CODEOWNERS` covers `.github/workflows/`, `skills.lock.json`, `dependency.md`,
`dependency.json`, `install.sh`, `bootstrap.sh`, `scripts/`, and `.opencode/agents/`.
`master` branch protection currently requires the `checks` status check (`strict: true`)
and blocks force pushes and branch deletions (`allow_force_pushes: false`,
`allow_deletions: false`). `macos-smoke` is advisory until added to required checks.
Admin enforcement, linear history, and required PR reviews can be enabled in GitHub
repository settings when multiple maintainers are active.

## Rollback and handoff

Use a reviewed revert for repository changes (including the 5 `updateMode: "manual"`
vendored skills, which `repin.mjs` refuses) and re-run the affected checks. To roll back
a single upstream skill pin to a previous reviewed commit:

```sh
node scripts/repin.mjs --id <skill> --commit <prev-40-sha> --dry-run
node scripts/repin.mjs --id <skill> --commit <prev-40-sha>
node tests/skills/check-contracts.mjs && npm test
```

Note: `--dry-run` still populates the local fetch cache and omits the security diff unless
`--security-report <path>` is passed; `repin.mjs` refuses `installed-local` and
`updateMode: "manual"` entries. Open a reviewed PR with the rollback diff; after merge,
consumers materialize the reverted pin explicitly with `bash install.sh --refresh-upstream`
(defaults to `$PWD` and `--skills-scope global` and refreshes every mismatched upstream
skill; repo-scoped projects must pass `bash install.sh [TARGET] --skills-scope repo --refresh-upstream`).
Test in an isolated `HOME` first.
Preserve published version history; a correction normally needs a new version rather than
moving a published tag. Consumer refreshes require separate authorization and ownership
checks—reverting the repository does not update existing installations.

Record unresolved findings, exact revisions, evidence locations and the next owner.
Keep release, installation and behavioral outcomes distinct. See
[validation and support scope](docs/validation.md) before making compatibility claims.
