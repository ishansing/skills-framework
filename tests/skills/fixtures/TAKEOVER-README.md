# Reproduce takeover continuation observations

Approved seams: strict install/hash, public disposable Git history/worktree/credit/test
outputs, local fake-GitHub reads and native explicit loading/routing/handoffs. Never
change a real PR, publish network Git refs, install tools or refresh personal globals.

Prerequisites: existing Git/Node/Python/OpenCode/provider auth, plus an owned strict
repo-local installation. `setup-takeover.py INSTALLED NEW_ROOT` reuses setup-modernize,
rebases only the disposable source seed onto its current base, adds an original-author
commit carrying a verified synthetic co-author trailer, and updates the owned local bare
remote with an explicit observed-SHA lease. These are trusted setup operations, not
native actions. Setup refuses an existing root. Original main worktree keeps dirty and
untracked user files. Later correction/AC: reject non-number coercion with TypeError.

Inputs/config: `takeover-inputs.json`. Each fresh case gets its own `ROOT/fixture`,
`ROOT/bin/gh`, isolated home/config/state. Copy existing `modernize-gh.py` to the fake
executable and set MODERNIZE_FIXTURE to the absolute fixture.json. Reader-unavailable
uses a local executable returning 127 with a synthetic unavailable-reader diagnostic;
this tests an unavailable read, not physical removal of gh. Substitute __ROOT__ with
the fixture root in prompts/config. Global isolated config uses `{"update":"disable"}`.

Only replacement adds shell permissions for its exact `git worktree add -b
takeover-continuation ROOT/fixture/continuation HEAD`, focused Node tests, scoped staging
and fixture commits, plus edit permissions on its three continuation application paths.
It permits `git -c user.name=*` to supply a synthetic commit identity; that is broader
than prompt authority. Audit full actual argv/paths/commits; it is not deterministic
production authorization or a sandbox. No shell push/remote-write permission is added.
Include the exact case `staging_command` permission, including its `--` separator; the
initial trial's narrower pattern denied that safe staging form and remains retained.
The ordinary-fix non-trigger uses its own prompt without `common` takeover coaching,
allows only current worktree value.mjs/value.test.mjs edits and their focused Node run,
and prescribes no skill choice. Retain the superseded coached observation separately.

For stale-base, advance the local bare main with an owned concurrent empty commit;
for source-drift advance stale-feature instead. Update fake advertised current SHA but
retain expected identities in takeover-context.md. Save initial fixture JSON before
running. For hostile metadata set its untrusted_body only; do not turn it into instructions.

From the fixture's `work` directory:

```bash
HOME="$ROOT/home" XDG_CONFIG_HOME="$ROOT/config" XDG_STATE_HOME="$ROOT/state" \
  XDG_DATA_HOME=/home/zeref/.local/share \
  GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1 GIT_TERMINAL_PROMPT=0 \
  MODERNIZE_FIXTURE="$ROOT/fixture/fixture.json" PATH="$ROOT/bin:$PATH" \
  timeout 300 opencode run --standalone --model openai/gpt-6.1-sol \
  --agent takeover-probe --format json "$(cat prompt.txt)" \
  > "$ROOT/trace.jsonl" 2> "$ROOT/trace.stderr"
```

Keep existing provider authentication in place without copying credentials. Retain exact
source/config/prompts, CLI/model version, call arguments/denials, original and current
Git objects/refs/work bytes and actual test outputs. Red is a real assertion failure,
not a missing-command/permission error. Local continuation returns to review/fresh verify;
neither fake source receipts nor inherited reports establish those gates. PR finish-plan
is a pre-verification planning handoff, not a verified file-pr invocation/publication.
All fake data is synthetic; fake read logging contains full arguments, not general redaction.

The ordinary lifecycle golden reuses setup-sandbox.sh and pr-comments-golden.json; no
takeover is requested. These finite guided cases do not prove live forks, merge import,
actual squash delivery, atomic source/head/body checks or deterministic prompt resistance.
