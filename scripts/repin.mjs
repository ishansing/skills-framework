#!/usr/bin/env node
// Re-pin pinned skills to newer upstream commits.
//
// Usage:
//   node scripts/repin.mjs --all [--dry-run] [--security-report PATH]
//   node scripts/repin.mjs --id <skill> --commit <sha> [--dry-run]
//
// Exit codes: 0 done (or nothing to do); 1 fatal/API error; 3 drift/unverifiable, nothing written.
//
// All targets are fetched and validated before anything is written (all-or-nothing).
// Refuses renames: if an upstream skill's frontmatter name no longer matches its ID, stop.

import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, join, relative, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { checkEntry } from "./check-upstream.mjs";
import { fetchSkill } from "./fetch-skill.mjs";
import { dirHash, readSkillName } from "./skill-hash.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const LOCAL_SKILLS = join(ROOT, ".agents", "skills");

function usage() {
  console.error("usage: repin.mjs --all [--security-report PATH] | --id <skill> --commit <sha> [--dry-run]");
}

function parseArgs(argv) {
  const opts = { all: false, id: null, commit: null, dryRun: false, securityReport: null };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--all") opts.all = true;
    else if (arg === "--id") opts.id = argv[++i];
    else if (arg === "--commit") opts.commit = argv[++i];
    else if (arg === "--dry-run") opts.dryRun = true;
    else if (arg === "--security-report") opts.securityReport = argv[++i];
    else {
      console.error(`unknown option: ${arg}`);
      process.exit(2);
    }
  }
  if (!opts.all && !(opts.id && opts.commit)) {
    usage();
    process.exit(2);
  }
  return opts;
}

const SCRIPT_EXT_RE = /\.(sh|py|js|mjs|cjs|ts|rb|ps1|bat)$/i;
const BIDI_OR_CTRL_RE = /[\u200B-\u200F\u202A-\u202E\u2066-\u2069]/;
const URL_RE = /https?:\/\/[A-Za-z0-9._~:/?#[\]@!$&'()*+,;=%-]+/g;

function walkFiles(dir) {
  const map = new Map();
  if (!existsSync(dir)) return map;
  (function walk(d) {
    for (const entry of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, entry.name);
      if (entry.isDirectory()) walk(p);
      else if (entry.isFile()) map.set(relative(dir, p).split(sep).join("/"), readFileSync(p));
    }
  })(dir);
  return map;
}

function extractAllowedTools(buf) {
  if (!buf) return "";
  const fm = buf.toString("utf8").match(/^---\r?\n([\s\S]*?)\r?\n---/)?.[1] ?? "";
  return fm.match(/^allowed-tools:\s*(.+)$/m)?.[1]?.trim() ?? "";
}

export function summarizeSecurityDiff(oldDir, newDir) {
  const oldFiles = walkFiles(oldDir);
  const newFiles = walkFiles(newDir);
  const scripts = [];
  const urls = new Set();
  const unicode = [];
  const oldUrls = new Set();
  for (const buf of oldFiles.values()) {
    for (const u of buf.toString("utf8").match(URL_RE) ?? []) oldUrls.add(u);
  }
  for (const [rel, buf] of newFiles) {
    const prev = oldFiles.get(rel);
    if (!prev || !prev.equals(buf)) {
      if (SCRIPT_EXT_RE.test(rel)) scripts.push(prev ? `modified:${rel}` : `added:${rel}`);
      const text = buf.toString("utf8");
      if (BIDI_OR_CTRL_RE.test(text)) unicode.push(rel);
      for (const u of text.match(URL_RE) ?? []) {
        if (!oldUrls.has(u)) urls.add(u);
      }
    }
  }
  const oldTools = extractAllowedTools(oldFiles.get("SKILL.md"));
  const newTools = extractAllowedTools(newFiles.get("SKILL.md"));
  const toolsChanged = oldTools !== newTools ? { from: oldTools || "(none)", to: newTools || "(none)" } : null;
  return { scripts, toolsChanged, newUrls: [...urls].sort(), unicode };
}

function statuses(root) {
  const dep = readFileSync(join(root, "dependency.md"), "utf8");
  const map = new Map();
  for (const line of dep.split("\n")) {
    if (!line.startsWith("|")) continue;
    const cells = line.split("|").map((c) => c.trim());
    if (cells.length < 6) continue;
    const [, id, , , status] = cells;
    if (!id || id === "Skill ID" || id.startsWith("---")) continue;
    map.set(id, status);
  }
  return map;
}

export function assertSkillIdentity(entry, source) {
  if (entry.updateMode === "vendor-file") {
    if (!existsSync(source)) throw new Error(`${entry.id}: source has no ${entry.sourcePath}`);
    return;
  }
  const name = readSkillName(join(source, "SKILL.md"));
  if (name !== entry.id) {
    throw new Error(`${entry.id}: upstream skill name is "${name}"; rename/adaptation needed`);
  }
}

function stage(entry, commit) {
  const cacheDir = fetchSkill(entry.repo, commit);
  const source = entry.updateMode === "vendor-file"
    ? join(cacheDir, entry.sourcePath)
    : join(cacheDir, entry.path);
  if (!existsSync(source)) {
    const what = entry.updateMode === "vendor-file" ? entry.sourcePath : entry.path;
    throw new Error(`${entry.id}: ${entry.repo}@${commit.slice(0, 12)} has no ${what}`);
  }
  assertSkillIdentity(entry, source);
  return source;
}

