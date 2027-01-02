#!/usr/bin/env node
// Installed-environment diagnostics (`--doctor`) and ownership-safe removal (`--uninstall`).
// Stdlib-only; reuses safePath and verifySkill from install-config.mjs.

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, lstatSync, realpathSync, readdirSync, readFileSync, rmSync, rmdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, parse as parsePath, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { safePath, verifySkill } from "./install-config.mjs";

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
const HEX64_RE = /^[0-9a-f]{64}$/;
const BEGIN = "<!-- idea-to-production:begin -->";
const END = "<!-- idea-to-production:end -->";

function lstatOrNull(p) {
  try {
    return lstatSync(p);
  } catch (err) {
    if (err.code === "ENOENT") return null;
    throw err;
  }
}

function isSafeRelPath(rel) {
  if (typeof rel !== "string" || !rel || rel.startsWith("/") || rel.includes("\\")) return false;
  return rel.split("/").every((part) => part && part !== "." && part !== "..");
}

function hasCommand(name) {
  try {
    execFileSync("sh", ["-c", 'command -v -- "$1"', "_", name], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

function removeEmptyInside(dir, rootDir) {
  const absRoot = resolve(rootDir);
  let current = resolve(dir);
  while (current !== absRoot && current.startsWith(absRoot + sep)) {
    const st = lstatOrNull(current);
    if (!st || st.isSymbolicLink() || !st.isDirectory()) break;
    try {
      if (readdirSync(current).length === 0) rmdirSync(current);
      else break;
    } catch {
      break;
    }
    current = dirname(current);
  }
}

function stripAgentsBlock(text) {
  const count = (token) => text.split(token).length - 1;
  const beginCount = count(BEGIN);
  const endCount = count(END);
  if (beginCount === 0 && endCount === 0) return { found: false, next: text };
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const parts = text.split(/(\r?\n)/);
  const lines = [];
  for (let i = 0; i < parts.length; i += 2) {
    lines.push({ content: parts[i], eol: parts[i + 1] ?? "" });
  }
  const hasBeginLine = lines.some((l) => l.content === BEGIN);
  const hasEndLine = lines.some((l) => l.content === END);
  if (beginCount !== 1 || endCount !== 1 || text.indexOf(END) < text.indexOf(BEGIN) || !hasBeginLine || !hasEndLine) {
    throw new Error("malformed managed AGENTS.md block; refusing to modify");
  }
  const beginIdx = lines.findIndex((l) => l.content === BEGIN);
  const endIdx = lines.findIndex((l) => l.content === END);
  let dropStart = beginIdx;
  let dropEnd = endIdx + 1;
  // Drop only one blank separator line immediately before/after the inserted block, preserving user spacing elsewhere.
  if (dropStart > 0 && lines[dropStart - 1].content === "") dropStart--;
  else if (dropEnd < lines.length && lines[dropEnd].content === "") dropEnd++;
  const remaining = [...lines.slice(0, dropStart), ...lines.slice(dropEnd)];
  const next = remaining.map((l) => l.content + l.eol).join("");
  if (!next.trim()) return { found: true, empty: true, next: "", eol };
  return { found: true, empty: false, next, eol };
}

function assertValidTarget(target, { allowHome = false } = {}) {
  if (!target) throw new Error("target directory is required");
  const abs = resolve(target);
  const realOrAbs = (p) => { const r = resolve(p); try { return realpathSync(r); } catch { return r; } };
  if (abs === parsePath(abs).root || (!allowHome && realOrAbs(abs) === realOrAbs(homedir()))) {
    throw new Error(`refusing to operate on filesystem/home root: ${abs}`);
  }
  safePath(abs);
  const st = lstatOrNull(abs);
  if (!st) throw new Error(`target directory does not exist: ${abs}`);
  if (st.isSymbolicLink() || !st.isDirectory()) throw new Error(`target is not a directory: ${abs}`);
  return abs;
}

export function runDoctor(fsRoot, target, { strict = false, home = homedir() } = {}) {
  const ok = [], warn = [], fail = [];
  if (!fsRoot || !target) throw new Error("usage: install-lifecycle.mjs --doctor <fsRoot> <target> [--strict]");
  fsRoot = resolve(fsRoot);
  target = resolve(target);

  const nodeMajor = Number(process.versions.node.split(".")[0]);
  if (nodeMajor >= 20) ok.push(`node v${process.versions.node}`);
  else fail.push(`node >= 20 required (found ${process.versions.node})`);
  for (const tool of ["bash", "git"]) {
    if (hasCommand(tool)) ok.push(`tool ${tool}`);
    else warn.push(`tool ${tool} not found on PATH`);
  }
  for (const tool of ["gh", "python3"]) {
    if (hasCommand(tool)) ok.push(`optional ${tool}`);
    else ok.push(`optional ${tool} not installed (only needed for PR/CI/browser skills)`);
  }

  let targetOk = false;
  try {
    assertValidTarget(target, { allowHome: true });
    targetOk = true;
  } catch (err) {
    fail.push(err.message);
  }

  let lock = null;
  try {
    const lockPath = join(fsRoot, "skills.lock.json");
    safePath(lockPath);
    lock = JSON.parse(readFileSync(lockPath, "utf8"));
    if (!Array.isArray(lock.skills)) throw new Error("invalid skills array");
  } catch (err) {
    fail.push(`cannot read skills.lock.json: ${err.message}`);
  }

  const globalDir = join(home, ".agents", "skills");
  const localDir = join(target, ".agents", "skills");
  const recordPath = join(target, ".itp", "install.json");
  let record = null;
  if (targetOk) {
    const recStat = lstatOrNull(recordPath);
    if (recStat) {
      try {
        safePath(recordPath);
        if (!recStat.isFile()) throw new Error("not a regular file");
        const parsed = JSON.parse(readFileSync(recordPath, "utf8"));
        if (parsed.version !== 1) throw new Error(`unsupported version ${parsed.version}`);
        record = parsed;
        ok.push(`install record present (scope=${record.scope}, v${record.frameworkVersion})`);
      } catch (err) {
        fail.push(`invalid install record at ${recordPath}: ${err.message}`);
      }
    } else {
      warn.push(`no install record at ${recordPath}`);
    }
  }

  if (lock) {
    const lockIds = new Set(lock.skills.map((s) => s.id));
    for (const entry of lock.skills) {
      const gPath = join(globalDir, entry.id);
      const lPath = join(localDir, entry.id);
      const gStat = lstatOrNull(gPath);
      const lStat = targetOk ? lstatOrNull(lPath) : null;
      if (gStat && lStat) {
        warn.push(`duplicate skill "${entry.id}" in both global and repo-local locations`);
      }
      const checkCopy = (label, p, st) => {
        if (st.isSymbolicLink()) { fail.push(`${label} "${entry.id}": symlink rejected`); return; }
        try { verifySkill(p, entry.contentSha256); ok.push(`${label} "${entry.id}" verified`); }
        catch (err) { fail.push(`${label} "${entry.id}": ${err.message}`); }
      };
      if (entry.vendored) {
        if (!lStat) {
          if (record) fail.push(`vendored skill "${entry.id}" missing at ${lPath}`);
        } else {
          checkCopy("vendored", lPath, lStat);
        }
        continue;
      }
      const expectedScope = record?.scope === "repo" ? "repo" : "global";
      if (expectedScope === "repo" && !lStat && gStat) {
        warn.push(`scope drift: "${entry.id}" expected repo-local (scope=repo) but found only in global`);
      } else if (expectedScope === "global" && !gStat && lStat) {
        warn.push(`scope drift: "${entry.id}" expected global (scope=global) but found only in repo-local`);
      }
      if (lStat) checkCopy("local", lPath, lStat);
      if (gStat) checkCopy("global", gPath, gStat);
      if (!lStat && !gStat) {
        fail.push(`skill "${entry.id}" missing (expected ${expectedScope})`);
      }
    }

    // Check managed framework/adapter skills (and any non-lockfile duplicates).
    if (record?.managedSkills && targetOk) {
      for (const [id, expected] of Object.entries(record.managedSkills)) {
        if (!/^[a-z0-9-]+$/.test(id) || !HEX64_RE.test(expected)) {
          fail.push(`invalid managedSkills entry "${id}" in install record`);
          continue;
        }
        if (lockIds.has(id)) continue;
        const lPath = join(localDir, id);
        const lStat = lstatOrNull(lPath);
        const gStat = lstatOrNull(join(globalDir, id));
        if (lStat && gStat) warn.push(`duplicate framework skill "${id}" in both global and repo-local locations`);
        if (!lStat) fail.push(`managed framework skill "${id}" missing at ${lPath}`);
        else if (lStat.isSymbolicLink()) fail.push(`managed framework skill "${id}": symlink rejected`);
        else {
          try { verifySkill(lPath, expected); ok.push(`framework "${id}" verified`); }
          catch (err) { fail.push(`framework "${id}": ${err.message}`); }
        }
      }
    }
  }

  if (targetOk) {
    if (record?.managedFiles) {
      for (const [rel, expected] of Object.entries(record.managedFiles)) {
        if (!isSafeRelPath(rel) || !HEX64_RE.test(expected)) {
          fail.push(`unsafe or invalid managed file entry in install record: ${rel}`);
          continue;
        }
        const p = join(target, rel);
        const st = lstatOrNull(p);
        if (!st) { fail.push(`managed file missing: ${rel}`); continue; }
        if (st.isSymbolicLink() || !st.isFile()) { fail.push(`managed file "${rel}": symlink/non-file rejected`); continue; }
        try {
          safePath(p);
          const actual = sha256(readFileSync(p));
          if (actual !== expected) fail.push(`managed file drifted: ${rel}`);
          else ok.push(`managed file "${rel}" verified`);
        } catch (err) { fail.push(`managed file "${rel}": ${err.message}`); }
      }
    }
    const srcAgentsDir = join(fsRoot, ".opencode", "agents");
    const dstAgentsDir = join(target, ".opencode", "agents");
    if (existsSync(srcAgentsDir) && record) {
      for (const name of readdirSync(srcAgentsDir).filter((n) => n.endsWith(".md")).sort()) {
        const rel = `.opencode/agents/${name}`;
        if (!record.managedFiles?.[rel] && !lstatOrNull(join(target, rel))) {
          warn.push(`new agent available in source but not installed: ${rel}`);
        }
      }
    } else if (!record) {
      const agentsStat = lstatOrNull(dstAgentsDir);
      if (agentsStat) {
        if (agentsStat.isSymbolicLink() || !agentsStat.isDirectory()) {
          fail.push(".opencode/agents: symlink/non-directory rejected");
        } else {
          for (const name of readdirSync(dstAgentsDir).filter((n) => n.endsWith(".md")).sort()) {
            const p = join(dstAgentsDir, name);
            const st = lstatOrNull(p);
            if (!st || st.isSymbolicLink() || !st.isFile()) fail.push(`agent ".opencode/agents/${name}": symlink/non-file rejected`);
            else ok.push(`agent present: .opencode/agents/${name}`);
          }
        }
      }
    }
  }

  for (const line of ok) console.log(`ok   ${line}`);
  for (const line of warn) console.error(`warn ${line}`);
  for (const line of fail) console.error(`FAIL ${line}`);
  const bad = fail.length > 0 || (strict && warn.length > 0);
  console.log(`\nDoctor: ${ok.length} ok, ${warn.length} warning(s), ${fail.length} failure(s).`);
  return { ok, warn, fail, exitCode: bad ? 1 : 0 };
}

export function runUninstall(target, { dryRun = false, fsRoot = null } = {}) {
  target = assertValidTarget(target);
  const recordPath = join(target, ".itp", "install.json");
  const recStat = lstatOrNull(recordPath);
  if (!recStat) throw new Error(`no install record at ${recordPath}; nothing safely removable`);
  if (recStat.isSymbolicLink() || !recStat.isFile()) throw new Error(`unsafe install record at ${recordPath}`);
  safePath(recordPath);
  const record = JSON.parse(readFileSync(recordPath, "utf8"));
  if (record.version !== 1) throw new Error(`unsupported install record version: ${record.version}`);

  const globalOnlyIds = new Set();
  if (record.scope === "global") {
    const lockPath = fsRoot ? join(resolve(fsRoot), "skills.lock.json") : join(target, "skills.lock.json");
    if (existsSync(lockPath) && !lstatOrNull(lockPath)?.isSymbolicLink()) {
      const lock = JSON.parse(readFileSync(lockPath, "utf8"));
      for (const s of lock.skills || []) {
        if (!s.vendored) globalOnlyIds.add(s.id);
      }
    }
  }

  const removeFiles = [];
  const removeDirs = [];
  const conflicts = [];

  for (const [rel, expected] of Object.entries(record.managedFiles || {})) {
    if (!isSafeRelPath(rel) || rel === "AGENTS.md" || !HEX64_RE.test(expected)) {
      throw new Error(`unsafe managed file entry in record: ${rel}`);
    }
    const p = join(target, rel);
    const st = lstatOrNull(p);
    if (!st) continue;
    if (st.isSymbolicLink() || !st.isFile()) { conflicts.push(`symlink/non-file at managed path: ${rel}`); continue; }
    safePath(p);
    if (sha256(readFileSync(p)) !== expected) conflicts.push(`modified managed file: ${rel}`);
    else removeFiles.push(p);
  }
  for (const [id, expected] of Object.entries(record.managedSkills || {})) {
    if (!/^[a-z0-9-]+$/.test(id) || !HEX64_RE.test(expected)) {
      throw new Error(`unsafe managed skill entry in record: ${id}`);
    }
    if (globalOnlyIds.has(id)) continue;
    const p = join(target, ".agents", "skills", id);
    const st = lstatOrNull(p);
    if (!st) continue;
    if (st.isSymbolicLink() || !st.isDirectory()) { conflicts.push(`symlink/non-directory at managed skill: .agents/skills/${id}`); continue; }
    safePath(p);
    try { verifySkill(p, expected); removeDirs.push(p); }
    catch { conflicts.push(`modified managed skill: .agents/skills/${id}`); }
  }

  if (conflicts.length) {
    throw new Error(`refusing uninstall due to local modifications:\n  ${conflicts.join("\n  ")}`);
  }

  const agentsPath = join(target, "AGENTS.md");
  let agentsAction = null;
  const agentsStat = lstatOrNull(agentsPath);
  if (agentsStat) {
    if (agentsStat.isSymbolicLink() || !agentsStat.isFile()) throw new Error(`unsafe AGENTS.md path: ${agentsPath}`);
    safePath(agentsPath);
    const stripped = stripAgentsBlock(readFileSync(agentsPath, "utf8"));
    if (stripped.found) agentsAction = stripped.empty ? { mode: "delete" } : { mode: "rewrite", content: stripped.next };
  }

  for (const p of removeFiles) {
    if (dryRun) console.log(`[dry-run] remove file ${p}`);
    else { rmSync(p); console.log(`removed ${p}`); }
  }
  for (const p of removeDirs) {
    if (dryRun) console.log(`[dry-run] remove skill ${p}`);
    else { rmSync(p, { recursive: true }); console.log(`removed ${p}`); }
  }
  if (agentsAction) {
    if (dryRun) console.log(`[dry-run] ${agentsAction.mode} ${agentsPath} (managed block)`);
    else if (agentsAction.mode === "delete") { rmSync(agentsPath); console.log(`removed ${agentsPath}`); }
    else { writeFileSync(agentsPath, agentsAction.content); console.log(`updated ${agentsPath} (managed block removed)`); }
  }
  if (dryRun) {
    console.log(`[dry-run] remove ${recordPath}`);
  } else {
    rmSync(recordPath);
    console.log(`removed ${recordPath}`);
    for (const p of removeFiles) removeEmptyInside(dirname(p), target);
    removeEmptyInside(join(target, ".agents", "skills"), target);
    removeEmptyInside(join(target, ".itp"), target);
    if (existsSync(join(target, ".itp", "run.md"))) {
      console.log(`preserved ${join(target, ".itp", "run.md")}`);
    }
  }
  if (record.scope === "global") {
    console.log("note: shared global skills under ~/.agents/skills/ were intentionally left intact.");
  }
  return { removedFiles: removeFiles.length, removedSkills: removeDirs.length, agentsAction: agentsAction?.mode ?? "none" };
}

const isMain = (() => { try { return !!process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href; } catch { return false; } })();
if (isMain) {
  try {
    const [mode, ...rest] = process.argv.slice(2);
    if (mode === "--doctor") {
      const positional = [];
      let strict = false;
      for (const arg of rest) {
        if (arg === "--strict") strict = true;
        else if (arg.startsWith("-")) { console.error(`unknown option for --doctor: ${arg}`); process.exit(2); }
        else positional.push(arg);
      }
      if (positional.length !== 2) {
        console.error("usage: install-lifecycle.mjs --doctor <fsRoot> <target> [--strict]");
        process.exit(2);
      }
      process.exitCode = runDoctor(positional[0], positional[1], { strict }).exitCode;
    } else if (mode === "--uninstall") {
      const positional = [];
      let dryRun = false;
      let fsRoot = null;
      for (let i = 0; i < rest.length; i++) {
        const arg = rest[i];
        if (arg === "--dry-run") dryRun = true;
        else if (arg === "--fs-root") { fsRoot = rest[++i]; if (!fsRoot) { console.error("--fs-root requires a value"); process.exit(2); } }
        else if (arg.startsWith("-")) { console.error(`unknown option for --uninstall: ${arg}`); process.exit(2); }
        else positional.push(arg);
      }
      if (positional.length !== 1) {
        console.error("usage: install-lifecycle.mjs --uninstall <target> [--dry-run] [--fs-root <dir>]");
        process.exit(2);
      }
      runUninstall(positional[0], { dryRun, fsRoot });
    } else {
      console.error("usage: install-lifecycle.mjs --doctor <fsRoot> <target> [--strict] | --uninstall <target> [--dry-run]");
      process.exit(2);
    }
  } catch (err) {
    console.error(`install lifecycle: ${err.message}`);
    process.exitCode = 1;
  }
}
