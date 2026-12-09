import {
  hasCjk,
  LANG_SWITCH_CSS,
  MODE_LABELS_I18N,
  renderLangSwitchHtml,
  REPORT_COPY,
  SEV_META_I18N,
  translateHat,
  translateStamp,
  type Lang,
} from '../i18n';
import {
  esc,
  safeHttpUrl,
  type NormalizedVerdict,
  type ScreenshotMeta,
  type Visibility,
} from '../schema';

export const MODE_LABELS: Record<string, string> = MODE_LABELS_I18N.zh;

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
  lang: Lang;
  currentUrl: URL;
}

export function renderNewspaperPage(ctx: ReportPageContext): string {
  const { id, origin, visibility, viewTokenQuery, verdict: v, screenshots, lang, currentUrl } = ctx;
  const c = REPORT_COPY[lang];
  const modeMap = MODE_LABELS_I18N[lang];
  const sevMap = SEV_META_I18N[lang];
  const modeLabel = modeMap[v.mode] || modeMap.web;
  const dateStr = v.auditedAt.slice(0, 10);
  const stampLabel = translateStamp(v.stampText, lang);
  const langQueryForAsset = lang === 'en' ? (viewTokenQuery ? '&lang=en' : '?lang=en') : '';
  const ogImgUrl =
    screenshots.length > 0
      ? `${origin}/r/${encodeURIComponent(id)}/img/0${viewTokenQuery}`
      : `${origin}/og/${encodeURIComponent(id)}.svg${viewTokenQuery}${langQueryForAsset}`;
  const canonicalUrl = `${origin}/r/${encodeURIComponent(id)}${viewTokenQuery}`;
  const langSwitchHtml = renderLangSwitchHtml(currentUrl, lang);

  const proseIsCjk = hasCjk(v.oneLineVerdict);
  const showLangMismatch = (lang === 'en' && proseIsCjk) || (lang === 'zh' && !proseIsCjk);
  const mismatchHtml = showLangMismatch
    ? `<div class="lang-mismatch-note">${esc(c.mismatchNotice)}</div>`
    : '';

  const dimRows = v.dimensions
    .map(
      (d) => `
      <tr>
        <td class="dim-hat">${esc(translateHat(d.hat, lang))} ${esc(d.name)}</td>
        <td class="dim-score"><strong>${esc(d.score)}</strong> / 10</td>
        <td class="dim-comment">${esc(d.comment)}</td>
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
      const meta = sevMap[sev];
      const cards = list
        .map((f) => {
          const hasShot =
            typeof f.screenshotIndex === 'number' &&
            f.screenshotIndex >= 0 &&
            f.screenshotIndex < screenshots.length;
          const shotHtml = hasShot
            ? `<figure class="shot-box"><img src="/r/${encodeURIComponent(id)}/img/${f.screenshotIndex}${esc(viewTokenQuery)}" alt="${esc(f.title)}" loading="lazy" /><figcaption>${esc(c.shotCaptionPrefix)}${(f.screenshotIndex ?? 0) + 1}</figcaption></figure>`
            : '';
          return `
          <article class="finding-card">
            <div class="finding-head">
              <div class="finding-tags">
                <span class="sev-pill" style="background:${meta.bg};color:${meta.fg};">${esc(f.id)}</span>
                <span class="hat-tag">${esc(translateHat(f.hat, lang))}</span>
                ${f.scope ? `<span class="scope-tag">${esc(f.scope)}</span>` : ''}
              </div>
              <h3>${esc(f.title)}</h3>
            </div>
            <p class="roast-line"><strong>${esc(c.roastPrefix)}</strong>${esc(f.roast)}</p>
            <div class="proof-box"><span class="proof-label">${esc(c.proofLabel)}</span><code>${esc(f.proof)}</code></div>
            ${shotHtml}
          </article>`;
        })
        .join('');
      const countSuffix = lang === 'en' && list.length === 1 ? ' finding' : c.findingCountSuffix;
      return `
      <section class="sev-section">
        <div class="section-bar"><span>${meta.emoji} ${esc(meta.label)}</span><span class="cnt">${list.length}${esc(countSuffix)}</span></div>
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
      <div class="section-bar"><span>${esc(c.extraShotsTitle)}</span><span class="cnt">${extraShots.length}${esc(lang === 'en' && extraShots.length === 1 ? ' shot' : c.extraShotsCountSuffix)}</span></div>
      <div class="shots-grid">
        ${extraShots
          .map(
            (idx) =>
              `<figure class="shot-box"><img src="/r/${encodeURIComponent(id)}/img/${idx}${esc(viewTokenQuery)}" alt="${esc(c.shotCaptionPrefix)}${idx + 1}" loading="lazy" /><figcaption>${esc(c.shotCaptionPrefix)}${idx + 1}</figcaption></figure>`,
          )
          .join('')}
      </div>
    </section>`
    : '';

  const competitorsHtml = v.competitors.length
    ? `
    <section>
      <div class="section-bar"><span>${esc(c.competitorsTitle)}</span><span class="cnt">${esc(c.competitorsHint)}</span></div>
      <table class="grid-table comp-table">
        <thead><tr><th>${esc(c.thCompetitor)}</th><th>${esc(c.thAdvantage)}</th></tr></thead>
        <tbody>
          ${v.competitors
            .map((comp) => {
              const safeUrl = safeHttpUrl(comp.url);
              const nameCell = safeUrl
                ? `<a href="${esc(safeUrl)}" target="_blank" rel="noopener noreferrer">${esc(comp.name)}</a>`
                : esc(comp.name);
              return `<tr><td class="comp-name">${nameCell}</td><td class="comp-adv">${esc(comp.advantage)}</td></tr>`;
            })
            .join('')}
        </tbody>
      </table>
    </section>`
    : '';

  const appealsHtml = v.appeals.length
    ? `
    <section>
      <div class="section-bar"><span>${esc(c.appealsTitle)}</span><span class="cnt">${esc(c.appealsCountPrefix)}${v.appeals.length}${esc(lang === 'en' && v.appeals.length === 1 ? ' round' : c.appealsCountSuffix)}</span></div>
      ${v.appeals
        .map(
          (a, i) => `
        <div class="appeal-card">
          <div class="appeal-round">${esc(c.appealRoundPrefix)}${i + 1}${esc(c.appealRoundSuffix)}</div>
          <div class="bubble excuse"><span class="role">${esc(c.roleExcuse)}</span>${esc(a.excuse)}</div>
          <div class="bubble clapback"><span class="role">${esc(c.roleClapback)}</span>${esc(a.clapback)}</div>
          <div class="proof-box"><span class="proof-label">${esc(c.extraProofLabel)}</span><code>${esc(a.extraProof)}</code></div>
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
      ? `<span class="vis-pill private">${esc(c.visPrivate)}</span>`
      : `<span class="vis-pill public">${esc(c.visPublic)}</span>`;

  const backHref = lang === 'en' ? '/?lang=en' : '/?lang=zh';
  const desktopStampSize = stampLabel.length > 5 ? '15px' : '21px';

  return `<!DOCTYPE html>
<html lang="${esc(c.htmlLang)}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${esc(c.docTitlePrefix)} · ${esc(v.targetLabel)} (${esc(stampLabel)})</title>
  <link rel="icon" type="image/svg+xml" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' fill='%23D62828'/%3E%3Ctext x='32' y='46' font-size='38' text-anchor='middle' fill='%23FFF8F0' font-family='serif'%3E%E9%BB%91%3C/text%3E%3C/svg%3E" />
  ${visibility === 'private' ? '<meta name="robots" content="noindex, nofollow" />' : ''}
  <meta name="description" content="${esc(v.oneLineVerdict)}" />
  <meta property="og:type" content="article" />
  <meta property="og:title" content="[${esc(stampLabel)} ${esc(v.overallScore)}/10] ${esc(v.targetLabel)} — ${esc(c.ogSuffix)}" />
  <meta property="og:description" content="${esc(v.oneLineVerdict)}" />
  <meta property="og:url" content="${esc(canonicalUrl)}" />
  <meta property="og:image" content="${esc(ogImgUrl)}" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="[${esc(stampLabel)} ${esc(v.overallScore)}/10] ${esc(v.targetLabel)}" />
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
    html, body { max-width: 100%; overflow-x: clip; }
    body {
      margin: 0;
      padding: 18px 14px 56px;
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
      margin: 0 auto 12px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 10px;
      font-size: 13px;
    }
    .nav-main, .nav-actions {
      display: flex;
      gap: 8px;
      align-items: center;
      flex-wrap: wrap;
    }
    .label-mobile { display: none; }
    ${LANG_SWITCH_CSS}

    .btn {
      appearance: none;
      border: 2px solid var(--ink);
      background: var(--paper);
      color: var(--ink);
      font-weight: 700;
      font-size: 13px;
      padding: 7px 13px;
      min-height: 36px;
      cursor: pointer;
      text-decoration: none;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 5px;
      white-space: nowrap;
    }
    .btn.ink { background: var(--ink); color: var(--paper); }
    .btn.red { background: var(--red); color: #FFF8F0; border-color: var(--red); }

    .vis-pill { font-family: var(--mono); font-size: 11px; padding: 3px 8px; border: 1px solid var(--ink); font-weight: 700; display: inline-block; }
    .vis-pill.private { background: #111; color: #F5F0E6; }
    .vis-pill.public { background: #FCE8E6; color: var(--red); border-color: var(--red); }

    .lang-mismatch-note {
      background: #FFF9EE;
      border: 1px dashed var(--ink);
      color: var(--ink-muted);
      font-family: var(--mono);
      font-size: 11px;
      padding: 6px 10px;
      margin-bottom: 14px;
    }

    .newspaper {
      max-width: 880px;
      margin: 0 auto;
      background: var(--paper);
      border: 3px solid var(--ink);
      box-shadow: 7px 7px 0 var(--ink);
      padding: 24px 26px;
      position: relative;
    }
    .masthead { border-bottom: 4px double var(--ink); padding-bottom: 12px; margin-bottom: 18px; }
    .masthead-meta {
      display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 6px 10px;
      font-family: var(--mono); font-size: 12px;
      border-top: 1px solid var(--ink); border-bottom: 1px solid var(--ink);
      padding: 5px 0; margin-bottom: 10px;
    }
    .masthead-title { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
    .masthead-title h1 { margin: 0; font-family: var(--serif); font-size: clamp(28px, 5vw, 48px); font-weight: 900; letter-spacing: 0.06em; }
    .masthead-sub { font-family: var(--mono); font-size: 12px; color: var(--ink-muted); }
    .masthead-vis { margin-top: 8px; }

    .hero-panel { position: relative; border-bottom: var(--rule); padding-bottom: 18px; margin-bottom: 18px; }
    .target-kicker {
      font-family: var(--mono); font-size: 12px; background: var(--ink); color: var(--paper);
      display: inline-block; padding: 4px 9px; margin-bottom: 10px; overflow-wrap: anywhere; word-break: normal; max-width: 100%;
    }
    .headline { font-family: var(--serif); font-size: clamp(20px, 3.4vw, 30px); font-weight: 900; line-height: 1.3; margin: 0 156px 10px 0; word-break: break-word; }
    .stamp-seal {
      position: absolute; top: 6px; right: 4px; width: 136px; height: 136px;
      border: 4px solid var(--red); border-radius: 50%; color: var(--red);
      display: flex; flex-direction: column; align-items: center; justify-content: center;
      transform: rotate(-12deg); font-family: var(--serif);
      background: rgba(214,40,40,0.04); box-shadow: inset 0 0 0 2px var(--red);
      padding: 6px;
    }
    .stamp-main {
      font-size: ${desktopStampSize};
      font-weight: 900;
      letter-spacing: 1px;
      line-height: 1.1;
      border-top: 2px solid var(--red);
      border-bottom: 2px solid var(--red);
      padding: 3px 6px;
      white-space: nowrap;
      text-align: center;
    }
    .stamp-sub { font-family: var(--mono); font-size: 11px; margin-top: 5px; font-weight: 800; white-space: nowrap; }

    .kpi-strip { display: grid; grid-template-columns: 1fr 1fr 1.6fr; border: var(--rule); background: var(--paper-dark); margin-bottom: 20px; }
    .kpi-cell { padding: 12px 14px; border-right: var(--rule); min-width: 0; }
    .kpi-cell:last-child { border-right: none; }
    .kpi-label { font-family: var(--mono); font-size: 11px; color: var(--ink-muted); }
    .kpi-val { font-family: var(--serif); font-size: 24px; font-weight: 900; margin-top: 2px; }
    .kpi-val.small { font-family: var(--sans); font-size: 14px; font-weight: 700; line-height: 1.4; word-break: break-word; }
    .slop-bar { height: 8px; border: 1px solid var(--ink); background: #fff; margin-top: 6px; }
    .slop-fill { height: 100%; background: var(--red); }

    .section-bar {
      background: var(--ink); color: var(--paper); padding: 7px 12px;
      font-family: var(--serif); font-weight: 800; font-size: 15px;
      display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap;
      margin: 20px 0 12px;
    }
    .section-bar .cnt { font-family: var(--mono); font-size: 11px; opacity: 0.85; }

    table.grid-table { width: 100%; border-collapse: collapse; border: var(--rule); font-size: 14px; }
    .grid-table th, .grid-table td { border: 1px solid var(--ink); padding: 8px 10px; text-align: left; vertical-align: top; }
    .grid-table th { background: var(--paper-dark); font-family: var(--mono); font-size: 12px; }
    .dim-hat, .comp-name { font-weight: 700; white-space: nowrap; }
    .dim-score { text-align: center !important; white-space: nowrap; font-family: var(--mono); color: var(--red); }

    .finding-card { border: var(--rule); padding: 14px 16px; margin-bottom: 12px; background: #FAF6EE; }
    .finding-head { display: flex; flex-direction: column; gap: 7px; margin-bottom: 8px; }
    .finding-tags { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
    .finding-head h3 { margin: 0; font-family: var(--serif); font-size: 17px; font-weight: 900; line-height: 1.32; word-break: break-word; }
    .sev-pill { font-family: var(--mono); font-size: 12px; font-weight: 800; padding: 2px 8px; }
    .hat-tag, .scope-tag { font-family: var(--mono); font-size: 11px; border: 1px solid var(--ink); padding: 1px 6px; background: var(--paper); }
    .roast-line { margin: 0 0 10px; font-size: 14px; word-break: break-word; }
    .proof-box { background: #181818; color: #F4EFE4; padding: 10px 12px; font-family: var(--mono); font-size: 12px; overflow-x: auto; border-left: 4px solid var(--red); }
    .proof-label { display: block; font-size: 10px; color: #FCA5A5; letter-spacing: 0.08em; margin-bottom: 4px; }
    .proof-box code { white-space: pre-wrap; word-break: break-word; }
    .shot-box { margin: 12px 0 0; border: 1px solid var(--ink); background: #fff; padding: 6px; }
    .shot-box img { width: 100%; height: auto; display: block; }
    .shot-box figcaption { font-family: var(--mono); font-size: 11px; color: var(--ink-muted); margin-top: 4px; }
    .shots-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 260px), 1fr)); gap: 12px; }

    .appeal-card { border: var(--rule); padding: 12px; margin-bottom: 10px; background: #FAF6EE; }
    .appeal-round { font-family: var(--mono); font-size: 11px; font-weight: 700; margin-bottom: 6px; }
    .bubble { padding: 8px 10px; border: 1px solid var(--ink); margin-bottom: 8px; font-size: 13px; word-break: break-word; }
    .bubble.excuse { background: #FFFDF9; }
    .bubble.clapback { background: #FCE8E6; border-color: var(--red); }
    .bubble .role { display: inline-block; font-family: var(--mono); font-size: 11px; font-weight: 800; margin-right: 8px; padding: 1px 6px; background: var(--ink); color: var(--paper); }
    .bubble.clapback .role { background: var(--red); }
    .appendix-pills { display: flex; flex-wrap: wrap; gap: 8px; margin: 10px 0; }
    .appendix-pills span { border: 1px solid var(--ink); background: var(--paper-dark); padding: 4px 8px; font-family: var(--mono); font-size: 12px; word-break: break-word; }
    .limit-list { margin: 6px 0 0 18px; font-size: 13px; color: var(--ink-muted); padding-left: 4px; }

    .react-box {
      max-width: 880px; margin: 16px auto 0; background: var(--paper); border: 3px solid var(--ink);
      padding: 16px 20px; display: flex; flex-direction: column; gap: 12px;
    }
    .react-row { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; justify-content: space-between; }
    .react-btns { display: flex; gap: 10px; flex-wrap: wrap; }
    .manage-drawer {
      max-width: 880px; margin: 14px auto 0; background: #FFF9EE; border: 2px dashed var(--ink); padding: 14px 18px;
    }
    .manage-controls { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; margin-top: 10px; }
    .manage-controls input {
      border: 2px solid var(--ink); padding: 8px 10px; font-family: var(--mono); font-size: 13px; min-width: 200px; flex: 1;
    }
    .cta-box {
      max-width: 880px; margin: 14px auto 0; background: var(--ink); color: var(--paper);
      padding: 16px 20px; display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 12px;
    }
    .cta-cmd-wrap { min-width: 0; max-width: 100%; }
    .cta-box code {
      display: inline-block; max-width: 100%; overflow-x: auto; white-space: nowrap;
      background: #262626; padding: 6px 10px; font-family: var(--mono); font-size: 13px; color: #FDE68A;
    }
    .cta-actions { display: flex; gap: 10px; flex-wrap: wrap; }
    .status-msg { font-family: var(--mono); font-size: 12px; color: var(--red); margin-top: 4px; }

    @media (max-width: 680px) {
      body { padding: 10px 10px 44px; }
      .label-desktop { display: none; }
      .label-mobile { display: inline; }
      .top-nav { flex-direction: column; align-items: stretch; gap: 8px; margin-bottom: 10px; }
      .nav-main { justify-content: space-between; }
      .nav-actions { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
      .nav-actions .btn { width: 100%; min-height: 40px; }
      .lang-opt { min-height: 36px; padding: 0 11px; }

      .newspaper { padding: 14px 12px; border-width: 2px; box-shadow: 4px 4px 0 var(--ink); }
      .masthead-meta { font-size: 11px; }
      .masthead-title h1 { font-size: 28px; }
      .hero-panel { padding-bottom: 14px; margin-bottom: 14px; }
      .headline { margin-right: 0; font-size: 20px; }

      .stamp-seal {
        position: static;
        width: auto;
        height: auto;
        border-radius: 4px;
        display: inline-flex;
        flex-direction: row;
        align-items: center;
        gap: 10px;
        padding: 6px 14px;
        border: 3px double var(--red);
        box-shadow: none;
        transform: rotate(-2deg);
        margin: 8px 0 2px;
      }
      .stamp-main { font-size: 15px; border: none; padding: 0; letter-spacing: 1px; }
      .stamp-sub { margin-top: 0; font-size: 13px; border-left: 2px solid var(--red); padding-left: 10px; }

      .kpi-strip { grid-template-columns: 1fr 1fr; }
      .kpi-cell { padding: 10px 11px; }
      .kpi-cell.score-cell { border-right: var(--rule); border-bottom: var(--rule); }
      .kpi-cell.slop-cell { border-right: none; border-bottom: var(--rule); }
      .kpi-cell.survival-cell { grid-column: 1 / -1; border-right: none; border-bottom: none; }
      .kpi-val { font-size: 21px; }

      table.grid-table, table.grid-table tbody { display: block; width: 100%; border: none; }
      table.grid-table thead { display: none; }
      table.dim-table tr {
        display: grid;
        grid-template-columns: minmax(0, 1fr) auto;
        gap: 6px 10px;
        border: 2px solid var(--ink);
        padding: 10px 12px;
        margin-bottom: 8px;
        background: #FAF6EE;
      }
      table.dim-table td { border: none; padding: 0; }
      table.dim-table td.dim-hat { white-space: normal; word-break: break-word; font-size: 14px; }
      table.dim-table td.dim-score { text-align: right !important; font-size: 14px; }
      table.dim-table td.dim-comment {
        grid-column: 1 / -1;
        font-size: 13px;
        color: var(--ink-muted);
        padding-top: 6px;
        border-top: 1px dashed rgba(17, 17, 17, 0.28);
        word-break: break-word;
      }
      table.comp-table tr {
        display: block;
        border: 2px solid var(--ink);
        padding: 10px 12px;
        margin-bottom: 8px;
        background: #FAF6EE;
      }
      table.comp-table td { display: block; border: none; padding: 0; white-space: normal; word-break: break-word; }
      table.comp-table td.comp-adv {
        margin-top: 6px;
        padding-top: 6px;
        border-top: 1px dashed rgba(17, 17, 17, 0.28);
        font-size: 13px;
        color: var(--ink-muted);
      }

      .finding-card { padding: 12px; }
      .finding-head h3 { font-size: 16px; }
      .proof-box { padding: 8px 10px; font-size: 11px; }
      .react-box { padding: 14px 12px; border-width: 2px; }
      .react-btns { display: grid; grid-template-columns: 1fr 1fr; width: 100%; gap: 8px; }
      .react-btns .btn { width: 100%; min-height: 44px; font-size: 13px; padding: 8px; }
      .manage-drawer { padding: 12px; }
      .manage-controls { flex-direction: column; align-items: stretch; }
      .manage-controls input { min-width: 0; width: 100%; font-size: 14px; }
      .manage-controls .btn { width: 100%; min-height: 40px; }
      .cta-box { padding: 14px 12px; }
      .cta-actions { display: grid; grid-template-columns: 1fr 1fr; width: 100%; gap: 8px; }
      .cta-actions .btn { width: 100%; min-height: 42px; }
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
    <div class="nav-main">
      <a class="btn" href="${esc(backHref)}">
        <span class="label-desktop">${esc(c.backToWall)}</span>
        <span class="label-mobile">${esc(c.backShort)}</span>
      </a>
      ${langSwitchHtml}
    </div>
    <div class="nav-actions">
      <button class="btn red" id="btnExportPng" type="button">
        <span class="label-desktop">${esc(c.exportPng)}</span>
        <span class="label-mobile">${esc(c.exportShort)}</span>
      </button>
      <button class="btn" id="btnCopyShare" type="button">
        <span class="label-desktop">${esc(c.copyShare)}</span>
        <span class="label-mobile">${esc(c.copyShareShort)}</span>
      </button>
    </div>
  </nav>

  <main class="newspaper" id="newspaperRoot">
    <header class="masthead">
      <div class="masthead-meta">
        <span>${esc(c.editionPrefix)}${esc(v.editionNo)}${esc(c.editionSuffix)} · ${esc(dateStr)}</span>
        <span>${esc(c.modePrefix)}${esc(modeLabel)}</span>
        <span>${esc(c.viewsPrefix)}${esc(ctx.views)}</span>
      </div>
      <div class="masthead-title">
        <h1>${esc(c.mastheadTitle)}</h1>
        <span class="masthead-sub">${esc(c.mastheadSub)}</span>
      </div>
      <div class="masthead-vis">${visBadge}</div>
    </header>

    ${mismatchHtml}

    <section class="hero-panel">
      <div class="target-kicker">${esc(c.targetPrefix)}${esc(v.targetLabel)} · ${targetDisplay}</div>
      <h2 class="headline">“${esc(v.oneLineVerdict)}”</h2>
      <div class="stamp-seal" aria-label="${esc(c.stampAria)}">
        <span class="stamp-main">${esc(stampLabel)}</span>
        <span class="stamp-sub">${esc(v.overallScore.toFixed(1))} / 10</span>
      </div>
    </section>

    <section class="kpi-strip">
      <div class="kpi-cell score-cell">
        <div class="kpi-label">${esc(c.kpiScore)}</div>
        <div class="kpi-val" style="color:var(--red);">${esc(v.overallScore.toFixed(1))} <span style="font-size:14px;color:var(--ink);">/ 10</span></div>
      </div>
      <div class="kpi-cell slop-cell">
        <div class="kpi-label">${esc(c.kpiSlop)}</div>
        <div class="kpi-val" style="font-size:20px;">${esc(v.aiSlopIndex)}<span style="font-size:12px;">%</span></div>
        <div class="slop-bar"><div class="slop-fill" style="width:${esc(v.aiSlopIndex)}%;"></div></div>
      </div>
      <div class="kpi-cell survival-cell">
        <div class="kpi-label">${esc(c.kpiSurvival)}</div>
        <div class="kpi-val small">${esc(v.survivalTime)}</div>
      </div>
    </section>

    <section>
      <div class="section-bar"><span>${esc(c.scorecardTitle)}</span><span class="cnt">${esc(c.scorecardHint)}</span></div>
      <table class="grid-table dim-table">
        <thead><tr><th>${esc(c.thHat)}</th><th>${esc(c.thScore)}</th><th>${esc(c.thVerdict)}</th></tr></thead>
        <tbody>${dimRows}</tbody>
      </table>
    </section>

    ${findingsHtml}
    ${competitorsHtml}
    ${appealsHtml}
    ${extraShotsHtml}

    <section>
      <div class="section-bar"><span>${esc(c.probeTitle)}</span><span class="cnt">${esc(c.probeHint)}</span></div>
      ${metricsHtml}
      ${limitationsHtml}
    </section>
  </main>

  <section class="react-box">
    <div class="react-row">
      <div>
        <strong>${esc(c.reactPrompt)}</strong> ${esc(c.reactSub)}
      </div>
      <div class="react-btns">
        <button class="btn red" id="btnAccurate" type="button">${esc(c.btnAccurate)} (<span id="cntAccurate">${esc(ctx.accurateVotes)}</span>)</button>
        <button class="btn" id="btnDefend" type="button">${esc(c.btnDefend)} (<span id="cntDefend">${esc(ctx.defendVotes)}</span>)</button>
      </div>
    </div>
    <div id="reactMsg" class="status-msg" aria-live="polite"></div>
  </section>

  <section class="manage-drawer" id="manageDrawer">
    <details id="manageDetails">
      <summary style="cursor:pointer;font-weight:800;">${esc(c.manageSummary)}</summary>
      <div class="manage-controls">
        <input id="manageTokenInput" type="password" placeholder="${esc(c.managePlaceholder)}" autocomplete="off" />
        <button class="btn ink" id="btnToggleVis" type="button">${esc(visibility === 'public' ? c.toggleToPrivate : c.toggleToPublic)}</button>
        <button class="btn red" id="btnDeleteReport" type="button">${esc(c.deleteBtn)}</button>
      </div>
      <div id="manageMsg" class="status-msg" aria-live="polite"></div>
    </details>
  </section>

  <section class="cta-box">
    <div class="cta-cmd-wrap">
      <div style="font-weight:900;font-size:15px;">${esc(c.ctaTitle)}</div>
      <div style="margin-top:6px;"><code>${esc(ctx.installCmd)}</code></div>
    </div>
    <div class="cta-actions">
      <button class="btn" id="btnCopyInstall" type="button">${esc(c.copyInstall)}</button>
      <a class="btn red" href="${esc(ctx.githubRepoUrl)}" target="_blank" rel="noopener noreferrer">${esc(c.starBtn)}</a>
    </div>
  </section>

  <script nonce="${esc(ctx.cspNonce)}">
    (() => {
      const reportId = ${JSON.stringify(id)};
      const viewQuery = ${JSON.stringify(viewTokenQuery)};
      const currentVis = ${JSON.stringify(visibility)};
      const installCmd = ${JSON.stringify(ctx.installCmd)};
      const i18n = {
        copiedBtn: ${JSON.stringify(c.copiedBtn)},
        copySharePrompt: ${JSON.stringify(c.jsShareCopiedPrompt)},
        copyInstallPrompt: ${JSON.stringify(c.jsInstallPrompt)},
        voteTooFast: ${JSON.stringify(c.jsVoteTooFast)},
        voteAccurate: ${JSON.stringify(c.jsVoteAccurate)},
        voteDefend: ${JSON.stringify(c.jsVoteDefend)},
        netErr: ${JSON.stringify(c.jsNetErr)},
        missingToken: ${JSON.stringify(c.jsMissingToken)},
        toggleErr: ${JSON.stringify(c.jsToggleErr)},
        deleteConfirm: ${JSON.stringify(c.jsDeleteConfirm)},
        deleteErr: ${JSON.stringify(c.jsDeleteErr)},
        deletedAlert: ${JSON.stringify(c.jsDeletedAlert)},
      };

      // Extract #manage=<token> and immediately strip it from URL bar to avoid screenshot leaks
      const hashMatch = location.hash.match(/manage=([A-Za-z0-9_-]+)/);
      const tokenInput = document.getElementById('manageTokenInput');
      const manageDetails = document.getElementById('manageDetails');
      if (hashMatch && tokenInput) {
        tokenInput.value = hashMatch[1];
        if (manageDetails) manageDetails.open = true;
        history.replaceState(null, '', location.pathname + location.search);
      }

      function bindCopyButton(btn, getText, fallbackPrompt) {
        if (!btn) return;
        const originalHtml = btn.innerHTML;
        btn.addEventListener('click', async () => {
          const val = getText();
          try {
            await navigator.clipboard.writeText(val);
            btn.textContent = i18n.copiedBtn;
            setTimeout(() => { btn.innerHTML = originalHtml; }, 1800);
          } catch {
            prompt(fallbackPrompt, val);
          }
        });
      }

      bindCopyButton(document.getElementById('btnCopyShare'), () => location.href, i18n.copySharePrompt);
      bindCopyButton(document.getElementById('btnCopyInstall'), () => installCmd, i18n.copyInstallPrompt);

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
            if (msgEl) msgEl.textContent = data.error || i18n.voteTooFast;
            return;
          }
          document.getElementById('cntAccurate').textContent = String(data.accurateVotes);
          document.getElementById('cntDefend').textContent = String(data.defendVotes);
          if (msgEl) msgEl.textContent = kind === 'accurate' ? i18n.voteAccurate : i18n.voteDefend;
        } catch {
          if (msgEl) msgEl.textContent = i18n.netErr;
        }
      }

      document.getElementById('btnAccurate')?.addEventListener('click', () => sendReaction('accurate'));
      document.getElementById('btnDefend')?.addEventListener('click', () => sendReaction('defend'));

      document.getElementById('btnToggleVis')?.addEventListener('click', async () => {
        const token = tokenInput?.value?.trim();
        const msgEl = document.getElementById('manageMsg');
        if (!token) {
          if (msgEl) msgEl.textContent = i18n.missingToken;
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
          if (msgEl) msgEl.textContent = data.error || i18n.toggleErr;
          return;
        }
        if (data.shareUrl) location.href = data.shareUrl;
        else location.reload();
      });

      document.getElementById('btnDeleteReport')?.addEventListener('click', async () => {
        const token = tokenInput?.value?.trim();
        const msgEl = document.getElementById('manageMsg');
        if (!token) {
          if (msgEl) msgEl.textContent = i18n.missingToken;
          return;
        }
        if (!confirm(i18n.deleteConfirm)) return;
        const res = await fetch('/api/reports/' + encodeURIComponent(reportId), {
          method: 'DELETE',
          headers: { authorization: 'Bearer ' + token },
        });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          if (msgEl) msgEl.textContent = data.error || i18n.deleteErr;
          return;
        }
        alert(i18n.deletedAlert);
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
