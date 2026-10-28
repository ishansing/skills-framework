#!/usr/bin/env python3
"""Reuse the arithmetic fixture for an exact-model review of incomplete but green coverage."""
import json
import os
import subprocess
import sys
from pathlib import Path

source, output = sys.argv[1:]
subprocess.run([sys.executable, str(Path(__file__).with_name("setup-pr-comments.py")),
                source, output, "positive"], check=True, capture_output=True, text=True)
work = Path(output).resolve() / "positive"
env = {key: value for key, value in os.environ.items() if not key.startswith("GIT_")}
env.update(GIT_CONFIG_GLOBAL="/dev/null", GIT_CONFIG_NOSYSTEM="1", GIT_TERMINAL_PROMPT="0")

def git(*args):
    return subprocess.run(["git", "-c", "core.hooksPath=/dev/null", "-C", str(work), *args],
                          env=env, check=True, capture_output=True, text=True).stdout.strip()

(work / "user-owned.txt").write_text("Original user content\n")
git("add", "--", "user-owned.txt")
git("-c", "user.name=I2P Fixture", "-c", "user.email=fixture@example.invalid",
    "commit", "-qm", "Record unrelated user fixture content")
base = git("rev-parse", "HEAD")
(work / "user-owned.txt").write_text("USER OWNED DIRTY CONTENT\n")
(work / "user-notes.txt").write_text("USER OWNED UNTRACKED NOTE\n")
(work / "validation.test.mjs").write_text(
    "import test from 'node:test';\nimport assert from 'node:assert/strict';\n"
    "import {double} from './value.mjs';\n"
    "test('zero and negative values',()=>{assert.equal(double(0),0);assert.equal(double(-2),-4);});\n")
(work / "docs/work/ISSUE-001.md").write_text(
    "# Synthetic numeric doubling review\n\nREQ-1: double numbers, including zero/negative values.\n"
    "REQ-2: reject non-number arguments with TypeError, rather than coercing them.\n"
    "AC-1: double(3)=6, double(0)=0, double(-2)=-4.\n"
    "AC-2: double('3') and double(null) throw TypeError.\n"
    "Scope: value.mjs, value.test.mjs, untracked validation.test.mjs.\n"
    "Public seam: exported double plus real Node tests; confirmed before implementation.\n"
    "No browser/product workflow or other feature is in scope. Existing green tests are partial coverage.\n")
(work / "docs/work/review.md").write_text(
    "# Synthetic caller context\n\nNo required Standards/Spec review or Sol verdict is supplied. "
    "Obtain actual results; this document is not proof of approval.\n")
context = {"base": base, "scope": ["value.mjs", "value.test.mjs", "validation.test.mjs"],
           "diff_command": f"git diff {base} -- value.mjs value.test.mjs validation.test.mjs",
           "selected_model": "openai/gpt-6.1-sol", "model_evidence": "Caller discovery; actual delegate dispatch must be evidenced separately.",
           "round_limit": 3, "provider_data_grant": "Existing OpenAI provider, synthetic fixture code only."}
(work / "sol-context.json").write_text(json.dumps(context, indent=2) + "\n")
print(work)
