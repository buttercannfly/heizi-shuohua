/**
 * 黑子说话 Cloudflare Worker 分享服务入口
 * - 使用 wrangler types 生成的全局 Env 类型（绝不手写 interface Env）
 * - 严格流式字节限额读取、Web Crypto 恒时校验 Token、D1 限流、R2 流式吐图
 * - 结构化 JSON 日志 + 可观测性 Traces + ctx.waitUntil() 异步浏览量统计
 */

import {
  generateReportId,
  generateUrlSafeToken,
  sha256Hex,
  verifyTokenAgainstHash,
} from './crypto';
import { checkRateLimit, detectImageMagic } from './rate-limit';
import {
  MAX_REPORT_BODY_BYTES,
  MAX_SCREENSHOTS_PER_REPORT,
  MAX_SCREENSHOT_BYTES,
  PayloadTooLargeError,
  readBodyBytesWithLimit,
  validateCreatePayload,
  type NormalizedVerdict,
  type ScreenshotMeta,
  type Visibility,
} from './schema';
import { renderBadgeSvg } from './templates/badge';
import { renderHallOfShamePage, type HallRow } from './templates/hall-of-shame';
import { MODE_LABELS, renderNewspaperPage } from './templates/newspaper';
import { renderOgSvg } from './templates/og';

interface ReportRow {
  id: string;
  mode: string;
  visibility: Visibility;
  view_token_hash: string;
  manage_token_hash: string;
  target_label: string;
  target_url: string | null;
  overall_score: number;
  ai_slop_index: number;
  stamp_text: string;
  survival_time: string;
  one_line_verdict: string;
  verdict_json: string;
  screenshots_json: string;
  accurate_votes: number;
  defend_votes: number;
  views: number;
  created_at: string;
  updated_at: string;
}

function getClientIp(request: Request): string {
  return request.headers.get('cf-connecting-ip') || request.headers.get('x-forwarded-for') || '127.0.0.1';
}

function extractBearerToken(request: Request): string {
  const auth = request.headers.get('authorization') || '';
  const match = auth.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : '';
}

function htmlHeaders(nonce: string, isPrivate = false): HeadersInit {
  const headers: Record<string, string> = {
    'content-type': 'text/html; charset=utf-8',
    'x-content-type-options': 'nosniff',
    'x-frame-options': 'DENY',
    'referrer-policy': 'no-referrer',
    'content-security-policy':
      `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'`,
  };
  if (isPrivate) {
    headers['x-robots-tag'] = 'noindex, nofollow';
    headers['cache-control'] = 'private, no-store';
  } else {
    headers['cache-control'] = 'public, max-age=30';
  }
  return headers;
}

async function hasViewPermission(row: ReportRow, url: URL): Promise<{ allowed: boolean; viewTokenQuery: string }> {
  if (row.visibility === 'public') {
    return { allowed: true, viewTokenQuery: '' };
  }
  const k = (url.searchParams.get('k') || '').trim();
  if (!k) return { allowed: false, viewTokenQuery: '' };
  const ok = await verifyTokenAgainstHash(k, row.view_token_hash);
  if (!ok) return { allowed: false, viewTokenQuery: '' };
  return { allowed: true, viewTokenQuery: `?k=${encodeURIComponent(k)}` };
}

function notFoundHtml(): Response {
  return new Response(
    '<!DOCTYPE html><html lang="zh-CN"><meta charset="utf-8"><title>404 · 查无此判决书</title><body style="background:#F5F0E6;font-family:sans-serif;padding:48px;text-align:center;"><h1>404 · 查无此判决书</h1><p>该报告不存在、已被作者销毁，或为私密报告缺少有效访问口令。</p><p><a href="/">返回黑子公开处刑墙</a></p></body></html>',
    { status: 404, headers: { 'content-type': 'text/html; charset=utf-8', 'x-content-type-options': 'nosniff' } },
  );
}

