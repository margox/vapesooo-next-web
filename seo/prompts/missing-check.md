# Vapesooo SEO — 18:00 Missing-Track Check

Run the status command and report whether both tracks are published today. Do not modify files, do not write articles, do not approve or reject anything.

Working directory: `E:\vapesooo-next-web`
Node binary: `C:\Users\Administrator\.local\node-v20.18.0\node.exe`

## Steps
1. Run `$NODE seo/scripts/seo-status.mjs --require-all` (exit code 1 means at least one track is missing).
2. Report a short status message in this exact shape:
   - `Vapesooo SEO status <date>: news = published|<slug> or MISSING; evergreen = published|<slug> or MISSING; pending drafts = <n>; rejected today = <news count>/<guide count>`
3. If anything is missing or a draft is still pending, add one line explaining what failed (e.g. "no qualified news brief", "pending draft awaiting audit", "audit rejected").
4. If both tracks are missing/pending, recommend creating a fresh brief/guide next day. Keep it under 80 words. Do not attempt to fix anything in this run.
