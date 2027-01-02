import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { buildDistribution } from "../../scripts/build-install-bundle.mjs";
import { dirHash } from "../../scripts/skill-hash.mjs";
import { buildRegistry } from "../../scripts/generate-dependency-json.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));

async function makeSource() {
  const base = mkdtempSync(join(tmpdir(), "itp-life-"));
  const source = join(base, "source");
  const upstream = join(base, "upstream");
  const out = join(base, "assets");
  const extracted = join(base, "extracted");
  mkdirSync(join(source, ".agents/skills/idea-to-production"), { recursive: true });
  writeFileSync(join(source, ".agents/skills/idea-to-production/SKILL.md"), "---\nname: idea-to-production\ndescription: Root\nmetadata:\n  invocation-class: user\n---\n# Root\n");
  mkdirSync(join(source, ".opencode/agents"), { recursive: true });
  writeFileSync(join(source, ".opencode/agents/adversarial-modeler.md"), "# Agent 1\n");
  writeFileSync(join(source, ".opencode/agents/extra-agent.md"), "# Agent 2\n");
  mkdirSync(join(upstream, "skills/sample"), { recursive: true });
  writeFileSync(join(upstream, "skills/sample/SKILL.md"), "---\nname: sample\ndescription: Sample\n---\n");
  const dep = "# Map\n\n| Skill ID | Source | Invocation class | Status | Used by |\n|---|---|---|---|---|\n| sample | acme/skills | model | installed-global | none |\n";
  writeFileSync(join(source, "dependency.md"), dep);
  writeFileSync(join(source, "dependency.json"), JSON.stringify(buildRegistry(dep)));
  writeFileSync(join(source, "skills.lock.json"), JSON.stringify({
    version: 1,
    skills: [{ id: "sample", repo: "acme/skills", commit: "a".repeat(40), path: "skills/sample", contentSha256: dirHash(join(upstream, "skills/sample")), invocationClass: "model" }],
  }));
  for (const f of ["VERSION", "LICENSE", "README.md"]) writeFileSync(join(source, f), f === "VERSION" ? "1.0.0\n" : "ok\n");
  cpSync(join(ROOT, "install.sh"), join(source, "install.sh"));
  cpSync(join(ROOT, "bootstrap.sh"), join(source, "bootstrap.sh"));
  cpSync(join(ROOT, "scripts"), join(source, "scripts"), { recursive: true });
  mkdirSync(join(source, "tests/skills"), { recursive: true });
  cpSync(join(ROOT, "tests/skills/check-contracts.mjs"), join(source, "tests/skills/check-contracts.mjs"));
  const res = await buildDistribution({ root: source, output: out, fetchRepository: () => upstream });
  mkdirSync(extracted, { recursive: true });
  spawnSync("tar", ["xzf", res.archive, "-C", extracted]);
  return { base, pkg: join(extracted, "idea-to-production") };
}

test("install.sh --doctor verifies clean install, detects drift and global-vs-local collisions, and auto-installs extra agents", async () => {
  const { base, pkg } = await makeSource();
  try {
    const home = join(base, "home"), target = join(base, "proj");
    mkdirSync(home); mkdirSync(target);
    const env = { ...process.env, HOME: home };

    const inst = spawnSync("bash", [join(pkg, "install.sh"), target, "--skills-scope", "repo", "--checkpoints", "phase", "--strict"], { encoding: "utf8", env });
    assert.equal(inst.status, 0, inst.stdout + inst.stderr);
    assert.equal(existsSync(join(target, ".opencode/agents/extra-agent.md")), true);

    const docClean = spawnSync("bash", [join(pkg, "install.sh"), target, "--doctor", "--strict"], { encoding: "utf8", env });
    assert.equal(docClean.status, 0, docClean.stdout + docClean.stderr);

    // Duplicate collision in global dir warns and fails --strict.
    mkdirSync(join(home, ".agents/skills/sample"), { recursive: true });
    writeFileSync(join(home, ".agents/skills/sample/SKILL.md"), "---\nname: sample\ndescription: Sample\n---\n");
    const docDup = spawnSync("bash", [join(pkg, "install.sh"), target, "--doctor", "--strict"], { encoding: "utf8", env });
    assert.equal(docDup.status, 1);
    assert.match(docDup.stderr, /duplicate skill "sample"/);

    // Tampered local skill fails even without --strict.
    writeFileSync(join(target, ".agents/skills/sample/SKILL.md"), "tampered\n");
    const docDrift = spawnSync("bash", [join(pkg, "install.sh"), target, "--doctor"], { encoding: "utf8", env });
    assert.equal(docDrift.status, 1);
    assert.match(docDrift.stderr, /local "sample": skill content hash differs/);
  } finally { rmSync(base, { recursive: true, force: true }); }
});

test("install.sh --uninstall supports dry-run, preserves user AGENTS.md and run.md, and refuses modified managed files", async () => {
  const { base, pkg } = await makeSource();
  try {
    const home = join(base, "home"), target = join(base, "proj");
    mkdirSync(home); mkdirSync(target);
    const env = { ...process.env, HOME: home };
    writeFileSync(join(target, "AGENTS.md"), "# Personal Rules\nAlways keep this.\n");
    const inst = spawnSync("bash", [join(pkg, "install.sh"), target, "--skills-scope", "repo", "--checkpoints", "phase", "--strict"], { encoding: "utf8", env });
    assert.equal(inst.status, 0, inst.stdout + inst.stderr);

    const dry = spawnSync("bash", [join(pkg, "install.sh"), target, "--uninstall", "--dry-run"], { encoding: "utf8", env });
    assert.equal(dry.status, 0, dry.stdout + dry.stderr);
    assert.equal(existsSync(join(target, ".itp/install.json")), true);

    // Modify managed file -> uninstall must refuse without deleting anything.
    const depFile = join(target, "dependency.md");
    const origDep = readFileSync(depFile, "utf8");
    writeFileSync(depFile, origDep + "\n# local edit\n");
    const refused = spawnSync("bash", [join(pkg, "install.sh"), target, "--uninstall"], { encoding: "utf8", env });
    assert.equal(refused.status, 1);
    assert.match(refused.stderr, /modified managed file: dependency\.md/);
    assert.equal(existsSync(join(target, ".itp/install.json")), true);
    assert.equal(existsSync(join(target, ".opencode/agents/extra-agent.md")), true);

    // Restore -> uninstall succeeds cleanly while keeping personal rules and .itp/run.md.
    writeFileSync(depFile, origDep);
    const removed = spawnSync("bash", [join(pkg, "install.sh"), target, "--uninstall"], { encoding: "utf8", env });
    assert.equal(removed.status, 0, removed.stdout + removed.stderr);
    assert.equal(existsSync(join(target, ".itp/install.json")), false);
    assert.equal(existsSync(join(target, "dependency.md")), false);
    assert.equal(existsSync(join(target, ".agents/skills/sample")), false);
    assert.equal(existsSync(join(target, ".opencode/agents/extra-agent.md")), false);
    assert.equal(existsSync(join(target, ".itp/run.md")), true);
    const agents = readFileSync(join(target, "AGENTS.md"), "utf8");
    assert.match(agents, /Always keep this/);
    assert.doesNotMatch(agents, /idea-to-production:begin/);
  } finally { rmSync(base, { recursive: true, force: true }); }
});
