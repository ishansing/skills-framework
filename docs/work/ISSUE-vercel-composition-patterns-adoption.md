# Adoption proposal: vercel-composition-patterns (Tier 1)

Status: integrated on `chore/upstream-repin-2027-01` (behavioral validation pending before merge).

## Candidate
- Skill: `vercel-composition-patterns`, repo `vercel-labs/agent-skills`
- Path: `skills/composition-patterns` (frontmatter `name: vercel-composition-patterns`)
- Revision: `18e8440f8e9eebe072fe1617bf19af957e942a97`
- Content hash: `83cf190d70f3f52c580c7758bee1b6df0deda4effa8b770174fcbd0bb6290d3c`
- License: MIT (14 files, 0 scripts, 0 symlinks)

## Capability gap
`vercel-react-best-practices` covers React/Next.js performance rules, not component composition architecture (avoiding boolean prop proliferation, compound components, context interfaces, React 19 `ref`/use() patterns).

## Integration route: conditional specialist
- Owner: `itp-implement` (`conditional_children`)
- Trigger: building or refactoring React component APIs, compound components, context providers, or boolean-prop-heavy components (React 19 rules apply only on React 19+).
- Non-trigger: non-React code, pure styling tweaks, or performance-only tuning.

## Dependencies and compatibility
- Declared child dependencies: none.
- Runtime tools: file reads only.
- Note: runtime cap of 6 loaded children per adapter invocation still applies; load only triggered specialists.

## Acceptance cases
- Positive trigger: refactoring a React component with boolean prop modes loads `vercel-composition-patterns`.
- Non-trigger: backend or non-React UI change does not load it.
- Behavioral validation pending in fresh session before merge.
