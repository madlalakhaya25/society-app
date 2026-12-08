---
name: letterhead-post
description: Make Busizwe Phuthuma's themed WhatsApp pictures (letterhead posts, 1080 x 1350) and short Status videos in the house style (navy header with the logo, gold dotted bands, motto footer). Use when asked for a post, poster, flyer, notice, thank-you or progress picture to share.
---

# Letterhead pictures

Load `society-facts` first; every number and rule on a picture must match it. Have the `fact-checker` agent review the words
before sending finished pictures to the owner.

## Steps
1. Copy `tools/posts/example.html` to a scratch folder (keep `letterhead.css` beside it, or keep the file in `tools/posts/`
   with a new name; finished files can stay out of git, `tools/posts/out/` is ignored).
2. One `<div class="p">` per picture. Building blocks (all in `letterhead.css`):
   `.chip` (topic · n of N), `h1` (one headline, at most two lines), `.tx` (paragraph), `.row` with two `.box` (side by side),
   `.box.dk` (navy highlight), `.lb` (small label), `.big` (big number), `ul/li` (list), `.cmp` (two-column comparison with
   `.h.them` / `.h.us` headings and `.us` cells), `.sm` (small print).
3. Render: `node tools/posts/render.mjs <file.html> [out-folder]`. It prints `ok` or how many pixels too long; shorten words
   rather than shrinking type below 28px.
4. Look at every PNG (Read the image) before sending. Send with SendUserFile, numbered "1 of N" so they are posted in order.
5. Give the matching WhatsApp text too (see `whatsapp-message`).

## Status video (1080 x 1920)
Use plain cards (`.c` sections, big type, 4.5 s each, 8 s for a dense card) rendered with Playwright, joined with ffmpeg
`xfade` (0.6 s fades), scaled to 720 x 1280, H.264, `-movflags +faststart`. Keep it under 45 seconds.

## Style rules
- Navy `#0B2A55`/`#1F5A93`, gold `#EBB963`/`#C9822F`, light page `#F2F6FA`, ink `#1B2B40`, muted `#4A5468`, paragraph `#33405A`, gold text on light `#8A5512`. Same as `web/admin/cards.js`.
- One message per picture. Footer always "Izandla Ziyagezana. Thank you."
- No member names, BP numbers or cellphone numbers on general posts.
