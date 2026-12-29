// Made-up society data for the screens check. No real members: names, numbers and emails are invented.
const D = (s) => ({ $date: new Date(s).toISOString() });
const SID = 'busizwe-phuthuma', P = `societies/${SID}`;
const docs = {};
let GAP = null; // the statement the bank page shows (adminBankGap), for what a row's button does (adminBankEffect)
const put = (path, data) => { docs[path] = data; };
const fam = (n) => [...Array(n)].map((_, i) => ({ id: 'f' + i, name: ['Nomsa','Lwazi','Zinhle','Thandeka','Ayanda','Lerato','Bongani','Sizwe','Nandi','Mpho','Busi','Anele','Sipho','Jabu'][i] + ' Sample', role: i ? 'dependent' : 'next-of-kin', relationship: i ? (i % 3 ? 'Child' : 'Parent') : 'Spouse', cell: i ? '' : '0821234567', addedAt: D('2026-11-20T08:00Z'), keyedBy: 'Member' }));
put(P, { name: 'Busizwe Phuthuma', levy: 75, regFee: 65, payout: 15000, maxMembers: 400, regDays: 7, regFeeLive: true, supportOpen: true, popiaVersion: '2026-11-20', rulesVersion: '2026-11-27',
  familyLockAt: D('2026-11-23T17:01Z'), memberUrl: 'https://society-app-a8c32.web.app', notice: { text: 'Contribution L-0007 is open: R75 each by Friday.', at: D('2026-11-24T10:00Z'), by: 'Owner' },
  bank: { bank: 'Sample Bank', accountName: 'Busizwe Phuthuma', accountNumber: '1234567890', branchCode: '000000' },
  counts: { active: 335, waiting: 0, fullyActive: 223, at: D('2026-11-25T07:00Z') }, owners: ['owner@example.com'], payoutApprovers: [{ email: 'owner@example.com', name: 'Owner' }, { email: 'two@example.com', name: 'Admin Two' }] });
put(`${P}/admins/owner@example.com`, { name: 'Owner', role: 'full', super: true, email: 'owner@example.com', popia: { version: '2026-11-20', acceptedAt: D('2026-11-21T08:00Z') } });
put(`${P}/admins/two@example.com`, { name: 'Admin Two', role: 'full', email: 'two@example.com' });
put(`${P}/admins/helper@example.com`, { name: 'Helper', role: 'helper', email: 'helper@example.com' });
const names = [['Thandi','Mokoena'],['Sipho','Dlamini'],['Lindiwe','Zulu'],['Jabu','Nkosi'],['Nandi','Khumalo'],['Bongani','Mthembu'],['Ayanda','Ndlovu'],['Lerato','Mahlangu'],['Zanele','Cele'],['Mandla','Shabalala']];
const roster = [];
names.forEach(([n, s], i) => {
  const bp = 'BP-' + String(101 + i).padStart(4, '0');
  const paid = i % 4 !== 3, f = paid ? [5, 14, 3, 0, 8, 2, 6, 14, 1, 4][i] : 0;
  const m = { bp, name: n, surname: s, cell: '07' + String(21234560 + i), status: 'active', joinedAt: D('2026-11-1' + (i % 9) + 'T08:00Z'),
    regFee: paid ? { status: 'paid', paymentNo: 'P-0' + (400 + i) } : { status: 'unpaid', due: D(i === 3 ? '2026-11-20T21:59Z' : '2026-11-29T21:59Z'), paymentNo: '' },
    family: fam(f), calls: {}, credit: i === 1 ? 150 : 0, popia: { version: '2026-11-20' }, invite: { group: 'A', sentAt: D('2026-11-18T08:00Z') } };
  // 2.18.0: BP-0103 reported a death that is on a name hold (C-0010 in memberRequests below); 2.79.0: so their Home is the quiet one.
  if (i === 2) m.family[0].requestNo = 'C-0010';
  if (i === 0) { m.calls = { 'L-0007': { status: 'owed' }, 'L-0006': 'credit' }; m.credit = 75; m.creditLog = [{ amount: 170, reason: 'Paid 2 contributions in advance (P-0399)', by: 'Owner', at: D('2026-11-15T09:00Z') }, { amount: -75, reason: 'Used for L-0006', by: 'The app', at: D('2026-11-20T10:00Z') },
    { amount: -20, reason: 'Help to finish: L-0006', fromAhead: true, at: D('2026-11-20T16:00Z') }]; } // BP-0101: L-0006 paid from money paid ahead, and (2.104.0) Help to finish given from it, as reads.js sends it
  if (i === 4) m.onHold = { since: D('2026-11-26T10:10Z'), callId: 'L-0007' }; // BP-0105: paid up and family listed, but on hold for L-0007
  if (i !== 9) m.rules = { version: '2026-11-27' }; // BP-0110 has not accepted the updated rules yet, so the rules screen is checked too
  put(`${P}/members/${bp}`, m);
  roster.push({ bp, n, s, c: m.cell, st: 'active', fee: paid ? 'paid' : 'unpaid', fam: f, nok: f > 0, hold: false, pc: [0, 1, 4].includes(i) ? ['L-0007'] : [], fa: paid && f > 0, j: Date.parse('2026-11-12'), fd: paid ? 0 : Date.parse(i === 3 ? '2026-11-20' : '2026-11-29'), g: 'A' });
});
put(`${P}/stats/roster`, { list: roster, updatedAt: D('2026-11-25T07:00Z') });
const pay = (no, bp, member, items, amount, status, recordedBy, method, at) => put(`${P}/payments/${no}`, { no, bp, member, items, amount, paidOn: at.slice(0, 10), method, from: member, recordedBy, file: recordedBy ? '' : 'slips/x.jpg', checks: no === 'P-0452' ? 'Amount is more than owed' : '', status, receivedAt: D(at), ...(status === 'confirmed' ? { decidedAt: D(at), decidedBy: 'Admin Two' } : {}) });
pay('P-0452', 'BP-0101', 'Thandi Mokoena', ['L-0007'], 150, 'to-check', '', 'EFT / app', '2026-11-25T09:12Z');
pay('P-0453', 'BP-0105', 'Nandi Khumalo', ['L-0007'], 75, 'to-check', 'two@example.com', 'Cash to an admin', '2026-11-25T10:02Z');
pay('P-0454', 'BP-0104', 'Jabu Nkosi', ['REG'], 65, 'to-check', '', 'EFT / app', '2026-11-25T11:40Z');
// Seen on the bank statement in the money check (1.61.0): To do shows it is in the bank and offers to confirm it.
docs[`${P}/payments/P-0454`].seenOnStatement = { at: D('2026-12-03T08:00Z'), from: '2026-11-01', to: '2026-11-30', by: 'Admin Two' };
// Where the money goes, stored when the payment was sent or recorded (1.50.0): shown on the confirm card.
Object.assign(docs[`${P}/payments/P-0452`], { plan: { paid: ['L-0007'], took: { 'L-0007': 75 }, credit: 75, roundup: 0, short: {} } });
// What the slip says (read before, 1.58.0): P-0452's slip shows R75 for a R150 payment, and it may be a double of the member's
// own R150 the day before (made-up). P-0454's slip matches. Kept so the screens check does not read pictures.
Object.assign(docs[`${P}/payments/P-0452`], { proofRead: { amounts: [75], dates: ['2026-11-25'], times: ['09:10'], ref: 'T Mokoena' },
  doubles: [{ no: 'P-0449', amount: 150, by: 'Admin Two', status: 'confirmed', at: Date.parse('2026-11-24T15:00Z'), file: 'slips/y.jpg' }] });
Object.assign(docs[`${P}/payments/P-0454`], { proofRead: { amounts: [65], dates: ['2026-11-25'], times: [], ref: '' } });
Object.assign(docs[`${P}/payments/P-0453`], { plan: { paid: ['L-0007'], took: { 'L-0007': 75 }, credit: 0, roundup: 0, short: {} }, source: 'cash', recordedByName: 'Admin Two' });
for (let i = 0; i < 12; i++) pay('P-0' + (400 + i), 'BP-0' + (101 + (i % 10)), 'Member', ['REG'], 65, 'confirmed', '', 'EFT / app', `2026-11-${String(10 + i).padStart(2, '0')}T09:00Z`);
put(`${P}/creditChanges/K-0001`, { no: 'K-0001', bp: 'BP-0104', member: 'Jabu Nkosi', amount: 65, reason: 'Paid R130 for the R65 registration', ref: 'P-0403', status: 'to-check', recordedBy: 'Admin Two', recordedByEmail: 'two@example.com', at: D('2026-12-01T08:30Z') });
// 2.47.0: Needs your approval: one fix another admin asked for, and one the signed-in admin asked for (Waiting for another admin).
put(`${P}/fixes/F-0012`, { no: 'F-0012', kind: 'bookOut', label: 'Money out from the bank statement, booked in the ledger', summary: "Book R50 of money out in the ledger: 1 bank fee on a family's payment (C-0003, R50)", reason: 'Bank statement 3 Nov to 20 Dec', status: 'to-check', askedBy: 'Admin Two', askedByEmail: 'two@example.com', at: D('2026-11-25T07:00Z') });
put(`${P}/fixes/F-0014`, { no: 'F-0014', kind: 'undoPayment', label: 'Undo a confirmed payment', summary: 'Undo P-0402 (R65)', reason: 'Recorded for the wrong member', status: 'to-check', askedBy: 'Owner', askedByEmail: 'owner@example.com', at: D('2026-11-25T07:30Z') });
put(`${P}/codeRequests/BP-0103`, { bp: 'BP-0103', member: 'Lindiwe Zulu', status: 'waiting', at: D('2026-11-25T08:30Z') });
put(`${P}/approvals/a1`, { id: 'a1', bp: 'BP-0102', member: 'Sipho Dlamini', kind: 'add', person: { name: 'Ayanda Dlamini', relationship: 'Child', role: 'dependent' }, status: 'waiting', keyedBy: 'Helper', keyedByEmail: 'helper@example.com', at: D('2026-11-25T08:30Z') });
put(`${P}/approvals/a1b`, { id: 'a1b', bp: 'BP-0102', member: 'Sipho Dlamini', kind: 'add', person: { name: 'Lwazi Dlamini', relationship: 'Child', role: 'dependent' }, status: 'waiting', keyedBy: 'Helper', keyedByEmail: 'helper@example.com', at: D('2026-11-25T08:30Z') });
put(`${P}/approvals/a2`, { id: 'a2', bp: 'BP-0106', member: 'Bongani Mthembu', kind: 'remove', person: { name: 'Lerato Mthembu', relationship: 'Sibling', role: 'dependent' }, reason: 'Duplicate entry', status: 'waiting', keyedBy: 'Admin Two', keyedByEmail: 'two@example.com', at: D('2026-11-25T09:30Z') });
put(`${P}/requests/C-0007`, { no: 'C-0007', bp: 'BP-0103', member: 'Lindiwe Zulu', person: 'Sipho Zulu', relationship: 'Spouse', dateOfDeath: '2026-11-24', claimant: 'Lindiwe Zulu', claimantCell: '0729990000', status: 'pending', checks: 'Claimant cellphone differs from login cellphone', file: 'certs/x.jpg', receivedAt: D('2026-11-25T07:40Z'),
  // 2.17.2: the family sent the right certificate on WhatsApp and an admin replaced it (made-up names): the history line and old file.
  certFiles: [{ file: 'certs/old.jpg', certHash: 'h-old', by: 'Admin Two', byEmail: 'two@example.com', at: D('2026-11-25T09:10Z'), reason: 'Family sent the right certificate on WhatsApp', newFile: 'certs/x.jpg', certSurname: 'ZULU', certNames: 'SIPHO', result: 'match', old: {} }],
  nameCleared: { by: 'Admin Two', byEmail: 'two@example.com', at: D('2026-11-25T09:10Z'), certSurname: 'ZULU', certNames: 'SIPHO', was: null, via: 'new certificate', reason: 'Family sent the right certificate on WhatsApp' } });
