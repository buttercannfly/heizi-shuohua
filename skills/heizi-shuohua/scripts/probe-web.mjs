#!/usr/bin/env node
/**
 * 黑子说话 Web 黑盒探针 (probe-web.mjs)
 * 零依赖只读侦察脚本：检测重定向链、HTTP/TTFB、安全头、SEO 标签、
 * OG/社交卡片与图片存活、SSR 内容深度、AI 味黑话浓度、技术栈/外链字体阻塞、
 * 抽样断链、robots.txt 与 sitemap.xml。
 */

import { URL } from 'node:url';

const MAX_HTML_BYTES = 2 * 1024 * 1024;
const MAX_TEXT_BYTES = 512 * 1024;
const USER_AGENT =
  'Mozilla/5.0 (compatible; HeiziShuohuaProbe/1.0; +https://github.com/buttercannfly/heizi-shuohua)';

const MULTI_PART_TLDS = new Set([
  'co.uk', 'org.uk', 'ac.uk', 'gov.uk',
  'com.au', 'net.au', 'org.au',
  'co.jp', 'ne.jp', 'or.jp',
  'com.cn', 'net.cn', 'org.cn', 'gov.cn',
  'com.tw', 'org.tw', 'com.hk', 'co.kr', 'com.br', 'com.sg', 'co.in',
]);

const BOILERPLATE_TITLES = new Set([
  'vite app', 'vite + react', 'vite + react + ts', 'vite + vue',
  'react app', 'create next app', 'next.js app', 'document', 'untitled',
  'home', 'welcome', 'index', 'app', 'nuxt app', 'astro',
]);

const AI_SLOP_PHRASES = [
  // English AI / Vibe-Coding clichés
  'delve into', 'revolutionize', 'revolutionizing', 'game-changer', 'game changer',
  'seamless experience', 'seamlessly', 'unlock the power of', 'elevate your',
  'cutting-edge solution', 'cutting edge', 'empower your', 'empowering',
  "in today's fast-paced", 'streamline your workflow', 'next-generation platform',
  'next-gen', 'supercharge your', 'all-in-one platform', 'transform the way you',
  'leverage the power', 'harness the power', 'tailored to your needs',
  'crafted with precision', 'built for scale', 'reimagine', 'unleash your',
  // Chinese AI / Pitch-deck clichés
  '赋能', '一站式解决方案', '一站式平台', '颠覆性', '重塑未来', '重塑体验',
  '全链路', '降本增效', '智慧新体验', '智能生态', '闭环', '抓手', '矩阵',
  '革命性', '打造极致', '开启全新篇章', '释放潜能', '无缝衔接', '全方位护航',
];

const TRUST_KEYWORDS = [
  'privacy', 'terms', 'about', 'contact', 'pricing',
  'refund', 'faq', 'docs', 'blog', 'status', 'security',
  '隐私', '条款', '关于', '联系', '定价', '退款',
];

const SOCIAL_DOMAINS = [
  { key: 'x', match: ['x.com', 'twitter.com'] },
  { key: 'reddit', match: ['reddit.com'] },
  { key: 'youtube', match: ['youtube.com', 'youtu.be'] },
  { key: 'tiktok', match: ['tiktok.com', 'douyin.com'] },
  { key: 'instagram', match: ['instagram.com'] },
  { key: 'linkedin', match: ['linkedin.com'] },
  { key: 'github', match: ['github.com'] },
  { key: 'discord', match: ['discord.gg', 'discord.com'] },
  { key: 'producthunt', match: ['producthunt.com'] },
  { key: 'trustpilot', match: ['trustpilot.com'] },
  { key: 'xiaohongshu', match: ['xiaohongshu.com'] },
  { key: 'jike', match: ['okjike.com'] },
  { key: 'bilibili', match: ['bilibili.com'] },
];

const STATIC_EXT_RE =
  /\.(png|jpe?g|gif|webp|avif|svg|ico|css|js|mjs|woff2?|ttf|eot|pdf|zip|mp4|mp3|webm|json|xml)(\?.*)?$/i;

function printUsage() {
  console.error(
    'Usage: probe-web.mjs --url <url> [--json] [--timeout <ms>] [--max-links <n>]',
  );
}

function parseArgs(argv) {
  const opts = { url: '', json: false, timeout: 12000, maxLinks: 12 };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--url') opts.url = argv[++i] || '';
    else if (arg === '--json') opts.json = true;
    else if (arg === '--timeout') opts.timeout = Number(argv[++i]) || 12000;
    else if (arg === '--max-links') opts.maxLinks = Math.max(0, Number(argv[++i]) || 12);
    else if (arg === '-h' || arg === '--help') {
      printUsage();
      process.exit(0);
    }
  }
  return opts;
}

