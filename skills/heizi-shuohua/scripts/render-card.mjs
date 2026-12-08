#!/usr/bin/env node
/**
 * 黑子说话报告与长图渲染器 (render-card.mjs)
 * 零依赖读取 verdict.json，一次性生成：
 * 1) heizi-newspaper.html («黑子日报» 复古印刷风自包含网页长图 + 一键导出 PNG/打印)
 * 2) heizi-report.md    (结构化 Markdown 审判书)
 * 3) heizi-badge.svg    (本地黑子日报配色认证徽章) + badge-snippet.md
 * 4) heizi-terminal.txt (等宽终端 ASCII 战报卡)
 */

import fs from 'node:fs';
import path from 'node:path';

const MODE_LABELS = {
  web: '线上产品黑盒处刑',
  repo: '开源仓库验尸审讯',
  code: '本地源码 & Diff 审计',
  idea: '产品点子 / PRD 拷打',
};

const SEV_ORDER = { P0: 0, P1: 1, P2: 2, P3: 3 };
const SEV_META = {
  P0: { emoji: '💀', label: 'P0 · 当场劝退', badgeBg: '#D62828', badgeFg: '#FFF8F0' },
  P1: { emoji: '🤬', label: 'P1 · 边骂边用', badgeBg: '#111111', badgeFg: '#F5F0E6' },
  P2: { emoji: '🙄', label: 'P2 · 越看越廉价', badgeBg: '#5A4A38', badgeFg: '#FFF8F0' },
  P3: { emoji: '🧐', label: 'P3 · 鸡蛋里挑骨头', badgeBg: '#DDD3C1', badgeFg: '#111111' },
};

function printUsage() {
  console.error(
    'Usage: render-card.mjs --input <verdict.json> --out-dir <dir> [--share-url <url>] [--screenshots <p1,p2>] [--format all|html|md|badge|ascii]',
  );
}

function parseArgs(argv) {
  const opts = { input: '', outDir: '.', shareUrl: '', screenshots: '', format: 'all' };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--input') opts.input = argv[++i] || '';
    else if (arg === '--out-dir') opts.outDir = argv[++i] || '.';
    else if (arg === '--share-url') opts.shareUrl = argv[++i] || '';
    else if (arg === '--screenshots') opts.screenshots = argv[++i] || '';
    else if (arg === '--format') opts.format = argv[++i] || 'all';
    else if (arg === '-h' || arg === '--help') {
      printUsage();
      process.exit(0);
    }
  }
  return opts;
}

function stampForScore(score) {
  const n = Number(score);
  if (Number.isNaN(n) || n < 3.0) return '建议重开';
  if (n < 4.5) return '当场劝退';
  if (n < 6.0) return '留堂察看';
  if (n < 7.5) return '勉强及格';
  return '居然能用';
}

function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeHttpUrl(raw) {
  if (!raw || typeof raw !== 'string') return '';
  try {
    const u = new URL(raw.trim());
    if (u.protocol === 'http:' || u.protocol === 'https:') return u.toString();
  } catch {
    // ignore invalid url
  }
  return '';
}

function loadScreenshotsBase64(csvPaths) {
  if (!csvPaths) return [];
  const items = csvPaths
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 6);

  const loaded = [];
  for (const filePath of items) {
    if (!fs.existsSync(filePath)) continue;
    const buf = fs.readFileSync(filePath);
    const ext = path.extname(filePath).toLowerCase();
    const mime =
      ext === '.jpg' || ext === '.jpeg'
        ? 'image/jpeg'
        : ext === '.webp'
          ? 'image/webp'
          : 'image/png';
    loaded.push({
      filePath,
      name: path.basename(filePath),
      dataUri: `data:${mime};base64,${buf.toString('base64')}`,
    });
  }
  return loaded;
}

