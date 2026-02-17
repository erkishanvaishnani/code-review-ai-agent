#!/usr/bin/env node
// code-review-ai-agent: pre-commit hook (reviews staged changes)
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const cwd = process.cwd();
const runnerPath = path.join(cwd, 'node_modules', 'code-review-ai-agent', 'dist', 'index.js');
if (!fs.existsSync(runnerPath)) process.exit(0);

const result = spawnSync(process.execPath, [runnerPath, 'pre-commit'], { stdio: 'inherit', cwd, env: process.env });
const exitCode = result.status === 0 ? 0 : 1;
if (exitCode !== 0) {
  console.error('Commit blocked by code-review-ai-agent');
}
process.exitCode = exitCode;
process.exit(exitCode);
