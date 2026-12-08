#!/usr/bin/env node
/**
 * 黑子说话 GitHub 仓库探针 (probe-repo.mjs)
 * 零依赖探测 GitHub 公开仓库：元数据、最近 30 条提交质量、根目录卫生与测试/CI/License 缺失、
 * README 文本与 AI 黑话浓度、README 外链/Homepage 死链抽查、package.json 依赖规模。
 */

const USER_AGENT = 'HeiziShuohuaProbe/1.0 (+https://github.com/buttercannfly/heizi-shuohua)';

const AI_MARKETING_BUZZWORDS = [
  'revolutionary', 'next-generation', 'next-gen', 'production-ready', 'enterprise-grade',
  'seamless', 'unlock the power', 'supercharge', 'game-changer', 'cutting-edge',
  'blazingly fast', 'zero-config', 'all-in-one', 'empower',
  '颠覆', '下一代', '企业级', '生产可用', '赋能', '全链路', '一站式', '开箱即用', '降本增效',
];

const LOW_EFFORT_COMMIT_RE = /^(update|fix|wip|test|lint|format|chore|misc|tmp|up|a|1|\.+|init|initial commit|first commit|merge.*|auto)$/i;

function printUsage() {
  console.error(
    'Usage: probe-repo.mjs --repo <owner/repo | https://github.com/owner/repo> [--json] [--timeout <ms>] [--max-links <n>]',
  );
}

function parseArgs(argv) {
  const opts = { repo: '', json: false, timeout: 12000, maxLinks: 6 };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--repo') opts.repo = argv[++i] || '';
    else if (arg === '--json') opts.json = true;
    else if (arg === '--timeout') opts.timeout = Number(argv[++i]) || 12000;
    else if (arg === '--max-links') opts.maxLinks = Math.max(0, Number(argv[++i]) || 6);
    else if (arg === '-h' || arg === '--help') {
      printUsage();
      process.exit(0);
    }
  }
  return opts;
}

function parseOwnerRepo(raw) {
  const trimmed = raw.trim().replace(/\.git$/i, '').replace(/\/+$/, '');
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const u = new URL(trimmed);
      if (!/^(www\.)?github\.com$/i.test(u.hostname)) return null;
      const parts = u.pathname.split('/').filter(Boolean);
      if (parts.length < 2) return null;
      return { owner: parts[0], repo: parts[1] };
    } catch {
      return null;
    }
  }
  const parts = trimmed.split('/').filter(Boolean);
  if (parts.length === 2 && !parts[0].includes(':') && !parts[1].includes(':')) {
    return { owner: parts[0], repo: parts[1] };
  }
  return null;
}

function ghHeaders() {
  const headers = {
    'user-agent': USER_AGENT,
    accept: 'application/vnd.github+json',
    'x-github-api-version': '2022-11-28',
  };
  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
  if (token) headers.authorization = `Bearer ${token}`;
  return headers;
}

