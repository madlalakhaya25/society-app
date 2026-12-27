const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const D = __dirname, logo = 'data:image/jpeg;base64,' + fs.readFileSync(path.join(D, 'logo.jpg')).toString('base64');
const css = `@page{size:A4;margin:34mm 18mm 24mm}body{font:11pt/1.5 Georgia,'Times New Roman',serif;color:#0B2A4A}
h1{font:700 19pt/1.2 Georgia,serif;color:#0B1F45;margin:0 0 4px}h2{font:700 12.5pt Arial,sans-serif;color:#1B3F7A;margin:18px 0 6px;border-bottom:2px solid #D9A04A;padding-bottom:3px;break-after:avoid;page-break-after:avoid}p,li,tr{break-inside:avoid}
.sub{font:italic 11pt Georgia,serif;color:#55657A;margin:0 0 14px}p,li{margin:4px 0}ol,ul{padding-left:22px}b{color:#0B1F45}
table{width:100%;border-collapse:collapse;margin:8px 0;font:10.5pt Arial,sans-serif}th,td{border:1px solid #C9D3E0;padding:6px 8px;text-align:left;vertical-align:top}th{background:#F6F0E6;color:#0B1F45}
td.r,th.r{text-align:right;white-space:nowrap}.nw td:nth-child(-n+2){white-space:nowrap}.fill{background:#FFF3C4;padding:0 3px}.note{font:9.5pt Arial,sans-serif;color:#55657A}.sig td{height:34px}.pb{page-break-before:always}.line{display:inline-block;border-bottom:1px solid #0B2A4A;height:1.1em;vertical-align:bottom}`;
const head = `<div style="width:100%;margin:0 18mm;-webkit-print-color-adjust:exact"><div style="background:#0B1F45;border-radius:0 0 10px 10px;padding:8px 14px;display:flex;align-items:center;gap:12px">
<img src="${logo}" style="width:44px;height:44px;border-radius:50%;border:2px solid #D9A04A"><div><div style="font:700 15px Georgia,serif;color:#fff">BUSIZWE PHUTHUMA</div><div style="font:700 9px Arial;letter-spacing:2px;color:#EBB963">BURIAL SOCIETY</div></div></div>
<div style="border-bottom:3px dotted #D9A04A;margin-top:4px"></div></div>`;
const foot = `<div style="width:100%;margin:0 18mm;background:#0B1F45;color:#EBB963;font:italic 9px Georgia,serif;padding:6px 12px;border-radius:8px 8px 0 0;display:flex;justify-content:space-between;-webkit-print-color-adjust:exact"><span>“Izandla Ziyagezana”</span><span style="color:#fff;font-style:normal;font-family:Arial">Page <span class="pageNumber"></span> of <span class="totalPages"></span></span></div>`;
const sig = (rows) => `<table class="sig"><tr><th>Role</th><th>Name</th><th>Signature</th><th>Date</th></tr>${rows.map(([r, n]) => `<tr><td>${r}</td><td>${n}</td><td></td><td></td></tr>`).join('')}</table>`;
const F = (s) => `<span class="fill">${s}</span>`;
const L = (w) => `<span class="line" style="width:${w}"></span>`;

