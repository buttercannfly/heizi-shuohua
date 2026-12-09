import { esc } from './schema';

export type Lang = 'zh' | 'en';

export const LANG_COOKIE_NAME = 'heizi_lang';

function normalizeLangTag(raw: string | null | undefined): Lang | null {
  const v = String(raw || '')
    .trim()
    .toLowerCase();
  if (!v) return null;
  if (v === 'en' || v.startsWith('en-') || v.startsWith('en_')) return 'en';
  if (v === 'zh' || v.startsWith('zh-') || v.startsWith('zh_')) return 'zh';
  return null;
}

function readCookie(request: Request, name: string): string | null {
  const header = request.headers.get('cookie') || '';
  if (!header) return null;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    if (key === name) {
      const val = part.slice(idx + 1).trim();
      try {
        return decodeURIComponent(val);
      } catch {
        return val;
      }
    }
  }
  return null;
}

function detectAcceptLanguage(request: Request): Lang {
  const header = request.headers.get('accept-language') || '';
  if (!header.trim()) return 'zh';

  const entries = header
    .split(',')
    .map((item, order) => {
      const [tagPart, ...params] = item.trim().split(';');
      let q = 1;
      for (const p of params) {
        const m = p.trim().match(/^q=([0-9.]+)$/i);
        if (m) {
          const parsed = Number(m[1]);
          if (Number.isFinite(parsed)) q = parsed;
        }
      }
      return { lang: normalizeLangTag(tagPart), q, order };
    })
    .filter((entry): entry is { lang: Lang; q: number; order: number } => entry.lang !== null && entry.q > 0)
    .sort((a, b) => (b.q !== a.q ? b.q - a.q : a.order - b.order));

  return entries[0]?.lang ?? 'zh';
}

/** Resolve UI language from ?lang query, persisted cookie, or Accept-Language header. */
export function resolveLang(request: Request, url: URL): { lang: Lang; setCookie: boolean } {
  const queryLang = normalizeLangTag(url.searchParams.get('lang'));
  if (queryLang) {
    return { lang: queryLang, setCookie: true };
  }

  const cookieLang = normalizeLangTag(readCookie(request, LANG_COOKIE_NAME));
  if (cookieLang) {
    return { lang: cookieLang, setCookie: false };
  }

  return { lang: detectAcceptLanguage(request), setCookie: false };
}

export function buildLangCookie(lang: Lang): string {
  return `${LANG_COOKIE_NAME}=${lang}; Path=/; Max-Age=31536000; SameSite=Lax`;
}

export function buildLangSwitchHref(url: URL, targetLang: Lang): string {
  const next = new URL(url.toString());
  next.searchParams.set('lang', targetLang);
  return `${next.pathname}${next.search}`;
}

export function renderLangSwitchHtml(url: URL, lang: Lang): string {
  const zhHref = buildLangSwitchHref(url, 'zh');
  const enHref = buildLangSwitchHref(url, 'en');
  return `<div class="lang-switch" role="group" aria-label="${lang === 'en' ? 'Language switch' : '中英文切换'}">
    <a class="lang-opt ${lang === 'zh' ? 'active' : ''}" href="${esc(zhHref)}" ${lang === 'zh' ? 'aria-current="true"' : ''} hreflang="zh-CN">中文</a>
    <a class="lang-opt ${lang === 'en' ? 'active' : ''}" href="${esc(enHref)}" ${lang === 'en' ? 'aria-current="true"' : ''} hreflang="en">EN</a>
  </div>`;
}

export const LANG_SWITCH_CSS = `
  .lang-switch {
    display: inline-flex;
    align-items: stretch;
    border: 2px solid var(--ink);
    background: var(--paper);
    flex-shrink: 0;
  }
  .lang-opt {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-height: 34px;
    padding: 0 11px;
    font-family: var(--mono);
    font-size: 12px;
    font-weight: 800;
    color: var(--ink);
    text-decoration: none;
    line-height: 1;
    transition: background 0.12s ease, color 0.12s ease;
  }
  .lang-opt + .lang-opt { border-left: 2px solid var(--ink); }
  .lang-opt.active { background: var(--ink); color: var(--paper); }
  .lang-opt:not(.active):hover { background: var(--paper-dark); }
`;

export function hasCjk(text: string): boolean {
  return /[\u4e00-\u9fff]/.test(String(text || ''));
}

export const MODE_LABELS_I18N: Record<Lang, Record<string, string>> = {
  zh: {
    web: '线上产品黑盒处刑',
    repo: '开源仓库验尸审讯',
    code: '本地源码 & Diff 审计',
    idea: '产品点子 / PRD 拷打',
  },
  en: {
    web: 'Live Web Black-Box Audit',
    repo: 'GitHub Repo Autopsy',
    code: 'Local Code & Diff Audit',
    idea: 'Product Idea / PRD Roast',
  },
};

