import {
  esc,
  safeHttpUrl,
  type NormalizedVerdict,
  type ScreenshotMeta,
  type Visibility,
} from '../schema';

export const MODE_LABELS: Record<string, string> = {
  web: '线上产品黑盒处刑',
  repo: '开源仓库验尸审讯',
  code: '本地源码 & Diff 审计',
  idea: '产品点子 / PRD 拷打',
};

const SEV_META: Record<string, { emoji: string; label: string; bg: string; fg: string }> = {
  P0: { emoji: '💀', label: 'P0 · 当场劝退', bg: '#D62828', fg: '#FFF8F0' },
  P1: { emoji: '🤬', label: 'P1 · 边骂边用', bg: '#111111', fg: '#F5F0E6' },
  P2: { emoji: '🙄', label: 'P2 · 越看越廉价', bg: '#5A4A38', fg: '#FFF8F0' },
  P3: { emoji: '🧐', label: 'P3 · 鸡蛋里挑骨头', bg: '#DDD3C1', fg: '#111111' },
};

export interface ReportPageContext {
  id: string;
  origin: string;
  visibility: Visibility;
  viewTokenQuery: string; // '' or '?k=...'
  verdict: NormalizedVerdict;
  screenshots: ScreenshotMeta[];
  accurateVotes: number;
  defendVotes: number;
  views: number;
  githubRepoUrl: string;
  installCmd: string;
  cspNonce: string;
}

