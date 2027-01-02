# Agent work artifacts

For implementation planning, read the relevant file under `plans/`:

- `plans/SKILL-WATCH-PLAN.md`: discovery/monitoring implementation and rollout limits.
- `plans/SKILL-INTEGRATION-PLAN.md`: adoption-preview milestone and later ITP integration.
- `plans/TSTACK-SKILL-WATCH-INTEGRATION.md`: proposed tstack adoption and issue #9
  upgrade sequence; read before selecting or implementing those maintenance slices.
- `plans/CUSTOM-HARNESS.md`: harness design inputs, not an implemented enforcement layer.
- `plans/PRODUCTION-HARDENING-PLAN.md`: phased post-v4.2.0 hardening plan (P0 supply-chain/input boundaries, P1 checks/`--doctor`/`--uninstall`/harness MVP, P2 multi-host validation & ops).
- `plans/UPGRADES.md`: ECC-sourced upgrade backlog and status.
- `plans/INSTALL-PLAN.md`: curl distribution/menu design and rollout status; acceptance
  criteria and approved test seams are in `docs/work/ISSUE-CURL-INSTALL.md`.
- `plans/MARKETING-PLAN.md`: GitHub presentation, proof assets, organic launch sequence
  and adoption metrics; read when planning public-facing content or outreach.

Competitive strategy: `../docs/work/ECC-I2P-COMPETITIVE-ANALYSIS.md` compares ECC and I2P
against pinned source baselines, with core-preserving priorities and a proposed evaluation;
its companion `../docs/work/ECC-COMPETITIVE-RESEARCH.md` holds ECC primary-source evidence.

Task-specific handoffs live under `context/` when recorded; reusable prompts belong under
`prompts/` when actually needed. Create them on first use. Generated adoption previews
default to `previews/` (gitignored), not the approved dependency registry.

Current tstack release scope: five locally verified entries. See the
[integration plan](plans/TSTACK-SKILL-WATCH-INTEGRATION.md) for the shelf and recovery pointers.
Comment hygiene is committed as `c5b1266`, bounded monitoring as `a2fc0ad`; both passed
local verification. Modernization is committed as `26efe98`. File-pr is brought forward
as takeover's delivery dependency and is committed as `a33fe90` after bounded local
verification. Takeover is committed as `c1da159` after bounded local verification.
Publication remains separate.
Marketing follow-ups: `plans/MARKETING-PLAN.md`. Adoption handoff: `context/skill-adoption-preview.md`;
reusable preview request: `prompts/adoption-preview.md`.

Root runtime instructions, normative framework specification, dependency registry, README,
`docs/`, `.agents/skills/`, and behavioral test documentation keep their established roles.
Dated evidence records can mention former root filenames as historical observations.