export const MODE_SHORT_LABELS_I18N: Record<Lang, Record<string, string>> = {
  zh: {
    web: '线上网站',
    repo: '开源仓库',
    code: '代码审计',
    idea: '点子拷打',
  },
  en: {
    web: 'Web',
    repo: 'Repo',
    code: 'Code',
    idea: 'Idea',
  },
};

const STAMP_ZH_TO_EN: Record<string, string> = {
  '建议重开': 'REBUILD',
  '当场劝退': 'SKIP NOW',
  '留堂察看': 'PROBATION',
  '勉强及格': 'PASSABLE',
  '居然能用': 'USABLE',
};

const STAMP_EN_TO_ZH: Record<string, string> = {
  REBUILD: '建议重开',
  'SKIP NOW': '当场劝退',
  PROBATION: '留堂察看',
  PASSABLE: '勉强及格',
  USABLE: '居然能用',
};

export function translateStamp(stampText: string, lang: Lang): string {
  const raw = String(stampText || '').trim();
  if (lang === 'en') return STAMP_ZH_TO_EN[raw] || raw;
  return STAMP_EN_TO_ZH[raw.toUpperCase()] || raw;
}

const HAT_ZH_TO_EN: Record<string, string> = {
  '[挑剔客户]': '[Picky Customer]',
  '[敌对SEO]': '[Hostile SEO]',
  '[刻薄营销]': '[Brutal Growth]',
  '[信任怀疑]': '[Trust Skeptic]',
  '[竞品处刑]': '[Competitor Roast]',
  '[破坏测试]': '[Chaos Tester]',
  '[代码老炮]': '[Code Critic]',
  '[架构毒舌]': '[Arch Critic]',
  '[安全黑客]': '[Security Hacker]',
  '[毒舌VC]': '[Brutal VC]',
};

const HAT_EN_TO_ZH: Record<string, string> = Object.fromEntries(
  Object.entries(HAT_ZH_TO_EN).map(([zh, en]) => [en.toLowerCase(), zh]),
);

export function translateHat(hat: string, lang: Lang): string {
  const raw = String(hat || '').trim();
  if (lang === 'en') return HAT_ZH_TO_EN[raw] || raw;
  return HAT_EN_TO_ZH[raw.toLowerCase()] || raw;
}

export const SEV_META_I18N: Record<Lang, Record<string, { emoji: string; label: string; bg: string; fg: string }>> = {
  zh: {
    P0: { emoji: '💀', label: 'P0 · 当场劝退', bg: '#D62828', fg: '#FFF8F0' },
    P1: { emoji: '🤬', label: 'P1 · 边骂边用', bg: '#111111', fg: '#F5F0E6' },
    P2: { emoji: '🙄', label: 'P2 · 越看越廉价', bg: '#5A4A38', fg: '#FFF8F0' },
    P3: { emoji: '🧐', label: 'P3 · 鸡蛋里挑骨头', bg: '#DDD3C1', fg: '#111111' },
  },
  en: {
    P0: { emoji: '💀', label: 'P0 · Dealbreaker', bg: '#D62828', fg: '#FFF8F0' },
    P1: { emoji: '🤬', label: 'P1 · Painful Friction', bg: '#111111', fg: '#F5F0E6' },
    P2: { emoji: '🙄', label: 'P2 · Cheap Slop', bg: '#5A4A38', fg: '#FFF8F0' },
    P3: { emoji: '🧐', label: 'P3 · Nitpicks', bg: '#DDD3C1', fg: '#111111' },
  },
};

