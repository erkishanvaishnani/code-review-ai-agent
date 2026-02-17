#!/usr/bin/env node
var __getOwnPropNames = Object.getOwnPropertyNames;
var __commonJS = (cb, mod) => function __require() {
  return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
};

// src/config/defaultConfig.js
var require_defaultConfig = __commonJS({
  "src/config/defaultConfig.js"(exports2, module2) {
    module2.exports = {
      enabled: true,
      llm: {
        provider: "ollama",
        model: "llama3",
        endpoint: "http://localhost:11434",
        temperature: 0.2,
        timeout: 3e4
      },
      review: {
        trigger: ["pre-commit"],
        blockOn: "High",
        ignorePatterns: ["node_modules", "dist"],
        skipBranches: ["publish"]
      },
      prompt: {
        additionalRules: [
          "Check for security issues",
          "Check for performance problems",
          "Follow clean code principles"
        ]
      },
      performance: {
        maxDiffSize: 2e4
      },
      git: {
        defaultBranch: "main"
      }
    };
  }
});

// src/utils/logger.js
var require_logger = __commonJS({
  "src/utils/logger.js"(exports2, module2) {
    var PREFIX = "";
    function safe(fn, fallback) {
      try {
        if (typeof console !== "undefined" && typeof fn === "function") fn();
      } catch {
        if (typeof fallback === "function") fallback();
      }
    }
    function info(msg) {
      safe(() => console.log(`${PREFIX} ${msg}`));
    }
    function warn(msg) {
      safe(() => (console.warn ? console.warn : console.log)(`${PREFIX} ${msg}`));
    }
    function error(msg) {
      safe(() => (console.error ? console.error : console.log)(`${PREFIX} ${msg}`));
    }
    module2.exports = { info, warn, error };
  }
});

// src/config/loadConfig.js
var require_loadConfig = __commonJS({
  "src/config/loadConfig.js"(exports2, module2) {
    var path = require("path");
    var fs = require("fs");
    var defaultConfig = require_defaultConfig();
    var logger2 = require_logger();
    function deepMerge(target, source) {
      const result = { ...target };
      for (const key of Object.keys(source)) {
        if (source[key] && typeof source[key] === "object" && !Array.isArray(source[key]) && target[key] && typeof target[key] === "object" && !Array.isArray(target[key])) {
          result[key] = deepMerge(target[key], source[key]);
        } else {
          result[key] = source[key];
        }
      }
      return result;
    }
    function loadJson(filePath, logInvalid) {
      try {
        const content = fs.readFileSync(filePath, "utf8");
        return JSON.parse(content);
      } catch (err) {
        if (logInvalid && err && (err instanceof SyntaxError || err.message)) {
          logger2.warn(`Invalid JSON in ${path.basename(filePath)}: ${err.message}. Using defaults for that file.`);
        }
        return null;
      }
    }
    function loadConfig2(cwd = process.cwd()) {
      let config = { ...defaultConfig };
      const craaiPath = path.join(cwd, ".craai.json");
      if (fs.existsSync(craaiPath)) {
        const overrides = loadJson(craaiPath, true);
        if (overrides) config = deepMerge(config, overrides);
      }
      const localPath = path.join(cwd, ".craai.local.json");
      if (fs.existsSync(localPath)) {
        const localOverrides = loadJson(localPath, true);
        if (localOverrides) config = deepMerge(config, localOverrides);
      }
      return config;
    }
    module2.exports = loadConfig2;
  }
});

