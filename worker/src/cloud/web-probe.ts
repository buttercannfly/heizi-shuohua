/**
 * Cloudflare Worker 边缘黑盒 Web 探针 + 强 SSRF 防护。
 * 拒绝内网 IP、环回地址、链路本地地址（如 169.254.169.254）、非 80/443 端口及自身域名。
 */

const USER_AGENT =
  'Mozilla/5.0 (compatible; HeiziCloudAudit/1.0; +https://github.com/buttercannfly/heizi-shuohua)';

const MAX_HTML_BYTES = 512 * 1024;
const PROBE_TIMEOUT_MS = 6000;

const BOILERPLATE_TITLES = new Set([
  'vite app', 'vite + react', 'vite + react + ts', 'vite + vue',
  'react app', 'create next app', 'next.js app', 'document', 'untitled',
  'home', 'welcome', 'index', 'app', 'nuxt app', 'astro',
]);

const AI_SLOP_PHRASES = [
  'delve into', 'revolutionize', 'revolutionizing', 'game-changer', 'game changer',
  'seamless experience', 'seamlessly', 'unlock the power of', 'elevate your',
  'cutting-edge solution', 'cutting edge', 'empower your', 'empowering',
  "in today's fast-paced", 'streamline your workflow', 'next-generation platform',
  'next-gen', 'supercharge your', 'all-in-one platform', 'transform the way you',
  '赋能', '一站式解决方案', '一站式平台', '颠覆性', '重塑未来', '重塑体验',
  '全链路', '降本增效', '智慧新体验', '智能生态', '闭环', '抓手', '矩阵',
  '革命性', '打造极致', '释放潜能', '无缝衔接',
];

const TRUST_KEYWORDS = ['privacy', 'terms', 'about', 'contact', 'pricing', 'refund', '隐私', '条款', '关于', '联系', '定价'];

export interface AutoFlag {
  severityHint: 'P0' | 'P1' | 'P2' | 'P3';
  hat: string;
  code: string;
  evidence: string;
}

export interface EdgeWebProbeResult {
  reachable: boolean;
  inputUrl: string;
  finalUrl: string;
  status: number | null;
  ttfbMs: number;
  htmlBytes: number;
  cacheControl: string | null;
  xRobotsTag: string | null;
  hasHsts: boolean;
  title: string | null;
  titleLength: number;
  description: string | null;
  descriptionLength: number;
  canonical: string | null;
  viewport: string | null;
  robotsMeta: string | null;
  h1Count: number;
  h1Text: string | null;
  hreflangCount: number;
  ogTitle: string | null;
  ogImage: string | null;
  ogImageStatus: number | null;
  twitterCard: string | null;
  enWordCount: number;
  cjkCharCount: number;
  externalScriptCount: number;
  hasGoogleFonts: boolean;
  hasPurpleBlueSlop: boolean;
  aiSlopMatches: string[];
  aiSlopScore: number;
  imgCount: number;
  imgMissingAltCount: number;
  trustRoutesFound: string[];
  robotsStatus: number | null;
  robotsBlocksAll: boolean;
  sitemapStatus: number | null;
  sitemapValidXml: boolean;
  splitWwwApex: boolean;
  soft404: boolean;
  error?: string;
  autoFlags: AutoFlag[];
}

function isPrivateOrBlockedHost(hostname: string, selfHost: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!h || h === selfHost.toLowerCase()) return true;
  if (
    h === 'localhost' ||
    h.endsWith('.localhost') ||
    h.endsWith('.local') ||
    h.endsWith('.internal') ||
    h.endsWith('.arpa')
  ) {
    return true;
  }
  // Reject IPv6 literals altogether to prevent v4-mapped or ULA bypasses
  if (h.includes(':')) return true;

  // Reject decimal/octal/hex obfuscated IP hostnames and private IPv4 ranges
  if (/^\d+$/.test(h) || /^0x/i.test(h)) return true;

  const ipv4 = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const [a, b] = [Number(ipv4[1]), Number(ipv4[2])];
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
  }
  // Require at least one dot for public domain names
  if (!h.includes('.')) return true;
  return false;
}