export interface HallCopy {
  htmlLang: string;
  pageTitleCloud: string;
  pageTitleWall: string;
  pageDescCloud: string;
  pageDescWall: string;
  ogTitle: string;
  topBrand: string;
  countPrefix: string;
  countSuffix: string;
  metaCloud: string;
  metaWall: string;
  title: string;
  subtitle: string;
  starBtn: string;
  starBtnShort: string;
  roastAria: string;
  roastHead: string;
  roastBadge: string;
  roastPlaceholder: string;
  roastSubmit: string;
  roastSubmitting: string;
  visPublic: string;
  visPrivate: string;
  quickLabel: string;
  stage1: string;
  stage2: string;
  stage3: string;
  stage4: string;
  doneRedirect: string;
  roastErrFallback: string;
  roastNetErr: string;
  installLabelCloud: string;
  installLabelWall: string;
  installNoteCloud: string;
  installNoteWall: string;
  copyBtn: string;
  copiedBtn: string;
  copyPromptFallback: string;
  modes: Array<{ key: string; label: string }>;
  sorts: Array<{ key: string; label: string }>;
  aiSlopLabel: string;
  emptyTitle: string;
  emptyBodyCloud: string;
  emptyBodyWall: string;
  footerCloud: string;
  footerWall: string;
  quotaFreeBadge: string;
  quotaPaidBadgePrefix: string;
  quotaPaidBadgeSuffix: string;
  quotaExhaustedBadge: string;
  restoreToggleBtn: string;
  backupCodeBtn: string;
  backupCodeSuccess: string;
  backupCodeCopy: string;
  restorePlaceholder: string;
  restoreSubmit: string;
  restoreErr: string;
  paywallTitle: string;
  paywallSub: string;
  pack5Title: string;
  pack5Price: string;
  pack5Unit: string;
  pack5Btn: string;
  pack30Tag: string;
  pack30Title: string;
  pack30Price: string;
  pack30Unit: string;
  pack30Btn: string;
  paywallPendingTip: string;
  paywallCliTip: string;
  paywallRedirecting: string;
}