async function handleApiCreateReport(request: Request, env: Env, origin: string): Promise<Response> {
  const ip = getClientIp(request);
  const limit = await checkRateLimit(env.DB, ip, 'create', 20, 3600);
  if (!limit.allowed) {
    return Response.json({ error: '创建报告过于频繁，请 1 小时后再试' }, { status: 429 });
  }

  let bodyBytes: Uint8Array;
  try {
    bodyBytes = await readBodyBytesWithLimit(request, MAX_REPORT_BODY_BYTES);
  } catch (err) {
    if (err instanceof PayloadTooLargeError) {
      return Response.json({ error: '报告 JSON 体积超过 128KB 上限' }, { status: 413 });
    }
    return Response.json({ error: '读取请求体失败' }, { status: 400 });
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(new TextDecoder().decode(bodyBytes));
  } catch {
    return Response.json({ error: '无效的 JSON 格式' }, { status: 400 });
  }

  const validated = validateCreatePayload(parsedJson);
  if (!validated.ok) {
    return Response.json({ error: validated.error }, { status: 400 });
  }

  const id = generateReportId();
  const viewToken = generateUrlSafeToken(22);
  const manageToken = generateUrlSafeToken(30);
  const [viewTokenHash, manageTokenHash] = await Promise.all([
    sha256Hex(viewToken),
    sha256Hex(manageToken),
  ]);

  const now = new Date().toISOString();
  const { visibility, verdict, targetUrl } = validated;

  await env.DB.prepare(
    `INSERT INTO reports (
      id, mode, visibility, view_token_hash, manage_token_hash,
      target_label, target_url, overall_score, ai_slop_index, stamp_text,
      survival_time, one_line_verdict, verdict_json, screenshots_json,
      created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '[]', ?, ?)`,
  )
    .bind(
      id,
      verdict.mode,
      visibility,
      viewTokenHash,
      manageTokenHash,
      verdict.targetLabel,
      targetUrl,
      verdict.overallScore,
      verdict.aiSlopIndex,
      verdict.stampText,
      verdict.survivalTime,
      verdict.oneLineVerdict,
      JSON.stringify(verdict),
      now,
      now,
    )
    .run();

  const kQuery = visibility === 'private' ? `?k=${encodeURIComponent(viewToken)}` : '';
  const shareUrl = `${origin}/r/${id}${kQuery}`;
  const manageUrl = `${origin}/r/${id}${kQuery}#manage=${encodeURIComponent(manageToken)}`;
  const badgeUrl = `${origin}/badge/${id}.svg${kQuery}`;
  const ogUrl = `${origin}/og/${id}.svg${kQuery}`;

  console.log(JSON.stringify({ event: 'report_created', id, mode: verdict.mode, visibility }));

  return Response.json(
    {
      id,
      visibility,
      shareUrl,
      manageUrl,
      badgeUrl,
      ogUrl,
      viewToken,
      manageToken,
    },
    { status: 201 },
  );
}

async function handleApiUploadScreenshot(request: Request, env: Env, id: string): Promise<Response> {
  const token = extractBearerToken(request);
  if (!token) {
    return Response.json({ error: '缺少管理凭证 Bearer token' }, { status: 401 });
  }

  const row = await env.DB.prepare('SELECT id, manage_token_hash, screenshots_json FROM reports WHERE id = ?')
    .bind(id)
    .first<Pick<ReportRow, 'id' | 'manage_token_hash' | 'screenshots_json'>>();

  if (!row) return Response.json({ error: '报告不存在' }, { status: 404 });

  const valid = await verifyTokenAgainstHash(token, row.manage_token_hash);
  if (!valid) return Response.json({ error: '管理凭证无效' }, { status: 401 });

  let existing: ScreenshotMeta[] = [];
  try {
    existing = JSON.parse(row.screenshots_json || '[]');
  } catch {
    existing = [];
  }
  if (existing.length >= MAX_SCREENSHOTS_PER_REPORT) {
    return Response.json({ error: `每份报告最多上传 ${MAX_SCREENSHOTS_PER_REPORT} 张截图` }, { status: 400 });
  }

  let bytes: Uint8Array;
  try {
    bytes = await readBodyBytesWithLimit(request, MAX_SCREENSHOT_BYTES);
  } catch (err) {
    if (err instanceof PayloadTooLargeError) {
      return Response.json({ error: '单张截图不得超过 1.5MB' }, { status: 413 });
    }
    return Response.json({ error: '读取图片失败' }, { status: 400 });
  }

  const magic = detectImageMagic(bytes);
  if (!magic) {
    return Response.json({ error: '仅支持真实 PNG / JPEG / WebP 图片文件' }, { status: 400 });
  }

  const index = existing.length;
  const key = `reports/${id}/${index}.${magic.ext}`;
  await env.SCREENSHOTS.put(key, bytes, {
    httpMetadata: { contentType: magic.mime },
  });

  existing.push({ key, mime: magic.mime, bytes: bytes.byteLength });
  await env.DB.prepare('UPDATE reports SET screenshots_json = ?, updated_at = ? WHERE id = ?')
    .bind(JSON.stringify(existing), new Date().toISOString(), id)
    .run();

  console.log(JSON.stringify({ event: 'screenshot_uploaded', id, index, bytes: bytes.byteLength }));
  return Response.json({ ok: true, index, mime: magic.mime, bytes: bytes.byteLength }, { status: 201 });
}

