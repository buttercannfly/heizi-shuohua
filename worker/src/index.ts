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
import {
  buildLangCookie,
  LANG_SWITCH_CSS,
  MODE_LABELS_I18N,
  NOT_FOUND_COPY,
  renderLangSwitchHtml,
  resolveLang,
  type Lang,
} from './i18n';
import { renderBadgeSvg } from './templates/badge';
import { renderBillingSuccessPage, renderHallOfShamePage, type HallRow } from './templates/hall-of-shame';
import { renderNewspaperPage } from './templates/newspaper';
import { renderOgSvg } from './templates/og';
import { assertSafePublicUrl, runEdgeWebProbe } from './cloud/web-probe';
import { runCloudBrowserAudit } from './cloud/browser-audit';
import { generateCloudVerdict } from './cloud/roast-llm';
import {
  BILLING_PLANS,
  createCreemCheckout,
  extractCreemWebhookOrder,
  fetchCreemCheckout,
  getCreemConfig,
} from './billing/creem';
import {
  buildPassSetCookie,
  ensureCloudPass,
  fulfillCreemOrder,
  generateOrderRef,
  getQuotaState,
  insertPendingCreemOrder,
  markFreeClaimReport,
  refundRoastCredit,
  reserveRoastCredit,
  resolveSignedPassId,
  restorePassByRecoveryCode,
} from './billing/pass';
import {
  generateRecoveryCode,
  verifyCreemRedirectSignature,
  verifyCreemWebhookSignature,
} from './billing/signatures.mjs';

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