function normalizeVerdict(raw) {
  const score = Math.max(0, Math.min(10, Number(raw.overallScore ?? 0)));
  const findings = Array.isArray(raw.findings) ? [...raw.findings] : [];
  findings.sort((a, b) => (SEV_ORDER[a.severity] ?? 9) - (SEV_ORDER[b.severity] ?? 9));

  const dateObj = raw.auditedAt ? new Date(raw.auditedAt) : new Date();
  const validDate = Number.isNaN(dateObj.getTime()) ? new Date() : dateObj;
  const dateStr = validDate.toISOString().slice(0, 10);

  return {
    version: 1,
    mode: MODE_LABELS[raw.mode] ? raw.mode : 'web',
    modeLabel: MODE_LABELS[raw.mode] || MODE_LABELS.web,
    target: String(raw.target || ''),
    targetLabel: String(raw.targetLabel || raw.target || '未命名被测对象'),
    editionNo: String(raw.editionNo || dateStr.replace(/-/g, '.')),
    dateStr,
    depth: raw.depth === 'quick' ? 'Quick 速喷版' : 'Full 全量处刑',
    overallScore: Number(score.toFixed(1)),
    stampText: String(raw.stampText || stampForScore(score)),
    survivalTime: String(raw.survivalTime || '未测量'),
    aiSlopIndex: Math.max(0, Math.min(100, Math.round(Number(raw.aiSlopIndex ?? 0)))),
    oneLineVerdict: String(raw.oneLineVerdict || '证据不足以吹牛，先看铁证吧。'),
    dimensions: Array.isArray(raw.dimensions) ? raw.dimensions : [],
    findings,
    competitors: Array.isArray(raw.competitors) ? raw.competitors : [],
    appeals: Array.isArray(raw.appeals) ? raw.appeals : [],
    probeMetrics: Array.isArray(raw.probeSummary?.metrics) ? raw.probeSummary.metrics : [],
    limitations: Array.isArray(raw.limitations) ? raw.limitations : [],
  };
}

