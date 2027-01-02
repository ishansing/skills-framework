#!/usr/bin/env node
// Installed-environment diagnostics (`--doctor`) and ownership-safe removal (`--uninstall`).
// Stdlib-only; reuses dirHash from skill-hash.mjs and safePath/verifySkill from install-config.mjs.

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, rmSync, rmdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { safePath, verifySkill } from "./install-config.mjs";

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
const BEGIN = "<!-- idea-to-production:begin -->";
const END = "<!-- idea-to-production:end -->";

function hasCommand(name) {
  try {
    execFileSync("sh", ["-c", 'command -v -- "$1"', "_", name], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

function removeIfEmpty(dir) {
  try {
    if (existsSync(dir) && readdirSync(dir).length === 0) rmdirSync(dir);
  } catch {
    // Ignore non-empty or permission-protected directories.
  }
}

function stripAgentsBlock(text) {
  const lines = text.split(/\r?\n/);
  const begins = lines.filter((l) => l === BEGIN).length;
  const ends = lines.filter((l) => l === END).length;
  if (begins === 0 && ends === 0) return { found: false, next: text };
  if (begins !== 1 || ends !== 1 || text.indexOf(END) < text.indexOf(BEGIN)) {
    throw new Error("malformed managed AGENTS.md block; refusing to modify");
  }
  const out = [];
  let skip = false;
  for (const line of lines) {
    if (line === BEGIN) { skip = true; continue; }
    if (line === END) { skip = false; continue; }
    if (!skip) out.push(line);
  }
  return { found: true, next: out.join("\n").replace(/\n{3,}/g, "\n\n").trim() };
}

export function runDoctor(fsRoot, target, { strict = false, home = homedir() } = {}) {
  fsRoot = resolve(fsRoot);
  target = resolve(target);
  const ok = [], warn = [], fail = [];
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

  const lock = JSON.parse(readFileSync(join(fsRoot, "skills.lock.json"), "utf8"));
  const globalDir = join(home, ".agents", "skills");
  const localDir = join(target, ".agents", "skills");
  const recordPath = join(target, ".itp", "install.json");
  let record = null;
  if (existsSync(recordPath)) {
    safePath(recordPath);
    record = JSON.parse(readFileSync(recordPath, "utf8"));
    ok.push(`install record present (scope=${record.scope}, v${record.frameworkVersion})`);
  } else {
    warn.push(`no install record at ${recordPath}`);
  }

  for (const entry of lock.skills) {
    const gPath = join(globalDir, entry.id);
    const lPath = join(localDir, entry.id);
    const hasGlobal = existsSync(gPath);
    const hasLocal = existsSync(lPath);
    if (hasGlobal && hasLocal) {
      warn.push(`duplicate skill "${entry.id}" in both global and repo-local locations`);
    }
    if (entry.vendored) {
      if (!hasLocal) {
        if (record) fail.push(`vendored skill "${entry.id}" missing at ${lPath}`);
      } else {
        try { verifySkill(lPath, entry.contentSha256); ok.push(`vendored "${entry.id}" verified`); }
        catch (err) { fail.push(`vendored "${entry.id}": ${err.message}`); }
      }
      continue;
    }
    const checkCopy = (label, p) => {
      try { verifySkill(p, entry.contentSha256); ok.push(`${label} "${entry.id}" verified`); }
      catch (err) { fail.push(`${label} "${entry.id}": ${err.message}`); }
    };
    if (hasLocal) checkCopy("local", lPath);
    if (hasGlobal) checkCopy("global", gPath);
    if (!hasLocal && !hasGlobal) {
      const expected = record?.scope === "repo" ? "repo-local" : "global";
      fail.push(`skill "${entry.id}" missing (expected ${expected})`);
    }
  }

  const agentsDir = join(target, ".opencode", "agents");
  if (record?.managedFiles) {
    for (const [rel, expected] of Object.entries(record.managedFiles)) {
      const p = join(target, rel);
      if (!existsSync(p)) { fail.push(`managed file missing: ${rel}`); continue; }
      try {
        safePath(p);
        const actual = sha256(readFileSync(p));
        if (actual !== expected) fail.push(`managed file drifted: ${rel}`);
        else ok.push(`managed file "${rel}" verified`);
      } catch (err) { fail.push(`managed file "${rel}": ${err.message}`); }
    }
  } else if (existsSync(agentsDir)) {
    for (const name of readdirSync(agentsDir).filter((n) => n.endsWith(".md")).sort()) {
      ok.push(`agent present: .opencode/agents/${name}`);
    }
  }

  for (const line of ok) console.log(`ok   ${line}`);
  for (const line of warn) console.error(`warn ${line}`);
  for (const line of fail) console.error(`FAIL ${line}`);
  const bad = fail.length > 0 || (strict && warn.length > 0);
  console.log(`\nDoctor: ${ok.length} ok, ${warn.length} warning(s), ${fail.length} failure(s).`);
  return { ok, warn, fail, exitCode: bad ? 1 : 0 };
}

export function runUninstall(target, { dryRun = false } = {}) {
  target = resolve(target);
  const recordPath = join(target, ".itp", "install.json");
  if (!existsSync(recordPath)) throw new Error(`no install record at ${recordPath}; nothing safely removable`);
  safePath(recordPath);
  const record = JSON.parse(readFileSync(recordPath, "utf8"));
  if (record.version !== 1) throw new Error(`unsupported install record version: ${record.version}`);

  const removeFiles = [];
  const removeDirs = [];
  const conflicts = [];

  for (const [rel, expected] of Object.entries(record.managedFiles || {})) {
    if (rel.startsWith("/") || rel.split("/").some((p) => !p || p === "." || p === "..")) {
      throw new Error(`unsafe managed file path in record: ${rel}`);
    }
    const p = join(target, rel);
    if (!existsSync(p)) continue;
    safePath(p);
    if (sha256(readFileSync(p)) !== expected) conflicts.push(`modified managed file: ${rel}`);
    else removeFiles.push(p);
  }
  for (const [id, expected] of Object.entries(record.managedSkills || {})) {
    if (!/^[a-z0-9-]+$/.test(id)) throw new Error(`unsafe managed skill id in record: ${id}`);
    const p = join(target, ".agents", "skills", id);
    if (!existsSync(p)) continue;
    safePath(p);
    try { verifySkill(p, expected); removeDirs.push(p); }
    catch { conflicts.push(`modified managed skill: .agents/skills/${id}`); }
  }

  const agentsPath = join(target, "AGENTS.md");
  let agentsAction = null;
  if (existsSync(agentsPath)) {
    safePath(agentsPath);
    const stripped = stripAgentsBlock(readFileSync(agentsPath, "utf8"));
    if (stripped.found) agentsAction = stripped.next ? { mode: "rewrite", content: stripped.next + "\n" } : { mode: "delete" };
  }

  if (conflicts.length) {
    throw new Error(`refusing uninstall due to local modifications:\n  ${conflicts.join("\n  ")}`);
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
    for (const p of removeFiles) removeIfEmpty(dirname(p));
    removeIfEmpty(join(target, ".opencode"));
    removeIfEmpty(join(target, ".agents", "skills"));
    removeIfEmpty(join(target, ".agents"));
    removeIfEmpty(join(target, ".itp"));
    if (existsSync(join(target, ".itp", "run.md"))) {
      console.log(`preserved ${join(target, ".itp", "run.md")}`);
    }
  }
  return { removedFiles: removeFiles.length, removedSkills: removeDirs.length, agentsAction: agentsAction?.mode ?? "none" };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const [mode, ...rest] = process.argv.slice(2);
    if (mode === "--doctor") {
      const [fsRoot, target, strictFlag] = rest;
      process.exitCode = runDoctor(fsRoot, target, { strict: strictFlag === "--strict" }).exitCode;
    } else if (mode === "--uninstall") {
      const [target, dryFlag] = rest;
      runUninstall(target, { dryRun: dryFlag === "--dry-run" });
    } else {
      throw new Error("usage: install-lifecycle.mjs --doctor <fsRoot> <target> [--strict] | --uninstall <target> [--dry-run]");
    }
  } catch (err) {
    console.error(`install lifecycle: ${err.message}`);
    process.exitCode = 1;
  }
}
