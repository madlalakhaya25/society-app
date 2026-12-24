// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Plain text and date formatting for the admin pages (no page or server access), split out of app.js.
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
// Dates and amounts read the same on both sites (fmt.js, shared): "Tue, 8 Dec", "Tue, 8 Dec, 08:33", "R1 500".
import { fmtDay, fmtWhen as when, fmtMonth, rand } from './fmt.js';
import { nameCase } from './names.js';
export { nameCase };
export const fmtDate = (v) => fmtDay(v);
export const fmtWhen = (v) => when(v);
export { fmtMonth };
export const R = (n) => rand(n);
export const itemText = (it) => (it === 'REG' ? 'Joining fee' : /^ADV[1-6]$/.test(it) ? `${it[3]} contribution${it[3] > 1 ? 's' : ''} paid in advance` : 'Contribution ' + it);
export const wa = (cell, msg) => { const c = String(cell || '').replace(/\D/g, ''); return c.length === 10 ? 'https://wa.me/27' + c.slice(1) + '?text=' + encodeURIComponent(msg) : ''; };
// 2.20.2: names show with capitals per word (names.js nameCase), so "Phone THABO" reads "Phone Thabo". Display only.
export const first = (n) => nameCase(n).split(' ')[0];
/** How a payment method reads on screen. The stored word stays as it is: members tell us they sent the proof or the EFT through an admin, not cash. */
export const methodLabel = (m) => (m === 'Cash to an admin' ? 'Sent through an admin' : m || '');
/**
 * 2.73.0: paid as cash at a bank branch or an ATM (the same as the server's depositmatch.isDepositMethod). Only "Cash deposit": "Bank
 * deposit" is what the app saves for a payment recorded from a bank statement line (mostly EFTs with a BP number), not a cash deposit.
 */
export const isDeposit = (m) => m === 'Cash deposit';
/** A small "Cash deposit" label for a payment card or a bank line row, or ''. */
export const depositChip = (m) => (isDeposit(m) ? '<span class="chip info cdchip">Cash deposit</span>' : '');
/** Sentence case for a stored word such as "to-check" or "active": first letter capital, dashes as spaces. */
export const sc = (s) => { const v = String(s ?? '').replace(/-/g, ' '); return v.charAt(0).toUpperCase() + v.slice(1); };
/**
 * 2.66.0: the app's copy of this payment's slip was deleted 4 months after the payment was settled (the owner's backup script had
 * copied it to Google Drive and checked the copy): admins open it in Drive, with their own Google access, instead of the picture.
 */
export const slipInDrive = (x) => !!(x && !x.file && x.archived && x.archived.deletedAt && /^https:\/\/drive\.google\.com\//.test(String(x.driveUrl || '')));