async function fetchJson(url, timeoutMs) {
  try {
    const res = await fetch(url, {
      headers: ghHeaders(),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const remaining = res.headers.get('x-ratelimit-remaining');
    const reset = res.headers.get('x-ratelimit-reset');
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      return { ok: false, status: res.status, rateLimited: res.status === 403 && remaining === '0', remaining, reset, error: text.slice(0, 240) };
    }
    const data = await res.json();
    return { ok: true, status: res.status, remaining, data };
  } catch (err) {
    return { ok: false, status: null, error: err?.message || String(err) };
  }
}

async function fetchRawFile(owner, repo, branch, filePath, timeoutMs) {
  const url = `https://raw.githubusercontent.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/${encodeURIComponent(branch)}/${filePath}`;
  try {
    const res = await fetch(url, {
      headers: { 'user-agent': USER_AGENT },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return { ok: false, status: res.status, text: null };
    const text = await res.text();
    return { ok: true, status: res.status, text: text.slice(0, 512 * 1024), url };
  } catch (err) {
    return { ok: false, status: null, text: null, error: err?.message || String(err) };
  }
}

async function probeUrlStatus(url, timeoutMs) {
  try {
    let res = await fetch(url, {
      method: 'HEAD',
      redirect: 'follow',
      headers: { 'user-agent': USER_AGENT },
      signal: AbortSignal.timeout(timeoutMs),
    });
    await res.body?.cancel().catch(() => {});
    if (res.status === 405 || res.status === 501) {
      res = await fetch(url, {
        method: 'GET',
        redirect: 'follow',
        headers: { 'user-agent': USER_AGENT, range: 'bytes=0-1024' },
        signal: AbortSignal.timeout(timeoutMs),
      });
      await res.body?.cancel().catch(() => {});
    }
    return { url, ok: res.ok, status: res.status, finalUrl: res.url };
  } catch (err) {
    return { url, ok: false, status: null, error: err?.message || String(err) };
  }
}

function analyzeReadme(readmeText) {
  if (!readmeText) {
    return {
      exists: false,
      bytes: 0,
      words: 0,
      cjkChars: 0,
      hasCodeBlock: false,
      hasInstallCmd: false,
      hasImages: false,
      badgeCount: 0,
      buzzwordsHit: [],
      claims: [],
      extractedUrls: [],
    };
  }

  const cjkChars = (readmeText.match(/[\u4e00-\u9fff]/g) || []).length;
  const words = readmeText
    .replace(/[\u4e00-\u9fff]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
  const lower = readmeText.toLowerCase();

  const hasCodeBlock = /```[\s\S]*?```/.test(readmeText);
  const hasInstallCmd = /\b(npm install|pnpm add|yarn add|npx |pip install|cargo install|brew install|git clone)\b/i.test(readmeText);
  const imageMatches = readmeText.match(/!\[[^\]]*\]\([^)]+\)|<img\b[^>]+src=/gi) || [];
  const badgeCount = (readmeText.match(/img\.shields\.io|badgen\.net|badge\.svg/gi) || []).length;
  const buzzwordsHit = AI_MARKETING_BUZZWORDS.filter((w) => lower.includes(w.toLowerCase()));

  const claims = [];
  if (/production[- ]ready|生产可用|企业级/i.test(readmeText)) claims.push('自称生产可用/企业级');
  if (/zero[- ]config|零配置|开箱即用/i.test(readmeText)) claims.push('自称零配置/开箱即用');
  if (/blazing(ly)? fast|10x|极速/i.test(readmeText)) claims.push('自称高性能/极速');
  if (/100% test|full coverage|全面测试/i.test(readmeText)) claims.push('自称测试完备');

  const urls = new Set();
  const mdLinkRe = /\]\((https?:\/\/[^\s)]+)\)/gi;
  let m;
  while ((m = mdLinkRe.exec(readmeText)) !== null) {
    const u = m[1].replace(/[.,;>]+$/, '');
    if (!/img\.shields\.io|badgen\.net/i.test(u)) urls.add(u);
  }

  return {
    exists: true,
    bytes: Buffer.byteLength(readmeText, 'utf8'),
    words,
    cjkChars,
    hasCodeBlock,
    hasInstallCmd,
    hasImages: imageMatches.length > 0,
    imageCount: imageMatches.length,
    badgeCount,
    buzzwordsHit,
    claims,
    extractedUrls: [...urls],
  };
}

