# Third-Party Notices

This repository (`LICENSE`, MIT) pins, redistributes, or adapts third-party Agent Skills
and OpenCode subagents. Each entry retains its upstream license and notices; pinned
revisions and content hashes live in `skills.lock.json`.

## Vendored / adapted artifacts distributed in this repository

| Artifact | Upstream source | License | Notes |
|---|---|---|---|
| `.agents/skills/verification-before-completion/` | `obra/superpowers` (`skills/verification-before-completion`) | MIT | Verbatim pinned snapshot. |
| `.agents/skills/web-design-guidelines/` | `vercel-labs/web-interface-guidelines` (`command.md`) | MIT | Local adapter + pinned snapshot (`LICENSE` retained). |
| `.agents/skills/leaving-pr-comments/` | `t3dotgg/tstack` (`skills/leaving-pr-comments`) | MIT | Adapted with authorization/receipt guards (`LICENSE` retained). |
| `.agents/skills/babysit-pr/` | `t3dotgg/tstack` (`skills/babysit-pr`) | MIT | Adapted bounded watch helper (`LICENSE` retained). |
| `.agents/skills/modernize/` | `t3dotgg/tstack` (`skills/modernize`) | MIT | Adapted separated-grants workflow (`LICENSE` retained). |
| `.agents/skills/file-pr/` | `t3dotgg/tstack` (`skills/file-pr`) | MIT | Adapted explicit publication handoff (`LICENSE` retained). |
| `.agents/skills/takeover/` | `t3dotgg/tstack` (`skills/takeover`) | MIT | Adapted inherited-work handoff (`LICENSE` retained). |
| `.opencode/agents/adversarial-modeler.md` | `trailofbits/skills` (`plugins/differential-review/agents/adversarial-modeler.md`) | CC-BY-SA-4.0 | Converted OpenCode subagent adaptation (ShareAlike applies to this derivative). |
| `.opencode/agents/function-analyzer.md` | `trailofbits/skills` (`plugins/audit-context-building/agents/function-analyzer.md`) | CC-BY-SA-4.0 | Converted OpenCode subagent adaptation (ShareAlike applies to this derivative). |

## Upstream repositories pinned in `skills.lock.json`

| Upstream repository | License | Pinned skills |
|---|---|---|
| `mattpocock/skills` | MIT | `research`, `grilling`, `domain-modeling`, `codebase-design`, `prototype`, `tdd`, `diagnosing-bugs`, `code-review`, `wizard`, `pr`, `implement-spec`, `retro`, `writing-for-agents` |
| `obra/superpowers` | MIT | `verification-before-completion` (vendored) |
| `anthropics/skills` | Apache-2.0 (`LICENSE.txt` per skill) | `frontend-design`, `webapp-testing` |
| `trailofbits/skills` | CC-BY-SA-4.0 | `differential-review`, `agentic-actions-auditor`, `audit-context-building` |
| `vercel-labs/agent-skills` | MIT | `vercel-react-best-practices`, `vercel-composition-patterns` |
| `vercel-labs/web-interface-guidelines` | MIT | `web-design-guidelines` (vendored) |
| `github/awesome-copilot` | MIT | `poka-yoke`, `postgresql-code-review`, `playwright-generate-test`, `agentic-eval`, `agent-owasp-compliance` |
| `openai/skills` | Apache-2.0 (`LICENSE.txt` per skill) | `security-threat-model`, `security-best-practices`, `gh-fix-ci` |
| `currents-dev/playwright-best-practices-skill` | MIT (`LICENSE.md`) | `playwright-best-practices` |
| `t3dotgg/tstack` | MIT | `takeover`, `file-pr`, `modernize`, `babysit-pr`, `leaving-pr-comments` (vendored) |
