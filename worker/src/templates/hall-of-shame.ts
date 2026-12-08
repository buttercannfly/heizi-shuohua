import { esc } from '../schema';
import { MODE_LABELS } from './newspaper';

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
}): string {
  const { rows, totalPublic, modeFilter, sortBy, githubRepoUrl, installCmd, cspNonce } = opts;

  const modes = [
    { key: 'all', label: '全部处刑' },
    { key: 'web', label: '线上网站' },
    { key: 'repo', label: 'GitHub 仓库' },
    { key: 'code', label: '代码 & PR' },
    { key: 'idea', label: '点子 & PRD' },
  ];

  const sorts = [
    { key: 'recent', label: '最新登报' },
    { key: 'lowest', label: '死刑分最低' },
    { key: 'hot', label: '吃瓜最热' },
  ];

  const modeTabs = modes
    .map((m) => {
      const active = modeFilter === m.key ? 'active' : '';
      return `<a class="tab ${active}" href="/?mode=${esc(m.key)}&sort=${esc(sortBy)}">${esc(m.label)}</a>`;
    })
    .join('');

  const sortTabs = sorts
    .map((s) => {
      const active = sortBy === s.key ? 'active' : '';
      return `<a class="tab ${active}" href="/?mode=${esc(modeFilter)}&sort=${esc(s.key)}">${esc(s.label)}</a>`;
    })
    .join('');

  const cardsHtml = rows.length
    ? rows
        .map((r) => {
          const modeLabel = MODE_LABELS[r.mode] || r.mode;
          const dateStr = String(r.created_at || '').slice(0, 10);
          return `
          <a class="shame-card" href="/r/${encodeURIComponent(r.id)}">
            <div class="card-top">
              <span class="mode-badge">${esc(modeLabel)}</span>
              <span class="stamp-mini">${esc(r.stamp_text)} · ${esc(Number(r.overall_score).toFixed(1))}/10</span>
            </div>
            <h3>${esc(r.target_label)}</h3>
            <p class="card-verdict">“${esc(r.one_line_verdict)}”</p>
            <div class="card-foot">
              <span>AI味 ${esc(r.ai_slop_index)}%</span>
              <span>👍 ${esc(r.accurate_votes)} · 🛡️ ${esc(r.defend_votes)} · 👁️ ${esc(r.views)}</span>
              <span>${esc(dateStr)}</span>
            </div>
          </a>`;
        })
        .join('')
    : `
      <div class="empty-wall">
        <h2>公开处刑墙虚位以待</h2>
        <p>目前还没有人有勇气把自己的判决书设为 <code>public</code> 贴到头版。</p>
        <p>快装一个黑子说话，把自己（或你朋友的）项目喷完转公开，抢下第 1 期头版！</p>
      </div>`;

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>黑子公开处刑墙 · 黑子日报 | 黑子说话</title>
  <meta name="description" content="全网都在教你 PUA AI，现在轮到 AI 当黑子喷醒你。黑子说话公开处刑墙：用硬铁证专治不服。" />
  <link rel="icon" type="image/svg+xml" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' fill='%23111111'/%3E%3Ctext x='32' y='46' font-size='38' text-anchor='middle' fill='%23F5F0E6' font-family='serif'%3E%E9%BB%91%3C/text%3E%3C/svg%3E" />
  <meta property="og:type" content="website" />
  <meta property="og:title" content="黑子公开处刑墙 · 黑子日报 | 黑子说话" />
  <meta property="og:description" content="全网都在教你 PUA AI，现在轮到 AI 当黑子喷醒你。用硬铁证专治不服。" />
  <meta name="twitter:card" content="summary" />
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
    body {
      margin: 0;
      padding: 24px 14px 60px;
      background: #E2DACB;
      background-image: radial-gradient(rgba(17,17,17,0.06) 1px, transparent 0);
      background-size: 16px 16px;
      color: var(--ink);
      font-family: var(--sans);
      line-height: 1.5;
    }
    .container { max-width: 1080px; margin: 0 auto; }
    .masthead {
      background: var(--paper);
      border: 3px solid var(--ink);
      box-shadow: 8px 8px 0 var(--ink);
      padding: 24px 26px;
      margin-bottom: 20px;
    }
    .meta-strip {
      display: flex; justify-content: space-between; flex-wrap: wrap; gap: 8px;
      font-family: var(--mono); font-size: 12px;
      border-top: 1px solid var(--ink); border-bottom: 1px solid var(--ink);
      padding: 4px 0; margin-bottom: 14px;
    }
    .hero-head { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 16px; }
    .hero-head h1 { margin: 0; font-family: var(--serif); font-size: clamp(32px, 5vw, 52px); font-weight: 900; letter-spacing: 0.06em; }
    .hero-sub { margin: 6px 0 0; font-size: 16px; font-weight: 700; color: var(--ink-muted); }
    .install-bar {
      margin-top: 18px; background: var(--ink); color: var(--paper);
      padding: 12px 16px; display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 10px;
    }
    .install-bar code { font-family: var(--mono); font-size: 14px; color: #FDE68A; }
    .btn {
      appearance: none; border: 2px solid var(--ink); background: var(--paper); color: var(--ink);
      font-weight: 800; font-size: 13px; padding: 7px 14px; cursor: pointer; text-decoration: none; display: inline-block;
    }
    .btn.red { background: var(--red); color: #FFF8F0; border-color: var(--red); }
    .filters {
      display: flex; justify-content: space-between; flex-wrap: wrap; gap: 12px; margin-bottom: 18px;
      background: var(--paper); border: 2px solid var(--ink); padding: 10px 14px;
    }
    .tab-group { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
    .tab {
      font-family: var(--mono); font-size: 12px; font-weight: 700; padding: 5px 10px;
      border: 1px solid var(--ink); color: var(--ink); text-decoration: none; background: var(--paper-dark);
    }
    .tab.active { background: var(--ink); color: var(--paper); }
    .wall-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(310px, 1fr)); gap: 16px; }
    .shame-card {
      display: flex; flex-direction: column; justify-content: space-between;
      background: var(--paper); border: 3px solid var(--ink); box-shadow: 5px 5px 0 var(--ink);
      padding: 16px 18px; text-decoration: none; color: var(--ink); transition: transform 0.12s ease;
    }
    .shame-card:hover { transform: translate(-2px, -2px); box-shadow: 7px 7px 0 var(--ink); }
    .card-top { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-bottom: 10px; }
    .mode-badge { font-family: var(--mono); font-size: 11px; background: var(--ink); color: var(--paper); padding: 2px 7px; }
    .stamp-mini { font-family: var(--mono); font-size: 12px; font-weight: 900; color: var(--red); border: 2px solid var(--red); padding: 1px 7px; transform: rotate(-2deg); }
    .shame-card h3 { margin: 0 0 8px; font-family: var(--serif); font-size: 20px; font-weight: 900; word-break: break-word; }
    .card-verdict { margin: 0 0 14px; font-size: 14px; color: var(--ink-muted); flex: 1; }
    .card-foot {
      border-top: 1px dashed var(--ink); padding-top: 8px;
      display: flex; justify-content: space-between; font-family: var(--mono); font-size: 11px; color: var(--ink-muted);
    }
    .empty-wall {
      grid-column: 1 / -1; background: var(--paper); border: 3px dashed var(--ink);
      padding: 40px 24px; text-align: center;
    }
    .footer-note {
      margin-top: 28px; text-align: center; font-family: var(--mono); font-size: 12px; color: var(--ink-muted);
    }
  </style>
</head>
<body>
  <div class="container">
    <header class="masthead">
      <div class="meta-strip">
        <span>黑子日报 · HEIZI HALL OF SHAME</span>
        <span>在墙公开处刑样本：${esc(totalPublic)} 份</span>
        <span>私密链接默认禁止收录，只有作者自愿公开才登报</span>
      </div>
      <div class="hero-head">
        <div>
          <h1>黑子公开处刑墙</h1>
          <p class="hero-sub">“全网都在教你 PUA AI，现在轮到 AI 当黑子喷醒你。”</p>
        </div>
        <div style="display:flex;gap:10px;flex-wrap:wrap;">
          <a class="btn red" href="${esc(githubRepoUrl)}" target="_blank" rel="noopener noreferrer">⭐ GitHub 仓库求 Star</a>
        </div>
      </div>
      <div class="install-bar">
        <div><span>一键安装全平台 Skill：</span><code>${esc(installCmd)}</code></div>
        <button class="btn" id="btnCopyCmd">复制安装命令</button>
      </div>
    </header>

    <div class="filters">
      <div class="tab-group">${modeTabs}</div>
      <div class="tab-group">${sortTabs}</div>
    </div>

    <main class="wall-grid">
      ${cardsHtml}
    </main>

    <footer class="footer-note">
      Powered by Cloudflare Workers + D1 + R2 · 开源可自部署 · <a href="${esc(githubRepoUrl)}" target="_blank" rel="noopener noreferrer">${esc(githubRepoUrl)}</a>
    </footer>
  </div>

  <script nonce="${esc(cspNonce)}">
    document.getElementById('btnCopyCmd')?.addEventListener('click', async () => {
      const cmd = ${JSON.stringify(installCmd)};
      try {
        await navigator.clipboard.writeText(cmd);
        alert('已复制：' + cmd);
      } catch {
        prompt('请手动复制：', cmd);
      }
    });
  </script>
</body>
</html>`;
}