const request = `<h1>Request for budget approval: Claude Pro subscription</h1><p class="sub">From Khaya Madlala (admin and app developer) to the admins of Busizwe Phuthuma Burial Society · 3 December 2026</p>
<h2>1. What is requested</h2>
<p><b>1.1</b> A monthly budget for one <b>Claude Pro</b> subscription (Anthropic), used to look after and improve the society's app (the member page and the admin page).</p>
<p><b>1.2</b> Khaya pays the subscription and sends the society an invoice each month with Anthropic's receipt. The society pays it back after a second admin checks the receipt.</p>
<h2>2. Cost</h2>
<table><tr><th>Item</th><th class="r">Per month</th><th class="r">12 months</th></tr>
<tr><td>Claude Pro, monthly plan (priced in US dollars: US$20 a month)</td><td class="r">about R384</td><td class="r">about R4 608</td></tr>
<tr><td><b>Budget asked for</b> (room for the exchange rate and bank fees)</td><td class="r"><b>up to R400</b></td><td class="r"><b>up to R4 800</b></td></tr></table>
<p class="note">The rand amount changes with the exchange rate. "About R384" is US$20 plus 15% VAT at about R16.70 to the dollar. The society only pays what is on each month's receipt, never more than R400 a month.</p>
<h2>3. Why it is needed</h2>
<ul><li>The app is kept up to date with Claude: fixing problems, adding what admins ask for, and checking every change before it goes live.</li>
<li>Admins spend less time typing payments: from version 1.57.0 the admin app reads a proof of payment sent on WhatsApp and fills in the payment.</li>
<li>Until now this work ran on Khaya's employer's account. It must move to an account of its own, so the society's work and data stay separate from the employer.</li></ul>
<h2>4. How it will be used (implementation)</h2>
<ol><li><b>Account:</b> one Claude Pro account in Khaya's own name, used only for the society's app and the society's documents.</li>
<li><b>Set-up (December 2026):</b> connect the app's code (GitHub) and the app's database (Supabase) to the new account, move the society's documents across, and carry on from the written handover.</li>
<li><b>Member data:</b> the society's privacy (POPIA) policy applies. Real member details are never put in the app's code, tests, pictures or videos, and are only used to do the society's work.</li>
<li><b>Checks:</b> every change goes through tests before it is published. Money rules stay the same: a different admin confirms every payment.</li>
<li><b>Paying it back:</b> each month Khaya sends an invoice (last page) with Anthropic's receipt. A different admin checks it and pays it. It is recorded in the money record as "Other money out: app costs".</li>
<li><b>Review:</b> the admins look at the cost and the benefit every three months. Either side can stop it with one month's notice.</li></ol>
<h2>5. Request</h2><p>The admins are asked to approve a budget of <b>up to R400 a month</b> for Claude Pro from <b>December 2026</b>, paid back monthly against Anthropic's receipt.</p>
${sig([['Requested by', 'Khaya Madlala'], ['Approved by (admin)', 'Ntombikayise Madlala'], ['Approved by (admin)', 'Zoliswa Joni']])}

<div class="pb"></div><h1>Invoice</h1><p class="sub">Claude Pro subscription and death certificate checks paid on behalf of the society</p>
<table><tr><th style="width:50%">From</th><th>To</th></tr><tr><td>Khaya Madlala<br>Cellphone: ${L('120px')}</td><td>Busizwe Phuthuma Burial Society<br>The admins</td></tr></table>
<table><tr><th>Invoice number</th><td>INV-003</td><th>Date</th><td>${L('90px')}</td></tr><tr><th>Period</th><td>December 2026 and January 2027</td><th>Approved budget</th><td>Up to R400 a month (minutes of 3 December 2026, 14:00)</td></tr></table>
<table><tr><th>Description</th><th class="r">Amount</th></tr><tr><td>Claude Pro subscription (Anthropic), December 2026 and January 2027: 2 months × R400, for the society's app. Anthropic's receipts are attached.</td><td class="r">R800.00</td></tr>
<tr><td>Verification fees: death certificate checks on VerifyNow, for the society's claims, December 2026 and January 2027: 2 months × R150. VerifyNow's receipts are attached.</td><td class="r">R300.00</td></tr>
<tr><th>Total to pay back</th><th class="r">R1 100.00</th></tr></table>
<p><b>Earlier invoices from Khaya Madlala</b> (already paid, from the money record):</p>
<table class="nw"><tr><th>Invoice</th><th>Date paid</th><th>For</th><th class="r">Amount</th></tr>
<tr><td>INV-001</td><td>23 Nov 2026</td><td>Setup fee for the member app (part 1)</td><td class="r">R5 000.00</td></tr>
<tr><td>INV-002</td><td>26 Nov 2026</td><td>Setup fee for the member app (part 2)</td><td class="r">R1 000.00</td></tr>
<tr><td>INV-003</td><td>This invoice</td><td>Claude Pro and VerifyNow checks, December 2026 and January 2027</td><td class="r">R1 100.00</td></tr></table>
<p><b>Pay into:</b> Capitec · Khaya Madlala · account number 1450698040 · <b>Reference:</b> INV-003</p>
<p class="note">Checked by a different admin against the receipt before payment. Paid from the society fund and recorded in the money record as "Other money out: app costs". Paid on 3 December 2026 in three payments (R400, R150 and R550). Amounts as on the attached receipts. Claude Pro is never more than R400 a month; January is paid in advance.</p>
${sig([['Submitted by', 'Khaya Madlala'], ['Checked and paid by (admin)', '']])}`;

