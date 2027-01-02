#!/usr/bin/env node
// Validate a GitHub PR identifier (positive integer or GitHub PR URL) before passing to `gh`.
// Exit codes: 0 valid; 2 invalid/flag-shaped input.

import { realpathSync } from "node:fs";
import { pathToFileURL } from "node:url";

const PR_NUM_RE = /^[1-9][0-9]*$/;
const PR_URL_RE = /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/[1-9][0-9]*$/;

export function isValidPrArg(value) {
  return typeof value === "string" && (PR_NUM_RE.test(value) || PR_URL_RE.test(value));
}

const isMain = (() => { try { return !!process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href; } catch { return false; } })();
if (isMain) {
  const value = process.argv[2];
  if (!isValidPrArg(value)) {
    console.error(`invalid PR argument (expected positive integer or https://github.com/<owner>/<repo>/pull/<n>): ${String(value ?? "")}`);
    process.exit(2);
  }
}
