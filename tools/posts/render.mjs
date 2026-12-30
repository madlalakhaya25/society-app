// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Renders each letterhead picture (<div class="p">) in an HTML file to a PNG (or a JPG: data-jpg) for WhatsApp, and stops if any text runs over.
// Usage: node tools/posts/render.mjs tools/posts/example.html [out-folder]
// Needs Playwright's Chromium (installed in the cloud sessions; locally: npx playwright install chromium).
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright'); // global install in the cloud sessions works too
import { resolve, basename, dirname, join } from 'node:path';
import { mkdirSync } from 'node:fs';

const file = resolve(process.argv[2] || 'tools/posts/example.html');
const out = resolve(process.argv[3] || join(dirname(file), 'out'));
mkdirSync(out, { recursive: true });
const b = await chromium.launch();
const page = await b.newPage({ viewport: { width: 1080, height: 1350 } });
await page.goto('file://' + file);
await page.waitForTimeout(800);
const n = await page.locator('.p').count();
let bad = 0;
for (let i = 0; i < n; i++) {
  const el = page.locator('.p').nth(i);
  // Text that does not fit would be cut off by the footer: measure the body against its box.
  const over = await el.evaluate((e) => { const bd = e.querySelector('.bd'); return bd ? bd.scrollHeight - bd.clientHeight : 0; });
  // data-jpg="88" on the picture: a JPG of that quality (the link preview, share.html), for a small file.
  const jpg = Number(await el.getAttribute('data-jpg')) || 0;
  const name = `${basename(file, '.html')}-${i + 1}.${jpg ? 'jpg' : 'png'}`;
  await el.screenshot({ path: join(out, name), ...(jpg ? { type: 'jpeg', quality: jpg } : {}) });
  if (over > 0) { bad++; console.log(`${name}: ${over}px too long, shorten the words`); } else console.log(`${name}: ok`);
}
await b.close();
if (bad) process.exit(1);
