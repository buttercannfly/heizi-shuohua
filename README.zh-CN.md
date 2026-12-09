<div align="center">

# 📰 黑子说话 (`heizi-shuohua`)

**“全网都在教你 PUA AI，现在轮到 AI 当黑子喷醒你。”**

拒绝 AI 舔狗综合征 · 只拿实测铁证说话 · 支持 **嘴硬二审对线** · **默认 100% 纯本地零上传**，一键生成 **《黑子日报》复古判决长图 + 可选 Cloudflare 处刑墙**

[![License: MIT](https://img.shields.io/badge/License-MIT-111111?style=flat-square)](./LICENSE)
[![CI](https://github.com/buttercannfly/heizi-shuohua/actions/workflows/ci.yml/badge.svg)](https://github.com/buttercannfly/heizi-shuohua/actions/workflows/ci.yml)
[![GitHub Stars](https://img.shields.io/github/stars/buttercannfly/heizi-shuohua?style=flat-square&color=D62828)](https://github.com/buttercannfly/heizi-shuohua/stargazers)
[![Agent Skills](https://img.shields.io/badge/Agent_Skills-Claude_Code_%7C_Cursor_%7C_Codex_%7C_Antigravity-111111?style=flat-square)](#-30-秒极速安装)
[![Hall of Shame](https://img.shields.io/badge/Cloudflare-%E9%BB%91%E5%AD%90%E5%85%AC%E5%BC%80%E5%A4%84%E5%88%91%E5%A2%99-B45309?style=flat-square)](https://heizi-shuohua.pages.dev/)

**[English](./README.md) · [简体中文](./README.zh-CN.md) · [🌐 在线黑子公开处刑墙](https://heizi-shuohua.pages.dev/) · [🔥 丢出你的网站/仓库求处刑](https://github.com/buttercannfly/heizi-shuohua/issues/new?template=roast-me.md) · [Cloudflare 自部署](./docs/DEPLOY-CLOUDFLARE.md)**

</div>

---

## ⚡ 30 秒极速安装

兼容 **Claude Code / Cursor / Codex CLI / Antigravity / OpenClaw**：

```bash
npx skills add buttercannfly/heizi-shuohua
```

<details>
<summary>或手动克隆复制安装</summary>

```bash
git clone https://github.com/buttercannfly/heizi-shuohua.git
cp -r heizi-shuohua/skills/heizi-shuohua ~/.claude/skills/       # Claude Code
cp -r heizi-shuohua/skills/heizi-shuohua ~/.cursor/skills/       # Cursor
cp -r heizi-shuohua/skills/heizi-shuohua ~/.codex/skills/        # Codex CLI
cp -r heizi-shuohua/skills/heizi-shuohua ~/.gemini/config/skills/ # Antigravity
```

</details>

**装完直接对你的 AI 喊话**：
- *“黑子说话，纯黑盒喷一下我的站：https://your-app.com”*
- *“开喷这个开源仓库：https://github.com/owner/repo”*
- *“别当舔狗，用黑子说话把 `./src` 喷醒”*
- *“毒舌评测下这个产品点子：[贴一段 PRD / 文案]”*

> 💡 没空配置？也可以直接在 **[🔥 Issues · Roast Me 投递区](https://github.com/buttercannfly/heizi-shuohua/issues/new?template=roast-me.md)** 甩出你的海外网站或仓库链接，看黑子把你按在地上摩擦。

---

## 🏆 最新公开处刑墙海外战果（全部纯黑盒实测）

| 被审判产品 | 公章定级 | 抓包 / 真机实锤硬伤（零臆测） | 在线报告 |
| :--- | :---: | :--- | :---: |
| **Supabase (`supabase.com`)** | 勉强及格 **6.5** | 并列海外开发工具榜首，但冷访首屏与游客交互仍有真实摩擦 | [看报告 ↗](https://heizi-shuohua.pages.dev/r/ag4ksmmbr2) |
| **simpl. (`itsimpl.com`)** | 勉强及格 **6.5** | 409KB 轻载 + 满配 HSTS/CSP/XCTO/XFO，但 `/apply` + GA4 全站零隐私/条款、`12/16` 缺 `alt`、`founder.webp` 重复拉取 | [看报告 ↗](https://heizi-shuohua.pages.dev/r/hk6nxan6d7) |
| **Resend (`resend.com`)** | 勉强及格 **6.1** | 暗黑质感与 `73/73` 全图 `alt` 过关，但生产 CSP 泄漏 AWS 账号 **`961341540729`** 且放行 `'unsafe-eval'`、无授权跑 FingerprintJS + PostHog 录屏、冷载 **`4,383 KB`**、零 `<main>`/`<nav>` | [看报告 ↗](https://heizi-shuohua.pages.dev/r/2bj2bnwcxr) |
| **Linear (`linear.app`)** | 留堂察看 **5.7** | A11y **`85/100`**（手机菜单无 `aria-label`、11 控件仅 `14px` 高、390px 文案右裁）· Soft-404 `200` · `250` 请求 | [看报告 ↗](https://heizi-shuohua.pages.dev/r/6bbtp4t24d) |
| **Work at AI Lab (`workatailab.com`)** | 留堂察看 **5.6** | 单页裸 HTML 重 **`1.24 MB`** (`897ms` TTFB) · `15/15` Logo 缺 `alt` · 四大安全头 `0/4` + PostHog 录屏 · `80` 处 `<44px` | [看报告 ↗](https://heizi-shuohua.pages.dev/r/5kf543thrd) |
| **Cursor (`cursor.com`)** | 留堂察看 **5.5** | **`15,261B` CSP** 泄漏内网桶并撑崩 Node `fetch()` · Soft-404 返回 `200` · `17/17` 图缺 `alt` | [看报告 ↗](https://heizi-shuohua.pages.dev/r/af6c6gpdf5) |
| **heizi-shuohua（本尊自黑）** | 留堂察看 **5.4** | `14` 文件 `0` 单测 · `909` 行上帝脚本 · `13` 处空 `catch {}`（已被骂醒补齐 CI） | [看报告 ↗](https://heizi-shuohua.pages.dev/r/nja2zqa9n3) |
| **Devin (`devin.ai`)** | 留堂察看 **5.4** | 首页裸 HTML **`1.89 MB`** · 零 CSP + `15` Cookie + 冷访 **`401`**/ORB 报错 · **`181/311`** 缺 `alt` + 禁缩放 · 390px 演示右裁 | [看报告 ↗](https://heizi-shuohua.pages.dev/r/e0vyaevjmr) |
| **n8n (`n8n.io`)** | 留堂察看 **5.2** | **`HSTS: max-age=0`**（相当于关闭）· Report-Only CSP 泄漏 **`internal.n8n.cloud`** 并报 60+ 违规 · `282` 请求 · `65/77` 缺 `alt` · 无 `<main>` | [看报告 ↗](https://heizi-shuohua.pages.dev/r/0rfvjbck7d) |
| **Bolt.new (`bolt.new`)** | 留堂察看 **5.2** | Agentic Browsing 仅 `33/100` · 忘写 `<main>` · 游客冷访问 Console 爆 `401` + FedCM 错误 · `31` Cookie (`3.54MB`) | [看报告 ↗](https://heizi-shuohua.pages.dev/r/92d9hh67fg) |
| **Base44 (`base44.com`)** | 留堂察看 **5.2** | 冷载 `150` 请求 / `33` 域 / `22` Cookie · 零 CSP/XCTO/XFO · Tapad ORB 报错 · `36/47` 图缺 `alt` | [看报告 ↗](https://heizi-shuohua.pages.dev/r/cwynpvemtf) |
| **v0 (`v0.app`)** | 留堂察看 **5.1** | **`4.72 MB` / `213` 请求** · **`133` 图缺 `alt`** · 生产 CSP 泄漏 `localhost:3000` 与 staging 域名 | [看报告 ↗](https://heizi-shuohua.pages.dev/r/5vqxz37vxg) |
| **Vercel (`vercel.com`)** | 留堂察看 **5.0** | 首发六大海外开发工具榜单垫底 | [看报告 ↗](https://heizi-shuohua.pages.dev/r/03z2pf1pbh) |

> 🔗 **在线围观全部公开判决与投票**：[**`https://heizi-shuohua.pages.dev/`**](https://heizi-shuohua.pages.dev/)

<p align="center">
  <a href="https://heizi-shuohua.pages.dev/r/af6c6gpdf5">
    <img src="./examples/screenshots/cursor-roast-cover.png" alt="黑子日报实审 Cursor 官网封面" width="760" />
  </a>
</p>

---

## 🪞 不仅喷大厂，上线先当众自黑（5.4 / 10）

怕喷不过别人先喷自己。v1.0 发布前我们拿 `probe-code.mjs` 先扫了 **`buttercannfly/heizi-shuohua` 本尊**，结果自己喜提 **P0 死刑**：
- **14 个源码文件里躺着 0 个测试文件**（`worker/package.json` 连 `test` 脚本都没写）；
- **4 份 600–909 行上帝脚本 + 13 处空 `catch {}`** 静默吞异常。

### ⚔️ 独创「嘴硬二审对线」机制

不服打分找借口（例如 *“我这叫 MVP”、“单文件零依赖不用单测”*）？黑子**不会礼貌让步**——它会再去挖一轮更深的代码行号 / 竞品配额 / 线上实测数据当场驳回。直到你认栽报出编号（如 **`修 P0-1`**），它才切回资深工程师模式动手改代码。

结果就是：被自己骂了一顿之后，我们在发库前老老实实补齐了 **`tests/scripts.test.mjs` + GitHub Actions CI**。

> 🔗 **在线围观自黑原件**：[**heizi-shuohua 自黑审判书 (`https://heizi-shuohua.pages.dev/r/nja2zqa9n3`)**](https://heizi-shuohua.pages.dev/r/nja2zqa9n3)

<p align="center">
  <a href="https://heizi-shuohua.pages.dev/r/nja2zqa9n3">
    <img src="./examples/screenshots/self-roast-card.png" alt="黑子说话当众自黑长图" width="760" />
  </a>
</p>

---

## 🏛️ 四大处刑模式 & 零依赖探针

你丢什么给 AI，它自动按输入路由剧本并运行对应零外部 npm 依赖脚本（`Node.js >= 18`）：

| 模式 | 触发输入 | 零依赖探针 (`scripts/`) | 重点拷打维度 |
| :--- | :--- | :--- | :--- |
| **`web`** | 线上网站 / 独立产品 URL | `probe-web.mjs` | 纯黑盒游客首屏、TTFB、HSTS/CSP 泄漏、SEO 规范链与 `Soft-404`、`og:image` 死链、AI 紫蓝渐变味、双端真机与慢网压测 |
| **`repo`** | `github.com/owner/repo` | `probe-repo.mjs` | README 吹牛 vs 源码现实、`LICENSE`/单测/CI 缺失、水 Commit 占比、Demo 死链、现存高星竞品对比 |
| **`code`** | 本地目录 / 文件 / `git diff` | `probe-code.mjs` | 精确到 `file:line` 的上帝文件、空 `catch {}`、`console.log` / TODO 坟场、密钥掩码告警、测试覆盖盲区 |
| **`idea`** | 产品点子 / PRD / BP 文案 | `probe-idea.mjs` | AI 黑话泡沫度粉碎机、6 大商业闭环缺项检查、联网考古现存免费 / 已死竞品打脸 |

每次审判固定生成四件套离线文件：
1. **完整 Markdown 审判书**（`heizi-report.md`）
2. **「黑子日报」复古印刷风 HTML 长图页**（`heizi-newspaper.html` — 零外网字体 CDN，内置一键导出 PNG）
3. **README 黑子认证 SVG 徽章**（`heizi-badge.svg` + Shields.io Markdown）
4. **终端等宽 ASCII 战报**（`heizi-terminal.txt`）

---

## ☁️ 可选 Cloudflare Pages 分享与「公开处刑墙」（Opt-In）

> **默认全本地运行（零静默上传）**：所有评测报告、报纸长图与徽章默认仅保存本地，只有在你主动要求“生成在线分享链接”时才通过 `--confirm-upload` 发布。

在线云服务已部署在 **[https://heizi-shuohua.pages.dev](https://heizi-shuohua.pages.dev)**（全部源码在 **`worker/`**，基于 Cloudflare Pages Functions + D1 + R2 + Browser Rendering + Workers AI + Creem 收银）：
- **在线云端真机开喷（限免费 1 次体验）**：在首页输入任意公网网址即可云端拉起 Chromium 抓取桌面/手机双图并出报（**每位访客免费试喷 1 次**，后续可通过 Creem 选购 `$2.99 / 5 次` 或 `$9.99 / 30 次` 额度包；装本地 Skill 依然永久 100% 免费）；
- **显式分享默认 `private` 私密链接**（`/r/<id>?k=<viewToken>`）：强校验口令、`X-Robots-Tag: noindex`，不上首页广场；
- **可选一键 `public` 上墙**：凭生成回执中的 `manageToken` 可随时把判决书切换为公开，登上首页 **[黑子公开处刑墙](https://heizi-shuohua.pages.dev/)** 接受围观投票（`👍 喷得太准` / `🛡️ 替作者嘴硬`），或一键连带 R2 截图永久销毁。

<p align="center">
  <a href="https://heizi-shuohua.pages.dev/">
    <img src="./examples/screenshots/hall-of-shame-preview.png" alt="黑子公开处刑墙实时预览" width="760" />
  </a>
</p>

四模式静态预览：
[自黑代码日报 (code)](./examples/self-roast-newspaper.html) ｜ [线上网站样板 (web)](./examples/sample-web-newspaper.html) ｜ [开源仓库样板 (repo)](./examples/sample-repo-newspaper.html) ｜ [产品点子样板 (idea)](./examples/sample-idea-newspaper.html)

<details>
<summary>☁️ 3 步部署你自己的私有 Cloudflare Pages 实例</summary>

完整教程见 [docs/DEPLOY-CLOUDFLARE.md](./docs/DEPLOY-CLOUDFLARE.md)：

```bash
cd worker && npm install
npx wrangler d1 create heizi-shuohua-db             # 将 database_id 填入 worker/wrangler.jsonc
npx wrangler r2 bucket create heizi-shuohua-screenshots
npx wrangler d1 migrations apply DB --remote -y
npx wrangler pages project create <your-project-name> --production-branch main
npx wrangler pages deploy ./public --project-name <your-project-name> --branch main
```

部署后通过环境变量指向你自己的域名：

```bash
export HEIZI_SHARE_ENDPOINT="https://<your-project-name>.pages.dev"
```

</details>

---

## 🔒 默认 100% 纯本地 & 零静默外传红线（CI 强制回归验证）

开发者最痛恨 Skill 暗中上传数据。本仓库脚本与后端**100% 开源可审计**，并通过 [`tests/scripts.test.mjs`](./tests/scripts.test.mjs) 在每次 CI 提交中强制验证四重门禁：

1. **全模式默认纯本地、零静默外传**：无论是 `web`、`repo`、`code` 还是 `idea`，评测完成只输出本地离线四件套；[`publish-report.mjs`](./skills/heizi-shuohua/scripts/publish-report.mjs) 遇到未显式传入 `--confirm-upload` 的请求一律以 **`exit 3`** 中止；
2. **内网 / `localhost` 强拦截**：检测到 `localhost`、`127.0.0.1`、`10.*`、`192.168.*`、`172.16–31.*`、`.local` 等内网目标时直接以 **`exit 4`** 拦截上传（仅自部署实例显式加 `--allow-private-target` 放行），防止把本地服务或内网预发站传上公网；
3. **绝不上传源码原文 + 双重敏感串掩码**：即使显式确认分享，也仅传脱敏 JSON 卡片；`probe-code.mjs` 仅提取前 4 位掩码（`sk-p****`）+ 行号，`publish-report.mjs` 上传前再次正则清洗替换为 `[REDACTED]`；
4. **全局离线开关 & 私有部署**：`export HEIZI_OFFLINE=1` 一键切断全部外网上传，亦可通过 `HEIZI_SHARE_ENDPOINT` 指向你自部署的 Cloudflare Pages 实例。

---

## ⭐ Star History & 贡献

如果它帮你在上线前骂醒了至少一个致命低级 Bug，顺手点颗 **Star ⭐** 支持一下；也欢迎直接提 PR 贡献更多狠毒维度或行业专用探针！

[![Star History Chart](https://api.star-history.com/svg?repos=buttercannfly/heizi-shuohua&type=Date)](https://www.star-history.com/#buttercannfly/heizi-shuohua&Date)

---

## 📄 许可证

[MIT](./LICENSE) © 2026 [ropzislaw (`@buttercannfly`)](https://github.com/buttercannfly)
