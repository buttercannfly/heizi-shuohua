/**
 * Cloudflare Browser Rendering 真机浏览器审计模块：
 * - 启动云端无头 Chromium，抓取桌面端 (1440x900) 与移动端 (390x844) 双截图（JPEG）；
 * - 监听 Console 报错、未捕获异常、>=400 失败请求；
 * - 注入只读 DOM 巡检采集真实可见文本、横向溢出像素、死图数、<44px 小按钮数；
 * - 严格 try/finally 关闭浏览器实例，遇到 Free Plan 配额限制或反爬盾时优雅降级不崩主请求。
 */

import puppeteer from '@cloudflare/puppeteer';

export interface CloudBrowserTelemetry {
  finalUrl: string;
  pageTitle: string;
  desktopHorizontalOverflowPx: number;
  mobileHorizontalOverflowPx: number;
  visibleWordCount: number;
  h1Text: string | null;
  brokenImgs: string[];
  desktopTinyTargetsCount: number;
  mobileTinyTargetsCount: number;
  unlabelledInteractiveCount: number;
  consoleErrors: string[];
  failedRequests: string[];
  hasLoginWallOrChallenge: boolean;
  bodyTextSample: string;
}

export interface CloudBrowserAuditResult {
  ok: boolean;
  desktopScreenshot?: Uint8Array;
  mobileScreenshot?: Uint8Array;
  telemetry?: CloudBrowserTelemetry;
  error?: string;
}

interface DomMetricsResult {
  finalUrl: string;
  pageTitle: string;
  horizontalOverflowPx: number;
  visibleWordCount: number;
  h1Text: string | null;
  brokenImgs: string[];
  tinyTargetsCount: number;
  unlabelledInteractiveCount: number;
  hasLoginWallOrChallenge: boolean;
  bodyTextSample: string;
}

const DOM_METRICS_IIFE = `(() => {
  const doc = document.documentElement;
  const bodyText = (document.body?.innerText || '').trim();
  const imgs = Array.from(document.querySelectorAll('img'));
  const brokenImgs = imgs
    .filter((i) => i.complete && i.naturalWidth === 0)
    .map((i) => i.getAttribute('src') || '(no src)')
    .slice(0, 8);

  const interactive = Array.from(
    document.querySelectorAll('a, button, input, select, textarea, [role="button"]'),
  );
  let tinyTargetsCount = 0;
  let unlabelledInteractiveCount = 0;

  for (const el of interactive) {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    if (r.width === 0 || r.height === 0 || s.visibility === 'hidden' || s.display === 'none') continue;
    if (r.width < 44 || r.height < 44) tinyTargetsCount += 1;
    const label = (
      el.innerText ||
      el.getAttribute('aria-label') ||
      el.getAttribute('title') ||
      el.getAttribute('placeholder') ||
      ''
    ).trim();
    if (!label && el.tagName !== 'INPUT') unlabelledInteractiveCount += 1;
  }

  const h1 = document.querySelector('h1');
  const lowerText = bodyText.toLowerCase();
  const hasLoginWallOrChallenge =
    /just a moment|checking your browser|verify you are human|cf-turnstile/i.test(
      document.title + ' ' + lowerText.slice(0, 800),
    );

  return {
    finalUrl: location.href,
    pageTitle: document.title,
    horizontalOverflowPx: Math.max(0, doc.scrollWidth - window.innerWidth),
    visibleWordCount: bodyText.split(/\\s+/).filter(Boolean).length,
    h1Text: h1 ? h1.innerText.trim().slice(0, 120) : null,
    brokenImgs,
    tinyTargetsCount,
    unlabelledInteractiveCount,
    hasLoginWallOrChallenge,
    bodyTextSample: bodyText.slice(0, 2200),
  };
})()`;

async function runDomMetrics(page: {
  evaluate: (fn: string) => Promise<unknown>;
}): Promise<DomMetricsResult> {
  return (await page.evaluate(DOM_METRICS_IIFE)) as DomMetricsResult;
}

export async function runCloudBrowserAudit(
  browserBinding: BrowserRun,
  targetUrl: string,
): Promise<CloudBrowserAuditResult> {
  let browser: Awaited<ReturnType<typeof puppeteer.launch>> | null = null;

  try {
    browser = await puppeteer.launch(browserBinding);
    const page = await browser.newPage();

    const consoleErrors: string[] = [];
    const failedRequests: string[] = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        if (consoleErrors.length < 10) consoleErrors.push(msg.text().slice(0, 200));
      }
    });
    page.on('pageerror', (err) => {
      if (consoleErrors.length < 10) {
        const msg = err instanceof Error ? err.message : String(err);
        consoleErrors.push(`pageerror: ${msg.slice(0, 200)}`);
      }
    });
    page.on('response', (res) => {
      if (res.status() >= 400 && failedRequests.length < 10) {
        failedRequests.push(`${res.status()} ${res.url().slice(0, 140)}`);
      }
    });

    await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
    await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 12000 });
    await new Promise((resolve) => setTimeout(resolve, 1200));

    const desktopBuf = await page.screenshot({ type: 'jpeg', quality: 82, fullPage: false });
    const desktopMetrics = await runDomMetrics(page);

    await page.setViewport({
      width: 390,
      height: 844,
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
    });
    await new Promise((resolve) => setTimeout(resolve, 700));

    const mobileBuf = await page.screenshot({ type: 'jpeg', quality: 82, fullPage: false });
    const mobileMetrics = await runDomMetrics(page);

    return {
      ok: true,
      desktopScreenshot: new Uint8Array(desktopBuf),
      mobileScreenshot: new Uint8Array(mobileBuf),
      telemetry: {
        finalUrl: desktopMetrics.finalUrl,
        pageTitle: desktopMetrics.pageTitle,
        desktopHorizontalOverflowPx: desktopMetrics.horizontalOverflowPx,
        mobileHorizontalOverflowPx: mobileMetrics.horizontalOverflowPx,
        visibleWordCount: desktopMetrics.visibleWordCount,
        h1Text: desktopMetrics.h1Text,
        brokenImgs: desktopMetrics.brokenImgs,
        desktopTinyTargetsCount: desktopMetrics.tinyTargetsCount,
        mobileTinyTargetsCount: mobileMetrics.tinyTargetsCount,
        unlabelledInteractiveCount: desktopMetrics.unlabelledInteractiveCount,
        consoleErrors,
        failedRequests,
        hasLoginWallOrChallenge: desktopMetrics.hasLoginWallOrChallenge,
        bodyTextSample: desktopMetrics.bodyTextSample,
      },
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { ok: false, error: message };
  } finally {
    if (browser) {
      await browser.close().catch(() => undefined);
    }
  }
}
