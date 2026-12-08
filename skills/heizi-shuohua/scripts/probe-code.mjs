#!/usr/bin/env node
/**
 * 黑子说话本地代码与 PR 静态验尸探针 (probe-code.mjs)
 * 零依赖读取本地目录或单文件（可选 --diff <git-ref>）：
 * 统计上帝文件、深层嵌套、TODO/console.log/any/@ts-ignore 坟场、
 * 空 catch 块、AI 水注释、测试比、以及打码后的疑似密钥与高危模式。
 * 安全红线：绝不把完整密钥原文写入输出！
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const IGNORE_DIRS = new Set([
  'node_modules', '.git', 'dist', 'build', '.next', '.nuxt', '.wrangler',
  '.svelte-kit', 'coverage', 'vendor', '__pycache__', '.venv', 'venv', 'target', '.heizi-reports',
]);

const CODE_EXTS = new Set([
  '.js', '.mjs', '.cjs', '.ts', '.mts', '.cts', '.jsx', '.tsx',
  '.py', '.go', '.rs', '.java', '.kt', '.rb', '.php', '.sh', '.zsh',
  '.css', '.scss', '.html', '.svelte', '.vue',
]);

const TEST_FILE_RE = /(\.|_)(test|spec)\.[^.]+$|^test_.*\.py$|(^|\/)(__tests__|tests|test)\//i;

const SECRET_PATTERNS = [
  { name: 'OpenAI/Anthropic-like Key', re: /\b(sk-(?:proj-|ant-)?[A-Za-z0-9_-]{16,})\b/g },
  { name: 'GitHub Token', re: /\b(gh[pousr]_[A-Za-z0-9_]{20,})\b/g },
  { name: 'AWS Access Key', re: /\b(AKIA[0-9A-Z]{16})\b/g },
  { name: 'Google API Key', re: /\b(AIza[0-9A-Za-z_-]{30,})\b/g },
  { name: 'Hardcoded Secret Literal', re: /(?:api[_-]?key|secret|password|passwd|private[_-]?key)\s*[:=]\s*['"]([A-Za-z0-9!@#$%^&*_+-]{10,})['"]/gi },
];

const WATER_COMMENT_RE = /\/\/\s*(Helper function to|Initialize the|Handle the|Loop through|Define |Set the|Get the|定义|初始化|处理|获取|循环遍历)/i;

function printUsage() {
  console.error(
    'Usage: probe-code.mjs --path <dir-or-file> [--diff <git-ref>] [--max-files <n>] [--json]',
  );
}

function parseArgs(argv) {
  const opts = { path: '.', diff: '', maxFiles: 300, json: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--path') opts.path = argv[++i] || '.';
    else if (arg === '--diff') opts.diff = argv[++i] || '';
    else if (arg === '--max-files') opts.maxFiles = Math.max(1, Number(argv[++i]) || 300);
    else if (arg === '--json') opts.json = true;
    else if (arg === '-h' || arg === '--help') {
      printUsage();
      process.exit(0);
    }
  }
  return opts;
}

function maskToken(raw) {
  if (!raw) return '****';
  const clean = String(raw);
  if (clean.length <= 6) return `${clean.slice(0, 2)}****`;
  return `${clean.slice(0, 4)}****(${clean.length}chars)`;
}

function collectFiles(targetPath, maxFiles) {
  const resolved = path.resolve(targetPath);
  if (!fs.existsSync(resolved)) {
    return { error: `路径不存在: ${targetPath}`, root: resolved, files: [] };
  }

  const stat = fs.statSync(resolved);
  if (stat.isFile()) {
    return { root: path.dirname(resolved), files: [resolved] };
  }

  const files = [];
  const stack = [resolved];
  while (stack.length > 0 && files.length < maxFiles) {
    const dir = stack.pop();
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (files.length >= maxFiles) break;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (!IGNORE_DIRS.has(entry.name)) stack.push(full);
      } else if (entry.isFile()) {
        if (entry.name.endsWith('.d.ts')) continue;
        const ext = path.extname(entry.name).toLowerCase();
        if (CODE_EXTS.has(ext) || entry.name === 'package.json') {
          files.push(full);
        }
      }
    }
  }
  return { root: resolved, files };
}

function scanSingleFile(filePath, relPath) {
  const text = fs.readFileSync(filePath, 'utf8');
  const lines = text.split(/\r?\n/);
  const ext = path.extname(filePath).toLowerCase();

  let maxIndent = 0;
  let todoCount = 0;
  let consoleLogCount = 0;
  let anyCount = 0;
  let tsIgnoreCount = 0;
  let waterCommentCount = 0;
  let emptyCatchCount = 0;
  const securityHits = [];
  const sampleLocations = {
    todos: [],
    consoles: [],
    emptyCatches: [],
    dangerousCalls: [],
  };

  const isTest = TEST_FILE_RE.test(relPath);

  for (let idx = 0; idx < lines.length; idx += 1) {
    const lineNo = idx + 1;
    const line = lines[idx];
    const trimmed = line.trim();
    if (!trimmed) continue;

    // Indent heuristic (spaces/2 or tabs)
    const leading = line.match(/^(\s*)/)?.[1] || '';
    const indentLevel = leading.includes('\t')
      ? leading.length
      : Math.floor(leading.length / 2);
    if (indentLevel > maxIndent) maxIndent = indentLevel;

    if (/(?:\/\/|#|\/\*|\*)\s*.*\b(TODO|FIXME|HACK|XXX)\b/.test(line) && !trimmed.startsWith('* 统计') && !/test\(line\)/.test(line)) {
      todoCount += 1;
      if (sampleLocations.todos.length < 5) {
        sampleLocations.todos.push(`${relPath}:${lineNo} ${trimmed.slice(0, 80)}`);
      }
    }

    if (!isTest && /\bconsole\.(log|debug|info)\s*\(/.test(line)) {
      consoleLogCount += 1;
      if (sampleLocations.consoles.length < 5) {
        sampleLocations.consoles.push(`${relPath}:${lineNo}`);
      }
    }

    if (ext === '.ts' || ext === '.tsx' || ext === '.mts') {
      const m = line.match(/:\s*any\b|\bas\s+any\b|<any>/g);
      if (m) anyCount += m.length;
      if (/@ts-ignore|@ts-expect-error|eslint-disable/.test(line)) tsIgnoreCount += 1;
    }

    if (WATER_COMMENT_RE.test(trimmed)) waterCommentCount += 1;

    // Empty catch heuristic (single line or immediate next line)
    if (/\bcatch\b[^{]*\{\s*\}/.test(line) || (/\bcatch\b[^{]*\{\s*$/.test(line) && lines[idx + 1]?.trim() === '}')) {
      emptyCatchCount += 1;
      if (sampleLocations.emptyCatches.length < 5) {
        sampleLocations.emptyCatches.push(`${relPath}:${lineNo}`);
      }
    }

    if (!isTest && !/\/.*eval.*\/\.test\(/.test(line) && /\b(eval|new Function)\s*\(|dangerouslySetInnerHTML|\.innerHTML\s*=/.test(line)) {
      sampleLocations.dangerousCalls.push(`${relPath}:${lineNo} ${trimmed.slice(0, 80)}`);
    }

    // Secret scanning (strictly masked)
    if (!isTest) {
      for (const pat of SECRET_PATTERNS) {
        pat.re.lastIndex = 0;
        const m = pat.re.exec(line);
        if (m && m[1]) {
          // Skip obvious placeholders / env lookups
          if (/your[_-]|example|placeholder|xxxx|0000|process\.env/i.test(m[1])) continue;
          securityHits.push({
            type: pat.name,
            location: `${relPath}:${lineNo}`,
            masked: maskToken(m[1]),
          });
        }
      }
    }
  }

  return {
    relPath,
    lines: lines.length,
    bytes: Buffer.byteLength(text, 'utf8'),
    isTest,
    maxIndent,
    todoCount,
    consoleLogCount,
    anyCount,
    tsIgnoreCount,
    waterCommentCount,
    emptyCatchCount,
    securityHits,
    sampleLocations,
  };
}

function probeGitInfo(rootDir, diffRef) {
  try {
    execFileSync('git', ['rev-parse', '--is-inside-work-tree'], { cwd: rootDir, stdio: 'pipe' });
  } catch {
    return { isGitRepo: false };
  }

  const info = { isGitRepo: true, recentCommits: [], diffStat: null };
  try {
    const logOut = execFileSync(
      'git',
      ['log', '-n', '10', '--pretty=format:%h %s'],
      { cwd: rootDir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
    );
    info.recentCommits = logOut.split('\n').filter(Boolean);
  } catch {
    // ignore empty git repo without commits
  }

  if (diffRef) {
    try {
      info.diffStat = execFileSync(
        'git',
        ['diff', '--stat', diffRef],
        { cwd: rootDir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
      ).trim();
    } catch (err) {
      info.diffError = err?.message || String(err);
    }
  }
  return info;
}

function buildAutoFlags(summary) {
  const flags = [];
  const add = (severityHint, hat, code, evidence) => flags.push({ severityHint, hat, code, evidence });

  if (summary.totals.securityHits.length > 0) {
    const sample = summary.totals.securityHits.slice(0, 3).map((s) => `${s.location} (${s.type}: ${s.masked})`).join('; ');
    add('P0', '[安全黑客]', 'POSSIBLE_HARDCODED_SECRET', `检测到疑似硬编码密钥: ${sample}`);
  }
  if (summary.totals.dangerousCalls.length > 0) {
    add('P1', '[安全黑客]', 'DANGEROUS_EVAL_OR_HTML', `存在高危执行/DOM注入模式: ${summary.totals.dangerousCalls.slice(0, 4).join('; ')}`);
  }
  if (summary.totals.emptyCatches > 0) {
    add('P1', '[安全黑客]', 'EMPTY_CATCH_SWALLOW', `发现 ${summary.totals.emptyCatches} 处空 catch {} 静默吞异常: ${summary.samples.emptyCatches.join(', ')}`);
  }
  if (summary.totals.sourceFiles >= 5 && summary.totals.testFiles === 0) {
    add('P1', '[接盘维护侠]', 'ZERO_TESTS', `${summary.totals.sourceFiles} 个源码文件，0 个测试文件`);
  }
  if (summary.godFiles.length > 0) {
    const sample = summary.godFiles.slice(0, 4).map((g) => `${g.relPath} (${g.lines} 行)`).join(', ');
    add('P1', '[暴躁架构师]', 'GOD_FILES', `存在超 400 行上帝文件: ${sample}`);
  }
  if (summary.totals.anyCount + summary.totals.tsIgnoreCount >= 5) {
    add('P1', '[接盘维护侠]', 'TS_TYPE_ESCAPE', `TS 代码中发现 ${summary.totals.anyCount} 次 any 与 ${summary.totals.tsIgnoreCount} 次 @ts-ignore/eslint-disable`);
  }
  if (summary.totals.consoleLogs >= 5) {
    add('P2', '[接盘维护侠]', 'CONSOLE_LOG_GRAVEYARD', `生产代码残留 ${summary.totals.consoleLogs} 处 console.log (${summary.samples.consoles.join(', ')})`);
  }
  if (summary.totals.todos >= 4) {
    add('P2', '[接盘维护侠]', 'TODO_DEBT', `遗留 ${summary.totals.todos} 条 TODO/FIXME: ${summary.samples.todos.slice(0, 3).join(' | ')}`);
  }
  if (summary.deepNestingFiles.length > 0) {
    add('P2', '[暴躁架构师]', 'DEEP_NESTING', `深层缩进 (>=7 级) 文件: ${summary.deepNestingFiles.map((f) => `${f.relPath}(max=${f.maxIndent})`).join(', ')}`);
  }
  if (summary.totals.waterComments >= 5) {
    add('P2', '[AI味雷达]', 'AI_WATER_COMMENTS', `命中 ${summary.totals.waterComments} 处疑似 AI 废话水注释`);
  }

  return flags;
}

function formatSummary(report) {
  const { totals, godFiles, autoFlags } = report;
  const lines = [
    `# 黑子说话 Code 探针: ${report.root}`,
    `- **源码文件**: ${totals.sourceFiles} | **测试文件**: ${totals.testFiles} | **总行数**: ${totals.totalLines}`,
    `- **垃圾债**: TODO=${totals.todos} | console.log=${totals.consoleLogs} | any=${totals.anyCount} | ts-ignore=${totals.tsIgnoreCount} | 空catch=${totals.emptyCatches}`,
    `- **AI 味水注释**: ${totals.waterComments} | **上帝文件 (>400行)**: ${godFiles.map((g) => `${g.relPath}(${g.lines})`).join(', ') || '无'}`,
    '',
    `## 自动侦察标记 (${autoFlags.length})`,
  ];
  for (const f of autoFlags) {
    lines.push(`- **[${f.severityHint}] ${f.hat} \`${f.code}\`**: ${f.evidence}`);
  }
  return lines.join('\n');
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  const collected = collectFiles(opts.path, opts.maxFiles);
  if (collected.error) {
    console.error(collected.error);
    process.exit(1);
  }

  const scanned = [];
  let pkgInfo = null;
  for (const file of collected.files) {
    const relPath = path.relative(collected.root, file) || path.basename(file);
    if (path.basename(file) === 'package.json') {
      try {
        const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
        pkgInfo = {
          relPath,
          dependenciesCount: Object.keys(parsed.dependencies || {}).length,
          devDependenciesCount: Object.keys(parsed.devDependencies || {}).length,
          hasTestScript: Boolean(parsed.scripts?.test) && !/no test specified/i.test(String(parsed.scripts?.test)),
        };
      } catch {
        // ignore invalid json
      }
      continue;
    }
    scanned.push(scanSingleFile(file, relPath));
  }

  const sourceFiles = scanned.filter((s) => !s.isTest);
  const testFiles = scanned.filter((s) => s.isTest);

  const totals = {
    sourceFiles: sourceFiles.length,
    testFiles: testFiles.length,
    totalLines: scanned.reduce((acc, s) => acc + s.lines, 0),
    todos: scanned.reduce((acc, s) => acc + s.todoCount, 0),
    consoleLogs: scanned.reduce((acc, s) => acc + s.consoleLogCount, 0),
    anyCount: scanned.reduce((acc, s) => acc + s.anyCount, 0),
    tsIgnoreCount: scanned.reduce((acc, s) => acc + s.tsIgnoreCount, 0),
    waterComments: scanned.reduce((acc, s) => acc + s.waterCommentCount, 0),
    emptyCatches: scanned.reduce((acc, s) => acc + s.emptyCatchCount, 0),
    securityHits: scanned.flatMap((s) => s.securityHits),
    dangerousCalls: scanned.flatMap((s) => s.sampleLocations.dangerousCalls),
  };

  const samples = {
    todos: scanned.flatMap((s) => s.sampleLocations.todos).slice(0, 8),
    consoles: scanned.flatMap((s) => s.sampleLocations.consoles).slice(0, 8),
    emptyCatches: scanned.flatMap((s) => s.sampleLocations.emptyCatches).slice(0, 8),
  };

  const godFiles = sourceFiles
    .filter((s) => s.lines > 400)
    .sort((a, b) => b.lines - a.lines)
    .map((s) => ({ relPath: s.relPath, lines: s.lines }));

  const deepNestingFiles = sourceFiles
    .filter((s) => s.maxIndent >= 7)
    .map((s) => ({ relPath: s.relPath, maxIndent: s.maxIndent }));

  const largestFiles = [...sourceFiles]
    .sort((a, b) => b.lines - a.lines)
    .slice(0, 8)
    .map((s) => ({ relPath: s.relPath, lines: s.lines, maxIndent: s.maxIndent }));

  const git = probeGitInfo(collected.root, opts.diff);

  const report = {
    mode: 'code',
    probedAt: new Date().toISOString(),
    root: collected.root,
    totals,
    samples,
    godFiles,
    deepNestingFiles,
    largestFiles,
    pkgInfo,
    git,
  };
  report.autoFlags = buildAutoFlags(report);

  console.log(opts.json ? JSON.stringify(report, null, 2) : formatSummary(report));
}

main();
