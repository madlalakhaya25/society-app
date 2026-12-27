// Payments recorded from the bank statement, the way the admin app's "Record from the bank statement" does it
// (adminRecordFromStatement): a payment waiting to be checked ('to-check'), the statement line marked as used, a log line and
// the next payment number. Never confirms: a different admin checks and confirms in the app (two-admin rule).
//
// 2.105.0: retired. Writing to the database by SQL is no longer a route: use robot.mjs record, or an admin records it in the app.
// Usage: node tools/money/record.mjs context.json entries.json out.sql
//   context.json: the result of the "context" query (in the skill until 2.104.0)
//     { society: {levy, regFee, regFeeLive}, calls: [...open calls], nextPay, members: {bp: member}, payments: [...their payments] }
//   entries.json: [{ bp, amount, date: 'YYYY-MM-DD', line: 'Payment Received: Bp-0042', bal: 1234.50, why: 'BP number' }]
//   admin: --email <recorder's email> --name <recorder's name> (the owner who asked for this)
// Writes one guarded DO block: it stops, changing nothing, if the counter moved, a line or payment number is already used,
// the member has a payment waiting, or her holds and paid claims changed since context.json was read.
// Prints what each payment pays and any possible doubles: stop and look if there are any.
import fs from 'fs';
import crypto from 'crypto';
import * as rules from '../../supabase/functions/api/lib/rules.js';

const [ctxFile, entFile, outFile] = process.argv.slice(2).filter((a, i, all) => !a.startsWith('--') && !(all[i - 1] || '').startsWith('--'));
const arg = (k) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : null; };
const email = arg('email'), name = arg('name');
if (!ctxFile || !entFile || !outFile || !email || !name) { console.error('usage: node record.mjs context.json entries.json out.sql --email E --name N'); process.exit(1); }

const ctx = JSON.parse(fs.readFileSync(ctxFile, 'utf8'));
const entries = JSON.parse(fs.readFileSync(entFile, 'utf8'));
const sid = 'societies/busizwe-phuthuma';
const h = (s) => crypto.createHash('sha256').update(s).digest('hex');
const q = (o) => "'" + JSON.stringify(o).replace(/'/g, "''") + "'::jsonb";
const lit = (s) => "'" + String(s).replace(/'/g, "''") + "'";
const now = new Date().toISOString();
const start = Number(ctx.nextPay);
let n = start, rows = [], guards = [], problems = 0;

for (const e of entries) {
  const m = ctx.members[e.bp];
  if (!m) { console.log(e.bp, 'not in context.json'); problems++; continue; }
  const pays = ctx.payments.filter((p) => p.bp === e.bp);
  const pending = pays.filter((p) => p.status === 'to-check');
  const owed = rules.owedItems(ctx.society, m, ctx.calls, pending);
  const items = rules.defaultItems(owed, e.amount, Number(ctx.society.levy || 75));
  const due = owed.filter((o) => items.includes(o.no)).reduce((t, o) => t + o.amount, 0);
  const plan = rules.planFor(e.amount, items, owed, ctx.society, { keepRound: rules.keepsRound({ from: e.line }) });
  const doubles = rules.possibleDoubles({ bp: e.bp, amount: e.amount, paidOn: e.date, receivedAt: Date.now() }, pays).map(rules.doubleOf);
  n += 1;
  const no = 'P-' + String(n).padStart(4, '0');
  console.log(no, e.bp, 'R' + e.amount, e.date, '| owed', owed.map((o) => o.no).join(',') || '-', '| pays', items.join(',') || 'credit only',
    '| credit', plan.credit, '| waiting', pending.length, '| possible doubles', doubles.length);
  if (pending.length || doubles.length || !items.length) problems++;
  const id = 'line' + h(`${e.date}|${Number(e.amount).toFixed(2)}|${Number(e.bal).toFixed(2)}`).slice(0, 24);
  const textId = 'line' + h(e.line).slice(0, 24);
  const how = e.why === 'BP number' ? '(BP number in the reference)' : "(the member's name, no BP number in the reference)";
  const checks = [rules.amountNote(e.amount, due), `Recorded by ${name} from the bank statement ${how}.`].filter(Boolean).join('; ');
  const pay = { no, bp: e.bp, member: `${m.name || ''} ${m.surname || ''}`.trim(), items, amount: e.amount, due,
    plan: { paid: plan.paid, took: plan.took, credit: plan.credit, roundup: plan.roundup, short: plan.short, parts: plan.parts },
    paidOn: e.date, method: 'Bank deposit', from: `Bank statement: ${e.line}`, recordedBy: email, recordedByName: name, source: 'statement',
    file: '', fileHash: '', checks, doubles, status: 'to-check', receivedAt: { $date: now } };
  const dep = { id, date: e.date, desc: e.line, amount: e.amount, status: 'assigned', bp: e.bp, payNo: no, by: name, at: { $date: now }, decidedAt: { $date: now } };
  const lid = crypto.randomBytes(10).toString('hex');
  const log = { at: { $date: now }, admin: name, email, action: 'Recorded from the bank statement', details: `${no} ${e.bp} R${e.amount}` };
  guards.push(`if exists(select 1 from public.docs where path in (${[`${sid}/payments/${no}`, `${sid}/deposits/${id}`, `${sid}/deposits/${textId}`].map(lit).join(',')})) then raise exception '${no}: already used'; end if;`,
    `if exists(select 1 from public.docs where coll='payments' and data->>'bp'=${lit(e.bp)} and data->>'status'='to-check') then raise exception '${e.bp}: a payment is waiting'; end if;`,
    `if not exists(select 1 from public.docs where path=${lit(`${sid}/members/${e.bp}`)} and coalesce(data->'calls','{}'::jsonb)=${q(m.calls || {})} and coalesce(data->'onHold','null'::jsonb)=${q(m.onHold || null)}) then raise exception '${e.bp}: changed'; end if;`);
  rows.push(`(${lit(`${sid}/payments/${no}`)},${lit(`${sid}/payments`)},'payments',${lit(no)},${q(pay)})`,
    `(${lit(`${sid}/deposits/${id}`)},${lit(`${sid}/deposits`)},'deposits',${lit(id)},${q(dep)})`,
    `(${lit(`${sid}/log/${lid}`)},${lit(`${sid}/log`)},'log',${lit(lid)},${q(log)})`);
}

fs.writeFileSync(outFile, `do $$ begin
 if (select (data->>'nextPay')::int from public.docs where path='${sid}/private/counters')<>${start} then raise exception 'counter moved'; end if;
 ${guards.join('\n ')}
 insert into public.docs(path,parent,coll,id,data) values
 ${rows.join(',\n ')};
 update public.docs set data=jsonb_set(data,'{nextPay}','${n}'::jsonb), version=version+1, updated_at=now() where path='${sid}/private/counters';
end $$;\n`);
console.log(problems ? `${problems} to look at before running ${outFile}` : `ok: ${outFile} records ${n - start} payment(s)`);
