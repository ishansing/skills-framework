#!/usr/bin/env node
// Static contract check for the idea-to-production skill graph.
// Behavioral tests live in the sibling fixture files; this only checks the graph is coherent.

import { readFileSync, readdirSync, existsSync, lstatSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { dirHash, skillName } from "../../scripts/skill-hash.mjs";
import { buildRegistry } from "../../scripts/generate-dependency-json.mjs";

const defaultRoot = fileURLToPath(new URL("../../", import.meta.url));
const root = process.argv[2] ? resolve(process.argv[2]) : defaultRoot;
const skillsDir = join(root, ".agents", "skills");
const failures = [];
const checks = [];
const warnings = [];
const ASCII_ID_RE = /^[a-z0-9-]+$/;
const BIDI_OR_CTRL_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u00AD\u034F\u061C\u180E\u200B-\u200F\u2028-\u202E\u2060-\u2064\u2066-\u2069\uFEFF\u{E0000}-\u{E007F}]/u;

const ok = (msg) => checks.push(`ok   ${msg}`);
const warn = (msg) => warnings.push(`warn ${msg}`);
const fail = (msg) => failures.push(`FAIL ${msg}`);

function lstatOrNull(p) {
  try {
    return lstatSync(p);
  } catch (err) {
    if (err.code === "ENOENT") return null;
    throw err;
  }
}

function scanTextTree(dir) {
  const rootStat = lstatOrNull(dir);
  if (!rootStat) return;
  if (rootStat.isSymbolicLink()) {
    fail(`${relative(root, dir)}: symlink not allowed`);
    return;
  }
  if (!rootStat.isDirectory()) return;
  (function walk(d) {
    for (const name of readdirSync(d)) {
      const p = join(d, name);
      const st = lstatOrNull(p);
      const rel = relative(root, p);
      if (!st) {
        fail(`${rel}: unreadable entry`);
        continue;
      }
      if (st.isSymbolicLink()) {
        fail(`${rel}: symlink not allowed`);
      } else if (st.isDirectory()) {
        walk(p);
      } else if (st.isFile()) {
        const buf = readFileSync(p);
        if (buf.includes(0)) continue; // skip binary files
        const text = buf.toString("utf8");
        if (text.includes("{baseDir}")) fail(`${rel}: unresolved {baseDir} token`);
        if (BIDI_OR_CTRL_RE.test(text)) fail(`${rel}: hidden/control/bidi Unicode detected`);
      }
    }
  })(dir);
}

function frontmatter(text) {
   const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  return m ? m[1] : "";
}

function inventory() {
  const dep = readFileSync(join(root, "dependency.md"), "utf8");
  const rows = new Map();
  for (const line of dep.split("\n")) {
    if (!line.startsWith("|")) continue;
    const cells = line.split("|").map((c) => c.trim());
    if (cells.length < 6) continue;
    const [, id, source, invocationClass, status] = cells;
    if (!id || id === "Skill ID" || id.startsWith("---")) continue;
    rows.set(id, { source, invocationClass, status });
  }
  return rows;
}

const deps = inventory();
if (deps.size === 0) fail("dependency.md inventory table parsed empty");
for (const id of deps.keys()) {
  if (!ASCII_ID_RE.test(id)) fail(`dependency.md: "${id}" must match ASCII /^[a-z0-9-]+$/`);
}

function deepEqual(a, b) {
  if (a === b) return true;
  if (typeof a !== typeof b || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) {
    return a.length === b.length && a.every((v, i) => deepEqual(v, b[i]));
  }
  if (typeof a !== "object") return false;
  const ka = Object.keys(a);
  const kb = Object.keys(b);
  return ka.length === kb.length && ka.every((k) => deepEqual(a[k], b[k]));
}

let committedJson;
try {
  committedJson = JSON.parse(readFileSync(join(root, "dependency.json"), "utf8"));
} catch {
  fail("dependency.json missing or invalid; run scripts/generate-dependency-json.mjs");
}
if (committedJson) {
  const depText = readFileSync(join(root, "dependency.md"), "utf8");
  if (deepEqual(buildRegistry(depText), committedJson)) {
    ok("dependency.json in sync with dependency.md");
  } else {
    fail("dependency.json out of sync with dependency.md; run scripts/generate-dependency-json.mjs");
  }
}

