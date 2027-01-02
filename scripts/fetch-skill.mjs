// Fetch a repo at an exact commit into the shared cache used by install.sh and repin.
// Prints the cache directory (absolute) on success.
// Cache layout: <XDG_CACHE_HOME|~/.cache>/idea-to-production/<owner>__<repo>@<commit>

import { execFileSync } from "node:child_process";
import { mkdirSync, existsSync, lstatSync, realpathSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const REPO_RE = /^[\w.-]+\/[\w.-]+$/;
const COMMIT_RE = /^[0-9a-f]{40}$/;
const ALLOWED_ENV_KEYS = ["PATH", "HOME", "XDG_CACHE_HOME", "LANG", "LC_ALL", "TMPDIR", "HTTPS_PROXY", "HTTP_PROXY", "NO_PROXY", "SSL_CERT_FILE", "SSL_CERT_DIR"];
const POISON_CONFIG_RE = /^\s*(\[filter\b|\[include(if\b|\])|sshCommand\s*=|hooksPath\s*=|fsmonitor\s*=)/im;

function isValidRepo(repo) {
  if (typeof repo !== "string" || !REPO_RE.test(repo)) return false;
  return repo.split("/").every((part) => part !== "." && part !== "..");
}

export function safeGitEnv(baseEnv) {
  const settings = {
    "core.hooksPath": "/dev/null",
    "core.fsmonitor": "false",
    "core.attributesFile": "/dev/null",
    "credential.helper": "",
    "protocol.ext.allow": "never",
    "protocol.file.allow": "never",
    "submodule.recurse": "false",
  };
  const env = {};
  for (const key of ALLOWED_ENV_KEYS) {
    if (baseEnv[key] !== undefined) env[key] = baseEnv[key];
  }
  Object.assign(env, {
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_CONFIG_GLOBAL: "/dev/null",
    GIT_TERMINAL_PROMPT: "0",
    GIT_LFS_SKIP_SMUDGE: "1",
    GIT_CONFIG_COUNT: String(Object.keys(settings).length),
  });
  Object.entries(settings).forEach(([k, v], i) => {
    env[`GIT_CONFIG_KEY_${i}`] = k;
    env[`GIT_CONFIG_VALUE_${i}`] = v;
  });
  return env;
}

function assertCleanCacheRepo(dir, expectedUrl, git) {
  const configPath = join(dir, ".git", "config");
  if (!existsSync(configPath) || lstatSync(configPath).isSymbolicLink()) {
    throw new Error(`fetchSkill: unsafe cache git config in ${dir}`);
  }
  const configText = readFileSync(configPath, "utf8");
  if (POISON_CONFIG_RE.test(configText)) {
    throw new Error(`fetchSkill: disallowed git config directives in ${dir}`);
  }
  let remoteUrl = "";
  try {
    remoteUrl = git("config", "--get", "remote.origin.url").trim();
  } catch {
    throw new Error(`fetchSkill: cache missing remote.origin.url in ${dir}`);
  }
  if (remoteUrl !== expectedUrl) {
    throw new Error(`fetchSkill: cache remote.origin.url mismatch (${remoteUrl} !== ${expectedUrl})`);
  }
}

export function cacheRoot() {
  return join(process.env.XDG_CACHE_HOME || join(homedir(), ".cache"), "idea-to-production");
}

export function fetchSkill(repo, commit, { env = process.env, root = cacheRoot(), sparsePath = null, timeout = 0 } = {}) {
  if (!repo || !commit) throw new Error("fetchSkill: repo and commit are required");
  if (!isValidRepo(repo)) throw new Error(`fetchSkill: invalid repository "${repo}"`);
  if (!COMMIT_RE.test(commit)) throw new Error(`fetchSkill: invalid commit "${commit}"`);
  if (sparsePath && (!/^[\w./-]+$/.test(sparsePath) || sparsePath.split("/").some((p) => !p || p === "." || p === ".." || p === ".git"))) throw new Error("fetchSkill: invalid sparse bundle path");
  const expectedUrl = `https://github.com/${repo}`;
  const dir = join(root, `${repo.replaceAll("/", "__")}@${commit}`);
  const gitEnv = safeGitEnv(env);
  const git = (...args) =>
    execFileSync("git", ["-C", dir, ...args], { env: gitEnv, timeout, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  try {
    if (existsSync(dir) && lstatSync(dir).isSymbolicLink()) {
      throw new Error(`fetchSkill: cache directory is a symlink: ${dir}`);
    }
    if (!existsSync(join(dir, ".git"))) {
      mkdirSync(dir, { recursive: true });
      execFileSync("git", ["-C", dir, "init", "-q"], { env: gitEnv, timeout });
      git("remote", "add", "origin", expectedUrl);
      git("config", "remote.origin.promisor", "true");
      git("config", "remote.origin.partialclonefilter", "blob:none");
    } else {
      assertCleanCacheRepo(dir, expectedUrl, git);
    }
    let head = "";
    try {
      head = git("rev-parse", "HEAD").trim();
    } catch {
      // fresh repository, no HEAD yet
    }
    if (sparsePath) {
      mkdirSync(join(dir, ".git", "info"), { recursive: true });
      writeFileSync(join(dir, ".git", "info", "sparse-checkout"), `/${sparsePath}/\n`);
      git("config", "core.sparseCheckout", "true");
      git("config", "core.sparseCheckoutCone", "false");
    } else {
      let wasSparse = false;
      try {
        wasSparse = git("config", "--get", "core.sparseCheckout").trim() === "true";
      } catch {
        wasSparse = false;
      }
      if (wasSparse) {
        git("config", "core.sparseCheckout", "false");
        if (head === commit) git("read-tree", "-mu", "HEAD");
      }
    }
    if (head !== commit) {
      git("fetch", "-q", "--depth", "1", "--filter=blob:none", "origin", commit);
      git("checkout", "-q", "--force", "FETCH_HEAD");
    } else if (sparsePath) git("read-tree", "-mu", "HEAD");
    return dir;
  } catch (err) {
    const detail = (err.stderr || "").toString().trim() || err.message;
    throw new Error(`fetch ${repo}@${commit} failed: ${detail}`);
  }
}

const isMain = (() => { try { return !!process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href; } catch { return false; } })();
if (isMain) {
  const [repo, commit] = process.argv.slice(2);
  if (!repo || !commit) {
    console.error("usage: fetch-skill.mjs <owner/repo> <commit>");
    process.exit(2);
  }
  try {
    process.stdout.write(fetchSkill(repo, commit));
  } catch (err) {
    console.error(`fetch-skill: ${err.message}`);
    process.exit(1);
  }
}
