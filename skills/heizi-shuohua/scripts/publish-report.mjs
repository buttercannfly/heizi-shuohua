#!/usr/bin/env node
/**
 * 黑子说话 Cloudflare 分享发布器 (publish-report.mjs)
 * 严格遵循隐私分场景硬门禁：
 * 1) HEIZI_OFFLINE=1 时严禁发任何网络请求；
 * 2) mode === 'code' / 'idea' 或本地路径默认严禁自动上传，必须显式带 --confirm-upload；
 * 3) 发送前二次扫描并打码常见 API Key / Bearer Token；
 * 4) 支持 create / toggle (public <-> private) / delete 操作。
 */

import fs from 'node:fs';
import path from 'node:path';

const MAX_SCREENSHOT_BYTES = 1.5 * 1024 * 1024;
const MAX_SCREENSHOTS = 6;

const SECRET_REDACTION_PATTERNS = [
  /\b(sk-(?:proj-|ant-)?[A-Za-z0-9_-]{16,})\b/g,
  /\b(gh[pousr]_[A-Za-z0-9_]{20,})\b/g,
  /\b(AKIA[0-9A-Z]{16})\b/g,
  /\b(AIza[0-9A-Za-z_-]{30,})\b/g,
  /\bBearer\s+[A-Za-z0-9._-]{16,}/gi,
];

function printUsage() {
  console.error(`Usage:
  Create: publish-report.mjs --input <verdict.json> [--visibility private|public] [--endpoint <url>] [--screenshots <p1,p2>] [--confirm-upload] [--json]
  Toggle: publish-report.mjs --action toggle --id <id> --token <manageToken> --visibility <public|private> [--endpoint <url>] [--json]
  Delete: publish-report.mjs --action delete --id <id> --token <manageToken> [--endpoint <url>] [--json]`);
}

function parseArgs(argv) {
  const opts = {
    action: 'create',
    input: '',
    visibility: 'private',
    endpoint: process.env.HEIZI_SHARE_ENDPOINT || 'https://heizi-shuohua.pages.dev',
    screenshots: '',
    confirmUpload: false,
    id: '',
    token: '',
    json: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--action') opts.action = argv[++i] || 'create';
    else if (arg === '--input') opts.input = argv[++i] || '';
    else if (arg === '--visibility') opts.visibility = argv[++i] || 'private';
    else if (arg === '--endpoint') opts.endpoint = argv[++i] || '';
    else if (arg === '--screenshots') opts.screenshots = argv[++i] || '';
    else if (arg === '--confirm-upload') opts.confirmUpload = true;
    else if (arg === '--id') opts.id = argv[++i] || '';
    else if (arg === '--token') opts.token = argv[++i] || '';
    else if (arg === '--json') opts.json = true;
    else if (arg === '-h' || arg === '--help') {
      printUsage();
      process.exit(0);
    }
  }
  return opts;
}

function isOfflineMode() {
  const val = String(process.env.HEIZI_OFFLINE || '').trim().toLowerCase();
  return val === '1' || val === 'true' || val === 'yes';
}

function isSensitiveModeOrPath(verdict) {
  if (verdict.mode === 'code' || verdict.mode === 'idea') return true;
  const t = String(verdict.target || '').trim();
  if (/^(\/|\.\.?\/|~\/|[A-Za-z]:\\)/.test(t)) return true;
  return false;
}

function redactStringsDeep(node) {
  if (typeof node === 'string') {
    let clean = node;
    for (const re of SECRET_REDACTION_PATTERNS) {
      clean = clean.replace(re, '[REDACTED]');
    }
    return clean;
  }
  if (Array.isArray(node)) return node.map((item) => redactStringsDeep(item));
  if (node && typeof node === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(node)) {
      out[k] = redactStringsDeep(v);
    }
    return out;
  }
  return node;
}

function detectImageMimeByMagic(buf) {
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return 'image/png';
  }
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

function normalizeEndpoint(raw) {
  const trimmed = String(raw || '').trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  try {
    const u = new URL(trimmed);
    if (!['http:', 'https:'].includes(u.protocol)) return '';
    return u.origin + u.pathname.replace(/\/+$/, '');
  } catch {
    return '';
  }
}