put(`${P}/requests/C-0006`, { no: 'C-0006', bp: 'BP-0107', member: 'Mavis Ndlovu', person: 'Mavis Ndlovu', role: 'Main member', dateOfDeath: '2026-11-22', claimant: 'Thabo Ndlovu', claimantCell: '0725550000', status: 'approved', approvedBy: 'Owner', callId: 'L-0007', passed: 'Member is fully active; Name on the certificate matches', receivedAt: D('2026-11-23T07:40Z'),
  payout: { version: 1, amount: 225, paidTo: 'Thabo Ndlovu', account: 'Sample Bank 1234567890', accountWas: 'Sample Bank 5550001111', accountChangedBy: 'Admin Two', collected: 225, contributors: 3, preparedBy: 'Admin Two', preparedAt: D('2026-11-29T09:00Z'), approvals: [{ name: 'Admin Two', email: 'two@example.com', at: D('2026-11-29T09:05Z') }] } });
// 2.17.1: a request on a name hold (the robot read other first names; made-up people), shown once in the names box (2.18.0: "Names do not match").
put(`${P}/requests/C-0009`, { no: 'C-0009', bp: 'BP-0104', member: 'Jabu Nkosi', person: 'Florence Sample', relationship: 'Parent', dateOfDeath: '2026-12-01', claimant: 'Jabu Nkosi', claimantCell: '0721110000', status: 'pending', file: 'certs/x.jpg', receivedAt: D('2026-12-02T07:40Z'), phoneOpen: true,
  // 2.19.1: a WhatsApp already sent from Phone the family (shown there as "WhatsApp sent …"; the request card shows phone calls only).
  phoneFamily: { kind: 'hold', at: D('2026-12-02T07:45Z'), calls: [{ by: 'Admin Two', byEmail: 'two@example.com', at: D('2026-12-02T08:10Z'), answer: 'whatsapp' }] },
  robotRead: { names: 'ZODWA FLORRA', surname: 'SAMPLE', certNo: 'A1234567', dateOfDeath: '2026-12-01', confidence: 'high' },
  nameCheck: { result: 'mismatch', text: 'Name does not match. List: Florence Sample. Certificate: SAMPLE, ZODWA FLORRA. The surname matches; no first name matches.', list: 'Florence Sample', surname: 'SAMPLE', names: 'ZODWA FLORRA', surnameMatches: true, firstMatches: 0, confidence: 'high', by: 'robot', flag: 'Name may not match — check the certificate' },
  nameHold: { list: 'Florence Sample', certSurname: 'SAMPLE', certNames: 'ZODWA FLORRA', result: 'mismatch', why: 'Name does not match. List: Florence Sample. Certificate: SAMPLE, ZODWA FLORRA. The surname matches; no first name matches.', diff: 'first', by: 'System (name check)', at: D('2026-12-02T07:45Z') } });
// 2.94.0: a request stopped by a support hold, with a check to look at and passed checks (made-up people): the red box with the timeline.
put(`${P}/requests/C-0013`, { no: 'C-0013', bp: 'BP-0105', member: 'Nandi Khumalo', person: 'Nomsa Example', relationship: 'Parent', dateOfDeath: '2026-11-30', claimant: 'Nandi Khumalo', claimantCell: '0723330001', status: 'pending', file: 'certs/x.jpg', receivedAt: D('2026-12-06T07:40Z'),
  checks: 'Claimant cellphone differs from login cellphone; SUPPORT WAS ON HOLD on the date of death, or the hold ended less than 72 hours before the death (L-0006: on hold 28 Nov to 2 Dec 09:08)',
  passed: 'On the family list since 2026-10-03; Died after the group went live (2026-10-01); Reported 6 days after the death; Name on the certificate matches',
  holds: [{ callId: 'L-0006', since: D('2026-11-28T18:21Z'), until: D('2026-12-02T07:08Z') }],
  holdClash: { lines: ['SUPPORT WAS ON HOLD on the date of death, or the hold ended less than 72 hours before the death (L-0006: on hold 28 Nov to 2 Dec 09:08)'], at: D('2026-12-06T07:40Z'), by: 'System' } });
// 2.19.1: a request not accepted for the names, still in Phone the family (the second kind of card). The WhatsApp sent during
// the hold is not shown on it (it was about the hold).
put(`${P}/requests/C-0012`, { no: 'C-0012', bp: 'BP-0108', member: 'Sample Member', person: 'Thandiwe Sample', relationship: 'Parent', dateOfDeath: '2026-11-28', claimant: 'Nomsa Sample', claimantCell: '0722220000',
  status: 'rejected', rejectedFor: 'name-mismatch', rejectedBy: 'Owner and Admin Two', certSurnameRead: 'SAMPLE', certNamesRead: 'NOMVULA THANDI', nameDiff: 'first', receivedAt: D('2026-11-29T07:40Z'),
  nameRejected: { list: 'Thandiwe Sample', certSurname: 'SAMPLE', certNames: 'NOMVULA THANDI', result: 'close', by: 'System (name check)' }, phoneOpen: true,
  phoneFamily: { kind: 'rejected', at: D('2026-12-01T09:00Z'), calls: [{ by: 'Owner', byEmail: 'owner@example.com', at: D('2026-11-30T09:00Z'), answer: 'whatsapp' }] } });
// 2.20.2: a paid request, with the names typed in capitals (made-up people): Support requests shows it folded under Paid, with
// capitals per word ("Thandi Sample").
put(`${P}/requests/C-0005`, { no: 'C-0005', bp: 'BP-0102', member: 'SIPHO DLAMINI', person: 'THANDI SAMPLE', relationship: 'Parent', dateOfDeath: '2026-11-08', claimant: 'sipho dlamini', claimantCell: '0723330000',
  status: 'paid', approvedBy: 'Owner', callId: 'L-0006', paidAmount: 1500, paidAt: D('2026-11-21T10:00Z'), file: 'certs/x.jpg', receivedAt: D('2026-11-09T07:40Z') });
// A closed contribution: two members were kept owing it (one has paid since) and one was removed (rule 7.2).
put(`${P}/calls/L-0006`, { id: 'L-0006', requestNo: 'C-0005', person: 'Thandi Sample', bp: 'BP-0102', amount: 75, open: false, status: 'closed', openedAt: D('2026-11-10T10:00Z'), due: D('2026-11-12T10:00Z'), closedAt: D('2026-11-20T10:00Z'), keptOwing: ['BP-0105', 'BP-0101'], removedAtClose: ['BP-0110'],
  // 2.20.0: the thank-you note and picture show only once the family was paid (made-up figures).
  paidAmount: 1500, paidAt: D('2026-11-21T10:00Z'), collected: 1500, contributors: 20, payoutProof: { file: `${P}/requests/C-0005/payout-proof-1.pdf`, by: 'Owner', at: D('2026-11-21T12:00Z') } });
