/**
 * 云端黑子裁判大模型合成器：
 * - 支持可选外部 OpenAI-compatible Secret (LLM_API_KEY + LLM_BASE_URL + LLM_MODEL)；
 * - 默认开箱直连 Cloudflare Workers AI (env.AI.run)，零额外密钥即可运行；
 * - 若 AI 输出异常 JSON，100% 自动降级由实测探针与真机指标合成真实铁证版 VerdictReport。
 */

import { validateCreatePayload, type FindingItem, type NormalizedVerdict, stampForScore } from '../schema';
import type { Lang } from '../i18n';
import type { CloudBrowserAuditResult } from './browser-audit';
import type { EdgeWebProbeResult } from './web-probe';

const ZH_SYSTEM_PROMPT = `你是「黑子说话」首席审判长：冷酷、不带脏字、绝不说“总体来说不错/瑕不掩瑜/建议您可以”等任何舔狗鸡汤词，也绝对不给修复建议！
你只能根据用户提供的【实测网页探针 JSON】与【云端真机浏览器遥测 JSON】，输出一份严格符合 Schema 的 JSON，严禁编造任何输入数据中不存在的数字、报错或竞品 URL。

评分标尺：0-10 分（7 分算勉强能用，8-9 分极其罕见，10 分不存在）。
严重度分级：P0（当场劝退：挂掉/noindex/白屏/缺title/缺viewport）、P1（边骂边用：慢/缺description/缺OG/无隐私条款/Console报错/移动端横滑爆框）、P2（越看越廉价：AI味词/超多外链脚本/大量小按钮/缺alt）、P3（鸡蛋里挑骨头：缺HSTS等）。
截图索引：若有真机截图，第一条视觉或首屏缺陷写 "screenshotIndex": 0（桌面首屏），移动端缺陷写 "screenshotIndex": 1（手机端），没有截图则设为 null。

请严格只输出纯 JSON 对象（不要 markdown 代码块包裹，不要额外文字，且禁止原样抄写字段说明文字），结构如下：
{
  "version": 1,
  "mode": "web",
  "target": "<填写实测 finalUrl>",
  "targetLabel": "<填写网站品牌或域名>",
  "overallScore": 4.2,
  "survivalTime": "<填写冷访客撑了几秒及直接劝退原因>",
  "aiSlopIndex": 45,
  "oneLineVerdict": "<用30到60个汉字直接狠狠判它一句死刑，不要加前缀标签>",
  "dimensions": [
    { "hat": "[挑剔客户]", "name": "首屏与主流程", "score": 4, "comment": "<狠评一句>" },
    { "hat": "[敌对SEO]", "name": "搜索与抓取基建", "score": 5, "comment": "<狠评一句>" },
    { "hat": "[刻薄营销]", "name": "分享卡片与转化", "score": 4, "comment": "<狠评一句>" },
    { "hat": "[信任怀疑]", "name": "合规与透明度", "score": 4, "comment": "<狠评一句>" },
    { "hat": "[破坏测试]", "name": "真机与Console健康度", "score": 4, "comment": "<狠评一句>" }
  ],
  "findings": [
    {
      "id": "P0-1",
      "severity": "P0",
      "hat": "[挑剔客户]",
      "scope": "桌面 / 移动 / 全网",
      "title": "<具体辛辣标题>",
      "roast": "<不带脏字的铁证阴阳怪气毒舌原话，严禁给建议>",
      "proof": "<严格照抄输入里的实测数字、报错或 HTML 原文>",
      "screenshotIndex": 0
    }
  ],
  "competitors": [],
  "appeals": [],
  "probeSummary": { "metrics": [{ "label": "指标", "value": "实测值" }] },
  "limitations": ["云端纯游客无状态浏览，未做登录态操作及外部实时搜索引擎检索；若想喷本地源码/PR、测二审对线或深度竞品对比，请安装开源 Skill。"]
}`;

