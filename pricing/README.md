# Pricing Handbook Vault（机密 · 请勿公开）

这里存放 Vapesooo 的《报价话术手册》（Sales Scripts & Profit Workbook）生成器与加密后的成品。
**仓库是公开的**，所以任何包含成本、报价、利润的明文文件都**不进 git**（已在 `.gitignore` 排除 `pricing/data/`、`pricing/.local/`）；进 git 的只有密文和公开密钥。

## 目录结构

| 路径 | 说明 | 是否入库 |
|---|---|---|
| `pricing/vault/handbook.enc` | 加密后的 Word 手册（`Vapesooo报价话术手册.docx`） | ✅ 密文 |
| `pricing/vault/state.enc` | 加密后的供应商成本快照（用于历史留档） | ✅ 密文 |
| `pricing/vault/state.hash` / `handbook.sha256` | 明文哈希，用于判断供应商表是否有变化 | ✅ |
| `pricing/vault/public-key.pem` | X25519 公钥（只能加密，不能解密） | ✅ |
| `pricing/status.json` | 最近一次更新的版本号/日期/告警，不含任何价格 | ✅ |
| `pricing/config.json` | 汇率、加价系数、运费估算、型号清单、运费口径说明（不含供应商成本价） | ✅ |
| `pricing/flavors.json` | 各型号口味清单（与网站公开数据一致） | ✅ |
| `pricing/scripts/*.mjs` | 抓取供应商表 → 解析 → 对比 → 重新生成并加密手册（零依赖，Node 20 内置模块） | ✅ |
| `public/pricing-vault/handbook.enc` | 给网页版 `/pricing-vault` 读取的密文（与 vault 内同一份，自动同步） | ✅ 密文 |
| `pricing/data/supplier-costs.json` | 本地明文成本基线（本机扫描用） | ❌ 已忽略 |
| `pricing/.local/` | 本地临时目录 | ❌ 已忽略 |

加密方式：X25519（临时密钥 ECDH）+ HKDF-SHA256 + AES-256-GCM，信封格式见 `scripts/vault.mjs`。
**主口令 / 私钥**：密钥对由主口令确定性派生 —— `scalar = SHA-256(主口令)` 作为 X25519 私钥（与 `private.pem` 等价）。主口令只交给老板本人保管（本机放在 `%USERPROFILE%\.config\vapesooo-pricing\passphrase.txt`，私钥 `private.pem` 也在同目录，均不进 git）。用同一主口令可以在任何电脑重新生成私钥：
`node pricing/scripts/vault.mjs derive-key "<主口令>"`。
更换主口令（旧密文将失效，需重新生成）：`node pricing/scripts/vault.mjs keygen --force --passphrase "<新口令>"` → `node pricing/scripts/weekly-update.mjs --force-change` → 提交 `pricing/vault/*` 与 `public/pricing-vault/handbook.enc`。

## 我自己怎么查看手册（任意电脑 / 手机，无需安装）

**云端网页版（推荐，家里电脑/手机都能用）**：打开 https://vapesooo.com/pricing-vault ，输入主口令 → 浏览器本地解密（口令不上传、不经过服务器；全部计算在浏览器内完成）→ 直接阅读手册，可一键「下载 Word (.docx)」「打印/存 PDF」「隐藏【内部核算】段」「按品牌跳转」。页面已 `noindex` 且 robots.txt 已屏蔽，密文文件是 `public/pricing-vault/handbook.enc`（与 `pricing/vault/handbook.enc` 同一份密文，由生成脚本自动同步）。
原理：网页用纯 JS 实现 X25519（`src/app/[locale]/pricing-vault/x25519.js`），用 SHA-256(口令) 作私钥解开同一份 X25519+AES-256-GCM 信封，再在浏览器里解压 docx 并渲染。没有口令的人只能拿到一段乱码密文。

**本机 Word 版**：
- 双击仓库根目录下的 `pricing\open-handbook.cmd`（需要本机有 Node；脚本优先用 `%USERPROFILE%\.local\node-v20.18.0\node.exe`，否则用 PATH 里的 node）。
- 等价命令：`node pricing/scripts/vault.mjs open`（默认解密到桌面并打开 Word；加 `--out 路径` 指定输出位置，`--no-open` 只解密不开窗口）。
- 换电脑时：`node pricing/scripts/vault.mjs derive-key "<主口令>"` 即可在该电脑重建私钥（或直接用上面的网页版，不用装任何东西）。

## 每周自动扫描（跑在 GitHub 服务器上，无需本机开机）

工作流模板在 `pricing/github-actions/pricing-weekly.yml`，需要一次性安装为 `.github/workflows/pricing-weekly.yml` 才会生效（当前推送用的 gh 令牌没有 `workflow` 权限，GitHub 拒绝由令牌创建工作流文件；仓库网页里新建文件不受此限制）：
- 方式一（网页，10 秒）：打开 https://github.com/margox/vapesooo-next-web/new/main?filename=.github%2Fworkflows%2Fpricing-weekly.yml ，把 `pricing/github-actions/pricing-weekly.yml` 的内容整段粘贴进去，直接 commit 到 main。
- 方式二（命令行）：`gh auth refresh -h github.com -s workflow` 授权后，把模板文件复制到 `.github/workflows/pricing-weekly.yml` 并提交推送。
- 时间：每周一 09:00（北京时间，cron `0 1 * * 1`），也可以在 GitHub → Actions → Pricing Weekly Scan → Run workflow 手动触发。
- 流程：`weekly-update.mjs --ci` 抓取腾讯文档供应商在线产品表（`config.json → supplierDoc`）→ 解析 70 个型号的国内发/海外仓价格、档位、起订量、是否停售/缺货、品牌备注 → 与 `state.hash` 比对。
  - 无变化：不写任何文件、不产生提交。
  - 有变化：按 `config.json` 的汇率/加价系数/运费估算重新计算报价与利润 → 生成新手册 → 用仓库公钥加密写入 `pricing/vault/handbook.enc`、`state.enc`，更新 `state.hash`、`handbook.sha256`、`status.json` → 自动提交并 push，提交信息 `chore(pricing): weekly supplier scan update <日期>`。