put(`${P}/calls/L-0007`, { id: 'L-0007', requestNo: 'C-0006', person: 'Mavis Ndlovu', bp: 'BP-0107', amount: 75, open: true, status: 'open', openedAt: D('2026-11-24T10:05Z'), due: D('2026-11-26T10:05Z'), paid: 212, expected: 335 });
['Approved family change', 'Payment confirmed', 'Recorded cash', 'Keyed in family change', 'Signed in with PIN'].forEach((a, i) => put(`${P}/log/l${i}`, { action: a, admin: ['Admin Two', 'Helper', 'Owner'][i % 3], email: 'two@example.com', details: 'BP-010' + i, at: D(`2026-11-25T${String(8 + i).padStart(2, "0")}:00Z`) }));
put(`${P}/errors/e1`, { kind: 'refused', fn: 'memberSignIn', message: 'We could not match those details. Please check your BP number, cellphone number and secret code.', at: D('2026-11-25T09:00Z'), who: 'member' });
put(`${P}/errors/e2`, { kind: 'refused', fn: 'adminFamily', message: 'This family list is full (14 people).', at: D('2026-11-25T10:00Z'), who: 'admin' });
const days = [...Array(7)].map((_, i) => ({ day: `2026-11-${19 + i}`, signIns: [0, 0, 4, 12, 34, 55, 10][i], members: [0, 0, 3, 8, 11, 23, 9][i], slips: [0, 0, 0, 1, 1, 1, 0][i], cash: [0, 2, 3, 4, 5, 5, 6][i] }));
// 2.92.6: the checks of the last nightly check (made-up numbers): ok(id, title) passed; bankCases are what the bank check found.
const ok = (id, title) => ({ id, title, status: 'ok', count: 0, items: [] });
const bankCases = [
  { text: 'P-0440 R150 paid 2026-11-22: probably on bank line L1a2b3c (R300, 2026-11-23): R150 of it is not used by P-0441. Look at the slips, then use Bank lines', bps: ['BP-0101'], facts: [['Payment', 'P-0440 · R150'], ['Paid on', '2026-11-22'], ['Status', 'Confirmed'], ['Paid for', 'L-0006'], ['Kept as credit', 'R75'], ['The slip shows', 'R150'], ['Bank line', 'None linked']] },
  { text: 'P-0401 R65 paid 2026-11-02: confirmed but not seen in the bank', bps: ['BP-0103'], facts: [['Payment', 'P-0401 · R65'], ['Paid on', '2026-11-02'], ['Status', 'Confirmed'], ['Paid for', 'joining fee'], ['Bank line', 'None linked']] },
];
const actions = {
  submitPayment: (d) => ({ payNo: 'P-0460', amount: d.amount, items: d.items, boost: 0, helps: {} }),
  joinInfo: { regFee: 65, levy: 75, payout: 15000, family: 14, open: true, max: 400, full: false },
  helpInfo: { helpCell: '0820000000' },
  // Report a death > Your requests (2.11.0): the signed-in member's own requests, only the safe fields (lib/rules.js memberRequestView).
  // 2.51.0: the three choices on Home (the real server sends none to BP-0105, whose payment waits; here it checks how they look).
  memberBuddy: { token: 'abcdefghjkmnpqrstuvw', amount: 150 },
  buddyInfo: { name: 'Jabu', bp: 'BP-0104', amount: 150, levy: 75, society: 'Busizwe Phuthuma', bank: { bank: 'Sample Bank', accountName: 'Sample Society', accountNumber: '0000000000', branchCode: '000000' } },
  buddyPay: { payNo: 'P-0999' },
  // 2.81.0: the member's own pay link (paylink.js): what the page is told, the proof, and the admin's link (made-up address).
  payLinkInfo: { name: 'Jabu', bp: 'BP-0104', amount: 150, bank: { bank: 'Sample Bank', accountName: 'Sample Society', accountNumber: '0000000000', branchCode: '000000' }, until: Date.parse('2027-01-07T10:00:00Z') },
  payLinkPay: { payNo: 'P-0998' },
  adminPayLink: { url: 'https://members.example.com/?pay=abcdefghjkmnpqrstuvwxyz23456789a', until: Date.parse('2027-01-07T10:00:00Z') },
  memberHold: { choice: { state: 'none', amount: 150, mayStay: true, today: '2026-12-23', last: '2027-01-06' } },
  memberRequests: { requests: [
    // 2.18.0: a request on a name hold, with both names (made-up people).
    { no: 'C-0010', status: 'pending', person: 'Zodwa', received: '2026-12-08T07:40:00.000Z', checked: '', due: '', paid: '', amount: 0, why: 'name-hold', listName: 'Zodwa Sample', certName: 'ZANELE SAMPLE' },
    { no: 'C-0008', status: 'approved', person: 'Mavis', received: '2026-12-05T07:40:00.000Z', checked: '2026-12-06T09:00:00.000Z', due: '2099-12-31T10:00:00.000Z', paid: '', amount: 0 },
    // 2.94.0: not approved because support was on hold on the day of the death: the dates as a timeline.
    { no: 'C-0011', status: 'rejected', person: 'Nomsa', received: '2026-12-04T07:40:00.000Z', checked: '', due: '', paid: '', amount: 0, why: 'hold', died: '2026-11-30', hold: { since: '2026-11-28T18:21:00.000Z', until: '2026-12-02T07:08:00.000Z', again: '' } },
    { no: 'C-0004', status: 'paid', person: 'Thandi', received: '2026-11-02T07:40:00.000Z', checked: '2026-11-03T09:00:00.000Z', due: '2026-11-05T09:00:00.000Z', paid: '2026-11-12T10:00:00.000Z', amount: 15000 },
  ] },
  joinSociety: { bp: 'BP-0352', status: 'active', code: '4821' },
  adminActivate: { societies: [{ sid: SID, name: 'Busizwe Phuthuma', adminName: 'Owner', role: 'full', owner: true, super: true, popiaOk: true }, { sid: 'demo-khaya', name: 'Demo society (practice only)', adminName: 'Owner', role: 'full', owner: true, popiaOk: true }] },
  adminNames: { names: ['Owner', 'Admin Two', 'Helper'] },
  adminInsights: { version: '1.18.2', at: Date.now(), used: { ever: 10, last7: 9, today: 4, everN: 32, last7N: 30, active: 337, trend: [{ week: '2026-11-02', share: 3 }, { week: '2026-11-09', share: 5 }, { week: '2026-11-16', share: 7 }, { week: '2026-11-23', share: 9 }] },
    signIn: { ok: 99, fail: 30, ratePct: 77, reasons: { noMember: 6, cell: 14, code: 10, blocked: 0 } },
    selfService: { weeks: [{ week: '2026-11-02', members: 1, admins: 9 }, { week: '2026-11-09', members: 2, admins: 14 }, { week: '2026-11-16', members: 2, admins: 18 }, { week: '2026-11-23', members: 3, admins: 21 }], deathReports: [{ week: '2026-11-02', n: 0 }, { week: '2026-11-09', n: 1 }, { week: '2026-11-16', n: 0 }, { week: '2026-11-23', n: 2 }] },
    funnels: { pay: { opened: 40, sent: 3 }, report: { opened: 6, sent: 2 } },
    screens: { m: [{ screen: 'home', n: 120 }, { screen: 'signin', n: 80 }, { screen: 'pay', n: 40 }, { screen: 'family', n: 22 }, { screen: 'report', n: 6 }], a: [{ screen: 'home', n: 300 }, { screen: 'todo', n: 210 }, { screen: 'member', n: 150 }, { screen: 'find', n: 90 }, { screen: 'calls', n: 20 }, { screen: 'usage', n: 5 }] },
    admins: { medianHoursToConfirm: 6.5, oldestWaitingHours: 52, workload: [{ name: 'Admin Two', days: ['2026-11-19', '2026-11-20', '2026-11-21', '2026-11-22', '2026-11-23', '2026-11-24', '2026-11-25'].map((d, i) => ({ day: d, approvals: i, confirmed: 2 * i, cash: i % 2, keyed: 1 })) }] },
    busy: [0, 0, 0, 0, 0, 1, 3, 12, 20, 9, 2, 1, 3, 2, 1, 4, 14, 22, 18, 9, 3, 0, 0, 0],
    refusals: [{ message: 'We could not match those details. Please check your BP number, cellphone number and secret code, or ask an admin for help.', n: 56 }, { message: 'A family list can have 14 people. You can add … more.', n: 15 }] },
  // 2.64.0: Errors and slow calls (lib/errlog.js adminProblems), made from invented records by groupIssues.
  adminProblems: {"version":"2.64.0","at":1795608000000,"counts":{"fault":{"d1":5,"d7":6},"refusal":{"d1":3,"d7":3},"slow":{"d1":2,"d7":3},"network":{"d1":1,"d7":2}},"faults":[{"op":"adminTodoMore","n1":2,"n7":2,"last":1795606200000,"loads":2,"causes":["timeout"],"pg":["57014"],"screens":["todo"],"versions":["2.64.0","2.63.0"],"message":"Database error (500): canceling statement due to statement timeout","requests":[{"rid":"k7m2p9qa","at":1795606200000,"n":2,"pid":"pa1b2c3d","screen":"todo","caller":"admin","ms":8040,"from":["server","page"],"pg":"57014","cause":"timeout","version":"2.64.0","messages":["Database error (500): canceling statement due to statement timeout","The page saw 500 reply (internal) on adminTodoMore, screen todo, version 2.64.0. Phone: Android 13 Chrome 120, online"]},{"rid":"h8j9k2m3","at":1795536000000,"n":1,"pid":"pq9r8s7t","screen":"todo","caller":"admin","ms":8100,"from":["server"],"pg":"57014","cause":"timeout","version":"2.63.0","messages":["canceling statement due to statement timeout"]}]},{"op":"adminAlerts","n1":1,"n7":1,"last":1795605840000,"loads":1,"causes":["timeout"],"pg":["57014"],"screens":["todo"],"versions":["2.64.0"],"message":"canceling statement due to statement timeout","requests":[{"rid":"w3x4y5z6","at":1795605840000,"n":1,"pid":"pa1b2c3d","screen":"todo","caller":"admin","ms":8010,"from":["server"],"pg":"57014","cause":"timeout","version":"2.64.0","messages":["canceling statement due to statement timeout"]}]},{"op":"page","n1":1,"n7":1,"last":1795597200000,"loads":1,"causes":[],"pg":[],"screens":["pay"],"versions":["2.64.0"],"message":"A page file did not load: pay.js. Phone: iPhone iOS 17 Safari, online","requests":[{"rid":"","at":1795597200000,"n":1,"pid":"pm2n3p4q","screen":"pay","caller":"member","ms":null,"from":["page"],"pg":"","cause":"","version":"2.64.0","messages":["A page file did not load: pay.js. Phone: iPhone iOS 17 Safari, online"]}]},{"op":"night:holds","n1":0,"n7":1,"last":1795428000000,"loads":0,"causes":["code"],"pg":[],"screens":[],"versions":["2.63.0"],"message":"TypeError: Cannot read properties of undefined (reading 'due')","requests":[{"rid":"","at":1795428000000,"n":1,"pid":"","screen":"","caller":"robot","ms":null,"from":["server"],"pg":"","cause":"code","version":"2.63.0","messages":["TypeError: Cannot read properties of undefined (reading 'due')"]}]}],"loads":[{"pid":"pa1b2c3d","at":1795605840000,"n":3,"screen":"todo","ops":["adminTodoMore","adminAlerts"]}],"slow":[{"op":"adminThisWeek","n1":1,"n7":2,"worst":6100,"median":5150,"last":1795604400000,"screens":["thisweek"]},{"op":"submitPayment","n1":1,"n7":1,"worst":3400,"median":3400,"last":1795600800000,"screens":["pay"]}],"network":[{"op":"submitPayment","n1":1,"n7":1,"last":1795593600000,"kinds":["offline"],"screens":["pay"]},{"op":"read","n1":0,"n7":1,"last":1795356000000,"kinds":["timeout"],"screens":["home"]}],"refusals":[{"op":"memberSignIn","message":"That code does not match. Check it, or ask an admin for a new one.","code":"permission-denied","n1":2,"n7":2,"last":1795600800000},{"op":"submitPayment","message":"You already sent this slip. Look under My payments: it is waiting for a check or already counted.","code":"failed-precondition","n1":1,"n7":1,"last":1795575600000}],"slowMs":3000,"keep":{"refusal":30,"slow":30,"network":30,"fault":180},"full":true},
  adminFileLink: { ok: true, url: 'data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%22300%22 height=%22400%22><rect width=%22300%22 height=%22400%22 fill=%22%23dfe6f0%22/><text x=%2220%22 y=%22200%22 font-size=%2224%22>Slip (made up)</text></svg>' },
  // 2.106.0: Check first, for members on hold (lib/holdclues.js), made up.
  adminHoldClues: { list: [{ bp: 'BP-0105', lines: [{ d: '2026-11-22', amount: 7500 }], undone: [{ no: 'P-0398', amount: 75, day: '2026-11-24' }] }] },
  // 2.106.0: What Claude did (lib/claudedid.js), made up: one to put back, one put back, one that cannot, one asked by an admin, a change
  // written straight into the database, and one turned down.
  adminClaudeDid: () => {
    const at = (d) => Date.parse(`2026-11-${d}T09:00:00Z`), by = (n, d) => ({ by: n, at: { $date: `2026-11-${d}T09:00:00Z` } }), p = (no, kind, d, more) => ({ src: 'prop', no, kind, label: kind, at: at(d), statusNow: 'confirmed', person: false, evidence: {}, does: [], proof: [],
      accepted: by('Sipho', d), confirmed: by('Thandi', d), rejected: null, mayPutBack: '', ...more });
    return { did: [
      p('Q-0011', 'setAmount', '28', { target: { payNo: 'P-0106', bp: 'BP-0104' }, change: { from: 150, to: 75, diff: -75 }, evidence: { line: { d: '2026-11-21', in: 75 }, slipRead: 75 }, reason: 'bank line R75 and slip read R75 agree; P-0106 captured as R150', does: ['BP-0104 owes R75 (was R0).'], mayPutBack: 'yes' }),
      { src: 'db', key: 'log1', action: 'Bank line tied to its payment', details: 'P-0107 to the bank line of 20 Nov: the reference names BP-0102 and the amount agrees', at: at('26') },
      p('Q-0010', 'setMethod', '25', { target: { payNo: 'P-0108', bp: 'BP-0103' }, change: { was: 'Cash to an admin', method: 'Capitec app' }, reason: 'its bank line is an app payment', putBack: 'Q-0012', noBack: 'Q-0010 was already put back (Q-0012).' }),
      p('Q-0009', 'undoCounted', '24', { target: { payNo: 'P-0109', bp: 'BP-0102' }, change: { amount: 75, code: 'bank', window: { from: '2026-11-01', to: '2026-11-21' }, steps: ['BP-0102 owes R75 again.'] }, reason: 'not on the statement', noBack: 'Only a change Claude proposed and two admins confirmed can be put back.' }),
      p('Q-0008', 'amountDown', '22', { target: { payNo: 'P-0110', bp: 'BP-0101' }, change: { from: 100, to: 75 }, person: true, reason: 'The member sent R75', noBack: 'Q-0008 was confirmed more than 30 days ago. Fix it by hand.' }),
    ], notDone: [p('Q-0007', 'setPaidDate', '20', { statusNow: 'rejected', target: { payNo: 'P-0111', bp: 'BP-0104' }, change: { was: '2026-11-18', date: '2026-11-19' }, reason: 'its bank line is a day later', confirmed: null, rejected: { ...by('Sipho', '20'), chip: 'fixed', note: '' } })] };
  },
  adminLedger: { totals: { in: 30965, out: 15150, balance: 15815, reg: 16055, contrib: 11025, ahead: 3750, extra: 120, payouts: 1150, cashFees: 15, otherIn: 0, otherOut: 14000, count: 11 }, held: 3665, full: false,
    check: { ok: true, missing: [], wrong: [], extra: [] },
    waiting: [{ no: 'M-0003', dir: 'out', amount: 40, day: '2026-11-29', reason: 'Bank charges', bankRef: 'FEE NOV', status: 'to-check', recordedBy: 'Thandi', mine: false }],
    rejected: [],
    entries: [
      { id: 'out-C-0002', dir: 'out', kind: 'payout', amount: 1150, day: '2026-11-29', ref: 'C-0002', bp: 'BP-0102', note: 'Sipho Dube · L-0001 PAYOUT', by: 'Sipho' },
      { id: 'pay-P-0790', dir: 'in', kind: 'payment', amount: 150, day: '2026-11-28', ref: 'P-0790', bp: 'BP-0210', parts: { reg: 0, contrib: 75, ahead: 75, extra: 0 }, note: '', by: 'Thandi' },
      { id: 'pay-P-0788', dir: 'in', kind: 'payment', amount: 75, day: '2026-11-28', ref: 'P-0788', bp: 'BP-0144', parts: { reg: 0, contrib: 75, ahead: 0, extra: 0 }, note: '', by: 'Thandi' },
      { id: 'oth-M-0002', dir: 'out', kind: 'other', amount: 9000, day: '2026-11-26', ref: 'M-0002', note: 'App development costs · DEV 26', recordedBy: 'Thandi', by: 'Sipho', canUndo: true },
      // 2.100.0: cash deposit fees (one taken back): one folded row in Other money.
      { id: 'fee-L00000000000000a4', dir: 'in', kind: 'cashFee', amount: 5, day: '2026-12-02', ref: '', note: 'Cash deposit fee kept by the society, bank line of 2 Dec 2026', by: 'The app' },
      // 2.106.0: a payment undone, with the entry it takes back (of): the two show together.
      { id: 'pay-P-0791-undo', dir: 'in', kind: 'payment', amount: -75, day: '2026-11-27', ref: 'P-0791', bp: 'BP-0144', undo: true, of: 'pay-P-0791', parts: { reg: 0, contrib: -75, ahead: 0, extra: 0 }, note: 'Undone: the same money recorded twice', by: 'Sipho' },
      { id: 'fee-L00000000000000a3-2', dir: 'in', kind: 'cashFee', amount: -5, day: '2026-11-27', ref: '', undo: true, of: 'fee-L00000000000000a3', note: 'Cash deposit fee taken back, bank line of 27 Nov 2026', by: 'The app' },
      { id: 'fee-L00000000000000a3', dir: 'in', kind: 'cashFee', amount: 5, day: '2026-11-27', ref: '', note: 'Cash deposit fee kept by the society, bank line of 27 Nov 2026', by: 'The app' },
      { id: 'pay-P-0791', dir: 'in', kind: 'payment', amount: 75, day: '2026-11-26', ref: 'P-0791', bp: 'BP-0144', parts: { reg: 0, contrib: 75, ahead: 0, extra: 0 }, note: '', by: 'Thandi' },
      { id: 'fee-L00000000000000a1', dir: 'in', kind: 'cashFee', amount: 10, day: '2026-11-25', ref: '', note: 'Cash deposit fee kept by the society, bank line of 25 Nov 2026', by: 'The app' },
      { id: 'pay-P-0012', dir: 'in', kind: 'payment', amount: 65, day: '2026-11-20', ref: 'P-0012', bp: 'BP-0007', parts: { reg: 65, contrib: 0, ahead: 0, extra: 0 }, note: '', by: 'Sipho' },
    ] },
  // What a member owes, worked out from the made-up member (as the server does, roughly): registration if unpaid, then L-0007.
  adminOwed: ({ bp }) => {
    const B = 'BP-' + String(bp || '').replace(/\D/g, '').padStart(4, '0'), m = docs[`${P}/members/${B}`] || docs[`${P}/members/BP-0104`];
    const owed = [];
    if (m.regFee.status !== 'paid') owed.push({ no: 'REG', label: 'Once-off registration fee', amount: 65, full: 65, part: 0 });
    if (!(m.calls || {})['L-0007'] || typeof m.calls['L-0007'] === 'object') owed.push({ no: 'L-0007', label: 'Bereavement contribution for the late Mavis Ndlovu', amount: 75, full: 75, part: 0 });
    return { bp: m.bp, name: `${m.name} ${m.surname}`, status: m.status, owed, credit: m.credit || 0, room: 450 - (m.credit || 0), advanceRoom: 6 - Math.floor((m.credit || 0) / 75), levy: 75, regFee: 65, waiting: [] };
  },
  // 2.92.8: the old deposits typed by hand, each with the saved line(s) it can be (lib/adminolddeposits.js adminOldDeposits). Invented.
  adminOldDeposits: (d) => ({ counts: { certain: 1, possible: 1, none: 1 }, total: 220, closed: 2,
    open: [{ id: 'od1', date: '2026-11-15', desc: 'PAYSHAP BP0103 MADEUP', amount: 75, was: '', covered: true, answer: 'certain', aside: false, taken: [],
      lines: [{ key: 'L00000000000000b1', d: '2026-11-16', desc: 'PAYSHAP PAYMENT RECEIVED BP0103 MADEUP', in: 75, bal: 1200, why: 'the same BP number, the same name, 1 day apart' }] },
    { id: 'od2', date: '2026-11-18', desc: 'CASH DEP TOWN', amount: 80, was: 'P-0450', covered: true, answer: 'possible', aside: true, taken: [{ key: 'L00000000000000b6', d: '2026-11-18', what: 'P-0452', why: 'the same name, the same day' }],
      lines: [{ key: 'L00000000000000b2', d: '2026-11-18', desc: 'ATM CASH DEPOSIT TOWN', in: 80, bal: 1280, why: 'the same name, the same day' }, { key: 'L00000000000000b3', d: '2026-11-18', desc: 'CASH DEPOSIT TOWN', in: 80, bal: 1360, why: 'the same name, the same day' }] },
    { id: 'od3', date: '2026-11-21', desc: 'PAYMENT INVENTED', amount: 65, was: '', covered: true, answer: 'none', aside: true, lines: [], taken: [{ key: 'L00000000000000b4', d: '2026-11-21', what: 'P-0461' }] }],
    ...(d.closed ? { closedList: [{ id: 'oc1', date: '2026-11-17', desc: 'PAYSHAP BP0104', amount: 75, status: 'on statement', payNo: '', bp: '', before: [], note: '', line: { key: 'L00000000000000b5', d: '2026-11-17' }, by: 'Admin Two', at: Date.parse('2026-12-26T09:00:00Z') },
      { id: 'oc2', date: '2026-11-19', desc: 'BANK INTEREST', amount: 3.12, status: 'set aside', payNo: '', bp: '', before: [], note: 'Bank interest or money back from the bank', line: null, by: 'Admin One', at: Date.parse('2026-12-26T09:05:00Z') }] } : {}) }),
  adminDeposits: { open: [{ id: 'd1', date: '2026-11-21', desc: 'PAYSHAP ZULU', amount: 65, group: 'PayShap', hint: 'BP-0103?', status: 'open' }, { id: 'd2', date: '2026-11-22', desc: 'CASH DEP VOSLOORUS', amount: 280, group: 'Cash', hint: '', status: 'open' }], total: 345, done: 1 },
  // People listed twice (the server's shape: lib/messages.js adminDuplicates): a child on two family lists.
  adminDuplicates: { pairs: [{ key: 'BP-0102:f3~BP-0108:f2', name: 'thandeka sample', a: { bp: 'BP-0102', member: 'Sipho Dlamini', personId: 'f3', name: 'Thandeka Sample', role: 'dependent', relationship: 'Parent' }, b: { bp: 'BP-0108', member: 'Lerato Mahlangu', personId: 'f2', name: 'Thandeka Sample', role: 'dependent', relationship: 'Child' } }], total: 1 },
  // The checks that were warnings on Home (lib/alerts.js adminAlerts): in To do since 2.10.0.
  // 2.11.2: no notSeen ("Not found in the bank"): a confirmed payment is taken as received.
  adminAlerts: { same: [{ a: 'BP-0106', b: 'BP-0109', why: 'Same ID number', an: 'Bongani Mthembu', bn: 'Zanele Cele' }],
    onward: [{ no: 'C-0005', via: 'Admin Two', paidAt: '2026-11-21', amount: 15000 }], certs: { months: 12, due: 1 } },
  // 2.66.0: Storage and backups (lib/adminstorage.js adminStorage), More > Super admin > Storage and backups. Invented numbers.
  adminStorage: { files: 701, mb: 168, usedMb: 170, freeMb: 1024, pct: 17, waiting: 12, copied: 40, deleted: 25, dueSoon: 8, kept: 68,
    backup: { at: Date.parse('2026-11-24T00:14Z'), days: 1, late: false }, archiveAt: Date.parse('2026-11-24T00:16Z'), deletedAt: Date.parse('2026-11-24T00:16Z'), recent: { at: Date.parse('2026-11-24T00:17Z'), left: 212, failed: 3 }, oldScript: false, copyDays: 90 },
  // 2.111.0: New statement pictures on the same page (lib/adminnewpics.js adminSwapPictures). Invented numbers.
  adminSwapPictures: { max: 25, rows: [{ no: 'P-0401', bp: 'BP-0101', old: 'societies/demo/payments/P-0401/old.png', fresh: 'societies/demo/payments/P-0401/new.png' },
    { no: 'P-0402', bp: 'BP-0102', old: 'societies/demo/payments/P-0402/old.png', fresh: 'societies/demo/payments/P-0402/new.png', why: 'your own membership: a different super admin does it' }] },
  adminMoneyFigures: { regFee: 65, levy: 75, coverFrom: '2026-11-23', creditNow: 150, creditMembers: 1,
    waiting: [{ no: 'P-0452', bp: 'BP-0101', amount: 150, paidOn: '2026-11-25', method: 'EFT', k: 'L' }], settled: {},
    payments: [
      { no: 'P-0401', bp: 'BP-0101', amount: 65, paidOn: '2026-11-10', method: 'EFT / app', k: 'R', seen: false },
      { no: 'P-0402', bp: 'BP-0102', amount: 65, paidOn: '2026-11-11', method: 'Cash to an admin', k: 'R', seen: false },
      { no: 'P-0403', bp: 'BP-0103', amount: 75, paidOn: '2026-11-28', method: 'EFT / app', k: 'L', seen: false },
      { no: 'P-0404', bp: 'BP-0104', amount: 65, paidOn: '2026-11-12', method: 'Cash to an admin', k: 'R', seen: false }],
    creditEntries: [{ at: '2026-11-25', amount: 75, auto: false }],
    calls: [{ id: 'L-0007', amount: 75, open: true, person: 'Mavis Ndlovu', paid: 8, fromCredit: 1 }] },
  adminMarkSeen: { ok: true, marked: 3 },
  // The member list stays on the server: answered with the server's own code (lib/adminroster.js) from the made-up roster.
  adminRoster: async (d) => {
    const R = await import('../../supabase/functions/api/lib/adminroster.js');
    const list = docs[`${P}/stats/roster`].list, soc = docs[P];
    const toD = (v) => (v && v.$date ? new Date(v.$date) : v);
    if (d.op === 'find') return R.find(list, d);
    if (d.op === 'quick') return R.quick(list, d);
    if (d.op === 'list') return R.lists(list, d);
    if (d.op === 'brief') return R.brief(list, d);
    if (d.op === 'summary') return R.summary(list, soc);
    if (d.op === 'slip') return R.slip(list, soc, d);
    if (d.op === 'calls') return ((o) => { if (d.open) for (const id of Object.keys(o.calls)) o.calls[id].amount = docs[`${P}/calls/${id}`].amount; return o; })(R.calls(list, (d.open ? Object.keys(docs).filter((k) => k.startsWith(`${P}/calls/`) && docs[k].open).map((k) => docs[k].id) : d.ids || []).map((id) => docs[`${P}/calls/${id}`]).filter(Boolean).map((c) => ({ ...c, openedAt: toD(c.openedAt), due: toD(c.due) })), soc, d)); // with each one's amount, as the server's openCalls
    if (d.op === 'reconcile') {
      const { reconcile } = await import('../../supabase/functions/api/lib/reconcile.js');
      // 2.92.4: Totals and Excel of a saved statement (id): the made-up statement of adminBankGap below, as the server reads it back.
      const { savedParsed } = await import('../../supabase/functions/api/lib/stmthints.js');
      const saved = async () => { const { lines, closing } = await statementLines(); return savedParsed({ from: '2026-12-01', to: '2026-12-20', opening: 35818.82, closing, keys: lines.map((l) => l.key) }, new Map(lines.map((l) => [l.key, l]))); };
      const figures = actions.adminMoneyFigures, parsed = d.id ? await saved() : R.statement(d.parsed);
      return { figures, result: reconcile({ parsed, figures, roster: list, coverFrom: figures.coverFrom || parsed.from }) };
    }
    return { ok: true };
  },
  adminAdvanceFigures: { levy: 75, boost: { asked: 300, limit: 15000, open: [{ id: 'L-0007', collected: 600, short: 14400, share: 48 }] },
    pot: { receivedMember: 450, receivedAdmin: 105, removed: 75, used: 150, left: 255, leftReturn: 75, whole: 3, rest: 30, holders: 3, returning: 1, balanced: true, expected: 330, creditAll: 330 },
    holders: [{ bp: 'BP-0105', name: 'Nandi Khumalo', credit: 150, whole: 2, rest: 0 }, { bp: 'BP-0101', name: 'Thandi Mokoena', credit: 75, whole: 1, rest: 0 }, { bp: 'BP-0103', name: 'Lindiwe Zulu', credit: 30, whole: 0, rest: 30 }],
    returning: [{ bp: 'BP-0108', name: 'Ayanda Ndlovu', credit: 75 }],
    calls: [{ id: 'L-0007', amount: 75, open: true, person: 'Mavis Ndlovu', openedOn: '2026-11-24', paid: 1, fromCredit: 2, covered: 3, liable: 8, paidLiable: 1, creditLiable: 2, notYet: 5, others: 0 }],
    today: { date: '2026-11-30', paidDirect: 6, paidDirectAmount: 450, fromAdvance: 2, fromAdvanceAmount: 150, newAdvance: 2, newAdvanceAmount: 150, contributed: 8 } },
  // Possible doubles (made-up members and payments): one pair with the same proof file, one already dealt with.
  adminDoubles: { days: 2,
    open: [{ key: 'P-0431+P-0433', bp: 'BP-0103', member: 'Lindiwe Zulu', sameFile: true,
      a: { no: 'P-0431', amount: 75, paidOn: '2026-11-29', items: ['L-0007'], by: 'the member', status: 'confirmed', at: Date.parse('2026-11-29T09:10Z'), file: 'slips/x.jpg' },
      b: { no: 'P-0433', amount: 75, paidOn: '2026-11-29', items: ['ADV1'], by: 'Admin Two', status: 'confirmed', at: Date.parse('2026-11-29T09:14Z'), file: 'slips/y.jpg' } },
    // 2.22.3: one confirmed and one still waiting: Reject on the waiting one, and a plain Undo under a warning on the confirmed one.
    { key: 'P-0436+P-0438', bp: 'BP-0106', member: 'Bongani Mthembu', sameFile: false, kinds: ['double'], stops: ['P-0438'],
      a: { no: 'P-0436', amount: 75, paidOn: '2026-11-30', items: ['L-0007'], by: 'the member', status: 'confirmed', at: Date.parse('2026-11-30T08:02Z'), file: 'slips/x.jpg' },
      b: { no: 'P-0438', amount: 75, paidOn: '2026-11-30', items: ['L-0007'], by: 'Admin Two', status: 'to-check', at: Date.parse('2026-11-30T08:40Z'), file: '' } }],
    done: [{ key: 'P-0420+P-0421', bp: 'BP-0106', member: 'Bongani Mthembu', pair: ['P-0420', 'P-0421'], decision: 'both-real', reason: 'two R75 on the statement', by: 'Owner', at: Date.parse('2026-11-28T10:00Z'), proof: '' }] },
  adminDoubleProof: { ok: true, proof: 'societies/x/payments/P-0420/P-0420 pair proof-1.png' },
  // 2.41.0, Fix the money (made up): money out not booked yet, a credit history to fix, a failed statement check and a fix waiting.
  // 2.84.0: Claude's proposals (lib/adminproposals.js adminProposals), made up: one waiting for a first admin, one for a second.
  adminProposals: { ok: true, on: true, super: true, sw: { on: true, by: 'Thandi', why: '', kinds: {} }, kinds: [{ kind: 'setAmount', label: 'Set a confirmed payment to its real amount', on: true }],
    today: { day: '2026-11-25', made: 2, confirmed: 0 }, caps: { each: 500, day: 2000, waiting: 30, made: 50, confirmAtOnce: 10 },
    list: [
      { no: 'Q-0002', kind: 'setAmount', label: 'Set a confirmed payment to its real amount', statusNow: 'proposed', status: 'proposed', target: { payNo: 'P-0102', bp: 'BP-0104' }, change: { from: 150, to: 75, diff: -75 },
        evidence: { lineKey: 'L1', line: { d: '2026-11-21', in: 75, bal: 1275 }, slipRead: 75 }, reason: 'bank line 21 Nov R75 and slip read R75 agree; P-0102 captured as R150', mayAccept: 'yes', mayConfirm: '', mine: { slip: false, line: false }, needSlip: true },
      { no: 'Q-0001', kind: 'setAmount', label: 'Set a confirmed payment to its real amount', statusNow: 'accepted', status: 'accepted', target: { payNo: 'P-0101', bp: 'BP-0101' }, change: { from: 100, to: 75, diff: -25 },
        evidence: { lineKey: 'L2', line: { d: '2026-11-20', in: 75, bal: 1200 } }, reason: 'bank line 20 Nov R75; P-0101 captured as R100', accepted: { by: 'Sipho', at: { $date: '2026-11-24T09:00:00Z' } },
        mayAccept: '', mayConfirm: 'yes', mine: { slip: false, line: false }, needSlip: false },
      // 2.85.2: one this admin can never confirm (the reason at the top, no Open buttons), and one a super admin confirms with a reason.
      { no: 'Q-0003', kind: 'setAmount', label: 'Set a confirmed payment to its real amount', statusNow: 'accepted', status: 'accepted', target: { payNo: 'P-0103', bp: 'BP-0102' }, change: { from: 155, to: 150, diff: -5 },
        evidence: { lineKey: 'L3', line: { d: '2026-11-22', in: 150, bal: 1350 } }, reason: 'bank line 22 Nov R150; P-0103 captured as R155', accepted: { by: 'Sipho', at: { $date: '2026-11-24T09:30:00Z' } },
        mayAccept: '', mayConfirm: 'You recorded or added what Q-0003 corrects. A different full admin must confirm it.', mine: { slip: false, line: false }, needSlip: true },
      { no: 'Q-0004', kind: 'setAmount', label: 'Set a confirmed payment to its real amount', statusNow: 'accepted', status: 'accepted', target: { payNo: 'P-0104', bp: 'BP-0103' }, change: { from: 80, to: 75, diff: -5 },
        evidence: { lineKey: 'L4', line: { d: '2026-11-23', in: 75, bal: 1425 } }, reason: 'bank line 23 Nov R75; P-0104 captured as R80', accepted: { by: 'Sipho', at: { $date: '2026-11-24T10:00:00Z' } },
        mayAccept: '', mayConfirm: 'yes', mayOverride: true, mine: { slip: false, line: false }, needSlip: false },
    ] },
  // 2.87.0: Approvals (lib/adminapprovals.js), made up: a proposal to accept, one to confirm (opened), an undo suggestion, a top-up
  // suggestion, a tie and a flag; op 'count' is To do's line.
  adminApprovals: (d) => {
    const rows = [
      { key: 'prop:Q-0002', group: 'prop', kind: 'setAmount', changes: 'money', no: 'Q-0002', bps: ['BP-0104'], payNo: 'P-0102', amount: 75, what: 'Q-0002 P-0102 BP-0104 from R150 to R75', why: 'bank line 21 Nov R75 and slip read R75 agree; P-0102 captured as R150', next: 'accept', mayAccept: 'yes', mayConfirm: '', confirmers: 1, state: 'accept', tick: 'accept', chip: '', slip: true, opened: false },
      { key: 'prop:Q-0001', group: 'prop', kind: 'setAmount', changes: 'money', no: 'Q-0001', bps: ['BP-0101'], payNo: 'P-0101', amount: 25, what: 'Q-0001 P-0101 BP-0101 from R100 to R75', why: 'bank line 20 Nov R75; P-0101 captured as R100', next: 'confirm', mayAccept: '', mayConfirm: 'yes', state: 'confirm', tick: 'confirm', chip: 'Accepted by Sipho · open and confirm', slip: false, opened: false },
      { key: 'prop:Q-0004', group: 'prop', kind: 'setAmount', changes: 'money', no: 'Q-0004', bps: ['BP-0103'], payNo: 'P-0104', amount: 5, what: 'Q-0004 P-0104 BP-0103 from R80 to R75', why: 'bank line 23 Nov R75; P-0104 captured as R80', next: 'confirm', mayAccept: '', mayConfirm: 'Claude works for you, so you can accept its proposals but never confirm them.', mayOverride: true, state: 'confirm', tick: 'confirm', over: true, chip: 'Accepted by Sipho · open and confirm (as the admin Claude works for)', slip: false, opened: false },
      { key: 'tus:P-0430', group: 'tus', changes: 'money', no: 'P-0430', bps: ['BP-0105'], payNo: 'P-0430', amount: 25, what: 'P-0430 BP-0105: top-up of R25 to R75', why: 'its bank line shows R75', next: 'accept', mayAccept: 'yes', mayConfirm: '', state: 'accept', tick: 'accept', chip: '', slip: true, opened: false },
      { key: 'tie:L00000000000000aa', group: 'tie', changes: 'records', no: 'L000000', bps: ['BP-0106'], amount: 75, what: 'Bank line 2026-11-26 R75 to P-0441', why: 'same day and amount as P-0441', next: 'accept', mayAccept: 'yes', mayConfirm: '', state: 'accept', tick: 'accept', chip: '', slip: false, opened: false },
      { key: 'tie:L00000000000000ab', group: 'tie', changes: 'records', no: 'L000000', bps: ['BP-0101'], amount: 75, what: 'Bank line 2026-11-26 R75 to P-0444', why: 'same day and amount as P-0444', next: 'accept', mayAccept: 'yes', mayConfirm: '', state: 'accept', tick: 'accept', chip: '', slip: false, opened: false },
      { key: 'prop:Q-0007', group: 'prop', kind: 'setPaidDate', changes: 'records', no: 'Q-0007', bps: ['BP-0102'], payNo: 'P-0447', amount: 150, what: 'Q-0007 P-0447 BP-0102: paid date 2026-11-02 to 2026-11-22 (bank line L4d5e6f)', why: 'its bank line is on 22 Nov', next: 'confirm', mayAccept: '', mayConfirm: 'yes', confirmers: 2, state: 'confirm', tick: 'confirm', chip: 'Accepted by Sipho · open and confirm', inline: true, slip: true, opened: false },
      // With others: one this admin accepted (they may take it back), and one that waits for a different admin.
      { key: 'prop:Q-0005', group: 'prop', kind: 'setAmount', changes: 'money', no: 'Q-0005', bps: ['BP-0104'], payNo: 'P-0105', amount: 75, what: 'Q-0005 P-0105 BP-0104 from R75 to R150', why: 'bank line 24 Nov R150; P-0105 captured as R75', next: 'confirm', mayAccept: '', mayConfirm: 'You accepted Q-0005. A different full admin must confirm it.', mayUnaccept: 'own', confirmers: 1, state: 'yours', tick: 'unaccept', chip: 'Accepted by you · waiting for a second admin', skipAll: true, slip: false, opened: false },
      { key: 'prop:Q-0006', group: 'prop', kind: 'moveToLine', changes: 'records', no: 'Q-0006', bps: ['BP-0105'], payNo: 'P-0431', amount: 75, what: 'Q-0006 P-0431 BP-0105: R75 moved from bank line L1a2b3c (2026-11-20) to bank line L4d5e6f (2026-11-21)', why: 'the slip says 21 Nov', next: 'confirm', mayAccept: '', mayConfirm: 'You recorded or added what Q-0006 corrects. A different full admin must confirm it.', confirmers: 2, state: 'waiting', tick: '', chip: 'Accepted by Sipho · waiting for a second admin', whyNot: 'You recorded or added what Q-0006 corrects. A different full admin must confirm it.', skipAll: true, slip: false, opened: false },
      { key: 'undo:P-0421', group: 'undo', changes: 'money', no: 'P-0421', bps: ['BP-0106'], payNo: 'P-0421', amount: 75, what: 'Undo P-0421 BP-0106 R75: a copy of P-0420, accepted by Sipho', why: 'Same bank line as P-0420 (28 Nov R75)', next: 'confirm', mayAccept: '', mayConfirm: 'yes', state: 'confirm', tick: 'confirm', chip: 'Accepted by Sipho · open and confirm', slip: true, opened: false },
      { key: 'flag:F-0001', group: 'flag', changes: 'notes', no: 'F-0001', bps: ['BP-0107'], amount: 0, what: 'F-0001 May have paid BP-0107', why: 'bank line 27 Nov R75 shows BP-0107 and nothing was recorded from it', next: 'dismiss', mayAccept: '', mayConfirm: '', state: 'look', tick: 'dismiss', chip: '', slip: false, opened: false },
    ];
    const counts = { n: rows.length, mine: 9, toAccept: 4, toConfirm: 4 };
    if (d && d.op === 'count') return { ok: true, counts };
    const g = (key, label, changes, list) => ({ key, label, changes, n: list.length, toAccept: list.filter((r) => r.next === 'accept').length, toConfirm: list.filter((r) => r.next === 'confirm').length, toDismiss: list.filter((r) => r.next === 'dismiss').length });
    const of = (k) => rows.filter((r) => (r.group === 'prop' ? `prop:${r.kind}` : r.group) === k);
    return { ok: true, rows, counts, super: true, chips: { wrong: 'Wrong record', fixed: 'Already fixed', unsure: 'Not sure' }, limits: { money: 10, records: 25, step: 25, openHours: 12 },
      groups: [g('prop:setAmount', 'Proposals: set to the bank amount', 'money', of('prop:setAmount')), g('prop:setPaidDate', 'Proposals: set the paid date', 'records', of('prop:setPaidDate')), g('prop:moveToLine', 'Proposals: move to its own bank line', 'records', of('prop:moveToLine')), g('tus', 'Top-ups Claude suggests', 'money', of('tus')),
        g('tie', 'Bank line ties', 'records', of('tie')), g('undo', 'Recorded twice: undo', 'money', of('undo')), g('flag', "Claude's flags", 'notes', of('flag'))] };
  },
  adminCloseCall: { ok: true, kept: [] }, // 2.95.1: a contribution closed (nav.cjs: Back does not return to its page)
  adminApprovalOpen: { ok: true, key: 'undo:P-0421', slips: [{ payNo: 'P-0421', url: 'about:blank' }], lines: [{ key: 'L00000000000000bb', d: '2026-11-28', in: 75, bal: 1500, desc: 'MADE UP LINE BP-0106' }], facts: [['Copy of', 'P-0420']] },
  // 2.92.6, checks made simple: the last nightly check in full (every check, passed or not; made-up numbers), drawn as a few lines on Checks
  // on all records, and what waits for a yes outside the inbox (Claude's seen marks, other money), rows in Approvals.
  adminMoneyCheck: { ok: true, check: { day: '2026-12-21', at: '2026-12-21T02:00:00Z', by: 'System', passed: 13, failed: 3, unchecked: 0, counts: { payments: 120, members: 40, entries: 300 },
    checks: [
      ok('ledger', 'The money ledger matches payments, payouts, other money and refunds'),
      { id: 'credit', title: "Each member's credit adds up", status: 'fail', count: 1, items: ['BP-0102: credit R150, its credit history adds up to R75'],
        cases: [{ text: 'BP-0102: credit R150, its credit history adds up to R75', bps: ['BP-0102'], facts: [['Credit now', 'R150'], ['Last credit changes', '+R75 on 2026-11-20, +R75 on 2026-11-02']] }] },
      ok('calls', 'Contributions marked paid have the money behind them'), ok('fee', 'Joining fees marked paid have a confirmed payment'),
      ok('collected', 'What each contribution collected matches the money for it'), ok('paidOut', 'No family was paid more than was collected'),
      ok('parts', 'Part payments match confirmed payments'),
      { id: 'statement', title: 'Bank and ledger: each side within R50', status: 'fail', count: 2, gap: -119290, sides: { bankMore: 21500, appMore: 140790, explained: 0 },
        items: ['2026-11-03 to 2026-12-20: The bank has R215.00 more, the app has R1,407.90 more. The bank went up R3500, the ledger up R4692.90.', '4 money-out bank lines (R1192.90) not in the ledger yet: Fix the money, Money out'],
        note: 'Statement 2026-11-03 to 2026-12-20.' },
      { id: 'bank', title: 'Confirmed payments seen in the bank', status: 'fail', count: 2, items: bankCases.map((c) => c.text), cases: bankCases, note: '1 of 2 is probably on a bank line already saved.' },
      ok('twoOpen', 'One contribution per support request'), ok('stopped', 'Nothing is left on a stopped contribution'), ok('boost', 'Help to finish adds up'),
      ok('early', 'Early help adds up'), ok('robotLines', 'Bank lines Claude saved as dealt with without a payment'),
      ok('outside', 'No record changed outside the app'), ok('backup', 'Backup ran last night'), // 2.103.0
    ] } },
  adminWaitingMoney: { ok: true,
    seen: [{ no: 'P-0452', bp: 'BP-0108', amount: 75, paidOn: '2026-11-25', method: 'EFT', status: 'confirmed', from: '2026-11-03', to: '2026-12-20', step: 'accept' },
      // 2.93.3: two to accept and two to confirm, so each group has its links.
      { no: 'P-0460', bp: 'BP-0104', amount: 75, paidOn: '2026-11-26', method: 'EFT', status: 'confirmed', from: '2026-11-03', to: '2026-12-20', step: 'accept' },
      { no: 'P-0461', bp: 'BP-0101', amount: 75, paidOn: '2026-11-27', method: 'EFT', status: 'confirmed', from: '2026-11-03', to: '2026-12-20', step: 'confirm', acceptedBy: 'Thandi' },
      { no: 'P-0462', bp: 'BP-0102', amount: 65, paidOn: '2026-11-28', method: 'EFT', status: 'confirmed', from: '2026-11-03', to: '2026-12-20', step: 'confirm', acceptedBy: 'Thandi' }],
    others: [{ no: 'M-0003', dir: 'out', amount: 40, day: '2026-11-29', reason: 'Bank charges', bankRef: 'FEE NOV', status: 'to-check', recordedBy: 'Thandi', mine: false },
      { no: 'M-0004', dir: 'out', amount: 120, day: '2026-12-02', reason: 'Printing', bankRef: 'PRINT DEC', status: 'to-check', recordedBy: 'Owner', mine: true }],
    counts: { seen: 4, others: 1, mine: 1 } },
  adminSeenDecide: (d) => (d.nos ? { ok: true, results: d.nos.map((no) => ({ no, ok: true, step: 'accepted' })), done: d.nos.length } : { ok: true, no: d.no, seen: d.seen, step: 'accepted' }),
  adminFixMoney: { ok: true, super: true,
    tools: [{ id: 'moneyOut', group: 'out', title: 'Money out not in the ledger', fn: 'adminBookOut', count: 4, ready: 3, line: '4 money-out bank lines are not in the ledger (R1,192.90): 3 ready to send, 1 waiting for a payout to be marked paid.' },
      { id: 'usedLine', group: 'credit', title: 'Credit used, but no "Used for" line', fn: 'adminUsedLineRepair', count: 1, ready: 1, bps: ['BP-0102'], line: '1 member\'s credit history is missing a "Used for" line (the credit stays the same).' }],
    clear: ['Bank lines on the wrong payment', 'Support holds after a restore'],
    checks: [{ id: 'bank', group: 'bank', title: 'Confirmed payments seen in the bank', count: 2, items: ['P-0440 R150 paid 2026-11-22: confirmed but not seen in the bank'],
      cases: [{ text: 'P-0440 R150 paid 2026-11-22: probably on bank line L1a2b3c (R300, 2026-11-23): R150 of it is not used by P-0441. Look at the slips, then use Bank lines', bps: ['BP-0101'], facts: [['Payment', 'P-0440 · R150'], ['Paid on', '2026-11-22'], ['Status', 'Confirmed'], ['Paid for', 'L-0006'], ['Kept as credit', 'R75'], ['The slip shows', 'R150'], ['Bank line', 'None linked']] },
        { text: 'P-0401 R65 paid 2026-11-02: confirmed but not seen in the bank', bps: ['BP-0103'], facts: [['Payment', 'P-0401 · R65'], ['Paid on', '2026-11-02'], ['Status', 'Confirmed'], ['Paid for', 'joining fee'], ['Bank line', 'None linked']] }] },
    { id: 'statement', group: 'out', title: 'Bank and ledger: each side within R50', count: 2, items: ['2026-11-03 to 2026-12-20: The bank has R215.00 more, the app has R1,407.90 more. The bank went up R3500, the ledger up R4692.90.', '4 money-out bank lines (R1192.90) not in the ledger yet: Fix the money, Money out'] }],
    check: { at: '2026-12-21T02:00:00Z', passed: 8, failed: 1, unchecked: 0 },
    waiting: [{ no: 'F-0012', kind: 'bookOut', group: 'out', label: 'Money out from the bank statement, booked in the ledger', summary: 'Book R50 of money out in the ledger: 1 bank fee on a family\'s payment (C-0003, R50)', reason: 'Bank statement 3 Nov to 20 Dec', askedBy: 'Admin Two', at: '2026-12-21T07:00:00Z', mine: false }] },
  adminBookOut: (d) => (d.dryRun ? { ok: true, dryRun: true, later: 0, waiting: '', summary: 'Book R1,142.90 of money out in the ledger: 3 society costs (R1,100), bank charges for Dec 2026 (R42.90) · 1 not booked yet (by hand or waiting)',
    okRows: [{ id: 'cost-1a2b3c4d', kind: 'cost', amount: 400, words: '3 Dec 2026: society cost R400 (bank line L1a2b3c) · printing', by: 'Claude for Owner' },
      { id: 'cost-2b3c4d5e', kind: 'cost', amount: 550, words: '3 Dec 2026: society cost R550 (bank line L2b3c4d) · venue', by: 'Claude for Owner' },
      { id: 'chg-2026-12-3c4d5e6f', kind: 'charges', amount: 42.9, words: 'Dec 2026: bank charges R42.90 (2 lines) · bank charges', by: 'Claude for Owner' }],
    wait: [{ id: 'fee-C-0005-p1-4d5e6f70', kind: 'payoutFee', amount: 50, words: 'bank fee R50 on part 1 of C-0005', why: 'part 1 of C-0005 is not marked paid yet: mark it paid in the app first, then check again', by: 'Claude for Owner' }], hand: [], gone: [],
    hints: [{ key: 'L00000000000000e5', part: 'out', d: '2026-12-03', amount: 150, month: '2026-12', desc: 'TRANSFER MADE UP', looksLikeCharge: false }],
    counts: { open: 4, openTotal: 1192.9, booked: 0, payout: 1, other: 0, lines: 6 } } : { ok: true, waiting: true, no: 'F-0013' }),
  // 2.104.0: what a full reverse would do (the member page, Fix a payment), when the usual undo says by hand.
  adminReversePreview: (d) => ({ ok: true, no: d.no, bp: 'BP-0104', amount: 65, paidOn: '2026-11-20', lines: [{ d: '2026-11-20', in: 65 }], usual: false, steps: ['The joining fee is owed again. The 7 days to pay it start again on the day this is approved.', 'R65 comes out of the money record with a new entry. The first entry stays.'],
    before: { credit: 0, owes: [] }, after: { credit: 0, owes: [{ no: 'REG', amount: 65 }] }, familyPaid: [] }),
  adminReversePayment: () => ({ ok: true, waiting: true, no: 'F-0019', note: 'Sent to a second admin (F-0019). Another full admin approves it in Needs your approval. Nothing has changed yet.' }),
  adminUndoPayment: (d) => (d.dryRun ? { ok: true, no: d.no, bp: 'BP-0103', amount: 75, took: 75, credit: 0, owes: ['L-0007'] } : { ok: true, owes: ['L-0007'] }),
  adminWeekly: { text: '*Busizwe Phuthuma admin summary · 25 Nov 2026*\n\nActive members: 335 of 400\nJoined in the last 7 days: 4\nInvites not sent yet: 12\nFamily lists not registered: 40\nRegistration fee paid: 300 of 335\nFamily changes waiting: 3\nSupport requests being worked on: 1\n\nMembers who signed in this week: 30\nSign-in success this week: 77%\nPayments sent by members themselves: 13%\nItems still waiting: 7\n\nPayments to check: 3\nSupport on hold (contribution not paid): 12' },
  // 2.32.0: This week (lib/week.js adminThisWeek), made-up admin-only aggregates and names.
  adminThisWeek: { from: '2026-11-19', to: '2026-11-25', moneyIn: 1275, moneyN: 15,
    days: ['2026-11-19', '2026-11-20', '2026-11-21', '2026-11-22', '2026-11-23', '2026-11-24', '2026-11-25'].map((day, i) => ({ day, n: i % 3, amount: (i % 3) * 75 + (i === 6 ? 600 : 0) })),
    deaths: [{ id: 'L-0007', collected: 600, limit: 15000, paidBy: 8, short: 14400, daysLeft: 1 }], onHold: 12, newHolds: 2, waiting: { n: 3, oldestHours: 30 }, flags: { opened: 1, closed: 2 }, reminders: 9,
    admins: [{ name: 'Owner', d7: { decided: 9, medianMinutes: 42, takeovers: 0, reminders: 4 }, d30: { decided: 31, medianMinutes: 55, takeovers: 1, reminders: 12 } }, { name: 'Admin Two', d7: { decided: 6, medianMinutes: 130, takeovers: 1, reminders: 5 }, d30: { decided: 20, medianMinutes: 95, takeovers: 2, reminders: 9 } }],
    text: '*This week (19 to 25 Nov)*\n15 payments confirmed this week.\nOpen contributions: 1.\nL-0007: 1 day left to pay\nOn hold: 12 (2 new)\nPayments waiting: 3' },
  // 2.39.0: a payment's fold-out (lib/adminhistory.js): the warning counts, and one payment's history (made-up numbers only).
  // 2.104.0: bank: a saved statement covers the paid date, so the confirm asks for the bank line (not for P-0452: its slip's amount is asked).
  adminPayHistory: (d) => (d.lines ? { lines: {} } : Array.isArray(d.nos) ? { counts: Object.fromEntries(d.nos.map((n, i) => [n, i === 0 ? 2 : 0])) } : { no: d.no, bp: 'BP-0101',
    bank: d.no === 'P-0452' ? null : { stop: 'The statement to Mon, 30 Nov covers this date, but this payment has no bank line. Choose its line, or say why there is none.', to: '2026-11-30',
      lines: [{ key: 'L00000000000000c1', d: '2026-11-25', amount: 65, desc: 'PAYMENT RECEIVED: BP0104 J NKOSI', says: 'names this member' }, { key: 'L00000000000000c2', d: '2026-11-26', amount: 70, desc: 'ATM CASH DEPOSIT TOWN', says: 'names nobody, R5 more (the cash deposit fee)' }] },
    warnings: d.no === 'P-0452' ? [{ kind: 'amount', no: 'P-0440', text: 'R150 confirmed, paid 3 days before (P-0440)' }, { kind: 'credit', text: 'R150 credit added by hand 1 day after ("Advance payment")' }] : [],
    payments: [{ no: d.no, paidOn: '2026-11-25', receivedAt: '2026-11-25T09:12:00Z', amount: 150, status: 'waiting', paid: ['L-0007'], credit: 75, here: true },
      { no: 'P-0440', paidOn: '2026-11-22', receivedAt: '2026-11-22T10:00:00Z', amount: 150, status: 'confirmed', paid: ['L-0006'], credit: 75 },
      { no: 'P-0401', paidOn: '2026-11-02', receivedAt: '2026-11-02T10:00:00Z', amount: 65, status: 'rejected', paid: ['REG'], credit: 0 }],
    morePayments: d.all ? 0 : 3, credit: 75, credits: [{ amount: 75, reason: 'Paid R75 in advance (more than due on P-0440)', at: '2026-11-22T10:05:00Z' }, { amount: -75, reason: 'Used for L-0007', at: '2026-11-24T08:00:00Z' }],
    moreCredits: 0, owes: [{ no: 'L-0007', amount: 75 }], owesTotal: 75 }),
  adminRobotAsk: (d) => ({ ok: true, no: d.no, robotAsk: { by: 'Owner', at: '2026-11-25T12:00:00Z' } }),
  // 2.56.0, Bank vs app: a made-up statement (1 to 20 Dec 2026), worked out by the server's own code (lib/bankgap.js) so the groups add up.
  adminPayers: { payers: [], items: [] }, // 2.90.0: Who pays for whom (nobody yet)
  // 2.90.0: the statement is kept as it is chosen (Bank and fixes); the gap shown stays the made-up one below.
  adminCloseMonth: { ok: true, waiting: true, no: 'F-0032', note: 'Sent to a second admin. Nothing has changed yet.' }, adminReopenMonth: { ok: true, waiting: true, no: 'F-0033', note: 'Sent to a second admin. Nothing has changed yet.' },
  adminSaveBankLines: (d) => ({ ok: true, id: '', lines: ((d.statement || {}).lines || []).length, tied: 0, marked: 0, warnings: [] }),
  adminBankGap: async (d = {}) => {
    if (MONTHS[d.id]) return monthGap(d.id); // 2.107.0: a month that can be closed, one that waits, one that is closed
    const { bankGap } = await import('../../supabase/functions/api/lib/bankgap.js');
    const { forScreen } = await import('../../supabase/functions/api/lib/adminbankgap.js');
    const { withHints } = await import('../../supabase/functions/api/lib/stmthints.js');
    const { withFits } = await import('../../supabase/functions/api/lib/rowfit.js'); // 2.106.0: how sure, and who else
    const { lines, closing } = await statementLines();
    lines[9].park = { note: 'Same surname as a member; not sure which one', who: 'A cousin of BP-0102?', asked: 'Admins group', by: 'Admin Two', at: new Date('2026-12-14T08:00:00Z') };
    const pay = (no, bp, amount, paidOn, status = 'confirmed') => ({ no, bp, amount, paidOn, status, method: 'EFT / app' });
    const ps = [pay('P-0501', 'BP-0101', 75, '2026-12-02'), pay('P-0502', 'BP-0103', 75, '2026-12-03'), pay('P-0503', 'BP-0101', 75, '2026-12-04', 'to-check'),
      pay('P-0504', 'BP-0102', 75, '2026-12-06'), pay('P-0505', 'BP-0104', 75, '2026-12-09'), pay('P-0506', 'BP-0108', 150, '2026-12-12'),
      pay('P-0507', 'BP-0106', 75, '2026-12-10'), pay('P-0508', 'BP-0107', 75, '2026-12-10'), pay('P-0509', 'BP-0109', 65, '2026-12-13', 'undone'),
      pay('P-0510', 'BP-0110', 75, '2026-12-14'), pay('P-0511', 'BP-0111', 75, '2026-12-15'), pay('P-0512', 'BP-0112', 225, '2026-12-11')];
    const ent = (p) => ({ id: `pay-${p.no}`, dir: 'in', kind: 'payment', amount: p.amount, day: p.paidOn, ref: p.no, bp: p.bp });
    const g = bankGap({ statement: { id: '2026-12-01_2026-12-20', from: '2026-12-01', to: '2026-12-20', opening: 35818.82, closing }, lines,
      entries: ps.filter((p) => p.status !== 'to-check').map(ent).concat([{ id: 'pay-P-0509-undo', dir: 'in', kind: 'payment', amount: -65, day: '2026-12-14', ref: 'P-0509' },
        { id: 'oth-M-0009', dir: 'out', kind: 'other', amount: 200, day: '2026-12-12', ref: 'M-0009' }]),
      others: [{ no: 'M-0009', dir: 'out', amount: 200, day: '2026-12-12', status: 'confirmed' }],
      payments: ps, ties: [{ key: lines[0].key, payNos: ['P-0501'], how: 'app', rule: 't0' }, { key: lines[1].key, payNos: ['P-0502'], how: 'admin' }, { key: lines[10].key, payNos: ['P-0509'], how: 'admin' },
        { key: lines[16].key, payNos: [], note: 'Bank interest, invented' }], // 2.92.4: a note an admin saved (Explained, with Take the note off)
      people: [{ bp: 'BP-0102', n: 'Sipho', s: 'Madeupname' }, { bp: 'BP-0110', n: 'Lindiwe', s: 'Madeup', c: '0725550188' }],
      memory: new Map([['INVENTEDMOM N', [{ bp: 'BP-0111', n: 3, last: '2026-11-15' }]]]) });
    GAP = hinted(forScreen(g, false, new Map(lines.map((l) => [l.key, l]))), withHints);
    Object.assign(GAP, withFits(GAP, g.match));
    return { statements: [{ id: '2026-12-01_2026-12-20', from: '2026-12-01', to: '2026-12-20', lines: lines.length }, ...monthList()],
      gap: { ...GAP, close: { state: 'open', why: 'It cannot be closed yet.', may: false, wait: null } },
      suggest: [{ key: lines[13].key, keys: [lines[13].key], payNos: ['P-0512'], by: 'Claude for Owner', why: 'R225 on the slip and the line, branch 4471 on both, 5 days apart' }] };
  },
  // 2.106.0, "If you do this" on an opened row of Do next: the member owes R75, and the bank has the line's amount less more.
  adminBankEffect: async (d) => {
    if (!GAP) await actions.adminBankGap();
    const { bankMore, appMore } = GAP.sides, at = (id) => GAP.groups.flatMap((g) => g.rows).find((x) => x.keys.includes(id) || (x.refs || []).includes(id));
    if (d.kind === 'tie') { const l = at(d.keys[0]), p = at(d.nos[0]), bps = [...new Set(d.nos.map((n) => at(n).bp).join(', ').split(', '))], n = l === p ? 0 : Math.min(l.bank || 0, p.app || 0); return { effect: { member: null, same: bps, sides: { before: { bankMore, appMore }, after: { bankMore: bankMore - n, appMore: appMore - n } } } }; }
    if (d.kind === 'date') return { effect: null };
    const x = at(d.key || d.nos[0]), c = x.amount;
    return { effect: { member: { bp: x.bp, before: { owes: 75, credit: 0 }, after: { owes: 0, credit: Math.max(0, c / 100 - 75) } }, sides: { before: { bankMore, appMore }, after: { bankMore: bankMore - (x.bank || 0), appMore } } } };
  },
  // 2.106.0: Money's row and Checks: the two sides of the page above.
  adminBankSides: async () => { if (!GAP) await actions.adminBankGap(); return { sides: { id: GAP.id, from: GAP.from, to: GAP.to, bankMore: GAP.sides.bankMore, appMore: GAP.sides.appMore, apart: GAP.apart, age: 0 } }; },
  adminTieAsk: { ok: true, waiting: true, no: 'F-0014', asked: 1, refused: [] },
  // 2.59.0: the payer memory (More > Payers, Learned from bank ties), admins only. Invented.
  adminPayerMemory: { rows: [{ key: 'pm0123456789abcdef', text: 'INVENTEDMOM N', forgot: 0, bps: [{ bp: 'BP-0111', n: 3, first: '2026-10-02', last: '2026-11-15' }] },
    { key: 'pmfedcba9876543210', text: 'MADEUP T', forgot: 1, bps: [{ bp: 'BP-0104', n: 1, first: '2026-11-09', last: '2026-11-09' }, { bp: 'BP-0106', n: 2, first: '2026-10-09', last: '2026-12-09' }] }] },
  adminPayerForget: { ok: true, bp: 'BP-0111', was: 3 },
  adminAutoTie: { ok: true, tied: 1, amount: 7500 },
  // 2.72.0: cash batches (made up): one open waiting for the statement, one with a line of its total and no code, one tied.
  adminCashBatches: {
    batches: [{ no: 'CB-1003', payNos: ['P-0521', 'P-0522', 'P-0523'], total: 21500, day: '2026-12-16', status: 'open', by: 'Admin Two', likely: [], waiting: [], issues: [] },
      { no: 'CB-1002', payNos: ['P-0518', 'P-0519', 'P-0520'], total: 22500, day: '2026-12-15', status: 'open', by: 'Owner', likely: [{ key: 'L00000000000000c2', d: '2026-12-16', bank: 22500, why: 'Exactly the batch total, 1 day after the day it was paid in, and no code on the line' }], waiting: [], issues: [] },
      { no: 'CB-1001', payNos: ['P-0515', 'P-0516'], total: 15000, day: '2026-12-09', status: 'tied', by: 'Owner', tie: { key: 'L00000000000000c1', how: 'app' }, likely: [], waiting: [], issues: [] }],
    cash: [{ no: 'P-0524', bp: 'BP-0104', amount: 7500, paidOn: '2026-12-18', status: 'confirmed', batch: '' }, { no: 'P-0525', bp: 'BP-0106', amount: 6500, paidOn: '2026-12-18', status: 'to-check', batch: '' },
      { no: 'P-0526', bp: 'BP-0108', amount: 7500, paidOn: '2026-12-19', status: 'confirmed', batch: '' }, { no: 'P-0521', bp: 'BP-0101', amount: 7500, paidOn: '2026-12-15', status: 'confirmed', batch: 'CB-1003' }] },
  adminCashBatch: (d) => ({ ok: true, batch: { no: 'CB-1004', payNos: d.payNos || [], total: 14000, day: d.day || '2026-12-19', status: 'open' } }),
  // 2.101.0: joining fees groups (made up): one group with a fee not covered, one change that waits, and what is still free.
  adminJoinFees: async () => {
    const { sumOf, sumWords, overWords, heldIn, keptIn } = await import('../../supabase/functions/api/lib/joinfees.js');
    const L = (i, d, amount, desc = 'CASH DEPOSIT INVENTEDTOWN', more = {}) => ({ key: `L00000000000000d${i}`, d, desc, amount: amount * 100, holds: heldIn(amount, 65), kept: keptIn({ amount, desc }, 65), ...more });
    const P = (i, bp, more = {}) => ({ no: `P-04${i}`, bp, paidOn: '2026-11-12', amount: 6500, method: 'Cash to an admin', ...more });
    const all = (lines, pays) => { const sum = sumOf(lines.map((l) => ({ amount: l.amount / 100, desc: l.desc })), pays.map((p) => ({ amount: p.amount / 100 })), 65); return { lines, pays, sum, words: sumWords(sum), over: overWords(sum) }; };
    return { fee: 6500, last: '2026-11-30', waiting: [],
      groups: [{ no: 'JF-0001', name: 'Early November joining fees', from: '2026-11-01', to: '2026-11-15', status: 'on', by: 'Admin Two', at: new Date('2026-12-20T08:00:00Z'), ...all([L(1, '2026-11-09', 140), L(2, '2026-11-11', 70), L(3, '2026-11-13', 65, 'PAYMENT RECEIVED INVENTED')], [P(11, 'BP-0101'), P(12, 'BP-0103'), P(13, 'BP-0104'), P(14, 'BP-0106'), P(15, 'BP-0107')]) }],
      free: { lines: [L(4, '2026-11-18', 130, undefined, { tick: true }), L(5, '2026-11-21', 70, undefined, { tick: true }), L(6, '2026-11-24', 65, 'PAYMENT RECEIVED MADEUPNAME', { tick: false, hint: 'May be from BP-0110: look in Say who paid first' })],
        pays: [P(21, 'BP-0108', { paidOn: '2026-11-17', tick: true }), P(22, 'BP-0109', { paidOn: '2026-11-19', tick: true }), P(23, 'BP-0111', { paidOn: '2026-11-20', tick: true }), P(24, 'BP-0112', { paidOn: '2026-11-22', tick: true })] } };
  },
  adminJoinFeesAsk: { ok: true, waiting: true, no: 'F-0015', note: 'Sent to a second admin. Nothing has changed yet.' },
  // 2.72.0: Ties to look at (super admins): an old one-tap tie where a line of the paid date names the member (made up).
  adminTiesToLook: { rows: [{ no: 'P-0498', bp: 'BP-0105', amount: 7500, paidOn: '2026-11-20', tied: { key: 'L00000000000000a1', d: '2026-11-14', days: -6, names: false }, better: { key: 'L00000000000000a2', d: '2026-11-20', amount: 7500, tiedTo: '' } },
    { no: 'P-0466', bp: 'BP-0102', amount: 7500, paidOn: '2026-11-09', tied: { key: 'L00000000000000a3', d: '2026-11-11', days: 2, names: false }, better: { key: 'L00000000000000a4', d: '2026-11-09', amount: 7500, tiedTo: 'P-0471' } }] },
  adminSetAutoTie: { ok: true, on: true },
  // 2.100.0: the cash deposit fees in the ledger: the switch and what it would add (made up).
  adminCashFees: { on: false, add: { added: 14, addedR: 70, back: 0, backR: 0 }, booked: { count: 0, amount: 0 } }, adminSetCashFees: { ok: true, on: true, done: { added: 14, addedR: 70, back: 0, backR: 0 } },
  // 2.70.0: the BP number as the bank reference (made up): Home's card for BP-0101, and Money > Reference reminders.
  memberRefTip: { show: true, bp: 'BP-0101', no: 'P-0410' },
  adminRefTips: { from: '2026-09-23', share: { now: { month: '2026-12', lines: 504, bp: 312, pct: 62 }, before: { month: '2026-11', lines: 429, bp: 249, pct: 58 } },
    rows: [{ bp: 'BP-0103', n: 'Lindiwe', s: 'Zulu', c: '0721234562', lines: 4, without: 4, lastHad: false }, { bp: 'BP-0107', n: 'Sipho', s: 'Dlamini', c: '0721234566', lines: 3, without: 2, lastHad: false },
      { bp: 'BP-0102', n: 'Sipho', s: 'Ndlovu', c: '', lines: 2, without: 1, lastHad: false }, { bp: 'BP-0104', n: 'Jabu', s: 'Nkosi', c: '0721234563', lines: 5, without: 1, lastHad: true }] },
  adminPopiaStats: { version: '2026-11-20', rulesVersion: '2026-11-27', accepted: 214, rulesAccepted: 220, active: 337, waiting: 0, admins: [{ name: 'Owner', ok: true, when: Date.now() }, { name: 'Helper', ok: false }], missing: [{ bp: 'BP-0104', name: 'Jabu Nkosi', cell: '0721234563', privacy: true, rules: false }, { bp: 'BP-0105', name: 'Thandi Zulu', cell: '0721234564', privacy: false, rules: false }] },
};
/**
 * The made-up statement of Bank and fixes (1 to 20 Dec 2026): its lines with their keys and the closing balance. 2.92.4: two lines for
 * the hints of Say who paid (a second joining fee of BP-0108, whose fee is paid; R40 from BP-0113) and a line an admin saved a note on.
 */