export const HALL_COPY: Record<Lang, HallCopy> = {
  zh: {
    htmlLang: 'zh-CN',
    pageTitleCloud: '黑子公开处刑墙 · 黑子日报 | 云端开喷 & 开源 Skill',
    pageTitleWall: '黑子公开处刑墙 · 黑子日报 | 开源 Skill 战报墙',
    pageDescCloud: '全网都在教你 PUA AI，现在轮到 AI 当黑子喷醒你。输入网址云端开浏览器实时出《黑子日报》，或一键安装本地开源 Skill。',
    pageDescWall: '全网都在教你 PUA AI，现在轮到 AI 当黑子喷醒你。在线公开处刑墙、战报分享与投票（零托管 LLM 消耗）。',
    ogTitle: '黑子公开处刑墙 · 黑子日报 | 黑子说话',
    topBrand: '黑子日报 · HALL OF SHAME',
    countPrefix: '在墙样本：',
    countSuffix: ' 份',
    metaCloud: 'Cloudflare Browser Rendering + Workers AI 云端直喷',
    metaWall: '公开战报墙 · 零 LLM 消耗 · 投票与分享',
    title: '黑子公开处刑墙',
    subtitle: '“全网都在教你 PUA AI，现在轮到 AI 当黑子喷醒你。”',
    starBtn: '⭐ GitHub 求 Star',
    starBtnShort: '⭐ GitHub',
    roastAria: '云端在线开喷',
    roastHead: '⚡ 云端真机开喷：输入任意网址，20 秒出《黑子日报》',
    roastBadge: '云端 Chromium 实拍桌面 + 手机双图',
    roastPlaceholder: '输入要开喷的公网网址，例如 https://your-product.com',
    roastSubmit: '🔨 云端开浏览器喷它',
    roastSubmitting: '云端处刑中...',
    visPublic: '📢 公开登上处刑墙（24h 缓存秒出）',
    visPrivate: '🔒 私密链接（仅凭链接可见、不上墙）',
    quickLabel: '手痒试喷:',
    stage1: '[1/4] 正在边缘抓包 HTTP / SEO / OG / 死链与 AI 味浓度...',
    stage2: '[2/4] 正在拉起 Cloudflare 云端 Chromium 截取桌面 1440px + 手机 390px 真机图...',
    stage3: '[3/4] 黑子审判长正在核验 Console 报错与铁证，起草判决书...',
    stage4: '[4/4] 正在盖朱红公章出报并跳转...',
    doneRedirect: '✅ 判决书已签发！正在打开《黑子日报》...',
    roastErrFallback: '云端开喷失败，请检查网址或稍后再试。',
    roastNetErr: '网络请求异常，请检查连接后重试。',
    installLabelCloud: '装本地开源 Skill 解锁全部 4 模式：',
    installLabelWall: '本地安装开源 Skill（默认纯本地）：',
    installNoteCloud: '支持官网 / GitHub 仓库 / 本地代码 / PRD + 「嘴硬二审对线」',
    installNoteWall: '支持官网 / GitHub 仓库 / 本地代码 / PRD + 二审对线（托管云端直喷已关防刷 Token，源码于 worker/src/cloud 可自部署）',
    copyBtn: '复制命令',
    copiedBtn: '✓ 已复制',
    copyPromptFallback: '请手动复制：',
    modes: [
      { key: 'all', label: '全部处刑' },
      { key: 'web', label: '线上网站' },
      { key: 'repo', label: 'GitHub 仓库' },
      { key: 'code', label: '代码 & PR' },
      { key: 'idea', label: '点子 & PRD' },
    ],
    sorts: [
      { key: 'recent', label: '最新登报' },
      { key: 'lowest', label: '死刑分最低' },
      { key: 'hot', label: '吃瓜最热' },
    ],
    aiSlopLabel: 'AI味',
    emptyTitle: '公开处刑墙虚位以待',
    emptyBodyCloud: '直接在上方输入框贴一个网址抢下第 1 期头版，或安装本地开源 Skill 喷完一键公开登报！',
    emptyBodyWall: '安装本地开源 Skill 喷完任意项目后，按提示显式确认登报即可抢占第 1 期头版！',
    footerCloud: 'Powered by Cloudflare Pages + D1 + R2 + Browser Rendering + Workers AI · Open-Source & Creem Billing · ',
    footerWall: 'Powered by Cloudflare Pages + D1 + R2 · 开源可自部署（含云端直喷源码） · ',
    quotaFreeBadge: '🎁 免费试喷：剩余 1 次（每人限免 1 次）',
    quotaPaidBadgePrefix: '🔥 云端余额：剩余 ',
    quotaPaidBadgeSuffix: ' 次开喷额度',
    quotaExhaustedBadge: '🔒 免费 1 次已用完 · 需购买额度或用本地免费 CLI',
    restoreToggleBtn: '🔑 已有通行码',
    backupCodeBtn: '🔑 生成跨设备通行码',
    backupCodeSuccess: '已生成新通行码（仅展示这一次，可用于切换设备/清缓存后找回额度）：',
    backupCodeCopy: '复制通行码',
    restorePlaceholder: '输入 HZ-XXXX-XXXX-XXXX 通行码恢复额度',
    restoreSubmit: '找回额度',
    restoreErr: '通行码无效或不存在，请检查后重试。',
    paywallTitle: '💳 免费体验（1 次）已用完 — 解锁更多云端开喷',
    paywallSub: '每次含 Cloudflare 真机桌面/手机双端截屏 + 边缘探针抓包 + 黑子裁判铁证判决；也支持永远免费的本地 Skill。',
    pack5Title: '尝鲜体验包 · 5 次云端开喷',
    pack5Price: '$2.99',
    pack5Unit: '约 $0.60 / 次 · 适合个人产品自查',
    pack5Btn: 'Creem 购买 5 次 ($2.99)',
    pack30Tag: '超值推荐 · 省 45%',
    pack30Title: '专业重度包 · 30 次云端开喷',
    pack30Price: '$9.99',
    pack30Unit: '约 $0.33 / 次 · 适合连续迭代 & 批量打靶',
    pack30Btn: 'Creem 购买 30 次 ($9.99)',
    paywallPendingTip: 'Creem 商户收款通道配置即将就绪；你可先用下方本地开源 CLI 免费无限开喷！',
    paywallCliTip: '或运行 npx skills add buttercannfly/heizi-shuohua 在自己终端 100% 免费无限喷！',
    paywallRedirecting: '正在创建 Creem 安全结账页...',
  },
  en: {
    htmlLang: 'en',
    pageTitleCloud: 'Heizi Hall of Shame · Heizi Daily | Cloud Roast & Agent Skill',
    pageTitleWall: 'Heizi Hall of Shame · Heizi Daily | Evidence-Only AI Critic',
    pageDescCloud: 'Everyone teaches you to flatter AI. Now let AI roast your product with hard receipts. Audit any public URL live or install the open-source local Skill.',
    pageDescWall: 'Everyone teaches you to flatter AI. Now let AI roast your product with hard receipts. Public Hall of Shame, live verdicts & voting (zero hosted LLM burn).',
    ogTitle: 'Heizi Hall of Shame · Heizi Daily | Anti-Sycophancy Skill',
    topBrand: 'HEIZI DAILY · HALL OF SHAME',
    countPrefix: 'Public Roasts: ',
    countSuffix: '',
    metaCloud: 'Cloudflare Browser Rendering + Workers AI',
    metaWall: 'Public Hall of Shame · Zero Hosted LLM Cost · Vote & Share',
    title: 'Heizi Hall of Shame',
    subtitle: '"Enough AI sycophancy. Here is your product torn apart with hard proof."',
    starBtn: '⭐ Star on GitHub',
    starBtnShort: '⭐ GitHub',
    roastAria: 'Live cloud URL roast',
    roastHead: '⚡ Live Cloud Roast: drop a public URL, get a Heizi Daily verdict in 20s',
    roastBadge: 'Cloud Chromium desktop + mobile captures',
    roastPlaceholder: 'Enter a public URL to roast, e.g. https://your-product.com',
    roastSubmit: '🔨 Roast in Cloud',
    roastSubmitting: 'Roasting in cloud...',
    visPublic: '📢 Public on Hall of Shame (24h cached)',
    visPrivate: '🔒 Private link (unlisted, token-only)',
    quickLabel: 'Try sample:',
    stage1: '[1/4] Probing HTTP headers, SEO, OG tags, dead links & AI slop...',
    stage2: '[2/4] Launching Cloudflare Chromium for 1440px desktop + 390px mobile shots...',
    stage3: '[3/4] Chief Critic inspecting Console errors & receipts...',
    stage4: '[4/4] Stamping verdict card and redirecting...',
    doneRedirect: '✅ Verdict stamped! Opening Heizi Daily...',
    roastErrFallback: 'Cloud roast failed. Check the URL and try again.',
    roastNetErr: 'Network error. Please retry.',
    installLabelCloud: 'Install local open-source Skill (4 modes):',
    installLabelWall: 'Install local open-source Skill (100% local-first):',
    installNoteCloud: 'Supports live Websites / GitHub Repos / Local Code & PRs / PRDs + Appeals Court',
    installNoteWall: 'Audits Web / GitHub Repo / Local Code & PR / Idea + Appeals Court (hosted cloud roast disabled to guard tokens; self-host in worker/src/cloud)',
    copyBtn: 'Copy CLI',
    copiedBtn: '✓ Copied',
    copyPromptFallback: 'Copy command:',
    modes: [
      { key: 'all', label: 'All Roasts' },
      { key: 'web', label: 'Websites' },
      { key: 'repo', label: 'GitHub Repos' },
      { key: 'code', label: 'Code & PRs' },
      { key: 'idea', label: 'Ideas & PRDs' },
    ],
    sorts: [
      { key: 'recent', label: 'Newest' },
      { key: 'lowest', label: 'Lowest Score' },
      { key: 'hot', label: 'Most Voted' },
    ],
    aiSlopLabel: 'Slop',
    emptyTitle: 'The Hall of Shame awaits its next victim',
    emptyBodyCloud: 'Drop a URL above or install the local open-source Skill to claim a public slot.',
    emptyBodyWall: 'Run the local Skill on any project and pass --confirm-upload --visibility public to claim a slot.',
    footerCloud: 'Powered by Cloudflare Pages + D1 + R2 + Browser Rendering + Workers AI · Creem Powered · ',
    footerWall: 'Powered by Cloudflare Pages + D1 + R2 · Open Source (self-hostable cloud roast included) · ',
    quotaFreeBadge: '🎁 Free Trial: 1 cloud roast left (1 free per visitor)',
    quotaPaidBadgePrefix: '🔥 Cloud Credits: ',
    quotaPaidBadgeSuffix: ' left',
    quotaExhaustedBadge: '🔒 Free roast used (1/1) — top up via Creem or run CLI free',
    restoreToggleBtn: '🔑 Restore Pass',
    backupCodeBtn: '🔑 Backup Pass Code',
    backupCodeSuccess: 'New recovery pass code (shown once — save it to restore credits on any device):',
    backupCodeCopy: 'Copy Code',
    restorePlaceholder: 'Enter HZ-XXXX-XXXX-XXXX pass code',
    restoreSubmit: 'Restore Credits',
    restoreErr: 'Invalid or unknown recovery pass code.',
    paywallTitle: '💳 Your 1 free cloud roast has been used',
    paywallSub: 'Every cloud roast launches real Cloudflare Chromium desktop + mobile captures & edge probes — or run the MIT Skill locally for free forever.',
    pack5Title: 'Starter Pack · 5 Cloud Roasts',
    pack5Price: '$2.99',
    pack5Unit: '$0.60 / roast · quick landing page checks',
    pack5Btn: 'Buy 5 Roasts via Creem ($2.99)',
    pack30Tag: 'BEST VALUE · SAVE 45%',
    pack30Title: 'Pro Pack · 30 Cloud Roasts',
    pack30Price: '$9.99',
    pack30Unit: '$0.33 / roast · rapid shipping & multi-app audits',
    pack30Btn: 'Buy 30 Roasts via Creem ($9.99)',
    paywallPendingTip: 'Creem checkout is finishing merchant activation — install the free local CLI below in the meantime!',
    paywallCliTip: 'Or run npx skills add buttercannfly/heizi-shuohua locally — 100% free & unlimited.',
    paywallRedirecting: 'Opening secure Creem checkout...',
  },
};