function normalizeInputUrl(raw) {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const withScheme = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : /^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?(?:\/|$)/i.test(trimmed)
      ? `http://${trimmed}`
      : `https://${trimmed}`;
  try {
    const parsed = new URL(withScheme);
    if (!parsed.hostname || !['http:', 'https:'].includes(parsed.protocol)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function isIpOrLocalhost(hostname) {
  if (hostname === 'localhost' || hostname.endsWith('.local')) return true;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(hostname)) return true;
  if (hostname.includes(':')) return true;
  return false;
}

function getApexCandidate(hostname) {
  const host = hostname.toLowerCase();
  if (isIpOrLocalhost(host)) return null;
  const labels = host.split('.').filter(Boolean);
  if (labels.length < 2) return null;

  const withoutWww = labels[0] === 'www' ? labels.slice(1) : labels;
  if (withoutWww.length < 2) return null;

  const lastTwo = withoutWww.slice(-2).join('.');
  const expectedApexLen = MULTI_PART_TLDS.has(lastTwo) ? 3 : 2;
  if (withoutWww.length !== expectedApexLen) {
    return null;
  }
  return withoutWww.join('.');
}

async function readLimitedText(response, maxBytes) {
  if (!response.body) return { text: '', bytes: 0, truncated: false };
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  let truncated = false;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (total + value.byteLength > maxBytes) {
        const remaining = maxBytes - total;
        if (remaining > 0) chunks.push(value.subarray(0, remaining));
        total = maxBytes;
        truncated = true;
        await reader.cancel().catch(() => {});
        break;
      }
      chunks.push(value);
      total += value.byteLength;
    }
  } catch {
    // Partial content preserved
  }

  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return {
    text: new TextDecoder('utf-8', { fatal: false }).decode(merged),
    bytes: total,
    truncated,
  };
}

async function traceRedirects(startUrl, timeoutMs, maxHops = 5) {
  const chain = [];
  let current = startUrl;
  let error = null;

  for (let hop = 0; hop <= maxHops; hop += 1) {
    try {
      const res = await fetch(current, {
        method: 'GET',
        redirect: 'manual',
        headers: { 'user-agent': USER_AGENT, accept: 'text/html,*/*;q=0.8' },
        signal: AbortSignal.timeout(timeoutMs),
      });
      await res.body?.cancel().catch(() => {});
      const location = res.headers.get('location');
      chain.push({ url: current, status: res.status, location: location || null });

      if (res.status >= 300 && res.status < 400 && location) {
        current = new URL(location, current).toString();
        continue;
      }
      break;
    } catch (err) {
      error = err?.message || String(err);
      break;
    }
  }

  return {
    startUrl,
    finalUrl: current,
    hops: Math.max(0, chain.length - 1),
    chain,
    error,
  };
}

async function probeEndpointStatus(url, timeoutMs, preferHead = true) {
  const tryMethod = async (method) => {
    const res = await fetch(url, {
      method,
      redirect: 'follow',
      headers: {
        'user-agent': USER_AGENT,
        ...(method === 'GET' ? { range: 'bytes=0-1024' } : {}),
      },
      signal: AbortSignal.timeout(timeoutMs),
    });
    await res.body?.cancel().catch(() => {});
    return {
      ok: res.ok,
      status: res.status,
      finalUrl: res.url,
      contentType: res.headers.get('content-type') || null,
    };
  };

  try {
    if (preferHead) {
      const headRes = await tryMethod('HEAD');
      if (headRes.status === 405 || headRes.status === 501) {
        return await tryMethod('GET');
      }
      return headRes;
    }
    return await tryMethod('GET');
  } catch (err) {
    return { ok: false, status: null, error: err?.message || String(err) };
  }
}