async function statementLines() {
  const { lineKey } = await import('../../supabase/functions/api/lib/reconcile.js');
  let bal = 3581882;
  const rows = [['2026-12-02', 75, 0, 0, 'PAYMENT RECEIVED BP0101 MADEUP'], ['2026-12-03', 80, 0, 5, 'CASH DEPOSIT BP0103 TOWN'], ['2026-12-04', 75, 0, 0, 'PAYMENT RECEIVED BP0101 MADEUP'],
    ['2026-12-05', 75, 0, 0, 'PAYMENT RECEIVED S MADEUPNAME'], ['2026-12-06', 150, 0, 0, 'PAYMENT RECEIVED BP0105 MADEUP'], ['2026-12-07', 75, 0, 0, 'IMMEDIATE PAYMENT SOMEONE'],
    ['2026-12-08', 0, 400, 0, 'TRANSFER PRINTING'], ['2026-12-09', 75, 0, 0, 'PAYMENT RECEIVED BP0104'], ['2026-12-10', 150, 0, 0, 'PAYMENT RECEIVED BP0106 BP0107'],
    // 2.58.0 (R2): a line parked with a note, and a line whose payment was undone.
    ['2026-12-11', 50, 0, 0, 'PAYMENT RECEIVED INVENTED COUSIN'], ['2026-12-13', 65, 0, 0, 'PAYMENT RECEIVED BP0109'],
    // 2.59.0 (R3): a member's cellphone number, a payer the app learned, and a line only Claude tied (from the slip).
    ['2026-12-14', 75, 0, 0, 'PAYMENT RECEIVED 072 555 0188'], ['2026-12-15', 75, 0, 0, 'IMMEDIATE PAYMENT N INVENTEDMOM'], ['2026-12-16', 225, 0, 0, 'CASH DEPOSIT TOWN'],
    // 2.92.4: "Paid twice?" and "Odd amount" (lib/stmthints.js), and a line with an admin's note.
    ['2026-12-17', 65, 0, 0, 'PAYMENT RECEIVED BP0108 MADEUP'], ['2026-12-18', 40, 0, 0, 'PAYMENT RECEIVED BP0113 MADEUP'], ['2026-12-19', 12.5, 0, 0, 'INTEREST RECEIVED']];
  const lines = rows.map(([d, i, o, f, desc]) => { bal += Math.round(i * 100) - Math.round(o * 100) - Math.round(f * 100); const l = { d, in: i, out: o, fee: f, bal: bal / 100, desc }; return { ...l, key: lineKey(l) }; });
  return { lines, closing: bal / 100 };
}
/** 2.92.4: the hints the server puts on Say who paid rows (adminBankGap), with made-up members: BP-0108's joining fee is paid. */
const hinted = (gap, withHints) => ({ ...gap, groups: withHints(gap.groups, [{ bp: 'BP-0108', regFee: { status: 'paid' } }, { bp: 'BP-0113', regFee: { status: 'paid' } }], { regFee: 65, levy: 75 }) });
/**
 * 2.107.0, close a month (made up): November can be closed, October waits for a second admin (this admin may approve), September is closed
 * and so is August, so the hint about "Super admin confirms alone" shows. Each has two matched payments, R30 with no payment yet (one line
 * still to tidy up) and a noted line. What a closed one holds is marked shut, as the server does (lib/closestate.js markShut).
 */