function buildAutoFlags(report) {
  const flags = [];
  const add = (severityHint, hat, code, evidence) => flags.push({ severityHint, hat, code, evidence });

  const { meta, commits, tree, readme, homepageProbe, readmeLinkChecks, pkg } = report;

  if (meta.archived) {
    add('P1', '[维护验尸官]', 'REPO_ARCHIVED', '仓库已处于 archived 停更归档状态');
  }
  if (!meta.license) {
    add('P1', '[安全与依赖审计]', 'MISSING_LICENSE', '仓库未声明开源 LICENSE（法律上默认保留所有权利，他人不可放心商用/二改）');
  }
  if (meta.daysSinceLastPush > 180) {
    add('P2', '[维护验尸官]', 'STALE_REPO', `最近一次代码推送停留在 ${meta.daysSinceLastPush} 天前 (${meta.pushedAt})`);
  }
  if (!readme.exists) {
    add('P0', '[挑刺Star客]', 'MISSING_README', '仓库根目录连 README.md 都没有');
  } else {
    if (readme.words < 60 && readme.cjkChars < 120) {
      add('P1', '[挑刺Star客]', 'THIN_README', `README 只有 ${readme.words} 英文词 / ${readme.cjkChars} 中文字符`);
    }
    if (!readme.hasImages) {
      add('P2', '[挑刺Star客]', 'README_NO_VISUALS', 'README 里 0 张真实截图或 GIF 演示');
    }
    if (!readme.hasInstallCmd) {
      add('P1', '[挑刺Star客]', 'README_NO_INSTALL', 'README 未提供可执行安装/运行命令');
    }
    if (readme.buzzwordsHit.length >= 2) {
      add('P2', '[AI味雷达]', 'README_AI_BUZZWORDS', `README 命中营销/AI 黑话: ${readme.buzzwordsHit.join(', ')}`);
    }
    if (readme.badgeCount >= 6 && !tree.hasTests && !tree.hasCi) {
      add('P1', '[AI味雷达]', 'BADGE_DECORATION_NO_TESTS', `贴了 ${readme.badgeCount} 个徽章撑门面，但仓库里既无 tests/ 也无 CI workflow`);
    }
  }

  if (!tree.hasTests) {
    add('P1', '[维护验尸官]', 'NO_TEST_DIRECTORY', '仓库根目录未检测到 tests/test/__tests__ 目录或测试文件');
  }
  if (!tree.hasCi) {
    add('P2', '[维护验尸官]', 'NO_CI_WORKFLOW', '缺少 .github/workflows CI 自动化检查');
  }
  if (tree.dirtyArtifacts.length > 0) {
    add('P1', '[安全与依赖审计]', 'DIRTY_COMMITTED_FILES', `仓库树直接提交了敏感/垃圾目录或文件: ${tree.dirtyArtifacts.join(', ')}`);
  }

  if (commits.sampleCount > 0 && commits.lowEffortRatio >= 0.4) {
    add('P2', '[维护验尸官]', 'LOW_EFFORT_COMMITS', `最近 ${commits.sampleCount} 条提交中 ${commits.lowEffortCount} 条 (${Math.round(commits.lowEffortRatio * 100)}%) 为 update/fix/wip 等水提交`);
  }

  if (homepageProbe && !homepageProbe.ok) {
    add('P0', '[挑刺Star客]', 'DEAD_HOMEPAGE_DEMO', `仓库主页声明的 Demo URL (${homepageProbe.url}) 返回 ${homepageProbe.status || homepageProbe.error}`);
  }

  const deadLinks = (readmeLinkChecks || []).filter((l) => !l.ok);
  if (deadLinks.length > 0) {
    add('P1', '[挑刺Star客]', 'BROKEN_README_LINKS', `README 中 ${deadLinks.length} 条外链失效: ${deadLinks.map((d) => `${d.url} (${d.status || d.error})`).join('; ')}`);
  }

  if (pkg && pkg.dependenciesCount > 30) {
    add('P2', '[安全与依赖审计]', 'BLOATED_DEPENDENCIES', `package.json 塞了 ${pkg.dependenciesCount} 个运行依赖 (+${pkg.devDependenciesCount} devDeps)`);
  }
  if (pkg && !pkg.hasRealTestScript) {
    add('P2', '[维护验尸官]', 'NO_REAL_TEST_SCRIPT', 'package.json 缺少有效的 test 脚本');
  }

  return flags;
}