const EN_SYSTEM_PROMPT = `You are the Chief Critic of Heizi Shuohua: ice-cold, profanity-free, allergic to empty flattery ("overall solid", "great foundation", "you could consider"), and strictly forbidden from offering polite fix suggestions.
Using ONLY the provided [Web Probe JSON] and [Cloud Chromium Telemetry JSON], output a strictly valid JSON report matching the Schema below. NEVER fabricate metrics, errors, or competitor URLs not present in the input.

Scoring rubric: 0-10 (6.0+ barely passes, 8+ practically unheard of, 10 doesn't exist).
Severity: P0 (instant bounce: HTTP down / noindex / blank SSR / missing title or viewport), P1 (painful friction: slow TTFB / missing meta description or OG / missing legal links / Console errors / 390px horizontal overflow), P2 (cheap slop: AI buzzwords / bloated scripts / <44px tap targets / missing alt), P3 (nitpicks: missing HSTS etc.).
screenshotIndex: 0 for desktop Hero/above-the-fold issues when desktop screenshot exists, 1 for 390x844 mobile layout issues when mobile screenshot exists, else null.

Output PURE JSON ONLY (no markdown fences, no commentary outside JSON):
{
  "version": 1,
  "mode": "web",
  "target": "<finalUrl from probe>",
  "targetLabel": "<brand or hostname>",
  "overallScore": 4.8,
  "survivalTime": "<how many seconds a cold visitor lasts and why>",
  "aiSlopIndex": 25,
  "oneLineVerdict": "<one cutting 18-35 word sentence verdict with zero fluff>",
  "dimensions": [
    { "hat": "[Picky Customer]", "name": "First Fold & Mobile UX", "score": 5, "comment": "<sharp one-liner>" },
    { "hat": "[Hostile SEO]", "name": "Crawl & Metadata", "score": 5, "comment": "<sharp one-liner>" },
    { "hat": "[Brutal Growth]", "name": "Social Cards & Trust", "score": 5, "comment": "<sharp one-liner>" },
    { "hat": "[Trust Skeptic]", "name": "Security & Privacy", "score": 5, "comment": "<sharp one-liner>" },
    { "hat": "[Chaos Tester]", "name": "Runtime Console & Speed", "score": 5, "comment": "<sharp one-liner>" }
  ],
  "findings": [
    {
      "id": "P1-1",
      "severity": "P1",
      "hat": "[Picky Customer]",
      "scope": "Desktop / Mobile / Edge",
      "title": "<specific blunt finding title>",
      "roast": "<deadpan evidence-backed critique without fix advice>",
      "proof": "<verbatim numbers, error text, or HTML snippet from input>",
      "screenshotIndex": 0
    }
  ],
  "competitors": [],
  "appeals": [],
  "probeSummary": { "metrics": [{ "label": "Metric", "value": "Observed" }] },
  "limitations": ["Cloud guest-only read-only audit; install npx skills add buttercannfly/heizi-shuohua for repo/code/diff audits and Appeals Court."]
}`;

