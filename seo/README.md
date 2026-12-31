# Vapesooo 每日 SEO 发布系统（seo-daily-publisher）

本目录是 Vapesooo（vapesooo.com）的每日 SEO「新闻 + 常青」双轨发布系统，按 `seo-daily-publisher` skill 规范落地（v1.1.7-vapesooo.1）。
每天产出 2 篇文章：1 篇站外电子烟行业新闻（`src/data/articles/news/` → `/news/<slug>`）与 1 篇站内常青指南（`src/data/articles/guides/` → `/guides/<slug>`），全部 8 语种（en, fr, es, de, it, pt, ru, pl）。

## 目录结构

```
seo/
  article-spec.json         # 单一事实来源：规则/字数/合规/来源白名单/话题库/封面规则
  news-briefs/              # 新闻 brief（<date>-<slug>.json，status: queued|used|skipped）
  drafts/                   # 待审草稿（<slug>.json）；archive/ 已发布；rejected/ 已拒绝
  audit-logs/               # 每篇审计记录（result: pending|passed|rejected）
  cover-usage.json          # 封面使用台账（每篇必须有封面；封面及同产品不同角度图至少间隔 10 篇已发布文章才可复用）
  cover-pool.json           # 常青封面池（public/images/seo/guides/pool/*.webp）
  scripts/
    lib.mjs                 # 公共库（路径、markdown 统计、sharp 图片质检）
    seo-news-brief.mjs      # brief 校验/保存（下载并质检外部新闻图 → webp）
    seo-article-audit.mjs   # 硬校验 check / show / apply-repair / approve(发布) / reject / list
    seo-status.mjs          # 当天双轨状态（供 sweep 与 18:00 缺稿检查）
  prompts/                  # OpenCode 自动化提示词（研究/写作/审计/sweep/缺稿/周报）
  reports/                  # 周报输出
```

## 发布锁（fail-closed）

`approve` 是唯一发布入口，执行时：
1. 重新跑全部硬校验（8 语种齐全、字数、Key facts、FAQ、链接、来源白名单、封面质量与复用间隔（≥10 篇已发布文章）、敏感/禁词等），有任何错误直接拒绝发布；
2. 写入 `src/data/articles/{news|guides}/<slug>.json`、更新 `seo/audit-logs/<slug>.json`（result=passed）、brief 标记 used、封面台账、草稿归档；
3. 自动 `git add` + commit + `git push origin HEAD:main` + POST 部署 webhook（触发 EdgeOne Pages 重建）；
4. `reject` 会写 rejected 日志、brief 标记 skipped、删除新闻封面并提交（不触发部署）。

## 依赖与部署说明

- 管线脚本依赖 `sharp`（图片质检/转 WebP），独立安装在 `seo/package.json`（`npm install --prefix seo`），**不进入站点构建依赖**；本机 `seo/node_modules` 已安装。
- 站点部署：提交并 push 到 GitHub `main` 后，POST 腾讯云 EdgeOne Pages webhook（`scripts/notify-deploy.mjs` 同款地址）触发重建；`approve` 会自动完成 commit + push + webhook。
- 老新闻 URL 的 301 跳转写在 `src/middleware.ts`（EdgeOne Pages 不支持 next.config 的 redirects）：`/news/hifancy` → `/guides`、`/news/allbar` → `/news`、`/news/alibarbar` → `/news`，保留的 12 篇老文章 `/news/<brand>/<slug>` 301 到 `/guides/<slug>` 或 `/news/<slug>`；删掉的 35 篇老文章直接 404。

## 常用命令（本机 Node：`C:\Users\Administrator\.local\node-v20.18.0\node.exe`）

```powershell
$NODE = 'C:\Users\Administrator\.local\node-v20.18.0\node.exe'
cd E:\vapesooo-next-web
& $NODE seo/scripts/seo-status.mjs                 # 今日状态
& $NODE seo/scripts/seo-news-brief.mjs save <brief.json> [--replace]
& $NODE seo/scripts/seo-news-brief.mjs list
& $NODE seo/scripts/seo-article-audit.mjs list
& $NODE seo/scripts/seo-article-audit.mjs show <slug> [--full]
& $NODE seo/scripts/seo-article-audit.mjs check <slug>
& $NODE seo/scripts/seo-article-audit.mjs apply-repair <slug> <repair.json>
& $NODE seo/scripts/seo-article-audit.mjs approve <slug> --reviewer "..." --note "..." [--no-push]
& $NODE seo/scripts/seo-article-audit.mjs reject <slug> --reason "..."
```

## 每日时间表（Asia/Shanghai，OpenCode 自动化）

| 时间 | 任务 | 提示词 |
|---|---|---|
| 08:30 | 新闻 brief 研究（外部新闻图 + facts 5–8 + 白名单来源） | prompts/brief-research.md |
| 09:30 | 新闻稿写作 + 7 语种翻译 | prompts/write-news.md |
| 09:45 | 审计窗口（check → 编辑复核 → approve / repair / reject） | prompts/audit.md |
| 13:30 | 常青稿写作 + 7 语种翻译 | prompts/write-evergreen.md |
| 13:45 / 14:45 / 16:45 / 17:45 | 审计窗口 | prompts/audit.md |
| 14:30 / 16:30 / 17:30 | 安全 sweep（只补当天缺失的轨道） | prompts/sweep.md |
| 18:00 | 缺稿检查报告 | prompts/missing-check.md |
| 周一 12:30 | 周度复盘（内容盘点 + 规范扫描 + 下周选题） | prompts/weekly-review.md |

## 硬规则摘要

- **NEWS**：700–1800 词（目标 900–1400）；`## Key facts` 3–5 条开头；H2≥2；FAQ 可选（3–5 组 `**Q: ...**` + `A:`）；事实/数字/引语只能来自 brief；正文 1–3 个外部链接且必须是 brief 来源 URL（白名单域名）；**禁止任何站内链接/商品推荐**，`related_products=[]`；封面必须是 brief 外部新闻图转存 `/images/seo/news/<slug>.webp`（宽≥1200、清晰度≥300、亮度≤195、白点≤8%）；敏感类（health-science / youth-safety / illegal-enforcement）严禁功效/戒烟/安全性宣称。
- **EVERGREEN**：350–1000 词（目标 500–850）；`## Key facts` 3–5 条；H2≥3；`## FAQ` 必填（3–5 组加粗 Q/A）；至少 1 个真实 `/products/<slug>` + `/products` + `/contact`；**禁止外链**；商品事实仅来自 `src/data/products.json`；封面从封面池选且 7 天冷却。
- **所有语种**：`## Key facts` 与 `## FAQ` 标题保持英文；链接/数字/型号保留；字数比例 0.5–1.8；禁止占位符、乱码、非英文语种出现中日韩字符。
- **禁止为了凑数批准弱稿**；修复默认最多 1 轮；被拒稿件不占当天名额。