- 有变化时还会把密文同步到 `public/pricing-vault/handbook.enc`，并 POST 部署 webhook，让 https://vapesooo.com/pricing-vault 立刻同步新版本（构建约 3–8 分钟）。
- 不需要配置任何 GitHub Secrets（CI 没有私钥，读不到明文）。
- 若供应商表结构大改导致解析失败（脚本报错、出现 WARN，或 `status.json` 中 `warnings` 非空），工作流会失败并在 GitHub Actions 页面/邮件通知里可见；本地运行 `node pricing/scripts/weekly-update.mjs --report` 同样会打印告警。

## 本机命令

```powershell
node pricing/scripts/weekly-update.mjs --report     # 抓取供应商表并与本地基线对比，只打印差异，不写入
node pricing/scripts/weekly-update.mjs              # 立即扫描：有变化则重新生成加密 vault + 本地明文基线，并打印变更明细
node pricing/scripts/weekly-update.mjs --ci         # 模拟云端：只看 state.hash 是否变化，无变化直接退出
node pricing/scripts/vault.mjs open                 # 解密并打开手册
node pricing/scripts/vault.mjs open --out D:\x.docx --no-open
node pricing/scripts/vault.mjs decrypt pricing/vault/state.enc state.json   # 解密任意信封（需要私钥）
node pricing/scripts/vault.mjs seal in.docx out.enc # 用仓库公钥加密任意文件
node pricing/scripts/vault.mjs keygen --force       # 重新生成密钥对（会换公钥，需重新提交并重新生成 vault）
```

离线调试：加 `--tabs-dir <目录>` 可读取 `sheet_online_<tab>.json`（`{rows:[...]}`）代替联网抓取；`--out-dir <目录>` 可把加密输出写到别处；`--simulate-change <slug>` 会在内存里给该型号第一档成本 +0.1 用于测试更新流程。

## 改了阶梯利润 / 汇率 / 运费估算怎么办

编辑 `pricing/config.json`（`pricingRule`、`fx`、`freight`、`shippingNotes`、`brandIntros`、`freeShippingEuMin`）后在本机运行一次 `node pricing/scripts/weekly-update.mjs --force-change --note "改了什么"`，会重新生成 handbook.enc（含变更记录）并同步 `public/pricing-vault/handbook.enc`，然后提交 `pricing/config.json`、`pricing/vault/`、`pricing/status.json`、`public/pricing-vault/handbook.enc` 并 POST 部署 webhook 即可。注意：只改 config 不改 state.hash 的话，CI 下次扫描会认为"无变化"。

## 新增 / 下架型号

- 下架：从 `config.json → models` 移除即可（解析器里残留的映射不影响）。
- 新增：在 `config.json → models` 增加 `{slug, brand, title, moqDom?}`；在 `scripts/parse-supplier.mjs` 对应品牌映射表里加一条正则 → slug；在 `flavors.json` 加 `slug: ["flavor1", ...]`；再本地跑一次 `--force-change`。

## 当前口径摘要（详见手册第二部分）

- 报价币种欧元；汇率 1 EUR = 1.16 USD = 8.2 RMB。
- 定价规则（`config.json → pricingRule`）：**成本（供应商拿货价折€ + 运费估算）+ 阶梯利润**，向上取整到 €0.1；阶梯利润：**≥20 pcs +€1.2、≥50 pcs +€1.0、≥100 pcs +€0.8、≥300 pcs +€0.6、≥500 pcs +€0.5**。每个数量档取供应商表内对应数量的拿货价；低于供应商起订量的档位不报（JNR 多数 50 起、VAPME 50 起、Uwin 部分 100 起、Fumot/Vozol 海外仓 50 起等）；相邻档位取整后同价时只保留低档。
- 改阶梯利润：编辑 `config.json → pricingRule.tiers`（如 `[[20,1.2],[50,1.0],[100,0.8],[300,0.6],[500,0.5]]`），然后本机 `node pricing/scripts/weekly-update.mjs --force-change --note "说明"` 重新生成并提交。
- 海外仓：Fumot / Vozol 10–49 只供应商另收补运费，只报 ≥50 只的包邮价；其余海外仓报价均为含运费到门。
- 中国仓：VAPME（FOB 不含运费，+€1.00/件 运费估算）、FIHP（国内拿货价未含运费，+€0.80/件 运费估算）已计入成本；其余中国仓渠道供应商价含送合作货代/到门（非合作货代本地运费另计）。
- 手册里每个型号话术块下方都有橙色【内部核算·勿外发】段：逐档列明成本、运费估算、报价、每件加价利润（€）与毛利率（%）；给客户复制话术时只复制标题到口味清单。
