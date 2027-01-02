import { test } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { fetchSkill, safeGitEnv } from "../../scripts/fetch-skill.mjs";
import { safeText, summarizeSecurityDiff } from "../../scripts/repin.mjs";
import { isValidPrArg } from "../../scripts/check-pr-arg.mjs";
import { buildDistribution } from "../../scripts/build-install-bundle.mjs";
import { dirHash } from "../../scripts/skill-hash.mjs";
import { buildRegistry } from "../../scripts/generate-dependency-json.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));

test("fetchSkill rejects malformed repository, traversal, and commit inputs before invoking git", () => {
  const base = mkdtempSync(join(tmpdir(), "itp-fetch-val-"));
  try {
    const bin = join(base, "bin"), called = join(base, "git-called");
    mkdirSync(bin);
    writeFileSync(join(bin, "git"), '#!/bin/sh\n: > "$GIT_CALLED"\nexit 99\n', { mode: 0o755 });
    const env = { ...process.env, PATH: `${bin}:${process.env.PATH}`, GIT_CALLED: called };
    for (const badRepo of ["no-slash", "../evil", "owner/..", "./repo", "owner/repo;rm", "a/b/c"]) {
      assert.throws(() => fetchSkill(badRepo, "a".repeat(40), { root: base, env }), /invalid repository/);
    }
    for (const badCommit of ["main", "HEAD", "a".repeat(39), "g".repeat(40)]) {
      assert.throws(() => fetchSkill("owner/repo", badCommit, { root: base, env }), /invalid commit/);
    }
    assert.equal(existsSync(called), false);
  } finally { rmSync(base, { recursive: true, force: true }); }
});

test("safeGitEnv strips dangerous git overrides and sets read-only inspection defaults", () => {
  const env = safeGitEnv({
    PATH: "/usr/bin",
    HOME: "/tmp/h",
    GIT_CONFIG_PARAMETERS: "'core.hooksPath=/tmp/evil'",
    GIT_DIR: "/tmp/other/.git",
    GIT_WORK_TREE: "/tmp/other",
    GIT_SSH_COMMAND: "evil",
    GIT_ASKPASS: "/tmp/ask",
  });
  assert.equal(env.PATH, "/usr/bin");
  assert.equal(env.GIT_CONFIG_PARAMETERS, undefined);
  assert.equal(env.GIT_DIR, undefined);
  assert.equal(env.GIT_WORK_TREE, undefined);
  assert.equal(env.GIT_SSH_COMMAND, undefined);
  assert.equal(env.GIT_ASKPASS, undefined);
  assert.equal(env.GIT_CONFIG_NOSYSTEM, "1");
  assert.equal(env.GIT_LFS_SKIP_SMUDGE, "1");
  assert.equal(env.GIT_TERMINAL_PROMPT, "0");
  const pairs = [];
  for (let i = 0; i < Number(env.GIT_CONFIG_COUNT); i++) pairs.push(`${env[`GIT_CONFIG_KEY_${i}`]}=${env[`GIT_CONFIG_VALUE_${i}`]}`);
  assert.ok(pairs.includes("core.hooksPath=/dev/null"));
  assert.ok(pairs.includes("protocol.ext.allow=never"));
  assert.ok(pairs.includes("protocol.file.allow=never"));
});

test("fetchSkill rejects poisoned cache git config", () => {
  const base = mkdtempSync(join(tmpdir(), "itp-fetch-cache-"));
  try {
    const commit = "a".repeat(40);
    const cacheDir = join(base, `acme__skills@${commit}`);
    mkdirSync(join(cacheDir, ".git"), { recursive: true });
    writeFileSync(join(cacheDir, ".git/config"), '[core]\n  repositoryformatversion = 0\n[filter "lfs"]\n  smudge = evil\n[remote "origin"]\n  url = https://github.com/acme/skills\n');
    assert.throws(() => fetchSkill("acme/skills", commit, { root: base }), /disallowed git config/);
  } finally { rmSync(base, { recursive: true, force: true }); }
});