function apply(entry, commit, source) {
  let hash;
  if (entry.updateMode === "vendor-file") {
    const localDir = join(ROOT, entry.path);
    mkdirSync(localDir, { recursive: true });
    cpSync(source, join(localDir, basename(entry.sourcePath)));
    hash = dirHash(localDir);
  } else if (entry.vendored) {
    const localDir = join(LOCAL_SKILLS, entry.id);
    rmSync(localDir, { recursive: true, force: true });
    cpSync(source, localDir, { recursive: true });
    hash = dirHash(localDir);
  } else {
    hash = dirHash(source);
  }
  return hash;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const lockPath = join(ROOT, "skills.lock.json");
  const lock = JSON.parse(readFileSync(lockPath, "utf8"));
  const deps = statuses(ROOT);
  const byId = new Map(lock.skills.map((s) => [s.id, s]));

  let targets;
  if (opts.all) {
    const results = [];
    for (const entry of lock.skills) {
      if (entry.updateMode === "manual") {
        console.log(`skip ${entry.id}: manual adaptation; use reviewed maintenance`);
      } else results.push(await checkEntry(entry));
    }
    const errors = results.filter((r) => r.status === "error");
    if (errors.length) {
      console.error("Upstream check failed:");
      for (const e of errors) console.error(`  ${e.id}: ${e.status}${e.note ? ` - ${e.note}` : ""}`);
      process.exit(1);
    }
    const blocking = results.filter((r) => ["drift", "unverifiable"].includes(r.status));
    if (blocking.length) {
      console.error("Cannot re-pin; manual adaptation needed:");
      for (const b of blocking) console.error(`  ${b.id}: ${b.status}${b.note ? ` - ${b.note}` : ""}`);
      process.exit(3);
    }
    targets = results
      .filter((r) => r.status === "updated")
      .map((r) => ({ entry: byId.get(r.id), commit: r.latest }));
    if (targets.length === 0) {
      console.log("All automatically repinnable skills are current; nothing to re-pin.");
      return;
    }
  } else {
    const entry = byId.get(opts.id);
    if (!entry) {
      console.error(`unknown skill id: ${opts.id}`);
      process.exit(1);
    }
    targets = [{ entry, commit: opts.commit }];
  }

  const changes = [];
  for (const { entry, commit } of targets) {
    if (entry.updateMode === "manual") {
      throw new Error(`${entry.id}: manual adaptation; review upstream and update the local bundle/hash explicitly`);
    }
    const status = deps.get(entry.id);
    if (status !== "installed-global" && status !== "vendored-pinned") {
      console.error(`${entry.id}: dependency.md status is "${status ?? "missing"}", refusing to re-pin`);
      process.exit(1);
    }
    if (commit === entry.commit) {
      console.log(`${entry.id}: already at ${commit.slice(0, 12)}`);
      continue;
    }
    changes.push({ entry, commit, source: stage(entry, commit) });
  }

  if (changes.length === 0) {
    console.log("Nothing to do.");
    return;
  }

  const securityLines = [];
  for (const { entry, commit, source } of changes) {
    let oldSource = null;
    try {
      const oldCache = fetchSkill(entry.repo, entry.commit);
      oldSource = entry.updateMode === "vendor-file" ? join(oldCache, entry.sourcePath) : join(oldCache, entry.path);
    } catch {
      // Skip diffing against oldDir when old commit isn't available locally.
    }
    const sec = oldSource && existsSync(oldSource) && entry.updateMode !== "vendor-file" ? summarizeSecurityDiff(oldSource, source) : null;
    if (sec && (sec.scripts.length || sec.toolsChanged || sec.newUrls.length || sec.unicode.length)) {
      const flags = [];
      if (sec.scripts.length) flags.push(`scripts: ${sec.scripts.join(", ")}`);
      if (sec.toolsChanged) flags.push(`allowed-tools: ${sec.toolsChanged.from} -> ${sec.toolsChanged.to}`);
      if (sec.newUrls.length) flags.push(`new URLs (${sec.newUrls.length}): ${sec.newUrls.slice(0, 5).join(", ")}`);
      if (sec.unicode.length) flags.push(`bidi/control Unicode in: ${sec.unicode.join(", ")}`);
      securityLines.push(`- **${entry.id}**: ${flags.join("; ")}`);
    }
    if (opts.dryRun) {
      console.log(`[dry-run] ${entry.id}: ${entry.commit.slice(0, 12)} -> ${commit.slice(0, 12)}`);
      continue;
    }
    const previous = { commit: entry.commit, hash: entry.contentSha256 };
    const hash = apply(entry, commit, source);
    entry.commit = commit;
    entry.contentSha256 = hash;
    console.log(
      `${entry.id}: ${previous.commit.slice(0, 12)} -> ${commit.slice(0, 12)} ` +
        `(${previous.hash.slice(0, 12)} -> ${hash.slice(0, 12)})`
    );
  }
  if (opts.securityReport) {
    const body = securityLines.length
      ? `### Security diff summary\n\n${securityLines.join("\n")}\n`
      : `### Security diff summary\n\nNo new scripts, \`allowed-tools\` changes, external URLs, or hidden Unicode detected.\n`;
    writeFileSync(opts.securityReport, body);
  }

  if (!opts.dryRun) {
    writeFileSync(lockPath, JSON.stringify(lock, null, 2) + "\n");
    console.log("\nskills.lock.json updated. Run `bash install.sh --refresh-upstream` to materialize global installs.");
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(`repin: ${err.message}`);
    process.exit(1);
  });
}
