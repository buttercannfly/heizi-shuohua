import {
  BILLING_SUCCESS_COPY,
  type BillingSuccessCopy,
  HALL_COPY,
  LANG_SWITCH_CSS,
  MODE_SHORT_LABELS_I18N,
  renderLangSwitchHtml,
  translateStamp,
  type Lang,
} from '../i18n';
import { esc } from '../schema';

export interface HallRow {
  id: string;
  mode: string;
  target_label: string;
  overall_score: number;
  ai_slop_index: number;
  stamp_text: string;
  one_line_verdict: string;
  accurate_votes: number;
  defend_votes: number;
  views: number;
  created_at: string;
}

export function renderHallOfShamePage(opts: {
  rows: HallRow[];
  totalPublic: number;
  modeFilter: string;
  sortBy: string;
  githubRepoUrl: string;
  installCmd: string;
  cspNonce: string;
  turnstileSiteKey?: string;
  cloudRoastEnabled?: boolean;
  quota?: {
    freeRemaining: number;
    paidCredits: number;
    creemConfigured: boolean;
    availablePlans: { pack5: boolean; pack30: boolean };
  };
  lang: Lang;
  currentUrl: URL;
}): string {
  const {
    rows,
    totalPublic,
    modeFilter,
    sortBy,
    githubRepoUrl,
    installCmd,
    cspNonce,
    turnstileSiteKey,
    cloudRoastEnabled = false,
    quota = {
      freeRemaining: 1,
      paidCredits: 0,
      creemConfigured: false,
      availablePlans: { pack5: false, pack30: false },
    },
    lang,
    currentUrl,
  } = opts;

  const c = HALL_COPY[lang];
  const shortModes = MODE_SHORT_LABELS_I18N[lang];
  const langSwitchHtml = renderLangSwitchHtml(currentUrl, lang);

  const modeTabs = c.modes
    .map((m) => {
      const active = modeFilter === m.key ? 'active' : '';
      return `<a class="tab ${active}" href="/?mode=${esc(m.key)}&sort=${esc(sortBy)}&lang=${esc(lang)}">${esc(m.label)}</a>`;
    })
    .join('');

  const sortTabs = c.sorts
    .map((s) => {
      const active = sortBy === s.key ? 'active' : '';
      return `<a class="tab ${active}" href="/?mode=${esc(modeFilter)}&sort=${esc(s.key)}&lang=${esc(lang)}">${esc(s.label)}</a>`;
    })
    .join('');

  const cardsHtml = rows.length
    ? rows
        .map((r) => {
          const modeLabel = shortModes[r.mode] || r.mode;
          const stampLabel = translateStamp(r.stamp_text, lang);
          const dateStr = String(r.created_at || '').slice(0, 10);
          return `
          <a class="shame-card" href="/r/${encodeURIComponent(r.id)}">
            <div class="card-top">
              <span class="mode-badge">${esc(modeLabel)}</span>
              <span class="stamp-mini">${esc(stampLabel)} · ${esc(Number(r.overall_score).toFixed(1))}/10</span>
            </div>
            <h3>${esc(r.target_label)}</h3>
            <p class="card-verdict">“${esc(r.one_line_verdict)}”</p>
            <div class="card-foot">
              <span>${esc(c.aiSlopLabel)} ${esc(r.ai_slop_index)}%</span>
              <span>👍 ${esc(r.accurate_votes)} · 🛡️ ${esc(r.defend_votes)} · 👁️ ${esc(r.views)}</span>
              <span>${esc(dateStr)}</span>
            </div>
          </a>`;
        })
        .join('')
    : `
      <div class="empty-wall">
        <h2>${esc(c.emptyTitle)}</h2>
        <p>${esc(cloudRoastEnabled ? c.emptyBodyCloud : c.emptyBodyWall)}</p>
      </div>`;

  const activeTurnstileKey = cloudRoastEnabled ? turnstileSiteKey : '';
  const turnstileHead = activeTurnstileKey
    ? '<script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script>'
    : '';
  const turnstileWidget = activeTurnstileKey
    ? `<div class="cf-turnstile" data-sitekey="${esc(activeTurnstileKey)}" style="margin-top:10px;"></div>`
    : '';
  const pageTitle = cloudRoastEnabled ? c.pageTitleCloud : c.pageTitleWall;
  const pageDesc = cloudRoastEnabled ? c.pageDescCloud : c.pageDescWall;

  const noCreditsLeft = quota.freeRemaining <= 0 && quota.paidCredits <= 0;
  const quotaText =
    quota.paidCredits > 0
      ? `${c.quotaPaidBadgePrefix}${quota.paidCredits}${c.quotaPaidBadgeSuffix}`
      : quota.freeRemaining > 0
        ? c.quotaFreeBadge
        : c.quotaExhaustedBadge;
  const quotaStateClass =
    quota.paidCredits > 0 ? 'quota-pill paid' : quota.freeRemaining > 0 ? 'quota-pill free' : 'quota-pill empty';

  const roastBoxHtml = cloudRoastEnabled
    ? `<section class="roast-box" aria-label="${esc(c.roastAria)}">
        <div class="roast-box-head">
          <h2>${esc(c.roastHead)}</h2>
          <span class="roast-box-badge">${esc(c.roastBadge)}</span>
        </div>
        <div class="quota-strip">
          <span id="quotaBadge" class="${quotaStateClass}">${esc(quotaText)}</span>
          <div class="quota-actions">
            ${quota.paidCredits > 0 ? `<button class="link-mini" id="btnGenCode" type="button">${esc(c.backupCodeBtn)}</button>` : ''}
            <button class="link-mini" id="btnToggleRestore" type="button">${esc(c.restoreToggleBtn)}</button>
          </div>
        </div>
        <div id="backupCodeBox" class="backup-box" style="display:none;">
          <p class="backup-desc">${esc(c.backupCodeSuccess)}</p>
          <div class="backup-row">
            <code id="backupCodeText"></code>
            <button class="btn copy-btn dark" id="btnCopyBackupCode" type="button">${esc(c.backupCodeCopy)}</button>
          </div>
        </div>
        <div id="restorePanel" class="restore-panel" style="display:none;">
          <form id="restoreForm" class="restore-form">
            <input class="restore-input" id="restoreCodeInput" type="text" placeholder="${esc(c.restorePlaceholder)}" maxlength="24" required />
            <button class="btn" id="btnRestoreSubmit" type="submit">${esc(c.restoreSubmit)}</button>
          </form>
          <div id="restoreError" class="roast-error" role="alert"></div>
        </div>
        <form id="cloudRoastForm">
          <div class="roast-form-row">
            <input class="roast-input" id="roastUrlInput" type="text" placeholder="${esc(c.roastPlaceholder)}" required />
            <button class="btn red" id="btnRoastSubmit" type="submit">${esc(c.roastSubmit)}</button>
          </div>
          <div class="roast-options">
            <div class="vis-radios">
              <label><input type="radio" name="visibility" value="public" checked /> ${esc(c.visPublic)}</label>
              <label><input type="radio" name="visibility" value="private" /> ${esc(c.visPrivate)}</label>
            </div>
            <div class="quick-pills">
              <span>${esc(c.quickLabel)}</span>
              <button class="quick-pill" type="button" data-sample="https://cursor.com">cursor.com</button>
              <button class="quick-pill" type="button" data-sample="https://vercel.com">vercel.com</button>
              <button class="quick-pill" type="button" data-sample="https://resend.com">resend.com</button>
            </div>
          </div>
          ${turnstileWidget}
        </form>
        <div id="roastProgress" class="roast-progress" aria-live="polite"></div>
        <div id="roastError" class="roast-error" role="alert"></div>
        <div id="paywallPanel" class="paywall-panel" style="display:${noCreditsLeft ? 'block' : 'none'};">
          <div class="paywall-head">
            <h3>${esc(c.paywallTitle)}</h3>
            <p>${esc(c.paywallSub)}</p>
          </div>
          ${!quota.creemConfigured ? `<div class="paywall-pending">${esc(c.paywallPendingTip)}</div>` : ''}
          <div class="paywall-grid">
            <div class="plan-card">
              <div class="plan-top">
                <strong>${esc(c.pack5Title)}</strong>
                <span class="plan-price">${esc(c.pack5Price)}</span>
              </div>
              <p class="plan-unit">${esc(c.pack5Unit)}</p>
              <button class="btn buy-plan-btn" type="button" data-plan="pack5" ${!quota.availablePlans.pack5 ? 'disabled' : ''}>${esc(c.pack5Btn)}</button>
            </div>
            <div class="plan-card pro">
              <span class="plan-tag">${esc(c.pack30Tag)}</span>
              <div class="plan-top">
                <strong>${esc(c.pack30Title)}</strong>
                <span class="plan-price">${esc(c.pack30Price)}</span>
              </div>
              <p class="plan-unit">${esc(c.pack30Unit)}</p>
              <button class="btn red buy-plan-btn" type="button" data-plan="pack30" ${!quota.availablePlans.pack30 ? 'disabled' : ''}>${esc(c.pack30Btn)}</button>
            </div>
          </div>
          <p class="paywall-cli">${esc(c.paywallCliTip)}</p>
          <div id="paywallError" class="roast-error" role="alert"></div>
        </div>
      </section>`
    : '';

  return `<!DOCTYPE html>
<html lang="${esc(c.htmlLang)}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${esc(pageTitle)}</title>
  <meta name="description" content="${esc(pageDesc)}" />
  <link rel="icon" type="image/svg+xml" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' fill='%23111111'/%3E%3Ctext x='32' y='46' font-size='38' text-anchor='middle' fill='%23F5F0E6' font-family='serif'%3E%E9%BB%91%3C/text%3E%3C/svg%3E" />
  <meta property="og:type" content="website" />
  <meta property="og:title" content="${esc(c.ogTitle)}" />
  <meta property="og:description" content="${esc(pageDesc)}" />
  <meta name="twitter:card" content="summary" />
  ${turnstileHead}
  <style>
    :root {
      --paper: #F5F0E6;
      --paper-dark: #EAE2D1;
      --ink: #111111;
      --ink-muted: #4A443C;
      --red: #D62828;
      --serif: "Songti SC", "Noto Serif SC", "Source Han Serif SC", Georgia, serif;
      --sans: -apple-system, BlinkMacSystemFont, "PingFang SC", "Noto Sans SC", "Microsoft YaHei", sans-serif;
      --mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    }
    * { box-sizing: border-box; }
    html, body { max-width: 100%; overflow-x: clip; }
    body {
      margin: 0;
      padding: 20px 16px 60px;
      background: #E2DACB;
      background-image: radial-gradient(rgba(17,17,17,0.06) 1px, transparent 0);
      background-size: 16px 16px;
      color: var(--ink);
      font-family: var(--sans);
      line-height: 1.5;
    }
    .container { max-width: 1080px; margin: 0 auto; }

    .topbar {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 10px;
      margin-bottom: 12px;
    }
    .topbar-left {
      display: flex;
      align-items: center;
      gap: 8px;
      min-width: 0;
      font-family: var(--mono);
      font-size: 12px;
      font-weight: 800;
    }
    .topbar-tag {
      background: var(--ink);
      color: var(--paper);
      padding: 4px 9px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .topbar-actions {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-shrink: 0;
    }
    .label-mobile { display: none; }
    ${LANG_SWITCH_CSS}

    .masthead {
      background: var(--paper);
      border: 3px solid var(--ink);
      box-shadow: 7px 7px 0 var(--ink);
      padding: 22px 24px;
      margin-bottom: 18px;
    }
    .meta-strip {
      display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px;
      font-family: var(--mono); font-size: 12px;
      border-top: 1px solid var(--ink); border-bottom: 1px solid var(--ink);
      padding: 4px 0; margin-bottom: 14px;
    }
    .hero-head h1 {
      margin: 0;
      font-family: var(--serif);
      font-size: clamp(28px, 4.8vw, 48px);
      font-weight: 900;
      line-height: 1.15;
      letter-spacing: 0.04em;
    }
    .hero-sub { margin: 6px 0 0; font-size: 16px; font-weight: 700; color: var(--ink-muted); }

    .roast-box {
      margin-top: 16px;
      background: #FAF6EE;
      border: 3px solid var(--ink);
      padding: 16px 18px;
    }
    .roast-box-head {
      display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px; margin-bottom: 10px;
    }
    .roast-box-head h2 { margin: 0; font-family: var(--serif); font-size: 19px; font-weight: 900; }
    .roast-box-badge { font-family: var(--mono); font-size: 11px; background: var(--red); color: #FFF8F0; padding: 2px 8px; font-weight: 800; }
    .roast-form-row { display: flex; gap: 10px; flex-wrap: wrap; }
    .roast-input {
      flex: 1; min-width: 220px; padding: 11px 14px;
      border: 2px solid var(--ink); background: #FFFFFF; color: var(--ink);
      font-family: var(--mono); font-size: 14px;
    }
    .roast-options {
      margin-top: 10px; display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 10px;
      font-size: 13px;
    }
    .vis-radios { display: flex; gap: 14px; flex-wrap: wrap; align-items: center; }
    .vis-radios label { cursor: pointer; font-weight: 700; display: inline-flex; align-items: center; gap: 5px; }
    .quick-pills { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; font-family: var(--mono); font-size: 11px; }
    .quick-pill {
      border: 1px solid var(--ink); background: var(--paper-dark); color: var(--ink);
      padding: 4px 8px; cursor: pointer; font-family: var(--mono); font-size: 11px; min-height: 28px;
    }
    .roast-progress {
      margin-top: 12px; background: #181818; color: #F5F0E6;
      padding: 10px 14px; font-family: var(--mono); font-size: 12px; display: none;
      border-left: 4px solid var(--red);
    }
    .roast-error {
      margin-top: 12px; background: #FCE8E6; border: 2px solid var(--red); color: #7F1D1D;
      padding: 10px 14px; font-size: 13px; font-weight: 700; display: none;
    }
    .quota-strip {
      display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px;
      margin-bottom: 10px;
    }
    .quota-pill {
      font-family: var(--mono); font-size: 12px; font-weight: 800; padding: 4px 10px;
      border: 2px solid var(--ink);
    }
    .quota-pill.free { background: #FEF3C7; color: #78350F; }
    .quota-pill.paid { background: #DCFCE7; color: #14532D; }
    .quota-pill.empty { background: #FEE2E2; color: #7F1D1D; border-color: var(--red); }
    .quota-actions { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
    .link-mini {
      appearance: none; border: 1px solid var(--ink); background: var(--paper); color: var(--ink);
      font-family: var(--mono); font-size: 11px; font-weight: 700; padding: 4px 9px; cursor: pointer;
    }
    .link-mini:hover { background: var(--paper-dark); }
    .backup-box, .restore-panel {
      margin-bottom: 12px; padding: 10px 12px; border: 2px dashed var(--ink); background: var(--paper);
    }
    .backup-desc { margin: 0 0 8px; font-size: 12px; font-weight: 700; }
    .backup-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
    .backup-row code {
      background: var(--ink); color: #FDE68A; padding: 6px 10px; font-family: var(--mono); font-size: 14px; font-weight: 800;
    }
    .btn.copy-btn.dark { background: var(--ink); color: var(--paper); border-color: var(--ink); }
    .restore-form { display: flex; flex-wrap: wrap; gap: 8px; }
    .restore-input {
      flex: 1; min-width: 190px; padding: 8px 10px; border: 2px solid var(--ink);
      font-family: var(--mono); font-size: 13px; text-transform: uppercase; background: #FFF;
    }
    .paywall-panel {
      margin-top: 14px; padding: 14px; border: 2px solid var(--ink); background: var(--paper);
      box-shadow: 4px 4px 0 var(--ink);
    }
    .paywall-head h3 { margin: 0 0 4px; font-family: var(--serif); font-size: 17px; font-weight: 900; color: var(--red); }
    .paywall-head p { margin: 0 0 12px; font-size: 13px; color: var(--ink-muted); }
    .paywall-pending {
      margin-bottom: 10px; padding: 8px 10px; border: 1px solid #B45309; background: #FEF3C7;
      color: #78350F; font-size: 12px; font-weight: 700;
    }
    .paywall-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
    .plan-card {
      position: relative; background: #FAF6EE; border: 2px solid var(--ink); padding: 12px;
      display: flex; flex-direction: column; justify-content: space-between; gap: 8px;
    }
    .plan-card.pro { border-color: var(--red); box-shadow: 3px 3px 0 var(--red); }
    .plan-tag {
      align-self: flex-start; font-family: var(--mono); font-size: 10px; font-weight: 800;
      background: var(--red); color: #FFF8F0; padding: 2px 6px;
    }
    .plan-top { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; }
    .plan-price { font-family: var(--mono); font-size: 20px; font-weight: 900; color: var(--ink); }
    .plan-unit { margin: 0; font-family: var(--mono); font-size: 11px; color: var(--ink-muted); }
    .paywall-cli { margin: 10px 0 0; font-family: var(--mono); font-size: 12px; color: var(--ink-muted); word-break: break-word; }

    .install-bar {
      margin-top: 16px;
      background: var(--ink);
      color: var(--paper);
      padding: 12px 16px;
    }
    .install-top {
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 6px;
      margin-bottom: 8px;
    }
    .install-title { font-size: 13px; font-weight: 800; color: var(--paper); }
    .install-cmd-row {
      display: flex;
      align-items: center;
      gap: 10px;
      background: #1D1D1D;
      border: 1px solid #3A352E;
      padding: 6px 8px 6px 12px;
    }
    .install-cmd-row code {
      flex: 1;
      min-width: 0;
      font-family: var(--mono);
      font-size: 13px;
      color: #FDE68A;
      white-space: nowrap;
      overflow-x: auto;
      scrollbar-width: none;
    }
    .install-cmd-row code::-webkit-scrollbar { display: none; }
    .install-note { font-size: 12px; color: #D6CFC2; margin-top: 8px; }

    .btn {
      appearance: none; border: 2px solid var(--ink); background: var(--paper); color: var(--ink);
      font-weight: 800; font-size: 13px; padding: 7px 13px; min-height: 36px;
      cursor: pointer; text-decoration: none; display: inline-flex; align-items: center; justify-content: center; gap: 5px;
      white-space: nowrap; flex-shrink: 0;
    }
    .btn.red { background: var(--red); color: #FFF8F0; border-color: var(--red); }
    .btn.copy-btn { border-color: var(--paper); min-height: 32px; padding: 4px 12px; font-size: 12px; }
    .btn:disabled { opacity: 0.6; cursor: wait; }

    .filters {
      display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px;
      margin-bottom: 18px;
      background: var(--paper); border: 2px solid var(--ink); padding: 10px 14px;
    }
    .tab-group { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
    .tab {
      font-family: var(--mono); font-size: 12px; font-weight: 700; padding: 6px 11px; min-height: 34px;
      border: 1px solid var(--ink); color: var(--ink); text-decoration: none; background: var(--paper-dark);
      display: inline-flex; align-items: center; justify-content: center; white-space: nowrap;
    }
    .tab.active { background: var(--ink); color: var(--paper); }

    .wall-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 310px), 1fr)); gap: 16px; }
    .shame-card {
      display: flex; flex-direction: column; justify-content: space-between;
      background: var(--paper); border: 3px solid var(--ink); box-shadow: 5px 5px 0 var(--ink);
      padding: 16px 18px; text-decoration: none; color: var(--ink); transition: transform 0.12s ease;
      min-width: 0;
    }
    .shame-card:hover { transform: translate(-2px, -2px); box-shadow: 7px 7px 0 var(--ink); }
    .card-top { display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; margin-bottom: 10px; }
    .mode-badge { font-family: var(--mono); font-size: 11px; font-weight: 700; background: var(--ink); color: var(--paper); padding: 3px 8px; white-space: nowrap; }
    .stamp-mini { font-family: var(--mono); font-size: 12px; font-weight: 900; color: var(--red); border: 2px solid var(--red); padding: 1px 7px; transform: rotate(-2deg); white-space: nowrap; flex-shrink: 0; }
    .shame-card h3 { margin: 0 0 8px; font-family: var(--serif); font-size: 20px; font-weight: 900; word-break: break-word; line-height: 1.28; }
    .card-verdict {
      margin: 0 0 14px; font-size: 14px; color: var(--ink-muted); flex: 1;
      display: -webkit-box; -webkit-line-clamp: 4; -webkit-box-orient: vertical; overflow: hidden;
    }
    .card-foot {
      border-top: 1px dashed var(--ink); padding-top: 8px;
      display: flex; justify-content: space-between; flex-wrap: wrap; gap: 6px 10px;
      font-family: var(--mono); font-size: 11px; color: var(--ink-muted);
    }
    .empty-wall {
      grid-column: 1 / -1; background: var(--paper); border: 3px dashed var(--ink);
      padding: 36px 20px; text-align: center;
    }
    .footer-note {
      margin-top: 28px; text-align: center; font-family: var(--mono); font-size: 12px; color: var(--ink-muted);
      word-break: break-word;
    }

    @media (max-width: 680px) {
      body { padding: 10px 10px 44px; }
      .topbar { margin-bottom: 10px; }
      .topbar-tag { font-size: 11px; padding: 4px 7px; }
      .label-desktop { display: none; }
      .label-mobile { display: inline; }
      .btn.star-btn { min-height: 36px; padding: 0 11px; font-size: 12px; }
      .lang-opt { min-height: 36px; padding: 0 10px; font-size: 12px; }

      .masthead {
        padding: 14px 14px;
        border-width: 2px;
        box-shadow: 4px 4px 0 var(--ink);
        margin-bottom: 12px;
      }
      .meta-strip { font-size: 11px; margin-bottom: 10px; padding: 3px 0; }
      .meta-extra { display: none; }
      .hero-head h1 { font-size: clamp(24px, 7.5vw, 34px); }
      .hero-sub { font-size: 14px; line-height: 1.45; }

      .roast-box { padding: 12px; border-width: 2px; }
      .roast-form-row { flex-direction: column; }
      .roast-input { width: 100%; min-width: 0; font-size: 16px; }
      .paywall-grid { grid-template-columns: 1fr; }
      .restore-input { width: 100%; min-width: 0; font-size: 16px; }

      .install-bar { margin-top: 12px; padding: 10px 11px; }
      .install-top { margin-bottom: 6px; }
      .install-title { font-size: 12px; }
      .install-cmd-row { padding: 5px 6px 5px 10px; }
      .install-cmd-row code { font-size: 12px; }
      .install-note { font-size: 11px; line-height: 1.4; margin-top: 6px; }

      .filters { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; padding: 10px; margin-bottom: 12px; }
      .tab-group.modes {
        width: 100%;
        min-width: 0;
        max-width: 100%;
        flex-wrap: nowrap;
        overflow-x: auto;
        gap: 6px;
        scrollbar-width: none;
        -webkit-overflow-scrolling: touch;
      }
      .tab-group.modes::-webkit-scrollbar { display: none; }
      .tab-group.modes .tab { flex: 0 0 auto; min-height: 36px; padding: 0 12px; }
      .tab-group.sorts {
        width: 100%;
        min-width: 0;
        max-width: 100%;
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 6px;
      }
      .tab-group.sorts .tab { min-height: 36px; padding: 0 6px; font-size: 11px; overflow: hidden; text-overflow: ellipsis; }

      .wall-grid { grid-template-columns: 1fr; gap: 12px; }
      .shame-card { border-width: 2px; box-shadow: 4px 4px 0 var(--ink); padding: 14px 14px; }
      .shame-card h3 { font-size: 18px; }
      .card-verdict { font-size: 13px; margin-bottom: 10px; -webkit-line-clamp: 3; }
      .footer-note { font-size: 11px; margin-top: 22px; }
    }
  </style>
</head>
<body>
  <div class="container">
    <div class="topbar">
      <div class="topbar-left">
        <span class="topbar-tag">${lang === 'en' ? 'HEIZI DAILY' : '黑子日报'}</span>
      </div>
      <div class="topbar-actions">
        ${langSwitchHtml}
        <a class="btn red star-btn" href="${esc(githubRepoUrl)}" target="_blank" rel="noopener noreferrer">
          <span class="label-desktop">${esc(c.starBtn)}</span>
          <span class="label-mobile">${esc(c.starBtnShort)}</span>
        </a>
      </div>
    </div>

    <header class="masthead">
      <div class="meta-strip">
        <span>${esc(c.topBrand)}</span>
        <span>${esc(c.countPrefix)}${esc(totalPublic)}${esc(c.countSuffix)}</span>
        <span class="meta-extra">${esc(cloudRoastEnabled ? c.metaCloud : c.metaWall)}</span>
      </div>
      <div class="hero-head">
        <h1>${esc(c.title)}</h1>
        <p class="hero-sub">${esc(c.subtitle)}</p>
      </div>

      ${roastBoxHtml}

      <div class="install-bar">
        <div class="install-top">
          <span class="install-title">${esc(cloudRoastEnabled ? c.installLabelCloud : c.installLabelWall)}</span>
        </div>
        <div class="install-cmd-row">
          <code>${esc(installCmd)}</code>
          <button class="btn copy-btn" id="btnCopyCmd" type="button">${esc(c.copyBtn)}</button>
        </div>
        <div class="install-note">${esc(cloudRoastEnabled ? c.installNoteCloud : c.installNoteWall)}</div>
      </div>
    </header>

    <div class="filters">
      <div class="tab-group modes">${modeTabs}</div>
      <div class="tab-group sorts">${sortTabs}</div>
    </div>

    <main class="wall-grid">
      ${cardsHtml}
    </main>

    <footer class="footer-note">
      ${esc(cloudRoastEnabled ? c.footerCloud : c.footerWall)}<a href="${esc(githubRepoUrl)}" target="_blank" rel="noopener noreferrer">${esc(githubRepoUrl)}</a>
    </footer>
  </div>

  <script nonce="${esc(cspNonce)}">
    const copyBtn = document.getElementById('btnCopyCmd');
    const defaultCopyLabel = ${JSON.stringify(c.copyBtn)};
    const copiedLabel = ${JSON.stringify(c.copiedBtn)};
    const copyPrompt = ${JSON.stringify(c.copyPromptFallback)};
    copyBtn?.addEventListener('click', async () => {
      const cmd = ${JSON.stringify(installCmd)};
      try {
        await navigator.clipboard.writeText(cmd);
        copyBtn.textContent = copiedLabel;
        setTimeout(() => { copyBtn.textContent = defaultCopyLabel; }, 1800);
      } catch {
        prompt(copyPrompt, cmd);
      }
    });
${
  cloudRoastEnabled
    ? `
    document.querySelectorAll('.quick-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        const input = document.getElementById('roastUrlInput');
        if (input) input.value = btn.getAttribute('data-sample') || '';
      });
    });

    const form = document.getElementById('cloudRoastForm');
    form?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const input = document.getElementById('roastUrlInput');
      const submitBtn = document.getElementById('btnRoastSubmit');
      const prog = document.getElementById('roastProgress');
      const errBox = document.getElementById('roastError');
      const rawUrl = input?.value?.trim() || '';
      if (!rawUrl) return;

      const visEl = document.querySelector('input[name="visibility"]:checked');
      const visibility = visEl ? visEl.value : 'public';
      const tsInput = document.querySelector('input[name="cf-turnstile-response"]');
      const turnstileToken = tsInput ? tsInput.value : '';

      if (errBox) { errBox.style.display = 'none'; errBox.textContent = ''; }
      if (prog) {
        prog.style.display = 'block';
        prog.textContent = ${JSON.stringify(c.stage1)};
      }
      if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = ${JSON.stringify(c.roastSubmitting)}; }

      const stages = [
        ${JSON.stringify(c.stage2)},
        ${JSON.stringify(c.stage3)},
        ${JSON.stringify(c.stage4)},
      ];
      let stepIdx = 0;
      const timer = setInterval(() => {
        if (prog && stepIdx < stages.length) {
          prog.textContent = stages[stepIdx++];
        }
      }, 3800);

      try {
        const res = await fetch('/api/roast', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ url: rawUrl, visibility, turnstileToken, lang: ${JSON.stringify(lang)} }),
        });
        const data = await res.json().catch(() => ({}));
        clearInterval(timer);

        if (!res.ok) {
          if (prog) prog.style.display = 'none';
          if (res.status === 402 || data.code === 'PAYMENT_REQUIRED') {
            const pw = document.getElementById('paywallPanel');
            if (pw) pw.style.display = 'block';
            const badge = document.getElementById('quotaBadge');
            if (badge) {
              badge.className = 'quota-pill empty';
              badge.textContent = ${JSON.stringify(c.quotaExhaustedBadge)};
            }
          }
          if (errBox) {
            errBox.style.display = 'block';
            errBox.textContent = data.error || ${JSON.stringify(c.roastErrFallback)};
          }
          return;
        }
        if (prog) prog.textContent = ${JSON.stringify(c.doneRedirect)};
        location.href = data.manageUrl || data.shareUrl;
      } catch {
        clearInterval(timer);
        if (prog) prog.style.display = 'none';
        if (errBox) {
          errBox.style.display = 'block';
          errBox.textContent = ${JSON.stringify(c.roastNetErr)};
        }
      } finally {
        if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = ${JSON.stringify(c.roastSubmit)}; }
      }
    });

    document.getElementById('btnToggleRestore')?.addEventListener('click', () => {
      const panel = document.getElementById('restorePanel');
      if (panel) panel.style.display = panel.style.display === 'none' ? 'block' : 'none';
    });

    document.getElementById('restoreForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const input = document.getElementById('restoreCodeInput');
      const errEl = document.getElementById('restoreError');
      const code = input?.value?.trim() || '';
      if (!code) return;
      if (errEl) { errEl.style.display = 'none'; errEl.textContent = ''; }
      try {
        const res = await fetch('/api/billing/restore', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ code }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          if (errEl) {
            errEl.style.display = 'block';
            errEl.textContent = data.error || ${JSON.stringify(c.restoreErr)};
          }
          return;
        }
        location.reload();
      } catch {
        if (errEl) {
          errEl.style.display = 'block';
          errEl.textContent = ${JSON.stringify(c.roastNetErr)};
        }
      }
    });

    document.getElementById('btnGenCode')?.addEventListener('click', async () => {
      const box = document.getElementById('backupCodeBox');
      const textEl = document.getElementById('backupCodeText');
      try {
        const res = await fetch('/api/billing/recovery-code', { method: 'POST' });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data.recoveryCode && box && textEl) {
          textEl.textContent = data.recoveryCode;
          box.style.display = 'block';
        }
      } catch {
        // ignore network hiccup
      }
    });

    document.getElementById('btnCopyBackupCode')?.addEventListener('click', async () => {
      const textEl = document.getElementById('backupCodeText');
      const btn = document.getElementById('btnCopyBackupCode');
      const code = textEl?.textContent?.trim() || '';
      if (!code) return;
      try {
        await navigator.clipboard.writeText(code);
        if (btn) btn.textContent = ${JSON.stringify(c.copiedBtn)};
      } catch {
        prompt(${JSON.stringify(c.copyPromptFallback)}, code);
      }
    });

    document.querySelectorAll('.buy-plan-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const planCode = btn.getAttribute('data-plan') || 'pack5';
        const pwErr = document.getElementById('paywallError');
        if (pwErr) { pwErr.style.display = 'none'; pwErr.textContent = ''; }
        const origText = btn.textContent;
        btn.disabled = true;
        btn.textContent = ${JSON.stringify(c.paywallRedirecting)};
        try {
          const res = await fetch('/api/billing/checkout', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ planCode, lang: ${JSON.stringify(lang)} }),
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok || !data.checkoutUrl) {
            if (pwErr) {
              pwErr.style.display = 'block';
              pwErr.textContent = data.error || ${JSON.stringify(c.paywallPendingTip)};
            }
            btn.disabled = false;
            btn.textContent = origText;
            return;
          }
          location.href = data.checkoutUrl;
        } catch {
          if (pwErr) {
            pwErr.style.display = 'block';
            pwErr.textContent = ${JSON.stringify(c.roastNetErr)};
          }
          btn.disabled = false;
          btn.textContent = origText;
        }
      });
    });`
    : ''
}
  </script>
</body>
</html>`;
}

