#!/usr/bin/env node
// code-review-ai-agent: reads refs from stdin and runs the runner (Windows-safe, no sh/WSL)
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const cwd = process.cwd();
const runnerPath = path.join(cwd, 'node_modules', 'code-review-ai-agent', 'dist', 'index.js');
if (!fs.existsSync(runnerPath)) process.exit(0);

let stdin = '';
try {
  stdin = fs.readFileSync(0, 'utf8');
} catch {
  // stdin not available
}
const lines = stdin.trim().split('\n').filter(Boolean);
const refsList = lines.map((line) => line.split(/\s+/)[2]).filter(Boolean).join(' ');
const first = lines[0];
const parts = first ? first.split(/\s+/) : [];
const localSha = parts[1] || '';
const remoteSha = parts[3] || '';

const result = spawnSync(process.execPath, [runnerPath, 'pre-push', refsList, remoteSha, localSha], { stdio: 'inherit', cwd, env: process.env });
const exitCode = result.status === 0 ? 0 : 1;
if (exitCode !== 0) {
  console.error('Push blocked by code-review-ai-agent');
}
process.exitCode = exitCode;
process.exit(exitCode);