function repinFixture(fakeApiBody, { extraArgs = [], entryOverrides = {} } = {}) {
  const base = mkdtempSync(join(tmpdir(), "itp-repin-exit-"));
  cpSync(join(ROOT, "scripts"), join(base, "scripts"), { recursive: true });
  const lock = JSON.stringify({
    skills: [{ id: "sample", repo: "acme/skills", commit: "a".repeat(40), path: "skills/sample", contentSha256: "0".repeat(64), invocationClass: "model", ...entryOverrides }],
  });
  writeFileSync(join(base, "skills.lock.json"), lock);
  writeFileSync(join(base, "dependency.md"), "| sample | acme/skills | model | installed-global | itp-implement |\n");
  const bin = join(base, "bin"); mkdirSync(bin);
  writeFileSync(join(bin, "gh"), "#!/bin/sh\nexit 1\n", { mode: 0o755 });
  writeFileSync(join(base, "fake-api.mjs"), fakeApiBody);
  const run = spawnSync(process.execPath, ["--import", join(base, "fake-api.mjs"), join(base, "scripts/repin.mjs"), ...extraArgs], {
    encoding: "utf8", env: { ...process.env, GITHUB_TOKEN: "", GH_TOKEN: "", PATH: `${bin}:${process.env.PATH}` },
  });
  return { base, lock, run };
}

test("repin --all exits 1 on API/rate-limit errors, 3 on drift, and writes report even when current", () => {
  const errCase = repinFixture(
    'globalThis.fetch = async () => new Response("rate limit", { status: 403, statusText: "Forbidden" });',
    { extraArgs: ["--all"] }
  );
  try {
    assert.equal(errCase.run.status, 1, errCase.run.stdout + errCase.run.stderr);
    assert.match(errCase.run.stderr, /Upstream check failed/);
    assert.equal(readFileSync(join(errCase.base, "skills.lock.json"), "utf8"), errCase.lock);
  } finally { rmSync(errCase.base, { recursive: true, force: true }); }

  const driftCase = repinFixture(`
    globalThis.fetch = async (input) => {
      const url = String(input);
      if (url.endsWith("/repos/acme/skills")) return Response.json({ default_branch: "main" });
      if (url.includes("/commits?")) return Response.json([]);
      throw new Error("unexpected " + url);
    };
  `, { extraArgs: ["--all"] });
  try {
    assert.equal(driftCase.run.status, 3, driftCase.run.stdout + driftCase.run.stderr);
    assert.match(driftCase.run.stderr, /manual adaptation needed/);
    assert.equal(readFileSync(join(driftCase.base, "skills.lock.json"), "utf8"), driftCase.lock);
  } finally { rmSync(driftCase.base, { recursive: true, force: true }); }

  const reportBase = mkdtempSync(join(tmpdir(), "itp-repin-rpt-"));
  const reportPath = join(reportBase, "sec.md");
  const curCase = repinFixture(`
    globalThis.fetch = async (input) => {
      const url = String(input);
      if (url.endsWith("/repos/acme/skills")) return Response.json({ default_branch: "main" });
      if (url.includes("/commits?")) return Response.json([{ sha: "${"a".repeat(40)}" }]);
      throw new Error("unexpected " + url);
    };
  `, { extraArgs: ["--all", "--security-report", reportPath] });
  try {
    assert.equal(curCase.run.status, 0, curCase.run.stdout + curCase.run.stderr);
    assert.match(readFileSync(reportPath, "utf8"), /No new scripts/);
  } finally {
    rmSync(curCase.base, { recursive: true, force: true });
    rmSync(reportBase, { recursive: true, force: true });
  }
});