function formatSummary(report) {
  if (!report.reachable) {
    return `# 黑子说话 GitHub 探针失败\n- **Target**: ${report.input}\n- **Error**: ${report.error}\n`;
  }
  const { meta, commits, tree, readme, autoFlags } = report;
  const lines = [
    `# 黑子说话 Repo 探针: ${meta.fullName}`,
    `- **Stars**: ${meta.stars} | **Forks**: ${meta.forks} | **Open Issues**: ${meta.openIssues} | **License**: ${meta.license || '_MISSING_'}`,
    `- **最后推送**: ${meta.pushedAt} (${meta.daysSinceLastPush} 天前) | **Archived**: ${meta.archived}`,
    `- **工程基建**: tests=${tree.hasTests} | CI=${tree.hasCi} | 污垢文件=${tree.dirtyArtifacts.join(', ') || '无'}`,
    `- **提交卫生**: 最近 ${commits.sampleCount} 条中水提交 ${commits.lowEffortCount} 条 (${Math.round(commits.lowEffortRatio * 100)}%)`,
    `- **README**: exists=${readme.exists}, ${readme.words} EN / ${readme.cjkChars} CJK, badges=${readme.badgeCount}, images=${readme.imageCount || 0}, claims=[${readme.claims.join(', ')}]`,
    '',
    `## 自动侦察标记 (${autoFlags.length})`,
  ];
  for (const f of autoFlags) {
    lines.push(`- **[${f.severityHint}] ${f.hat} \`${f.code}\`**: ${f.evidence}`);
  }
  return lines.join('\n');
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const parsed = parseOwnerRepo(opts.repo);
  if (!parsed) {
    printUsage();
    process.exit(2);
  }

  const { owner, repo } = parsed;
  const repoUrl = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
  const repoRes = await fetchJson(repoUrl, opts.timeout);

  if (!repoRes.ok) {
    const fail = {
      mode: 'repo',
      reachable: false,
      input: opts.repo,
      status: repoRes.status,
      rateLimited: Boolean(repoRes.rateLimited),
      error: repoRes.error || `GitHub API returned ${repoRes.status}`,
      autoFlags: [
        {
          severityHint: repoRes.rateLimited ? 'P2' : 'P0',
          hat: '[源码侦探]',
          code: repoRes.rateLimited ? 'GITHUB_API_RATE_LIMIT' : 'REPO_NOT_ACCESSIBLE',
          evidence: repoRes.error || `HTTP ${repoRes.status}`,
        },
      ],
    };
    console.log(opts.json ? JSON.stringify(fail, null, 2) : formatSummary(fail));
    process.exit(1);
  }

  const r = repoRes.data;
  const defaultBranch = r.default_branch || 'main';

  const [commitsRes, treeRes, readmeRaw, pkgRaw] = await Promise.all([
    fetchJson(`${repoUrl}/commits?per_page=30`, opts.timeout),
    fetchJson(`${repoUrl}/git/trees/${encodeURIComponent(defaultBranch)}?recursive=1`, opts.timeout),
    fetchRawFile(owner, repo, defaultBranch, 'README.md', opts.timeout).then(async (res) =>
      res.ok
        ? res
        : fetchRawFile(owner, repo, defaultBranch, 'readme.md', opts.timeout).then(async (r2) =>
            r2.ok ? r2 : fetchRawFile(owner, repo, defaultBranch, 'README', opts.timeout),
          ),
    ),
    fetchRawFile(owner, repo, defaultBranch, 'package.json', opts.timeout),
  ]);

  const commitsList = Array.isArray(commitsRes.data) ? commitsRes.data : [];
  const commitMessages = commitsList.map((c) => (c?.commit?.message || '').split('\n')[0].trim());
  const lowEffortCount = commitMessages.filter((m) => LOW_EFFORT_COMMIT_RE.test(m)).length;

  const treeEntries = Array.isArray(treeRes.data?.tree) ? treeRes.data.tree.map((t) => t.path) : [];
  const hasTests = treeEntries.some((p) => /(^|\/)(test|tests|__tests__|spec)\/|(\.|_)(test|spec)\.(js|ts|jsx|tsx|py|go|rs)$/i.test(p));
  const hasCi = treeEntries.some((p) => /^\.github\/workflows\/.+\.(yml|yaml)$/i.test(p));
  const dirtyArtifacts = [...new Set(
    treeEntries.filter((p) => /(^|\/)(\.env|\.env\.local|\.DS_Store|node_modules\/|\.wrangler\/|id_rsa)/i.test(p)).slice(0, 12),
  )];

  const readme = analyzeReadme(readmeRaw.text);

  let pkg = null;
  if (pkgRaw.ok && pkgRaw.text) {
    try {
      const parsedPkg = JSON.parse(pkgRaw.text);
      const testScript = String(parsedPkg?.scripts?.test || '');
      pkg = {
        name: parsedPkg.name || null,
        dependenciesCount: Object.keys(parsedPkg.dependencies || {}).length,
        devDependenciesCount: Object.keys(parsedPkg.devDependencies || {}).length,
        scripts: Object.keys(parsedPkg.scripts || {}),
        hasRealTestScript: Boolean(testScript) && !/no test specified/i.test(testScript),
      };
    } catch {
      pkg = { parseError: true };
    }
  }

  const homepage = r.homepage && /^https?:\/\//i.test(r.homepage.trim()) ? r.homepage.trim() : null;
  const candidateLinks = readme.extractedUrls.filter((u) => u !== homepage).slice(0, opts.maxLinks);

  const [homepageProbe, readmeLinkChecks] = await Promise.all([
    homepage ? probeUrlStatus(homepage, opts.timeout) : Promise.resolve(null),
    Promise.all(candidateLinks.map((u) => probeUrlStatus(u, opts.timeout))),
  ]);

  const daysSinceLastPush = r.pushed_at
    ? Math.max(0, Math.round((Date.now() - Date.parse(r.pushed_at)) / 86400000))
    : null;

  const report = {
    mode: 'repo',
    reachable: true,
    probedAt: new Date().toISOString(),
    input: opts.repo,
    meta: {
      fullName: r.full_name,
      htmlUrl: r.html_url,
      description: r.description || null,
      visibility: r.private ? 'private' : 'public',
      archived: Boolean(r.archived),
      stars: r.stargazers_count,
      forks: r.forks_count,
      openIssues: r.open_issues_count,
      sizeKb: r.size,
      language: r.language,
      topics: r.topics || [],
      license: r.license?.spdx_id || r.license?.name || null,
      defaultBranch,
      homepage,
      createdAt: r.created_at,
      pushedAt: r.pushed_at,
      daysSinceLastPush,
    },
    commits: {
      sampleCount: commitMessages.length,
      lowEffortCount,
      lowEffortRatio: commitMessages.length ? Number((lowEffortCount / commitMessages.length).toFixed(2)) : 0,
      sampleMessages: commitMessages.slice(0, 12),
    },
    tree: {
      totalFilesSampled: treeEntries.length,
      truncated: Boolean(treeRes.data?.truncated),
      hasTests,
      hasCi,
      dirtyArtifacts,
      topLevelFiles: treeEntries.filter((p) => !p.includes('/')).slice(0, 30),
    },
    readme: {
      ...readme,
      extractedUrlsCount: readme.extractedUrls.length,
    },
    pkg,
    homepageProbe,
    readmeLinkChecks,
  };
  delete report.readme.extractedUrls;

  report.autoFlags = buildAutoFlags(report);
  console.log(opts.json ? JSON.stringify(report, null, 2) : formatSummary(report));
}

main();
