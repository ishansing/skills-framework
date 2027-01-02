#!/usr/bin/env node
// Minimal file-based enforcement harness for idea-to-production (stdlib-only, Node 20+).
// Supports ledger/completion gating, Claude Code Stop hook mode, lease locking, and audit logging.

import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync, lstatSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { safePath } from "./install-config.mjs";

const PHASES = ["research", "align", "spec", "architecture", "slice", "implement", "review", "verify"];
const VALID_NEXT = new Set([...PHASES, "complete"]);
const VALID_SCALES = new Set(["small", "standard", "full"]);
const VALID_CHECKPOINTS = new Set([false, true, "false", "phase", "slice"]);
const HEX_SHA_RE = /^[0-9a-f]{7,40}$/i;
const ID_RE = /^[A-Za-z0-9._:-]+$/;
const ACTION_RE = /^[a-z0-9-]+$/;
const CTRL_RE = /[\u0000-\u001F\u007F]/;
const SECRET_RE = /\b(?:gh[pousr]_[A-Za-z0-9]{10,}|github_pat_[A-Za-z0-9_]{10,}|sk-[A-Za-z0-9_-]{12,}|AKIA[0-9A-Z]{16}|Bearer\s+\S+)/;
const PASS_EVIDENCE_RE = /(?:->.*\b(?:pass|passed|ok|0 failed)\b|\b\d+\s+(?:passed|pass|ok)\b|\bexit(?:ed)?(?:\s+with)?(?:\s+code)?\s+0\b)/i;

function lstatOrNull(p) {
  try { return lstatSync(p); }
  catch (err) { if (err.code === "ENOENT") return null; throw err; }
}

function readSafeFile(p, label) {
  safePath(p);
  const st = lstatOrNull(p);
  if (!st) throw new Error(`${label} not found: ${p}`);
  if (st.isSymbolicLink() || !st.isFile()) throw new Error(`${label} must be a regular file (no symlinks): ${p}`);
  return readFileSync(p, "utf8");
}

function stripComment(line) {
  let quote = null;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if ((ch === '"' || ch === "'") && line[i - 1] !== "\\") {
      quote = quote === ch ? null : (quote ?? ch);
    } else if (ch === "#" && !quote && (i === 0 || /\s/.test(line[i - 1]))) {
      return line.slice(0, i);
    }
  }
  return line;
}

function parseScalar(raw) {
  const s = raw.trim();
  if (s === "" || s === "null" || s === "~") return null;
  if (s === "true") return true;
  if (s === "false") return false;
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    return s.slice(1, -1);
  }
  if (s.startsWith("[") && s.endsWith("]")) {
    const inner = s.slice(1, -1).trim();
    if (!inner) return [];
    return inner.split(",").map((item) => parseScalar(item));
  }
  return s;
}