export function assertSafePublicUrl(rawUrl: string, selfHost: string): URL {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed || trimmed.length > 500) {
    throw new Error('请输入有效的公网网址');
  }
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let parsed: URL;
  try {
    parsed = new URL(withScheme);
  } catch {
    throw new Error('网址格式不正确');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('仅支持 http 或 https 网址');
  }
  if (parsed.username || parsed.password) {
    throw new Error('网址不得包含用户名或密码');
  }
  if (parsed.port && parsed.port !== '80' && parsed.port !== '443') {
    throw new Error('仅允许标准 80/443 端口');
  }
  if (isPrivateOrBlockedHost(parsed.hostname, selfHost)) {
    throw new Error('出于安全限制，不允许探测内网、本地地址或本站自身');
  }
  return parsed;
}

async function readLimited(response: Response, maxBytes: number): Promise<{ text: string; bytes: number }> {
  if (!response.body) return { text: '', bytes: 0 };
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (total + value.byteLength > maxBytes) {
      const remain = maxBytes - total;
      if (remain > 0) chunks.push(value.subarray(0, remain));
      total = maxBytes;
      await reader.cancel().catch(() => undefined);
      break;
    }
    chunks.push(value);
    total += value.byteLength;
  }

  const merged = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    merged.set(c, offset);
    offset += c.byteLength;
  }
  return { text: new TextDecoder('utf-8', { fatal: false, ignoreBOM: false }).decode(merged), bytes: total };
}