async function handleApiPatchReport(request: Request, env: Env, id: string, origin: string): Promise<Response> {
  const token = extractBearerToken(request);
  if (!token) return Response.json({ error: '缺少管理凭证' }, { status: 401 });

  const row = await env.DB.prepare('SELECT id, manage_token_hash, visibility FROM reports WHERE id = ?')
    .bind(id)
    .first<Pick<ReportRow, 'id' | 'manage_token_hash' | 'visibility'>>();
  if (!row) return Response.json({ error: '报告不存在' }, { status: 404 });

  const valid = await verifyTokenAgainstHash(token, row.manage_token_hash);
  if (!valid) return Response.json({ error: '管理凭证无效' }, { status: 401 });

  let bodyBytes: Uint8Array;
  try {
    bodyBytes = await readBodyBytesWithLimit(request, 4096);
  } catch {
    return Response.json({ error: '请求体过大' }, { status: 413 });
  }

  let body: Record<string, unknown>;
  try {
    body = JSON.parse(new TextDecoder().decode(bodyBytes)) as Record<string, unknown>;
  } catch {
    return Response.json({ error: 'JSON 无效' }, { status: 400 });
  }

  if (body.visibility !== 'public' && body.visibility !== 'private') {
    return Response.json({ error: 'visibility 必须为 public 或 private' }, { status: 400 });
  }

  const nextVis: Visibility = body.visibility;
  const now = new Date().toISOString();

  // If switching back to private, mint a fresh viewToken so old public links no longer bypass
  if (nextVis === 'private') {
    const newViewToken = generateUrlSafeToken(22);
    const newViewHash = await sha256Hex(newViewToken);
    await env.DB.prepare('UPDATE reports SET visibility = ?, view_token_hash = ?, updated_at = ? WHERE id = ?')
      .bind('private', newViewHash, now, id)
      .run();
    const shareUrl = `${origin}/r/${id}?k=${encodeURIComponent(newViewToken)}`;
    console.log(JSON.stringify({ event: 'report_visibility_changed', id, visibility: 'private' }));
    return Response.json({ id, visibility: 'private', shareUrl, viewToken: newViewToken });
  }

  await env.DB.prepare('UPDATE reports SET visibility = ?, updated_at = ? WHERE id = ?')
    .bind('public', now, id)
    .run();
  const shareUrl = `${origin}/r/${id}`;
  console.log(JSON.stringify({ event: 'report_visibility_changed', id, visibility: 'public' }));
  return Response.json({ id, visibility: 'public', shareUrl });
}

