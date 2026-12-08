#!/usr/bin/env node
/**
 * 黑子说话产品点子 / PRD 预检探针 (probe-idea.mjs)
 * 零依赖读取点子文本、PRD Markdown 或 stdin：
 * 统计中英文 AI 营销黑话密度、检查 6 大商业/产品致命盲区是否缺失量化要素，
 * 并提取核心业务关键词生成建议联网检索的竞品打脸词 (suggestedSearchQueries)。
 */

import fs from 'node:fs';

const AI_IDEA_BUZZWORDS = [
  '赋能', '闭环', '一站式', '全链路', '生态', '抓手', '矩阵', '颠覆', '重塑',
  '降本增效', '智能化', '智慧新体验', '垂直领域', '底层逻辑', '差异化壁垒', '高频打低频',
  '指数级', '痛点', '刚需', '行业标准', '商业化闭环', '全方位', '无缝衔接',
  'revolutionize', 'game-changer', 'disrupt', 'all-in-one', 'empower', 'seamless',
  'next-generation', 'ai-powered', 'leverage', 'synergy', 'ecosystem', 'paradigm shift',
];

const STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'into', 'your', 'our', 'will', 'are',
  'can', 'you', 'use', 'using', 'based', 'tool', 'platform', 'app', 'system', 'agent', 'ai',
  '一个', '可以', '通过', '帮助', '用户', '实现', '进行', '提供', '支持', '打造', '基于', '利用', '产品', '功能', '平台', '系统',
]);

function printUsage() {
  console.error(
    'Usage: probe-idea.mjs [--text "<idea>" | --file <path>] [--json]',
  );
}

function parseArgs(argv) {
  const opts = { text: '', file: '', json: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--text') opts.text = argv[++i] || '';
    else if (arg === '--file') opts.file = argv[++i] || '';
    else if (arg === '--json') opts.json = true;
    else if (arg === '-h' || arg === '--help') {
      printUsage();
      process.exit(0);
    }
  }
  return opts;
}

async function readStdin() {
  if (process.stdin.isTTY) return '';
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  return Buffer.concat(chunks).toString('utf8');
}