function extractJsonObject(rawText: string): unknown {
  const cleaned = rawText
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```\s*$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const first = cleaned.indexOf('{');
    const last = cleaned.lastIndexOf('}');
    if (first >= 0 && last > first) {
      return JSON.parse(cleaned.slice(first, last + 1));
    }
    throw new Error('Model output did not contain valid JSON');
  }
}

function buildDeterministicFallback(
  probe: EdgeWebProbeResult,
  browser: CloudBrowserAuditResult,
  lang: Lang = 'zh',
): NormalizedVerdict {
  const findings: FindingItem[] = [];
  const t = browser.telemetry;
  const isEn = lang === 'en';

  if (t?.consoleErrors?.length) {
    findings.push({
      id: 'P1-CONSOLE',
      severity: 'P1',
      hat: isEn ? '[Chaos Tester]' : '[破坏测试]',
      scope: isEn ? 'Desktop Chrome' : '桌面真机',
      title: isEn
        ? `Cold guest load immediately logs ${t.consoleErrors.length} Console error(s) before any interaction`
        : `冷启动页面还没点什么，Console 先吐出 ${t.consoleErrors.length} 条报错`,
      roast: isEn
        ? 'A first-time visitor opens the URL and the browser console already bleeds red errors before clicking a single button.'
        : '游客刚把网址打开，浏览器控制台就已经红了一片，连起码的异常兜底都没做好就敢往公网放。',
      proof: `Console errors: ${t.consoleErrors.slice(0, 3).join(' | ')}`,
      screenshotIndex: browser.desktopScreenshot ? 0 : null,
    });
  }

  if (t && t.mobileHorizontalOverflowPx > 0) {
    findings.push({
      id: 'P0-MOBILE',
      severity: 'P0',
      hat: isEn ? '[Picky Customer]' : '[挑剔客户]',
      scope: isEn ? 'Mobile 390px' : '移动 390px',
      title: isEn
        ? `390px mobile viewport overflows horizontally by ${t.mobileHorizontalOverflowPx}px`
        : `390px 手机端横向撑爆 ${t.mobileHorizontalOverflowPx}px`,
      roast: isEn
        ? 'Elements spill past the right edge of a standard phone screen, forcing sideways scrolling right out of the gate.'
        : '写前端的时候是不是根本没在手机上打开看一眼？内容直接溢出屏幕右边，逼着用户左右横滑着点按钮。',
      proof: `390x844 scrollWidth - innerWidth = ${t.mobileHorizontalOverflowPx}px; tinyTargets=${t.mobileTinyTargetsCount}`,
      screenshotIndex: browser.mobileScreenshot ? 1 : null,
    });
  }

  for (let i = 0; i < Math.min(8, probe.autoFlags.length); i += 1) {
    const f = probe.autoFlags[i];
    findings.push({
      id: `${f.severityHint}-${i + 1}`,
      severity: f.severityHint,
      hat: f.hat,
      scope: isEn ? 'Edge Probe' : '全网探针',
      title: f.code,
      roast: isEn
        ? `Observed live failure on public probe: ${f.evidence}. Shipping basic hygiene broken makes every marketing claim look hollow.`
        : `实测探针直接抓包现场：${f.evidence}——基本功都没过关就急着上线丢人。`,
      proof: f.evidence,
      screenshotIndex: i === 0 && browser.desktopScreenshot ? 0 : null,
    });
  }

  if (findings.length === 0) {
    findings.push({
      id: 'P3-1',
      severity: 'P3',
      hat: isEn ? '[Picky Customer]' : '[挑剔客户]',
      scope: isEn ? 'Baseline' : '基线核验',
      title: isEn
        ? 'Basic HTTP & SEO tags hold up, leaving subtle frontend friction'
        : '基础基建勉强过线，但真机细节仍有挑剔空间',
      roast: isEn
        ? 'Public HTTP headers and basic metadata pass smoke checks; run the local Skill for code-level diffs and Appeals Court.'
        : '表面上看 HTTP 和基础 SEO 标签没翻大车，但别以为这样就能高枕无忧——想要深度竞品对比和源码级处刑请装本地 Skill。',
      proof: `HTTP ${probe.status}, TTFB ${probe.ttfbMs}ms, scripts=${probe.externalScriptCount}`,
      screenshotIndex: browser.desktopScreenshot ? 0 : null,
    });
  }

  const p0Count = findings.filter((f) => f.severity === 'P0').length;
  const p1Count = findings.filter((f) => f.severity === 'P1').length;
  const score = Math.max(1.5, Math.min(7.8, Number((7.5 - p0Count * 1.8 - p1Count * 0.7).toFixed(1))));
  const stampText = stampForScore(score);
  const host = (() => {
    try {
      return new URL(probe.finalUrl).hostname;
    } catch {
      return probe.inputUrl;
    }
  })();

  const validated = validateCreatePayload({
    visibility: 'private',
    verdict: {
      version: 1,
      mode: 'web',
      target: probe.finalUrl,
      targetLabel: host,
      overallScore: score,
      stampText,
      survivalTime: isEn
        ? score < 4.5
          ? '12s (too many live flaws triggered immediate tab close)'
          : '38s (loads cleanly enough, but rough edges chip away trust)'
        : score < 4.5
          ? '12 秒（实测问题太多直接关标签）'
          : '38 秒（能打开但细节处处硌手）',
      aiSlopIndex: probe.aiSlopScore,
      oneLineVerdict: isEn
        ? `${host} scored ${score}/10 in cloud black-box mode: caught ${p0Count} P0 and ${p1Count} P1 verified issues.`
        : `${host} 云端实测得分 ${score}/10（${stampText}）：抓出 ${p0Count} 项 P0、${p1Count} 项 P1 硬伤，对着铁证一条条认领吧。`,
      dimensions: isEn
        ? [
            { hat: '[Picky Customer]', name: 'First Fold & Mobile', score: Math.max(2, Math.round(score)), comment: `TTFB ${probe.ttfbMs}ms, <44px mobile targets: ${t?.mobileTinyTargetsCount ?? 'N/A'}.` },
            { hat: '[Hostile SEO]', name: 'Crawl & Meta', score: probe.title && probe.description ? 6 : 3, comment: `Title=${probe.titleLength}ch, canonical=${Boolean(probe.canonical)}, sitemap=${probe.sitemapValidXml}` },
            { hat: '[Brutal Growth]', name: 'Social & OG', score: probe.ogTitle && probe.ogImage ? 6 : 3, comment: `OG complete=${Boolean(probe.ogTitle && probe.ogImage)}, og:image HTTP=${probe.ogImageStatus ?? 'none'}` },
            { hat: '[Trust Skeptic]', name: 'Legal & Trust', score: probe.trustRoutesFound.length >= 2 ? 6 : 3, comment: `Trust routes: ${probe.trustRoutesFound.join(', ') || 'none'}` },
            { hat: '[Chaos Tester]', name: 'Console Health', score: t?.consoleErrors?.length ? 3 : 6, comment: `Console errors=${t?.consoleErrors?.length ?? 0}, external scripts=${probe.externalScriptCount}.` },
          ]
        : [
            { hat: '[挑剔客户]', name: '首屏与真机', score: Math.max(2, Math.round(score)), comment: `TTFB ${probe.ttfbMs}ms，手机端小按钮 ${t?.mobileTinyTargetsCount ?? 'N/A'} 个。` },
            { hat: '[敌对SEO]', name: '搜索基建', score: probe.title && probe.description ? 6 : 3, comment: `Title=${probe.titleLength}字, canonical=${Boolean(probe.canonical)}, sitemap=${probe.sitemapValidXml}` },
            { hat: '[刻薄营销]', name: '社交分享', score: probe.ogTitle && probe.ogImage ? 6 : 3, comment: `OG完整=${Boolean(probe.ogTitle && probe.ogImage)}, 死链状态=${probe.ogImageStatus ?? '无'}` },
            { hat: '[信任怀疑]', name: '合规与透明', score: probe.trustRoutesFound.length >= 2 ? 6 : 3, comment: `信任路由命中：${probe.trustRoutesFound.join(', ') || '无'}` },
            { hat: '[破坏测试]', name: '运行健康度', score: t?.consoleErrors?.length ? 3 : 6, comment: `Console 报错 ${t?.consoleErrors?.length ?? 0} 条，外链脚本 ${probe.externalScriptCount} 个。` },
          ],
      findings,
      competitors: [],
      appeals: [],
      probeSummary: {
        metrics: isEn
          ? [
              { label: 'HTTP / TTFB', value: `${probe.status ?? 'ERR'} / ${probe.ttfbMs}ms` },
              { label: 'External Scripts', value: `${probe.externalScriptCount}` },
              { label: 'AI Slop Index', value: `${probe.aiSlopScore} / 100` },
              { label: 'Console Errors', value: `${t?.consoleErrors?.length ?? 'N/A'}` },
              { label: 'Mobile Overflow', value: t ? `${t.mobileHorizontalOverflowPx}px` : 'N/A' },
            ]
          : [
              { label: 'HTTP / TTFB', value: `${probe.status ?? 'ERR'} / ${probe.ttfbMs}ms` },
              { label: '外链 Script', value: `${probe.externalScriptCount} 个` },
              { label: 'AI 味浓度', value: `${probe.aiSlopScore} / 100` },
              { label: 'Console 报错', value: `${t?.consoleErrors?.length ?? 'N/A'}` },
              { label: '移动端溢出', value: t ? `${t.mobileHorizontalOverflowPx}px` : 'N/A' },
            ],
      },
      limitations: [
        isEn
          ? browser.ok
            ? 'Cloud Chromium captured live desktop and mobile views in read-only guest mode; login flows skipped.'
            : `Cloud Chromium skipped (${browser.error || 'fallback'}); verdict built from edge HTTP probe.`
          : browser.ok
            ? '云端 Chromium 已真实打开页面并截屏取证；未突破登录墙，也未执行耗时的外部竞品实时搜索。'
            : `云端无头浏览器本次未启用或受限（${browser.error || '降级'}），仅以边缘 HTTP 探针实测数据裁决。`,
      ],
    },
  });

  if (validated.ok) return validated.verdict;
  throw new Error('Fallback verdict failed validation');
}

export async function generateCloudVerdict(
  env: Env,
  probe: EdgeWebProbeResult,
  browser: CloudBrowserAuditResult,
  lang: Lang = 'zh',
): Promise<NormalizedVerdict> {
  const userPayload = {
    webProbe: probe,
    cloudBrowser: browser.ok
      ? {
          used: true,
          hasDesktopScreenshot: Boolean(browser.desktopScreenshot),
          hasMobileScreenshot: Boolean(browser.mobileScreenshot),
          telemetry: browser.telemetry,
        }
      : {
          used: false,
          reason: browser.error || 'Browser rendering unavailable',
        },
  };

  const systemPrompt = lang === 'en' ? EN_SYSTEM_PROMPT : ZH_SYSTEM_PROMPT;
  const userPrompt = lang === 'en'
    ? `Generate the Heizi Daily JSON verdict strictly from this live probe & browser telemetry:\n${JSON.stringify(userPayload)}`
    : `请严格根据以下实测数据生成「黑子日报」JSON：\n${JSON.stringify(userPayload)}`;

  let rawModelText = '';

  const customApiKey = String(Reflect.get(env, 'LLM_API_KEY') || '').trim();
  const customBaseUrl = String(Reflect.get(env, 'LLM_BASE_URL') || 'https://api.openai.com/v1').replace(/\/+$/, '');
  const customModel = String(Reflect.get(env, 'LLM_MODEL') || 'gpt-4o-mini');

  try {
    let parsedCandidate: Record<string, unknown> | null = null;

    if (customApiKey) {
      const res = await fetch(`${customBaseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${customApiKey}`,
        },
        body: JSON.stringify({
          model: customModel,
          temperature: 0.7,
          max_tokens: 1800,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
        }),
        signal: AbortSignal.timeout(22000),
      });
      if (res.ok) {
        const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
        rawModelText = data.choices?.[0]?.message?.content || '';
      }
    } else {
      const modelId = env.DEFAULT_AI_MODEL as keyof AiModels;
      const aiRes = (await env.AI.run(modelId, {
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        max_tokens: 1800,
        temperature: 0.7,
      })) as Record<string, unknown>;

      const respField = aiRes.response;
      const choicesField = aiRes.choices as Array<{ message?: { content?: string } }> | undefined;

      if (typeof aiRes.oneLineVerdict === 'string') {
        parsedCandidate = aiRes;
      } else if (respField && typeof respField === 'object') {
        parsedCandidate = respField as Record<string, unknown>;
      } else if (typeof respField === 'string') {
        rawModelText = respField;
      } else if (Array.isArray(choicesField) && typeof choicesField[0]?.message?.content === 'string') {
        rawModelText = choicesField[0].message.content;
      } else {
        rawModelText = JSON.stringify(aiRes);
      }
    }

    if (!parsedCandidate && rawModelText) {
      parsedCandidate = extractJsonObject(rawModelText) as Record<string, unknown>;
    }

    if (parsedCandidate) {
      // Ensure required fallback fields if LLM omitted target/mode
      const normalizedInput: Record<string, unknown> = {
        ...parsedCandidate,
        mode: 'web',
        target: probe.finalUrl,
      };
      const wrapped = validateCreatePayload({ visibility: 'private', verdict: normalizedInput });
      if (wrapped.ok) {
        const verdict = wrapped.verdict;
        verdict.stampText = stampForScore(verdict.overallScore);
        if (!verdict.probeSummary.metrics.length) {
          verdict.probeSummary.metrics = [
            { label: 'HTTP / TTFB', value: `${probe.status ?? 'ERR'} / ${probe.ttfbMs}ms` },
            { label: '外链 Script', value: `${probe.externalScriptCount} 个` },
            { label: 'AI 味浓度', value: `${probe.aiSlopScore} / 100` },
          ];
        }
        return verdict;
      }
      console.error(
        JSON.stringify({
          event: 'cloud_llm_validation_failed',
          error: wrapped.error,
          keys: Object.keys(parsedCandidate),
        }),
      );
    } else {
      console.error(JSON.stringify({ event: 'cloud_llm_empty_output' }));
    }
  } catch (err) {
    console.error(
      JSON.stringify({
        event: 'cloud_llm_fallback',
        error: err instanceof Error ? err.message : String(err),
      }),
    );
  }

  return buildDeterministicFallback(probe, browser, lang);
}