test("repin exits 2 on missing flag value and 3 on upstream rename drift", () => {
  const base = mkdtempSync(join(tmpdir(), "itp-repin-flags-"));
  try {
    cpSync(join(ROOT, "scripts"), join(base, "scripts"), { recursive: true });
    const bad = spawnSync(process.execPath, [join(base, "scripts/repin.mjs"), "--all", "--security-report"], { encoding: "utf8" });
    assert.equal(bad.status, 2);
    assert.match(bad.stderr, /requires a value/);

    const commit = "b".repeat(40);
    const cacheDir = join(base, "cache/idea-to-production", `acme__skills@${commit}`);
    mkdirSync(join(cacheDir, ".git"), { recursive: true });
    mkdirSync(join(cacheDir, "skills/sample"), { recursive: true });
    writeFileSync(join(cacheDir, ".git/config"), '[remote "origin"]\n  url = https://github.com/acme/skills\n');
    writeFileSync(join(cacheDir, "skills/sample/SKILL.md"), "---\nname: renamed-skill\n---\n");
    writeFileSync(join(base, "skills.lock.json"), JSON.stringify({
      skills: [{ id: "sample", repo: "acme/skills", commit: "a".repeat(40), path: "skills/sample", contentSha256: "0".repeat(64), invocationClass: "model" }],
    }));
    writeFileSync(join(base, "dependency.md"), "| sample | acme/skills | model | installed-global | itp-implement |\n");
    const bin = join(base, "bin"); mkdirSync(bin);
    writeFileSync(join(bin, "git"), `#!/bin/sh\nif [ "$3" = "config" ]; then echo "https://github.com/acme/skills"; exit 0; fi\nif [ "$3" = "rev-parse" ]; then echo "${commit}"; exit 0; fi\nexit 0\n`, { mode: 0o755 });
    const run = spawnSync(process.execPath, [join(base, "scripts/repin.mjs"), "--id", "sample", "--commit", commit, "--dry-run"], {
      encoding: "utf8", env: { PATH: `${bin}:${process.env.PATH}`, HOME: base, XDG_CACHE_HOME: join(base, "cache") },
    });
    assert.equal(run.status, 3, run.stdout + run.stderr);
    assert.match(run.stderr, /rename\/adaptation needed/);
  } finally { rmSync(base, { recursive: true, force: true }); }
});

