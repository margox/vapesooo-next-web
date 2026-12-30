# Vapesooo SEO — Weekly Review (Monday 12:30 Asia/Shanghai)

You are running the weekly review for the Vapesooo SEO publishing system. This is a **report-only** task (you may write a report file to `seo/reports/weekly-<date>.md`).

Working directory: `E:\vapesooo-next-web`
Node binary: `C:\Users\Administrator\.local\node-v20.18.0\node.exe` (`$NODE`)

## Steps
1. Inventory: list JSON files in `src/data/articles/news/` and `src/data/articles/guides/` (slug, type, publishedAt, category, locales count). Identify articles published in the last 7 days; count news vs guides. Also list rejected drafts in `seo/drafts/rejected/` (if any) with reasons, and any still-pending drafts.
2. Quality/policy scan:
   - Check every recent article has: cover image, image credit, all 8 locales, sources for news.
   - List any news articles whose external link domains are not in the allowlist, or guides with external links.
   - Note any spec updates needed (e.g. dead products in `fallbackTopics` — verify all product/model names in `seo/article-spec.json` `fallbackTopics` still exist in `src/data/products.json`; if not, propose replacements in the report only).
3. Performance: try to obtain GSC data for vapesooo.com via the local Chrome CDP route (port 9223: helper `C:\Users\Administrator\AppData\Local\Temp\opencode\cdp_eval.js`, GSC property `sc-domain:vapesooo.com`) **only if it is quickly available**; if not reachable within a couple of minutes, skip it, state "GSC not checked", and rely on the inventory.
4. Next-week content plan: 5 news topic ideas (policy/industry/market/product-tech, based on recent industry developments you can see via web search) + 5 evergreen topic ideas from `fallbackTopics`/`topicPillars` not yet published.
5. Write the report to `seo/reports/weekly-<date>.md` and return a concise summary (counts, issues, plan). Do not publish, approve, reject, commit or push anything.