function extractKeywords(text) {
  const clean = text
    .replace(/[`#*>\[\]()]/g, ' ')
    .replace(/https?:\/\/\S+/g, ' ');
  const enTokens = clean.toLowerCase().match(/[a-z][a-z0-9-]{2,}/g) || [];
  const zhTokens = clean.match(/[\u4e00-\u9fff]{2,6}/g) || [];
  const freq = new Map();
  for (const t of [...enTokens, ...zhTokens]) {
    if (STOPWORDS.has(t) || AI_IDEA_BUZZWORDS.includes(t)) continue;
    freq.set(t, (freq.get(t) || 0) + 1);
  }
  return [...freq.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([k]) => k);
}

function analyzeIdea(text) {
  const lower = text.toLowerCase();
  const cjkChars = (text.match(/[\u4e00-\u9fff]/g) || []).length;
  const enWords = text
    .replace(/[\u4e00-\u9fff]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;

  const buzzwordsHit = AI_IDEA_BUZZWORDS.filter((w) => lower.includes(w.toLowerCase()));

  const pillarChecks = [
    {
      key: 'specific_icp',
      label: '具体付费人群画像（非“所有人/中小企业/创作者”大词）',
      present: /(?:独立开发者|跨境电商|SaaS创始人|设计师|HR|律师|财务|医生|播客主|indie hacker|freelancer|shopify)/i.test(text) &&
        !/(所有人都需要|每个人|全行业|所有人)/i.test(text),
    },
    {
      key: 'pricing_numbers',
      label: '明确收费模式与客单价数字（如 $19/月、¥99 买断）',
      present: /(?:[$￥¥€]\s*\d+|\d+\s*(?:元|美元|美金|块)\s*(?:\/|每)?(?:月|年|次|买断)|freemium|subscription|定价|客单价)/i.test(text),
    },
    {
      key: 'distribution_channel',
      label: '具体冷启动获客路径（具体社区/SEO词/B2B渠道，非空喊“裂变/宣传”）',
      present: /(?:v2ex|reddit|product hunt|小红书|即刻|hacker news|seo|cold email|shopify app store|chrome 商店|插件市场)/i.test(lower),
    },
    {
      key: 'real_competitors',
      label: '点名真实竞品或用户现有替代方案（Excel/Notion/具体工具名）',
      present: /(?:竞品|对比|替代|excel|notion|figma|cursor|github|现有方案|alternative|competitor)/i.test(lower),
    },
    {
      key: 'success_metric',
      label: '可量化验证指标（而非“提升体验/提高效率”）',
      present: /(?:\d+%|转化率|留存|mrr|arr|dau|wau|cac|ltv|回本)/i.test(lower),
    },
    {
      key: 'moat_beyond_prompt',
      label: '脱离大模型 Prompt 的非套壳资产（专有数据/工作流集成/合规/硬件/网络效应）',
      present: /(?:专有数据|私有数据|本地隐私|工作流集成|api 生态|网络效应|浏览器插件|cli|开源社区)/i.test(lower),
    },
  ];

  const missingPillars = pillarChecks.filter((p) => !p.present);
  let aiSlopScore = Math.min(60, buzzwordsHit.length * 12) + missingPillars.length * 7;
  aiSlopScore = Math.min(100, aiSlopScore);

  const keywords = extractKeywords(text);
  const topTerms = keywords.slice(0, 3).join(' ');
  const suggestedSearchQueries = topTerms
    ? [
        `${topTerms} open source github`,
        `${topTerms} free tool alternative`,
        `${topTerms} site:producthunt.com OR site:reddit.com`,
      ]
    : [];

  const autoFlags = [];
  if (cjkChars < 60 && enWords < 40) {
    autoFlags.push({
      severityHint: 'P1',
      hat: '[AI黑话粉碎机]',
      code: 'THIN_PITCH',
      evidence: `整个点子描述只有 ${cjkChars} 个中文字符 / ${enWords} 个英文词，连基本交互和人群都没讲清楚`,
    });
  }
  if (buzzwordsHit.length >= 2) {
    autoFlags.push({
      severityHint: 'P1',
      hat: '[AI黑话粉碎机]',
      code: 'BUZZWORD_INFLATION',
      evidence: `短短一段话里塞了 ${buzzwordsHit.length} 个黑话/套话: ${buzzwordsHit.join(', ')}`,
    });
  }
  if (!pillarChecks.find((p) => p.key === 'pricing_numbers')?.present) {
    autoFlags.push({
      severityHint: 'P1',
      hat: '[获客成本精算师]',
      code: 'MISSING_PRICING_ANCHOR',
      evidence: '通篇未见具体收费模式或客单价数字，默认靠爱发电',
    });
  }
  if (!pillarChecks.find((p) => p.key === 'distribution_channel')?.present) {
    autoFlags.push({
      severityHint: 'P1',
      hat: '[获客成本精算师]',
      code: 'MISSING_DISTRIBUTION',
      evidence: '未说明前 100 个用户到底从哪个具体渠道拉来',
    });
  }
  if (!pillarChecks.find((p) => p.key === 'real_competitors')?.present) {
    autoFlags.push({
      severityHint: 'P1',
      hat: '[已死竞品考古学家]',
      code: 'BLIND_TO_COMPETITORS',
      evidence: '未提及任何现存竞品或手工替代方案，疑似盲人创业',
    });
  }
  if (/所有人|全行业|每个人都/i.test(text)) {
    autoFlags.push({
      severityHint: 'P1',
      hat: '[冷漠目标用户]',
      code: 'FAKE_UNIVERSAL_AUDIENCE',
      evidence: '目标用户写得像“所有人/全行业”，实际等于谁也不会买单',
    });
  }

  return {
    mode: 'idea',
    probedAt: new Date().toISOString(),
    stats: {
      cjkChars,
      enWords,
      aiSlopScore,
      buzzwordsHit,
    },
    pillarChecks,
    missingPillarsCount: missingPillars.length,
    keywords,
    suggestedSearchQueries,
    autoFlags,
  };
}

function formatSummary(report) {
  const { stats, pillarChecks, suggestedSearchQueries, autoFlags } = report;
  const lines = [
    '# 黑子说话 Idea / PRD 探针',
    `- **文本规模**: ${stats.cjkChars} 中文字符 / ${stats.enWords} 英文词 | **AI 黑话浓度**: ${stats.aiSlopScore}/100`,
    `- **命中黑话**: ${stats.buzzwordsHit.join(', ') || '无'}`,
    `- **缺项 (${report.missingPillarsCount}/6)**: ${pillarChecks.filter((p) => !p.present).map((p) => p.key).join(', ') || '无'}`,
    `- **建议竞品搜索词**: ${suggestedSearchQueries.join(' | ') || 'N/A'}`,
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
  let input = opts.text;
  if (!input && opts.file) {
    if (!fs.existsSync(opts.file)) {
      console.error(`文件不存在: ${opts.file}`);
      process.exit(1);
    }
    input = fs.readFileSync(opts.file, 'utf8');
  }
  if (!input) {
    input = await readStdin();
  }
  if (!input || !input.trim()) {
    printUsage();
    process.exit(2);
  }

  const report = analyzeIdea(input.trim());
  console.log(opts.json ? JSON.stringify(report, null, 2) : formatSummary(report));
}

main();
