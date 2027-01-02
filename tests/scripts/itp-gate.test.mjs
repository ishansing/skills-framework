import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { parseRunLedger } from "../../scripts/itp-gate.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const GATE = join(ROOT, "scripts/itp-gate.mjs");

function runGate(args, { input = undefined } = {}) {
  return spawnSync(process.execPath, [GATE, ...args], { encoding: "utf8", input });
}

function makeProject() {
  const dir = mkdtempSync(join(tmpdir(), "itp-gate-"));
  mkdirSync(join(dir, ".itp"), { recursive: true });
  mkdirSync(join(dir, "docs/work"), { recursive: true });
  return dir;
}

const VALID_COMPLETE_LEDGER = `\`\`\`yaml
run:
  goal: "Add invitations"
  run_id: "run-2027-01"
  fixed_point: "origin/master"
  head_sha: "abc1234deadbeef"
  scale: standard
  checkpoints: phase
  next_phase: complete
  completed: [research, align, spec, architecture, slice, implement, review, verify]
  artifacts:
    review: docs/work/review.md
    verification: docs/work/verification.md
  loaded_skills: [research, grilling, tdd, code-review]
  loaded_by_adapter:
    itp-review: [code-review, differential-review]
  open_questions: []
\`\`\`
`;

const VALID_REVIEW = `---
run_id: run-2027-01
fixed_point: origin/master
head_sha: abc1234deadbeef
verdict: approved # reviewed
---
## Review
Clean.
`;

const VALID_VERIFICATION = `---
run_id: run-2027-01
fixed_point: origin/master
head_sha: abc1234deadbeef
verdict: pass
---
## Evidence
- \`npm test\` -> 12 passed, 0 failed
`;

test("parseRunLedger handles seed ledger, amendments, escapes, commas, and rejects duplicate keys/tabs", () => {
  const seed = `# seed\nrun:\n  goal: null\n  checkpoints: phase\n  next_phase: research\n  completed: []\n  artifacts: {}\n  loaded_skills: []\n  open_questions: ["a, b", "c"]\n  amendments: [{ phase: slice, reason: "checkpoint feedback" }]\n`;
  const parsed = parseRunLedger(seed);
  assert.deepEqual(parsed.artifacts, {});
  assert.deepEqual(parsed.open_questions, ["a, b", "c"]);
  assert.deepEqual(parsed.amendments, [{ phase: "slice", reason: "checkpoint feedback" }]);

  // Backslash escape before closing quote + inline comment + 2nd yaml block + block object list.
  const multi = "```yaml\nother: true\n```\n\n```yaml\nrun:\n  goal: \"C:\\\\path\\\\\" # comment\n  next_phase: slice\n  amendments:\n    - phase: slice\n      reason: \"first\"\n    - phase: spec\n      reason: \"second\"\n```\n";
  const m = parseRunLedger(multi);
  assert.equal(m.goal, "C:\\path\\");
  assert.deepEqual(m.amendments, [{ phase: "slice", reason: "first" }, { phase: "spec", reason: "second" }]);

  assert.throws(() => parseRunLedger("run:\n  loaded_skills: [tdd, tdd, tdd]\n  loaded_skills: []\n"), /duplicate ledger key/);
  assert.throws(() => parseRunLedger("run:\n\tnext_phase: complete\n"), /tabs not allowed/);
  assert.throws(() => parseRunLedger("run:\n   next_phase: complete\n"), /unexpected indentation/);
});

