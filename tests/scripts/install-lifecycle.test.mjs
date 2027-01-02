import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { buildDistribution } from "../../scripts/build-install-bundle.mjs";
import { dirHash } from "../../scripts/skill-hash.mjs";
import { buildRegistry } from "../../scripts/generate-dependency-json.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));

async function makeSource({ version = "1.0.0", skillBody = "", commit = "a".repeat(40), extraAgent = false } = {}) {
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
  if (extraAgent) writeFileSync(join(source, ".opencode/agents/third-agent.md"), "# Agent 3\n");
  mkdirSync(join(upstream, "skills/sample"), { recursive: true });
  writeFileSync(join(upstream, "skills/sample/SKILL.md"), `---\nname: sample\ndescription: Sample\n---\n${skillBody}`);
  const dep = "# Map\n\n## Upstream inventory\n\n| Skill ID | Source | Invocation class | Status | Used by |\n|---|---|---|---|---|\n| sample | acme/skills | model | installed-global | none |\n";
  writeFileSync(join(source, "dependency.md"), dep);
  writeFileSync(join(source, "dependency.json"), JSON.stringify(buildRegistry(dep)));
  writeFileSync(join(source, "skills.lock.json"), JSON.stringify({
    version: 1,
    skills: [{ id: "sample", repo: "acme/skills", commit, path: "skills/sample", contentSha256: dirHash(join(upstream, "skills/sample")), invocationClass: "model" }],
  }));
  for (const f of ["VERSION", "LICENSE", "README.md"]) writeFileSync(join(source, f), f === "VERSION" ? `${version}\n` : "ok\n");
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

test("install.sh global scope round-trip checks framework skills, preserves user repo-local copy of global skill, and detects scope drift and new agents", async () => {
  const { base, pkg } = await makeSource();
  try {
    const home = join(base, "home"), target = join(base, "proj");
    mkdirSync(home); mkdirSync(target);
    const env = { ...process.env, HOME: home };

    const inst = spawnSync("bash", [join(pkg, "install.sh"), target, "--skills-scope", "global", "--checkpoints", "phase", "--strict"], { encoding: "utf8", env });
    assert.equal(inst.status, 0, inst.stdout + inst.stderr);
    assert.equal(existsSync(join(home, ".agents/skills/sample/SKILL.md")), true);
    assert.equal(existsSync(join(target, ".agents/skills/sample")), false);

    const docClean = spawnSync("bash", [join(pkg, "install.sh"), target, "--doctor", "--strict"], { encoding: "utf8", env });
    assert.equal(docClean.status, 0, docClean.stdout + docClean.stderr);

    // Tampered framework skill caught by --doctor and refused by --uninstall.
    const rootSkill = join(target, ".agents/skills/idea-to-production/SKILL.md");
    const origRoot = readFileSync(rootSkill, "utf8");
    writeFileSync(rootSkill, origRoot + "\ntampered\n");
    const docFw = spawnSync("bash", [join(pkg, "install.sh"), target, "--doctor"], { encoding: "utf8", env });
    assert.equal(docFw.status, 1);
    assert.match(docFw.stderr, /framework "idea-to-production":/);
    const uninstFw = spawnSync("bash", [join(pkg, "install.sh"), target, "--uninstall"], { encoding: "utf8", env });
    assert.equal(uninstFw.status, 1);
    assert.match(uninstFw.stderr, /modified managed skill: \.agents\/skills\/idea-to-production/);
    writeFileSync(rootSkill, origRoot);

    // User-placed repo-local copy of a global skill is warned on doctor and NOT deleted by global uninstall.
    mkdirSync(join(target, ".agents/skills/sample"), { recursive: true });
    writeFileSync(join(target, ".agents/skills/sample/SKILL.md"), "---\nname: sample\ndescription: User copy\n---\n");
    const docDup = spawnSync("bash", [join(pkg, "install.sh"), target, "--doctor", "--strict"], { encoding: "utf8", env });
    assert.equal(docDup.status, 1);
    assert.match(docDup.stderr, /duplicate skill "sample"/);

    // Missing new agent in source triggers warning on --doctor.
    writeFileSync(join(pkg, ".opencode/agents/new-agent.md"), "# New Agent\n");
    const docNewAgent = spawnSync("bash", [join(pkg, "install.sh"), target, "--doctor", "--strict"], { encoding: "utf8", env });
    assert.equal(docNewAgent.status, 1);
    assert.match(docNewAgent.stderr, /new agent available in source but not installed: \.opencode\/agents\/new-agent\.md/);
    rmSync(join(pkg, ".opencode/agents/new-agent.md"));

    // Uninstall removes framework skill & record, preserves user's local sample & global sample, prints notice.
    const removed = spawnSync("bash", [join(pkg, "install.sh"), target, "--uninstall"], { encoding: "utf8", env });
    assert.equal(removed.status, 0, removed.stdout + removed.stderr);
    assert.match(removed.stdout, /shared global skills under ~\/\.agents\/skills\/ were intentionally left intact/);
    assert.equal(existsSync(join(target, ".agents/skills/idea-to-production")), false);
    assert.equal(existsSync(join(target, ".agents/skills/sample/SKILL.md")), true);
    assert.equal(existsSync(join(home, ".agents/skills/sample/SKILL.md")), true);
    // AGENTS.md created solely for the managed block should be deleted cleanly.
    assert.equal(existsSync(join(target, "AGENTS.md")), false);
  } finally { rmSync(base, { recursive: true, force: true }); }
});

test("install.sh detects scope drift, guards targets and CLI flags, handles corrupt/missing metadata and symlinks", async () => {
  const { base, pkg } = await makeSource();
  try {
    const home = join(base, "home"), target = join(base, "proj");
    mkdirSync(home); mkdirSync(target);
    const env = { ...process.env, HOME: home };

    // Incompatible / conflicting CLI flags and unknown lifecycle options.
    for (const args of [
      ["--doctor", "--uninstall"],
      ["--doctor", "--dry-run"],
      ["--uninstall", "--strict"],
      ["--doctor", "--menu"],
      ["--uninstall", "--skills-scope", "repo"],
    ]) {
      const res = spawnSync("bash", [join(pkg, "install.sh"), target, ...args], { encoding: "utf8", env });
      assert.equal(res.status, 1, `expected failure for ${args.join(" ")}`);
    }
    const badCli = spawnSync(process.execPath, [join(pkg, "scripts/install-lifecycle.mjs"), "--doctor", pkg, target, "--bogus"], { encoding: "utf8", env });
    assert.equal(badCli.status, 2);

    // Non-existent target and regular file target fail --doctor and --uninstall.
    const missingTarget = join(base, "nope");
    const fileTarget = join(base, "afile");
    writeFileSync(fileTarget, "not a dir\n");
    for (const badTarget of [missingTarget, fileTarget]) {
      assert.equal(spawnSync("bash", [join(pkg, "install.sh"), badTarget, "--doctor"], { encoding: "utf8", env }).status, 1);
      assert.equal(spawnSync("bash", [join(pkg, "install.sh"), badTarget, "--uninstall"], { encoding: "utf8", env }).status, 1);
    }
    // $HOME and filesystem root refused by --uninstall.
    assert.equal(spawnSync("bash", [join(pkg, "install.sh"), home, "--uninstall"], { encoding: "utf8", env }).status, 1);
    assert.equal(spawnSync("bash", [join(pkg, "install.sh"), "/", "--uninstall"], { encoding: "utf8", env }).status, 1);

    // Symlinked target fails --doctor and --uninstall.
    const symTarget = join(base, "sym-proj");
    symlinkSync(target, symTarget);
    assert.equal(spawnSync("bash", [join(pkg, "install.sh"), symTarget, "--doctor"], { encoding: "utf8", env }).status, 1);
    assert.equal(spawnSync("bash", [join(pkg, "install.sh"), symTarget, "--uninstall"], { encoding: "utf8", env }).status, 1);

    // Repo-scope install -> move sample to global to verify scope drift warning.
    const inst = spawnSync("bash", [join(pkg, "install.sh"), target, "--skills-scope", "repo", "--strict"], { encoding: "utf8", env });
    assert.equal(inst.status, 0, inst.stdout + inst.stderr);
    rmSync(join(target, ".agents/skills/sample"), { recursive: true });
    cpSync(join(pkg, "upstream/sample"), join(home, ".agents/skills/sample"), { recursive: true });
    const drift = spawnSync("bash", [join(pkg, "install.sh"), target, "--doctor", "--strict"], { encoding: "utf8", env });
    assert.equal(drift.status, 1);
    assert.match(drift.stderr, /scope drift: "sample" expected repo-local/);

    // Dangling symlink at managed file path fails --doctor and refuses --uninstall.
    const depFile = join(target, "dependency.md");
    const origDep = readFileSync(depFile, "utf8");
    rmSync(depFile);
    symlinkSync(join(base, "missing-target"), depFile);
    assert.match(spawnSync("bash", [join(pkg, "install.sh"), target, "--doctor"], { encoding: "utf8", env }).stderr, /symlink\/non-file rejected/);
    assert.match(spawnSync("bash", [join(pkg, "install.sh"), target, "--uninstall"], { encoding: "utf8", env }).stderr, /symlink\/non-file at managed path/);
    rmSync(depFile);
    writeFileSync(depFile, origDep);

    // Corrupt install.json fails --doctor cleanly without crashing.
    const recPath = join(target, ".itp/install.json");
    const origRec = readFileSync(recPath, "utf8");
    writeFileSync(recPath, "{not json");
    const corrupt = spawnSync("bash", [join(pkg, "install.sh"), target, "--doctor"], { encoding: "utf8", env });
    assert.equal(corrupt.status, 1);
    assert.match(corrupt.stderr, /invalid install record/);
    assert.doesNotMatch(corrupt.stderr, /SyntaxError:/);

    // Missing install.json warns and still rejects symlinked agent files.
    rmSync(recPath);
    symlinkSync(join(base, "missing-agent"), join(target, ".opencode/agents/evil.md"));
    const noRec = spawnSync("bash", [join(pkg, "install.sh"), target, "--doctor"], { encoding: "utf8", env });
    assert.equal(noRec.status, 1);
    assert.match(noRec.stderr, /no install record/);
    assert.match(noRec.stderr, /agent "\.opencode\/agents\/evil\.md": symlink\/non-file rejected/);
    rmSync(join(target, ".opencode/agents/evil.md"));
    writeFileSync(recPath, origRec);

    // Missing skills.lock.json in fsRoot fails --doctor cleanly.
    const lockPath = join(pkg, "skills.lock.json");
    const origLock = readFileSync(lockPath, "utf8");
    rmSync(lockPath);
    const noLock = spawnSync("bash", [join(pkg, "install.sh"), target, "--doctor"], { encoding: "utf8", env });
    assert.equal(noLock.status, 1);
    assert.match(noLock.stderr, /cannot read skills\.lock\.json/);
    writeFileSync(lockPath, origLock);
  } finally { rmSync(base, { recursive: true, force: true }); }
});

test("uninstall preserves CRLF and blank lines in AGENTS.md and rejects malformed inline markers", async () => {
  const { base, pkg } = await makeSource();
  try {
    const home = join(base, "home"), target = join(base, "proj");
    mkdirSync(home); mkdirSync(target);
    const env = { ...process.env, HOME: home };
    const userContent = "# Personal\r\n\r\n\r\nKeep spacing.\r\n";
    writeFileSync(join(target, "AGENTS.md"), userContent);

    const inst = spawnSync("bash", [join(pkg, "install.sh"), target, "--skills-scope", "repo", "--strict"], { encoding: "utf8", env });
    assert.equal(inst.status, 0, inst.stdout + inst.stderr);

    // Inline marker should be rejected.
    const agentsPath = join(target, "AGENTS.md");
    const installedAgents = readFileSync(agentsPath, "utf8");
    writeFileSync(agentsPath, installedAgents.replace("<!-- idea-to-production:begin -->", "inline <!-- idea-to-production:begin -->"));
    const bad = spawnSync("bash", [join(pkg, "install.sh"), target, "--uninstall"], { encoding: "utf8", env });
    assert.equal(bad.status, 1);
    assert.match(bad.stderr, /malformed managed AGENTS\.md block/);

    // Restore valid markers -> uninstall preserves CRLF and user's triple newline.
    writeFileSync(agentsPath, installedAgents);
    const ok = spawnSync("bash", [join(pkg, "install.sh"), target, "--uninstall"], { encoding: "utf8", env });
    assert.equal(ok.status, 0, ok.stdout + ok.stderr);
    const after = readFileSync(agentsPath, "utf8");
    assert.equal(after, userContent);
  } finally { rmSync(base, { recursive: true, force: true }); }
});

test("install.sh install_upstream uses explicit $5 expected_sha parameter", () => {
  const script = readFileSync(join(ROOT, "install.sh"), "utf8");
  const fnMatch = script.match(/install_upstream\(\)\s*\{[\s\S]*?\n\}/);
  assert.ok(fnMatch, "install_upstream function must exist");
  assert.match(fnMatch[0], /local\s+id="\$1"\s+repo="\$2"\s+commit="\$3"\s+path="\$4"\s+expected="\$5"/);
  assert.match(fnMatch[0], /install_tree\s+"\$cache_dir"\s+"\$dest"\s+"\$expected"/);
  assert.doesNotMatch(fnMatch[0], /"\$sha"/);
});

test("install.sh upgrades preserve user AGENTS.md and .itp/run.md edits across global, repo, and scope switches", async () => {
  const v1 = await makeSource({ version: "1.0.0", skillBody: "v1\n", commit: "a".repeat(40) });
  const v2 = await makeSource({ version: "2.0.0", skillBody: "v2\n", commit: "b".repeat(40), extraAgent: true });
  try {
    for (const [initial, next] of [["global", "global"], ["repo", "repo"], ["repo", "global"], ["global", "repo"]]) {
      const home = join(v2.base, `home-${initial}-${next}`);
      const target = join(v2.base, `proj-${initial}-${next}`);
      mkdirSync(home); mkdirSync(target);
      const env = { ...process.env, HOME: home };
      const userAgents = "# Custom Repo Rules\nKeep me before.\n";
      writeFileSync(join(target, "AGENTS.md"), userAgents);

      const first = spawnSync("bash", [join(v1.pkg, "install.sh"), target, "--skills-scope", initial, "--checkpoints", "phase", "--strict"], { encoding: "utf8", env });
      assert.equal(first.status, 0, first.stdout + first.stderr);
      // Append user content after the managed block too.
      const afterInstall = readFileSync(join(target, "AGENTS.md"), "utf8") + "\nKeep me after.\n";
      writeFileSync(join(target, "AGENTS.md"), afterInstall);
      const ledgerPath = join(target, ".itp/run.md");
      const editedLedger = readFileSync(ledgerPath, "utf8") + "# custom user note\n";
      writeFileSync(ledgerPath, editedLedger);

      // Global upgrades require --refresh-upstream when shared skill content changes; repo-local unchanged owned skills auto-upgrade.
      const extraFlags = next === "global" && initial === "global" ? ["--refresh-upstream"] : [];
      const upgraded = spawnSync("bash", [join(v2.pkg, "install.sh"), target, "--skills-scope", next, "--checkpoints", "phase", "--strict", ...extraFlags], { encoding: "utf8", env });
      assert.equal(upgraded.status, 0, upgraded.stdout + upgraded.stderr);

      const agentsAfter = readFileSync(join(target, "AGENTS.md"), "utf8");
      assert.match(agentsAfter, /Keep me before/);
      assert.match(agentsAfter, /Keep me after/);
      assert.equal((agentsAfter.match(/idea-to-production:begin/g) || []).length, 1);
      assert.equal(readFileSync(ledgerPath, "utf8"), editedLedger);
      assert.equal(readFileSync(join(target, ".agents/skills/idea-to-production/VERSION"), "utf8").trim(), "2.0.0");
      assert.equal(existsSync(join(target, ".opencode/agents/third-agent.md")), true);

      const rec = JSON.parse(readFileSync(join(target, ".itp/install.json"), "utf8"));
      assert.equal(rec.frameworkVersion, "2.0.0");
      assert.equal(rec.scope, next);
      const depJson = JSON.parse(readFileSync(join(target, "dependency.json"), "utf8"));
      assert.equal(depJson.skills.sample.status, next === "repo" ? "installed-local" : "installed-global");

      if (initial === "global" && next === "repo") {
        // Switching global -> repo keeps the shared global copy and warns about duplicate collision.
        assert.equal(existsSync(join(home, ".agents/skills/sample/SKILL.md")), true);
        assert.equal(existsSync(join(target, ".agents/skills/sample/SKILL.md")), true);
        const doc = spawnSync("bash", [join(v2.pkg, "install.sh"), target, "--doctor", "--strict"], { encoding: "utf8", env });
        assert.equal(doc.status, 1);
        assert.match(doc.stderr, /duplicate skill "sample"/);
      } else {
        const doc = spawnSync("bash", [join(v2.pkg, "install.sh"), target, "--doctor", "--strict"], { encoding: "utf8", env });
        assert.equal(doc.status, 0, doc.stdout + doc.stderr);
        if (initial === "repo" && next === "global") {
          assert.equal(existsSync(join(target, ".agents/skills/sample")), false);
          assert.equal(existsSync(join(home, ".agents/skills/sample/SKILL.md")), true);
        }
      }
    }
  } finally {
    rmSync(v1.base, { recursive: true, force: true });
    rmSync(v2.base, { recursive: true, force: true });
  }
});