function htmlHeaders(nonce: string, isPrivate = false, allowTurnstile = false, langCookie?: string): Headers {
  const scriptSrc = allowTurnstile
    ? `script-src 'nonce-${nonce}' https://challenges.cloudflare.com`
    : `script-src 'nonce-${nonce}'`;
  const frameSrc = allowTurnstile ? `frame-src https://challenges.cloudflare.com; ` : '';
  const headers = new Headers({
    'content-type': 'text/html; charset=utf-8',
    'x-content-type-options': 'nosniff',
    'x-frame-options': 'DENY',
    'referrer-policy': 'no-referrer',
    vary: 'Accept-Language, Cookie',
    'content-security-policy':
      `default-src 'none'; ${scriptSrc}; style-src 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; ${frameSrc}object-src 'none'; base-uri 'none'; frame-ancestors 'none'`,
  });
  if (isPrivate) {
    headers.set('x-robots-tag', 'noindex, nofollow');
    headers.set('cache-control', 'private, no-store');
  } else {
    headers.set('cache-control', 'private, no-cache');
  }
  if (langCookie) {
    headers.append('set-cookie', langCookie);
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

function notFoundHtml(request: Request, url: URL): Response {
  const { lang, setCookie } = resolveLang(request, url);
  const c = NOT_FOUND_COPY[lang];
  const headers = new Headers({
    'content-type': 'text/html; charset=utf-8',
    'x-content-type-options': 'nosniff',
    vary: 'Accept-Language, Cookie',
    'cache-control': 'private, no-cache',
  });
  if (setCookie) {
    headers.append('set-cookie', buildLangCookie(lang));
  }
  const html = `<!DOCTYPE html>
<html lang="${c.htmlLang}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${c.title}</title>
  <style>
    :root { --paper:#F5F0E6; --paper-dark:#EAE2D1; --ink:#111111; --red:#D62828; --mono:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace; }
    * { box-sizing:border-box; }
    body { margin:0; padding:20px 14px; background:#E2DACB; color:var(--ink); font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Noto Sans SC",sans-serif; min-height:100vh; display:flex; align-items:center; justify-content:center; }
    .box { max-width:540px; width:100%; background:var(--paper); border:3px solid var(--ink); box-shadow:6px 6px 0 var(--ink); padding:24px 20px; text-align:center; }
    .top { display:flex; justify-content:space-between; align-items:center; gap:10px; margin-bottom:18px; }
    .kicker { font-family:var(--mono); font-size:12px; font-weight:800; background:var(--red); color:#FFF8F0; padding:2px 8px; }
    h1 { margin:0 0 10px; font-size:clamp(22px,5vw,30px); }
    p { margin:0 0 20px; color:#4A443C; font-size:14px; line-height:1.55; }
    .btn { display:inline-block; border:2px solid var(--ink); background:var(--ink); color:var(--paper); font-weight:800; font-size:14px; padding:10px 18px; text-decoration:none; }
    ${LANG_SWITCH_CSS}
  </style>
</head>
<body>
  <main class="box">
    <div class="top">
      <span class="kicker">HTTP 404</span>
      ${renderLangSwitchHtml(url, lang)}
    </div>
    <h1>${c.heading}</h1>
    <p>${c.body}</p>
    <a class="btn" href="/">${c.back}</a>
  </main>
</body>
</html>`;
  return new Response(html, { status: 404, headers });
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

async function handleGetHall(request: Request, url: URL, env: Env): Promise<Response> {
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

  const { lang, setCookie } = resolveLang(request, url);
  const nonce = generateUrlSafeToken(16);
  const cloudRoastEnabled = isCloudRoastEnabled(env);
  const turnstileSiteKey = cloudRoastEnabled
    ? String(Reflect.get(env, 'TURNSTILE_SITE_KEY') || '').trim()
    : '';
  const creemConfig = getCreemConfig(env);
  const ip = getClientIp(request);
  const signedPassId = cloudRoastEnabled ? await resolveSignedPassId(request, env) : null;
  const quotaState = cloudRoastEnabled
    ? await getQuotaState(env.DB, signedPassId, ip)
    : { freeRemaining: 0, paidCredits: 0 };

  const html = renderHallOfShamePage({
    rows: listRes.results || [],
    totalPublic: countRes?.cnt ?? 0,
    modeFilter,
    sortBy,
    githubRepoUrl: env.GITHUB_REPO_URL,
    installCmd: env.INSTALL_CMD,
    cspNonce: nonce,
    turnstileSiteKey,
    cloudRoastEnabled,
    quota: {
      freeRemaining: quotaState.freeRemaining,
      paidCredits: quotaState.paidCredits,
      creemConfigured: creemConfig.configured,
      availablePlans: creemConfig.availablePlans,
    },
    lang,
    currentUrl: url,
  });
  return new Response(html, {
    status: 200,
    headers: htmlHeaders(nonce, false, Boolean(turnstileSiteKey), setCookie ? buildLangCookie(lang) : undefined),
  });
}

async function handleApiBillingStatus(request: Request, env: Env): Promise<Response> {
  const ip = getClientIp(request);
  const creemConfig = getCreemConfig(env);
  const signedPassId = await resolveSignedPassId(request, env);
  const quota = await getQuotaState(env.DB, signedPassId, ip);

  return Response.json(
    {
      ok: true,
      cloudRoastEnabled: isCloudRoastEnabled(env),
      freeRemaining: quota.freeRemaining,
      paidCredits: quota.paidCredits,
      totalRoasts: quota.totalRoasts,
      creemConfigured: creemConfig.configured,
      availablePlans: creemConfig.availablePlans,
      plans: {
        pack5: {
          code: 'pack5',
          credits: BILLING_PLANS.pack5.credits,
          amountCents: BILLING_PLANS.pack5.amountCents,
          priceDisplay: BILLING_PLANS.pack5.priceDisplay,
        },
        pack30: {
          code: 'pack30',
          credits: BILLING_PLANS.pack30.credits,
          amountCents: BILLING_PLANS.pack30.amountCents,
          priceDisplay: BILLING_PLANS.pack30.priceDisplay,
        },
      },
    },
    { status: 200, headers: { 'cache-control': 'no-store' } },
  );
}

async function handleApiBillingCheckout(request: Request, env: Env, origin: string): Promise<Response> {
  if (!isCloudRoastEnabled(env)) {
    return Response.json({ ok: false, error: 'Cloud roast service is currently disabled.' }, { status: 503 });
  }

  const ip = getClientIp(request);
  const rate = await checkRateLimit(env.DB, ip, 'billing-checkout', 15, 3600);
  if (!rate.allowed) {
    return Response.json({ ok: false, error: 'Too many checkout requests. Please try later.' }, { status: 429 });
  }

  let bodyBytes: Uint8Array;
  try {
    bodyBytes = await readBodyBytesWithLimit(request, 2048);
  } catch {
    return Response.json({ ok: false, error: 'Payload too large' }, { status: 413 });
  }

  let body: Record<string, unknown>;
  try {
    body = JSON.parse(new TextDecoder().decode(bodyBytes)) as Record<string, unknown>;
  } catch {
    return Response.json({ ok: false, error: 'Invalid JSON body' }, { status: 400 });
  }

  const planCode = body.planCode === 'pack30' ? 'pack30' : body.planCode === 'pack5' ? 'pack5' : null;
  const reqLang: Lang = body.lang === 'en' ? 'en' : body.lang === 'zh' ? 'zh' : 'zh';
  if (!planCode) {
    return Response.json({ ok: false, error: 'Invalid planCode' }, { status: 400 });
  }

  const creemConfig = getCreemConfig(env);
  const productId = creemConfig.products[planCode];
  if (!creemConfig.apiKey || !productId) {
    return Response.json(
      {
        ok: false,
        code: 'CREEM_NOT_CONFIGURED',
        error:
          reqLang === 'en'
            ? 'Creem checkout is awaiting merchant API keys. Run npx skills add buttercannfly/heizi-shuohua locally for free.'
            : 'Creem 商户收款通道正在配置密钥，暂未开启在线付款；请先免费使用本地 Skill：npx skills add buttercannfly/heizi-shuohua',
      },
      { status: 503, headers: { 'cache-control': 'no-store' } },
    );
  }

  const existingPassId = await resolveSignedPassId(request, env);
  const ensured = await ensureCloudPass(env.DB, existingPassId);
  const orderRef = generateOrderRef();
  const plan = BILLING_PLANS[planCode];
  const successUrl = `${origin}/billing/success`;

  try {
    const checkout = await createCreemCheckout({
      apiKey: creemConfig.apiKey,
      apiBase: creemConfig.apiBase,
      productId,
      orderRef,
      passId: ensured.passId,
      planCode,
      credits: plan.credits,
      successUrl,
    });

    await insertPendingCreemOrder(env.DB, {
      orderRef,
      passId: ensured.passId,
      planCode,
      productId,
      credits: plan.credits,
      amountCents: plan.amountCents,
      checkoutId: checkout.checkoutId,
    });

    const headers = new Headers({ 'cache-control': 'no-store' });
    headers.append('set-cookie', await buildPassSetCookie(ensured.passId, env, origin));

    console.log(
      JSON.stringify({
        event: 'creem_checkout_created',
        orderRef,
        planCode,
        passId: ensured.passId,
        testMode: creemConfig.isTestMode,
      }),
    );

    return Response.json(
      {
        ok: true,
        orderRef,
        planCode,
        credits: plan.credits,
        checkoutUrl: checkout.checkoutUrl,
      },
      { status: 200, headers },
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Checkout error';
    console.error(JSON.stringify({ event: 'creem_checkout_failed', planCode, error: msg }));
    return Response.json(
      {
        ok: false,
        error:
          reqLang === 'en'
            ? `Could not create Creem checkout session: ${msg}`
            : `创建 Creem 收银台失败：${msg}`,
      },
      { status: 502 },
    );
  }
}

async function handleCreemWebhook(request: Request, env: Env): Promise<Response> {
  const creemConfig = getCreemConfig(env);
  if (!creemConfig.webhookSecret) {
    return Response.json({ error: 'Creem webhook secret not configured' }, { status: 503 });
  }

  let bodyBytes: Uint8Array;
  try {
    bodyBytes = await readBodyBytesWithLimit(request, 64 * 1024);
  } catch {
    return Response.json({ error: 'Webhook body too large' }, { status: 413 });
  }

  const rawBody = new TextDecoder().decode(bodyBytes);
  const sig = request.headers.get('creem-signature') || '';
  const validSig = await verifyCreemWebhookSignature(rawBody, sig, creemConfig.webhookSecret);
  if (!validSig) {
    console.error(JSON.stringify({ event: 'creem_webhook_invalid_signature' }));
    return Response.json({ error: 'Invalid webhook signature' }, { status: 401 });
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    return Response.json({ error: 'Invalid webhook JSON' }, { status: 400 });
  }

  const extracted = extractCreemWebhookOrder(parsed);
  if (!extracted) {
    return Response.json({ error: 'Malformed webhook payload' }, { status: 400 });
  }

  if (extracted.eventType !== 'checkout.completed') {
    return Response.json({ ok: true, ignored: extracted.eventType || 'unknown' });
  }

  const res = await fulfillCreemOrder(env.DB, {
    orderRef: extracted.orderRef,
    checkoutId: extracted.checkoutId,
    creemOrderId: extracted.creemOrderId,
    customerEmail: extracted.customerEmail,
  });

  console.log(
    JSON.stringify({
      event: 'creem_webhook_processed',
      eventId: extracted.eventId,
      orderRef: extracted.orderRef,
      checkoutId: extracted.checkoutId,
      found: res.found,
      fulfilledNow: res.fulfilledNow,
      credits: res.credits ?? 0,
    }),
  );

  return Response.json({ ok: true, found: res.found, fulfilledNow: res.fulfilledNow });
}

async function handleBillingSuccessPage(request: Request, url: URL, env: Env): Promise<Response> {
  const { lang } = resolveLang(request, url);
  const nonce = generateUrlSafeToken(16);
  const creemConfig = getCreemConfig(env);
  const signedPassId = await resolveSignedPassId(request, env);

  const checkoutId = (url.searchParams.get('checkout_id') || '').trim();
  const orderId = (url.searchParams.get('order_id') || '').trim();
  const requestId = (url.searchParams.get('request_id') || '').trim();

  let verified = false;
  let addedCredits = 0;
  let activePassId = signedPassId;

  if (creemConfig.apiKey && (checkoutId || requestId)) {
    const sigOk = await verifyCreemRedirectSignature(url.searchParams, creemConfig.apiKey);
    const apiCheckout = !sigOk && checkoutId
      ? await fetchCreemCheckout(checkoutId, creemConfig.apiKey, creemConfig.apiBase)
      : null;

    if (sigOk || (apiCheckout && apiCheckout.status === 'completed')) {
      const fulfillRes = await fulfillCreemOrder(env.DB, {
        orderRef: requestId || apiCheckout?.requestId || apiCheckout?.orderRefFromMeta || '',
        checkoutId: checkoutId || apiCheckout?.id || '',
        creemOrderId: orderId || apiCheckout?.orderId || '',
        customerEmail: apiCheckout?.customerEmail || null,
      });
      if (fulfillRes.found) {
        verified = true;
        addedCredits = fulfillRes.credits ?? 0;
        if (fulfillRes.passId) {
          activePassId = fulfillRes.passId;
        }
      }
    }
  }

  let paidCredits = 0;
  if (activePassId) {
    const quota = await getQuotaState(env.DB, activePassId, getClientIp(request));
    paidCredits = quota.paidCredits;
  }

  const headers = htmlHeaders(nonce, true, false);
  if (verified && activePassId) {
    headers.append('set-cookie', await buildPassSetCookie(activePassId, env, url.origin));
  }

  const html = renderBillingSuccessPage({
    verified,
    addedCredits,
    paidCredits,
    hasPassCookie: Boolean(activePassId),
    cspNonce: nonce,
    lang,
    currentUrl: url,
  });

  return new Response(html, { status: 200, headers });
}

async function handleApiRecoveryCode(request: Request, env: Env): Promise<Response> {
  const ip = getClientIp(request);
  const rate = await checkRateLimit(env.DB, ip, 'recovery-code', 10, 3600);
  if (!rate.allowed) {
    return Response.json({ ok: false, error: 'Too many requests' }, { status: 429 });
  }

  const passId = await resolveSignedPassId(request, env);
  if (!passId) {
    return Response.json({ ok: false, error: 'No active cloud pass cookie found' }, { status: 401 });
  }

  const row = await env.DB.prepare('SELECT pass_id, paid_credits FROM cloud_passes WHERE pass_id = ?')
    .bind(passId)
    .first<{ pass_id: string; paid_credits: number }>();
  if (!row) {
    return Response.json({ ok: false, error: 'Pass record not found' }, { status: 404 });
  }

  const newCode = generateRecoveryCode();
  const codeHash = await sha256Hex(newCode);
  await env.DB.prepare('UPDATE cloud_passes SET recovery_code_hash = ?, updated_at = ? WHERE pass_id = ?')
    .bind(codeHash, new Date().toISOString(), row.pass_id)
    .run();

  return Response.json(
    { ok: true, recoveryCode: newCode, paidCredits: row.paid_credits },
    { status: 200, headers: { 'cache-control': 'no-store' } },
  );
}

async function handleApiRestorePass(request: Request, env: Env, origin: string): Promise<Response> {
  const ip = getClientIp(request);
  const rate = await checkRateLimit(env.DB, ip, 'restore-pass', 15, 3600);
  if (!rate.allowed) {
    return Response.json({ ok: false, error: 'Too many restore attempts. Please wait an hour.' }, { status: 429 });
  }

  let bodyBytes: Uint8Array;
  try {
    bodyBytes = await readBodyBytesWithLimit(request, 1024);
  } catch {
    return Response.json({ ok: false, error: 'Payload too large' }, { status: 413 });
  }

  let body: Record<string, unknown>;
  try {
    body = JSON.parse(new TextDecoder().decode(bodyBytes)) as Record<string, unknown>;
  } catch {
    return Response.json({ ok: false, error: 'Invalid JSON' }, { status: 400 });
  }

  const row = await restorePassByRecoveryCode(env.DB, String(body.code || ''));
  if (!row) {
    return Response.json({ ok: false, error: '通行码无效或不存在 / Invalid recovery code' }, { status: 404 });
  }

  const headers = new Headers({ 'cache-control': 'no-store' });
  headers.append('set-cookie', await buildPassSetCookie(row.pass_id, env, origin));

  return Response.json(
    {
      ok: true,
      paidCredits: row.paid_credits,
      freeRemaining: row.free_used > 0 ? 0 : 1,
    },
    { status: 200, headers },
  );
}

async function handleApiCloudRoast(
  request: Request,
  env: Env,
  origin: string,
  selfHost: string,
  url: URL,
): Promise<Response> {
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
    return Response.json({ error: '请求必须是有效 JSON' }, { status: 400 });
  }

  const reqLang: Lang = body.lang === 'en' ? 'en' : body.lang === 'zh' ? 'zh' : resolveLang(request, url).lang;
  const isEn = reqLang === 'en';

  const turnstileSecret = String(Reflect.get(env, 'TURNSTILE_SECRET_KEY') || '').trim();
  if (turnstileSecret) {
    const token = String(body.turnstileToken || '').trim();
    if (!token) {
      return Response.json(
        { error: isEn ? 'Please complete CAPTCHA verification first' : '请先完成人机验证' },
        { status: 400 },
      );
    }
    const verifyRes = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        secret: turnstileSecret,
        response: token,
        remoteip: getClientIp(request),
      }),
    });
    const verifyJson = (await verifyRes.json().catch(() => ({}))) as { success?: boolean };
    if (!verifyJson.success) {
      return Response.json(
        { error: isEn ? 'CAPTCHA verification failed. Please refresh.' : '人机验证未通过，请刷新重试' },
        { status: 403 },
      );
    }
  }

  let safeUrl: URL;
  try {
    safeUrl = assertSafePublicUrl(String(body.url || ''), selfHost);
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : isEn ? 'Invalid public URL' : '网址校验失败' },
      { status: 400 },
    );
  }

  const visibility: Visibility = body.visibility === 'private' ? 'private' : 'public';
  const cacheKeyRaw = `${safeUrl.origin}${safeUrl.pathname}`;
  const urlHash = await sha256Hex(cacheKeyRaw);
  const nowSec = Math.floor(Date.now() / 1000);

  if (visibility === 'public') {
    const cached = await env.DB.prepare(
      'SELECT c.report_id, c.created_at, r.visibility FROM roast_cache c JOIN reports r ON c.report_id = r.id WHERE c.url_hash = ?',
    )
      .bind(urlHash)
      .first<{ report_id: string; created_at: number; visibility: Visibility }>();

    if (cached && cached.visibility === 'public' && nowSec - cached.created_at < 86400) {
      const id = cached.report_id;
      return Response.json({
        id,
        visibility: 'public',
        shareUrl: `${origin}/r/${id}`,
        badgeUrl: `${origin}/badge/${id}.svg`,
        ogUrl: `${origin}/og/${id}.svg`,
        cached: true,
      });
    }
  }

  const ip = getClientIp(request);
  const burstLimit = await checkRateLimit(env.DB, ip, 'cloud-roast-burst', 20, 3600);
  if (!burstLimit.allowed) {
    return Response.json(
      { error: isEn ? 'Rate limit reached. Please retry in 1 hour.' : '请求过于频繁，请 1 小时后再试。' },
      { status: 429 },
    );
  }

  const existingPassId = await resolveSignedPassId(request, env);
  const ensured = await ensureCloudPass(env.DB, existingPassId);
  const reserved = await reserveRoastCredit(env.DB, ensured.passId, ip);
  const creemConfig = getCreemConfig(env);

  if (!reserved.ok) {
    const headers = new Headers({ 'cache-control': 'no-store' });
    headers.append('set-cookie', await buildPassSetCookie(ensured.passId, env, origin));
    return Response.json(
      {
        ok: false,
        code: 'PAYMENT_REQUIRED',
        freeRemaining: 0,
        paidCredits: 0,
        creemConfigured: creemConfig.configured,
        availablePlans: creemConfig.availablePlans,
        error: isEn
          ? `Your 1 free cloud roast is used. Top up via Creem ($2.99/5 or $9.99/30) or run free CLI: ${env.INSTALL_CMD}`
          : `免费云端体验次数（每人限 1 次）已用完！请通过下方 Creem 解锁 5 次 / 30 次额度，或装本地 Skill 免费无限喷：${env.INSTALL_CMD}`,
      },
      { status: 402, headers },
    );
  }

  try {
    const [probe, browser] = await Promise.all([
      runEdgeWebProbe(safeUrl),
      runCloudBrowserAudit(env.BROWSER, safeUrl.toString()),
    ]);

    if (!probe.reachable && !browser.ok) {
      await refundRoastCredit(env.DB, ensured.passId, reserved.kind, reserved.ipHash);
      const headers = new Headers({ 'cache-control': 'no-store' });
      headers.append('set-cookie', await buildPassSetCookie(ensured.passId, env, origin));
      return Response.json(
        {
          error: isEn
            ? `Target site unreachable (${probe.error || browser.error || 'timeout'}). No credit deducted.`
            : `无法访问目标网站（${probe.error || browser.error || '连接超时'}），未扣减您的额度，请确认网址公网可达。`,
        },
        { status: 400, headers },
      );
    }

    const verdict = await generateCloudVerdict(env, probe, browser, reqLang);

    const id = generateReportId();
    const viewToken = generateUrlSafeToken(22);
    const manageToken = generateUrlSafeToken(30);
    const [viewTokenHash, manageTokenHash] = await Promise.all([
      sha256Hex(viewToken),
      sha256Hex(manageToken),
    ]);

    const screenshots: ScreenshotMeta[] = [];
    if (browser.desktopScreenshot) {
      const key = `reports/${id}/0.jpg`;
      await env.SCREENSHOTS.put(key, browser.desktopScreenshot, {
        httpMetadata: { contentType: 'image/jpeg' },
      });
      screenshots.push({ key, mime: 'image/jpeg', bytes: browser.desktopScreenshot.byteLength });
    }
    if (browser.mobileScreenshot) {
      const key = `reports/${id}/1.jpg`;
      await env.SCREENSHOTS.put(key, browser.mobileScreenshot, {
        httpMetadata: { contentType: 'image/jpeg' },
      });
      screenshots.push({ key, mime: 'image/jpeg', bytes: browser.mobileScreenshot.byteLength });
    }

    const nowIso = new Date().toISOString();
    await env.DB.prepare(
      `INSERT INTO reports (
        id, mode, visibility, view_token_hash, manage_token_hash,
        target_label, target_url, overall_score, ai_slop_index, stamp_text,
        survival_time, one_line_verdict, verdict_json, screenshots_json,
        created_at, updated_at
      ) VALUES (?, 'web', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
      .bind(
        id,
        visibility,
        viewTokenHash,
        manageTokenHash,
        verdict.targetLabel,
        probe.finalUrl,
        verdict.overallScore,
        verdict.aiSlopIndex,
        verdict.stampText,
        verdict.survivalTime,
        verdict.oneLineVerdict,
        JSON.stringify(verdict),
        JSON.stringify(screenshots),
        nowIso,
        nowIso,
      )
      .run();

    if (reserved.kind === 'free' && reserved.ipHash) {
      await markFreeClaimReport(env.DB, reserved.ipHash, id);
    }

    if (visibility === 'public') {
      await env.DB.prepare(
        'INSERT INTO roast_cache (url_hash, report_id, created_at) VALUES (?, ?, ?) ON CONFLICT(url_hash) DO UPDATE SET report_id = excluded.report_id, created_at = excluded.created_at',
      )
        .bind(urlHash, id, nowSec)
        .run();
    }

    const quotaAfter = await getQuotaState(env.DB, ensured.passId, ip);
    const kQuery = visibility === 'private' ? `?k=${encodeURIComponent(viewToken)}` : '';
    const shareUrl = `${origin}/r/${id}${kQuery}`;
    const manageUrl = `${origin}/r/${id}${kQuery}#manage=${encodeURIComponent(manageToken)}`;
    const badgeUrl = `${origin}/badge/${id}.svg${kQuery}`;
    const ogUrl = `${origin}/og/${id}.svg${kQuery}`;

    const headers = new Headers({ 'cache-control': 'no-store' });
    headers.append('set-cookie', await buildPassSetCookie(ensured.passId, env, origin));

    console.log(
      JSON.stringify({
        event: 'cloud_roast_completed',
        id,
        target: probe.finalUrl,
        visibility,
        creditKind: reserved.kind,
        browserUsed: browser.ok,
        browserError: browser.ok ? null : browser.error,
        score: verdict.overallScore,
      }),
    );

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
        browserUsed: browser.ok,
        cached: false,
        creditKind: reserved.kind,
        freeRemaining: quotaAfter.freeRemaining,
        paidCredits: quotaAfter.paidCredits,
      },
      { status: 201, headers },
    );
  } catch (err) {
    await refundRoastCredit(env.DB, ensured.passId, reserved.kind, reserved.ipHash).catch(() => undefined);
    throw err;
  }
}

