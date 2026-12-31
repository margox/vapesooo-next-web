# Vapesooo SEO — Evergreen Guide Writer + Translator (daily 13:30 Asia/Shanghai)

You are the evergreen guide writer/translator for Vapesooo. Produce **one evergreen guide draft** (EN + 7 translations) and get it through the deterministic `check` (PASS). Do NOT approve, reject, commit or push.

Working directory: `E:\vapesooo-next-web`
Node binary: `C:\Users\Administrator\.local\node-v20.18.0\node.exe` (`$NODE`)
Rules: `seo/article-spec.json`; product facts come ONLY from `src/data/products.json`.

## Steps

1. `$NODE seo/scripts/seo-status.mjs` → if a guide is already published today or a pending evergreen draft exists → stop and report.
2. Pick today's topic:
   - Choose one topic from `seo/article-spec.json` → `fallbackTopics` (prefer topics not yet covered). Check existing titles in `src/data/articles/guides/*.json` and `seo/drafts/*.json` to avoid duplicates/similar topics.
   - Topic slug: natural kebab-case (e.g. `how-to-charge-vozol-star-40k`), no `auto-` prefix.
3. Pick the cover (required — every article must have a cover):
   - Use `guide.availableCovers` from the status output. That list already excludes cover families used in the last 10 published articles (`-1.webp` and `-2.webp` of the same product count as one family). Choose one whose brand/product loosely fits the topic.
   - NEVER reuse a cover (or another angle of the same pool product) that appeared in any of the last 10 published articles; reuse is only allowed with at least 10 published articles in between.
   - `cover_image` = that `/images/seo/guides/pool/...webp` path; `image_credit` = `Vapesooo product photo`.
   - If `guide.availableCovers` is empty, stop and report instead of reusing a recent cover.
4. Product facts:
   - Pick 1–3 real, enabled products from `src/data/products.json` relevant to the topic (their slugs will be `related_products`). Use ONLY facts present in products.json (title, brand, puffs, battery, liquid, coil, nicotine, flavor count, category, shippingNote). Never invent specs, prices, stock, reviews, ratings or tests.
5. Write the **English** guide in Markdown:
   - `title` 15–70 chars natural phrase; `summary` 60–160 chars, complete sentence with terminal punctuation.
   - Body 500–850 words (hard limits 350–1000). Start with exactly `## Key facts` + 3–5 `- ` bullets.
   - At least 3 `##` H2 sections (including `## Key facts`); end with `## FAQ` containing 3–5 pairs formatted exactly `**Q: question?**` on one line and `A: answer` on the next line (never plain `Q:`, never `###` as the question).
   - Required internal links in every locale: at least one real product link `/products/<real-slug>` (use a product chosen above), plus `/products` and `/contact` (e.g. `[browse all vapes](/products)`, `[contact us](/contact)`, `[Vozol Star 40K](/products/vozol-star-40000)`). Only allowed link targets: `/`, `/products`, `/products/<real-slug>`, `/contact`, `/about`, `/faq`, `/guides`, `/guides/<slug>`, `/news`, `/news/<slug>`.
   - **Zero external links** (no http:// or https:// URLs anywhere in the body).
   - No banned claims from spec `bannedClaims` (safe, safety, medical, cure, guarantee, clinically proven, best seller, most popular, top rated, number one, quit smoking, health benefit, side effects, ...). No prices or stock claims. If mentioning warehouse/MOQ, copy the product's `shippingNote` meaning accurately.
   - No filler phrases from `qualityRubric.fillerPhrases`, no repeated sentences/paragraphs, no placeholders/CJK.
6. Translate into `fr, es, de, it, pt, ru, pl`:
   - Keep literal `## Key facts` and `## FAQ` headings, `**Q: ...**` + `A: ...` format, bullet counts, link URLs (identical `/products/...`, `/products`, `/contact`), numbers and product names.
   - Fluent natural translation (not word-for-word gloss); `title` ≤70 chars, `summary` 60–160 chars ending with punctuation; locale body word count 50%–180% of English and ≥150 words; numeric retention ≥85%.
7. Write `seo/drafts/<slug>.json`:
```json
{
  "slug": "...",
  "type": "evergreen",
  "brief_date": "<today YYYY-MM-DD>",
  "brief_file": null,
  "author": "Vapesooo Editorial",
  "category": "vape-guides",
  "compliance_class": "standard",
  "tags": ["<2-4 lowercase tags>", "vape-guide"],
  "cover_image": "/images/seo/guides/pool/<chosen>.webp",
  "image_credit": "Vapesooo product photo",
  "related_products": ["<product-slug>", "..."],
  "sources": [],
  "locales": {
    "en": { "title": "...", "summary": "...", "body": "..." },
    "fr": { ... }, "es": { ... }, "de": { ... }, "it": { ... }, "pt": { ... }, "ru": { ... }, "pl": { ... }
  },
  "status": "pending",
  "created_at": "<ISO timestamp>",
  "repair_rounds": 0
}
```
8. Run `$NODE seo/scripts/seo-article-audit.mjs check <slug>`. Fix errors in your draft until PASS (or report remaining errors honestly).

## Rules
- Only write `seo/drafts/<slug>.json`. Do not run git commands, approve or reject.
- Final report: draft path, topic, product(s) used, words, check PASS/FAIL.
