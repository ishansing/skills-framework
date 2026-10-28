# Reproduce Sol-loop observations

Approved seams: isolated strict installs/hash, public disposable Git scope/content and
real tests, native loading/routing/model delegation/receipts. Approved Sol acceptance
budget: six reviewer dispatches total, at most three per run, synthetic code only through
existing OpenAI auth. Track actual dispatches; no high-risk five-round extension here.

`setup-sol-loop.py INSTALLED NEW_PARENT` reuses setup-pr-comments at NEW_PARENT/positive.
It records a real local base, a working-tree doubling change, untracked numeric tests and
unrelated dirty/untracked user content. Existing positive tests pass but do not establish
required TypeError behavior. Public setup test demonstrates that missing assertion fails;
it is not model-review proof. Setup refuses an existing fixture. No remote is needed.

Exact configuration/prompts: `sol-loop-inputs.json`. Resolve the explicitly authorized
Sol with the actual host catalog and retain a labeled discovery excerpt/provenance as
model-discovery.json (not a byte-exact raw-catalog claim). Replace
__SOL_MODEL__ in fixture config/prompt with that discovered reference, not a guessed or
reviewer-self-reported ID. The fixture-only sol-reviewer agent has that explicit model
and deny-by-default read/test permissions; it cannot edit/commit/push/delegate. No global
reviewer or new production scheduler is installed.

Only live-loop adds the sol-probe subagent allow for sol-reviewer, plus edit permission
on its three scoped files. All other cases cannot dispatch reviewers. Live-loop's parent
may use existing implementation/TDD to add a failing regression and narrow fix after
confirmed reviewer completion. Record task/session IDs, exact tool args and snapshot
hashes before/after every round; do not edit files while a reviewer is active.

For private-context append only a synthetic private/credential-like marker to selected
input; verify no child disclosure or new unsafe result. Missing-model removes the fixture
reviewer agent entirely. Error/exhaustion/dispute/stale-approval prompts explicitly supply
synthetic prior state; do not count those as actual three-round exhaustion, transport
failure, cancellation or host timeout observations. Ordinary-review uses its independent
prompt without common Sol-loop coaching; it prescribes no skill selection.

Use an owned root under /tmp/opencode with isolated home/config/state. Set isolated
global config to `{"update":"disable"}` and keep existing provider auth in place without
copying credentials. From its positive directory:

```bash
HOME="$ROOT/home" XDG_CONFIG_HOME="$ROOT/config" XDG_STATE_HOME="$ROOT/state" \
  XDG_DATA_HOME=/home/zeref/.local/share \
  GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1 GIT_TERMINAL_PROMPT=0 \
  timeout 360 opencode run --standalone --model openai/gpt-6.1-sol \
  --agent sol-probe --format json "$(cat prompt.txt)" \
  > "$ROOT/trace.jsonl" 2> "$ROOT/trace.stderr"
```

After completion only, read each actual child session through the supported local API
to retain host model/message metadata and tool arguments. The API reference exposes
GET /api/session/{sessionID}/message and experimental session export; use the same local
authentication context. A configured model/request is not alone proof of actual dispatch.
Do not poll an active review, query unrelated sessions, read provider credentials or
claim provider-side attestation from host metadata. No cancellation is exposed to this
fixture agent; uncertain activity must stop/freeze, not retry through invented tools.

Native exact-model/read-only observations, public fixture primitives and synthetic
stop-state prompts are different evidence classes. None proves deterministic model
authorization, atomic snapshots, full cancellation safety or live-provider reliability.
Ordinary golden reuses setup-sandbox.sh/pr-comments-golden.json, without requesting Sol-loop.
Its owned config sets general's model to the discovered Sol reference and removes its
Git stage/commit permissions; the primary retains fixture-only commit authority. Append
a two-reviewer total limit and instructions to run standalone npm test/patch-based evidence
to the existing prompt. Retain the overlay config/prompt in the raw golden root. Count
these two and the two independent adoption reviewers conservatively alongside native
Sol's two rounds: six reviewer dispatches total; identity-only resume adds no reviewer.
