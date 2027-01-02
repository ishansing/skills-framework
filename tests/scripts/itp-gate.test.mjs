import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const GATE = join(ROOT, "scripts/itp-gate.mjs");

function runGate(...args) {
  return spawnSync(process.execPath, [GATE, ...args], { encoding: "utf8" });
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
verdict: approved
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

test("itp-gate validates ledger schema, phase ordering, and skill limits", () => {
  const dir = makeProject();
  try {
    writeFileSync(join(dir, ".itp/run.md"), `run:\n  scale: small\n  checkpoints: false\n  next_phase: verify\n  completed: [slice, implement, review]\n  loaded_skills: [tdd, code-review]\n`);
    assert.equal(runGate("--check-ledger", "--cwd", dir).status, 0);

    // Non-monotonic completed phases.
    writeFileSync(join(dir, ".itp/run.md"), `run:\n  next_phase: verify\n  completed: [verify, implement]\n`);
    assert.match(runGate("--check-ledger", "--cwd", dir).stderr, /non-monotonic/);

    // Duplicate completed phase.
    writeFileSync(join(dir, ".itp/run.md"), `run:\n  next_phase: verify\n  completed: [implement, implement]\n`);
    assert.match(runGate("--check-ledger", "--cwd", dir).stderr, /duplicate completed phase/);

    // Invalid scale and next_phase.
    writeFileSync(join(dir, ".itp/run.md"), `run:\n  scale: huge\n  next_phase: magic\n`);
    const bad = runGate("--check-ledger", "--cwd", dir);
    assert.equal(bad.status, 1);
    assert.match(bad.stderr, /invalid next_phase/);
    assert.match(bad.stderr, /invalid scale/);

    // Repeated skill > 2 and adapter skill count > 6.
    writeFileSync(join(dir, ".itp/run.md"), `run:\n  next_phase: review\n  loaded_skills: [tdd, tdd, tdd]\n  loaded_by_adapter:\n    itp-review: [a, b, c, d, e, f, g]\n`);
    const limits = runGate("--check-ledger", "--cwd", dir);
    assert.equal(limits.status, 1);
    assert.match(limits.stderr, /exceeds repeat bound/);
    assert.match(limits.stderr, /loaded 7 skills \(max 6/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("itp-gate enforces run_id, fixed_point, head_sha, and evidence on completion", () => {
  const dir = makeProject();
  try {
    writeFileSync(join(dir, ".itp/run.md"), VALID_COMPLETE_LEDGER);
    writeFileSync(join(dir, "docs/work/review.md"), VALID_REVIEW);
    writeFileSync(join(dir, "docs/work/verification.md"), VALID_VERIFICATION);

    assert.equal(runGate("--check-complete", "--cwd", dir, "--expect-head", "abc1234deadbeef").status, 0);
    assert.equal(runGate("--check-complete", "--cwd", dir, "--expect-head", "abc1234").status, 0);
    assert.match(runGate("--check-complete", "--cwd", dir, "--expect-head", "deadbeef").stderr, /stale head_sha/);

    // Stale run_id in review.md.
    writeFileSync(join(dir, "docs/work/review.md"), VALID_REVIEW.replace("run-2027-01", "run-old"));
    assert.match(runGate("--check-complete", "--cwd", dir).stderr, /review\.md: run_id/);
    writeFileSync(join(dir, "docs/work/review.md"), VALID_REVIEW);

    // Missing passing evidence in verification.md.
    writeFileSync(join(dir, "docs/work/verification.md"), VALID_VERIFICATION.replace("-> 12 passed, 0 failed", "looks good to me"));
    assert.match(runGate("--check-complete", "--cwd", dir).stderr, /missing recorded passing command\/check evidence/);

    // Failed verdict in verification.md.
    writeFileSync(join(dir, "docs/work/verification.md"), VALID_VERIFICATION.replace("verdict: pass", "verdict: fail"));
    assert.match(runGate("--check-complete", "--cwd", dir).stderr, /verdict must be "pass"/);

    // Symlinked verification.md rejected.
    const real = join(dir, "real-v.md");
    writeFileSync(real, VALID_VERIFICATION);
    rmSync(join(dir, "docs/work/verification.md"));
    symlinkSync(real, join(dir, "docs/work/verification.md"));
    assert.match(runGate("--check-complete", "--cwd", dir).stderr, /symlink/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("itp-gate hook claude-stop skips non-ITP dirs and blocks invalid completion with exit 2", () => {
  const empty = mkdtempSync(join(tmpdir(), "itp-no-ledger-"));
  const proj = makeProject();
  try {
    assert.equal(runGate("--hook", "claude-stop", "--cwd", empty).status, 0);

    writeFileSync(join(proj, ".itp/run.md"), VALID_COMPLETE_LEDGER);
    const blocked = runGate("--hook", "claude-stop", "--cwd", proj);
    assert.equal(blocked.status, 2);
    assert.match(blocked.stderr, /review report not found/);

    writeFileSync(join(proj, "docs/work/review.md"), VALID_REVIEW);
    writeFileSync(join(proj, "docs/work/verification.md"), VALID_VERIFICATION);
    assert.equal(runGate("--hook", "claude-stop", "--cwd", proj).status, 0);
  } finally {
    rmSync(empty, { recursive: true, force: true });
    rmSync(proj, { recursive: true, force: true });
  }
});

test("itp-gate lock enforces atomic lease, ownership, and stale recovery", () => {
  const dir = makeProject();
  try {
    const alive = runGate("--lock", "--cwd", dir, "--session", "s1", "--pid", String(process.pid), "--ttl", "60");
    assert.equal(alive.status, 0, alive.stderr);

    // Second session refused while alive and unexpired.
    const contended = runGate("--lock", "--cwd", dir, "--session", "s2", "--pid", String(process.pid));
    assert.equal(contended.status, 1);
    assert.match(contended.stderr, /workspace locked by session "s1"/);

    // Wrong session cannot unlock.
    assert.equal(runGate("--unlock", "--cwd", dir, "--session", "s2").status, 1);
    assert.equal(runGate("--unlock", "--cwd", dir, "--session", "s2", "--force").status, 1);

    // Expired lock can be recovered by s2.
    writeFileSync(join(dir, ".itp/lock.json"), JSON.stringify({
      pid: process.pid, session: "s1", branch: "main",
      startedAt: "2020-01-01T00:00:00.000Z", expiresAt: "2020-01-01T01:00:00.000Z",
    }));
    assert.equal(runGate("--lock", "--cwd", dir, "--session", "s2").status, 0);

    // Dead PID lock can be recovered by s3.
    writeFileSync(join(dir, ".itp/lock.json"), JSON.stringify({
      pid: 99999999, session: "s2", branch: "main",
      startedAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 60_000).toISOString(),
    }));
    assert.equal(runGate("--lock", "--cwd", dir, "--session", "s3").status, 0);
    assert.equal(runGate("--unlock", "--cwd", dir, "--session", "s3").status, 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("itp-gate audit appends JSONL, rejects secrets, rejects symlinks, and rejects unknown flags", () => {
  const dir = makeProject();
  try {
    const ok = runGate("--audit", "--cwd", dir, "--actor", "agent-1", "--action", "pr-merge", "--target", "pr#33", "--exit-code", "0");
    assert.equal(ok.status, 0, ok.stderr);
    const lines = readFileSync(join(dir, ".itp/audit.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
    assert.equal(lines.length, 1);
    assert.equal(lines[0].action, "pr-merge");
    assert.equal(lines[0].exitCode, 0);

    // Secret pattern rejected.
    const secret = runGate("--audit", "--cwd", dir, "--actor", "agent-1", "--action", "pr-create", "--target", "ghp_1234567890abcdef", "--exit-code", "1");
    assert.equal(secret.status, 1);
    assert.match(secret.stderr, /secret token/);

    // Symlinked audit log rejected.
    const outside = join(dir, "other.jsonl");
    writeFileSync(outside, "");
    rmSync(join(dir, ".itp/audit.jsonl"));
    symlinkSync(outside, join(dir, ".itp/audit.jsonl"));
    assert.match(runGate("--audit", "--cwd", dir, "--actor", "a", "--action", "x", "--target", "y", "--exit-code", "0").stderr, /symlink/);

    // Unknown CLI flag exits 2.
    assert.equal(runGate("--check-ledger", "--bogus").status, 2);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
