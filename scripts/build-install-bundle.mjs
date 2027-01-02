#!/usr/bin/env node
import { cpSync, existsSync, lstatSync, realpathSync, readdirSync, readFileSync, writeFileSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, resolve, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { fetchSkill } from "./fetch-skill.mjs";
import { dirHash } from "./skill-hash.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const sha = (file) => createHash("sha256").update(readFileSync(file)).digest("hex");
function files(directory) {
  return readdirSync(directory).flatMap((name) => {
    const path = join(directory, name), info = lstatSync(path);
    if (info.isSymbolicLink() || !info.isFile() && !info.isDirectory()) throw new Error(`unsupported distribution entry: ${path}`);
    return info.isDirectory() ? files(path) : [path];
  });
}
export function verifyDistribution(root) {
  const present = files(root);
  const manifest = JSON.parse(readFileSync(join(root, "distribution.json"), "utf8"));
  if (manifest.version !== 1 || !manifest.files || manifest.frameworkVersion !== readFileSync(join(root, "VERSION"), "utf8").trim()) throw new Error("invalid distribution manifest");
  for (const [path, expected] of Object.entries(manifest.files)) {
    if (path.startsWith("/") || path.split("/").some(p => !p || p === ".." || p === ".")) throw new Error("unsafe distribution path");
    if (!existsSync(join(root, path)) || sha(join(root, path)) !== expected) throw new Error(`distribution integrity mismatch: ${path}`);
  }
  for (const path of present) if (relative(root, path) !== "distribution.json" && !manifest.files[relative(root, path)]) throw new Error("unexpected distribution file");
  return manifest;
}
const REPO_LICENSES = {
  "mattpocock/skills": "MIT",
  "obra/superpowers": "MIT",
  "anthropics/skills": "Apache-2.0",
  "trailofbits/skills": "CC-BY-SA-4.0",
  "vercel-labs/agent-skills": "MIT",
  "vercel-labs/web-interface-guidelines": "MIT",
  "github/awesome-copilot": "MIT",
  "openai/skills": "Apache-2.0",
  "currents-dev/playwright-best-practices-skill": "MIT",
  "t3dotgg/tstack": "MIT",
};

export function buildSbom({ root = ROOT, bundle, version, lock, repo = "ishansing/skills-framework" }) {
  const created = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
  const rootId = "SPDXRef-Package-idea-to-production";
  const packages = [
    {
      name: "idea-to-production",
      SPDXID: rootId,
      versionInfo: version,
      downloadLocation: `https://github.com/${repo}/releases/tag/v${version}`,
      filesAnalyzed: false,
      licenseConcluded: "MIT",
      licenseDeclared: "MIT",
      copyrightText: "Copyright (c) 2026 ishansing",
    },
    ...lock.skills.map((s) => {
      const lic = REPO_LICENSES[s.repo] || "NOASSERTION";
      const adapted = s.updateMode === "manual" || s.updateMode === "vendor-file";
      return {
        name: `skill:${s.id}`,
        SPDXID: `SPDXRef-skill-${s.id}`,
        versionInfo: s.commit,
        downloadLocation: adapted ? "NOASSERTION" : `https://github.com/${s.repo}`,
        filesAnalyzed: false,
        licenseConcluded: "NOASSERTION",
        licenseDeclared: lic,
        copyrightText: "NOASSERTION",
        checksums: [{ algorithm: "SHA256", checksumValue: s.contentSha256 }],
      };
    }),
  ];
  const AGENT_NOTICES = {
    "adversarial-modeler.md": { license: "CC-BY-SA-4.0", copyright: "Trail of Bits" },
    "function-analyzer.md": { license: "CC-BY-SA-4.0", copyright: "Trail of Bits" },
  };
  const agentsDir = join(bundle, ".opencode/agents");
  if (existsSync(agentsDir)) {
    for (const name of readdirSync(agentsDir).filter((n) => n.endsWith(".md")).sort()) {
      const file = join(agentsDir, name);
      const notice = AGENT_NOTICES[name] || { license: "NOASSERTION", copyright: "NOASSERTION" };
      packages.push({
        name: `opencode-agent:${name}`,
        SPDXID: `SPDXRef-agent-${name.replace(/[^A-Za-z0-9.-]/g, "-")}`,
        versionInfo: version,
        downloadLocation: "NOASSERTION",
        filesAnalyzed: false,
        licenseConcluded: "NOASSERTION",
        licenseDeclared: notice.license,
        copyrightText: notice.copyright,
        checksums: [{ algorithm: "SHA256", checksumValue: sha(file) }],
      });
    }
  }
  const notices = join(bundle, "THIRD_PARTY_NOTICES.md");
  if (existsSync(notices)) {
    packages.push({
      name: "THIRD_PARTY_NOTICES.md",
      SPDXID: "SPDXRef-notices",
      versionInfo: version,
      downloadLocation: "NOASSERTION",
      filesAnalyzed: false,
      licenseConcluded: "NOASSERTION",
      licenseDeclared: "NOASSERTION",
      copyrightText: "NOASSERTION",
      checksums: [{ algorithm: "SHA256", checksumValue: sha(notices) }],
    });
  }
  return {
    spdxVersion: "SPDX-2.3",
    dataLicense: "CC0-1.0",
    SPDXID: "SPDXRef-DOCUMENT",
    name: `idea-to-production-v${version}`,
    documentNamespace: `https://github.com/${repo}/releases/tag/v${version}`,
    creationInfo: { created, creators: ["Tool: build-install-bundle.mjs"] },
    documentDescribes: [rootId],
    packages,
    relationships: packages.slice(1).map((p) => ({
      spdxElementId: rootId,
      relationshipType: "CONTAINS",
      relatedSpdxElement: p.SPDXID,
    })),
  };
}

export async function buildDistribution({ root = ROOT, output, fetchRepository = fetchSkill }) {
  const version = readFileSync(join(root, "VERSION"), "utf8").trim();
  if (!/^\d+\.\d+\.\d+$/.test(version) || !output) throw new Error("valid VERSION and output directory required");
  const archiveName = `idea-to-production-v${version}.tar.gz`;
  const sbomName = `idea-to-production-v${version}.sbom.spdx.json`;
  mkdirSync(output, { recursive: true });
  for (const name of [archiveName, sbomName, "SHA256SUMS", "bootstrap.sh"]) if (existsSync(join(output, name))) throw new Error(`release asset already exists: ${name}`);
  const stage = mkdtempSync(join(tmpdir(), "itp-release-")), bundle = join(stage, "idea-to-production");
  mkdirSync(bundle);
  try {
    const scripts = ["skill-hash.mjs", "generate-dependency-json.mjs", "fetch-skill.mjs", "check-framework-version.mjs", "install-config.mjs", "install-lifecycle.mjs", "itp-gate.mjs", "build-install-bundle.mjs", "check-pr-arg.mjs"];
    const paths = ["install.sh", "VERSION", "LICENSE", "README.md", "dependency.md", "dependency.json", "skills.lock.json", ".agents/skills", "tests/skills/check-contracts.mjs", ...scripts.map(s => `scripts/${s}`)];
    if (existsSync(join(root, "THIRD_PARTY_NOTICES.md"))) paths.push("THIRD_PARTY_NOTICES.md");
    if (existsSync(join(root, ".opencode/agents"))) paths.push(".opencode/agents");
    if (existsSync(join(root, "examples/hooks"))) paths.push("examples/hooks");
    for (const path of paths) {
      const source = join(root, path);
      if (lstatSync(source).isDirectory()) files(source);
      else if (!lstatSync(source).isFile()) throw new Error(`invalid release source ${path}`);
      cpSync(source, join(bundle, path), { recursive: true });
    }
    const lock = JSON.parse(readFileSync(join(root, "skills.lock.json"), "utf8"));
    for (const entry of lock.skills) {
      if (entry.vendored) {
        if (dirHash(join(bundle, ".agents/skills", entry.id)) !== entry.contentSha256) throw new Error(`vendored hash mismatch: ${entry.id}`);
        continue;
      }
      if (!/^[a-z0-9-]+$/.test(entry.id) || !/^[\w.-]+\/[\w.-]+$/.test(entry.repo) || !/^[a-f0-9]{40}$/.test(entry.commit) || entry.path.startsWith("/") || entry.path.split("/").some(p => !p || p === "..")) throw new Error("invalid lock entry for packaging");
      const cache = await fetchRepository(entry.repo, entry.commit), source = join(cache, entry.path);
      files(source);
      if (dirHash(source) !== entry.contentSha256) throw new Error(`upstream hash mismatch: ${entry.id}`);
      cpSync(source, join(bundle, "upstream", entry.id), { recursive: true });
    }
    const manifest = { version: 1, frameworkVersion: version, files: Object.fromEntries(files(bundle).sort().map(path => [relative(bundle, path), sha(path)])) };
    writeFileSync(join(bundle, "distribution.json"), JSON.stringify(manifest, null, 2) + "\n");
    verifyDistribution(bundle);
    const outDir = resolve(output);
    execFileSync("tar", ["czf", join(outDir, archiveName), "-C", stage, "idea-to-production"], { timeout: 120_000 });
    cpSync(join(root, "bootstrap.sh"), join(outDir, "bootstrap.sh"));
    const sbom = buildSbom({ root, bundle, version, lock, repo: process.env.GITHUB_REPOSITORY || "ishansing/skills-framework" });
    writeFileSync(join(outDir, sbomName), JSON.stringify(sbom, null, 2) + "\n");
    writeFileSync(
      join(outDir, "SHA256SUMS"),
      `${sha(join(outDir, archiveName))}  ${archiveName}\n${sha(join(outDir, "bootstrap.sh"))}  bootstrap.sh\n${sha(join(outDir, sbomName))}  ${sbomName}\n`
    );
    return { version, archive: join(outDir, archiveName), sbom: join(outDir, sbomName), skills: lock.skills.length };
  } finally { rmSync(stage, { recursive: true, force: true }); }
}
const isMain = (() => { try { return !!process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href; } catch { return false; } })();
if (isMain) {
  if (process.argv[2] === "--verify") { verifyDistribution(resolve(process.argv[3])); console.log("Distribution integrity verified."); }
  else buildDistribution({ output: process.argv[2] && resolve(process.argv[2]) }).then(result => console.log(JSON.stringify(result))).catch(error => { console.error(error.message); process.exitCode = 1; });
}