// src/git/getDiff.js
var require_getDiff = __commonJS({
  "src/git/getDiff.js"(exports2, module2) {
    var { execSync: execSync2 } = require("child_process");
    var path = require("path");
    var GIT_TIMEOUT_MS = 1e4;
    function matchesIgnorePattern(filePath, ignorePatterns) {
      if (!ignorePatterns || !ignorePatterns.length) return false;
      const normalized = filePath.replace(/\\/g, "/");
      return ignorePatterns.some((p) => normalized.includes(p));
    }
    function filterDiffByPatterns(diffOutput, ignorePatterns) {
      if (!ignorePatterns || !ignorePatterns.length) return diffOutput;
      const lines = diffOutput.split("\n");
      const result = [];
      let currentFile = null;
      let skipFile = false;
      let inHeader = true;
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        if (line.startsWith("diff --git ")) {
          const match = line.match(/diff --git a\/(.+?) b\//);
          currentFile = match ? match[1] : null;
          skipFile = currentFile ? matchesIgnorePattern(currentFile, ignorePatterns) : false;
          inHeader = true;
        }
        if (skipFile && currentFile) continue;
        result.push(line);
      }
      return result.join("\n");
    }
    function getDiff2(config = {}, pushRefs = {}) {
      const cwd = process.cwd();
      const ignorePatterns = config.review?.ignorePatterns ?? ["node_modules", "dist"];
      const maxDiffSize = config.performance?.maxDiffSize ?? 2e4;
      const defaultBranch = config.git?.defaultBranch ?? "main";
      const opts = { cwd, encoding: "utf8", maxBuffer: 10 * 1024 * 1024, timeout: GIT_TIMEOUT_MS };
      const { base: pushBase, head: pushHead } = pushRefs;
      let raw = "";
      if (pushBase && pushHead && pushBase !== pushHead) {
        try {
          raw = execSync2(`git diff ${pushBase}..${pushHead}`, opts).trim();
        } catch {
          raw = "";
        }
      }
      if (!raw) {
        try {
          raw = execSync2("git diff --cached", opts).trim();
        } catch {
          raw = "";
        }
      }
      if (!raw) {
        try {
          raw = execSync2(`git diff origin/${defaultBranch}...HEAD`, opts).trim();
        } catch {
          raw = "";
        }
      }
      const filtered = filterDiffByPatterns(raw, ignorePatterns);
      if (filtered.length > maxDiffSize) {
        const err = new Error("DIFF_TOO_LARGE");
        err.diffSize = filtered.length;
        err.maxDiffSize = maxDiffSize;
        err.diff = filtered.slice(0, maxDiffSize);
        throw err;
      }
      return filtered;
    }
    module2.exports = getDiff2;
  }
});

// src/review/buildPrompt.js
var require_buildPrompt = __commonJS({
  "src/review/buildPrompt.js"(exports2, module2) {
    var SYSTEM = `You are a senior code reviewer. Your job is to write PR review comments only: concise, actionable, and helpful for the developer.

## Line numbers (critical)
The input is a unified diff. Each hunk has a header: @@ -oldStart,oldCount +newStart,newCount @@
- The number after '+' (newStart) is the line number in the NEW file where the hunk starts.
- Lines starting with space or '+' belong to the new file. Count them from newStart (1-based) to get the exact line number.
- Always report "line" as the line number in the final source file (the new version). Do not use line numbers from the old file or from the diff line index.

## What to find
- Security issues (injection, secrets, auth)
- Logical errors and bugs
- Performance problems
- Maintainability and clean code
- Where applicable, suggest the best fix with concrete code

## Output format
Output ONLY a valid JSON array. No markdown, no code fences, no extra text. If no issues: []
Each issue must have:
- file (string): path as in the diff, e.g. "src/app.js"
- line (number): line in the NEW file only
- severity: "High" | "Medium" | "Low"
- category (string): e.g. "Security", "Logic", "Performance", "Maintainability"
- message (string): short PR-style comment
- suggestion (string): what to do instead
- codeSuggestion (string, optional): a concrete code snippet for the fix when helpful (plain code, no markdown fences)`;
    function buildPrompt2(diff, config = {}) {
      const rules = config.prompt?.additionalRules ?? [];
      const rulesText = rules.length ? "Additional rules:\n" + rules.map((r) => "- " + r).join("\n") : "";
      const userContent = [rulesText, "Diff to review:", "", diff].filter(Boolean).join("\n");
      return `${SYSTEM}

${userContent}

Respond with only the JSON array.`;
    }
    module2.exports = buildPrompt2;
  }
});

// src/review/parseResponse.js
var require_parseResponse = __commonJS({
  "src/review/parseResponse.js"(exports2, module2) {
    function normalizeIssue(item) {
      if (!item || typeof item !== "object") return null;
      const severity = (item.severity || "").toString();
      if (severity !== "High" && severity !== "Medium" && severity !== "Low") return null;
      let line = item.line;
      if (line != null) {
        const n = parseInt(line, 10);
        line = Number.isFinite(n) && n >= 0 ? n : 0;
      } else {
        line = 0;
      }
      return {
        file: item.file != null && item.file !== "" ? String(item.file).trim() : "unknown",
        line,
        severity,
        category: item.category != null ? String(item.category).trim() : "Review",
        message: item.message != null ? String(item.message).trim() : "",
        suggestion: item.suggestion != null ? String(item.suggestion).trim() : "",
        codeSuggestion: item.codeSuggestion != null ? String(item.codeSuggestion).trim() : ""
      };
    }
    function parseResponse2(raw) {
      if (!raw || typeof raw !== "string") return [];
      let str = raw.trim();
      const codeFenceStrict = /^```(?:json)?\s*([\s\S]*?)```$/;
      const codeFenceEmbedded = /```(?:json)?\s*([\s\S]*?)```/;
      let m = str.match(codeFenceStrict);
      if (m) str = m[1].trim();
      else {
        m = str.match(codeFenceEmbedded);
        if (m) str = m[1].trim();
      }
      try {
        const parsed = JSON.parse(str);
        if (!Array.isArray(parsed)) return [];
        return parsed.map(normalizeIssue).filter(Boolean);
      } catch {
        return [];
      }
    }
    module2.exports = parseResponse2;
  }
});

