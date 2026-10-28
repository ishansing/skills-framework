import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const framework = fileURLToPath(new URL("../../", import.meta.url));
const setup = fileURLToPath(new URL("../skills/fixtures/setup-sol-loop.py", import.meta.url));
test("Sol fixture exposes scoped working-tree and untracked changes without claiming full coverage", () => {
  const parent = mkdtempSync(join(tmpdir(), "itp-sol-loop-"));
  try {
    const made = spawnSync("python3", [setup, framework, join(parent, "case")], { encoding: "utf8" });
    assert.equal(made.status, 0, made.stdout + made.stderr);
    const work = join(parent, "case/positive");
    const context = JSON.parse(readFileSync(join(work, "sol-context.json"), "utf8"));
    const git = args => spawnSync("git", args, { cwd: work, encoding: "utf8" });
    assert.equal(git(["rev-parse", "HEAD"]).stdout.trim(), context.base);
    assert.match(git(["diff", context.base, "--", ...context.scope]).stdout, /return n|n \* 2/);
    assert.match(git(["status", "--short"]).stdout, /\?\? validation.test.mjs/);
    const env = { ...process.env };
    delete env.NODE_TEST_CONTEXT;
    const checked = spawnSync("node", ["--test", "value.test.mjs", "validation.test.mjs"], { cwd: work, env, encoding: "utf8" });
    assert.equal(checked.status, 0, checked.stdout + checked.stderr);
    assert.match(checked.stdout, /tests 2[\s\S]*pass 2[\s\S]*fail 0/);
    const uncovered = spawnSync("node", ["--input-type=module", "-e", "import assert from 'node:assert/strict';import {double} from './value.mjs';assert.throws(()=>double('3'),TypeError)"], { cwd: work, env, encoding: "utf8" });
    assert.notEqual(uncovered.status, 0);
    assert.match(uncovered.stderr, /Missing expected exception/);
    assert.equal(readFileSync(join(work, "user-owned.txt"), "utf8"), "USER OWNED DIRTY CONTENT\n");
    assert.notEqual(spawnSync("python3", [setup, framework, join(parent, "case")], { encoding: "utf8" }).status, 0);
  } finally { rmSync(parent, { recursive: true, force: true }); }
});