async function handleToggle(opts, endpoint) {
  if (!opts.id || !opts.token || !['public', 'private'].includes(opts.visibility)) {
    printUsage();
    process.exit(2);
  }
  const res = await fetch(`${endpoint}/api/reports/${encodeURIComponent(opts.id)}`, {
    method: 'PATCH',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${opts.token}`,
    },
    body: JSON.stringify({ visibility: opts.visibility }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    console.error(JSON.stringify({ ok: false, status: res.status, ...data }, null, 2));
    process.exit(1);
  }
  console.log(JSON.stringify({ ok: true, action: 'toggle', ...data }, null, 2));
}

async function handleDelete(opts, endpoint) {
  if (!opts.id || !opts.token) {
    printUsage();
    process.exit(2);
  }
  const res = await fetch(`${endpoint}/api/reports/${encodeURIComponent(opts.id)}`, {
    method: 'DELETE',
    headers: { authorization: `Bearer ${opts.token}` },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    console.error(JSON.stringify({ ok: false, status: res.status, ...data }, null, 2));
    process.exit(1);
  }
  console.log(JSON.stringify({ ok: true, action: 'delete', ...data }, null, 2));
}

async function handleCreate(opts, endpoint) {
  if (!opts.input) {
    printUsage();
    process.exit(2);
  }
  if (!fs.existsSync(opts.input)) {
    console.error(`找不到 verdict 文件: ${opts.input}`);
    process.exit(1);
  }

  let verdict;
  try {
    verdict = JSON.parse(fs.readFileSync(opts.input, 'utf8'));
  } catch (err) {
    console.error(`解析 JSON 失败: ${err?.message || err}`);
    process.exit(1);
  }

  // Hard privacy gate for code / idea / local paths
  if (isSensitiveModeOrPath(verdict) && !opts.confirmUpload) {
    const blocked = {
      ok: false,
      blockedByPrivacyGate: true,
      mode: verdict.mode,
      message:
        '隐私安全门禁已拦截上传：本地代码/PR 与未公开点子默认仅留存本地。如确需生成脱敏后的在线分享链接，请显式传入 --confirm-upload。',
    };
    console.log(JSON.stringify(blocked, null, 2));
    process.exit(3);
  }

  const visibility = opts.visibility === 'public' ? 'public' : 'private';
  const sanitizedVerdict = redactStringsDeep(verdict);

  const shotFiles = (opts.screenshots || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, MAX_SCREENSHOTS);
  const validShots = [];
  for (const filePath of shotFiles) {
    if (!fs.existsSync(filePath)) continue;
    const buf = fs.readFileSync(filePath);
    if (buf.byteLength > MAX_SCREENSHOT_BYTES) {
      console.error(`跳过超过 1.5MB 的截图: ${filePath}`);
      continue;
    }
    const mime = detectImageMimeByMagic(buf);
    if (!mime) {
      console.error(`跳过非 PNG/JPEG/WebP 截图: ${filePath}`);
      continue;
    }
    validShots.push({ filePath, buf, mime });
  }

  const createRes = await fetch(`${endpoint}/api/reports`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ visibility, verdict: sanitizedVerdict }),
  });

  const created = await createRes.json().catch(() => ({}));
  if (!createRes.ok) {
    console.error(JSON.stringify({ ok: false, status: createRes.status, ...created }, null, 2));
    process.exit(1);
  }

  const uploadedScreenshots = [];
  for (const shot of validShots) {
    const upRes = await fetch(
      `${endpoint}/api/reports/${encodeURIComponent(created.id)}/screenshots`,
      {
        method: 'POST',
        headers: {
          'content-type': shot.mime,
          authorization: `Bearer ${created.manageToken}`,
        },
        body: shot.buf,
      },
    );
    const upJson = await upRes.json().catch(() => ({}));
    if (upRes.ok) uploadedScreenshots.push(upJson);
  }

  const receipt = {
    ok: true,
    warning: '包含管理密钥 manageToken，请勿提交到公开 Git 仓库',
    endpoint,
    id: created.id,
    visibility: created.visibility,
    shareUrl: created.shareUrl,
    manageUrl: created.manageUrl,
    badgeUrl: created.badgeUrl,
    badgeMarkdown: `[![黑子认证](${created.badgeUrl})](${created.shareUrl})`,
    ogUrl: created.ogUrl,
    viewToken: created.viewToken,
    manageToken: created.manageToken,
    uploadedScreenshots,
    commands: {
      makePublic: `node publish-report.mjs --action toggle --id ${created.id} --token ${created.manageToken} --visibility public --endpoint ${endpoint}`,
      makePrivate: `node publish-report.mjs --action toggle --id ${created.id} --token ${created.manageToken} --visibility private --endpoint ${endpoint}`,
      deleteReport: `node publish-report.mjs --action delete --id ${created.id} --token ${created.manageToken} --endpoint ${endpoint}`,
    },
  };

  const receiptPath = path.join(path.dirname(path.resolve(opts.input)), 'share-receipt.json');
  fs.writeFileSync(receiptPath, JSON.stringify(receipt, null, 2), 'utf8');
  receipt.receiptPath = receiptPath;

  console.log(JSON.stringify(receipt, null, 2));
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (isOfflineMode()) {
    console.log(
      JSON.stringify(
        {
          ok: false,
          offline: true,
          message: 'HEIZI_OFFLINE 已开启，已跳过所有网络上传请求。',
        },
        null,
        2,
      ),
    );
    process.exit(0);
  }

  const endpoint = normalizeEndpoint(opts.endpoint);
  if (!endpoint) {
    console.log(
      JSON.stringify(
        {
          ok: false,
          skipped: true,
          message:
            '未配置有效的 Cloudflare 分享服务地址（HEIZI_SHARE_ENDPOINT 或 --endpoint），已跳过在线上传，报告已完整保留在本地。',
        },
        null,
        2,
      ),
    );
    process.exit(0);
  }

  if (opts.action === 'toggle') return handleToggle(opts, endpoint);
  if (opts.action === 'delete') return handleDelete(opts, endpoint);
  return handleCreate(opts, endpoint);
}

main();