const minutes = `<h1>Minutes: approval of the Claude Pro budget and VerifyNow fees</h1><p class="sub">Busizwe Phuthuma Burial Society · admins' meeting · 3 December 2026 at 14:00 · WhatsApp call</p>
<h2>1. Present</h2><table><tr><th>Name</th><th>Role</th></tr><tr><td>Khaya Madlala</td><td>Admin, app developer (chair)</td></tr><tr><td>Ntombikayise Madlala</td><td>Admin</td></tr><tr><td>Zoliswa Joni</td><td>Admin</td></tr></table>
<p>Apologies: none.</p>
<h2>2. The request</h2><p><b>2.1</b> Khaya presented the request for a Claude Pro budget of up to R400 a month (US$20 a month, about R384 with VAT) to look after and improve the society's app, dated 3 December 2026.</p>
<p><b>2.2</b> He explained that the app's work must move off his employer's account to an account of its own, and showed the new "Record proofs" screen that reads proofs of payment sent on WhatsApp.</p>
<p><b>2.3</b> Khaya also asked for R150 a month for death certificate checks on VerifyNow, to check the death certificates for the society's claims.</p>
<h2>3. Discussion</h2><ul><li>The cost is in US dollars, so the rand amount changes a little each month. The society pays what is on the receipt, never more than R400.</li>
<li>Member data stays protected under the society's privacy (POPIA) policy, and real member details are never put in the app's code, pictures or videos.</li>
<li>Checking death certificates on VerifyNow protects the fund from false claims. It costs R150 a month, paid against VerifyNow's receipt.</li>
<li>Earlier payments to Khaya were the setup fee for the member app: R5 000 on 23 November 2026 (INV-001) and R1 000 on 26 November 2026 (INV-002).</li>
<li>The two-admin rule stays: Khaya cannot approve his own invoice.</li><li>As the app's ownership and licence agreement (clause 4.1) requires for any payment to the developer, this decision is written down, recorded in these minutes and signed by the two admins who are not the developer.</li></ul>
<h2>4. Resolution</h2><p><b>4.1</b> The admins <b>approved</b> a budget of up to <b>R400 a month</b> for one Claude Pro subscription from <b>December 2026</b>. All three admins agreed.</p>
<p><b>4.2</b> Khaya pays the subscription and invoices the society monthly with Anthropic's receipt. A different admin checks the receipt and pays it back. It is paid from the society fund and shown in the money report with the name, amount and purpose, as the draft constitution (4.3 and 5.4) says.</p>
<p><b>4.3</b> The admins <b>approved</b> <b>R150 a month</b> for death certificate checks on VerifyNow, from December 2026, against VerifyNow's receipt. All three admins agreed.</p>
<p><b>4.4</b> December 2026 and January 2027 are paid together on one invoice, <b>INV-003</b>: Claude Pro 2 × R400 and VerifyNow 2 × R150, <b>R1 100</b> in total, into Khaya Madlala's Capitec account with the reference INV-003. January is paid in advance; the next invoice is for February 2027.</p>
<p><b>4.5</b> The admins review the cost and benefit every three months (first review: March 2027). Either side can stop it with one month's notice.</p>
<h2>5. Actions</h2><table><tr><th>Action</th><th>Who</th><th>By</th></tr>
<tr><td>Take out Claude Pro in his own name and move the app's work across</td><td>Khaya</td><td>When the subscription starts</td></tr>
<tr><td>Send invoice INV-003 (R1 100, December and January) with the Anthropic and VerifyNow receipts</td><td>Khaya</td><td>With the first receipt</td></tr>
<tr><td>Check the receipts and pay INV-003 back (R1 100, reference INV-003)</td><td>Ntombikayise or Zoliswa</td><td>Within 7 days of the invoice</td></tr>
<tr><td>First review of cost and benefit</td><td>All admins</td><td>March 2027</td></tr></table>
<p>The meeting closed at 14:15.</p>
${sig([['Chair', 'Khaya Madlala'], ['Admin', 'Ntombikayise Madlala'], ['Admin', 'Zoliswa Joni']])}`;

(async () => {
  const b = await chromium.launch(); const p = await b.newPage();
  for (const [name, body] of [['Claude Pro budget request and invoice INV-003', request], ['Minutes 3 Dec 2026 - Claude Pro and VerifyNow approved', minutes]]) {
    await p.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>${css}</style></head><body>${body}</body></html>`);
    await p.pdf({ path: path.join(D, name + '.pdf'), format: 'A4', printBackground: true, displayHeaderFooter: true, headerTemplate: head, footerTemplate: foot, margin: { top: '34mm', bottom: '22mm', left: '18mm', right: '18mm' } });
  }
  await b.close();
})();
