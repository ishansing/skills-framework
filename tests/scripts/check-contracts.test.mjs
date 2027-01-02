import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { buildRegistry } from "../../scripts/generate-dependency-json.mjs";
import { dirHash } from "../../scripts/skill-hash.mjs";

const root = fileURLToPath(new URL("../../", import.meta.url));

test("contract checker rejects recursive user entries and lock class drift", () => {
  const fixture = mkdtempSync(join(tmpdir(), "itp-contract-"));
  try {
    for (const path of [".agents", "dependency.md", "dependency.json", "skills.lock.json"]) {
      cpSync(join(root, path), join(fixture, path), { recursive: true });
    }
    const check = () => spawnSync(process.execPath,
      [join(root, "tests/skills/check-contracts.mjs"), fixture], { encoding: "utf8" });
    assert.equal(check().status, 0);

    const adapter = join(fixture, ".agents/skills/itp-implement/SKILL.md");
    const original = readFileSync(adapter, "utf8");
    writeFileSync(adapter, original.replace(/conditional_children: \[/,
      "conditional_children: [implement-spec, retro, "));
    const recursive = check();
    assert.equal(recursive.status, 1);
    for (const id of ["implement-spec", "retro"]) {
      assert.match(recursive.stderr, new RegExp(`"${id}" is user-entry`));
    }
    writeFileSync(adapter, original);

    const lockPath = join(fixture, "skills.lock.json");
    const lock = JSON.parse(readFileSync(lockPath, "utf8"));
    lock.skills.find((s) => s.id === "implement-spec").invocationClass = "model";
    writeFileSync(lockPath, JSON.stringify(lock));
    const drift = check();
    assert.equal(drift.status, 1);
    assert.match(drift.stderr, /implement-spec invocation class differs/);
  } finally {
    rmSync(fixture, { recursive: true, force: true });
  }
});

test("contract checker enforces installed-local location", () => {
  const fixture = mkdtempSync(join(tmpdir(), "itp-contract-local-"));
  try {
    for (const path of [".agents", "dependency.md", "dependency.json", "skills.lock.json"]) {
      cpSync(join(root, path), join(fixture, path), { recursive: true });
    }
    const depPath = join(fixture, "dependency.md");
    const depText = () => readFileSync(depPath, "utf8");
    const resync = () => writeFileSync(join(fixture, "dependency.json"),
      JSON.stringify(buildRegistry(depText()), null, 2) + "\n");
    // Flip prototype (a conditional child; stays pinned, lock entry untouched).
    writeFileSync(depPath, depText().replace(
      "| prototype | mattpocock/skills | model | installed-global | itp-spec |",
      "| prototype | mattpocock/skills | model | installed-local | itp-spec |"));
    resync();
    const check = () => spawnSync(process.execPath,
      [join(root, "tests/skills/check-contracts.mjs"), fixture], { encoding: "utf8" });

    // Missing directory fails with the location message.
    const missing = check();
    assert.equal(missing.status, 1);
    assert.match(missing.stderr, /installed-local "prototype" missing or symlink at/);

    // Present directory with mismatched frontmatter name still fails.
    const dir = join(fixture, ".agents", "skills", "prototype");
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "SKILL.md"),
      "---\nname: not-prototype\ndescription: Fixture skill.\n---\n");
    const mismatch = check();
    assert.equal(mismatch.status, 1);
    assert.match(mismatch.stderr, /installed-local "prototype" SKILL.md name/);

    // Correct name with stale lock hash fails.
    writeFileSync(join(dir, "SKILL.md"),
      "---\nname: prototype\ndescription: Fixture skill.\n---\n");
    const staleHash = check();
    assert.equal(staleHash.status, 1);
    assert.match(staleHash.stderr, /installed-local "prototype" content hash differs/);

    // Correct name and matching lock hash passes the whole suite.
    const lockPath = join(fixture, "skills.lock.json");
    const lock = JSON.parse(readFileSync(lockPath, "utf8"));
    lock.skills.find((s) => s.id === "prototype").contentSha256 = dirHash(dir);
    writeFileSync(lockPath, JSON.stringify(lock));
    const passing = check();
    assert.equal(passing.status, 0, passing.stderr);
    assert.match(passing.stdout, /installed-local "prototype" present with matching name and verified hash/);
  } finally {
    rmSync(fixture, { recursive: true, force: true });
  }
});