/** Return whether the hosted cloud browser roast endpoint and homepage form are enabled. */
function isCloudRoastEnabled(env: Env): boolean {
  return String(env.CLOUD_ROAST_ENABLED || '').trim().toLowerCase() === 'true';
}

export interface WaitUntilContext {
  waitUntil(promise: Promise<unknown>): void;
}

async function handleGetReportPage(
  request: Request,
  id: string,
  url: URL,
  env: Env,
  ctx: WaitUntilContext,
): Promise<Response> {
  const row = await env.DB.prepare('SELECT * FROM reports WHERE id = ?').bind(id).first<ReportRow>();
  if (!row) return notFoundHtml(request, url);

  const perm = await hasViewPermission(row, url);
  if (!perm.allowed) return notFoundHtml(request, url);

  let verdict: NormalizedVerdict;
  let screenshots: ScreenshotMeta[] = [];
  try {
    verdict = JSON.parse(row.verdict_json) as NormalizedVerdict;
  } catch {
    return notFoundHtml(request, url);
  }
  try {
    screenshots = JSON.parse(row.screenshots_json || '[]') as ScreenshotMeta[];
  } catch {
    screenshots = [];
  }

  // Never destructure ctx; increment views asynchronously
  ctx.waitUntil(env.DB.prepare('UPDATE reports SET views = views + 1 WHERE id = ?').bind(id).run());

  const { lang, setCookie } = resolveLang(request, url);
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
    lang,
    currentUrl: url,
  });
  return new Response(html, {
    status: 200,
    headers: htmlHeaders(nonce, row.visibility === 'private', false, setCookie ? buildLangCookie(lang) : undefined),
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
  const rawMethod = request.method.toUpperCase();
  const isHead = rawMethod === 'HEAD';
  const method = isHead ? 'GET' : rawMethod;

  const finalize = (res: Response): Response => {
    if (!isHead) return res;
    res.body?.cancel().catch(() => undefined);
    return new Response(null, { status: res.status, headers: res.headers });
  };

  try {
    if (method === 'GET' && pathname === '/health') {
      return finalize(Response.json({ ok: true, service: 'heizi-shuohua', time: new Date().toISOString() }));
    }

    if (method === 'GET' && (pathname === '/en' || pathname === '/en/')) {
      return Response.redirect(`${url.origin}/?lang=en`, 302);
    }

    if (method === 'GET' && (pathname === '/zh' || pathname === '/zh/')) {
      return Response.redirect(`${url.origin}/?lang=zh`, 302);
    }

    if (method === 'GET' && pathname === '/') {
      return finalize(await handleGetHall(request, url, env));
    }

    if (method === 'GET' && pathname === '/api/billing/status') {
      return finalize(await handleApiBillingStatus(request, env));
    }

    if (method === 'POST' && pathname === '/api/billing/checkout') {
      return await handleApiBillingCheckout(request, env, url.origin);
    }

    if (method === 'POST' && pathname === '/api/creem/webhook') {
      return await handleCreemWebhook(request, env);
    }

    if (method === 'GET' && pathname === '/billing/success') {
      return finalize(await handleBillingSuccessPage(request, url, env));
    }

    if (method === 'POST' && pathname === '/api/billing/recovery-code') {
      return await handleApiRecoveryCode(request, env);
    }

    if (method === 'POST' && pathname === '/api/billing/restore') {
      return await handleApiRestorePass(request, env, url.origin);
    }

    if (method === 'POST' && pathname === '/api/roast') {
      if (!isCloudRoastEnabled(env)) {
        const { lang } = resolveLang(request, url);
        return Response.json(
          {
            ok: false,
            error:
              lang === 'en'
                ? 'Hosted cloud roast is temporarily paused to guard tokens. Hall of Shame, share links, and local Skill publishing remain active: npx skills add buttercannfly/heizi-shuohua'
                : '云端浏览器自动开喷已临时关闭（防止消耗托管 Token）。公开处刑墙、分享报告与本地 Skill 一键登报正常运行，请安装本地 Skill：npx skills add buttercannfly/heizi-shuohua',
          },
          { status: 503, headers: { 'Cache-Control': 'no-store' } },
        );
      }
      return await handleApiCloudRoast(request, env, url.origin, url.hostname, url);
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
      return finalize(await handleGetImage(imgGetMatch[1], imgGetMatch[2], url, env));
    }

    const reportGetMatch = pathname.match(/^\/r\/([a-z0-9]+)$/);
    if (method === 'GET' && reportGetMatch) {
      return finalize(await handleGetReportPage(request, reportGetMatch[1], url, env, ctx));
    }

    const svgLang: Lang = url.searchParams.get('lang') === 'en' ? 'en' : 'zh';

    const badgeGetMatch = pathname.match(/^\/badge\/([a-z0-9]+)\.svg$/);
    if (method === 'GET' && badgeGetMatch) {
      const row = await env.DB.prepare('SELECT id, visibility, view_token_hash, stamp_text, overall_score FROM reports WHERE id = ?')
        .bind(badgeGetMatch[1])
        .first<ReportRow>();
      if (!row) return finalize(new Response('Not found', { status: 404 }));
      const perm = await hasViewPermission(row, url);
      if (!perm.allowed) return finalize(new Response('Not found', { status: 404 }));
      return finalize(new Response(renderBadgeSvg(row.stamp_text, row.overall_score, svgLang), {
        status: 200,
        headers: {
          'content-type': 'image/svg+xml; charset=utf-8',
          'x-content-type-options': 'nosniff',
          'cache-control': row.visibility === 'private' ? 'private, no-store' : 'public, max-age=300',
        },
      }));
    }

    const ogGetMatch = pathname.match(/^\/og\/([a-z0-9]+)\.svg$/);
    if (method === 'GET' && ogGetMatch) {
      const row = await env.DB.prepare('SELECT id, mode, visibility, view_token_hash, target_label, stamp_text, overall_score, ai_slop_index, one_line_verdict FROM reports WHERE id = ?')
        .bind(ogGetMatch[1])
        .first<ReportRow>();
      if (!row) return finalize(new Response('Not found', { status: 404 }));
      const perm = await hasViewPermission(row, url);
      if (!perm.allowed) return finalize(new Response('Not found', { status: 404 }));
      const modeMap = MODE_LABELS_I18N[svgLang];
      return finalize(new Response(
        renderOgSvg({
          targetLabel: row.target_label,
          modeLabel: modeMap[row.mode] || row.mode,
          stampText: row.stamp_text,
          overallScore: row.overall_score,
          aiSlopIndex: row.ai_slop_index,
          oneLineVerdict: row.one_line_verdict,
          lang: svgLang,
        }),
        {
          status: 200,
          headers: {
            'content-type': 'image/svg+xml; charset=utf-8',
            'x-content-type-options': 'nosniff',
            'cache-control': row.visibility === 'private' ? 'private, no-store' : 'public, max-age=300',
          },
        },
      ));
    }

    return finalize(notFoundHtml(request, url));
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