const skillEntries = readdirSync(skillsDir, { withFileTypes: true });
for (const e of skillEntries) {
  if (e.isSymbolicLink()) fail(`${join(".agents", "skills", e.name)}: symlink not allowed`);
}
const skillDirs = skillEntries
  .filter((e) => e.isDirectory())
  .map((e) => e.name);

const seenNames = new Map();
for (const dir of skillDirs) {
  const file = join(skillsDir, dir, "SKILL.md");
  if (!existsSync(file)) {
    fail(`${dir}: missing SKILL.md`);
    continue;
  }
  const text = readFileSync(file, "utf8");
  const fm = frontmatter(text);
  const name = skillName(text);
  if (!ASCII_ID_RE.test(dir)) fail(`${dir}: directory name must match ASCII /^[a-z0-9-]+$/`);
  if (!name) fail(`${dir}: frontmatter missing name`);
  else if (!ASCII_ID_RE.test(name)) fail(`${dir}: frontmatter name "${name}" must match ASCII /^[a-z0-9-]+$/`);
  else if (name !== dir) fail(`${dir}: frontmatter name "${name}" != directory name`);
  else ok(`${dir}: name matches directory`);
  if (name) {
    if (seenNames.has(name)) fail(`duplicate skill name "${name}" in ${dir} and ${seenNames.get(name)}`);
    else seenNames.set(name, dir);
  }
  if (!/^description:/m.test(fm)) fail(`${dir}: frontmatter missing description`);

  const lines = text.split("\n").length;
  const LIMIT = 150; // ~25% headroom over the current max; raise deliberately, not by drift
  // The budget owns framework-authored adapters/vendored references, not upstream
  // skills copied locally unchanged (some pinned specialist files exceed 150 lines).
  if (!deps.has(dir) || deps.get(dir).status === "vendored-pinned") {
    if (lines > LIMIT) fail(`${dir}: SKILL.md is ${lines} lines (budget ${LIMIT})`);
    else ok(`${dir}: size ${lines} lines (budget ${LIMIT})`);
  }

  if (!dir.startsWith("itp-")) continue;

  const contract = text.match(/adapter_contract:[\s\S]*?```/);
  if (!contract) {
    fail(`${dir}: no adapter_contract block`);
    continue;
  }
  const c = contract[0];
  const id = c.match(/^\s*id:\s*(\S+)/m)?.[1];
  if (id !== name) fail(`${dir}: contract id "${id}" != name "${name}"`);

  const seenChildren = new Set();
  for (const [key, required] of [
    ["required_children", true],
    ["conditional_children", false],
  ]) {
    const list = c.match(new RegExp(`${key}:\\s*\\[([^\\]]*)\\]`))?.[1] ?? "";
    for (const child of list.split(",").map((s) => s.trim()).filter(Boolean)) {
      seenChildren.add(child);
      if (child.startsWith("itp-")) {
        fail(`${dir}: ${key} entry "${child}" is an adapter, not an upstream skill`);
        continue;
      }
      const entry = deps.get(child);
      if (!entry) {
        fail(`${dir}: unknown ${key} entry "${child}" (not in dependency.md)`);
        continue;
      }
      if (entry.invocationClass === "user") {
        fail(`${dir}: ${key} entry "${child}" is user-entry and must never load recursively`);
        continue;
      }
      const pinned = entry.status === "installed-global" || entry.status === "installed-local" || entry.status === "vendored-pinned";
      if (required && !pinned) {
        fail(`${dir}: required child "${child}" is ${entry.status}`);
      } else {
        ok(`${dir}: ${key} "${child}" (${entry.status})`);
      }
    }
  }
  if (seenChildren.size > 6) warn(`${dir}: declares ${seenChildren.size} total children (runtime max 6 loaded per invocation)`);
}

const lock = JSON.parse(readFileSync(join(root, "skills.lock.json"), "utf8"));
const locked = new Map(lock.skills.map((s) => [s.id, s]));
for (const s of lock.skills) {
  if (!ASCII_ID_RE.test(s.id)) fail(`lock: ${s.id} must match ASCII /^[a-z0-9-]+$/`);
  if (!/^[0-9a-f]{40}$/.test(s.commit)) fail(`lock: ${s.id} commit is not a 40-char sha`);
  if (!/^[0-9a-f]{64}$/.test(s.contentSha256)) fail(`lock: ${s.id} contentSha256 is not sha256`);
  if (!deps.has(s.id)) fail(`lock: ${s.id} not in dependency.md inventory`);
  else if (s.invocationClass !== deps.get(s.id).invocationClass) {
    fail(`lock: ${s.id} invocation class differs from dependency.md`);
  }
}
for (const [id, entry] of deps) {
  const pinned = entry.status === "installed-global" || entry.status === "installed-local" || entry.status === "vendored-pinned";
  if (pinned && !locked.has(id)) fail(`dependency "${id}" is ${entry.status} but not in skills.lock.json`);
  if (!pinned && locked.has(id)) fail(`dependency "${id}" is ${entry.status} but has a lock entry`);
}
ok(`lockfile: ${lock.skills.length} pinned skills consistent with dependency.md`);

// installed-local means "in this repo's .agents/skills", so unlike installed-global
// the checker can and must verify the location. A passing check must keep meaning it.
for (const [id, entry] of deps) {
  if (entry.status !== "installed-local") continue;
  const dir = join(skillsDir, id);
  const st = lstatOrNull(dir);
  if (!st || st.isSymbolicLink() || !st.isDirectory()) {
    fail(`installed-local "${id}" missing or symlink at ${join(".agents", "skills", id)}`);
    continue;
  }
  const file = join(dir, "SKILL.md");
  if (!existsSync(file)) {
    fail(`installed-local "${id}" missing at ${join(".agents", "skills", id)}`);
    continue;
  }
  const name = skillName(readFileSync(file, "utf8"));
  if (name !== id) {
    fail(`installed-local "${id}" SKILL.md name "${name ?? "(missing)"}" != directory name`);
    continue;
  }
  const lockEntry = locked.get(id);
  if (!lockEntry || dirHash(dir) !== lockEntry.contentSha256) {
    fail(`installed-local "${id}" content hash differs from skills.lock.json`);
  } else {
    ok(`installed-local "${id}" present with matching name and verified hash`);
  }
}

for (const [id, lockEntry] of locked) {
  if (!lockEntry.vendored) continue;
  const dir = join(root, ".agents", "skills", id);
  if (!existsSync(dir)) fail(`vendored "${id}" missing at ${dir}`);
  else if (dirHash(dir) !== lockEntry.contentSha256) {
    fail(`vendored "${id}" content hash differs from skills.lock.json`);
  } else {
    ok(`vendored "${id}" hash verified`);
  }
}

const rootSkill = readFileSync(join(skillsDir, "idea-to-production", "SKILL.md"), "utf8");
if (!/invocation-class:\s*user/.test(frontmatter(rootSkill))) fail("root skill is not invocation-class: user");
else ok("root skill is user-entry");

// Scan repo-owned/vendored skills and agents; verbatim installed-local upstream copies
// have their content hashes verified against skills.lock.json above and may legitimately
// contain upstream macros or Unicode escapes.
for (const dir of skillDirs) {
  if (!deps.has(dir) || deps.get(dir).status === "vendored-pinned") scanTextTree(join(skillsDir, dir));
}
const agentsDir = join(root, ".opencode", "agents");
scanTextTree(agentsDir);
const agentsStat = lstatOrNull(agentsDir);
if (agentsStat && !agentsStat.isSymbolicLink() && agentsStat.isDirectory()) {
  for (const name of readdirSync(agentsDir).sort()) {
    const p = join(agentsDir, name);
    const st = lstatOrNull(p);
    if (!st || st.isSymbolicLink()) {
      fail(`.opencode/agents/${name}: symlink not allowed`);
      continue;
    }
    if (!name.endsWith(".md")) continue;
    const id = name.slice(0, -3);
    if (!ASCII_ID_RE.test(id)) fail(`.opencode/agents/${name}: basename "${id}" must match ASCII /^[a-z0-9-]+$/`);
    else ok(`.opencode/agents/${name}: present and clean`);
  }
}

console.log(checks.join("\n"));
if (warnings.length) console.error(warnings.join("\n"));
if (failures.length) {
  console.error(`\n${failures.join("\n")}\n\n${failures.length} contract failure(s)`);
  process.exit(1);
}
console.log(`\nAll contract checks passed (${checks.length}${warnings.length ? `, ${warnings.length} warning(s)` : ""}).`);