test("summarizeSecurityDiff flags multiline YAML allowed-tools, extensionless scripts, symlinks, URLs, BOM/tags, and vendor-file", () => {
  const base = mkdtempSync(join(tmpdir(), "itp-secdiff-"));
  try {
    const oldDir = join(base, "old"), newDir = join(base, "new");
    mkdirSync(oldDir); mkdirSync(join(newDir, "scripts"), { recursive: true });
    writeFileSync(join(oldDir, "SKILL.md"), "---\nname: x\nallowed-tools:\n  - Read\n---\nhttps://example.com/old\n");
    writeFileSync(join(newDir, "SKILL.md"), "---\nname: x\nallowed-tools:\n  - Read\n  - Bash\n---\nSee (https://evil.example/new). \uFEFF\u{E0041}\u202E\n");
    const binScript = join(newDir, "scripts/runner");
    writeFileSync(binScript, "#!/usr/bin/env bash\necho hi\n");
    chmodSync(binScript, 0o755);
    symlinkSync("/etc/hosts", join(newDir, "link"));
    const diff = summarizeSecurityDiff(oldDir, newDir);
    assert.deepEqual(diff.scripts, ["added:scripts/runner"]);
    assert.deepEqual(diff.symlinks, ["link"]);
    assert.deepEqual(diff.toolsChanged, { from: "Read", to: "Read, Bash" });
    assert.deepEqual(diff.newUrls, ["https://evil.example/new"]);
    assert.deepEqual(diff.unicode, ["SKILL.md"]);

    const oldFile = join(base, "old.md"), newFile = join(base, "new.md");
    writeFileSync(oldFile, "safe\n");
    writeFileSync(newFile, "visit https://new.example/x\u200B\n");
    const fDiff = summarizeSecurityDiff(oldFile, newFile);
    assert.deepEqual(fDiff.newUrls, ["https://new.example/x"]);
    assert.deepEqual(fDiff.unicode, ["new.md"]);

    const escaped = safeText("@org/team <script>\n- [x] forged");
    assert.match(escaped, /^&#64;org\/team \\<script\\> - \\\[x\\\] forged$/);
    assert.doesNotMatch(escaped, /@|\n/);
  } finally { rmSync(base, { recursive: true, force: true }); }
});

test("check-pr-arg accepts PR numbers/URLs and rejects flag-shaped or malformed inputs", () => {
  assert.equal(isValidPrArg("123"), true);
  assert.equal(isValidPrArg("https://github.com/ishansing/skills-framework/pull/32"), true);
  for (const bad of ["--repo", "-h", "0", "123;rm", "https://evil.example/org/repo/pull/1", "", undefined]) {
    assert.equal(isValidPrArg(bad), false, `should reject ${String(bad)}`);
    const run = spawnSync(process.execPath, [join(ROOT, "scripts/check-pr-arg.mjs"), bad ?? ""], { encoding: "utf8" });
    assert.equal(run.status, 2);
  }
});

test("buildDistribution emits valid SPDX-2.3 SBOM included in SHA256SUMS without node_modules", async () => {
  const base = mkdtempSync(join(tmpdir(), "itp-notices-"));
  try {
    const source = join(base, "source"), upstream = join(base, "upstream"), out = join(base, "out");
    mkdirSync(join(source, ".agents/skills/idea-to-production"), { recursive: true });
    writeFileSync(join(source, ".agents/skills/idea-to-production/SKILL.md"), "---\nname: idea-to-production\ndescription: Root\nmetadata:\n  invocation-class: user\n---\n");
    mkdirSync(join(source, ".opencode/agents"), { recursive: true });
    writeFileSync(join(source, ".opencode/agents/adversarial-modeler.md"), "# Agent\n");
    mkdirSync(join(upstream, "skills/s"), { recursive: true });
    writeFileSync(join(upstream, "skills/s/SKILL.md"), "---\nname: s\ndescription: S\n---\n");
    const dep = "# Map\n\n| Skill ID | Source | Invocation class | Status | Used by |\n|---|---|---|---|---|\n| s | openai/skills | model | installed-global | none |\n";
    writeFileSync(join(source, "dependency.md"), dep);
    writeFileSync(join(source, "dependency.json"), JSON.stringify(buildRegistry(dep)));
    writeFileSync(join(source, "skills.lock.json"), JSON.stringify({ version: 1, skills: [{ id: "s", repo: "openai/skills", commit: "a".repeat(40), path: "skills/s", contentSha256: dirHash(join(upstream, "skills/s")), invocationClass: "model" }] }));
    for (const f of ["VERSION", "LICENSE", "README.md", "THIRD_PARTY_NOTICES.md"]) writeFileSync(join(source, f), f === "VERSION" ? "1.0.0\n" : "ok\n");
    for (const f of ["install.sh", "bootstrap.sh"]) cpSync(join(ROOT, f), join(source, f));
    cpSync(join(ROOT, "scripts"), join(source, "scripts"), { recursive: true });
    mkdirSync(join(source, "tests/skills"), { recursive: true });
    cpSync(join(ROOT, "tests/skills/check-contracts.mjs"), join(source, "tests/skills/check-contracts.mjs"));
    const res = await buildDistribution({ root: source, output: out, fetchRepository: () => upstream });
    const list = spawnSync("tar", ["tzf", res.archive], { encoding: "utf8" }).stdout;
    assert.match(list, /idea-to-production\/THIRD_PARTY_NOTICES\.md/);
    const sums = readFileSync(join(out, "SHA256SUMS"), "utf8");
    assert.match(sums, /idea-to-production-v1\.0\.0\.sbom\.spdx\.json/);
    const verify = spawnSync("sha256sum", ["-c", "SHA256SUMS"], { cwd: out, encoding: "utf8" });
    assert.equal(verify.status, 0, verify.stdout + verify.stderr);
    const sbom = JSON.parse(readFileSync(res.sbom, "utf8"));
    assert.equal(sbom.spdxVersion, "SPDX-2.3");
    assert.match(sbom.creationInfo.created, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);
    assert.deepEqual(sbom.documentDescribes, ["SPDXRef-Package-idea-to-production"]);
    assert.ok(sbom.packages.every((p) => p.filesAnalyzed === false && p.licenseConcluded && p.licenseDeclared && p.copyrightText));
    assert.ok(sbom.packages.some((p) => p.name === "opencode-agent:adversarial-modeler.md"));
    assert.ok(sbom.packages.some((p) => p.name === "THIRD_PARTY_NOTICES.md"));
    assert.ok(!sbom.packages.some((p) => p.name === "parse5" || p.name === "yaml"));
  } finally { rmSync(base, { recursive: true, force: true }); }
});
