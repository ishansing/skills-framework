---
name: itp-implement
description: >-
  Lifecycle adapter for the implementation phase. Use when the idea-to-production root is at
  implement, or when an approved slice/spec must be built test-first. Requires `tdd`; loads
  diagnosis and stack specialists only on their trigger.
compatibility: agent-skills
metadata:
  framework: idea-to-production
  framework-version: "2"
  role: adapter
  phase: implementation
  invocation-class: model
---

# ITP Implement

```yaml
adapter_contract:
  id: itp-implement
  role: lifecycle-adapter
  phase: implementation
  consumes: [slice, acceptance-criteria, relevant-design-context]
  required_children: [tdd]
  conditional_children: [codebase-design, diagnosing-bugs, vercel-react-best-practices, vercel-composition-patterns, frontend-design, webapp-testing, playwright-generate-test, playwright-best-practices]
  produces: [implementation-diff, validation-evidence, unresolved-findings]
  exits: [completed, blocked, needs-human, needs-review]
```

## Inputs

The slice (`docs/work/ISSUE-<n>.md`), its acceptance criteria, and relevant architecture/ADRs.

Validate inputs before acting: the slice file must exist with acceptance criteria; referenced
design context must exist. Otherwise stop with `blocked` (or `needs-human`), naming the
missing input.

## Required child

Load `tdd` and follow its red -> green loop for the slice (refactoring belongs to review per
`tdd`). Do not load a second TDD methodology.

## Conditional children

- `codebase-design` as needed when the interface/seam is in question (reference, not a session).
- `diagnosing-bugs` only when a failure is not understood: require a concrete diagnosis and a
  regression case, then resume `tdd`. Bound this loop (max 2); same failure without new
  evidence -> `needs-human`.
- `vercel-react-best-practices` for React/Next.js work.
- `vercel-composition-patterns` for React component API/composition refactors (compound components,
  boolean prop proliferation, context interfaces, React 19+ patterns).
- `frontend-design` for new UI or visual redesign.
- `webapp-testing` when a browser flow must be exercised; `playwright-generate-test` when a
  durable Playwright test is required; `playwright-best-practices` when debugging flaky Playwright
  tests, refactoring suites (POM/fixtures), or configuring Playwright CI/auth/a11y.

For an in-progress merge/rebase conflict, resolve each side by spec and change intent,
run the relevant checks, and finish the operation. If intent is unclear, return
`needs-human` with the conflicting paths and decision needed; do not use `--abort`
as a resolution. No dedicated conflict skill is required in Matt v1.3.

## Procedure

1. Work one vertical slice at a time. A bootstrap slice may add the test runner and tooling
   first; once a runner exists, the normal red -> green loop applies.
2. Run the project's checks after each cycle (tests, typecheck, lint, build as applicable).
3. Record the exact commands and observed results as evidence.
4. List any unresolved findings explicitly; do not silently widen scope.
5. Make the slice's declared documentation impact part of the deliverable: update the named
   docs with the behavior change, or record a waiver with a reason. Count a docs build or lint
   in the evidence when the project has one.
6. When checkpoints use `slice` granularity, complete exactly one slice per invocation and
   return control to the root after it, only when its tests are green; include `slice: n/m` in
   the result and do not start the next slice until the run resumes. Never pause mid-cycle.

## Output

Return a `skill_result` with summary, artifacts, evidence, unresolved findings, and
`recommended_next: itp-review`.