export function parseRunLedger(text) {
  const fenced = text.match(/```ya?ml\r?\n([\s\S]*?)\r?\n```/i);
  const src = fenced ? fenced[1] : text;
  const lines = src.split(/\r?\n/);
  const runIdx = lines.findIndex((l) => /^run:\s*(?:#.*)?$/.test(l));
  if (runIdx === -1) throw new Error("ledger missing top-level 'run:' mapping");

  const run = {};
  let currentKey = null;
  for (let i = runIdx + 1; i < lines.length; i++) {
    const cleaned = stripComment(lines[i]);
    if (!cleaned.trim()) continue;
    const indent = cleaned.match(/^ */)[0].length;
    if (indent === 0) break;
    const trimmed = cleaned.trim();
    if (indent === 2) {
      const m = trimmed.match(/^([a-z_][a-z0-9_]*):(?:\s*(.*))?$/);
      if (!m) throw new Error(`malformed ledger line ${i + 1}: ${trimmed}`);
      const [, key, rest = ""] = m;
      currentKey = key;
      run[key] = rest.trim() === "" ? null : parseScalar(rest);
    } else if (indent >= 4 && currentKey) {
      if (trimmed.startsWith("- ")) {
        if (!Array.isArray(run[currentKey])) run[currentKey] = [];
        run[currentKey].push(parseScalar(trimmed.slice(2)));
      } else {
        const m = trimmed.match(/^([a-zA-Z0-9_-]+):(?:\s*(.*))?$/);
        if (!m) throw new Error(`malformed nested ledger line ${i + 1}: ${trimmed}`);
        if (!run[currentKey] || typeof run[currentKey] !== "object" || Array.isArray(run[currentKey])) {
          run[currentKey] = {};
        }
        run[currentKey][m[1]] = parseScalar(m[2] ?? "");
      }
    }
  }
  return run;
}

function parseArtifactMeta(text) {
  const meta = {};
  const fm = text.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  const body = fm ? text.slice(fm[0].length) : text;
  const headerLines = fm ? fm[1].split(/\r?\n/) : [];
  if (!fm) {
    for (const line of text.split(/\r?\n/)) {
      if (/^##\s/.test(line)) break;
      headerLines.push(line);
    }
  }
  for (const line of headerLines) {
    const m = line.match(/^([a-z_][a-z0-9_]*):\s*(.+?)\s*$/i);
    if (!m) continue;
    const key = m[1].toLowerCase();
    if (!(key in meta)) meta[key] = String(parseScalar(m[2]) ?? "");
  }
  return { meta, body };
}

function shaMatches(a, b) {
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

function assertNoSecret(value, label) {
  if (typeof value !== "string" || CTRL_RE.test(value)) throw new Error(`${label} contains invalid control characters`);
  if (SECRET_RE.test(value)) throw new Error(`${label} appears to contain a secret token; refusing to record`);
}

export function validateRun(cwd = process.cwd(), { expectHead = null, checkGitHead = false, requireComplete = false } = {}) {
  const root = resolve(cwd);
  const ledgerPath = join(root, ".itp", "run.md");
  const errors = [];
  let run;
  try {
    run = parseRunLedger(readSafeFile(ledgerPath, "run ledger"));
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
    for (const s of loaded) counts.set(s, (counts.get(s) ?? 0) + 1);
    for (const [s, n] of counts) {
      if (n > 2) errors.push(`loaded_skills exceeds repeat bound: "${s}" loaded ${n} times (max 2)`);
    }
  }

  if (run.loaded_by_adapter && typeof run.loaded_by_adapter === "object" && !Array.isArray(run.loaded_by_adapter)) {
    for (const [adapter, list] of Object.entries(run.loaded_by_adapter)) {
      if (!Array.isArray(list)) errors.push(`loaded_by_adapter.${adapter} must be a list`);
      else if (list.length > 6) errors.push(`adapter "${adapter}" loaded ${list.length} skills (max 6 per invocation)`);
    }
  }

  const gatingComplete = requireComplete || run.next_phase === "complete";
  if (gatingComplete) {
    if (!run.run_id || typeof run.run_id !== "string" || !ID_RE.test(run.run_id)) {
      errors.push("completion gate requires valid run_id in .itp/run.md");
    }
    if (!run.fixed_point || typeof run.fixed_point !== "string") {
      errors.push("completion gate requires fixed_point in .itp/run.md");
    }
    if (!run.head_sha || typeof run.head_sha !== "string" || !HEX_SHA_RE.test(run.head_sha)) {
      errors.push("completion gate requires hex head_sha (7-40 chars) in .itp/run.md");
    }
    const targetHead = expectHead ?? (checkGitHead ? gitHead(root) : null);
    if (targetHead && run.head_sha && !shaMatches(run.head_sha, targetHead)) {
      errors.push(`stale head_sha "${run.head_sha}" does not match expected HEAD "${targetHead}"`);
    }

    for (const [label, rel] of [["review report", "docs/work/review.md"], ["verification report", "docs/work/verification.md"]]) {
      let text;
      try {
        text = readSafeFile(join(root, rel), label);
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
      if (run.head_sha && (!meta.head_sha || !shaMatches(meta.head_sha, run.head_sha))) {
        errors.push(`${rel}: head_sha "${meta.head_sha ?? "(missing)"}" does not match ledger "${run.head_sha}"`);
      }
      if (rel.endsWith("verification.md")) {
        const verdict = (meta.verdict ?? meta.status ?? "").toLowerCase();
        if (verdict !== "pass") {
          errors.push(`${rel}: verdict must be "pass" (found "${verdict || "(missing)"}")`);
        }
        if (!PASS_EVIDENCE_RE.test(body)) {
          errors.push(`${rel}: missing recorded passing command/check evidence`);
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

export function acquireLock(cwd, { session, pid = process.pid, ttlSeconds = 3600, branch = null } = {}) {
  if (!session || !ID_RE.test(session)) throw new Error("valid --session ID required");
  if (!Number.isInteger(ttlSeconds) || ttlSeconds < 1 || ttlSeconds > 86400) throw new Error("--ttl must be 1..86400 seconds");
  const root = resolve(cwd);
  const itpDir = join(root, ".itp");
  const lockPath = join(itpDir, "lock.json");
  safePath(lockPath);
  mkdirSync(itpDir, { recursive: true });

  const now = Date.now();
  const payload = {
    pid,
    session,
    branch: branch ?? currentBranch(root),
    startedAt: new Date(now).toISOString(),
    expiresAt: new Date(now + ttlSeconds * 1000).toISOString(),
  };

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      writeFileSync(lockPath, JSON.stringify(payload, null, 2) + "\n", { flag: "wx", mode: 0o600 });
      return payload;
    } catch (err) {
      if (err.code !== "EEXIST") throw err;
      const existing = JSON.parse(readSafeFile(lockPath, "workspace lock"));
      const expired = Number.isFinite(Date.parse(existing.expiresAt)) && Date.now() > Date.parse(existing.expiresAt);
      const alive = isProcessAlive(existing.pid);
      if (!expired && alive) {
        throw new Error(`workspace locked by session "${existing.session}" (pid ${existing.pid}, expires ${existing.expiresAt})`);
      }
      if (attempt === 1) throw new Error("lock recovery contention; retry");
      rmSync(lockPath);
    }
  }
}

export function releaseLock(cwd, { session, force = false } = {}) {
  if (!session && !force) throw new Error("--session required to release lock");
  const lockPath = join(resolve(cwd), ".itp", "lock.json");
  const st = lstatOrNull(lockPath);
  if (!st) return { released: false };
  const existing = JSON.parse(readSafeFile(lockPath, "workspace lock"));
  if (!force && existing.session !== session) {
    throw new Error(`cannot release lock owned by session "${existing.session}"`);
  }
  if (force && existing.session !== session) {
    const expired = Number.isFinite(Date.parse(existing.expiresAt)) && Date.now() > Date.parse(existing.expiresAt);
    if (!expired && isProcessAlive(existing.pid)) {
      throw new Error(`refusing --force unlock while owner "${existing.session}" (pid ${existing.pid}) is alive and unexpired`);
    }
  }
  rmSync(lockPath);
  return { released: true };
}

export function appendAudit(cwd, { actor, action, target, exitCode }) {
  if (!actor || !ID_RE.test(actor)) throw new Error("valid --actor ID required");
  if (!action || !ACTION_RE.test(action)) throw new Error("valid kebab-case --action required");
  if (!target || typeof target !== "string") throw new Error("--target is required");
  assertNoSecret(target, "--target");
  if (!Number.isInteger(exitCode)) throw new Error("--exit-code integer is required");

  const root = resolve(cwd);
  const itpDir = join(root, ".itp");
  const auditPath = join(itpDir, "audit.jsonl");
  safePath(auditPath);
  const st = lstatOrNull(auditPath);
  if (st && (st.isSymbolicLink() || !st.isFile())) throw new Error(`audit log must be a regular file: ${auditPath}`);
  mkdirSync(itpDir, { recursive: true });
  const entry = { ts: new Date().toISOString(), actor, action, target, exitCode };
  appendFileSync(auditPath, JSON.stringify(entry) + "\n", { mode: 0o600 });
  return entry;
}

function getOpt(args, flag) {
  const i = args.indexOf(flag);
  if (i === -1) return null;
  const val = args[i + 1];
  if (val === undefined || val.startsWith("--")) throw new Error(`${flag} requires a value`);
  return val;
}

function runCli(argv) {
  const [cmd, ...rest] = argv;
  if (!cmd) throw new Error("usage: itp-gate.mjs --check-ledger|--check-complete|--hook claude-stop|--lock|--unlock|--audit [options]");
  const known = new Set(["--cwd", "--expect-head", "--check-git-head", "--session", "--pid", "--ttl", "--force", "--actor", "--action", "--target", "--exit-code"]);
  const valueFlags = new Set(["--cwd", "--expect-head", "--session", "--pid", "--ttl", "--actor", "--action", "--target", "--exit-code"]);

  let positional = null;
  const startIdx = cmd === "--hook" ? 1 : 0;
  if (cmd === "--hook") {
    positional = rest[0];
    if (positional !== "claude-stop") throw new Error("usage: itp-gate.mjs --hook claude-stop [--cwd <dir>]");
  }
  for (let i = startIdx; i < rest.length; i++) {
    const a = rest[i];
    if (!known.has(a)) throw new Error(`unknown option: ${a}`);
    if (valueFlags.has(a)) {
      if (rest[i + 1] === undefined) throw new Error(`${a} requires a value`);
      i++;
    }
  }
  const cwd = getOpt(rest, "--cwd") ?? process.cwd();

  if (cmd === "--check-ledger" || cmd === "--check-complete") {
    const res = validateRun(cwd, {
      expectHead: getOpt(rest, "--expect-head"),
      checkGitHead: rest.includes("--check-git-head"),
      requireComplete: cmd === "--check-complete",
    });
    if (!res.ok) {
      for (const e of res.errors) console.error(`FAIL ${e}`);
      return 1;
    }
    console.log(`ok   ledger valid (next_phase=${res.run.next_phase})`);
    return 0;
  }
  if (cmd === "--hook") {
    // Never hijack non-ITP repositories without a run ledger.
    if (!lstatOrNull(join(resolve(cwd), ".itp", "run.md"))) return 0;
    const res = validateRun(cwd, { checkGitHead: true });
    if (!res.ok) {
      for (const e of res.errors) console.error(`itp-gate: ${e}`);
      return 2; // Claude Code Stop hook blocking exit code
    }
    return 0;
  }
  if (cmd === "--lock") {
    const ttlRaw = getOpt(rest, "--ttl");
    const pidRaw = getOpt(rest, "--pid");
    const lock = acquireLock(cwd, {
      session: getOpt(rest, "--session"),
      pid: pidRaw ? Number(pidRaw) : process.pid,
      ttlSeconds: ttlRaw ? Number(ttlRaw) : 3600,
    });
    console.log(JSON.stringify(lock));
    return 0;
  }
  if (cmd === "--unlock") {
    const res = releaseLock(cwd, { session: getOpt(rest, "--session"), force: rest.includes("--force") });
    console.log(JSON.stringify(res));
    return 0;
  }
  if (cmd === "--audit") {
    const codeRaw = getOpt(rest, "--exit-code");
    const entry = appendAudit(cwd, {
      actor: getOpt(rest, "--actor"),
      action: getOpt(rest, "--action"),
      target: getOpt(rest, "--target"),
      exitCode: codeRaw === null ? NaN : Number(codeRaw),
    });
    console.log(JSON.stringify(entry));
    return 0;
  }
  throw new Error(`unknown command: ${cmd}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    process.exitCode = runCli(process.argv.slice(2));
  } catch (err) {
    console.error(`itp-gate: ${err.message}`);
    process.exitCode = /unknown (?:option|command)|usage:|requires a value/.test(err.message) ? 2 : 1;
  }
}