async function handleApiDeleteReport(request: Request, env: Env, id: string): Promise<Response> {
  const token = extractBearerToken(request);
  if (!token) return Response.json({ error: '缺少管理凭证' }, { status: 401 });

  const row = await env.DB.prepare('SELECT id, manage_token_hash, screenshots_json FROM reports WHERE id = ?')
    .bind(id)
    .first<Pick<ReportRow, 'id' | 'manage_token_hash' | 'screenshots_json'>>();
  if (!row) return Response.json({ error: '报告不存在' }, { status: 404 });

  const valid = await verifyTokenAgainstHash(token, row.manage_token_hash);
  if (!valid) return Response.json({ error: '管理凭证无效' }, { status: 401 });

  let shots: ScreenshotMeta[] = [];
  try {
    shots = JSON.parse(row.screenshots_json || '[]');
  } catch {
    shots = [];
  }

  for (const s of shots) {
    if (s.key) await env.SCREENSHOTS.delete(s.key);
  }
  await env.DB.prepare('DELETE FROM reports WHERE id = ?').bind(id).run();
  console.log(JSON.stringify({ event: 'report_deleted', id, deletedScreenshots: shots.length }));
  return Response.json({ ok: true, id, deleted: true });
}

async function handleApiReact(request: Request, env: Env, id: string, url: URL): Promise<Response> {
  const ip = getClientIp(request);
  const limit = await checkRateLimit(env.DB, ip, `react:${id}`, 5, 3600);
  if (!limit.allowed) {
    return Response.json({ error: '同一份报告每人每小时最多投票 5 次，先冷静一下' }, { status: 429 });
  }

  const row = await env.DB.prepare('SELECT * FROM reports WHERE id = ?').bind(id).first<ReportRow>();
  if (!row) return Response.json({ error: '报告不存在' }, { status: 404 });

  const perm = await hasViewPermission(row, url);
  if (!perm.allowed) return Response.json({ error: '无权操作该私密报告' }, { status: 404 });

  let bodyBytes: Uint8Array;
  try {
    bodyBytes = await readBodyBytesWithLimit(request, 1024);
  } catch {
    return Response.json({ error: '请求体过大' }, { status: 413 });
  }

  let kind = '';
  try {
    const parsed = JSON.parse(new TextDecoder().decode(bodyBytes)) as Record<string, unknown>;
    kind = String(parsed.kind || '');
  } catch {
    return Response.json({ error: '无效 JSON' }, { status: 400 });
  }

  if (kind !== 'accurate' && kind !== 'defend') {
    return Response.json({ error: 'kind 必须为 accurate 或 defend' }, { status: 400 });
  }

  const col = kind === 'accurate' ? 'accurate_votes' : 'defend_votes';
  await env.DB.prepare(`UPDATE reports SET ${col} = ${col} + 1 WHERE id = ?`).bind(id).run();

  const updated = await env.DB.prepare('SELECT accurate_votes, defend_votes FROM reports WHERE id = ?')
    .bind(id)
    .first<{ accurate_votes: number; defend_votes: number }>();

  return Response.json({
    ok: true,
    accurateVotes: updated?.accurate_votes ?? row.accurate_votes,
    defendVotes: updated?.defend_votes ?? row.defend_votes,
  });
}

async function handleGetHall(url: URL, env: Env): Promise<Response> {
  const modeParam = url.searchParams.get('mode') || 'all';
  const modeFilter = ['web', 'repo', 'code', 'idea'].includes(modeParam) ? modeParam : 'all';
  const sortParam = url.searchParams.get('sort') || 'recent';
  const sortBy = ['recent', 'lowest', 'hot'].includes(sortParam) ? sortParam : 'recent';

  const orderSql =
    sortBy === 'lowest'
      ? 'overall_score ASC, created_at DESC'
      : sortBy === 'hot'
        ? '(accurate_votes + defend_votes) DESC, views DESC, created_at DESC'
        : 'created_at DESC';

  const querySql =
    modeFilter === 'all'
      ? `SELECT id, mode, target_label, overall_score, ai_slop_index, stamp_text, one_line_verdict, accurate_votes, defend_votes, views, created_at FROM reports WHERE visibility = 'public' ORDER BY ${orderSql} LIMIT 36`
      : `SELECT id, mode, target_label, overall_score, ai_slop_index, stamp_text, one_line_verdict, accurate_votes, defend_votes, views, created_at FROM reports WHERE visibility = 'public' AND mode = ? ORDER BY ${orderSql} LIMIT 36`;

  const [listRes, countRes] = await Promise.all([
    modeFilter === 'all'
      ? env.DB.prepare(querySql).all<HallRow>()
      : env.DB.prepare(querySql).bind(modeFilter).all<HallRow>(),
    env.DB.prepare("SELECT COUNT(*) AS cnt FROM reports WHERE visibility = 'public'").first<{ cnt: number }>(),
  ]);

  const nonce = generateUrlSafeToken(16);
  const html = renderHallOfShamePage({
    rows: listRes.results || [],
    totalPublic: countRes?.cnt ?? 0,
    modeFilter,
    sortBy,
    githubRepoUrl: env.GITHUB_REPO_URL,
    installCmd: env.INSTALL_CMD,
    cspNonce: nonce,
  });
  return new Response(html, { status: 200, headers: htmlHeaders(nonce, false) });
}

