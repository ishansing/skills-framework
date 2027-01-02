import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { fetchSkill } from "../../scripts/fetch-skill.mjs";
import { summarizeSecurityDiff } from "../../scripts/repin.mjs";
import { buildDistribution } from "../../scripts/build-install-bundle.mjs";
import { dirHash } from "../../scripts/skill-hash.mjs";
import { buildRegistry } from "../../scripts/generate-dependency-json.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));

test("fetchSkill rejects malformed repository and commit inputs before invoking git", () => {
  const base = mkdtempSync(join(tmpdir(), "itp-fetch-val-"));
  try {
    const bin = join(base, "bin"), called = join(base, "git-called");
    mkdirSync(bin);
    writeFileSync(join(bin, "git"), '#!/bin/sh\n: > "$GIT_CALLED"\nexit 99\n', { mode: 0o755 });
    const env = { ...process.env, PATH: `${bin}:${process.env.PATH}`, GIT_CALLED: called };
    for (const badRepo of ["no-slash", "../evil/repo", "owner/repo;rm", "a/b/c"]) {
      assert.throws(() => fetchSkill(badRepo, "a".repeat(40), { root: base, env }), /invalid repository/);
    }
    for (const badCommit of ["main", "HEAD", "a".repeat(39), "g".repeat(40)]) {
      assert.throws(() => fetchSkill("owner/repo", badCommit, { root: base, env }), /invalid commit/);
    }
    assert.equal(existsSync(called), false);
  } finally { rmSync(base, { recursive: true, force: true }); }
});

function repinFixture(fakeApiBody) {
  const base = mkdtempSync(join(tmpdir(), "itp-repin-exit-"));
  cpSync(join(ROOT, "scripts"), join(base, "scripts"), { recursive: true });
  const lock = JSON.stringify({
    skills: [{ id: "sample", repo: "acme/skills", commit: "a".repeat(40), path: "skills/sample", contentSha256: "0".repeat(64), invocationClass: "model" }],
  });
  writeFileSync(join(base, "skills.lock.json"), lock);
  writeFileSync(join(base, "dependency.md"), "| sample | acme/skills | model | installed-global | itp-implement |\n");
  const bin = join(base, "bin"); mkdirSync(bin);
  writeFileSync(join(bin, "gh"), "#!/bin/sh\nexit 1\n", { mode: 0o755 });
  writeFileSync(join(base, "fake-api.mjs"), fakeApiBody);
  const run = spawnSync(process.execPath, ["--import", join(base, "fake-api.mjs"), join(base, "scripts/repin.mjs"), "--all"], {
    encoding: "utf8", env: { ...process.env, GITHUB_TOKEN: "", GH_TOKEN: "", PATH: `${bin}:${process.env.PATH}` },
  });
  return { base, lock, run };
}

test("repin --all exits 1 on API/rate-limit errors and 3 on upstream drift", () => {
  const errCase = repinFixture(`
    globalThis.fetch = async () => new Response("rate limit", { status: 403, statusText: "Forbidden" });
  `);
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
  `);
  try {
    assert.equal(driftCase.run.status, 3, driftCase.run.stdout + driftCase.run.stderr);
    assert.match(driftCase.run.stderr, /manual adaptation needed/);
    assert.equal(readFileSync(join(driftCase.base, "skills.lock.json"), "utf8"), driftCase.lock);
  } finally { rmSync(driftCase.base, { recursive: true, force: true }); }
});

test("summarizeSecurityDiff flags scripts, allowed-tools changes, new URLs, and hidden Unicode", () => {
  const base = mkdtempSync(join(tmpdir(), "itp-secdiff-"));
  try {
    const oldDir = join(base, "old"), newDir = join(base, "new");
    mkdirSync(oldDir); mkdirSync(join(newDir, "scripts"), { recursive: true });
    writeFileSync(join(oldDir, "SKILL.md"), "---\nname: x\nallowed-tools: Read\n---\nhttps://example.com/old\n");
    writeFileSync(join(newDir, "SKILL.md"), "---\nname: x\nallowed-tools: Read Bash\n---\nhttps://example.com/old https://evil.example/new\u202E\n");
    writeFileSync(join(newDir, "scripts/run.sh"), "#!/bin/sh\necho hi\n");
    const diff = summarizeSecurityDiff(oldDir, newDir);
    assert.deepEqual(diff.scripts, ["added:scripts/run.sh"]);
    assert.deepEqual(diff.toolsChanged, { from: "Read", to: "Read Bash" });
    assert.deepEqual(diff.newUrls, ["https://evil.example/new"]);
    assert.deepEqual(diff.unicode, ["SKILL.md"]);
  } finally { rmSync(base, { recursive: true, force: true }); }
});

test("buildDistribution includes THIRD_PARTY_NOTICES.md when present", async () => {
  const base = mkdtempSync(join(tmpdir(), "itp-notices-"));
  try {
    const source = join(base, "source"), upstream = join(base, "upstream"), out = join(base, "out");
    mkdirSync(join(source, ".agents/skills/idea-to-production"), { recursive: true });
    writeFileSync(join(source, ".agents/skills/idea-to-production/SKILL.md"), "---\nname: idea-to-production\ndescription: Root\nmetadata:\n  invocation-class: user\n---\n");
    mkdirSync(join(upstream, "skills/s"), { recursive: true });
    writeFileSync(join(upstream, "skills/s/SKILL.md"), "---\nname: s\ndescription: S\n---\n");
    const dep = "# Map\n\n| Skill ID | Source | Invocation class | Status | Used by |\n|---|---|---|---|---|\n| s | acme/skills | model | installed-global | none |\n";
    writeFileSync(join(source, "dependency.md"), dep);
    writeFileSync(join(source, "dependency.json"), JSON.stringify(buildRegistry(dep)));
    writeFileSync(join(source, "skills.lock.json"), JSON.stringify({ version: 1, skills: [{ id: "s", repo: "acme/skills", commit: "a".repeat(40), path: "skills/s", contentSha256: dirHash(join(upstream, "skills/s")), invocationClass: "model" }] }));
    for (const f of ["VERSION", "LICENSE", "README.md", "THIRD_PARTY_NOTICES.md"]) writeFileSync(join(source, f), f === "VERSION" ? "1.0.0\n" : "ok\n");
    for (const f of ["install.sh", "bootstrap.sh"]) cpSync(join(ROOT, f), join(source, f));
    cpSync(join(ROOT, "scripts"), join(source, "scripts"), { recursive: true });
    mkdirSync(join(source, "tests/skills"), { recursive: true });
    cpSync(join(ROOT, "tests/skills/check-contracts.mjs"), join(source, "tests/skills/check-contracts.mjs"));
    const res = await buildDistribution({ root: source, output: out, fetchRepository: () => upstream });
    const list = spawnSync("tar", ["tzf", res.archive], { encoding: "utf8" }).stdout;
    assert.match(list, /idea-to-production\/THIRD_PARTY_NOTICES\.md/);
  } finally { rmSync(base, { recursive: true, force: true }); }
});
