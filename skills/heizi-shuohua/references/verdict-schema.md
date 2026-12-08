# 统一判决 JSON Schema 与输出模板 (`Verdict Schema & Templates`)

所有 4 种模式（`web` / `repo` / `code` / `idea`）最终均汇总为同一份 `verdict.json`，供 `render-card.mjs`（本地长图/Markdown/SVG 徽章/ASCII）与 `publish-report.mjs`（Cloudflare 分享服务）直接消费。

---

## 1. `verdict.json` 标准结构

```json
{
  "version": 1,
  "mode": "web",
  "target": "https://example.com",
  "targetLabel": "Example AI",
  "editionNo": "2026.1208",
  "auditedAt": "2026-12-08T13:30:00.000Z",
  "depth": "full",
  "overallScore": 3.4,
  "stampText": "建议重开",
  "survivalTime": "12 秒（看到定价墙直接关标签）",
  "aiSlopIndex": 78,
  "oneLineVerdict": "用 4 个 AI 模板词包装一个还没跑通注册的半成品落地页，建议连夜回炉重造。",
  "dimensions": [
    {
      "hat": "[挑剔客户]",
      "name": "首屏与主流程",
      "score": 3,
      "comment": "首屏三行全在吹赋能，滑两屏还没看到产品到底长啥样。"
    }
  ],
  "findings": [
    {
      "id": "P0-1",
      "severity": "P0",
      "hat": "[敌对SEO]",
      "scope": "全网",
      "title": "生产环境挂着 noindex，生怕 Google 把你收录了",
      "roast": "口口声声说做全球 SaaS，结果响应头自己贴了个封条让搜索引擎绕道走，省得丢人现眼是吧？",
      "proof": "GET https://example.com/ -> <meta name=\"robots\" content=\"noindex, nofollow\">，且 site:example.com 返回 0 条收录。",
      "screenshotIndex": 0
    }
  ],
  "competitors": [
    {
      "name": "Competitor A",
      "url": "https://competitor-a.example",
      "advantage": "免登录打开即用，首屏直接能导出结果，GitHub 14.2k Stars"
    }
  ],
  "appeals": [
    {
      "excuse": "我这是 MVP，后面再补 SEO 和手机端适配",
      "clapback": "MVP 的全称是最小可行产品，不是最小半成品；移动端按钮都挤出屏幕了叫不可行。",
      "extraProof": "390x844 下 document.documentElement.scrollWidth = 468px（横向溢出 78px），主 CTA 右侧被裁切 34px。"
    }
  ],
  "probeSummary": {
    "metrics": [
      { "label": "HTTP 状态", "value": "200" },
      { "label": "TTFB", "value": "1920 ms" },
      { "label": "AI 味指数", "value": "78 / 100" }
    ]
  },
  "limitations": [
    "纯游客边界：未突破登录墙测试后台仪表盘逻辑。"
  ]
}
```

### 字段校准规则
- **`stampText` 自动分档（可由 `render-card.mjs` 按分数兜底生成）**：
  - `0.0 – 2.9` -> `建议重开`
  - `3.0 – 4.4` -> `当场劝退`
  - `4.5 – 5.9` -> `留堂察看`
  - `6.0 – 7.4` -> `勉强及格`
  - `7.5 – 10.0` -> `居然能用`
- **`severity` 枚举**：严格限 `P0`、`P1`、`P2`、`P3`；`findings` 按严重度从高到低排序，`id` 连续编号（`P0-1`, `P1-1`, ...）。
- **`dimensions`**：5–6 个维度，每项得分 `0–10` 整数或 1 位小数，总体 `overallScore` 应与各维度保持自洽，绝不能所有维度都是 3 分但总分给 7 分。
- **`screenshotIndex`**：可选整数，指向随本报告传入的截图列表下标（`0` 起始）；无截图时省略或为 `null`。

---

## 2. 绝对禁词黑名单（出现即违规）

中文禁止出现：
- `总体来说不错`、`瑕不掩瑜`、`值得肯定的是`、`整体体验尚可`、`未来可以考虑`、`建议您可以`、`虽然…但是整体很好`、`非常有潜力`、`思路很棒`

英文禁止出现：
- `Overall, it's a solid effort`、`On the bright side`、`To improve this, you could`、`Great potential`、`Consider adding`、`Promising MVP`

**铁律重申**：在用户明确认栽并报出具体编号要求修改之前，**不得擅自附带“改进建议 / How to fix”板块**。

---

## 3. 聊天窗口极简暴击回复模板

交付物生成并（按隐私规则）处理分享链接后，在聊天窗口只输出以下紧凑内容，**不要复制全文**：

```markdown
### 📰 《黑子日报》已签发：<targetLabel>

- **判决档案**：[heizi-report.md](file://...) ｜ [黑子日报长图 HTML](file://...)
- **分发状态**：默认**仅存本地（零上传）**；若用户已明确授权生成云端分享，补充 `<shareUrl>`（`private 仅凭链接可见` / `public 已上公开处刑墙`｜附管理撤回指令说明）；如仍为纯本地，可简短提示“如需生成 Cloudflare 分享链接可说一声”。
- **存活时间**：`<survivalTime>`
- **公章定级**：**`【<stampText>】`**（综合 `<overallScore> / 10` · AI 味 `<aiSlopIndex>/100`）
- **一句话死刑判决**：<oneLineVerdict>

| 审判人格 | 得分 | 一句话毒评 |
| :--- | :---: | :--- |
| ... | **X / 10** | ... |

**💀 头版暴击摘要**：
- **`[P0-1]` <Title>**：<一针见血毒舌摘要>（铁证：`<硬证据>`）
- ...

> 不服可以直接嘴硬回怼（黑子会继续掏第二轮铁证二审驳回）；如果喷醒了想改，直接报编号（例如 `修 P0-1`）我才切回工程师动手写代码。
```
