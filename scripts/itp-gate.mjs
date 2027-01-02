#!/usr/bin/env node
// Minimal self-contained enforcement harness for idea-to-production (stdlib-only, Node 20+).
// Zero sibling imports: copied into target repos at .itp/itp-gate.mjs by install.sh.
// Supports ledger/completion gating, Claude Code Stop hook mode, lease locking, and audit logging.

import { execFileSync } from "node:child_process";
import {
  closeSync,
  constants,
  fchmodSync,
  fstatSync,
  lstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const O_NOFOLLOW = constants.O_NOFOLLOW ?? 0;
const PHASES = ["research", "align", "spec", "architecture", "slice", "implement", "review", "verify"];
const VALID_NEXT = new Set([...PHASES, "complete"]);
const VALID_SCALES = new Set(["small", "standard", "full"]);
const VALID_CHECKPOINTS = new Set([false, true, "false", "phase", "slice"]);
const VALID_REVIEW_VERDICTS = new Set(["approved", "pass"]);
const HEX_SHA_RE = /^[0-9a-f]{7,40}$/i;
const POS_INT_RE = /^[1-9][0-9]*$/;
const INT_RE = /^-?[0-9]+$/;
const ID_RE = /^[A-Za-z0-9._:-]+$/;
const ACTION_RE = /^[a-z0-9-]+$/;
const CTRL_RE = /[\u0000-\u001F\u007F-\u009F\u2028\u2029]/;
const SECRET_RE = /(?:gh[pousr]_[A-Za-z0-9]{10,}|github_pat_[A-Za-z0-9_]{10,}|glpat-[A-Za-z0-9_-]{10,}|xox[abprs]-[A-Za-z0-9-]{10,}|sk-[A-Za-z0-9_-]{12,}|AKIA[0-9A-Z]{16}|eyJ[A-Za-z0-9_-]{10,}\.eyJ|-----BEGIN [A-Z ]*PRIVATE KEY-----|(?:Bearer|Basic)\s+\S+|(?:api[_-]?key|token|password|secret)\s*[:=]\s*\S+)/i;

function lstatOrNull(p) {
  try { return lstatSync(p); }
  catch (err) { if (err.code === "ENOENT") return null; throw err; }
}

function resolveRoot(cwd) {
  const abs = resolve(cwd);
  try { return realpathSync(abs); }
  catch { return abs; }
}

function assertSafeRelPath(rel, label) {
  if (typeof rel !== "string" || !rel || rel.startsWith("/") || rel.includes("\\") || CTRL_RE.test(rel)) {
    throw new Error(`unsafe ${label} path: ${rel}`);
  }
  const parts = rel.split("/");
  if (parts.some((p) => !p || p === "." || p === "..")) {
    throw new Error(`unsafe ${label} path: ${rel}`);
  }
  return parts;
}

function checkNoSymlinksInside(root, parts, label) {
  let cur = root;
  for (const part of parts) {
    cur = join(cur, part);
    const st = lstatOrNull(cur);
    if (!st) return cur;
    if (st.isSymbolicLink()) throw new Error(`${label} must not traverse symlinks: ${relative(root, cur)}`);
  }
  return cur;
}

function readSafeFile(root, rel, label) {
  const parts = assertSafeRelPath(rel, label);
  const full = checkNoSymlinksInside(root, parts, label);
  let fd;
  try {
    fd = openSync(full, constants.O_RDONLY | O_NOFOLLOW);
    if (!fstatSync(fd).isFile()) throw new Error(`${label} must be a regular file: ${rel}`);
    return readFileSync(fd, "utf8");
  } catch (err) {
    if (err.code === "ENOENT") throw new Error(`${label} not found: ${full}`);
    if (err.code === "ELOOP") throw new Error(`${label} symlink rejected: ${rel}`);
    throw err;
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

function appendSafeFile(root, rel, content, label) {
  const parts = assertSafeRelPath(rel, label);
  const full = checkNoSymlinksInside(root, parts, label);
  mkdirSync(join(root, ...parts.slice(0, -1)), { recursive: true });
  let fd;
  try {
    fd = openSync(full, constants.O_WRONLY | constants.O_APPEND | constants.O_CREAT | O_NOFOLLOW, 0o600);
    if (!fstatSync(fd).isFile()) throw new Error(`${label} must be a regular file: ${rel}`);
    try { fchmodSync(fd, 0o600); } catch { /* ignore on filesystems without chmod */ }
    writeFileSync(fd, content);
  } catch (err) {
    if (err.code === "ELOOP") throw new Error(`${label} symlink rejected: ${rel}`);
    throw err;
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

function stripComment(line) {
  let quote = null;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quote === '"') {
      if (ch === "\\") { i++; continue; }
      if (ch === '"') quote = null;
    } else if (quote === "'") {
      if (ch === "'" && line[i + 1] === "'") { i++; continue; }
      if (ch === "'") quote = null;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === "#" && (i === 0 || /\s/.test(line[i - 1]))) {
      return line.slice(0, i);
    }
  }
  return line;
}

function unescapeDoubleQuoted(s) {
  return s.replace(/\\(["\\nrt])/g, (_, ch) => {
    if (ch === "n") return "\n";
    if (ch === "r") return "\r";
    if (ch === "t") return "\t";
    return ch;
  });
}

function splitTopLevel(inner, sep) {
  const out = [];
  let cur = "", quote = null, depth = 0;
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i];
    if (quote === '"') {
      cur += ch;
      if (ch === "\\" && i + 1 < inner.length) { cur += inner[++i]; continue; }
      if (ch === '"') quote = null;
    } else if (quote === "'") {
      cur += ch;
      if (ch === "'" && inner[i + 1] === "'") { cur += inner[++i]; continue; }
      if (ch === "'") quote = null;
    } else {
      if (ch === '"' || ch === "'") { quote = ch; cur += ch; }
      else if (ch === "{" || ch === "[") { depth++; cur += ch; }
      else if (ch === "}" || ch === "]") { depth = Math.max(0, depth - 1); cur += ch; }
      else if (ch === sep && depth === 0) { out.push(cur.trim()); cur = ""; }
      else cur += ch;
    }
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

function parseScalar(raw) {
  const s = raw.trim();
  if (s === "" || s === "null" || s === "~") return null;
  if (s === "true") return true;
  if (s === "false") return false;
  if (s.startsWith('"') && s.endsWith('"') && s.length >= 2) {
    return unescapeDoubleQuoted(s.slice(1, -1));
  }
  if (s.startsWith("'") && s.endsWith("'") && s.length >= 2) {
    return s.slice(1, -1).replace(/''/g, "'");
  }
  if (s === "{}") return {};
  if (s.startsWith("{") && s.endsWith("}")) {
    const obj = {};
    const inner = s.slice(1, -1).trim();
    if (!inner) return obj;
    for (const pair of splitTopLevel(inner, ",")) {
      const idx = pair.indexOf(":");
      if (idx === -1) throw new Error(`malformed flow mapping entry: ${pair}`);
      const k = pair.slice(0, idx).trim();
      obj[k] = parseScalar(pair.slice(idx + 1));
    }
    return obj;
  }
  if (s.startsWith("[") && s.endsWith("]")) {
    const inner = s.slice(1, -1).trim();
    if (!inner) return [];
    return splitTopLevel(inner, ",").map((item) => parseScalar(item));
  }
  return s;
}

export function parseRunLedger(text) {
  const blocks = [...text.matchAll(/```ya?ml\r?\n([\s\S]*?)\r?\n```/gi)].map((m) => m[1]);
  const src = blocks.find((b) => /^run:\s*(?:#.*)?$/m.test(b)) ?? text;
  const lines = src.split(/\r?\n/);
  const runIdx = lines.findIndex((l) => /^run:\s*(?:#.*)?$/.test(l));
  if (runIdx === -1) throw new Error("ledger missing top-level 'run:' mapping");

  const run = {};
  let currentKey = null;
  let currentObjItem = null;
  for (let i = runIdx + 1; i < lines.length; i++) {
    const rawLine = lines[i];
    const cleaned = stripComment(rawLine);
    if (!cleaned.trim()) continue;
    if (/^\s*\t/.test(cleaned)) throw new Error(`tabs not allowed in ledger indentation (line ${i + 1})`);
    const indent = cleaned.match(/^ */)[0].length;
    if (indent === 0) break;
    if (indent % 2 !== 0) throw new Error(`unexpected indentation on ledger line ${i + 1}`);
    const trimmed = cleaned.trim();
    if (indent === 2) {
      const m = trimmed.match(/^([a-z_][a-z0-9_]*):(?:\s*(.*))?$/);
      if (!m) throw new Error(`malformed ledger line ${i + 1}: ${trimmed}`);
      const [, key, rest = ""] = m;
      if (Object.hasOwn(run, key)) throw new Error(`duplicate ledger key "${key}"`);
      currentKey = key;
      currentObjItem = null;
      run[key] = rest.trim() === "" ? null : parseScalar(rest);
    } else if (indent >= 4 && currentKey) {
      if (trimmed.startsWith("- ")) {
        if (!Array.isArray(run[currentKey])) run[currentKey] = [];
        const itemText = trimmed.slice(2).trim();
        const kv = itemText.match(/^([a-zA-Z0-9_-]+):(?:\s*(.*))?$/);
        if (kv && !itemText.startsWith('"') && !itemText.startsWith("'")) {
          currentObjItem = { [kv[1]]: parseScalar(kv[2] ?? "") };
          run[currentKey].push(currentObjItem);
        } else {
          currentObjItem = null;
          run[currentKey].push(parseScalar(itemText));
        }
      } else {
        const m = trimmed.match(/^([a-zA-Z0-9_-]+):(?:\s*(.*))?$/);
        if (!m) throw new Error(`malformed nested ledger line ${i + 1}: ${trimmed}`);
        if (indent >= 6 && currentObjItem) {
          currentObjItem[m[1]] = parseScalar(m[2] ?? "");
        } else {
          currentObjItem = null;
          if (!run[currentKey] || typeof run[currentKey] !== "object" || Array.isArray(run[currentKey])) {
            run[currentKey] = {};
          }
          if (Object.hasOwn(run[currentKey], m[1])) throw new Error(`duplicate key "${m[1]}" in ${currentKey}`);
          run[currentKey][m[1]] = parseScalar(m[2] ?? "");
        }
      }
    }
  }
  return run;
}

function parseArtifactMeta(text) {
  const meta = {};
  const fm = text.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  const body = fm ? text.slice(fm[0].length) : text;
  const headerLines = [];
  if (fm) {
    headerLines.push(...fm[1].split(/\r?\n/));
  } else {
    let sawMeta = false;
    for (const line of text.split(/\r?\n/)) {
      if (/^##\s/.test(line)) break;
      if (!line.trim()) { if (sawMeta) break; continue; }
      if (/^#\s/.test(line) && !sawMeta) continue;
      if (/^[a-z_][a-z0-9_]*:\s*/i.test(line)) { sawMeta = true; headerLines.push(line); }
      else break;
    }
  }
  for (const line of headerLines) {
    const cleaned = stripComment(line).trim();
    if (!cleaned) continue;
    const m = cleaned.match(/^([a-z_][a-z0-9_]*):\s*(.+?)\s*$/i);
    if (!m) continue;
    const key = m[1].toLowerCase();
    if (!(key in meta)) meta[key] = String(parseScalar(m[2]) ?? "");
  }
  return { meta, body };
}

function hasPassingEvidence(body) {
  for (const rawLine of body.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    if (/\b[1-9]\d*\s+fail(?:ed|ing)?\b/i.test(line)) continue;
    // Accept explicit command/check lines with positive pass count, "0 failed", or command exit 0.
    if (/`[^`]+`\s*->\s*.*\b(?:[1-9]\d*\s+(?:passed|pass|ok)|0\s+failed)\b/i.test(line)) return true;
    if (/\b[1-9]\d*\s+(?:passed|pass)\b/i.test(line) && !/\b0\s+passed\b/i.test(line)) return true;
    if (/(?:`[^`]+`|\S+.*:)\s*.*\bexit(?:\s+code)?\s+0\b/i.test(line)) return true;
  }
  return false;
}

function shaCompatible(a, b) {
  if (!HEX_SHA_RE.test(a) || !HEX_SHA_RE.test(b)) return false;
  const x = a.toLowerCase(), y = b.toLowerCase();
  return x === y || x.startsWith(y) || y.startsWith(x);
}

function gitHead(cwd) {
  try {
    return execFileSync("git", ["-C", cwd, "rev-parse", "HEAD"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return null;
  }
}

function assertNoSecret(value, label, maxLen = 512) {
  if (typeof value !== "string" || !value || value.length > maxLen) {
    throw new Error(`${label} must be a non-empty string (<= ${maxLen} chars)`);
  }
  if (CTRL_RE.test(value)) throw new Error(`${label} contains invalid control characters`);
  if (SECRET_RE.test(value)) throw new Error(`${label} appears to contain a secret token; refusing to record`);
}

export function validateRun(cwd = process.cwd(), { expectHead = null, checkGitHead = false, requireComplete = false } = {}) {
  const root = resolveRoot(cwd);
  const errors = [];
  let run;
  try {
    run = parseRunLedger(readSafeFile(root, ".itp/run.md", "run ledger"));
  } catch (err) {
    return { ok: false, errors: [err.message], run: null };
  }

  if (!VALID_NEXT.has(run.next_phase)) {
    errors.push(`invalid next_phase "${run.next_phase}" (expected ${[...VALID_NEXT].join("|")})`);
  }
  if (run.scale !== undefined && run.scale !== null && !VALID_SCALES.has(run.scale)) {
    errors.push(`invalid scale "${run.scale}" (expected small|standard|full)`);
  }
  if (run.checkpoints !== undefined && run.checkpoints !== null && !VALID_CHECKPOINTS.has(run.checkpoints)) {
    errors.push(`invalid checkpoints "${run.checkpoints}" (expected false|phase|slice)`);
  }

  const completed = run.completed === null || run.completed === undefined ? [] : run.completed;
  if (!Array.isArray(completed)) {
    errors.push("completed must be a list");
  } else {
    let lastIdx = -1;
    const seen = new Set();
    for (const phase of completed) {
      const idx = PHASES.indexOf(phase);
      if (idx === -1) errors.push(`invalid completed phase "${phase}"`);
      else if (seen.has(phase)) errors.push(`duplicate completed phase "${phase}"`);
      else if (idx < lastIdx) errors.push(`non-monotonic phase transition: "${phase}" appears after "${PHASES[lastIdx]}"`);
      else lastIdx = idx;
      seen.add(phase);
    }
  }

  const loaded = run.loaded_skills === null || run.loaded_skills === undefined ? [] : run.loaded_skills;
  if (!Array.isArray(loaded)) {
    errors.push("loaded_skills must be a list");
  } else {
    const counts = new Map();
    for (const s of loaded) {
      if (typeof s !== "string" || !s.trim()) { errors.push(`loaded_skills entries must be non-empty strings`); continue; }
      counts.set(s, (counts.get(s) ?? 0) + 1);
    }
    for (const [s, n] of counts) {
      if (n > 2) errors.push(`loaded_skills exceeds repeat bound: "${s}" loaded ${n} times (max 2)`);
    }
  }

  if (run.loaded_by_adapter !== undefined && run.loaded_by_adapter !== null) {
    if (typeof run.loaded_by_adapter !== "object" || Array.isArray(run.loaded_by_adapter)) {
      errors.push("loaded_by_adapter must be a mapping");
    } else {
      for (const [adapter, list] of Object.entries(run.loaded_by_adapter)) {
        if (!Array.isArray(list)) errors.push(`loaded_by_adapter.${adapter} must be a list`);
        else if (list.some((s) => typeof s !== "string" || !s.trim())) errors.push(`loaded_by_adapter.${adapter} entries must be non-empty strings`);
        else if (list.length > 6) errors.push(`adapter "${adapter}" loaded ${list.length} skills (max 6 per invocation)`);
      }
    }
  }

  const gatingComplete = requireComplete || run.next_phase === "complete";
  if (gatingComplete) {
    if (Array.isArray(completed)) {
      for (const req of ["review", "verify"]) {
        if (!completed.includes(req)) errors.push(`completion gate requires "${req}" in completed`);
      }
    }
    if (!run.run_id || typeof run.run_id !== "string" || !ID_RE.test(run.run_id)) {
      errors.push("completion gate requires valid run_id in .itp/run.md");
    }
    if (!run.fixed_point || typeof run.fixed_point !== "string" || CTRL_RE.test(run.fixed_point)) {
      errors.push("completion gate requires valid fixed_point in .itp/run.md");
    }
    if (!run.head_sha || typeof run.head_sha !== "string" || !HEX_SHA_RE.test(run.head_sha)) {
      errors.push("completion gate requires hex head_sha (7-40 chars) in .itp/run.md");
    }

    const observedShas = [];
    if (run.head_sha && HEX_SHA_RE.test(run.head_sha)) observedShas.push(["ledger head_sha", run.head_sha]);
    if (expectHead !== null) {
      if (!HEX_SHA_RE.test(expectHead)) errors.push(`invalid --expect-head "${expectHead}" (expected 7-40 hex chars)`);
      else observedShas.push(["expected HEAD", expectHead]);
    } else if (checkGitHead) {
      const gh = gitHead(root);
      if (!gh) errors.push("cannot resolve git HEAD (not a git repo or no commits)");
      else observedShas.push(["git HEAD", gh]);
    }

    const artifactsMap = run.artifacts && typeof run.artifacts === "object" && !Array.isArray(run.artifacts) ? run.artifacts : {};
    const reviewRel = typeof artifactsMap.review === "string" && artifactsMap.review ? artifactsMap.review : "docs/work/review.md";
    const verifyRel = typeof artifactsMap.verification === "string" && artifactsMap.verification ? artifactsMap.verification : "docs/work/verification.md";

    for (const [label, rel] of [["review report", reviewRel], ["verification report", verifyRel]]) {
      let text;
      try {
        text = readSafeFile(root, rel, label);
      } catch (err) {
        errors.push(`completion gate: ${err.message}`);
        continue;
      }
      const { meta, body } = parseArtifactMeta(text);
      if (run.run_id && meta.run_id !== run.run_id) {
        errors.push(`${rel}: run_id "${meta.run_id ?? "(missing)"}" does not match ledger "${run.run_id}"`);
      }
      if (run.fixed_point && meta.fixed_point !== run.fixed_point) {
        errors.push(`${rel}: fixed_point "${meta.fixed_point ?? "(missing)"}" does not match ledger "${run.fixed_point}"`);
      }
      if (!meta.head_sha || !HEX_SHA_RE.test(meta.head_sha)) {
        errors.push(`${rel}: head_sha "${meta.head_sha ?? "(missing)"}" missing or invalid`);
      } else {
        observedShas.push([`${rel} head_sha`, meta.head_sha]);
      }
      if (label === "review report") {
        const verdict = (meta.verdict ?? meta.status ?? "").toLowerCase();
        if (!VALID_REVIEW_VERDICTS.has(verdict)) {
          errors.push(`${rel}: verdict must be "approved" or "pass" (found "${verdict || "(missing)"}")`);
        }
      } else {
        const verdict = (meta.verdict ?? meta.status ?? "").toLowerCase();
        if (verdict !== "pass") {
          errors.push(`${rel}: verdict must be "pass" (found "${verdict || "(missing)"}")`);
        }
        if (!hasPassingEvidence(body)) {
          errors.push(`${rel}: missing recorded passing command/check evidence`);
        }
      }
    }

    // Check pairwise compatibility against the longest observed SHA so short prefixes cannot collide.
    if (observedShas.length >= 2) {
      const longest = observedShas.reduce((a, b) => (b[1].length > a[1].length ? b : a));
      for (const [label, sha] of observedShas) {
        if (!shaCompatible(sha, longest[1])) {
          errors.push(`stale ${label} "${sha}" does not match ${longest[0]} "${longest[1]}"`);
        }
      }
    }
  }

  return { ok: errors.length === 0, errors, run };
}

function isProcessAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; }
  catch (err) { return err.code !== "ESRCH"; }
}

function currentBranch(cwd) {
  try {
    return execFileSync("git", ["-C", cwd, "rev-parse", "--abbrev-ref", "HEAD"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return "unknown";
  }
}

function isLockStale(existing) {
  if (!existing || typeof existing !== "object" || Array.isArray(existing)) return true;
  const expMs = Date.parse(existing.expiresAt);
  const expired = !Number.isFinite(expMs) || Date.now() > expMs;
  if (expired) return true;
  if (existing.pid === null || existing.pid === undefined) return false;
  return !isProcessAlive(existing.pid);
}

function withMetaLock(root, fn) {
  const opsRel = ".itp/.lock.ops";
  const opsPath = checkNoSymlinksInside(root, assertSafeRelPath(opsRel, "lock mutex"), "lock mutex");
  mkdirSync(join(root, ".itp"), { recursive: true });
  let acquired = false;
  for (let i = 0; i < 10; i++) {
    try {
      writeFileSync(opsPath, String(Date.now()), { flag: "wx", mode: 0o600 });
      acquired = true;
      break;
    } catch (err) {
      if (err.code !== "EEXIST") throw err;
      const st = lstatOrNull(opsPath);
      if (st && Date.now() - st.mtimeMs > 5000) {
        try { rmSync(opsPath); } catch { /* raced */ }
      } else {
        const end = Date.now() + 20;
        while (Date.now() < end) { /* short backoff */ }
      }
    }
  }
  if (!acquired) throw new Error("lock operation busy; retry");
  try { return fn(); }
  finally { try { rmSync(opsPath); } catch { /* ignore */ } }
}

function readLockJson(root) {
  const raw = readSafeFile(root, ".itp/lock.json", "workspace lock");
  try { return { corrupt: false, data: JSON.parse(raw) }; }
  catch { return { corrupt: true, data: null }; }
}

export function acquireLock(cwd, { session, pid = null, ttlSeconds = 3600, branch = null } = {}) {
  if (!session || !ID_RE.test(session)) throw new Error("valid --session ID required");
  if (pid !== null && (!Number.isInteger(pid) || pid <= 0)) throw new Error("--pid must be a positive integer");
  if (!Number.isInteger(ttlSeconds) || ttlSeconds < 1 || ttlSeconds > 86400) throw new Error("--ttl must be 1..86400 seconds");
  const root = resolveRoot(cwd);
  const lockRel = ".itp/lock.json";
  const lockPath = checkNoSymlinksInside(root, assertSafeRelPath(lockRel, "workspace lock"), "workspace lock");
  mkdirSync(join(root, ".itp"), { recursive: true });

  const now = Date.now();
  const payload = {
    pid,
    session,
    branch: branch ?? currentBranch(root),
    startedAt: new Date(now).toISOString(),
    expiresAt: new Date(now + ttlSeconds * 1000).toISOString(),
  };

  try {
    writeFileSync(lockPath, JSON.stringify(payload, null, 2) + "\n", { flag: "wx", mode: 0o600 });
    return payload;
  } catch (err) {
    if (err.code !== "EEXIST") throw err;
  }

  return withMetaLock(root, () => {
    const st = lstatOrNull(lockPath);
    if (!st) {
      writeFileSync(lockPath, JSON.stringify(payload, null, 2) + "\n", { flag: "wx", mode: 0o600 });
      return payload;
    }
    const { corrupt, data } = readLockJson(root);
    if (!corrupt && !isLockStale(data)) {
      throw new Error(`workspace locked by session "${data.session}" (pid ${data.pid ?? "none"}, expires ${data.expiresAt})`);
    }
    const tmpPath = join(root, ".itp", `.lock.tmp.${process.pid}`);
    writeFileSync(tmpPath, JSON.stringify(payload, null, 2) + "\n", { flag: "wx", mode: 0o600 });
    try { renameSync(tmpPath, lockPath); }
    catch (e) { try { rmSync(tmpPath); } catch { /* ignore */ } throw e; }
    return payload;
  });
}

export function releaseLock(cwd, { session = null, force = false } = {}) {
  if (!session && !force) throw new Error("--session required to release lock");
  const root = resolveRoot(cwd);
  const lockPath = checkNoSymlinksInside(root, assertSafeRelPath(".itp/lock.json", "workspace lock"), "workspace lock");
  if (!lstatOrNull(lockPath)) return { released: false };

  return withMetaLock(root, () => {
    if (!lstatOrNull(lockPath)) return { released: false };
    const { corrupt, data } = readLockJson(root);
    if (corrupt) {
      if (!force) throw new Error("corrupt workspace lock; use --unlock --force to clear");
      rmSync(lockPath);
      return { released: true };
    }
    if (!force && data.session !== session) {
      throw new Error(`cannot release lock owned by session "${data.session}"`);
    }
    if (force && data.session !== session && !isLockStale(data)) {
      throw new Error(`refusing --force unlock while owner "${data.session}" (pid ${data.pid ?? "none"}) is alive and unexpired`);
    }
    rmSync(lockPath);
    return { released: true };
  });
}

export function appendAudit(cwd, { actor, action, target, exitCode }) {
  if (!actor || !ID_RE.test(actor)) throw new Error("valid --actor ID required");
  assertNoSecret(actor, "--actor", 128);
  if (!action || !ACTION_RE.test(action)) throw new Error("valid kebab-case --action required");
  assertNoSecret(target, "--target", 512);
  if (!Number.isInteger(exitCode)) throw new Error("--exit-code integer is required");

  const root = resolveRoot(cwd);
  const entry = { ts: new Date().toISOString(), actor, action, target, exitCode };
  appendSafeFile(root, ".itp/audit.jsonl", JSON.stringify(entry) + "\n", "audit log");
  return entry;
}

const CMD_FLAGS = {
  "--check-ledger": { bool: [], val: ["--cwd", "--expect-head"] },
  "--check-complete": { bool: ["--check-git-head"], val: ["--cwd", "--expect-head"] },
  "--hook": { bool: [], val: ["--cwd"] },
  "--lock": { bool: [], val: ["--cwd", "--session", "--pid", "--ttl"] },
  "--unlock": { bool: ["--force"], val: ["--cwd", "--session"] },
  "--audit": { bool: [], val: ["--cwd", "--actor", "--action", "--target", "--exit-code"] },
};

function parseFlags(cmd, args) {
  const spec = CMD_FLAGS[cmd];
  if (!spec) throw new Error(`unknown command: ${cmd}`);
  const boolSet = new Set(spec.bool);
  const valSet = new Set(spec.val);
  const values = {};
  const bools = new Set();
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (boolSet.has(a)) bools.add(a);
    else if (valSet.has(a)) {
      if (i + 1 >= args.length) throw new Error(`${a} requires a value`);
      if (Object.hasOwn(values, a)) throw new Error(`duplicate option: ${a}`);
      values[a] = args[++i];
    } else {
      throw new Error(`unknown option for ${cmd}: ${a}`);
    }
  }
  return { values, bools };
}

function parseStrictInt(raw, flag, { positive = false } = {}) {
  const re = positive ? POS_INT_RE : INT_RE;
  if (!re.test(raw)) throw new Error(`${flag} must be ${positive ? "a positive integer" : "an integer"}`);
  const n = Number(raw);
  if (!Number.isSafeInteger(n)) throw new Error(`${flag} out of range`);
  return n;
}

function readHookPayload() {
  if (process.stdin.isTTY) return null;
  try {
    const buf = readFileSync(0);
    if (!buf.length || buf.length > 65536) return null;
    const parsed = JSON.parse(buf.toString("utf8"));
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

function runCli(argv) {
  const [cmd, ...rest] = argv;
  if (!cmd || !CMD_FLAGS[cmd]) {
    throw new Error("usage: itp-gate.mjs --check-ledger|--check-complete|--hook claude-stop|--lock|--unlock|--audit [options]");
  }
  let flagArgs = rest;
  if (cmd === "--hook") {
    if (rest[0] !== "claude-stop") throw new Error("usage: itp-gate.mjs --hook claude-stop [--cwd <dir>]");
    flagArgs = rest.slice(1);
  }
  const { values, bools } = parseFlags(cmd, flagArgs);

  if (cmd === "--hook") {
    const payload = readHookPayload();
    if (payload?.stop_hook_active === true) return 0;
    const hookCwd = values["--cwd"] ?? (typeof payload?.cwd === "string" && payload.cwd ? payload.cwd : process.cwd());
    const root = resolveRoot(hookCwd);
    // Never hijack non-ITP repositories without a run ledger.
    if (!lstatOrNull(join(root, ".itp", "run.md"))) return 0;
    const res = validateRun(root, { checkGitHead: true });
    if (!res.ok) {
      for (const e of res.errors) console.error(`itp-gate: ${e}`);
      return 2; // Claude Code Stop hook blocking exit code
    }
    return 0;
  }

  const cwd = values["--cwd"] ?? process.cwd();
  if (cmd === "--check-ledger" || cmd === "--check-complete") {
    const res = validateRun(cwd, {
      expectHead: values["--expect-head"] ?? null,
      checkGitHead: bools.has("--check-git-head"),
      requireComplete: cmd === "--check-complete",
    });
    if (!res.ok) {
      for (const e of res.errors) console.error(`FAIL ${e}`);
      return 1;
    }
    console.log(`ok   ledger valid (next_phase=${res.run.next_phase})`);
    return 0;
  }
  if (cmd === "--lock") {
    const lock = acquireLock(cwd, {
      session: values["--session"],
      pid: Object.hasOwn(values, "--pid") ? parseStrictInt(values["--pid"], "--pid", { positive: true }) : null,
      ttlSeconds: Object.hasOwn(values, "--ttl") ? parseStrictInt(values["--ttl"], "--ttl", { positive: true }) : 3600,
    });
    console.log(JSON.stringify(lock));
    return 0;
  }
  if (cmd === "--unlock") {
    const res = releaseLock(cwd, { session: values["--session"] ?? null, force: bools.has("--force") });
    console.log(JSON.stringify(res));
    return 0;
  }
  if (cmd === "--audit") {
    if (!Object.hasOwn(values, "--exit-code")) throw new Error("--exit-code requires a value");
    const entry = appendAudit(cwd, {
      actor: values["--actor"],
      action: values["--action"],
      target: values["--target"],
      exitCode: parseStrictInt(values["--exit-code"], "--exit-code"),
    });
    console.log(JSON.stringify(entry));
    return 0;
  }
  throw new Error(`unknown command: ${cmd}`);
}

const isMain = (() => { try { return !!process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href; } catch { return false; } })();
if (isMain) {
  try {
    process.exitCode = runCli(process.argv.slice(2));
  } catch (err) {
    console.error(`itp-gate: ${err.message}`);
    process.exitCode = /unknown (?:option|command)|duplicate option|usage:|requires a value|must be (?:a positive integer|an integer)|out of range/.test(err.message) ? 2 : 1;
  }
}