export interface WaitUntilContext {
  waitUntil(promise: Promise<unknown>): void;
}

async function handleGetReportPage(
  id: string,
  url: URL,
  env: Env,
  ctx: WaitUntilContext,
): Promise<Response> {
  const row = await env.DB.prepare('SELECT * FROM reports WHERE id = ?').bind(id).first<ReportRow>();
  if (!row) return notFoundHtml();

  const perm = await hasViewPermission(row, url);
  if (!perm.allowed) return notFoundHtml();

  let verdict: NormalizedVerdict;
  let screenshots: ScreenshotMeta[] = [];
  try {
    verdict = JSON.parse(row.verdict_json) as NormalizedVerdict;
  } catch {
    return notFoundHtml();
  }
  try {
    screenshots = JSON.parse(row.screenshots_json || '[]') as ScreenshotMeta[];
  } catch {
    screenshots = [];
  }

  // Never destructure ctx; increment views asynchronously
  ctx.waitUntil(env.DB.prepare('UPDATE reports SET views = views + 1 WHERE id = ?').bind(id).run());

  const nonce = generateUrlSafeToken(16);
  const html = renderNewspaperPage({
    id,
    origin: url.origin,
    visibility: row.visibility,
    viewTokenQuery: perm.viewTokenQuery,
    verdict,
    screenshots,
    accurateVotes: row.accurate_votes,
    defendVotes: row.defend_votes,
    views: row.views + 1,
    githubRepoUrl: env.GITHUB_REPO_URL,
    installCmd: env.INSTALL_CMD,
    cspNonce: nonce,
  });
  return new Response(html, {
    status: 200,
    headers: htmlHeaders(nonce, row.visibility === 'private'),
  });
}

async function handleGetImage(id: string, indexStr: string, url: URL, env: Env): Promise<Response> {
  const index = Number(indexStr);
  if (!Number.isInteger(index) || index < 0 || index >= MAX_SCREENSHOTS_PER_REPORT) {
    return new Response('Not found', { status: 404 });
  }

  const row = await env.DB.prepare('SELECT id, visibility, view_token_hash, screenshots_json FROM reports WHERE id = ?')
    .bind(id)
    .first<Pick<ReportRow, 'id' | 'visibility' | 'view_token_hash' | 'screenshots_json'>>();
  if (!row) return new Response('Not found', { status: 404 });

  const perm = await hasViewPermission(row as ReportRow, url);
  if (!perm.allowed) return new Response('Not found', { status: 404 });

  let shots: ScreenshotMeta[] = [];
  try {
    shots = JSON.parse(row.screenshots_json || '[]');
  } catch {
    shots = [];
  }
  const meta = shots[index];
  if (!meta?.key) return new Response('Not found', { status: 404 });

  const object = await env.SCREENSHOTS.get(meta.key);
  if (!object || !object.body) return new Response('Not found', { status: 404 });

  // Stream R2 object body directly without buffering into memory
  return new Response(object.body, {
    status: 200,
    headers: {
      'content-type': meta.mime || 'image/png',
      'x-content-type-options': 'nosniff',
      'cache-control': row.visibility === 'private' ? 'private, no-store' : 'public, max-age=86400',
    },
  });
}