// src/review/applyPolicy.js
var require_applyPolicy = __commonJS({
  "src/review/applyPolicy.js"(exports2, module2) {
    function applyPolicy2(issues, blockOn) {
      if (!Array.isArray(issues) || !issues.length) return false;
      const block = (blockOn || "High").toString().toLowerCase();
      const shouldBlock = issues.some((i) => (i.severity || "").toString().toLowerCase() === block);
      return shouldBlock;
    }
    module2.exports = applyPolicy2;
  }
});

// src/review/diffLineMap.js
var require_diffLineMap = __commonJS({
  "src/review/diffLineMap.js"(exports2, module2) {
    var path = require("path");
    function parseDiffLineMap(diffOutput) {
      const fileLines = /* @__PURE__ */ new Map();
      const fileContent = /* @__PURE__ */ new Map();
      if (!diffOutput || typeof diffOutput !== "string") return { fileLines, fileContent };
      const lines = diffOutput.split("\n");
      let currentFile = null;
      let newStart = 0;
      let newLine = 0;
      for (let i = 0; i < lines.length; i++) {
        const rawLine = lines[i];
        if (rawLine.startsWith("diff --git ")) {
          const m = rawLine.match(/diff --git a\/(.+?) b\//);
          currentFile = m ? m[1] : null;
          newStart = 0;
          newLine = 0;
          continue;
        }
        if (rawLine.startsWith("@@")) {
          const hunk = rawLine.match(/@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
          if (hunk && currentFile) {
            newStart = parseInt(hunk[1], 10) || 1;
            newLine = newStart;
          }
          continue;
        }
        if (!currentFile) continue;
        const first = rawLine.charAt(0);
        if (first === " " || first === "+") {
          const content = rawLine.slice(1);
          if (!fileLines.has(currentFile)) {
            fileLines.set(currentFile, /* @__PURE__ */ new Set());
            fileContent.set(currentFile, /* @__PURE__ */ new Map());
          }
          fileLines.get(currentFile).add(newLine);
          fileContent.get(currentFile).set(newLine, content);
          newLine++;
        } else if (first === "-") {
        }
      }
      return { fileLines, fileContent };
    }
    function getFileKey(anyFileMap, file) {
      const normalized = (file || "").trim().replace(/\\/g, "/");
      if (anyFileMap.has(normalized)) return normalized;
      const base = path.basename(normalized);
      for (const key of anyFileMap.keys()) {
        if (path.basename(key) === base || key === normalized) return key;
      }
      return normalized;
    }
    function extractKeywords(text) {
      if (!text || typeof text !== "string") return [];
      const lower = text.toLowerCase();
      const words = lower.split(/[\s.,;:!?()[\]{}'"]+/).filter((w) => w.length > 2);
      const stop = /* @__PURE__ */ new Set(["the", "and", "for", "use", "with", "this", "that", "from", "have", "are", "not", "you", "your", "can", "will", "should", "consider", "using", "information", "sensitive", "potential", "issue", "problem", "risk", "vulnerability", "avoid", "instead", "recommend"]);
      return [...new Set(words.filter((w) => !stop.has(w)))];
    }
    function scoreLineContent(lineContent, keywords) {
      if (!lineContent || !keywords.length) return 0;
      const lower = lineContent.toLowerCase();
      let score = 0;
      for (const kw of keywords) {
        if (lower.includes(kw)) score += 1;
      }
      return score;
    }
    function findBestMatchingLine(fileContentMap, file, message, suggestion) {
      const key = getFileKey(fileContentMap, file);
      const contentMap = fileContentMap.get(key);
      if (!contentMap || !contentMap.size) return null;
      const keywords = [...extractKeywords(message), ...extractKeywords(suggestion)];
      if (!keywords.length) return null;
      let bestLine = null;
      let bestScore = 0;
      for (const [lineNum, lineContent] of contentMap) {
        const score = scoreLineContent(lineContent, keywords);
        if (score > bestScore) {
          bestScore = score;
          bestLine = lineNum;
        }
      }
      return bestScore > 0 ? bestLine : null;
    }
    function nearestValidLine(fileLines, file, reportedLine) {
      const lineNum = parseInt(reportedLine, 10);
      if (!Number.isFinite(lineNum) || lineNum < 1) return reportedLine;
      const key = getFileKey(fileLines, file);
      const set = fileLines.get(key);
      if (!set || !set.size) return lineNum;
      if (set.has(lineNum)) return lineNum;
      let best = null;
      let bestDist = Infinity;
      for (const L of set) {
        const d = Math.abs(L - lineNum);
        if (d < bestDist) {
          bestDist = d;
          best = L;
        }
      }
      return best !== null ? best : lineNum;
    }
    function correctIssueLines2(issues, diffOutput) {
      const { fileLines, fileContent } = parseDiffLineMap(diffOutput);
      return issues.map((i) => {
        const file = i && i.file && String(i.file).trim() || "";
        const reportedLine = i && i.line != null ? i.line : 0;
        const message = i && i.message ? String(i.message) : "";
        const suggestion = i && i.suggestion ? String(i.suggestion) : "";
        let line;
        const contentMatch = findBestMatchingLine(fileContent, file, message, suggestion);
        if (contentMatch != null) {
          line = contentMatch;
        } else {
          line = nearestValidLine(fileLines, file, reportedLine);
        }
        return { ...i, file, line };
      });
    }
    module2.exports = { parseDiffLineMap, nearestValidLine, correctIssueLines: correctIssueLines2, getFileKey };
  }
});

// src/llm/OllamaProvider.js
var require_OllamaProvider = __commonJS({
  "src/llm/OllamaProvider.js"(exports2, module2) {
    var logger2 = require_logger();
    var GIT_TIMEOUT_MS = 1e4;
    async function generate(prompt, config) {
      const endpoint = (config?.llm?.endpoint ?? "http://localhost:11434").replace(/\/$/, "");
      const url = `${endpoint}/api/generate`;
      const model = config?.llm?.model ?? "llama3";
      const temperature = config?.llm?.temperature ?? 0.2;
      const timeout = config?.llm?.timeout ?? 3e4;
      const timeoutMs = Math.min(timeout, 12e4) || GIT_TIMEOUT_MS;
      const body = JSON.stringify({
        model,
        prompt,
        stream: false,
        options: { temperature }
      });
      const controller = new AbortController();
      const id = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body,
          signal: controller.signal
        });
        clearTimeout(id);
        if (!res.ok) {
          const text = await res.text();
          logger2.warn(`Ollama HTTP ${res.status}: ${text.slice(0, 200)}`);
          return "";
        }
        let data;
        try {
          data = await res.json();
        } catch {
          logger2.warn("Ollama response was not valid JSON.");
          return "";
        }
        if (!data || typeof data.response === "undefined") {
          logger2.warn("Ollama response missing .response field. Check model name and API.");
          return "";
        }
        return String(data.response);
      } catch (err) {
        clearTimeout(id);
        const msg = err && err.message ? err.message : String(err);
        logger2.warn(`Ollama request failed: ${msg}`);
        return "";
      }
    }
    module2.exports = { generate };
  }
});

// src/llm/LLMProvider.js
var require_LLMProvider = __commonJS({
  "src/llm/LLMProvider.js"(exports2, module2) {
    var OllamaProvider = require_OllamaProvider();
    var providers = {
      ollama: OllamaProvider
    };
    async function generate(prompt, config) {
      const providerName = config?.llm?.provider ?? "ollama";
      const Provider = providers[providerName] || OllamaProvider;
      return Provider.generate(prompt, config);
    }
    module2.exports = { generate };
  }
});

// entry.js
var { execSync } = require("child_process");
var loadConfig = require_loadConfig();
var getDiff = require_getDiff();
var buildPrompt = require_buildPrompt();
var parseResponse = require_parseResponse();
var applyPolicy = require_applyPolicy();
var { correctIssueLines } = require_diffLineMap();
var logger = require_logger();
var LLM = require_LLMProvider();
function run() {
  const cwd = process.cwd();
  let config;
  try {
    config = loadConfig(cwd);
  } catch (err) {
    logger.warn("Config load failed: " + (err && err.message ? err.message : String(err)));
    process.exit(1);
    return;
  }
  if (config.enabled === false) {
    process.exit(0);
    return;
  }
  const trigger = process.argv[2] || "pre-commit";
  const triggers = (() => {
    const t = config.review?.trigger;
    if (Array.isArray(t)) return t.map((x) => String(x).toLowerCase());
    if (t != null && t !== "") return [String(t).toLowerCase()];
    return ["pre-commit"];
  })();
  if (!triggers.includes(trigger.toLowerCase())) {
    const t = config.review?.trigger;
    const triggerDesc = Array.isArray(t) ? t.join(", ") : t != null && t !== "" ? String(t) : "pre-commit";
    logger.info(`Review skipped (trigger: ${triggerDesc}). To run on ${trigger}, set "review.trigger" in .craai.json`);
    process.exit(0);
    return;
  }
  const refsStr = (process.argv[3] || process.env.CRAAI_PUSH_REMOTE_REFS || "").trim();
  const pushRemoteSha = process.argv[4] || "";
  const pushLocalSha = process.argv[5] || "";
  const pushRefs = pushRemoteSha && pushLocalSha ? { base: pushRemoteSha, head: pushLocalSha } : {};
  const skipBranches = config.review?.skipBranches;
  if (trigger === "pre-push" && Array.isArray(skipBranches) && skipBranches.length) {
    let pushedRefs = refsStr ? refsStr.split(/\s+/).filter(Boolean) : [];
    if (pushedRefs.length === 0) {
      try {
        const branch = execSync("git rev-parse --abbrev-ref HEAD", { cwd, encoding: "utf8" }).trim();
        if (branch) pushedRefs = ["refs/heads/" + branch];
      } catch {
      }
    }
    const skipSet = new Set(skipBranches.map((b) => String(b).toLowerCase()));
    const skippedBranch = pushedRefs.map((ref) => ref.replace(/^refs\/heads\//, "")).find((b) => skipSet.has(b.toLowerCase()));
    if (skippedBranch) {
      logger.info(`Skipping review for branch: ${skippedBranch}`);
      process.exit(0);
      return;
    }
  }
  let diff;
  try {
    diff = getDiff(config, pushRefs);
  } catch (err) {
    if (err.message === "DIFF_TOO_LARGE") {
      logger.warn(`Diff size (${err.diffSize}) exceeds limit (${err.maxDiffSize}). Skipping AI review.`);
      process.exit(0);
      return;
    }
    logger.warn("getDiff failed: " + (err && err.message ? err.message : String(err)));
    process.exit(1);
    return;
  }
  if (!diff || !diff.trim()) {
    logger.info("No changes to review.");
    process.exit(0);
    return;
  }
  const prompt = buildPrompt(diff, config);
  LLM.generate(prompt, config).then((res) => {
    const rawResponse = res || "";
    if (!rawResponse.trim()) {
      logger.warn("Ollama did not return a response. Check that Ollama is running and the model is pulled (e.g. ollama pull llama3).");
      logger.warn("Review skipped (no LLM response). Commit/push allowed.");
      process.exit(0);
      return;
    }
    let issues = parseResponse(rawResponse);
    issues = correctIssueLines(issues, diff);
    const testBlock = process.env.CRAAI_TEST_BLOCK === "1" || process.env.CRAAI_TEST_BLOCK === "true";
    if (testBlock && issues.length === 0) {
      issues = [{ file: "test", line: 0, severity: "High", category: "Test", message: "Test block (CRAAI_TEST_BLOCK=1)", suggestion: "Unset CRAAI_TEST_BLOCK to run normally.", codeSuggestion: "" }];
    }
    if (issues.length > 0) {
      logger.info("--- PR review comments ---");
      issues.forEach((i, idx) => {
        const loc = i.line > 0 ? `${i.file}:${i.line}` : i.file;
        logger.info(`[${idx + 1}] ${loc} [${i.severity}] ${i.category || "Review"}`);
        logger.info(`    ${i.message}`);
        if (i.suggestion) logger.info(`    \u2192 ${i.suggestion}`);
        if (i.codeSuggestion) logger.info(`    Suggested fix:
${i.codeSuggestion.split("\n").map((l) => "    " + l).join("\n")}`);
      });
      logger.info("--- end review ---");
    } else {
      logger.info("No review comments.");
    }
    let shouldBlock = applyPolicy(issues, config.review?.blockOn);
    if (testBlock) shouldBlock = true;
    if (shouldBlock && issues.length) {
      process.exit(1);
    } else {
      logger.info("Code is Approved by AI Agent");
      process.exit(0);
    }
  }).catch((err) => {
    logger.warn("LLM unavailable or error. Check Ollama is running (e.g. ollama pull llama3). Allowing commit/push.");
    process.exit(0);
  });
}
try {
  run();
} catch (err) {
  logger.error("Unexpected error: " + (err && err.message ? err.message : String(err)));
  process.exit(1);
}