test("contract checker rejects unresolved baseDir, hidden Unicode, non-ASCII skill IDs, and warns over 6 children", () => {
  const fixture = mkdtempSync(join(tmpdir(), "itp-contract-p1-"));
  try {
    for (const path of [".agents", ".opencode", "dependency.md", "dependency.json", "skills.lock.json"]) {
      cpSync(join(root, path), join(fixture, path), { recursive: true });
    }
    const check = () => spawnSync(process.execPath,
      [join(root, "tests/skills/check-contracts.mjs"), fixture], { encoding: "utf8" });

    const base = check();
    assert.equal(base.status, 0, base.stderr);
    assert.match(base.stderr, /warn itp-review: declares 8 total children/);
    assert.match(base.stderr, /warn itp-implement: declares 9 total children/);
    assert.doesNotMatch(base.stdout, /^warn /m);

    const agent = join(fixture, ".opencode/agents/adversarial-modeler.md");
    const origAgent = readFileSync(agent, "utf8");
    writeFileSync(agent, origAgent + "\nSee {baseDir}/foo.md\n");
    const bd = check();
    assert.equal(bd.status, 1);
    assert.match(bd.stderr, /unresolved \{baseDir\} token/);

    writeFileSync(agent, origAgent + "\nHidden \u202E text\n");
    const uni = check();
    assert.equal(uni.status, 1);
    assert.match(uni.stderr, /hidden\/control\/bidi Unicode/);

    writeFileSync(agent, origAgent + "\nC1 \u009B text\n");
    const c1 = check();
    assert.equal(c1.status, 1);
    assert.match(c1.stderr, /hidden\/control\/bidi Unicode/);
    writeFileSync(agent, origAgent);

    // Extensionless script inside a repo-owned skill must be scanned.
    const extlessDir = join(fixture, ".agents/skills/itp-review/scripts");
    mkdirSync(extlessDir, { recursive: true });
    const extless = join(extlessDir, "run");
    writeFileSync(extless, "#!/bin/sh\necho {baseDir}\n");
    const extRes = check();
    assert.equal(extRes.status, 1);
    assert.match(extRes.stderr, /itp-review\/scripts\/run: unresolved \{baseDir\} token/);
    rmSync(extlessDir, { recursive: true, force: true });

    // Symlink inside a repo-owned skill must fail.
    const linkInside = join(fixture, ".agents/skills/itp-review/link.md");
    symlinkSync(agent, linkInside);
    const linkRes = check();
    assert.equal(linkRes.status, 1);
    assert.match(linkRes.stderr, /itp-review\/link\.md: symlink not allowed/);
    rmSync(linkInside);

    // Non-ASCII / bad ID checks across skill dir, agent basename, dependency.md (unpinned), and lockfile.
    const badDir = join(fixture, ".agents/skills/Bad_ID");
    mkdirSync(badDir, { recursive: true });
    writeFileSync(join(badDir, "SKILL.md"), "---\nname: Bad_ID\ndescription: Bad\n---\n");
    const badId = check();
    assert.equal(badId.status, 1);
    assert.match(badId.stderr, /must match ASCII/);
    rmSync(badDir, { recursive: true, force: true });

    const badAgent = join(fixture, ".opencode/agents/Bad_Agent.md");
    writeFileSync(badAgent, "# Bad\n");
    const badAgentRes = check();
    assert.equal(badAgentRes.status, 1);
    assert.match(badAgentRes.stderr, /Bad_Agent\.md: basename "Bad_Agent" must match ASCII/);
    rmSync(badAgent);

    const depPath = join(fixture, "dependency.md");
    const origDep = readFileSync(depPath, "utf8");
    const depJsonPath = join(fixture, "dependency.json");
    const origDepJson = readFileSync(depJsonPath, "utf8");
    const nextDep = origDep + "| skіll-x | acme/repo | model | deferred | none |\n";
    writeFileSync(depPath, nextDep);
    writeFileSync(depJsonPath, JSON.stringify(buildRegistry(nextDep), null, 2) + "\n");
    const badDepRes = check();
    assert.equal(badDepRes.status, 1);
    assert.match(badDepRes.stderr, /dependency\.md: "skіll-x" must match ASCII/);
    writeFileSync(depPath, origDep);
    writeFileSync(depJsonPath, origDepJson);

    const lockPath = join(fixture, "skills.lock.json");
    const origLock = readFileSync(lockPath, "utf8");
    const lock = JSON.parse(origLock);
    lock.skills[0].id = "skіll-y";
    writeFileSync(lockPath, JSON.stringify(lock));
    const badLockRes = check();
    assert.equal(badLockRes.status, 1);
    assert.match(badLockRes.stderr, /lock: skіll-y must match ASCII/);
    writeFileSync(lockPath, origLock);

    // Boundary check: 6 unique children (with duplicate across lists) -> no warning; 7 unique -> warning.
    const impl = join(fixture, ".agents/skills/itp-implement/SKILL.md");
    const origImpl = readFileSync(impl, "utf8");
    writeFileSync(impl, origImpl
      .replace(/required_children:\s*\[[^\]]*\]/, "required_children: [tdd, diagnosing-bugs]")
      .replace(/conditional_children:\s*\[[^\]]*\]/, "conditional_children: [tdd, prototype, research, grilling, codebase-design]"));
    const six = check();
    assert.equal(six.status, 0, six.stderr);
    assert.doesNotMatch(six.stderr, /warn itp-implement:/);

    writeFileSync(impl, origImpl
      .replace(/required_children:\s*\[[^\]]*\]/, "required_children: [tdd, diagnosing-bugs]")
      .replace(/conditional_children:\s*\[[^\]]*\]/, "conditional_children: [prototype, research, grilling, codebase-design, domain-modeling]"));
    const seven = check();
    assert.equal(seven.status, 0, seven.stderr);
    assert.match(seven.stderr, /warn itp-implement: declares 7 total children/);
  } finally {
    rmSync(fixture, { recursive: true, force: true });
  }
});
