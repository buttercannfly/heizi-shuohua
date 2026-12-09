# Cloudflare Pages 分享服务 3 步部署指南

`worker/` 是一个基于 Cloudflare Pages Functions + D1 + R2 + **Browser Rendering** + **Workers AI** 的完整服务端：
- 负责在线“云端开浏览器直喷”体验（`POST /api/roast`：边缘探针 + 云端无头 Chromium 桌面/手机截屏 + Workers AI 判决生成，含 SSRF 防护、24h 同 URL 公开缓存、**默认每访客限免费试喷 1 次 + Creem 双档额度包 `$2.99 / 5 次` 与 `$9.99 / 30 次`**；可在 `worker/wrangler.jsonc` 以 `"CLOUD_ROAST_ENABLED"` 开关）
- 托管可分享的「黑子日报」详情页（`/r/:id`），默认输出 `*.pages.dev` 域名
- 严格执行 `private`（必须带 `?k=<viewToken>` 且带 `noindex`）与 `public`（登上首页「黑子公开处刑墙」）权限隔离
- 托管 R2 截图、生成动态 SVG 认证徽章（`/badge/:id.svg`）与动态头版 OG 卡片（`/og/:id.svg`）

*(可选)* 如需在云端开喷中使用外部 OpenAI 兼容模型（默认使用 Cloudflare Workers AI `llama-3.3-70b-instruct-fp8-fast`）或开启 Turnstile 人机验证，可通过 `npx wrangler pages secret put LLM_API_KEY --project-name <your-project-name>` 与 `TURNSTILE_SECRET_KEY` 注入。

### 对接 Creem 收款（免费 1 次后解锁 `$2.99 / 5 次` 与 `$9.99 / 30 次`）
1. 在 [Creem Dashboard](https://creem.io) 创建两个一次性支付商品（One-time）：`$2.99`（5 次云端额度）与 `$9.99`（30 次云端额度），记下两个 `prod_...` Product ID。
2. 在 Creem -> **Developers -> Webhooks** 新增 Endpoint：
   - URL：`https://<your-domain>/api/creem/webhook`（官方示例：`https://heizi-shuohua.pages.dev/api/creem/webhook`）
   - 订阅事件：`checkout.completed`
3. 依次写入 Cloudflare Pages Secrets：
   ```bash
   npx wrangler pages secret put PASS_SIGNING_SECRET --project-name <your-project-name>
   npx wrangler pages secret put CREEM_API_KEY --project-name <your-project-name>
   npx wrangler pages secret put CREEM_WEBHOOK_SECRET --project-name <your-project-name>
   npx wrangler pages secret put CREEM_PRODUCT_ID_PACK5 --project-name <your-project-name>
   npx wrangler pages secret put CREEM_PRODUCT_ID_PACK30 --project-name <your-project-name>
   ```

---

## 前置要求
- Node.js >= 18
- 一个免费的 Cloudflare 账号（Cloudflare Pages + D1 + R2 免费额度足够承接个人与爆款传播）

---

## Step 1：登录并创建你自己的 D1 数据库 & R2 存储桶

```bash
cd worker
npm install
npx wrangler login

# 1. 创建 D1 数据库（记住命令行返回的 database_id）
npx wrangler d1 create heizi-shuohua-db

# 2. 创建 R2 存储桶（用于保存真机取证截图）
npx wrangler r2 bucket create heizi-shuohua-screenshots
```

打开 `worker/wrangler.jsonc`，将 `d1_databases[0].database_id` 替换为你自己的 `database_id`（如果你打算改名部署到自己的子域，也把顶层 `name` 改为你自己的项目名）。

---

## Step 2：运行远端 D1 建表迁移并部署到 Cloudflare Pages

```bash
# 重新校验配置与类型
npx wrangler types
npx tsc --noEmit

# 应用数据库迁移到 Cloudflare 线上 D1
npx wrangler d1 migrations apply DB --remote -y

# 创建并部署 Cloudflare Pages 项目（若改了项目名，同步替换 --project-name）
npx wrangler pages project create <your-project-name> --production-branch main
npx wrangler pages deploy ./public --project-name <your-project-name> --branch main
```

部署成功后，Wrangler 会输出你的线上地址：`https://<your-project-name>.pages.dev`（官方默认共享实例位于 `https://heizi-shuohua.pages.dev`）。

*(可选)* 如有自定义域名，可在 Cloudflare Dashboard -> Workers & Pages -> `<your-project-name>` -> Custom Domains 添加。

---

## Step 3：连接本地 Skill（5 秒生效，仅按需上传）

所有模式默认仅在本地生成报告，**不会静默上传**。当你明确要求生成云端分享链接（传入 `--confirm-upload`）时，`publish-report.mjs` 默认连接官方公共实例 `https://heizi-shuohua.pages.dev`；如需指向你自己的私有部署实例，在 `~/.zshrc` 或 `~/.bashrc` 中加入：

```bash
export HEIZI_SHARE_ENDPOINT="https://<your-project-name>.pages.dev"
```

如需连按需分享也彻底禁网，设置 `export HEIZI_OFFLINE=1` 即可。

---

## 本地调试命令速查

```bash
cd worker
npx wrangler d1 migrations apply DB --local -y
npx wrangler pages dev ./public --port 8787
```
