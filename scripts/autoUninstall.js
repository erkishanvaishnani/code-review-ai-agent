const fs = require('fs');
const path = require('path');

const MARKER = 'code-review-ai-agent';
const CRAAI_ENTRY = '.craai.local.json';

function isGitRepo(cwd) {
  const gitPath = path.join(cwd, '.git');
  if (!fs.existsSync(gitPath)) return false;
  const stat = fs.statSync(gitPath);
  return stat.isDirectory() || stat.isFile();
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

function removeHookIfOurs(cwd, hookName) {
  const hookPath = path.join(cwd, '.git', 'hooks', hookName);
  if (!fs.existsSync(hookPath)) return;
  let content = fs.readFileSync(hookPath, 'utf8');
  const normalized = content.replace(/\r\n/g, '\n');
  if (!normalized.includes(MARKER)) return;
  const scriptName = hookName === 'pre-commit' ? 'pre-commit-hook.js' : 'pre-push-hook.js';
  const hasOurScript = normalized.includes('scripts/' + scriptName) || normalized.includes('scripts\\' + scriptName);
  const hasRunner = (normalized.includes('runner.js') || normalized.includes('dist/index.js')) && normalized.includes('spawnSync');
  const hasExitCode = normalized.includes('exit $?');
  if (hasOurScript && (hasExitCode || hasRunner)) {
    fs.unlinkSync(hookPath);
    return;
  }
  if (hasRunner && (normalized.includes("'pre-commit'") || normalized.includes('"pre-commit"') || normalized.includes("'pre-push'") || normalized.includes('"pre-push"') || normalized.includes('dist/index.js'))) {
    fs.unlinkSync(hookPath);
    return;
  }
  if (hookName !== 'pre-push') return;
  const blockRegex = /(^|\n)(# code-review-ai-agent\n[\s\S]*?^fi\n?)/m;
  let newContent = normalized.replace(blockRegex, (_, before) => (before === '\n' ? '\n' : '')).replace(/\n{2,}/g, '\n').trim();
  if (!newContent || newContent === '#!/bin/sh') {
    fs.unlinkSync(hookPath);
    return;
  }
  fs.writeFileSync(hookPath, newContent, 'utf8');
}

function removePrePushBlock(cwd) {
  removeHookIfOurs(cwd, 'pre-push');
}

function removeConfigFiles(cwd) {
  const craaiPath = path.join(cwd, '.craai.json');
  const localPath = path.join(cwd, '.craai.local.json');
  if (fs.existsSync(craaiPath)) fs.unlinkSync(craaiPath);
  if (fs.existsSync(localPath)) fs.unlinkSync(localPath);
}

function removeGitignoreEntry(cwd) {
  const gitignorePath = path.join(cwd, '.gitignore');
  if (!fs.existsSync(gitignorePath)) return;
  let content = fs.readFileSync(gitignorePath, 'utf8').replace(/\r\n/g, '\n');
  const lines = content.split('\n').filter((line) => line.trim() !== CRAAI_ENTRY);
  const newContent = lines.join('\n').trimEnd();
  fs.writeFileSync(gitignorePath, newContent ? newContent + '\n' : '', 'utf8');
}

function main() {
  try {
    const cwd = getProjectRoot();
    if (!cwd || !isGitRepo(cwd)) process.exit(0);

    removeHookIfOurs(cwd, 'pre-commit');
    removePrePushBlock(cwd);
    removeConfigFiles(cwd);
    removeGitignoreEntry(cwd);
  } catch {
    // never crash uninstall
  }
  process.exit(0);
}

main();
