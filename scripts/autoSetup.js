const fs = require('fs');
const path = require('path');

const DEFAULT_CRAAI = {
  enabled: true,
  llm: {
    provider: 'ollama',
    model: 'llama3',
    endpoint: 'http://localhost:11434',
    temperature: 0.2,
    timeout: 30000,
  },
  review: {
    trigger: ['pre-commit'],
    blockOn: 'High',
    ignorePatterns: ['node_modules', 'dist'],
    skipBranches: ['publish'],
  },
  prompt: {
    additionalRules: [
      'Check for security issues',
      'Check for performance problems',
      'Follow clean code principles',
    ],
  },
  performance: {
    maxDiffSize: 20000,
  },
};

function isGitRepo(cwd) {
  const gitPath = path.join(cwd, '.git');
  if (!fs.existsSync(gitPath)) return false;
  const stat = fs.statSync(gitPath);
  return stat.isDirectory() || stat.isFile();
}

function ensureConfigFiles(cwd) {
  const craaiPath = path.join(cwd, '.craai.json');
  if (!fs.existsSync(craaiPath)) {
    fs.writeFileSync(craaiPath, JSON.stringify(DEFAULT_CRAAI, null, 2), 'utf8');
  }

  const localPath = path.join(cwd, '.craai.local.json');
  if (!fs.existsSync(localPath)) {
    fs.writeFileSync(localPath, '{}', 'utf8');
  }
}

function ensureGitignore(cwd) {
  const gitignorePath = path.join(cwd, '.gitignore');
  const entry = '.craai.local.json';
  let content = '';
  if (fs.existsSync(gitignorePath)) {
    content = fs.readFileSync(gitignorePath, 'utf8');
    if (content.includes(entry)) return;
    if (!content.endsWith('\n')) content += '\n';
  }
  fs.writeFileSync(gitignorePath, content + entry + '\n', 'utf8');
}

function getPreCommitHookContent() {
  return [
    '#!/usr/bin/env node',
    '// code-review-ai-agent: pre-commit hook',
    "const fs = require('fs');",
    "const path = require('path');",
    "const { spawnSync } = require('child_process');",
    'const cwd = process.cwd();',
    "const runnerPath = path.join(cwd, 'node_modules', 'code-review-ai-agent', 'dist', 'index.js');",
    'if (!fs.existsSync(runnerPath)) process.exit(0);',
    'const result = spawnSync(process.execPath, [runnerPath, \'pre-commit\'], { stdio: \'inherit\', cwd, env: process.env });',
    'const exitCode = result.status === 0 ? 0 : 1;',
    "if (exitCode !== 0) console.error('Commit blocked by code-review-ai-agent');",
    'process.exit(exitCode);',
    '',
  ].join('\n');
}

function installPreCommitHook(cwd) {
  const hooksDir = path.join(cwd, '.git', 'hooks');
  if (!fs.existsSync(hooksDir)) return;
  const hookPath = path.join(hooksDir, 'pre-commit');
  fs.writeFileSync(hookPath, getPreCommitHookContent(), 'utf8');
  try {
    fs.chmodSync(hookPath, 0o755);
  } catch {
    // ignore on Windows
  }
}

function installHooks(cwd) {
  installPreCommitHook(cwd);
}

function getProjectRoot() {
  const initCwd = process.env.INIT_CWD;
  if (initCwd && fs.existsSync(initCwd) && isGitRepo(initCwd)) {
    return path.resolve(initCwd);
  }
  const pkgRoot = path.resolve(__dirname, '..');
  const parentDir = path.resolve(pkgRoot, '..');
  const isInsideNodeModules = path.basename(parentDir) === 'node_modules';
  return isInsideNodeModules ? path.resolve(parentDir, '..') : pkgRoot;
}

function main() {
  try {
    const cwd = getProjectRoot();
    if (!cwd || !isGitRepo(cwd)) process.exit(0);

    ensureConfigFiles(cwd);
    ensureGitignore(cwd);
    installHooks(cwd);
  } catch {
    // never crash install
  }
  process.exit(0);
}

main();
