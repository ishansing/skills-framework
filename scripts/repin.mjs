#!/usr/bin/env node
// Re-pin pinned skills to newer upstream commits.
//
// Usage:
//   node scripts/repin.mjs --all [--dry-run] [--security-report PATH]
//   node scripts/repin.mjs --id <skill> --commit <sha> [--dry-run]
//
// Exit codes: 0 done (or nothing to do); 1 fatal/API error; 2 usage; 3 drift/unverifiable/rename, nothing written.
//
// All targets are fetched and validated before anything is written (all-or-nothing).
// Refuses renames and symlinks: if an upstream skill's frontmatter name no longer matches its ID, stop (exit 3).

import { cpSync, existsSync, lstatSync, mkdirSync, realpathSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, join, relative, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { checkEntry } from "./check-upstream.mjs";
import { fetchSkill } from "./fetch-skill.mjs";
import { dirHash, readSkillName } from "./skill-hash.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const LOCAL_SKILLS = join(ROOT, ".agents", "skills");

class DriftError extends Error {
  constructor(message) {
    super(message);
    this.exitCode = 3;
  }
}

export const safeText = (value) =>
  String(value ?? "")
    .replace(/[\\`*_{}[\]()<>!|#]/g, "\\$&")
    .replace(/@/g, "&#64;")
    .replace(/[\r\n]+/g, " ")
    .slice(0, 1500);

function usage() {
  console.error("usage: repin.mjs --all [--security-report PATH] | --id <skill> --commit <sha> [--dry-run]");
}

function nextArg(argv, i, flag) {
  const value = argv[i + 1];
  if (value === undefined || value.startsWith("--")) {
    console.error(`${flag} requires a value`);
    process.exit(2);
  }
  return value;
}

function parseArgs(argv) {
  const opts = { all: false, id: null, commit: null, dryRun: false, securityReport: null };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--all") opts.all = true;
    else if (arg === "--id") { opts.id = nextArg(argv, i, "--id"); i++; }
    else if (arg === "--commit") { opts.commit = nextArg(argv, i, "--commit"); i++; }
    else if (arg === "--dry-run") opts.dryRun = true;
    else if (arg === "--security-report") { opts.securityReport = nextArg(argv, i, "--security-report"); i++; }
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

const SCRIPT_EXT_RE = /\.(sh|bash|zsh|py|js|mjs|cjs|ts|rb|pl|php|ps1|bat)$/i;
// Covers C0 controls (except tab/LF/CR), soft hyphen, Arabic letter mark, zero-width/bidi controls, BOM, word joiner, Unicode tag chars.
const BIDI_OR_CTRL_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u00AD\u061C\u200B-\u200F\u202A-\u202E\u2060\u2066-\u2069\uFEFF\u{E0001}-\u{E007F}]/u;
const URL_RE = /https?:\/\/[A-Za-z0-9._~:/?#[\]@!$&'()*+,;=%-]+/g;

function walkEntry(target) {
  const files = new Map();
  const symlinks = [];
  if (!existsSync(target)) return { files, symlinks };
  const rootStat = lstatSync(target);
  if (rootStat.isSymbolicLink()) {
    symlinks.push(".");
    return { files, symlinks };
  }
  if (rootStat.isFile()) {
    files.set(basename(target), { buf: readFileSync(target), mode: rootStat.mode });
    return { files, symlinks };
  }
  (function walk(d) {
    for (const entry of readdirSync(d)) {
      const p = join(d, entry);
      const st = lstatSync(p);
      const rel = relative(target, p).split(sep).join("/");
      if (st.isSymbolicLink()) symlinks.push(rel);
      else if (st.isDirectory()) walk(p);
      else if (st.isFile()) files.set(rel, { buf: readFileSync(p), mode: st.mode });
    }
  })(target);
  return { files, symlinks };
}

function extractAllowedTools(buf) {
  if (!buf) return "";
  const fm = buf.toString("utf8").match(/^---\r?\n([\s\S]*?)\r?\n---/)?.[1] ?? "";
  const lines = fm.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^allowed-tools:\s*(.*)$/);
    if (!m) continue;
    const inline = m[1].trim();
    if (inline) return inline;
    const items = [];
    for (let j = i + 1; j < lines.length; j++) {
      const item = lines[j].match(/^\s+-\s*(.+)$/);
      if (item) items.push(item[1].trim());
      else if (/^\s*$/.test(lines[j])) continue;
      else break;
    }
    return items.join(", ");
  }
  return "";
}

function extractUrls(text) {
  return (text.match(URL_RE) ?? []).map((u) => u.replace(/[).,;:'"]+$/, ""));
}

export function summarizeSecurityDiff(oldTarget, newTarget) {
  const { files: oldFiles } = walkEntry(oldTarget);
  const { files: newFiles, symlinks } = walkEntry(newTarget);
  const scripts = [];
  const urls = new Set();
  const unicode = [];
  const oldUrls = new Set();
  for (const { buf } of oldFiles.values()) {
    for (const u of extractUrls(buf.toString("utf8"))) oldUrls.add(u);
  }
  for (const [rel, { buf, mode }] of newFiles) {
    const prev = oldFiles.get(rel);
    if (!prev || !prev.buf.equals(buf)) {
      const text = buf.toString("utf8");
      const isScript = SCRIPT_EXT_RE.test(rel) || Boolean(mode & 0o111) || text.startsWith("#!");
      if (isScript) scripts.push(prev ? `modified:${rel}` : `added:${rel}`);
      if (BIDI_OR_CTRL_RE.test(text)) unicode.push(rel);
      for (const u of extractUrls(text)) {
        if (!oldUrls.has(u)) urls.add(u);
      }
    }
  }
  const skillFileKey = newFiles.has("SKILL.md") ? "SKILL.md" : null;
  const oldTools = skillFileKey ? extractAllowedTools(oldFiles.get(skillFileKey)?.buf) : "";
  const newTools = skillFileKey ? extractAllowedTools(newFiles.get(skillFileKey)?.buf) : "";
  const toolsChanged = oldTools !== newTools ? { from: oldTools || "(none)", to: newTools || "(none)" } : null;
  return { scripts, symlinks, toolsChanged, newUrls: [...urls].sort(), unicode };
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
    if (!existsSync(source)) throw new DriftError(`${entry.id}: source has no ${entry.sourcePath}`);
    return;
  }
  const name = readSkillName(join(source, "SKILL.md"));
  if (name !== entry.id) {
    throw new DriftError(`${entry.id}: upstream skill name is "${name}"; rename/adaptation needed`);
  }
}

function stage(entry, commit) {
  const cacheDir = fetchSkill(entry.repo, commit);
  const source = entry.updateMode === "vendor-file"
    ? join(cacheDir, entry.sourcePath)
    : join(cacheDir, entry.path);
  if (!existsSync(source)) {
    const what = entry.updateMode === "vendor-file" ? entry.sourcePath : entry.path;
    throw new DriftError(`${entry.id}: ${entry.repo}@${commit.slice(0, 12)} has no ${what}`);
  }
  const { symlinks } = walkEntry(source);
  if (symlinks.length) {
    throw new DriftError(`${entry.id}: upstream bundle contains symlinks (${symlinks.join(", ")}); manual review required`);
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

function writeSecurityReport(path, securityLines, uninspected) {
  if (!path) return;
  const sections = ["### Security diff summary", ""];
  if (securityLines.length) sections.push(...securityLines);
  if (uninspected.length) {
    if (securityLines.length) sections.push("");
    sections.push("Uninspected (diff unavailable — review manually):");
    sections.push(...uninspected);
  }
  if (!securityLines.length && !uninspected.length) {
    sections.push("No new scripts, `allowed-tools` changes, symlinks, external URLs, or hidden Unicode detected.");
  }
  writeFileSync(path, sections.join("\n") + "\n");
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
      writeSecurityReport(opts.securityReport, [], []);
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
    writeSecurityReport(opts.securityReport, [], []);
    console.log("Nothing to do.");
    return;
  }

  const securityLines = [];
  const uninspected = [];
  const needDiff = !opts.dryRun || Boolean(opts.securityReport);
  for (const { entry, commit, source } of changes) {
    if (needDiff) {
      let oldSource = null;
      let diffErr = null;
      try {
        const oldCache = fetchSkill(entry.repo, entry.commit);
        oldSource = entry.updateMode === "vendor-file" ? join(oldCache, entry.sourcePath) : join(oldCache, entry.path);
      } catch (err) {
        diffErr = err.message;
      }
      if (!oldSource || !existsSync(oldSource)) {
        uninspected.push(`- **${safeText(entry.id)}**: ${safeText(diffErr || "previous commit source unavailable")}`);
      } else {
        const sec = summarizeSecurityDiff(oldSource, source);
        if (sec.scripts.length || sec.symlinks.length || sec.toolsChanged || sec.newUrls.length || sec.unicode.length) {
          const flags = [];
          if (sec.scripts.length) flags.push(`scripts: ${sec.scripts.map(safeText).join(", ")}`);
          if (sec.symlinks.length) flags.push(`symlinks: ${sec.symlinks.map(safeText).join(", ")}`);
          if (sec.toolsChanged) flags.push(`allowed-tools: ${safeText(sec.toolsChanged.from)} -> ${safeText(sec.toolsChanged.to)}`);
          if (sec.newUrls.length) {
            const shown = sec.newUrls.slice(0, 5).map(safeText).join(", ");
            const extra = sec.newUrls.length > 5 ? ` (+${sec.newUrls.length - 5} more)` : "";
            flags.push(`new URLs (${sec.newUrls.length}): ${shown}${extra}`);
          }
          if (sec.unicode.length) flags.push(`hidden/control Unicode in: ${sec.unicode.map(safeText).join(", ")}`);
          securityLines.push(`- **${safeText(entry.id)}**: ${flags.join("; ")}`);
        }
      }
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
  writeSecurityReport(opts.securityReport, securityLines, uninspected);

  if (!opts.dryRun) {
    writeFileSync(lockPath, JSON.stringify(lock, null, 2) + "\n");
    console.log("\nskills.lock.json updated. Run `bash install.sh --refresh-upstream` to materialize global installs.");
  }
}

const isMain = (() => { try { return !!process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href; } catch { return false; } })();
if (isMain) {
  main().catch((err) => {
    console.error(`repin: ${err.message}`);
    process.exit(err.exitCode ?? 1);
  });
}