export interface BillingSuccessCopy {
  htmlLang: string;
  pageTitle: string;
  kickerPaid: string;
  kickerPending: string;
  headingPaid: string;
  headingPending: string;
  bodyPaidPrefix: string;
  bodyPaidMiddle: string;
  bodyPaidSuffix: string;
  bodyPending: string;
  backupTitle: string;
  backupDesc: string;
  backupBtn: string;
  backupCopy: string;
  copied: string;
  backHome: string;
  errBackup: string;
}

export const BILLING_SUCCESS_COPY: Record<Lang, BillingSuccessCopy> = {
  zh: {
    htmlLang: 'zh-CN',
    pageTitle: '充值成功 · 黑子日报云端额度',
    kickerPaid: 'CREEM PAYMENT VERIFIED',
    kickerPending: 'PAYMENT STATUS PENDING',
    headingPaid: '✅ 充值到账，可以继续云端开喷！',
    headingPending: '⏳ 订单正在确认或未完成支付',
    bodyPaidPrefix: '本次已入账 +',
    bodyPaidMiddle: ' 次云端开喷额度，当前可用 Paid 余额：',
    bodyPaidSuffix: ' 次。',
    bodyPending: '未能立刻核验到 Creem 已支付状态。如刚完成付款，Webhook 通常数秒内自动入账；请刷新本页或返回首页查看余额。',
    backupTitle: '🔑 强烈建议保存跨设备通行码',
    backupDesc: '额度已绑定当前浏览器加密凭证。若需换设备、无痕模式或清缓存后找回额度，请立即点击下方按钮生成并保存通行码（仅展示一次）。',
    backupBtn: '生成并显示我的通行码',
    backupCopy: '复制通行码',
    copied: '✓ 已复制',
    backHome: '🔨 返回首页立即开喷',
    errBackup: '生成通行码失败，请先返回首页重试。',
  },
  en: {
    htmlLang: 'en',
    pageTitle: 'Payment Verified · Heizi Daily Credits',
    kickerPaid: 'CREEM PAYMENT VERIFIED',
    kickerPending: 'PAYMENT STATUS PENDING',
    headingPaid: '✅ Payment verified — cloud credits added!',
    headingPending: '⏳ Payment pending or unverified',
    bodyPaidPrefix: 'Added +',
    bodyPaidMiddle: ' cloud roast credits. Current paid balance: ',
    bodyPaidSuffix: ' roasts.',
    bodyPending: 'We could not confirm a completed Creem checkout yet. Webhooks usually settle within seconds — refresh shortly or return home.',
    backupTitle: '🔑 Save a Cross-Device Recovery Code',
    backupDesc: 'Your credits are bound to an HttpOnly signed cookie. Generate a one-time recovery code below so you can restore credits on any device or browser.',
    backupBtn: 'Generate My Recovery Code',
    backupCopy: 'Copy Code',
    copied: '✓ Copied',
    backHome: '🔨 Back to Cloud Roast',
    errBackup: 'Could not generate a recovery code right now.',
  },
};