function decodeBasicEntities(str) {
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

function parseAttributes(tagStr) {
  const attrs = {};
  const re = /([a-zA-Z0-9_:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g;
  let match;
  while ((match = re.exec(tagStr)) !== null) {
    const key = match[1].toLowerCase();
    attrs[key] = decodeBasicEntities(match[2] ?? match[3] ?? match[4] ?? '');
  }
  return attrs;
}

function stripHtmlToText(html) {
  const cleaned = html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<[^>]+>/g, ' ');
  return decodeBasicEntities(cleaned);
}

function detectTechAndAiTells(html, bodyText, title, linkTags) {
  const tech = [];
  if (/__NEXT_DATA__|_next\/static/i.test(html)) tech.push('Next.js');
  if (/__nuxt/i.test(html)) tech.push('Nuxt');
  if (/data-astro-|astro-island/i.test(html)) tech.push('Astro');
  if (/\/assets\/index-[a-z0-9_-]+\.js/i.test(html) || /vite/i.test(html)) tech.push('Vite');
  if (/wp-content|wp-includes/i.test(html)) tech.push('WordPress');
  if (/cdn\.tailwindcss\.com/i.test(html)) tech.push('Tailwind Play CDN (生产禁区)');

  const scriptTags = [...html.matchAll(/<script\b([^>]*)>/gi)].map((m) => parseAttributes(m[1]));
  const externalScripts = scriptTags.filter((s) => Boolean(s.src)).length;
  const inlineScripts = scriptTags.filter((s) => !s.src && !/ld\+json/i.test(s.type || '')).length;

  const googleFontsLinks = linkTags
    .map((l) => l.href || '')
    .filter((h) => /fonts\.googleapis\.com|fonts\.gstatic\.com/i.test(h));
  const hasGoogleFonts = googleFontsLinks.length > 0 || /fonts\.googleapis\.com/i.test(html);

  const hasPurpleBlueGradientSlop =
    /from-(indigo|violet|purple)-(4|5|6)00[\s\S]{0,80}to-(blue|cyan|pink|indigo)-(4|5|6)00/i.test(html) ||
    /linear-gradient\([^)]*(#6366f1|#8b5cf6|#a855f7|rgb\(99,\s*102,\s*241\))/i.test(html);

  const hasPlaceholderText = /\b(lorem ipsum|acme corp|john doe|jane doe|example\.com)\b/i.test(bodyText);

  const lowerBody = bodyText.toLowerCase();
  const aiSlopMatches = AI_SLOP_PHRASES.filter((phrase) =>
    lowerBody.includes(phrase.toLowerCase()),
  );

  // Compute heuristic AI Slop concentration index (0..100)
  let aiSlopScore = 0;
  aiSlopScore += Math.min(55, aiSlopMatches.length * 11);
  if (hasPurpleBlueGradientSlop) aiSlopScore += 20;
  if (hasPlaceholderText) aiSlopScore += 15;
  if (title && BOILERPLATE_TITLES.has(title.toLowerCase())) aiSlopScore += 20;
  if (/cdn\.tailwindcss\.com/i.test(html)) aiSlopScore += 15;
  aiSlopScore = Math.min(100, aiSlopScore);

  return {
    techStack: tech,
    externalScriptCount: externalScripts,
    inlineScriptCount: inlineScripts,
    hasGoogleFonts,
    hasPurpleBlueGradientSlop,
    hasPlaceholderText,
    aiSlopMatches,
    aiSlopScore,
  };
}

function extractHtmlSurface(html, baseUrl) {
  const htmlTagMatch = html.match(/<html\b([^>]*)>/i);
  const htmlLang = htmlTagMatch ? parseAttributes(htmlTagMatch[1]).lang || null : null;

  const titleMatch = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? decodeBasicEntities(titleMatch[1].replace(/<[^>]+>/g, '')) : null;

  const metaTags = [...html.matchAll(/<meta\b([^>]*)>/gi)].map((m) => parseAttributes(m[1]));
  const findMeta = (nameOrProp) => {
    const target = nameOrProp.toLowerCase();
    const hit = metaTags.find(
      (m) => (m.name || '').toLowerCase() === target || (m.property || '').toLowerCase() === target,
    );
    return hit?.content ?? null;
  };

  const linkTags = [...html.matchAll(/<link\b([^>]*)>/gi)].map((m) => parseAttributes(m[1]));
  const canonicalTag = linkTags.find((l) =>
    (l.rel || '').toLowerCase().split(/\s+/).includes('canonical'),
  );
  const hreflangs = linkTags
    .filter((l) => (l.rel || '').toLowerCase().split(/\s+/).includes('alternate') && l.hreflang)
    .map((l) => ({ hreflang: l.hreflang, href: l.href || null }));
  const hasFaviconLink = linkTags.some((l) => {
    const rels = (l.rel || '').toLowerCase().split(/\s+/);
    return rels.includes('icon') || rels.includes('shortcut') || rels.includes('apple-touch-icon');
  });

  const h1List = [...html.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)]
    .map((m) => decodeBasicEntities(m[1].replace(/<[^>]+>/g, '')))
    .filter(Boolean);
  const h2List = [...html.matchAll(/<h2\b[^>]*>([\s\S]*?)<\/h2>/gi)]
    .map((m) => decodeBasicEntities(m[1].replace(/<[^>]+>/g, '')))
    .filter(Boolean);

  const jsonLdBlocks = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)].filter((m) =>
    /application\/ld\+json/i.test(parseAttributes(m[1]).type || ''),
  );
  const jsonLdTypes = [];
  const jsonLdErrors = [];
  for (const block of jsonLdBlocks) {
    try {
      const parsed = JSON.parse(block[2].trim());
      const items = Array.isArray(parsed) ? parsed : [parsed];
      for (const item of items) {
        if (item?.['@type']) jsonLdTypes.push(String(item['@type']));
        if (Array.isArray(item?.['@graph'])) {
          for (const g of item['@graph']) {
            if (g?.['@type']) jsonLdTypes.push(String(g['@type']));
          }
        }
      }
    } catch (err) {
      jsonLdErrors.push(err?.message || 'Invalid JSON-LD');
    }
  }

  const imgTags = [...html.matchAll(/<img\b([^>]*)>/gi)].map((m) => parseAttributes(m[1]));
  const missingAltCount = imgTags.filter((img) => img.alt === undefined || img.alt.trim() === '').length;
  const emptySrcCount = imgTags.filter((img) => !img.src || img.src.trim() === '').length;

  const anchorMatches = [...html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)];
  const trustFound = new Set();
  const socialFound = {};
  const internalCandidates = new Set();
  const baseOrigin = new URL(baseUrl).origin;

  for (const match of anchorMatches) {
    const attrs = parseAttributes(match[1]);
    const href = (attrs.href || '').trim();
    const anchorText = decodeBasicEntities(match[2].replace(/<[^>]+>/g, '')).toLowerCase();
    if (!href || href.startsWith('#') || /^(mailto:|tel:|javascript:)/i.test(href)) continue;

    const combined = `${href.toLowerCase()} ${anchorText}`;
    for (const kw of TRUST_KEYWORDS) {
      if (combined.includes(kw)) trustFound.add(kw);
    }

    let resolved;
    try {
      resolved = new URL(href, baseUrl);
    } catch {
      continue;
    }

    const hostLower = resolved.hostname.toLowerCase();
    for (const soc of SOCIAL_DOMAINS) {
      if (soc.match.some((d) => hostLower === d || hostLower.endsWith(`.${d}`))) {
        socialFound[soc.key] = socialFound[soc.key] || resolved.toString();
      }
    }

    if (
      resolved.origin === baseOrigin &&
      ['http:', 'https:'].includes(resolved.protocol) &&
      !STATIC_EXT_RE.test(resolved.pathname)
    ) {
      resolved.hash = '';
      if (resolved.toString() !== baseUrl) {
        internalCandidates.add(resolved.toString());
      }
    }
  }

  const bodyText = stripHtmlToText(html);
  const cjkChars = (bodyText.match(/[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/g) || []).length;
  const nonCjkWords = bodyText
    .replace(/[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;

  const currentYear = new Date().getFullYear();
  const copyrightYears = [...bodyText.matchAll(/(?:©|copyright)\s*(20\d{2})/gi)].map((m) => Number(m[1]));
  const staleCopyrightYears = [...new Set(copyrightYears.filter((y) => y < currentYear - 1))];
  const prevYearCopyright = copyrightYears.includes(currentYear - 1);

  const fingerprint = detectTechAndAiTells(html, bodyText, title, linkTags);

  let canonicalUrl = null;
  if (canonicalTag?.href) {
    try {
      canonicalUrl = new URL(canonicalTag.href, baseUrl).toString();
    } catch {
      canonicalUrl = canonicalTag.href;
    }
  }

  let ogImageUrl = null;
  const rawOgImage = findMeta('og:image');
  if (rawOgImage) {
    try {
      ogImageUrl = new URL(rawOgImage, baseUrl).toString();
    } catch {
      ogImageUrl = rawOgImage;
    }
  }

  return {
    seo: {
      htmlLang,
      viewport: findMeta('viewport'),
      robotsMeta: findMeta('robots'),
      title,
      titleLength: title ? title.length : 0,
      description: findMeta('description'),
      descriptionLength: findMeta('description') ? findMeta('description').length : 0,
      canonical: canonicalUrl,
      hreflangCount: hreflangs.length,
      hreflangs: hreflangs.slice(0, 12),
      h1Count: h1List.length,
      h1Texts: h1List.slice(0, 5),
      h2Count: h2List.length,
      h2Texts: h2List.slice(0, 8),
      jsonLdCount: jsonLdBlocks.length,
      jsonLdTypes: [...new Set(jsonLdTypes)],
      jsonLdErrors,
      hasFaviconLink,
    },
    social: {
      ogTitle: findMeta('og:title'),
      ogDescription: findMeta('og:description'),
      ogImage: ogImageUrl,
      ogUrl: findMeta('og:url'),
      twitterCard: findMeta('twitter:card'),
      twitterImage: findMeta('twitter:image'),
    },
    fingerprint,
    content: {
      enWordCount: nonCjkWords,
      cjkCharCount: cjkChars,
      imgCount: imgTags.length,
      imgMissingAltCount: missingAltCount,
      imgEmptySrcCount: emptySrcCount,
      staleCopyrightYears,
      prevYearCopyright,
      aiSlopMatches: fingerprint.aiSlopMatches,
      aiSlopScore: fingerprint.aiSlopScore,
      trustRoutesFound: [...trustFound].sort(),
      socialLinksFound: socialFound,
      internalLinkSampleCandidates: [...internalCandidates],
    },
  };
}

async function checkLinksBatch(urls, timeoutMs, concurrency = 4) {
  const results = [];
  for (let i = 0; i < urls.length; i += concurrency) {
    const batch = urls.slice(i, i + concurrency);
    const settled = await Promise.all(
      batch.map(async (url) => {
        const res = await probeEndpointStatus(url, timeoutMs, true);
        return { url, status: res.status, ok: res.ok, error: res.error || null };
      }),
    );
    results.push(...settled);
  }
  return results;
}

async function fetchCrawlInfra(origin, timeoutMs) {
  const robotsUrl = `${origin}/robots.txt`;
  let robots = { url: robotsUrl, status: null, blocksAll: false, sitemaps: [], error: null };

  try {
    const res = await fetch(robotsUrl, {
      redirect: 'follow',
      headers: { 'user-agent': USER_AGENT },
      signal: AbortSignal.timeout(timeoutMs),
    });
    const { text } = await readLimitedText(res, MAX_TEXT_BYTES);
    const lines = text.split(/\r?\n/);
    let inWildcardUa = false;
    let blocksAll = false;
    const sitemaps = [];

    for (const rawLine of lines) {
      const line = rawLine.replace(/#.*$/, '').trim();
      if (!line) continue;
      const uaMatch = line.match(/^user-agent\s*:\s*(.+)$/i);
      if (uaMatch) {
        inWildcardUa = uaMatch[1].trim() === '*';
        continue;
      }
      if (inWildcardUa && /^disallow\s*:\s*\/\s*$/i.test(line)) {
        blocksAll = true;
      }
      const smMatch = line.match(/^sitemap\s*:\s*(.+)$/i);
      if (smMatch) sitemaps.push(smMatch[1].trim());
    }

    robots = { url: robotsUrl, status: res.status, blocksAll, sitemaps, error: null };
  } catch (err) {
    robots.error = err?.message || String(err);
  }

  const sitemapUrl = robots.sitemaps[0] || `${origin}/sitemap.xml`;
  let sitemap = { url: sitemapUrl, status: null, validXml: false, locCount: 0, error: null };

  try {
    const res = await fetch(sitemapUrl, {
      redirect: 'follow',
      headers: { 'user-agent': USER_AGENT },
      signal: AbortSignal.timeout(timeoutMs),
    });
    const { text } = await readLimitedText(res, MAX_TEXT_BYTES);
    const validXml = /<(urlset|sitemapindex)\b/i.test(text);
    const locCount = (text.match(/<loc>/gi) || []).length;
    sitemap = { url: sitemapUrl, status: res.status, validXml, locCount, error: null };
  } catch (err) {
    sitemap.error = err?.message || String(err);
  }

  return { robots, sitemap };
}

function buildAutoFlags(report) {
  const flags = [];
  const add = (severityHint, hat, code, evidence) => {
    flags.push({ severityHint, hat, code, evidence });
  };

  const { primary, redirects, seo, social, content, crawl, internalLinkChecks, soft404, fingerprint } = report;
  const isLocal = isIpOrLocalhost(new URL(primary.finalUrl).hostname);

  if (primary.status >= 400 || !primary.status) {
    add('P0', '[挑剔客户]', 'HTTP_PRIMARY_ERROR', `主 URL 返回 HTTP ${primary.status}`);
  }
  if (primary.ttfbMs > 1800) {
    add('P1', '[挑剔客户]', 'SLOW_TTFB', `TTFB 耗时 ${primary.ttfbMs}ms (>1800ms)`);
  }
  if ((primary.xRobotsTag || '').toLowerCase().includes('noindex')) {
    add('P0', '[敌对SEO]', 'X_ROBOTS_NOINDEX', `X-Robots-Tag 响应头为 "${primary.xRobotsTag}"`);
  }
  if ((seo.robotsMeta || '').toLowerCase().includes('noindex')) {
    add('P0', '[敌对SEO]', 'META_ROBOTS_NOINDEX', `<meta name="robots" content="${seo.robotsMeta}">`);
  }
  if (crawl.robots.blocksAll) {
    add('P0', '[敌对SEO]', 'ROBOTS_DISALLOW_ALL', 'robots.txt 对 User-agent: * 写死了 Disallow: /');
  }
  if (!isLocal && redirects.httpToHttps && !redirects.httpToHttps.error) {
    const chain = redirects.httpToHttps.chain;
    if (chain[0]?.status === 200) {
      add('P1', '[敌对SEO]', 'HTTP_NO_HTTPS_REDIRECT', `${redirects.httpToHttps.startUrl} 未跳转 HTTPS 直接返回 200`);
    } else if (redirects.httpToHttps.hops > 1) {
      add('P2', '[敌对SEO]', 'MULTI_HOP_HTTP_REDIRECT', `HTTP->HTTPS 跳转经历 ${redirects.httpToHttps.hops} 跳`);
    }
  }
  if (redirects.splitWwwApex) {
    add('P1', '[敌对SEO]', 'SPLIT_WWW_APEX_200', 'www 与裸域同时返回 HTTP 200，未做规范化合并跳转');
  }
  if (soft404?.isSoft404) {
    add('P1', '[敌对SEO]', 'SOFT_404', `不存在路径 ${soft404.url} 返回 HTTP 200（Soft-404）`);
  }

  if (!seo.title) {
    add('P0', '[敌对SEO]', 'MISSING_TITLE', '页面缺少 <title> 标签');
  } else if (BOILERPLATE_TITLES.has(seo.title.toLowerCase())) {
    add('P0', '[敌对SEO]', 'BOILERPLATE_TITLE', `还留着脚手架默认标题: "${seo.title}"`);
  } else if (seo.titleLength < 10 || seo.titleLength > 70) {
    add('P2', '[敌对SEO]', 'TITLE_LENGTH', `<title> 长度 ${seo.titleLength} 字符 ("${seo.title}")`);
  }

  if (!seo.description) {
    add('P1', '[敌对SEO]', 'MISSING_META_DESCRIPTION', '缺少 <meta name="description">');
  } else if (seo.descriptionLength < 40 || seo.descriptionLength > 170) {
    add('P2', '[敌对SEO]', 'META_DESCRIPTION_LENGTH', `Meta description 长度为 ${seo.descriptionLength} 字符`);
  }

  if (!seo.canonical && !isLocal) {
    add('P1', '[敌对SEO]', 'MISSING_CANONICAL', '缺少 <link rel="canonical"> 标签');
  }
  if (seo.h1Count === 0) {
    add('P1', '[敌对SEO]', 'MISSING_H1', '页面没有任何 <h1> 标签');
  } else if (seo.h1Count > 1) {
    add('P2', '[敌对SEO]', 'MULTIPLE_H1', `页面存在 ${seo.h1Count} 个 <h1> 标签`);
  }
  if (!seo.viewport) {
    add('P0', '[挑剔客户]', 'MISSING_VIEWPORT', '缺少移动端 <meta name="viewport"> 声明');
  }
  if (!crawl.sitemap.validXml || (crawl.sitemap.status && crawl.sitemap.status >= 400)) {
    add('P1', '[敌对SEO]', 'SITEMAP_BROKEN_OR_MISSING', `Sitemap ${crawl.sitemap.url} status=${crawl.sitemap.status}, validXml=${crawl.sitemap.validXml}`);
  }

  if (!social.ogTitle || !social.ogImage) {
    add('P1', '[刻薄营销]', 'INCOMPLETE_OG_CARD', `og:title=${Boolean(social.ogTitle)}, og:image=${Boolean(social.ogImage)}`);
  } else if (social.ogImageProbe && !social.ogImageProbe.ok) {
    add('P1', '[刻薄营销]', 'DEAD_OG_IMAGE', `og:image (${social.ogImage}) 探测失败 status=${social.ogImageProbe.status}`);
  }
  if (!social.twitterCard) {
    add('P2', '[刻薄营销]', 'MISSING_TWITTER_CARD', '缺少 twitter:card 标签');
  }

  if (content.enWordCount < 50 && content.cjkCharCount < 100) {
    add('P1', '[敌对SEO]', 'THIN_OR_EMPTY_SSR_HTML', `首屏 SSR HTML 仅有 ${content.enWordCount} 英文词 / ${content.cjkCharCount} 中文字符`);
  }
  if (content.imgMissingAltCount > 0) {
    add('P2', '[挑剔客户]', 'IMAGES_MISSING_ALT', `${content.imgMissingAltCount}/${content.imgCount} 张 <img> 缺少 alt 属性`);
  }
  if (content.staleCopyrightYears.length > 0) {
    add('P2', '[信任怀疑]', 'STALE_COPYRIGHT_YEAR', `页面版权年份过期: ${content.staleCopyrightYears.join(', ')}`);
  }
  if (fingerprint.aiSlopScore >= 35 || content.aiSlopMatches.length >= 2) {
    add('P2', '[挑剔客户]', 'AI_SLOP_SIGNAL', `AI 模板味指数 ${fingerprint.aiSlopScore}/100，命中词: ${content.aiSlopMatches.join(', ') || '样式/占位符特征'}`);
  }
  if (fingerprint.hasGoogleFonts) {
    add('P2', '[挑剔客户]', 'EXTERNAL_GOOGLE_FONTS', '引用 fonts.googleapis.com / gstatic，国内直连首屏存在字体阻塞风险');
  }
  if (fingerprint.techStack.includes('Tailwind Play CDN (生产禁区)')) {
    add('P1', '[破坏测试]', 'TAILWIND_PLAY_CDN', 'HTML 直接加载 cdn.tailwindcss.com 运行时脚本，未经过构建编译');
  }
  if (!content.trustRoutesFound.includes('privacy') && !content.trustRoutesFound.includes('terms') && !content.trustRoutesFound.includes('隐私') && !content.trustRoutesFound.includes('条款')) {
    add('P1', '[信任怀疑]', 'MISSING_LEGAL_LINKS', '首页未发现隐私政策或服务条款链接');
  }

  const brokenLinks = (internalLinkChecks || []).filter((l) => !l.ok);
  if (brokenLinks.length > 0) {
    add('P1', '[破坏测试]', 'BROKEN_INTERNAL_LINKS', `${brokenLinks.length} 条抽样内链失败: ${brokenLinks.map((b) => `${b.url} (${b.status || b.error})`).join('; ')}`);
  }

  if (!isLocal && !primary.securityHeaders['strict-transport-security']) {
    add('P3', '[信任怀疑]', 'MISSING_HSTS', '未配置 Strict-Transport-Security 响应头');
  }

  return flags;
}

function formatMarkdownSummary(report) {
  if (!report.reachable) {
    return `# 黑子说话 Web 探针失败\n- **Target**: ${report.inputUrl}\n- **Error**: ${report.error}\n`;
  }
  const { primary, seo, social, content, crawl, redirects, autoFlags, fingerprint } = report;
  const lines = [
    `# 黑子说话 Web 探针: ${primary.finalUrl}`,
    `- **HTTP**: \`${primary.status}\` | **TTFB**: \`${primary.ttfbMs}ms\` | **Total**: \`${primary.totalMs}ms\` | **HTML**: \`${primary.htmlBytes} bytes\``,
    `- **Title (${seo.titleLength})**: ${seo.title || '_MISSING_'}`,
    `- **Description (${seo.descriptionLength})**: ${seo.description || '_MISSING_'}`,
    `- **Canonical**: ${seo.canonical || '_MISSING_'} | **H1 (${seo.h1Count})**: ${seo.h1Texts[0] || '_MISSING_'}`,
    `- **SSR 内容**: ${content.enWordCount} EN 词 / ${content.cjkCharCount} 中文字符 | **AI 味指数**: ${fingerprint.aiSlopScore}/100`,
    `- **技术指纹**: ${fingerprint.techStack.join(', ') || 'Unknown/Plain'} | GoogleFonts=${fingerprint.hasGoogleFonts}`,
    `- **OG 卡片**: title=${Boolean(social.ogTitle)}, image=${social.ogImage || '_MISSING_'}${social.ogImageProbe ? ` (HTTP ${social.ogImageProbe.status})` : ''}, twitter:card=${social.twitterCard || '_MISSING_'}`,
    `- **爬虫基建**: robots=${crawl.robots.status} (blocksAll=${crawl.robots.blocksAll}), sitemap=${crawl.sitemap.status} (validXml=${crawl.sitemap.validXml}, locs=${crawl.sitemap.locCount})`,
    `- **重定向与404**: HTTP->HTTPS hops=${redirects.httpToHttps?.hops ?? 'n/a'}, splitWwwApex=${redirects.splitWwwApex}, soft404=${report.soft404?.isSoft404}`,
    '',
    `## 自动侦察标记 (${autoFlags.length})`,
  ];
  for (const flag of autoFlags) {
    lines.push(`- **[${flag.severityHint}] ${flag.hat} \`${flag.code}\`**: ${flag.evidence}`);
  }
  return lines.join('\n');
}

async function runProbe(opts) {
  const target = normalizeInputUrl(opts.url);
  if (!target) {
    printUsage();
    process.exit(2);
  }

  const startMs = performance.now();
  let primaryRes;
  let ttfbMs = 0;

  try {
    primaryRes = await fetch(target.toString(), {
      method: 'GET',
      redirect: 'follow',
      headers: { 'user-agent': USER_AGENT, accept: 'text/html,application/xhtml+xml,*/*;q=0.9' },
      signal: AbortSignal.timeout(opts.timeout),
    });
    ttfbMs = Math.round(performance.now() - startMs);
  } catch (err) {
    const failReport = {
      mode: 'web',
      reachable: false,
      inputUrl: target.toString(),
      error: err?.message || String(err),
      autoFlags: [{ severityHint: 'P0', hat: '[挑剔客户]', code: 'SITE_UNREACHABLE', evidence: err?.message || String(err) }],
    };
    console.log(opts.json ? JSON.stringify(failReport, null, 2) : formatMarkdownSummary(failReport));
    process.exit(1);
  }

  const { text: html, bytes: htmlBytes, truncated } = await readLimitedText(primaryRes, MAX_HTML_BYTES);
  const totalMs = Math.round(performance.now() - startMs);
  const finalUrlObj = new URL(primaryRes.url || target.toString());

  const isLocal = isIpOrLocalhost(finalUrlObj.hostname);
  const httpProbeUrl = `http://${target.host}${target.pathname}${target.search}`;
  const apex = getApexCandidate(finalUrlObj.hostname);

  const [httpToHttps, wwwTrace, apexTrace, soft404Probe, crawl] = await Promise.all([
    isLocal ? Promise.resolve(null) : traceRedirects(httpProbeUrl, opts.timeout),
    apex ? traceRedirects(`https://www.${apex}/`, opts.timeout) : Promise.resolve(null),
    apex ? traceRedirects(`https://${apex}/`, opts.timeout) : Promise.resolve(null),
    probeEndpointStatus(`${finalUrlObj.origin}/__heizi-nonexistent-check-404__`, opts.timeout, false),
    fetchCrawlInfra(finalUrlObj.origin, opts.timeout),
  ]);

  const splitWwwApex = Boolean(
    wwwTrace &&
      apexTrace &&
      !wwwTrace.error &&
      !apexTrace.error &&
      wwwTrace.chain[0]?.status === 200 &&
      apexTrace.chain[0]?.status === 200 &&
      wwwTrace.finalUrl !== apexTrace.finalUrl,
  );

  const surface = extractHtmlSurface(html, finalUrlObj.toString());
  const sampleLinks = surface.content.internalLinkSampleCandidates.slice(0, opts.maxLinks);

  const [ogImageProbe, faviconProbe, internalLinkChecks] = await Promise.all([
    surface.social.ogImage ? probeEndpointStatus(surface.social.ogImage, opts.timeout, true) : Promise.resolve(null),
    !surface.seo.hasFaviconLink ? probeEndpointStatus(`${finalUrlObj.origin}/favicon.ico`, opts.timeout, true) : Promise.resolve(null),
    sampleLinks.length > 0 ? checkLinksBatch(sampleLinks, opts.timeout, 4) : Promise.resolve([]),
  ]);

  if (ogImageProbe) surface.social.ogImageProbe = ogImageProbe;
  if (faviconProbe) surface.seo.faviconFallbackProbe = faviconProbe;

  const report = {
    mode: 'web',
    reachable: true,
    probedAt: new Date().toISOString(),
    inputUrl: target.toString(),
    primary: {
      status: primaryRes.status,
      finalUrl: finalUrlObj.toString(),
      ttfbMs,
      totalMs,
      htmlBytes,
      htmlTruncated: truncated,
      contentType: primaryRes.headers.get('content-type') || null,
      contentEncoding: primaryRes.headers.get('content-encoding') || null,
      cacheControl: primaryRes.headers.get('cache-control') || null,
      xRobotsTag: primaryRes.headers.get('x-robots-tag') || null,
      server: primaryRes.headers.get('server') || null,
      securityHeaders: {
        'strict-transport-security': Boolean(primaryRes.headers.get('strict-transport-security')),
        'content-security-policy': Boolean(primaryRes.headers.get('content-security-policy')),
        'x-content-type-options': Boolean(primaryRes.headers.get('x-content-type-options')),
        'x-frame-options': Boolean(primaryRes.headers.get('x-frame-options')),
      },
    },
    redirects: {
      httpToHttps,
      wwwTrace,
      apexTrace,
      splitWwwApex,
    },
    soft404: {
      url: `${finalUrlObj.origin}/__heizi-nonexistent-check-404__`,
      status: soft404Probe.status,
      isSoft404: soft404Probe.status === 200,
    },
    seo: surface.seo,
    social: surface.social,
    fingerprint: surface.fingerprint,
    content: {
      ...surface.content,
      internalLinkSampleCandidatesCount: surface.content.internalLinkSampleCandidates.length,
    },
    internalLinkChecks,
    crawl,
  };
  delete report.content.internalLinkSampleCandidates;

  report.autoFlags = buildAutoFlags(report);
  console.log(opts.json ? JSON.stringify(report, null, 2) : formatMarkdownSummary(report));
}

const opts = parseArgs(process.argv.slice(2));
runProbe(opts);