function decodeEntities(str: string): string {
  return str
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseAttrs(tag: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const re = /([a-zA-Z0-9_:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(tag)) !== null) {
    attrs[m[1].toLowerCase()] = decodeEntities(m[2] ?? m[3] ?? m[4] ?? '');
  }
  return attrs;
}

async function quickStatus(url: string): Promise<number | null> {
  try {
    const res = await fetch(url, {
      method: 'HEAD',
      redirect: 'follow',
      headers: { 'user-agent': USER_AGENT },
      signal: AbortSignal.timeout(4500),
    });
    await res.body?.cancel().catch(() => undefined);
    if (res.status === 405 || res.status === 501) {
      const g = await fetch(url, {
        method: 'GET',
        redirect: 'follow',
        headers: { 'user-agent': USER_AGENT, range: 'bytes=0-512' },
        signal: AbortSignal.timeout(4500),
      });
      await g.body?.cancel().catch(() => undefined);
      return g.status;
    }
    return res.status;
  } catch {
    return null;
  }
}

export async function runEdgeWebProbe(target: URL): Promise<EdgeWebProbeResult> {
  const start = Date.now();
  let primary: Response;
  let ttfbMs = 0;

  try {
    primary = await fetch(target.toString(), {
      method: 'GET',
      redirect: 'follow',
      headers: { 'user-agent': USER_AGENT, accept: 'text/html,application/xhtml+xml,*/*;q=0.9' },
      signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
    });
    ttfbMs = Date.now() - start;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      reachable: false,
      inputUrl: target.toString(),
      finalUrl: target.toString(),
      status: null,
      ttfbMs: Date.now() - start,
      htmlBytes: 0,
      cacheControl: null,
      xRobotsTag: null,
      hasHsts: false,
      title: null,
      titleLength: 0,
      description: null,
      descriptionLength: 0,
      canonical: null,
      viewport: null,
      robotsMeta: null,
      h1Count: 0,
      h1Text: null,
      hreflangCount: 0,
      ogTitle: null,
      ogImage: null,
      ogImageStatus: null,
      twitterCard: null,
      enWordCount: 0,
      cjkCharCount: 0,
      externalScriptCount: 0,
      hasGoogleFonts: false,
      hasPurpleBlueSlop: false,
      aiSlopMatches: [],
      aiSlopScore: 0,
      imgCount: 0,
      imgMissingAltCount: 0,
      trustRoutesFound: [],
      robotsStatus: null,
      robotsBlocksAll: false,
      sitemapStatus: null,
      sitemapValidXml: false,
      splitWwwApex: false,
      soft404: false,
      error: message,
      autoFlags: [{ severityHint: 'P0', hat: '[挑剔客户]', code: 'SITE_UNREACHABLE', evidence: `请求失败: ${message}` }],
    };
  }

  const { text: html, bytes: htmlBytes } = await readLimited(primary, MAX_HTML_BYTES);
  const finalUrl = primary.url || target.toString();
  const origin = new URL(finalUrl).origin;
  const host = new URL(finalUrl).hostname.toLowerCase();

  const titleMatch = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? decodeEntities(titleMatch[1].replace(/<[^>]+>/g, '')) : null;

  const metas = [...html.matchAll(/<meta\b([^>]*)>/gi)].map((m) => parseAttrs(m[1]));
  const metaVal = (k: string): string | null => {
    const lk = k.toLowerCase();
    return metas.find((m) => (m.name || '').toLowerCase() === lk || (m.property || '').toLowerCase() === lk)?.content ?? null;
  };

  const links = [...html.matchAll(/<link\b([^>]*)>/gi)].map((m) => parseAttrs(m[1]));
  const canonicalRaw = links.find((l) => (l.rel || '').toLowerCase().split(/\s+/).includes('canonical'))?.href;
  const hreflangCount = links.filter((l) => (l.rel || '').toLowerCase().split(/\s+/).includes('alternate') && l.hreflang).length;

  const h1List = [...html.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)]
    .map((m) => decodeEntities(m[1].replace(/<[^>]+>/g, '')))
    .filter(Boolean);

  const imgTags = [...html.matchAll(/<img\b([^>]*)>/gi)].map((m) => parseAttrs(m[1]));
  const imgMissingAltCount = imgTags.filter((i) => !i.alt || !i.alt.trim()).length;

  const anchorTags = [...html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)];
  const trustFound = new Set<string>();
  for (const a of anchorTags) {
    const attrs = parseAttrs(a[1]);
    const text = decodeEntities(a[2].replace(/<[^>]+>/g, '')).toLowerCase();
    const combined = `${(attrs.href || '').toLowerCase()} ${text}`;
    for (const kw of TRUST_KEYWORDS) {
      if (combined.includes(kw)) trustFound.add(kw);
    }
  }

  const bodyText = decodeEntities(
    html
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
      .replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi, ' ')
      .replace(/<[^>]+>/g, ' '),
  );
  const cjkCharCount = (bodyText.match(/[\u4e00-\u9fff]/g) || []).length;
  const enWordCount = bodyText.replace(/[\u4e00-\u9fff]+/g, ' ').trim().split(/\s+/).filter(Boolean).length;

  const externalScriptCount = [...html.matchAll(/<script\b([^>]*)>/gi)].filter((m) => Boolean(parseAttrs(m[1]).src)).length;
  const hasGoogleFonts = /fonts\.googleapis\.com|fonts\.gstatic\.com/i.test(html);
  const hasPurpleBlueSlop = /from-(indigo|violet|purple)-(4|5|6)00[\s\S]{0,80}to-(blue|cyan|pink|indigo)-(4|5|6)00/i.test(html);
  const lowerBody = bodyText.toLowerCase();
  const aiSlopMatches = AI_SLOP_PHRASES.filter((p) => lowerBody.includes(p.toLowerCase()));

  let aiSlopScore = Math.min(60, aiSlopMatches.length * 12);
  if (hasPurpleBlueSlop) aiSlopScore += 20;
  if (title && BOILERPLATE_TITLES.has(title.toLowerCase())) aiSlopScore += 20;
  aiSlopScore = Math.min(100, aiSlopScore);

  const rawOgImage = metaVal('og:image');
  let ogImage: string | null = null;
  if (rawOgImage) {
    try {
      ogImage = new URL(rawOgImage, finalUrl).toString();
    } catch {
      ogImage = rawOgImage;
    }
  }

  const bareHost = host.startsWith('www.') ? host.slice(4) : host;
  const isApexOrWww = bareHost.split('.').length === 2;

  const [ogImageStatus, soft404Status, robotsRes, sitemapRes, wwwRes, apexRes] = await Promise.all([
    ogImage ? quickStatus(ogImage) : Promise.resolve(null),
    quickStatus(`${origin}/__heizi-check-404__`),
    fetch(`${origin}/robots.txt`, { headers: { 'user-agent': USER_AGENT }, signal: AbortSignal.timeout(4500) }).catch(() => null),
    fetch(`${origin}/sitemap.xml`, { headers: { 'user-agent': USER_AGENT }, signal: AbortSignal.timeout(4500) }).catch(() => null),
    isApexOrWww
      ? fetch(`https://www.${bareHost}/`, { method: 'GET', redirect: 'manual', signal: AbortSignal.timeout(4500) }).catch(() => null)
      : Promise.resolve(null),
    isApexOrWww
      ? fetch(`https://${bareHost}/`, { method: 'GET', redirect: 'manual', signal: AbortSignal.timeout(4500) }).catch(() => null)
      : Promise.resolve(null),
  ]);

  let robotsBlocksAll = false;
  if (robotsRes?.ok) {
    const robotsTxt = (await readLimited(robotsRes, 32 * 1024)).text;
    robotsBlocksAll = /user-agent\s*:\s*\*[\s\S]{0,120}?disallow\s*:\s*\/\s*$/im.test(robotsTxt);
  } else if (robotsRes) {
    await robotsRes.body?.cancel().catch(() => undefined);
  }

  let sitemapValidXml = false;
  if (sitemapRes?.ok) {
    const smTxt = (await readLimited(sitemapRes, 64 * 1024)).text;
    sitemapValidXml = /<(urlset|sitemapindex)\b/i.test(smTxt);
  } else if (sitemapRes) {
    await sitemapRes.body?.cancel().catch(() => undefined);
  }

  const splitWwwApex = Boolean(wwwRes?.status === 200 && apexRes?.status === 200);
  await wwwRes?.body?.cancel().catch(() => undefined);
  await apexRes?.body?.cancel().catch(() => undefined);

  const description = metaVal('description');
  const viewport = metaVal('viewport');
  const robotsMeta = metaVal('robots');
  const ogTitle = metaVal('og:title');
  const twitterCard = metaVal('twitter:card');
  const xRobotsTag = primary.headers.get('x-robots-tag');

  const autoFlags: AutoFlag[] = [];
  const add = (severityHint: AutoFlag['severityHint'], hat: string, code: string, evidence: string) =>
    autoFlags.push({ severityHint, hat, code, evidence });

  if (primary.status >= 400) add('P0', '[挑剔客户]', 'HTTP_ERROR', `主 URL 返回 HTTP ${primary.status}`);
  if (ttfbMs > 1800) add('P1', '[挑剔客户]', 'SLOW_TTFB', `TTFB 耗时 ${ttfbMs}ms`);
  if ((xRobotsTag || '').toLowerCase().includes('noindex') || (robotsMeta || '').toLowerCase().includes('noindex')) {
    add('P0', '[敌对SEO]', 'NOINDEX_BLOCK', '页面设置 noindex 禁止搜索引擎收录');
  }
  if (robotsBlocksAll) add('P0', '[敌对SEO]', 'ROBOTS_DISALLOW_ALL', 'robots.txt 对全部爬虫写了 Disallow: /');
  if (!title || BOILERPLATE_TITLES.has(title.toLowerCase())) {
    add('P0', '[敌对SEO]', 'BAD_OR_MISSING_TITLE', `<title> 缺失或为默认模板标题: "${title || 'MISSING'}"`);
  }
  if (!description) add('P1', '[敌对SEO]', 'MISSING_META_DESC', '缺少 <meta name="description">');
  if (!canonicalRaw) add('P1', '[敌对SEO]', 'MISSING_CANONICAL', '缺少 <link rel="canonical">');
  if (h1List.length === 0) add('P1', '[敌对SEO]', 'MISSING_H1', '页面没有任何 <h1> 标签');
  if (!viewport) add('P0', '[挑剔客户]', 'MISSING_VIEWPORT', '缺少移动端 viewport 声明');
  else if (/user-scalable\s*=\s*no/i.test(viewport)) {
    add('P1', '[破坏测试]', 'VIEWPORT_NO_ZOOM', `viewport 锁死 user-scalable=no (${viewport})`);
  }
  if (splitWwwApex) add('P1', '[敌对SEO]', 'SPLIT_WWW_APEX', 'www 与裸域双双返回 200 裂脑');
  if (soft404Status === 200) add('P1', '[敌对SEO]', 'SOFT_404', '不存在路径返回 HTTP 200（Soft-404）');
  if (!sitemapValidXml) add('P1', '[敌对SEO]', 'MISSING_SITEMAP', `/sitemap.xml 状态=${sitemapRes?.status ?? 'err'}，非有效 XML`);
  if (!ogTitle || !ogImage) add('P1', '[刻薄营销]', 'INCOMPLETE_OG', `og:title=${Boolean(ogTitle)}, og:image=${Boolean(ogImage)}`);
  else if (ogImageStatus && ogImageStatus >= 400) add('P1', '[刻薄营销]', 'DEAD_OG_IMAGE', `og:image (${ogImage}) 返回 HTTP ${ogImageStatus}`);
  if (enWordCount < 50 && cjkCharCount < 100) add('P1', '[敌对SEO]', 'THIN_SSR', `首屏 SSR 文本仅 ${enWordCount} EN 词 / ${cjkCharCount} CJK 字`);
  if (aiSlopScore >= 30) add('P2', '[挑剔客户]', 'AI_SLOP', `AI 味黑话指数 ${aiSlopScore}/100 (命中: ${aiSlopMatches.join(', ')})`);
  if (externalScriptCount >= 25) add('P2', '[破坏测试]', 'SCRIPT_BLOAT', `首页挂载了 ${externalScriptCount} 个外链 <script>`);
  if (hasGoogleFonts) add('P2', '[挑剔客户]', 'GOOGLE_FONTS', '引用 Google Fonts CDN，国内打开首屏存在字体阻塞');
  if (!trustFound.has('privacy') && !trustFound.has('terms') && !trustFound.has('隐私') && !trustFound.has('条款')) {
    add('P1', '[信任怀疑]', 'MISSING_LEGAL', '首页未检测到隐私政策或服务条款链接');
  }
  if (imgMissingAltCount > 0) add('P2', '[挑剔客户]', 'IMG_MISSING_ALT', `${imgMissingAltCount}/${imgTags.length} 张图片缺 alt`);

  return {
    reachable: true,
    inputUrl: target.toString(),
    finalUrl,
    status: primary.status,
    ttfbMs,
    htmlBytes,
    cacheControl: primary.headers.get('cache-control'),
    xRobotsTag,
    hasHsts: Boolean(primary.headers.get('strict-transport-security')),
    title,
    titleLength: title ? title.length : 0,
    description,
    descriptionLength: description ? description.length : 0,
    canonical: canonicalRaw || null,
    viewport,
    robotsMeta,
    h1Count: h1List.length,
    h1Text: h1List[0] || null,
    hreflangCount,
    ogTitle,
    ogImage,
    ogImageStatus,
    twitterCard,
    enWordCount,
    cjkCharCount,
    externalScriptCount,
    hasGoogleFonts,
    hasPurpleBlueSlop,
    aiSlopMatches,
    aiSlopScore,
    imgCount: imgTags.length,
    imgMissingAltCount,
    trustRoutesFound: [...trustFound],
    robotsStatus: robotsRes?.status ?? null,
    robotsBlocksAll,
    sitemapStatus: sitemapRes?.status ?? null,
    sitemapValidXml,
    splitWwwApex,
    soft404: soft404Status === 200,
    autoFlags,
  };
}