export function renderBillingSuccessPage(opts: {
  verified: boolean;
  addedCredits: number;
  paidCredits: number;
  hasPassCookie: boolean;
  cspNonce: string;
  lang: Lang;
  currentUrl: URL;
}): string {
  const { verified, addedCredits, paidCredits, hasPassCookie, cspNonce, lang, currentUrl } = opts;
  const c: BillingSuccessCopy = BILLING_SUCCESS_COPY[lang];

  return `<!DOCTYPE html>
<html lang="${esc(c.htmlLang)}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="robots" content="noindex, nofollow" />
  <title>${esc(c.pageTitle)}</title>
  <style>
    :root { --paper:#F5F0E6; --ink:#111111; --red:#D62828; --mono:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace; }
    * { box-sizing: border-box; }
    body { margin:0; padding:24px 16px; background:#E2DACB; color:var(--ink); font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Noto Sans SC",sans-serif; min-height:100vh; display:flex; align-items:center; justify-content:center; }
    .card { max-width:580px; width:100%; background:var(--paper); border:3px solid var(--ink); box-shadow:7px 7px 0 var(--ink); padding:24px 22px; }
    .top { display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:14px; }
    .kicker { font-family:var(--mono); font-size:12px; font-weight:800; background:${verified ? '#14532D' : 'var(--red)'}; color:#FFF8F0; padding:3px 9px; }
    h1 { margin:0 0 10px; font-size:clamp(22px,4.5vw,28px); }
    p { margin:0 0 14px; font-size:14px; color:#3F3A32; line-height:1.55; }
    .backup-card { border:2px dashed var(--ink); background:#FAF6EE; padding:14px; margin:16px 0; }
    .backup-card h2 { margin:0 0 6px; font-size:15px; }
    .code-row { display:none; align-items:center; flex-wrap:wrap; gap:8px; margin-top:10px; }
    .code-row code { background:var(--ink); color:#FDE68A; padding:7px 12px; font-family:var(--mono); font-size:15px; font-weight:900; }
    .btn { appearance:none; border:2px solid var(--ink); background:var(--ink); color:var(--paper); font-weight:800; font-size:14px; padding:10px 16px; text-decoration:none; display:inline-block; cursor:pointer; }
    .btn.red { background:var(--red); border-color:var(--red); color:#FFF8F0; }
    .btn.light { background:var(--paper); color:var(--ink); }
    .err { color:var(--red); font-weight:700; font-size:13px; margin-top:8px; display:none; }
    ${LANG_SWITCH_CSS}
  </style>
</head>
<body>
  <main class="card">
    <div class="top">
      <span class="kicker">${esc(verified ? c.kickerPaid : c.kickerPending)}</span>
      ${renderLangSwitchHtml(currentUrl, lang)}
    </div>
    <h1>${esc(verified ? c.headingPaid : c.headingPending)}</h1>
    <p>${esc(verified ? `${c.bodyPaidPrefix}${addedCredits}${c.bodyPaidMiddle}${paidCredits}${c.bodyPaidSuffix}` : c.bodyPending)}</p>

    ${hasPassCookie ? `<section class="backup-card">
      <h2>${esc(c.backupTitle)}</h2>
      <p>${esc(c.backupDesc)}</p>
      <button class="btn light" id="btnGenSuccessCode" type="button">${esc(c.backupBtn)}</button>
      <div class="code-row" id="successCodeRow">
        <code id="successCodeText"></code>
        <button class="btn light" id="btnCopySuccessCode" type="button">${esc(c.backupCopy)}</button>
      </div>
      <div class="err" id="successCodeErr"></div>
    </section>` : ''}

    <a class="btn red" href="/?lang=${esc(lang)}">${esc(c.backHome)}</a>
  </main>

  <script nonce="${esc(cspNonce)}">
    document.getElementById('btnGenSuccessCode')?.addEventListener('click', async () => {
      const row = document.getElementById('successCodeRow');
      const codeEl = document.getElementById('successCodeText');
      const errEl = document.getElementById('successCodeErr');
      if (errEl) { errEl.style.display = 'none'; errEl.textContent = ''; }
      try {
        const res = await fetch('/api/billing/recovery-code', { method: 'POST' });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.recoveryCode) {
          if (errEl) { errEl.style.display = 'block'; errEl.textContent = data.error || ${JSON.stringify(c.errBackup)}; }
          return;
        }
        if (codeEl && row) {
          codeEl.textContent = data.recoveryCode;
          row.style.display = 'flex';
        }
      } catch {
        if (errEl) { errEl.style.display = 'block'; errEl.textContent = ${JSON.stringify(c.errBackup)}; }
      }
    });

    document.getElementById('btnCopySuccessCode')?.addEventListener('click', async () => {
      const code = document.getElementById('successCodeText')?.textContent?.trim() || '';
      const btn = document.getElementById('btnCopySuccessCode');
      if (!code) return;
      try {
        await navigator.clipboard.writeText(code);
        if (btn) btn.textContent = ${JSON.stringify(c.copied)};
      } catch {
        // ignore clipboard denial
      }
    });
  </script>
</body>
</html>`;
}
