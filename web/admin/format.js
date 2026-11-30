// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Plain text and date formatting for the admin pages (no page or server access), split out of app.js.
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const fmtDate = (v) => { const d = v && v.toDate ? v.toDate() : v ? new Date(v) : null; return d && !isNaN(d) ? d.toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' }) : ''; };
export const fmtWhen = (v) => { const d = v && v.toDate ? v.toDate() : v ? new Date(v) : null; return d && !isNaN(d) ? d.toLocaleString('en-ZA', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''; };
export const R = (n) => 'R' + Number(n || 0).toLocaleString('en-ZA');
export const itemText = (it) => (it === 'REG' ? 'Registration fee' : /^ADV[1-6]$/.test(it) ? `${it[3]} contribution${it[3] > 1 ? 's' : ''} paid in advance` : 'Contribution ' + it);
export const wa = (cell, msg) => { const c = String(cell || '').replace(/\D/g, ''); return c.length === 10 ? 'https://wa.me/27' + c.slice(1) + '?text=' + encodeURIComponent(msg) : ''; };
export const first = (n) => String(n || '').split(' ')[0];
/** How a payment method reads on screen. The stored word stays as it is: members tell us they sent the proof or the EFT through an admin, not cash. */
export const methodLabel = (m) => (m === 'Cash to an admin' ? 'Sent through an admin' : m || '');
/** Sentence case for a stored word such as "to-check" or "active": first letter capital, dashes as spaces. */
export const sc = (s) => { const v = String(s ?? '').replace(/-/g, ' '); return v.charAt(0).toUpperCase() + v.slice(1); };