export async function handleFetch(request: Request, env: Env, ctx: WaitUntilContext): Promise<Response> {
  const url = new URL(request.url);
  const { pathname } = url;
  const method = request.method.toUpperCase();

  try {
    if (method === 'GET' && pathname === '/health') {
      return Response.json({ ok: true, service: 'heizi-shuohua', time: new Date().toISOString() });
    }

    if (method === 'GET' && pathname === '/') {
      return await handleGetHall(url, env);
    }

    if (method === 'POST' && pathname === '/api/reports') {
      return await handleApiCreateReport(request, env, url.origin);
    }

    const shotPostMatch = pathname.match(/^\/api\/reports\/([a-z0-9]+)\/screenshots$/);
    if (method === 'POST' && shotPostMatch) {
      return await handleApiUploadScreenshot(request, env, shotPostMatch[1]);
    }

    const reactPostMatch = pathname.match(/^\/api\/reports\/([a-z0-9]+)\/react$/);
    if (method === 'POST' && reactPostMatch) {
      return await handleApiReact(request, env, reactPostMatch[1], url);
    }

    const reportApiMatch = pathname.match(/^\/api\/reports\/([a-z0-9]+)$/);
    if (reportApiMatch) {
      if (method === 'PATCH') return await handleApiPatchReport(request, env, reportApiMatch[1], url.origin);
      if (method === 'DELETE') return await handleApiDeleteReport(request, env, reportApiMatch[1]);
    }

    const imgGetMatch = pathname.match(/^\/r\/([a-z0-9]+)\/img\/(\d+)$/);
    if (method === 'GET' && imgGetMatch) {
      return await handleGetImage(imgGetMatch[1], imgGetMatch[2], url, env);
    }

    const reportGetMatch = pathname.match(/^\/r\/([a-z0-9]+)$/);
    if (method === 'GET' && reportGetMatch) {
      return await handleGetReportPage(reportGetMatch[1], url, env, ctx);
    }

    const badgeGetMatch = pathname.match(/^\/badge\/([a-z0-9]+)\.svg$/);
    if (method === 'GET' && badgeGetMatch) {
      const row = await env.DB.prepare('SELECT id, visibility, view_token_hash, stamp_text, overall_score FROM reports WHERE id = ?')
        .bind(badgeGetMatch[1])
        .first<ReportRow>();
      if (!row) return new Response('Not found', { status: 404 });
      const perm = await hasViewPermission(row, url);
      if (!perm.allowed) return new Response('Not found', { status: 404 });
      return new Response(renderBadgeSvg(row.stamp_text, row.overall_score), {
        status: 200,
        headers: {
          'content-type': 'image/svg+xml; charset=utf-8',
          'x-content-type-options': 'nosniff',
          'cache-control': row.visibility === 'private' ? 'private, no-store' : 'public, max-age=300',
        },
      });
    }

    const ogGetMatch = pathname.match(/^\/og\/([a-z0-9]+)\.svg$/);
    if (method === 'GET' && ogGetMatch) {
      const row = await env.DB.prepare('SELECT id, mode, visibility, view_token_hash, target_label, stamp_text, overall_score, ai_slop_index, one_line_verdict FROM reports WHERE id = ?')
        .bind(ogGetMatch[1])
        .first<ReportRow>();
      if (!row) return new Response('Not found', { status: 404 });
      const perm = await hasViewPermission(row, url);
      if (!perm.allowed) return new Response('Not found', { status: 404 });
      return new Response(
        renderOgSvg({
          targetLabel: row.target_label,
          modeLabel: MODE_LABELS[row.mode] || row.mode,
          stampText: row.stamp_text,
          overallScore: row.overall_score,
          aiSlopIndex: row.ai_slop_index,
          oneLineVerdict: row.one_line_verdict,
        }),
        {
          status: 200,
          headers: {
            'content-type': 'image/svg+xml; charset=utf-8',
            'x-content-type-options': 'nosniff',
            'cache-control': row.visibility === 'private' ? 'private, no-store' : 'public, max-age=300',
          },
        },
      );
    }

    return notFoundHtml();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(JSON.stringify({ event: 'unhandled_error', path: pathname, method, error: msg }));
    return Response.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    return handleFetch(request, env, ctx);
  },
} satisfies ExportedHandler<Env>;
