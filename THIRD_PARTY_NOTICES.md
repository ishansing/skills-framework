# Third-Party Notices

This repository (`LICENSE`, MIT) pins, redistributes, or adapts third-party Agent Skills
and OpenCode subagents. Each entry retains its upstream license and notices.

- Revisions and content hashes for **Agent Skills** live in `skills.lock.json`.
- `.opencode/agents/*.md` are **not** in `skills.lock.json`; their upstream source commits
  and CC-BY-SA-4.0 attribution/modification notes are recorded below and inline in each file.
- Release tarballs include this file plus per-skill `LICENSE` / `LICENSE.txt` files where
  shipped inside the upstream skill directory; for repositories whose license lives at
  repo root (noted below), this file carries the copyright and license notice in the tarball.

## Vendored / adapted artifacts distributed in this repository

| Artifact | Upstream source & commit | License | Copyright / attribution & modifications |
|---|---|---|---|
| `.agents/skills/verification-before-completion/` | `obra/superpowers@b36e0829c6d0140e93cfef2ca599b1b07d4a7797` (`skills/verification-before-completion`) | MIT | Copyright (c) 2025 Jesse Vincent. Verbatim pinned snapshot; full MIT notice reproduced below. |
| `.agents/skills/web-design-guidelines/` | `vercel-labs/web-interface-guidelines@434b7f91364665f2f733b310ec54809bf8f37937` (`command.md`) | MIT | Copyright (c) 2025 Vercel Labs. Local adapter + pinned snapshot (`LICENSE` retained in dir). |
| `.agents/skills/leaving-pr-comments/` | `t3dotgg/tstack@b4260d887cf22bd26617cdf86847138577d46414` (`skills/leaving-pr-comments`) | MIT | Copyright (c) 2026 Theo Browne. Adapted with authorization/receipt guards (`LICENSE` retained in dir). |
| `.agents/skills/babysit-pr/` | `t3dotgg/tstack@b4260d887cf22bd26617cdf86847138577d46414` (`skills/babysit-pr`) | MIT | Copyright (c) 2026 Theo Browne. Adapted bounded observe-only watch helper (`LICENSE` retained in dir). |
| `.agents/skills/modernize/` | `t3dotgg/tstack@b4260d887cf22bd26617cdf86847138577d46414` (`skills/modernize`) | MIT | Copyright (c) 2026 Theo Browne. Adapted separated-grants workflow (`LICENSE` retained in dir). |
| `.agents/skills/file-pr/` | `t3dotgg/tstack@b4260d887cf22bd26617cdf86847138577d46414` (`skills/file-pr`) | MIT | Copyright (c) 2026 Theo Browne. Adapted explicit publication handoff (`LICENSE` retained in dir). |
| `.agents/skills/takeover/` | `t3dotgg/tstack@7de017b3fc9d50c03cf3ecb98fb71e0ca65a78bd` (`skills/takeover`) | MIT | Copyright (c) 2026 Theo Browne. Adapted inherited-work handoff (`LICENSE` retained in dir). |
| `.opencode/agents/adversarial-modeler.md` | `trailofbits/skills@540111a52a2b76009fb279fed2b8f5d3eaa97adc` (`plugins/differential-review/agents/adversarial-modeler.md`) | CC-BY-SA-4.0 | Trail of Bits, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Modified: converted frontmatter/tools for OpenCode (`mode: subagent`, `edit: false`, `write: false`) and replaced `{baseDir}` refs with installed skill paths. |
| `.opencode/agents/function-analyzer.md` | `trailofbits/skills@ea7c60e6283d97f4cae485b1671b3936dc604fcb` (`plugins/audit-context-building/agents/function-analyzer.md`) | CC-BY-SA-4.0 | Trail of Bits, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Modified: converted frontmatter/tools for OpenCode (`mode: subagent`, `edit: false`, `write: true`) and replaced `{baseDir}` refs with installed skill paths. |

## Upstream repositories pinned in `skills.lock.json`

| Upstream repository | License | Copyright / license location | Pinned skills |
|---|---|---|---|
| `mattpocock/skills` | MIT | Copyright (c) 2026 Matt Pocock (root `LICENSE`, not in skill subdir) | `research`, `grilling`, `domain-modeling`, `codebase-design`, `prototype`, `tdd`, `diagnosing-bugs`, `code-review`, `wizard`, `pr`, `implement-spec`, `retro`, `writing-for-agents` |
| `obra/superpowers` | MIT | Copyright (c) 2025 Jesse Vincent (root `LICENSE`; reproduced below) | `verification-before-completion` (vendored) |
| `anthropics/skills` | Apache-2.0 | `LICENSE.txt` inside each skill directory | `frontend-design`, `webapp-testing` |
| `trailofbits/skills` | CC-BY-SA-4.0 | Trail of Bits (root `LICENSE`, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), not in skill subdir) | `differential-review`, `agentic-actions-auditor`, `audit-context-building` |
| `vercel-labs/agent-skills` | MIT | `license: MIT` in skill frontmatter (no root `LICENSE`) | `vercel-react-best-practices`, `vercel-composition-patterns` |
| `vercel-labs/web-interface-guidelines` | MIT | Copyright (c) 2025 Vercel Labs (`LICENSE` retained in vendored dir) | `web-design-guidelines` (vendored) |
| `github/awesome-copilot` | MIT | Copyright GitHub, Inc. (root `LICENSE`, not in skill subdir) | `poka-yoke`, `postgresql-code-review`, `playwright-generate-test`, `agentic-eval`, `agent-owasp-compliance` |
| `openai/skills` | Apache-2.0 | `LICENSE.txt` inside each skill directory | `security-threat-model`, `security-best-practices`, `gh-fix-ci` |
| `currents-dev/playwright-best-practices-skill` | MIT | Copyright © 2026 Currents Software Inc. (root `LICENSE.md`, not in skill subdir) | `playwright-best-practices` |
| `t3dotgg/tstack` | MIT | Copyright (c) 2026 Theo Browne (`LICENSE` retained in vendored dirs) | `takeover`, `file-pr`, `modernize`, `babysit-pr`, `leaving-pr-comments` (vendored) |

## Full MIT notice for `obra/superpowers` (`verification-before-completion`)

```text
MIT License

Copyright (c) 2025 Jesse Vincent

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Note on MIT permission notice for root-licensed upstream skills

The MIT-licensed skills from `mattpocock/skills`, `vercel-labs/agent-skills`,
`github/awesome-copilot`, and `currents-dev/playwright-best-practices-skill` are governed
by the same standard MIT permission and warranty-disclaimer terms above, with each
repository's copyright line listed in the table.