export interface ReportCopy {
  htmlLang: string;
  docTitlePrefix: string;
  ogSuffix: string;
  backToWall: string;
  backShort: string;
  visPrivate: string;
  visPublic: string;
  exportPng: string;
  exportShort: string;
  copyShare: string;
  copyShareShort: string;
  copiedBtn: string;
  editionPrefix: string;
  editionSuffix: string;
  modePrefix: string;
  viewsPrefix: string;
  mastheadTitle: string;
  mastheadSub: string;
  targetPrefix: string;
  stampAria: string;
  kpiScore: string;
  kpiSurvival: string;
  kpiSlop: string;
  scorecardTitle: string;
  scorecardHint: string;
  thHat: string;
  thScore: string;
  thVerdict: string;
  roastPrefix: string;
  proofLabel: string;
  shotCaptionPrefix: string;
  extraShotsTitle: string;
  extraShotsCountSuffix: string;
  findingCountSuffix: string;
  competitorsTitle: string;
  competitorsHint: string;
  thCompetitor: string;
  thAdvantage: string;
  appealsTitle: string;
  appealsCountPrefix: string;
  appealsCountSuffix: string;
  appealRoundPrefix: string;
  appealRoundSuffix: string;
  roleExcuse: string;
  roleClapback: string;
  extraProofLabel: string;
  probeTitle: string;
  probeHint: string;
  reactPrompt: string;
  reactSub: string;
  btnAccurate: string;
  btnDefend: string;
  manageSummary: string;
  managePlaceholder: string;
  toggleToPrivate: string;
  toggleToPublic: string;
  deleteBtn: string;
  ctaTitle: string;
  copyInstall: string;
  starBtn: string;
  mismatchNotice: string;
  jsShareCopiedPrompt: string;
  jsInstallPrompt: string;
  jsVoteTooFast: string;
  jsVoteAccurate: string;
  jsVoteDefend: string;
  jsNetErr: string;
  jsMissingToken: string;
  jsToggleErr: string;
  jsDeleteConfirm: string;
  jsDeleteErr: string;
  jsDeletedAlert: string;
}