function buildNewspaperHtml(v, screenshots, shareUrl) {
  const dimRows = v.dimensions
    .map(
      (d) => `
      <tr>
        <td class="dim-hat">${esc(d.hat || '')} ${esc(d.name || '')}</td>
        <td class="dim-score"><strong>${esc(d.score)}</strong> / 10</td>
        <td class="dim-comment">${esc(d.comment || '')}</td>
      </tr>`,
    )
    .join('');

  const grouped = { P0: [], P1: [], P2: [], P3: [] };
  for (const f of v.findings) {
    const key = grouped[f.severity] ? f.severity : 'P2';
    grouped[key].push(f);
  }

  const findingsHtml = ['P0', 'P1', 'P2', 'P3']
    .map((sev) => {
      const list = grouped[sev];
      if (!list.length) return '';
      const meta = SEV_META[sev];
      const cards = list
        .map((f) => {
          const shot =
            typeof f.screenshotIndex === 'number' && screenshots[f.screenshotIndex]
              ? `<figure class="shot-box"><img src="${screenshots[f.screenshotIndex].dataUri}" alt="${esc(f.title)}" /><figcaption>铁证截图：${esc(screenshots[f.screenshotIndex].name)}</figcaption></figure>`
              : '';
          return `
          <article class="finding-card">
            <div class="finding-head">
              <span class="sev-pill" style="background:${meta.badgeBg};color:${meta.badgeFg};">${esc(f.id || sev)}</span>
              <span class="hat-tag">${esc(f.hat || '')}</span>
              ${f.scope ? `<span class="scope-tag">${esc(f.scope)}</span>` : ''}
              <h3>${esc(f.title || '')}</h3>
            </div>
            <p class="roast-line"><strong>毒舌原话：</strong>${esc(f.roast || '')}</p>
            <div class="proof-box"><span class="proof-label">HARD PROOF // 铁证</span><code>${esc(f.proof || '')}</code></div>
            ${shot}
          </article>`;
        })
        .join('');
      return `
      <section class="sev-section">
        <div class="section-bar"><span>${meta.emoji} ${meta.label}</span><span class="cnt">${list.length} 项罪证</span></div>
        ${cards}
      </section>`;
    })
    .join('');

  const competitorsHtml = v.competitors.length
    ? `
    <section class="newspaper-block">
      <div class="section-bar"><span>⚔️ 竞品公开处刑台</span><span class="cnt">没有对比就没有伤害</span></div>
      <table class="grid-table">
        <thead><tr><th>现存替代竞品</th><th>客观降维优势（铁证）</th></tr></thead>
        <tbody>
          ${v.competitors
            .map((c) => {
              const safeUrl = safeHttpUrl(c.url);
              const label = safeUrl
                ? `<a href="${esc(safeUrl)}" target="_blank" rel="noopener noreferrer">${esc(c.name)}</a>`
                : esc(c.name);
              return `<tr><td class="comp-name">${label}</td><td>${esc(c.advantage || '')}</td></tr>`;
            })
            .join('')}
        </tbody>
      </table>
    </section>`
    : '';

  const appealsHtml = v.appeals.length
    ? `
    <section class="newspaper-block">
      <div class="section-bar"><span>⚖️ 嘴硬二审庭审实录</span><span class="cnt">一共补刀 ${v.appeals.length} 轮</span></div>
      ${v.appeals
        .map(
          (a, i) => `
        <div class="appeal-card">
          <div class="appeal-round">第 ${i + 1} 轮对线</div>
          <div class="bubble excuse"><span class="role">作者嘴硬</span>${esc(a.excuse || '')}</div>
          <div class="bubble clapback"><span class="role">黑子二审驳回</span>${esc(a.clapback || '')}</div>
          <div class="proof-box"><span class="proof-label">二审新铁证</span><code>${esc(a.extraProof || '')}</code></div>
        </div>`,
        )
        .join('')}
    </section>`
    : '';

  const extraShots = screenshots.filter(
    (_, idx) => !v.findings.some((f) => f.screenshotIndex === idx),
  );
  const extraShotsHtml = extraShots.length
    ? `
    <section class="newspaper-block">
      <div class="section-bar"><span>📸 附案真机证据</span><span class="cnt">${extraShots.length} 张</span></div>
      <div class="shots-grid">
        ${extraShots
          .map(
            (s) => `<figure class="shot-box"><img src="${s.dataUri}" alt="${esc(s.name)}" /><figcaption>${esc(s.name)}</figcaption></figure>`,
          )
          .join('')}
      </div>
    </section>`
    : '';

  const metricsHtml = v.probeMetrics.length
    ? `<div class="appendix-pills">${v.probeMetrics.map((m) => `<span><b>${esc(m.label)}:</b> ${esc(m.value)}</span>`).join('')}</div>`
    : '';

  const limitationsHtml = v.limitations.length
    ? `<ul class="limit-list">${v.limitations.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>`
    : '<p class="limit-note">本次审计未记录额外越权跳过项。</p>';

  const safeShareUrl = safeHttpUrl(shareUrl);
  const shareBarHtml = safeShareUrl
    ? `<div class="share-banner">在线判决书地址：<a href="${esc(safeShareUrl)}" target="_blank" rel="noopener noreferrer">${esc(safeShareUrl)}</a></div>`
    : '';

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>黑子日报 · ${esc(v.targetLabel)}</title>
  <style>
    :root {
      --paper: #F5F0E6;
      --paper-dark: #EAE2D1;
      --ink: #111111;
      --ink-muted: #4A443C;
      --red: #D62828;
      --rule: 2px solid #111111;
      --serif: "Songti SC", "Noto Serif SC", "Source Han Serif SC", "STSong", "SimSun", Georgia, serif;
      --sans: -apple-system, BlinkMacSystemFont, "PingFang SC", "Noto Sans SC", "Microsoft YaHei", sans-serif;
      --mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 24px 12px 48px;
      background: #E2DACB;
      background-image: radial-gradient(rgba(17,17,17,0.06) 1px, transparent 0);
      background-size: 16px 16px;
      color: var(--ink);
      font-family: var(--sans);
      line-height: 1.55;
    }
    .toolbar {
      max-width: 880px;
      margin: 0 auto 14px;
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      justify-content: space-between;
      align-items: center;
    }
    .btn {
      appearance: none;
      border: 2px solid var(--ink);
      background: var(--paper);
      color: var(--ink);
      font-weight: 700;
      font-size: 13px;
      padding: 8px 14px;
      cursor: pointer;
    }
    .btn.primary { background: var(--ink); color: var(--paper); }
    .btn.red { background: var(--red); color: #FFF8F0; border-color: var(--red); }
    .newspaper {
      max-width: 880px;
      margin: 0 auto;
      background: var(--paper);
      border: 3px solid var(--ink);
      box-shadow: 8px 8px 0 var(--ink);
      padding: 26px 28px;
      position: relative;
    }
    .masthead {
      border-bottom: 4px double var(--ink);
      padding-bottom: 12px;
      margin-bottom: 18px;
    }
    .masthead-meta {
      display: flex;
      justify-content: space-between;
      font-family: var(--mono);
      font-size: 12px;
      border-top: 1px solid var(--ink);
      border-bottom: 1px solid var(--ink);
      padding: 4px 0;
      margin-bottom: 10px;
      gap: 8px;
      flex-wrap: wrap;
    }
    .masthead-title {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
    }
    .masthead-title h1 {
      margin: 0;
      font-family: var(--serif);
      font-size: clamp(32px, 5vw, 50px);
      letter-spacing: 0.08em;
      font-weight: 900;
      line-height: 1.1;
    }
    .masthead-sub {
      font-family: var(--mono);
      font-size: 12px;
      color: var(--ink-muted);
      text-transform: uppercase;
    }
    .hero-panel {
      position: relative;
      border-bottom: var(--rule);
      padding-bottom: 18px;
      margin-bottom: 18px;
    }
    .target-kicker {
      font-family: var(--mono);
      font-size: 12px;
      background: var(--ink);
      color: var(--paper);
      display: inline-block;
      padding: 3px 8px;
      margin-bottom: 10px;
      word-break: break-all;
    }
    .headline {
      font-family: var(--serif);
      font-size: clamp(22px, 3.4vw, 32px);
      font-weight: 900;
      line-height: 1.28;
      margin: 0 150px 10px 0;
    }
    .stamp-seal {
      position: absolute;
      top: 6px;
      right: 6px;
      width: 132px;
      height: 132px;
      border: 4px solid var(--red);
      border-radius: 50%;
      color: var(--red);
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      transform: rotate(-12deg);
      font-family: var(--serif);
      background: rgba(214, 40, 40, 0.04);
      box-shadow: inset 0 0 0 2px var(--red);
      user-select: none;
    }
    .stamp-seal .stamp-main {
      font-size: 22px;
      font-weight: 900;
      letter-spacing: 2px;
      border-top: 2px solid var(--red);
      border-bottom: 2px solid var(--red);
      padding: 2px 6px;
    }
    .stamp-seal .stamp-sub {
      font-family: var(--mono);
      font-size: 10px;
      margin-top: 4px;
      font-weight: 700;
    }
    .kpi-strip {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      border: var(--rule);
      background: var(--paper-dark);
      margin-bottom: 20px;
    }
    .kpi-cell {
      padding: 12px 14px;
      border-right: var(--rule);
    }
    .kpi-cell:last-child { border-right: none; }
    .kpi-label { font-family: var(--mono); font-size: 11px; color: var(--ink-muted); }
    .kpi-val { font-family: var(--serif); font-size: 24px; font-weight: 900; margin-top: 2px; }
    .kpi-val.small { font-family: var(--sans); font-size: 14px; font-weight: 700; line-height: 1.35; }
    .slop-bar { height: 8px; border: 1px solid var(--ink); background: #fff; margin-top: 6px; }
    .slop-fill { height: 100%; background: var(--red); }
    .section-bar {
      background: var(--ink);
      color: var(--paper);
      padding: 6px 12px;
      font-family: var(--serif);
      font-weight: 800;
      font-size: 15px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin: 20px 0 12px;
    }
    .section-bar .cnt { font-family: var(--mono); font-size: 11px; opacity: 0.85; }
    table.grid-table {
      width: 100%;
      border-collapse: collapse;
      border: var(--rule);
      font-size: 14px;
    }
    .grid-table th, .grid-table td {
      border: 1px solid var(--ink);
      padding: 8px 10px;
      text-align: left;
      vertical-align: top;
    }
    .grid-table th { background: var(--paper-dark); font-family: var(--mono); font-size: 12px; }
    .dim-hat { font-weight: 700; white-space: nowrap; }
    .dim-score { text-align: center !important; white-space: nowrap; font-family: var(--mono); color: var(--red); }
    .finding-card {
      border: var(--rule);
      padding: 14px 16px;
      margin-bottom: 12px;
      background: #FAF6EE;
    }
    .finding-head {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
      margin-bottom: 8px;
    }
    .finding-head h3 { margin: 0; font-family: var(--serif); font-size: 17px; font-weight: 900; }
    .sev-pill {
      font-family: var(--mono);
      font-size: 12px;
      font-weight: 800;
      padding: 2px 8px;
    }
    .hat-tag, .scope-tag {
      font-family: var(--mono);
      font-size: 11px;
      border: 1px solid var(--ink);
      padding: 1px 6px;
      background: var(--paper);
    }
    .roast-line { margin: 0 0 10px; font-size: 14px; }
    .proof-box {
      background: #181818;
      color: #F4EFE4;
      padding: 10px 12px;
      font-family: var(--mono);
      font-size: 12px;
      overflow-x: auto;
      border-left: 4px solid var(--red);
    }
    .proof-label {
      display: block;
      font-size: 10px;
      color: #FCA5A5;
      letter-spacing: 0.08em;
      margin-bottom: 4px;
    }
    .proof-box code { white-space: pre-wrap; word-break: break-word; }
    .shot-box {
      margin: 12px 0 0;
      border: 1px solid var(--ink);
      background: #fff;
      padding: 6px;
    }
    .shot-box img { width: 100%; height: auto; display: block; }
    .shot-box figcaption { font-family: var(--mono); font-size: 11px; color: var(--ink-muted); margin-top: 4px; }
    .shots-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 12px; }
    .appeal-card { border: var(--rule); padding: 12px; margin-bottom: 10px; background: #FAF6EE; }
    .appeal-round { font-family: var(--mono); font-size: 11px; font-weight: 700; margin-bottom: 6px; }
    .bubble { padding: 8px 10px; border: 1px solid var(--ink); margin-bottom: 8px; font-size: 13px; }
    .bubble.excuse { background: #FFFDF9; }
    .bubble.clapback { background: #FCE8E6; border-color: var(--red); }
    .bubble .role {
      display: inline-block;
      font-family: var(--mono);
      font-size: 11px;
      font-weight: 800;
      margin-right: 8px;
      padding: 1px 6px;
      background: var(--ink);
      color: var(--paper);
    }
    .bubble.clapback .role { background: var(--red); }
    .appendix-pills { display: flex; flex-wrap: wrap; gap: 8px; margin: 10px 0; }
    .appendix-pills span {
      border: 1px solid var(--ink);
      background: var(--paper-dark);
      padding: 3px 8px;
      font-family: var(--mono);
      font-size: 12px;
    }
    .limit-list { margin: 6px 0 0 18px; font-size: 13px; color: var(--ink-muted); }
    .limit-note { font-size: 13px; color: var(--ink-muted); }
    .share-banner {
      margin-top: 14px;
      padding: 8px 12px;
      border: 1px dashed var(--ink);
      background: var(--paper-dark);
      font-family: var(--mono);
      font-size: 12px;
      word-break: break-all;
    }
    .paper-footer {
      border-top: 4px double var(--ink);
      margin-top: 22px;
      padding-top: 12px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 10px;
      font-family: var(--mono);
      font-size: 12px;
    }
    .install-pill {
      background: var(--ink);
      color: var(--paper);
      padding: 5px 10px;
      font-weight: 700;
    }
    @media (max-width: 680px) {
      .newspaper { padding: 18px 14px; }
      .headline { margin-right: 0; }
      .stamp-seal { position: static; margin: 10px 0; width: 108px; height: 108px; }
      .kpi-strip { grid-template-columns: 1fr; }
      .kpi-cell { border-right: none; border-bottom: var(--rule); }
      .kpi-cell:last-child { border-bottom: none; }
    }
    @media print {
      body { background: #fff; padding: 0; }
      .toolbar { display: none; }
      .newspaper { box-shadow: none; max-width: 100%; }
    }
  </style>
</head>
<body>
  <div class="toolbar">
    <div><strong>黑子日报 · HEIZI DAILY</strong>（单文件可离线分享）</div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;">
      <button class="btn red" id="btnExportPng">一键存长图 / 打印 PDF</button>
      <button class="btn" id="btnPrint">系统打印存 PDF</button>
    </div>
  </div>
  <main class="newspaper" id="newspaperRoot">
    <header class="masthead">
      <div class="masthead-meta">
        <span>第 ${esc(v.editionNo)} 期 · ${esc(v.dateStr)}</span>
        <span>审讯模式：${esc(v.modeLabel)} (${esc(v.depth)})</span>
        <span>发行：黑子说话裁判所 · 绝不舔狗</span>
      </div>
      <div class="masthead-title">
        <h1>黑子日报</h1>
        <span class="masthead-sub">HEIZI DAILY · EVIDENCE-ONLY VERDICT</span>
      </div>
    </header>

    <section class="hero-panel">
      <div class="target-kicker">被审判对象：${esc(v.targetLabel)} · ${esc(v.target)}</div>
      <h2 class="headline">“${esc(v.oneLineVerdict)}”</h2>
      <div class="stamp-seal" aria-label="裁判公章">
        <span class="stamp-main">${esc(v.stampText)}</span>
        <span class="stamp-sub">${esc(v.overallScore)} / 10</span>
      </div>
    </section>

    <section class="kpi-strip">
      <div class="kpi-cell">
        <div class="kpi-label">VERDICT SCORE // 死刑分</div>
        <div class="kpi-val" style="color:var(--red);">${esc(v.overallScore)} <span style="font-size:14px;color:var(--ink);">/ 10</span></div>
      </div>
      <div class="kpi-cell">
        <div class="kpi-label">SURVIVAL TIME // 客户存活</div>
        <div class="kpi-val small">${esc(v.survivalTime)}</div>
      </div>
      <div class="kpi-cell">
        <div class="kpi-label">AI SLOP // 模板黑话浓度</div>
        <div class="kpi-val" style="font-size:20px;">${esc(v.aiSlopIndex)}<span style="font-size:12px;">%</span></div>
        <div class="slop-bar"><div class="slop-fill" style="width:${esc(v.aiSlopIndex)}%;"></div></div>
      </div>
    </section>

    <section class="newspaper-block">
      <div class="section-bar"><span>📊 残酷多维打分表</span><span class="cnt">7 分算凑合，10 分不存在</span></div>
      <table class="grid-table">
        <thead><tr><th>审判人格</th><th>得分</th><th>一句话毒评</th></tr></thead>
        <tbody>${dimRows}</tbody>
      </table>
    </section>

    ${findingsHtml}
    ${competitorsHtml}
    ${appealsHtml}
    ${extraShotsHtml}

    <section class="newspaper-block">
      <div class="section-bar"><span>🧾 探针取证记录与边界声明</span><span class="cnt">只讲实测铁证</span></div>
      ${metricsHtml}
      ${limitationsHtml}
      ${shareBarHtml}
    </section>

    <footer class="paper-footer">
      <span>不服可嘴硬二审 · 想改请认栽报编号</span>
      <span class="install-pill">npx skills add buttercannfly/heizi-shuohua</span>
    </footer>
  </main>

  <script>
    document.getElementById('btnPrint')?.addEventListener('click', () => window.print());
    document.getElementById('btnExportPng')?.addEventListener('click', async () => {
      const root = document.getElementById('newspaperRoot');
      if (!root) return;
      try {
        const w = Math.max(root.scrollWidth, 880);
        const h = root.scrollHeight + 40;
        const clone = root.cloneNode(true);
        const styleText = Array.from(document.querySelectorAll('style')).map(s => s.textContent).join('\\n');
        const svgStr = '<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h + '">' +
          '<foreignObject width="100%" height="100%">' +
          '<div xmlns="http://www.w3.org/1999/xhtml" style="background:#F5F0E6;padding:16px;">' +
          '<style>' + styleText + '</style>' +
          clone.outerHTML +
          '</div></foreignObject></svg>';
        const img = new Image();
        const blob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        img.onload = () => {
          const scale = 2;
          const canvas = document.createElement('canvas');
          canvas.width = w * scale;
          canvas.height = h * scale;
          const ctx = canvas.getContext('2d');
          ctx.scale(scale, scale);
          ctx.fillStyle = '#F5F0E6';
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0);
          URL.revokeObjectURL(url);
          canvas.toBlob((pngBlob) => {
            if (!pngBlob) { window.print(); return; }
            const a = document.createElement('a');
            a.href = URL.createObjectURL(pngBlob);
            a.download = 'heizi-daily-' + Date.now() + '.png';
            a.click();
          }, 'image/png');
        };
        img.onerror = () => { URL.revokeObjectURL(url); window.print(); };
        img.src = url;
      } catch {
        window.print();
      }
    });
  </script>
</body>
</html>`;
}

function buildMarkdownReport(v, screenshots, shareUrl) {
  const lines = [
    `# 📰 《黑子日报》审判书：${v.targetLabel}`,
    '',
    `> **被审判对象**：\`${v.target}\``,
    `> **模式**：${v.modeLabel} (${v.depth}) | **日期**：${v.dateStr} | **公章定级**：**【${v.stampText}】** (${v.overallScore} / 10)`,
    `> **客户存活时间**：${v.survivalTime} | **AI 味指数**：\`${v.aiSlopIndex}/100\``,
    `> **一句话死刑判决**：${v.oneLineVerdict}`,
    '',
  ];
  if (shareUrl) {
    lines.push(`> **分享链接**：${shareUrl}`, '');
  }

  lines.push('---', '', '## 📊 残酷多维打分表 (0–10 分)', '', '| 审判人格 | 得分 | 一句话毒评 |', '| :--- | :---: | :--- |');
  for (const d of v.dimensions) {
    lines.push(`| \`${d.hat || ''}\` ${d.name || ''} | **${d.score} / 10** | ${d.comment || ''} |`);
  }
  lines.push('');

  for (const sev of ['P0', 'P1', 'P2', 'P3']) {
    const list = v.findings.filter((f) => f.severity === sev);
    const meta = SEV_META[sev];
    lines.push('---', '', `## ${meta.emoji} ${meta.label}`);
    if (!list.length) {
      if (sev === 'P0') lines.push('', '居然没死在 P0？算你走运，下面 P1 照样够你喝一壶。', '');
      else lines.push('', '_本档无新增记录_', '');
      continue;
    }
    for (const f of list) {
      lines.push(
        '',
        `### [${f.id || sev}] ${f.title} \`${f.hat || ''}\`${f.scope ? ` \`${f.scope}\`` : ''}`,
        `- **毒舌原话**：${f.roast}`,
        `- **铁证**：\`${f.proof}\``,
      );
      if (typeof f.screenshotIndex === 'number' && screenshots[f.screenshotIndex]) {
        lines.push('', `![${f.title}](${screenshots[f.screenshotIndex].filePath})`);
      }
    }
    lines.push('');
  }

  if (v.competitors.length) {
    lines.push('---', '', '## ⚔️ 竞品公开处刑台', '', '| 现存替代竞品 | 客观降维优势 |', '| :--- | :--- |');
    for (const c of v.competitors) {
      lines.push(`| ${c.url ? `[${c.name}](${c.url})` : c.name} | ${c.advantage} |`);
    }
    lines.push('');
  }

  if (v.appeals.length) {
    lines.push('---', '', '## ⚖️ 嘴硬二审庭审实录');
    v.appeals.forEach((a, i) => {
      lines.push(
        '',
        `### 第 ${i + 1} 轮嘴硬`,
        `- **作者嘴硬原话**：> ${a.excuse}`,
        `- **黑子二审驳回**：${a.clapback}`,
        `- **二审新铁证**：\`${a.extraProof}\``,
      );
    });
    lines.push('');
  }

  lines.push('---', '', '## 🧾 探针指标与未测边界');
  if (v.probeMetrics.length) {
    lines.push(`- **实测参数**：${v.probeMetrics.map((m) => `${m.label}=\`${m.value}\``).join(' | ')}`);
  }
  for (const lim of v.limitations) {
    lines.push(`- ${lim}`);
  }
  lines.push('', `---`, '', `*Generated by [黑子说话 (heizi-shuohua)](https://github.com/buttercannfly/heizi-shuohua)*`);
  return lines.join('\n');
}

function buildBadgeSvg(v) {
  const left = '黑子日报';
  const right = `${v.stampText} · ${v.overallScore}/10`;
  const leftWidth = 76;
  const rightWidth = Math.max(96, right.length * 10 + 24);
  const totalWidth = leftWidth + rightWidth;
  const rightColor = v.overallScore < 4.5 ? '#D62828' : v.overallScore < 6.5 ? '#B45309' : '#1F2937';

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${totalWidth}" height="24" role="img" aria-label="${esc(left)}: ${esc(right)}">
  <rect width="${leftWidth}" height="24" fill="#111111"/>
  <rect x="${leftWidth}" width="${rightWidth}" height="24" fill="${rightColor}"/>
  <rect x="0.5" y="0.5" width="${totalWidth - 1}" height="23" fill="none" stroke="#111111"/>
  <g fill="#F5F0E6" font-family="-apple-system,BlinkMacSystemFont,PingFang SC,sans-serif" font-size="11" font-weight="700" text-anchor="middle">
    <text x="${leftWidth / 2}" y="16">${esc(left)}</text>
    <text x="${leftWidth + rightWidth / 2}" y="16">${esc(right)}</text>
  </g>
</svg>`;
}

function buildTerminalAscii(v, shareUrl) {
  const topList = v.findings.slice(0, 4);
  const lines = [
    '+======================================================================+',
    `| 📰 黑子日报 · HEIZI DAILY          [公章: ${v.stampText} | ${v.overallScore}/10]`,
    '+----------------------------------------------------------------------+',
    `| 目标: ${v.targetLabel} (${v.modeLabel})`,
    `| 存活: ${v.survivalTime} | AI味: ${v.aiSlopIndex}/100`,
    `| 判决: ${v.oneLineVerdict}`,
    '+----------------------------------------------------------------------+',
    '| 📊 评分: ' + v.dimensions.map((d) => `${d.hat || d.name}:${d.score}`).join(' | '),
    '+----------------------------------------------------------------------+',
    '| 💀 头版铁证:',
    ...topList.map((f) => `|  [${f.id || f.severity}] ${f.title}\n|      -> 铁证: ${f.proof}`),
  ];
  if (shareUrl) {
    lines.push('+----------------------------------------------------------------------+');
    lines.push(`| 🔗 分享链接: ${shareUrl}`);
  }
  lines.push('+======================================================================+');
  lines.push('不服请嘴硬二审；想改请认栽报编号 (如: 修 P0-1)');
  lines.push('安装同款黑子: npx skills add buttercannfly/heizi-shuohua');
  return lines.join('\n');
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (!opts.input) {
    printUsage();
    process.exit(2);
  }
  if (!fs.existsSync(opts.input)) {
    console.error(`找不到判决文件: ${opts.input}`);
    process.exit(1);
  }

  let raw;
  try {
    raw = JSON.parse(fs.readFileSync(opts.input, 'utf8'));
  } catch (err) {
    console.error(`解析 JSON 失败: ${err?.message || err}`);
    process.exit(1);
  }

  const v = normalizeVerdict(raw);
  const screenshots = loadScreenshotsBase64(opts.screenshots);
  fs.mkdirSync(opts.outDir, { recursive: true });

  const outputs = {};
  const fmt = opts.format;

  if (fmt === 'all' || fmt === 'html') {
    const htmlPath = path.join(opts.outDir, 'heizi-newspaper.html');
    fs.writeFileSync(htmlPath, buildNewspaperHtml(v, screenshots, opts.shareUrl), 'utf8');
    outputs.html = htmlPath;
  }
  if (fmt === 'all' || fmt === 'md') {
    const mdPath = path.join(opts.outDir, 'heizi-report.md');
    fs.writeFileSync(mdPath, buildMarkdownReport(v, screenshots, opts.shareUrl), 'utf8');
    outputs.md = mdPath;
  }
  if (fmt === 'all' || fmt === 'badge') {
    const svgPath = path.join(opts.outDir, 'heizi-badge.svg');
    fs.writeFileSync(svgPath, buildBadgeSvg(v), 'utf8');
    const snippetPath = path.join(opts.outDir, 'badge-snippet.md');
    const color = v.overallScore < 4.5 ? 'D62828' : v.overallScore < 6.5 ? 'B45309' : '111111';
    const staticShields = `https://img.shields.io/badge/${encodeURIComponent('黑子认证')}-${encodeURIComponent(`${v.stampText} ${v.overallScore}/10`)}-${color}?style=flat-square`;
    const snippetLines = [
      '# README 黑子认证徽章代码',
      '',
      '## 1. 静态徽章（零依赖直接贴 GitHub README）',
      '```markdown',
      `[![黑子认证](${staticShields})](https://github.com/buttercannfly/heizi-shuohua)`,
      '```',
      '',
      '## 2. 本仓库 SVG 徽章文件',
      `已生成 \`${svgPath}\``,
    ];
    if (opts.shareUrl) {
      try {
        const u = new URL(opts.shareUrl);
        const parts = u.pathname.split('/').filter(Boolean);
        const rIdx = parts.indexOf('r');
        const id = rIdx >= 0 ? parts[rIdx + 1] : '';
        if (id) {
          const badgeUrl = `${u.origin}/badge/${id}.svg${u.search}`;
          snippetLines.push(
            '',
            '## 3. Cloudflare 动态徽章（直链在线审判书）',
            '```markdown',
            `[![黑子认证](${badgeUrl})](${opts.shareUrl})`,
            '```',
          );
        }
      } catch {
        // ignore invalid shareUrl
      }
    }
    fs.writeFileSync(snippetPath, snippetLines.join('\n'), 'utf8');
    outputs.badgeSvg = svgPath;
    outputs.badgeSnippet = snippetPath;
  }
  if (fmt === 'all' || fmt === 'ascii') {
    const asciiPath = path.join(opts.outDir, 'heizi-terminal.txt');
    fs.writeFileSync(asciiPath, buildTerminalAscii(v, opts.shareUrl), 'utf8');
    outputs.ascii = asciiPath;
  }

  console.log(JSON.stringify({ ok: true, outDir: path.resolve(opts.outDir), outputs }, null, 2));
}

main();
