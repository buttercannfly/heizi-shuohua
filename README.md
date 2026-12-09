<div align="center">

# 📰 Heizi Shuohua (`heizi-shuohua`) — The Anti-Sycophancy AI Hater Skill

**"Everyone teaches you how to flatter AI into helping you. Now let AI roast your bugs awake—with raw proof."**

Stop letting Claude Code & Cursor give you *"Overall great architecture!"* right before production catches on fire.

Zero sycophancy · Evidence-only P0–P3 verdicts · Interactive **Appeals Court** clapbacks · **100% Local-First by default (zero silent uploads)**

[![License: MIT](https://img.shields.io/badge/License-MIT-111111?style=flat-square)](./LICENSE)
[![CI](https://github.com/buttercannfly/heizi-shuohua/actions/workflows/ci.yml/badge.svg)](https://github.com/buttercannfly/heizi-shuohua/actions/workflows/ci.yml)
[![GitHub Stars](https://img.shields.io/github/stars/buttercannfly/heizi-shuohua?style=flat-square&color=D62828)](https://github.com/buttercannfly/heizi-shuohua/stargazers)
[![Agent Skills](https://img.shields.io/badge/Agent_Skills-Claude_Code_%7C_Cursor_%7C_Codex_%7C_Antigravity-111111?style=flat-square)](#-30-second-install)
[![Hall of Shame](https://img.shields.io/badge/Cloudflare-Live_Hall_of_Shame-B45309?style=flat-square)](https://heizi-shuohua.pages.dev/)

**[English](./README.md) · [简体中文](./README.zh-CN.md) · [🌐 Live Hall of Shame](https://heizi-shuohua.pages.dev/) · [🔥 Submit a Site/Repo to Roast](https://github.com/buttercannfly/heizi-shuohua/issues/new?template=roast-me.md) · [Cloudflare Self-Hosting](./docs/DEPLOY-CLOUDFLARE.md)**

</div>

---

## ⚡ 30-Second Install

Compatible with **Claude Code / Cursor / Codex CLI / Antigravity / OpenClaw**:

```bash
npx skills add buttercannfly/heizi-shuohua
```

<details>
<summary>Or clone and copy manually</summary>

```bash
git clone https://github.com/buttercannfly/heizi-shuohua.git
cp -r heizi-shuohua/skills/heizi-shuohua ~/.claude/skills/       # Claude Code
cp -r heizi-shuohua/skills/heizi-shuohua ~/.cursor/skills/       # Cursor
cp -r heizi-shuohua/skills/heizi-shuohua ~/.codex/skills/        # Codex CLI
cp -r heizi-shuohua/skills/heizi-shuohua ~/.gemini/config/skills/ # Antigravity
```

</details>

**Prompt examples after installing**:
- *"Roast my live site strictly as a grumpy black-box visitor: https://your-app.com"*
- *"Grill this GitHub repo: https://github.com/owner/repo"*
- *"Stop being polite — run heizi-shuohua on `./src` and roast my worst engineering debt"*
- *"Stress-test this startup pitch: [paste PRD / landing copy]"*

> 💡 Want a free roast before installing? Drop any URL or repo in **[🔥 Issues · Roast Me](https://github.com/buttercannfly/heizi-shuohua/issues/new?template=roast-me.md)**.

---

## 🏆 Live Hall of Shame (Overseas Production Benchmark)

We pointed `heizi-shuohua` (strict guest-only black-box mode) at famous AI, dev-tool, and SaaS sites. **Only 3 broke `6.0 / 10` Pass:**

| Target | Verdict | Verified Production Catches (Zero Guessing) | Live Card |
| :--- | :---: | :--- | :---: |
| **Supabase (`supabase.com`)** | **6.5 / 10** Pass | Co-leader across audited dev-tools; still ships real DOM & guest UX friction | [View Card ↗](https://heizi-shuohua.pages.dev/r/ag4ksmmbr2) |
| **simpl. (`itsimpl.com`)** | **6.5 / 10** Pass | Lean 409KB + full HSTS/CSP/XCTO/XFO, yet 0 Privacy/Terms on `/apply` + GA4, `12/16` no `alt`, `founder.webp` fetched 2x | [View Card ↗](https://heizi-shuohua.pages.dev/r/hk6nxan6d7) |
| **Resend (`resend.com`)** | **6.1 / 10** Pass | Crisp UI & `73/73` img `alt` pass, yet prod CSP leaks AWS ID `961341540729` + `'unsafe-eval'`, unconsented FingerprintJS + PostHog replay, `4,383 KB` cold load, `0` `<main>`/`<nav>` | [View Card ↗](https://heizi-shuohua.pages.dev/r/2bj2bnwcxr) |
| **Linear (`linear.app`)** | **5.7 / 10** Fail | A11y **`85/100`** (`button-name=0`, `14px` targets, right-clipped `390px` copy), Soft-404 `200`, `250` requests | [View Card ↗](https://heizi-shuohua.pages.dev/r/6bbtp4t24d) |
| **Work at AI Lab (`workatailab.com`)** | **5.6 / 10** Fail | **`1.24 MB`** single HTML (`897ms` TTFB), **`15/15`** logos missing `alt`, 0/4 security headers + PostHog replay, `80` `<44px` targets | [View Card ↗](https://heizi-shuohua.pages.dev/r/5kf543thrd) |
| **Cursor (`cursor.com`)** | **5.5 / 10** Fail | **`15,261B` CSP** leaking staging/govcloud buckets & breaking Node `fetch()`, Soft-404 `200`, `17/17` imgs missing `alt` | [View Card ↗](https://heizi-shuohua.pages.dev/r/af6c6gpdf5) |
| **heizi-shuohua (`Self-Roast`)** | **5.4 / 10** Fail | `14` files with `0` unit tests, `909`-line god script, `13` empty `catch {}` (forced us to ship CI before v1.0) | [View Card ↗](https://heizi-shuohua.pages.dev/r/nja2zqa9n3) |
| **Devin (`devin.ai`)** | **5.4 / 10** Fail | **`1.89 MB`** raw HTML (`2,696 KB` load), ZERO CSP + `15` cookies + guest `401`/ORB errors, `181/311` no `alt` + `user-scalable=no`, mobile demo clips | [View Card ↗](https://heizi-shuohua.pages.dev/r/e0vyaevjmr) |
| **n8n (`n8n.io`)** | **5.2 / 10** Fail | **`HSTS: max-age=0`** (disabled!), Report-Only CSP leaking **`internal.n8n.cloud`** + 60+ self-violations, `282` reqs (`175` Nuxt JS + 6 MP4), **`65/77`** no `alt`, no `<main>` | [View Card ↗](https://heizi-shuohua.pages.dev/r/0rfvjbck7d) |
| **Bolt.new (`bolt.new`)** | **5.2 / 10** Fail | Agentic **`33/100`**, missing `<main>`, cold guest `401` + FedCM console errors, `31` cookies (`3.54MB`) | [View Card ↗](https://heizi-shuohua.pages.dev/r/92d9hh67fg) |
| **Base44 (`base44.com`)** | **5.2 / 10** Fail | `150` cold reqs / `33` hosts / `22` pre-consent cookies, zero CSP/XCTO/XFO, `pixel.tapad.com` ORB fail, `36/47` no `alt` | [View Card ↗](https://heizi-shuohua.pages.dev/r/cwynpvemtf) |
| **v0 (`v0.app`)** | **5.1 / 10** Fail | **`4.72 MB` / `213` reqs**, **`133` images** missing `alt`, prod CSP leaking `localhost:3000` & staging hosts | [View Card ↗](https://heizi-shuohua.pages.dev/r/5vqxz37vxg) |
| **Vercel (`vercel.com`)** | **5.0 / 10** Fail | Lowest major-site score in the 6-tool launch cohort | [View Card ↗](https://heizi-shuohua.pages.dev/r/03z2pf1pbh) |

> 🔗 **Explore every live verdict & vote (`Fair Roast` vs `Defend Author`)**: [**`https://heizi-shuohua.pages.dev/`**](https://heizi-shuohua.pages.dev/)

<p align="center">
  <a href="https://heizi-shuohua.pages.dev/r/af6c6gpdf5">
    <img src="./examples/screenshots/cursor-roast-cover.png" alt="Heizi Daily live black-box roast of cursor.com" width="760" />
  </a>
</p>

---

## 🪞 Eating Our Own Cooking First: Self-Roast (5.4 / 10) & Appeals Court

Before shipping v1.0, we ran `probe-code.mjs` on **`buttercannfly/heizi-shuohua` itself**—and got slapped with a **P0** (`14 source files, 0 test files`, a `909-line` god script, and `13 empty catch {}` blocks).

When we tried arguing *"it's a zero-dep single-file skill so it doesn't need tests!"*, the **Appeals Court** pulled exact line counts and zero CI workflows to clap back—only switching back into helpful engineer mode once we admitted fault and said `fix P0-1`. That self-roast forced us to ship **`tests/scripts.test.mjs` + GitHub Actions CI** before tagging v1.0.0.

> 🔗 **Live self-roast card**: [**Heizi Self-Roast (`https://heizi-shuohua.pages.dev/r/nja2zqa9n3`)**](https://heizi-shuohua.pages.dev/r/nja2zqa9n3)

<p align="center">
  <a href="https://heizi-shuohua.pages.dev/r/nja2zqa9n3">
    <img src="./examples/screenshots/self-roast-card.png" alt="Heizi Shuohua self-roast report" width="760" />
  </a>
</p>

---

## 🏛️ 4 Auto-Routed Audit Modes (Zero npm Dependencies)

Every probe script under `skills/heizi-shuohua/scripts/` runs on vanilla **Node.js >= 18** with zero third-party packages:

| Mode | Trigger Input | Probe Script | What Gets Grilled |
| :--- | :--- | :--- | :--- |
| **`web`** | Live URL / SaaS | `probe-web.mjs` | Guest UX, TTFB, HSTS/CSP leaks, canonical/`307`/`Soft-404`, broken `og:image`, AI-slop tells, `390×844` mobile overflow |
| **`repo`** | `github.com/owner/repo` | `probe-repo.mjs` | README hype vs source reality, missing `LICENSE`/tests/CI, low-effort commits, dead links, real competitors |
| **`code`** | Local dir / file / `git diff` | `probe-code.mjs` | Exact `file:line` god files, empty `catch {}`, `console.log` / TODO debt, masked secret alerts, zero-test blind spots |
| **`idea`** | Startup pitch / PRD / copy | `probe-idea.mjs` | Buzzword inflation detector, 6 missing business pillars, live existing/dead competitor checks |

Each audit outputs 4 local artifacts: `heizi-report.md`, standalone `heizi-newspaper.html` (with client-side PNG export), `heizi-badge.svg`, and `heizi-terminal.txt`.

---

## ☁️ Opt-In Cloudflare Pages Share Service & Live Hall of Shame (`worker/`)

> **100% Local-First by Default**: Every roast stays strictly on your machine until you explicitly ask to generate a share link (`--confirm-upload`).

Hosted at **[https://heizi-shuohua.pages.dev](https://heizi-shuohua.pages.dev)** (open-source Cloudflare Pages Functions + D1 + R2 + Browser Rendering + Workers AI in `worker/`):
- **Live Cloud Roast (1 Free Roast Included)**: Drop any public URL on the homepage for real Cloudflare Chromium desktop/mobile captures + an evidence-backed verdict (**`1` free cloud roast per visitor**, with optional Creem credit packs at **`$2.99 / 5` or `$9.99 / 30`**—or run locally forever free via `npx skills add`);
- **Private by token when shared** (`/r/<id>?k=<viewToken>`): `noindex` headers, hidden from homepage feed;
- **One-click public Hall of Shame**: Toggle with `manageToken` to publish on **[the live wall](https://heizi-shuohua.pages.dev/)** for community voting (`Fair Roast` vs `Defend Author`), or permanently delete along with R2 screenshots.

<p align="center">
  <a href="https://heizi-shuohua.pages.dev/">
    <img src="./examples/screenshots/hall-of-shame-preview.png" alt="Live Cloudflare Hall of Shame preview" width="760" />
  </a>
</p>

<details>
<summary>☁️ 3-Step Private Cloudflare Pages Self-Hosting</summary>

Full setup guide in [docs/DEPLOY-CLOUDFLARE.md](./docs/DEPLOY-CLOUDFLARE.md):

```bash
cd worker && npm install
npx wrangler d1 create heizi-shuohua-db             # put database_id into worker/wrangler.jsonc
npx wrangler r2 bucket create heizi-shuohua-screenshots
npx wrangler d1 migrations apply DB --remote -y
npx wrangler pages project create <your-project-name> --production-branch main
npx wrangler pages deploy ./public --project-name <your-project-name> --branch main
```

Point the skill CLI to your private endpoint:

```bash
export HEIZI_SHARE_ENDPOINT="https://<your-project-name>.pages.dev"
```

</details>

---

## 🔒 100% Local-First & Zero Silent Uploads (Verified in CI)

1. **Universal Local-First gate across ALL 4 modes**: `web`, `repo`, `code`, and `idea` all stay 100% local by default; [`publish-report.mjs`](./skills/heizi-shuohua/scripts/publish-report.mjs) exits with status **`3`** (`blockedByPrivacyGate: true`, asserted in [`tests/scripts.test.mjs`](./tests/scripts.test.mjs)) on every mode unless `--confirm-upload` is explicitly passed.
2. **Intranet & localhost upload blocker**: Even with `--confirm-upload`, targeting `localhost`, `127.0.0.1`, RFC1918 private IPs (`10.*`, `192.168.*`, `172.16–31.*`), or `.local`/`.internal` hosts hard-fails with status **`4`** unless self-hosting with `--allow-private-target`.
3. **Never uploads raw source code + double secret redaction**: `probe-code.mjs` emits only 4-char masked previews (`sk-p****`) + `file:line`; `publish-report.mjs` scrubs token patterns to `[REDACTED]` pre-flight.
4. **Offline kill-switch & self-hosting**: `export HEIZI_OFFLINE=1` disables all outbound sharing calls, or set `HEIZI_SHARE_ENDPOINT` to your own Cloudflare Pages deployment.

---

## ⭐ Star History & License

If `heizi-shuohua` caught a real bug or security leak before launch, give it a **Star ⭐**—PRs with sharper probes and domain hats are welcome!

[![Star History Chart](https://api.star-history.com/svg?repos=buttercannfly/heizi-shuohua&type=Date)](https://www.star-history.com/#buttercannfly/heizi-shuohua&Date)

[MIT](./LICENSE) © 2026 [ropzislaw (`@buttercannfly`)](https://github.com/buttercannfly)
