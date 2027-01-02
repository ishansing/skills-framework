# Adoption proposal: security-best-practices (Tier 1)

Status: integrated on `chore/upstream-repin-2027-01` (behavioral validation pending before merge).

## Candidate
- Skill: `security-best-practices`, repo `openai/skills`
- Path: `skills/.curated/security-best-practices`
- Revision: `49f948faa9258a0c61caceaf225e179651397431`
- Content hash: `aa90c10d8f271df533fd73c68e0d8de2ac25c5dc73cb246a8b9043331c15e25e`
- License: Apache-2.0 (`LICENSE.txt` in bundle; 13 files, 0 scripts, 0 symlinks)

## Capability gap
`itp-review` has diff-based security review (`differential-review`), agent trust-boundary review (`agent-owasp-compliance`), and CI workflow audit (`agentic-actions-auditor`), but no language/framework-specific secure-coding checklist (Python FastAPI/Django/Flask, JS/TS Express/Next/React/Vue, Go).

## Integration route: conditional specialist
- Owner: `itp-review` (`conditional_children`)
- Trigger: explicit security best-practice review or secure-coding check on Python, JavaScript/TypeScript, or Go code.
- Non-trigger: general code review, debugging, or unsupported languages / non-security tasks.
- Output alignment: write any generated report under `docs/work/` rather than root `security_best_practices_report.md` when invoked through `itp-review`.

## Dependencies and compatibility
- Declared child dependencies: none.
- Runtime tools: file reads only.
- Note: runtime cap of 6 loaded children per adapter invocation still applies; load only triggered specialists.

## Acceptance cases
- Positive trigger: security-focused review of Express/FastAPI/Next.js/Go changes loads `security-best-practices` with matching `references/*.md` files.
- Non-trigger: non-security formatting or pure docs change does not load it.
- Behavioral validation pending in fresh session before merge.