const MONTHS = { '2026-11-01_2026-11-30': 'open', '2026-10-01_2026-10-31': 'wait', '2026-09-01_2026-09-30': 'closed' };
const monthList = () => Object.keys(MONTHS).map((id) => ({ id, from: id.slice(0, 10), to: id.slice(11), lines: 4 })).concat([{ id: '2026-08-01_2026-08-31', from: '2026-08-01', to: '2026-08-31', lines: 0 }]);
async function monthGap(id) {
  const { bankGap } = await import('../../supabase/functions/api/lib/bankgap.js'), { forScreen } = await import('../../supabase/functions/api/lib/adminbankgap.js'), { lineKey } = await import('../../supabase/functions/api/lib/reconcile.js');
  const { span } = await import('../../supabase/functions/api/lib/closemonth.js');
  const from = id.slice(0, 10), to = id.slice(11), m = from.slice(0, 7), state = MONTHS[id]; let bal = 250000;
  const lines = [['04', 75, 'PAYMENT RECEIVED BP0101 MADEUP'], ['09', 150, 'PAYMENT RECEIVED BP0104 MADEUP'], ['17', 30, 'IMMEDIATE PAYMENT SOMEONE INVENTED'], ['28', 12.5, 'INTEREST RECEIVED']]
    .map(([d, i, desc]) => { bal += Math.round(i * 100); const l = { d: `${m}-${d}`, in: i, out: 0, fee: 0, bal: bal / 100, desc }; return { ...l, key: lineKey(l) }; });
  const ps = [{ no: 'P-0301', bp: 'BP-0101', amount: 75, paidOn: `${m}-04` }, { no: 'P-0302', bp: 'BP-0104', amount: 150, paidOn: `${m}-09` }].map((p) => ({ ...p, status: 'confirmed', method: 'EFT / app' }));
  const g = forScreen(bankGap({ statement: { id, from, to, opening: 2500, closing: bal / 100 }, lines, payments: ps, entries: ps.map((p) => ({ id: `pay-${p.no}`, dir: 'in', kind: 'payment', amount: p.amount, day: p.paidOn, ref: p.no, bp: p.bp })),
    ties: [{ key: lines[0].key, payNos: ['P-0301'], how: 'app', rule: 't0' }, { key: lines[1].key, payNos: ['P-0302'], how: 'admin' }, { key: lines[3].key, payNos: [], note: 'Bank interest, invented' }] }), false, new Map(lines.map((l) => [l.key, l])));
  if (state === 'closed') g.groups.forEach((x) => x.rows.forEach((r) => { r.shut = span({ from, to }, true); }));
  g.close = state === 'closed' ? { state, why: '', may: true, wait: null, moved: false, alone: true, closed: { at: new Date('2026-12-02T09:20:00Z'), by: 'Admin Two', askedBy: 'Owner', sides: { bankMore: g.sides.bankMore, appMore: g.sides.appMore } } }
    : { state: 'open', why: '', may: state === 'open', wait: state === 'wait' ? { no: 'F-0031', kind: 'closeMonth', by: 'Admin Two', at: new Date('2026-12-02T09:20:00Z'), mine: false, may: true, reason: 'Balanced: each side is R50 or less' } : null };
  return { statements: [{ id: '2026-12-01_2026-12-20', from: '2026-12-01', to: '2026-12-20', lines: 17 }, ...monthList()], gap: g, suggest: [] };
}
module.exports = { docs, actions, SID, P };