export function renderNewspaperPage(ctx: ReportPageContext): string {
  const { id, origin, visibility, viewTokenQuery, verdict: v, screenshots } = ctx;
  const modeLabel = MODE_LABELS[v.mode] || MODE_LABELS.web;
  const dateStr = v.auditedAt.slice(0, 10);
  const ogImgUrl =
    screenshots.length > 0
      ? `${origin}/r/${encodeURIComponent(id)}/img/0${viewTokenQuery}`
      : `${origin}/og/${encodeURIComponent(id)}.svg${viewTokenQuery}`;
  const canonicalUrl = `${origin}/r/${encodeURIComponent(id)}${viewTokenQuery}`;

  const dimRows = v.dimensions
    .map(
      (d) => `
      <tr>
        <td class="dim-hat">${esc(d.hat)} ${esc(d.name)}</td>
        <td class="dim-score"><strong>${esc(d.score)}</strong> / 10</td>
        <td>${esc(d.comment)}</td>
      </tr>`,
    )
    .join('');

  const grouped: Record<string, typeof v.findings> = { P0: [], P1: [], P2: [], P3: [] };
  for (const f of v.findings) {
    (grouped[f.severity] || grouped.P2).push(f);
  }

  const findingsHtml = (['P0', 'P1', 'P2', 'P3'] as const)
    .map((sev) => {
      const list = grouped[sev];
      if (!list.length) return '';
      const meta = SEV_META[sev];
      const cards = list
        .map((f) => {
          const hasShot =
            typeof f.screenshotIndex === 'number' &&
            f.screenshotIndex >= 0 &&
            f.screenshotIndex < screenshots.length;
          const shotHtml = hasShot
            ? `<figure class="shot-box"><img src="/r/${encodeURIComponent(id)}/img/${f.screenshotIndex}${esc(viewTokenQuery)}" alt="${esc(f.title)}" loading="lazy" /><figcaption>铁证截图 #${(f.screenshotIndex ?? 0) + 1}</figcaption></figure>`
            : '';
          return `
          <article class="finding-card">
            <div class="finding-head">
              <span class="sev-pill" style="background:${meta.bg};color:${meta.fg};">${esc(f.id)}</span>
              <span class="hat-tag">${esc(f.hat)}</span>
              ${f.scope ? `<span class="scope-tag">${esc(f.scope)}</span>` : ''}
              <h3>${esc(f.title)}</h3>
            </div>
            <p class="roast-line"><strong>毒舌原话：</strong>${esc(f.roast)}</p>
            <div class="proof-box"><span class="proof-label">HARD PROOF // 铁证</span><code>${esc(f.proof)}</code></div>
            ${shotHtml}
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

  const extraShots = screenshots
    .map((_, idx) => idx)
    .filter((idx) => !v.findings.some((f) => f.screenshotIndex === idx));
  const extraShotsHtml = extraShots.length
    ? `
    <section>
      <div class="section-bar"><span>📸 附案真机截图</span><span class="cnt">${extraShots.length} 张</span></div>
      <div class="shots-grid">
        ${extraShots
          .map(
            (idx) =>
              `<figure class="shot-box"><img src="/r/${encodeURIComponent(id)}/img/${idx}${esc(viewTokenQuery)}" alt="证据截图 #${idx + 1}" loading="lazy" /><figcaption>证据截图 #${idx + 1}</figcaption></figure>`,
          )
          .join('')}
      </div>
    </section>`
    : '';

  const competitorsHtml = v.competitors.length
    ? `
    <section>
      <div class="section-bar"><span>⚔️ 竞品公开处刑台</span><span class="cnt">没有对比就没有伤害</span></div>
      <table class="grid-table">
        <thead><tr><th>现存替代竞品</th><th>客观降维优势（铁证）</th></tr></thead>
        <tbody>
          ${v.competitors
            .map((c) => {
              const safeUrl = safeHttpUrl(c.url);
              const nameCell = safeUrl
                ? `<a href="${esc(safeUrl)}" target="_blank" rel="noopener noreferrer">${esc(c.name)}</a>`
                : esc(c.name);
              return `<tr><td class="dim-hat">${nameCell}</td><td>${esc(c.advantage)}</td></tr>`;
            })
            .join('')}
        </tbody>
      </table>
    </section>`
    : '';

  const appealsHtml = v.appeals.length
    ? `
    <section>
      <div class="section-bar"><span>⚖️ 嘴硬二审庭审实录</span><span class="cnt">共补刀 ${v.appeals.length} 轮</span></div>
      ${v.appeals
        .map(
          (a, i) => `
        <div class="appeal-card">
          <div class="appeal-round">第 ${i + 1} 轮对线</div>
          <div class="bubble excuse"><span class="role">作者嘴硬</span>${esc(a.excuse)}</div>
          <div class="bubble clapback"><span class="role">黑子二审驳回</span>${esc(a.clapback)}</div>
          <div class="proof-box"><span class="proof-label">二审新铁证</span><code>${esc(a.extraProof)}</code></div>
        </div>`,
        )
        .join('')}
    </section>`
    : '';

  const targetSafeUrl = safeHttpUrl(v.target);
  const targetDisplay = targetSafeUrl
    ? `<a href="${esc(targetSafeUrl)}" target="_blank" rel="noopener noreferrer" style="color:#FFF8F0;text-decoration:underline;">${esc(v.target)}</a>`
    : esc(v.target);

  const metricsHtml = v.probeSummary.metrics.length
    ? `<div class="appendix-pills">${v.probeSummary.metrics.map((m) => `<span><b>${esc(m.label)}:</b> ${esc(m.value)}</span>`).join('')}</div>`
    : '';

  const limitationsHtml = v.limitations.length
    ? `<ul class="limit-list">${v.limitations.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>`
    : '';

  const visBadge =
    visibility === 'private'
      ? '<span class="vis-pill private">🔒 私密链接 · 禁止收录 · 未上处刑墙</span>'
      : '<span class="vis-pill public">📢 已公开登报 · 黑子公开处刑墙在列</span>';

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>黑子日报 · ${esc(v.targetLabel)} (${esc(v.stampText)})</title>
  <link rel="icon" type="image/svg+xml" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' fill='%23D62828'/%3E%3Ctext x='32' y='46' font-size='38' text-anchor='middle' fill='%23FFF8F0' font-family='serif'%3E%E9%BB%91%3C/text%3E%3C/svg%3E" />
  ${visibility === 'private' ? '<meta name="robots" content="noindex, nofollow" />' : ''}
  <meta name="description" content="${esc(v.oneLineVerdict)}" />
  <meta property="og:type" content="article" />
  <meta property="og:title" content="【${esc(v.stampText)} ${esc(v.overallScore)}/10】${esc(v.targetLabel)} — 黑子日报判决书" />
  <meta property="og:description" content="${esc(v.oneLineVerdict)}" />
  <meta property="og:url" content="${esc(canonicalUrl)}" />
  <meta property="og:image" content="${esc(ogImgUrl)}" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="【${esc(v.stampText)} ${esc(v.overallScore)}/10】${esc(v.targetLabel)}" />
  <meta name="twitter:description" content="${esc(v.oneLineVerdict)}" />
  <meta name="twitter:image" content="${esc(ogImgUrl)}" />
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
      padding: 20px 12px 56px;
      background: #E2DACB;
      background-image: radial-gradient(rgba(17,17,17,0.06) 1px, transparent 0);
      background-size: 16px 16px;
      color: var(--ink);
      font-family: var(--sans);
      line-height: 1.55;
    }
    a { color: var(--red); }
    .top-nav {
      max-width: 880px;
      margin: 0 auto 14px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 10px;
      font-size: 13px;
    }
    .nav-links { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }
    .btn {
      appearance: none;
      border: 2px solid var(--ink);
      background: var(--paper);
      color: var(--ink);
      font-weight: 700;
      font-size: 13px;
      padding: 7px 13px;
      cursor: pointer;
      text-decoration: none;
      display: inline-block;
    }
    .btn.ink { background: var(--ink); color: var(--paper); }
    .btn.red { background: var(--red); color: #FFF8F0; border-color: var(--red); }
    .vis-pill { font-family: var(--mono); font-size: 12px; padding: 4px 8px; border: 1px solid var(--ink); font-weight: 700; }
    .vis-pill.private { background: #111; color: #F5F0E6; }
    .vis-pill.public { background: #FCE8E6; color: var(--red); border-color: var(--red); }
    .newspaper {
      max-width: 880px;
      margin: 0 auto;
      background: var(--paper);
      border: 3px solid var(--ink);
      box-shadow: 8px 8px 0 var(--ink);
      padding: 26px 28px;
      position: relative;
    }
    .masthead { border-bottom: 4px double var(--ink); padding-bottom: 12px; margin-bottom: 18px; }
    .masthead-meta {
      display: flex; justify-content: space-between; flex-wrap: wrap; gap: 8px;
      font-family: var(--mono); font-size: 12px;
      border-top: 1px solid var(--ink); border-bottom: 1px solid var(--ink);
      padding: 4px 0; margin-bottom: 10px;
    }
    .masthead-title { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
    .masthead-title h1 { margin: 0; font-family: var(--serif); font-size: clamp(32px, 5vw, 50px); font-weight: 900; letter-spacing: 0.08em; }
    .masthead-sub { font-family: var(--mono); font-size: 12px; color: var(--ink-muted); }
    .hero-panel { position: relative; border-bottom: var(--rule); padding-bottom: 18px; margin-bottom: 18px; }
    .target-kicker {
      font-family: var(--mono); font-size: 12px; background: var(--ink); color: var(--paper);
      display: inline-block; padding: 3px 8px; margin-bottom: 10px; word-break: break-all;
    }
    .headline { font-family: var(--serif); font-size: clamp(22px, 3.4vw, 32px); font-weight: 900; line-height: 1.28; margin: 0 150px 10px 0; }
    .stamp-seal {
      position: absolute; top: 6px; right: 6px; width: 132px; height: 132px;
      border: 4px solid var(--red); border-radius: 50%; color: var(--red);
      display: flex; flex-direction: column; align-items: center; justify-content: center;
      transform: rotate(-12deg); font-family: var(--serif);
      background: rgba(214,40,40,0.04); box-shadow: inset 0 0 0 2px var(--red);
    }
    .stamp-main { font-size: 22px; font-weight: 900; letter-spacing: 2px; border-top: 2px solid var(--red); border-bottom: 2px solid var(--red); padding: 2px 6px; }
    .stamp-sub { font-family: var(--mono); font-size: 10px; margin-top: 4px; font-weight: 700; }
    .kpi-strip { display: grid; grid-template-columns: repeat(3, 1fr); border: var(--rule); background: var(--paper-dark); margin-bottom: 20px; }
    .kpi-cell { padding: 12px 14px; border-right: var(--rule); }
    .kpi-cell:last-child { border-right: none; }
    .kpi-label { font-family: var(--mono); font-size: 11px; color: var(--ink-muted); }
    .kpi-val { font-family: var(--serif); font-size: 24px; font-weight: 900; margin-top: 2px; }
    .kpi-val.small { font-family: var(--sans); font-size: 14px; font-weight: 700; line-height: 1.35; }
    .slop-bar { height: 8px; border: 1px solid var(--ink); background: #fff; margin-top: 6px; }
    .slop-fill { height: 100%; background: var(--red); }
    .section-bar {
      background: var(--ink); color: var(--paper); padding: 6px 12px;
      font-family: var(--serif); font-weight: 800; font-size: 15px;
      display: flex; justify-content: space-between; align-items: center; margin: 20px 0 12px;
    }
    .section-bar .cnt { font-family: var(--mono); font-size: 11px; opacity: 0.85; }
    table.grid-table { width: 100%; border-collapse: collapse; border: var(--rule); font-size: 14px; }
    .grid-table th, .grid-table td { border: 1px solid var(--ink); padding: 8px 10px; text-align: left; vertical-align: top; }
    .grid-table th { background: var(--paper-dark); font-family: var(--mono); font-size: 12px; }
    .dim-hat { font-weight: 700; white-space: nowrap; }
    .dim-score { text-align: center !important; white-space: nowrap; font-family: var(--mono); color: var(--red); }
    .finding-card { border: var(--rule); padding: 14px 16px; margin-bottom: 12px; background: #FAF6EE; }
    .finding-head { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-bottom: 8px; }
    .finding-head h3 { margin: 0; font-family: var(--serif); font-size: 17px; font-weight: 900; }
    .sev-pill { font-family: var(--mono); font-size: 12px; font-weight: 800; padding: 2px 8px; }
    .hat-tag, .scope-tag { font-family: var(--mono); font-size: 11px; border: 1px solid var(--ink); padding: 1px 6px; background: var(--paper); }
    .roast-line { margin: 0 0 10px; font-size: 14px; }
    .proof-box { background: #181818; color: #F4EFE4; padding: 10px 12px; font-family: var(--mono); font-size: 12px; overflow-x: auto; border-left: 4px solid var(--red); }
    .proof-label { display: block; font-size: 10px; color: #FCA5A5; letter-spacing: 0.08em; margin-bottom: 4px; }
    .proof-box code { white-space: pre-wrap; word-break: break-word; }
    .shot-box { margin: 12px 0 0; border: 1px solid var(--ink); background: #fff; padding: 6px; }
    .shot-box img { width: 100%; height: auto; display: block; }
    .shot-box figcaption { font-family: var(--mono); font-size: 11px; color: var(--ink-muted); margin-top: 4px; }
    .shots-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 12px; }
    .appeal-card { border: var(--rule); padding: 12px; margin-bottom: 10px; background: #FAF6EE; }
    .appeal-round { font-family: var(--mono); font-size: 11px; font-weight: 700; margin-bottom: 6px; }
    .bubble { padding: 8px 10px; border: 1px solid var(--ink); margin-bottom: 8px; font-size: 13px; }
    .bubble.excuse { background: #FFFDF9; }
    .bubble.clapback { background: #FCE8E6; border-color: var(--red); }
    .bubble .role { display: inline-block; font-family: var(--mono); font-size: 11px; font-weight: 800; margin-right: 8px; padding: 1px 6px; background: var(--ink); color: var(--paper); }
    .bubble.clapback .role { background: var(--red); }
    .appendix-pills { display: flex; flex-wrap: wrap; gap: 8px; margin: 10px 0; }
    .appendix-pills span { border: 1px solid var(--ink); background: var(--paper-dark); padding: 3px 8px; font-family: var(--mono); font-size: 12px; }
    .limit-list { margin: 6px 0 0 18px; font-size: 13px; color: var(--ink-muted); }
    .react-box {
      max-width: 880px; margin: 18px auto 0; background: var(--paper); border: 3px solid var(--ink);
      padding: 18px 22px; display: flex; flex-direction: column; gap: 14px;
    }
    .react-row { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; justify-content: space-between; }
    .react-btns { display: flex; gap: 10px; flex-wrap: wrap; }
    .manage-drawer {
      max-width: 880px; margin: 14px auto 0; background: #FFF9EE; border: 2px dashed var(--ink); padding: 14px 20px;
    }
    .manage-controls { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; margin-top: 10px; }
    .manage-controls input {
      border: 2px solid var(--ink); padding: 6px 10px; font-family: var(--mono); font-size: 12px; min-width: 240px; flex: 1;
    }
    .cta-box {
      max-width: 880px; margin: 16px auto 0; background: var(--ink); color: var(--paper);
      padding: 18px 22px; display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 12px;
    }
    .cta-box code { background: #262626; padding: 6px 10px; font-family: var(--mono); font-size: 13px; color: #FDE68A; }
    .status-msg { font-family: var(--mono); font-size: 12px; color: var(--red); margin-top: 6px; }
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
      .top-nav, .react-box, .manage-drawer, .cta-box { display: none; }
      .newspaper { box-shadow: none; max-width: 100%; }
    }
  </style>
</head>
<body>
  <nav class="top-nav">
    <div class="nav-links">
      <a class="btn" href="/">← 黑子公开处刑墙</a>
      ${visBadge}
    </div>
    <div class="nav-links">
      <button class="btn red" id="btnExportPng">存高清判决长图</button>
      <button class="btn" id="btnCopyShare">复制分享链接</button>
    </div>
  </nav>

  <main class="newspaper" id="newspaperRoot">
    <header class="masthead">
      <div class="masthead-meta">
        <span>第 ${esc(v.editionNo)} 期 · ${esc(dateStr)}</span>
        <span>审讯模式：${esc(modeLabel)}</span>
        <span>围观人次：${esc(ctx.views)}</span>
      </div>
      <div class="masthead-title">
        <h1>黑子日报</h1>
        <span class="masthead-sub">HEIZI DAILY · EVIDENCE-ONLY VERDICT</span>
      </div>
    </header>

    <section class="hero-panel">
      <div class="target-kicker">被审判对象：${esc(v.targetLabel)} · ${targetDisplay}</div>
      <h2 class="headline">“${esc(v.oneLineVerdict)}”</h2>
      <div class="stamp-seal" aria-label="裁判公章">
        <span class="stamp-main">${esc(v.stampText)}</span>
        <span class="stamp-sub">${esc(v.overallScore.toFixed(1))} / 10</span>
      </div>
    </section>

    <section class="kpi-strip">
      <div class="kpi-cell">
        <div class="kpi-label">VERDICT SCORE // 死刑分</div>
        <div class="kpi-val" style="color:var(--red);">${esc(v.overallScore.toFixed(1))} <span style="font-size:14px;color:var(--ink);">/ 10</span></div>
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

    <section>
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

    <section>
      <div class="section-bar"><span>🧾 探针取证记录与边界</span><span class="cnt">只讲实测铁证</span></div>
      ${metricsHtml}
      ${limitationsHtml}
    </section>
  </main>

  <section class="react-box">
    <div class="react-row">
      <div>
        <strong>吃瓜裁决投票：</strong>这份黑子判决到底冤不冤？
      </div>
      <div class="react-btns">
        <button class="btn red" id="btnAccurate">👍 喷得太准 (<span id="cntAccurate">${esc(ctx.accurateVotes)}</span>)</button>
        <button class="btn" id="btnDefend">🛡️ 替作者嘴硬 (<span id="cntDefend">${esc(ctx.defendVotes)}</span>)</button>
      </div>
    </div>
    <div id="reactMsg" class="status-msg" aria-live="polite"></div>
  </section>

  <section class="manage-drawer" id="manageDrawer">
    <details id="manageDetails">
      <summary style="cursor:pointer;font-weight:800;">🔑 作者管理本份判决书（切换公开上处刑墙 / 转为私密 / 永久销毁）</summary>
      <div class="manage-controls">
        <input id="manageTokenInput" type="password" placeholder="粘贴 manageToken 管理密钥" autocomplete="off" />
        <button class="btn ink" id="btnToggleVis">${visibility === 'public' ? '🔒 转为私密 (撤下处刑墙)' : '📢 转为公开 (登上处刑墙)'}</button>
        <button class="btn red" id="btnDeleteReport">🗑️ 永久销毁本报告</button>
      </div>
      <div id="manageMsg" class="status-msg" aria-live="polite"></div>
    </details>
  </section>

  <section class="cta-box">
    <div>
      <div style="font-weight:900;font-size:16px;">不服？装一个「黑子说话」亲自喷你的项目</div>
      <div style="margin-top:6px;"><code>${esc(ctx.installCmd)}</code></div>
    </div>
    <div style="display:flex;gap:10px;flex-wrap:wrap;">
      <button class="btn" id="btnCopyInstall">复制安装命令</button>
      <a class="btn red" href="${esc(ctx.githubRepoUrl)}" target="_blank" rel="noopener noreferrer">⭐ GitHub 点 Star</a>
    </div>
  </section>

  <script nonce="${esc(ctx.cspNonce)}">
    (() => {
      const reportId = ${JSON.stringify(id)};
      const viewQuery = ${JSON.stringify(viewTokenQuery)};
      const currentVis = ${JSON.stringify(visibility)};
      const installCmd = ${JSON.stringify(ctx.installCmd)};

      // Extract #manage=<token> and immediately strip it from URL bar to avoid screenshot leaks
      const hashMatch = location.hash.match(/manage=([A-Za-z0-9_-]+)/);
      const tokenInput = document.getElementById('manageTokenInput');
      const manageDetails = document.getElementById('manageDetails');
      if (hashMatch && tokenInput) {
        tokenInput.value = hashMatch[1];
        if (manageDetails) manageDetails.open = true;
        history.replaceState(null, '', location.pathname + location.search);
      }

      document.getElementById('btnCopyShare')?.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(location.href);
          alert('分享链接已复制！');
        } catch {
          prompt('请手动复制链接：', location.href);
        }
      });

      document.getElementById('btnCopyInstall')?.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(installCmd);
          alert('安装命令已复制：' + installCmd);
        } catch {
          prompt('复制安装命令：', installCmd);
        }
      });

      async function sendReaction(kind) {
        const msgEl = document.getElementById('reactMsg');
        try {
          const res = await fetch('/api/reports/' + encodeURIComponent(reportId) + '/react' + viewQuery, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ kind }),
          });
          const data = await res.json();
          if (!res.ok) {
            if (msgEl) msgEl.textContent = data.error || '投票太快了，歇会再来';
            return;
          }
          document.getElementById('cntAccurate').textContent = String(data.accurateVotes);
          document.getElementById('cntDefend').textContent = String(data.defendVotes);
          if (msgEl) msgEl.textContent = kind === 'accurate' ? '已计入：黑子公道自在人心。' : '已计入：又多了一位嘴硬选手。';
        } catch {
          if (msgEl) msgEl.textContent = '网络请求失败';
        }
      }

      document.getElementById('btnAccurate')?.addEventListener('click', () => sendReaction('accurate'));
      document.getElementById('btnDefend')?.addEventListener('click', () => sendReaction('defend'));

      document.getElementById('btnToggleVis')?.addEventListener('click', async () => {
        const token = tokenInput?.value?.trim();
        const msgEl = document.getElementById('manageMsg');
        if (!token) {
          if (msgEl) msgEl.textContent = '请先输入 manageToken 管理密钥';
          return;
        }
        const nextVis = currentVis === 'public' ? 'private' : 'public';
        const res = await fetch('/api/reports/' + encodeURIComponent(reportId), {
          method: 'PATCH',
          headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token },
          body: JSON.stringify({ visibility: nextVis }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          if (msgEl) msgEl.textContent = data.error || '密钥错误或操作失败';
          return;
        }
        if (data.shareUrl) location.href = data.shareUrl;
        else location.reload();
      });

      document.getElementById('btnDeleteReport')?.addEventListener('click', async () => {
        const token = tokenInput?.value?.trim();
        const msgEl = document.getElementById('manageMsg');
        if (!token) {
          if (msgEl) msgEl.textContent = '请先输入 manageToken 管理密钥';
          return;
        }
        if (!confirm('确认永久销毁这份审判书及截图？销毁后不可恢复！')) return;
        const res = await fetch('/api/reports/' + encodeURIComponent(reportId), {
          method: 'DELETE',
          headers: { authorization: 'Bearer ' + token },
        });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          if (msgEl) msgEl.textContent = data.error || '销毁失败，请核对密钥';
          return;
        }
        alert('本份黑子日报已永久销毁！');
        location.href = '/';
      });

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
            '<style>' + styleText + '</style>' + clone.outerHTML + '</div></foreignObject></svg>';
          const img = new Image();
          const blob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
          const url = URL.createObjectURL(blob);
          img.onload = () => {
            const scale = 2;
            const canvas = document.createElement('canvas');
            canvas.width = w * scale;
            canvas.height = h * scale;
            const c2d = canvas.getContext('2d');
            c2d.scale(scale, scale);
            c2d.fillStyle = '#F5F0E6';
            c2d.fillRect(0, 0, w, h);
            c2d.drawImage(img, 0, 0);
            URL.revokeObjectURL(url);
            canvas.toBlob((pngBlob) => {
              if (!pngBlob) { window.print(); return; }
              const a = document.createElement('a');
              a.href = URL.createObjectURL(pngBlob);
              a.download = 'heizi-' + reportId + '.png';
              a.click();
            }, 'image/png');
          };
          img.onerror = () => { URL.revokeObjectURL(url); window.print(); };
          img.src = url;
        } catch {
          window.print();
        }
      });
    })();
  </script>
</body>
</html>`;
}