test("itp-gate validates ledger schema, phase ordering, and skill limits", () => {
  const dir = makeProject();
  try {
    writeFileSync(join(dir, ".itp/run.md"), `run:\n  scale: small\n  checkpoints: false\n  next_phase: verify\n  completed: [slice, implement, review]\n  loaded_skills: [tdd, code-review]\n  artifacts: {}\n`);
    assert.equal(runGate(["--check-ledger", "--cwd", dir]).status, 0);

    writeFileSync(join(dir, ".itp/run.md"), `run:\n  next_phase: verify\n  completed: [verify, implement]\n`);
    assert.match(runGate(["--check-ledger", "--cwd", dir]).stderr, /non-monotonic/);

    writeFileSync(join(dir, ".itp/run.md"), `run:\n  next_phase: verify\n  completed: [implement, implement]\n`);
    assert.match(runGate(["--check-ledger", "--cwd", dir]).stderr, /duplicate completed phase/);

    writeFileSync(join(dir, ".itp/run.md"), `run:\n  scale: huge\n  next_phase: magic\n`);
    const bad = runGate(["--check-ledger", "--cwd", dir]);
    assert.equal(bad.status, 1);
    assert.match(bad.stderr, /invalid next_phase/);
    assert.match(bad.stderr, /invalid scale/);

    writeFileSync(join(dir, ".itp/run.md"), `run:\n  next_phase: review\n  loaded_skills: [tdd, tdd, tdd]\n  loaded_by_adapter:\n    itp-review: [a, b, c, d, e, f, g]\n`);
    const limits = runGate(["--check-ledger", "--cwd", dir]);
    assert.equal(limits.status, 1);
    assert.match(limits.stderr, /exceeds repeat bound/);
    assert.match(limits.stderr, /loaded 7 skills \(max 6/);

    writeFileSync(join(dir, ".itp/run.md"), `run:\n  next_phase: review\n  loaded_skills: [null, "tdd"]\n  loaded_by_adapter: []\n`);
    const types = runGate(["--check-ledger", "--cwd", dir]);
    assert.equal(types.status, 1);
    assert.match(types.stderr, /non-empty strings/);
    assert.match(types.stderr, /loaded_by_adapter must be a mapping/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("itp-gate enforces completion bindings, verdicts, completed phases, evidence, sha transitivity, and git HEAD", () => {
  const dir = makeProject();
  try {
    writeFileSync(join(dir, ".itp/run.md"), VALID_COMPLETE_LEDGER);
    writeFileSync(join(dir, "docs/work/review.md"), VALID_REVIEW);
    writeFileSync(join(dir, "docs/work/verification.md"), VALID_VERIFICATION);

    assert.equal(runGate(["--check-complete", "--cwd", dir, "--expect-head", "abc1234deadbeef"]).status, 0);
    assert.equal(runGate(["--check-complete", "--cwd", dir, "--expect-head", "abc1234"]).status, 0);
    assert.match(runGate(["--check-complete", "--cwd", dir, "--expect-head", "deadbeef"]).stderr, /stale/);
    assert.match(runGate(["--check-complete", "--cwd", dir, "--expect-head", "not-a-sha"]).stderr, /invalid --expect-head/);

    // Symlinked parent dir for --cwd is allowed while internal symlinks are rejected.
    const symRoot = join(tmpdir(), `itp-symroot-${process.pid}-${Date.now()}`);
    symlinkSync(dir, symRoot);
    assert.equal(runGate(["--check-complete", "--cwd", symRoot]).status, 0);
    rmSync(symRoot);

    // review.md non-approved verdict rejected.
    writeFileSync(join(dir, "docs/work/review.md"), VALID_REVIEW.replace("approved", "changes-requested"));
    assert.match(runGate(["--check-complete", "--cwd", dir]).stderr, /verdict must be "approved" or "pass"/);
    writeFileSync(join(dir, "docs/work/review.md"), VALID_REVIEW);

    // Empty completed list rejected on completion.
    writeFileSync(join(dir, ".itp/run.md"), VALID_COMPLETE_LEDGER.replace(/completed: \[.*\]/, "completed: []"));
    const noComp = runGate(["--check-complete", "--cwd", dir]);
    assert.equal(noComp.status, 1);
    assert.match(noComp.stderr, /requires "review" in completed/);
    assert.match(noComp.stderr, /requires "verify" in completed/);
    writeFileSync(join(dir, ".itp/run.md"), VALID_COMPLETE_LEDGER);

    // Transitive SHA collision check: 7-char ledger cannot bridge two divergent SHAs.
    writeFileSync(join(dir, ".itp/run.md"), VALID_COMPLETE_LEDGER.replace("abc1234deadbeef", "abcdef1"));
    writeFileSync(join(dir, "docs/work/review.md"), VALID_REVIEW.replace("abc1234deadbeef", "abcdef10000000"));
    writeFileSync(join(dir, "docs/work/verification.md"), VALID_VERIFICATION.replace("abc1234deadbeef", "abcdef19999999"));
    assert.match(runGate(["--check-complete", "--cwd", dir]).stderr, /stale/);
    writeFileSync(join(dir, ".itp/run.md"), VALID_COMPLETE_LEDGER);
    writeFileSync(join(dir, "docs/work/review.md"), VALID_REVIEW);

    // Failing / prose evidence rejected; exit-0 command accepted.
    for (const badEvidence of [
      "The user said -> looks ok to ship",
      "0 passed, 14 failed",
      "1 passed, 2 failed",
      "# exit code 0",
    ]) {
      writeFileSync(join(dir, "docs/work/verification.md"), VALID_VERIFICATION.replace("`npm test` -> 12 passed, 0 failed", badEvidence));
      assert.match(runGate(["--check-complete", "--cwd", dir]).stderr, /missing recorded passing command\/check evidence/, `should reject: ${badEvidence}`);
    }
    writeFileSync(join(dir, "docs/work/verification.md"), VALID_VERIFICATION.replace("`npm test` -> 12 passed, 0 failed", "`node tests/skills/check-contracts.mjs` -> exit 0"));
    assert.equal(runGate(["--check-complete", "--cwd", dir]).status, 0);

    // --check-git-head fails closed in non-git dir and empty git repo.
    assert.match(runGate(["--check-complete", "--cwd", dir, "--check-git-head"]).stderr, /cannot resolve git HEAD/);
    execFileSync("git", ["-C", dir, "init", "-q"]);
    assert.match(runGate(["--check-complete", "--cwd", dir, "--check-git-head"]).stderr, /cannot resolve git HEAD/);

    // Real commit matching HEAD passes.
    execFileSync("git", ["-C", dir, "config", "user.email", "t@example.com"]);
    execFileSync("git", ["-C", dir, "config", "user.name", "T"]);
    writeFileSync(join(dir, "a.txt"), "hi\n");
    execFileSync("git", ["-C", dir, "add", "a.txt"]);
    execFileSync("git", ["-C", dir, "commit", "-q", "-m", "init"]);
    const head = execFileSync("git", ["-C", dir, "rev-parse", "HEAD"], { encoding: "utf8" }).trim();
    writeFileSync(join(dir, ".itp/run.md"), VALID_COMPLETE_LEDGER.replace("abc1234deadbeef", head));
    writeFileSync(join(dir, "docs/work/review.md"), VALID_REVIEW.replace("abc1234deadbeef", head));
    writeFileSync(join(dir, "docs/work/verification.md"), VALID_VERIFICATION.replace("abc1234deadbeef", head));
    assert.equal(runGate(["--check-complete", "--cwd", dir, "--check-git-head"]).status, 0);

    // Respects custom artifact paths and rejects path traversal.
    writeFileSync(join(dir, ".itp/run.md"), VALID_COMPLETE_LEDGER.replace("abc1234deadbeef", head).replace("docs/work/review.md", "../outside.md"));
    assert.match(runGate(["--check-complete", "--cwd", dir]).stderr, /unsafe review report path/);

    // Symlinked verification.md rejected.
    writeFileSync(join(dir, ".itp/run.md"), VALID_COMPLETE_LEDGER.replace("abc1234deadbeef", head));
    const real = join(dir, "real-v.md");
    writeFileSync(real, VALID_VERIFICATION.replace("abc1234deadbeef", head));
    rmSync(join(dir, "docs/work/verification.md"));
    symlinkSync(real, join(dir, "docs/work/verification.md"));
    assert.match(runGate(["--check-complete", "--cwd", dir]).stderr, /symlink/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("itp-gate hook claude-stop honors stdin cwd and stop_hook_active, skips non-ITP dirs, and blocks invalid state with exit 2", () => {
  const empty = mkdtempSync(join(tmpdir(), "itp-no-ledger-"));
  const proj = makeProject();
  try {
    assert.equal(runGate(["--hook", "claude-stop", "--cwd", empty]).status, 0);

    writeFileSync(join(proj, ".itp/run.md"), VALID_COMPLETE_LEDGER);
    // Uses cwd from stdin JSON payload.
    const blocked = runGate(["--hook", "claude-stop"], { input: JSON.stringify({ cwd: proj, stop_hook_active: false }) });
    assert.equal(blocked.status, 2);
    assert.match(blocked.stderr, /review report not found/);

    // stop_hook_active: true yields instead of looping.
    const active = runGate(["--hook", "claude-stop"], { input: JSON.stringify({ cwd: proj, stop_hook_active: true }) });
    assert.equal(active.status, 0);

    // Non-complete valid ledger exits 0.
    writeFileSync(join(proj, ".itp/run.md"), "run:\n  next_phase: implement\n  completed: [slice]\n");
    assert.equal(runGate(["--hook", "claude-stop", "--cwd", proj]).status, 0);
  } finally {
    rmSync(empty, { recursive: true, force: true });
    rmSync(proj, { recursive: true, force: true });
  }
});

test("itp-gate lock defaults to TTL-only lease, validates pid, recovers corrupt/expired/dead locks, and enforces ownership", () => {
  const dir = makeProject();
  try {
    // Omitted --pid stores null so exiting CLI does NOT make the lock immediately stealable.
    const ttlLock = runGate(["--lock", "--cwd", dir, "--session", "s1", "--ttl", "60"]);
    assert.equal(ttlLock.status, 0, ttlLock.stderr);
    assert.equal(JSON.parse(ttlLock.stdout).pid, null);
    assert.equal(runGate(["--lock", "--cwd", dir, "--session", "s2"]).status, 1);

    // Invalid --pid values rejected.
    for (const badPid of ["-1", "0", "abc", "1.5", ""]) {
      assert.equal(runGate(["--lock", "--cwd", dir, "--session", "s2", "--pid", badPid]).status, 2, `bad pid ${badPid}`);
    }

    // Wrong session cannot unlock (even --force while live/unexpired).
    assert.equal(runGate(["--unlock", "--cwd", dir, "--session", "s2"]).status, 1);
    assert.equal(runGate(["--unlock", "--cwd", dir, "--session", "s2", "--force"]).status, 1);

    // Corrupt lock.json refuses non-force unlock cleanly, allows --force and --lock recovery.
    writeFileSync(join(dir, ".itp/lock.json"), "{corrupt json");
    const noForce = runGate(["--unlock", "--cwd", dir, "--session", "s1"]);
    assert.equal(noForce.status, 1);
    assert.match(noForce.stderr, /corrupt workspace lock/);
    assert.equal(runGate(["--unlock", "--cwd", dir, "--session", "s1", "--force"]).status, 0);
    writeFileSync(join(dir, ".itp/lock.json"), "{corrupt json");
    assert.equal(runGate(["--lock", "--cwd", dir, "--session", "s2"]).status, 0);

    // Expired lock and dead PID lock can be recovered.
    writeFileSync(join(dir, ".itp/lock.json"), JSON.stringify({
      pid: process.pid, session: "s2", branch: "main",
      startedAt: "2020-01-01T00:00:00.000Z", expiresAt: "2020-01-01T01:00:00.000Z",
    }));
    assert.equal(runGate(["--lock", "--cwd", dir, "--session", "s3"]).status, 0);

    writeFileSync(join(dir, ".itp/lock.json"), JSON.stringify({
      pid: 99999999, session: "s3", branch: "main",
      startedAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 60_000).toISOString(),
    }));
    assert.equal(runGate(["--lock", "--cwd", dir, "--session", "s4"]).status, 0);
    assert.equal(runGate(["--unlock", "--cwd", dir, "--session", "s4"]).status, 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("itp-gate audit enforces secret/control checks on actor & target, strict CLI flags, and symlink refusal", () => {
  const dir = makeProject();
  try {
    const ok = runGate(["--audit", "--cwd", dir, "--actor", "agent-1", "--action", "pr-merge", "--target", "--dry-run", "--exit-code", "0"]);
    assert.equal(ok.status, 0, ok.stderr);
    const lines = readFileSync(join(dir, ".itp/audit.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
    assert.equal(lines[0].target, "--dry-run");
    assert.equal(lines[0].exitCode, 0);

    // Secret patterns rejected on both target and actor.
    for (const target of ["xghp_1234567890abcdef", "xoxb-1234567890-abc", "glpat-1234567890abcdef", "pr#33\u2028INJECTED"]) {
      assert.equal(runGate(["--audit", "--cwd", dir, "--actor", "agent-1", "--action", "pr-create", "--target", target, "--exit-code", "1"]).status, 1, `should reject ${target}`);
    }
    assert.match(runGate(["--audit", "--cwd", dir, "--actor", "ghp_1234567890abcdef", "--action", "pr-create", "--target", "pr#1", "--exit-code", "0"]).stderr, /secret token/);

    // Strict CLI checks: empty --exit-code, duplicate flags, cross-command flags.
    assert.equal(runGate(["--audit", "--cwd", dir, "--actor", "a", "--action", "x", "--target", "y", "--exit-code", ""]).status, 2);
    assert.equal(runGate(["--check-ledger", "--cwd", dir, "--cwd", dir]).status, 2);
    assert.equal(runGate(["--check-ledger", "--cwd", dir, "--force"]).status, 2);
    assert.equal(runGate(["--check-ledger", "--bogus"]).status, 2);

    // Symlinked audit log rejected.
    const outside = join(dir, "other.jsonl");
    writeFileSync(outside, "");
    rmSync(join(dir, ".itp/audit.jsonl"));
    symlinkSync(outside, join(dir, ".itp/audit.jsonl"));
    assert.match(runGate(["--audit", "--cwd", dir, "--actor", "a", "--action", "x", "--target", "y", "--exit-code", "0"]).stderr, /symlink/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