export const REPORT_COPY: Record<Lang, ReportCopy> = {
  zh: {
    htmlLang: 'zh-CN',
    docTitlePrefix: '黑子日报',
    ogSuffix: '黑子日报判决书',
    backToWall: '← 黑子公开处刑墙',
    backShort: '← 处刑墙',
    visPrivate: '🔒 私密链接 · 禁止收录 · 未上处刑墙',
    visPublic: '📢 已公开登报 · 黑子公开处刑墙在列',
    exportPng: '存高清判决长图',
    exportShort: '存高清长图',
    copyShare: '复制分享链接',
    copyShareShort: '复制链接',
    copiedBtn: '✓ 已复制',
    editionPrefix: '第 ',
    editionSuffix: ' 期',
    modePrefix: '审讯模式：',
    viewsPrefix: '围观人次：',
    mastheadTitle: '黑子日报',
    mastheadSub: 'HEIZI DAILY · EVIDENCE-ONLY VERDICT',
    targetPrefix: '被审判对象：',
    stampAria: '裁判公章',
    kpiScore: 'VERDICT SCORE // 死刑分',
    kpiSurvival: 'SURVIVAL TIME // 客户存活',
    kpiSlop: 'AI SLOP // 模板黑话浓度',
    scorecardTitle: '📊 残酷多维打分表',
    scorecardHint: '7 分算凑合，10 分不存在',
    thHat: '审判人格',
    thScore: '得分',
    thVerdict: '一句话毒评',
    roastPrefix: '毒舌原话：',
    proofLabel: 'HARD PROOF // 铁证',
    shotCaptionPrefix: '铁证截图 #',
    extraShotsTitle: '📸 附案真机截图',
    extraShotsCountSuffix: ' 张',
    findingCountSuffix: ' 项罪证',
    competitorsTitle: '⚔️ 竞品公开处刑台',
    competitorsHint: '没有对比就没有伤害',
    thCompetitor: '现存替代竞品',
    thAdvantage: '客观降维优势（铁证）',
    appealsTitle: '⚖️ 嘴硬二审庭审实录',
    appealsCountPrefix: '共补刀 ',
    appealsCountSuffix: ' 轮',
    appealRoundPrefix: '第 ',
    appealRoundSuffix: ' 轮对线',
    roleExcuse: '作者嘴硬',
    roleClapback: '黑子二审驳回',
    extraProofLabel: '二审新铁证',
    probeTitle: '🧾 探针取证记录与边界',
    probeHint: '只讲实测铁证',
    reactPrompt: '吃瓜裁决投票：',
    reactSub: '这份黑子判决到底冤不冤？',
    btnAccurate: '👍 喷得太准',
    btnDefend: '🛡️ 替作者嘴硬',
    manageSummary: '🔑 作者管理本份判决书（切换公开上处刑墙 / 转为私密 / 永久销毁）',
    managePlaceholder: '粘贴 manageToken 管理密钥',
    toggleToPrivate: '🔒 转为私密 (撤下处刑墙)',
    toggleToPublic: '📢 转为公开 (登上处刑墙)',
    deleteBtn: '🗑️ 永久销毁本报告',
    ctaTitle: '不服？装一个「黑子说话」亲自喷你的项目',
    copyInstall: '复制安装命令',
    starBtn: '⭐ GitHub 点 Star',
    mismatchNotice: '界面已切换为中文 · 本份判决原稿以英文撰写。',
    jsShareCopiedPrompt: '请手动复制链接：',
    jsInstallPrompt: '复制安装命令：',
    jsVoteTooFast: '投票太快了，歇会再来',
    jsVoteAccurate: '已计入：黑子公道自在人心。',
    jsVoteDefend: '已计入：又多了一位嘴硬选手。',
    jsNetErr: '网络请求失败',
    jsMissingToken: '请先输入 manageToken 管理密钥',
    jsToggleErr: '密钥错误或操作失败',
    jsDeleteConfirm: '确认永久销毁这份审判书及截图？销毁后不可恢复！',
    jsDeleteErr: '销毁失败，请核对密钥',
    jsDeletedAlert: '本份黑子日报已永久销毁！',
  },
  en: {
    htmlLang: 'en',
    docTitlePrefix: 'Heizi Daily',
    ogSuffix: 'Heizi Daily Verdict',
    backToWall: '← Hall of Shame',
    backShort: '← Wall',
    visPrivate: '🔒 Private Link · Noindex · Unlisted',
    visPublic: '📢 Public · Listed on Hall of Shame',
    exportPng: 'Save PNG Card',
    exportShort: 'Save PNG',
    copyShare: 'Copy Share Link',
    copyShareShort: 'Copy Link',
    copiedBtn: '✓ Copied',
    editionPrefix: 'ISSUE #',
    editionSuffix: '',
    modePrefix: 'Audit Mode: ',
    viewsPrefix: 'Views: ',
    mastheadTitle: 'HEIZI DAILY',
    mastheadSub: 'EVIDENCE-ONLY VERDICT · ZERO FLUFF',
    targetPrefix: 'Target: ',
    stampAria: 'Verdict Seal',
    kpiScore: 'VERDICT SCORE',
    kpiSurvival: 'GUEST SURVIVAL TIME',
    kpiSlop: 'AI SLOP INDEX',
    scorecardTitle: '📊 Brutal Scorecard',
    scorecardHint: '7/10 is barely usable · 10/10 does not exist',
    thHat: 'Critic Persona',
    thScore: 'Score',
    thVerdict: 'One-Line Verdict',
    roastPrefix: 'Brutal Roast: ',
    proofLabel: 'HARD PROOF',
    shotCaptionPrefix: 'Evidence Capture #',
    extraShotsTitle: '📸 Additional Captures',
    extraShotsCountSuffix: ' shots',
    findingCountSuffix: ' findings',
    competitorsTitle: '⚔️ Competitor Execution Table',
    competitorsHint: 'Verified alternatives beating this right now',
    thCompetitor: 'Active Competitor',
    thAdvantage: 'Verified Advantage',
    appealsTitle: '⚖️ Appeals Court Transcript',
    appealsCountPrefix: '',
    appealsCountSuffix: ' round(s)',
    appealRoundPrefix: 'Round ',
    appealRoundSuffix: '',
    roleExcuse: 'Author Excuse',
    roleClapback: 'Appeals Rejection',
    extraProofLabel: 'ADDITIONAL PROOF',
    probeTitle: '🧾 Probe Metrics & Boundaries',
    probeHint: 'Observed facts only',
    reactPrompt: 'Jury Vote:',
    reactSub: 'Did the critic nail it or go too hard?',
    btnAccurate: '👍 Nailed It',
    btnDefend: '🛡️ Defend Author',
    manageSummary: '🔑 Author Controls (Toggle Public/Private or Delete Forever)',
    managePlaceholder: 'Paste manageToken here',
    toggleToPrivate: '🔒 Make Private (Remove from Wall)',
    toggleToPublic: '📢 Publish to Hall of Shame',
    deleteBtn: '🗑️ Delete Permanently',
    ctaTitle: 'Think you can take it? Roast your own project locally',
    copyInstall: 'Copy Install CLI',
    starBtn: '⭐ Star on GitHub',
    mismatchNotice: 'UI switched to English · Original verdict prose below was authored in Chinese.',
    jsShareCopiedPrompt: 'Copy share link manually:',
    jsInstallPrompt: 'Copy install command:',
    jsVoteTooFast: 'Too many votes. Please wait a bit.',
    jsVoteAccurate: 'Counted: hard truth wins.',
    jsVoteDefend: 'Counted: one more defender in court.',
    jsNetErr: 'Network request failed.',
    jsMissingToken: 'Please enter manageToken first.',
    jsToggleErr: 'Invalid token or request failed.',
    jsDeleteConfirm: 'Permanently delete this verdict and all screenshots? This cannot be undone.',
    jsDeleteErr: 'Delete failed. Check your manageToken.',
    jsDeletedAlert: 'Verdict deleted permanently.',
  },
};

export const NOT_FOUND_COPY: Record<Lang, { htmlLang: string; title: string; heading: string; body: string; back: string }> = {
  zh: {
    htmlLang: 'zh-CN',
    title: '404 · 查无此判决书 | 黑子日报',
    heading: '404 · 查无此判决书',
    body: '该报告不存在、已被作者销毁，或为私密报告缺少有效访问口令。',
    back: '← 返回黑子公开处刑墙',
  },
  en: {
    htmlLang: 'en',
    title: '404 · Verdict Not Found | Heizi Daily',
    heading: '404 · Verdict Not Found',
    body: 'This report does not exist, was deleted by its author, or requires a valid private view token.',
    back: '← Back to Hall of Shame',
  },
};
