#!/usr/bin/env python3
"""Bank statement against the app: which members have money in the bank that the app does not show.

Usage:
  pdftotext -layout statement.pdf st.txt
  python3 -I tools/money/statement_check.py st.txt payments.json members.json [--from 2026-11-06 --to 2026-12-07] > report.md

payments.json and members.json come from the two SQL queries in .claude/skills/bank-statement-check/SKILL.md (saved to files, never
pasted into chat). Works per member, not per line: every bank line that names the member (their BP number, or initial + surname
when that surname belongs to one member only) against every app payment of theirs that is not rejected or undone. One bank line
captured as two app payments, two lines captured as one, and dates a few days apart all come out right this way.

Output (Markdown, private: it has names): members with more money in the bank than in the app, with every line and payment side
by side; lines nobody could be linked to; and a summary. Nothing is written anywhere else.
"""
import json, re, sys, argparse, datetime as dt
from collections import defaultdict

NUM = r'-?\d{1,3}(?: \d{3})*\.\d\d'
CATS = r'(Payment Received|Cash Deposit|Digital Payments|Allowance|Account Payment Received|Account Payment|Interest|Fees?)'


def parse_statement(path):
    """Capitec 'Stokvel Account Statement' text (pdftotext -layout): one dict per dated line, money in only."""
    out = []
    for i, raw in enumerate(open(path, encoding='utf-8', errors='replace')):
        m = re.match(r'\s*(\d\d/\d\d/\d{4})\s+(.*)$', raw.rstrip())
        if not m:
            continue
        rest, nums = m.group(2), []
        while True:
            mm = re.search(r'\s(' + NUM + r')\s*$', rest)
            if not mm:
                break
            nums.insert(0, float(mm.group(1).replace(' ', '')))
            rest = rest[:mm.start()]
        if len(nums) < 2:
            continue
        desc = re.sub(r'\s{2,}' + CATS + r'\s*$', '', rest.strip())
        desc = re.sub(r'\s(Cash Deposit|Payment Received)$', '', desc)
        amt, bal = nums[0], nums[-1]
        if amt <= 0 or desc.startswith('Interest'):
            continue
        d = dt.datetime.strptime(m.group(1), '%d/%m/%Y').date()
        out.append({'i': i, 'date': d, 'desc': desc, 'amount': amt, 'bal': bal})
    return out


def bp_numbers(desc):
    """Member numbers in a reference: 'Bp-0042', 'Bp0042', 'Bp 42', '0042', 'No 0042', and the typing slips seen so far:
    the letter o for zero ('Bpoo42') and 'Pb 42'."""
    t = re.sub(r'\d{6,}', ' ', desc)  # account and transfer numbers
    t = re.sub(r'(?i)(?<=bp)[o]+|(?<=bp[\s\-_])[o]+', lambda m: '0' * len(m.group(0)), t)
    t = re.sub(r'(?i)\bpb\b', 'bp', t)
    found = {int(n) for n in re.findall(r'(?i)(?:bp|no)[\s\-_.:]*0*(\d{1,4})(?!\d)', t)}
    found |= {int(n) for n in re.findall(r'(?<![\d])0(\d{3})(?![\d])', t)}
    return {'BP-%04d' % n for n in found if n > 0}


def words(s):
    return re.findall(r'[a-z]+', (s or '').lower())


def link(lines, pays, mems):
    """Link bank lines to members. Returns ({bp: [line + 'how']}, [unlinked lines]). pays: app payments that are not
    rejected or undone; mems: {bp: member}."""
    # surname -> members; only a surname that one member has identifies her
    by_surname = defaultdict(list)
    for bp, m in mems.items():
        if m.get('surname'):
            by_surname[m['surname'].lower()].append(bp)
    # names that paid for a member before (payment 'from' or a statement line already captured for them)
    payer_names = defaultdict(set)
    for p in pays:
        f = re.sub(r'^Bank statement:\s*(PayShap\s+)?Payment Received:\s*', '', p.get('from') or '')
        if f and not f.startswith('Admin') and not re.fullmatch(r'[\d ]+', f):
            payer_names[f.strip().lower()].add(p['bp'])

    def who(desc):
        bps = {b for b in bp_numbers(desc) if b in mems}
        if bps:
            return bps, 'BP number'
        body = re.sub(r'^(PayShap |ATM |Banking App )?(Payment Received|Cash Deposit|Immediate Payment):\s*', '', desc).strip().lower()
        if body in payer_names and len(payer_names[body]) == 1:
            return set(payer_names[body]), 'paid for her before'
        ws = words(desc)
        for w in ws:
            cands = [bp for bp in by_surname.get(w, []) if mems[bp].get('status') == 'active'] or by_surname.get(w, [])
            if not cands:
                continue
            # the initial (or first name) on the line picks one member among those with this surname
            fits = [bp for bp in cands if any(x != w and (mems[bp].get('name') or '').lower().split()[:1] and
                    ((len(x) == 1 and (mems[bp].get('name') or ' ')[0].lower() == x) or x in (mems[bp].get('name') or '').lower().split()) for x in ws)]
            if len(fits) == 1:
                return {fits[0]}, 'initial + surname'
            if len(cands) == 1:
                return {cands[0]}, 'surname only (different initial: check)'
        return set(), ''

    # lines an admin already recorded from the statement (the payment's 'from' keeps the line's text)
    taken = defaultdict(list)
    for p in pays:
        f = p.get('from') or ''
        if f.startswith('Bank statement: '):
            taken[(f[16:].strip().lower()[:60], float(p['amount']))].append(p['bp'])
    bank = defaultdict(list); unknown = []
    for l in lines:
        bps, how = who(l['desc'])
        if not bps:
            t = taken.get((l['desc'].strip().lower()[:60], l['amount']))
            if t and len(set(t)) == 1:
                bps, how = {t[0]}, 'recorded from this line before'
        if len(bps) == 1:
            bank[next(iter(bps))].append(dict(l, how=how))
        else:
            unknown.append(l)
    return bank, unknown


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('statement'); ap.add_argument('payments'); ap.add_argument('members')
    ap.add_argument('--from', dest='d0'); ap.add_argument('--to', dest='d1')
    ap.add_argument('--slack', type=float, default=15, help='rand a member may pay over (cash fees, rounding) before it counts')
    a = ap.parse_args()

    lines = parse_statement(a.statement)
    d0 = dt.date.fromisoformat(a.d0) if a.d0 else min(l['date'] for l in lines)
    d1 = dt.date.fromisoformat(a.d1) if a.d1 else max(l['date'] for l in lines)
    pays = [p for p in json.load(open(a.payments)) if p.get('status') not in ('rejected', 'undone')]
    gone = [p for p in json.load(open(a.payments)) if p.get('status') in ('rejected', 'undone')]
    mems = {m['bp']: m for m in json.load(open(a.members))}

    bank, unknown = link([l for l in lines if d0 <= l['date'] <= d1], pays, mems)
    app = defaultdict(list)
    for p in pays:
        try:
            pd = dt.date.fromisoformat(str(p.get('paidOn'))[:10])
        except ValueError:
            continue
        if d0 - dt.timedelta(days=3) <= pd <= d1:
            app[p['bp']].append(p)

    flagged = []
    for bp, ls in bank.items():
        diff = sum(l['amount'] for l in ls) - sum(float(p['amount']) for p in app.get(bp, []))
        if diff > a.slack:
            flagged.append((bp, diff))
    flagged.sort(key=lambda x: (not (mems[x[0]].get('onHold') or (mems[x[0]].get('regFee') or {}).get('status') != 'paid'), -x[1]))

    w = sys.stdout.write
    w(f'# Bank statement against the app, {d0} to {d1}\n\nPrivate: has member names. Bank lines read: {len(lines)}. '
      f'Members with more in the bank than in the app (over R{a.slack:.0f}): {len(flagged)}. Lines linked to nobody: {len(unknown)}.\n\n')
    w('Read every member below line by line before recording anything: the totals only say where to look.\n\n')
    for bp, diff in flagged:
        m = mems[bp]
        state = []
        if m.get('onHold'): state.append(f"on hold for {m['onHold'].get('callId')}")
        if (m.get('regFee') or {}).get('status') != 'paid': state.append('registration unpaid')
        w(f"## {bp} {m.get('name','')} {m.get('surname','')}: R{diff:.0f} more in the bank{' (' + ', '.join(state) + ')' if state else ''}\n\n")
        w('| Bank | Amount | Line | Found by |\n|---|---|---|---|\n')
        for l in sorted(bank[bp], key=lambda l: l['date']):
            w(f"| {l['date']} | R{l['amount']:.0f} | {l['desc']} | {l['how']} |\n")
        w('\n| App | Amount | Payment | For | Status |\n|---|---|---|---|---|\n')
        for p in sorted(app.get(bp, []), key=lambda p: str(p.get('paidOn'))):
            w(f"| {p.get('paidOn')} | R{float(p['amount']):.0f} | {p['no']} ({p.get('method','')}) | {', '.join(p.get('items') or [])} | {p['status']} |\n")
        for p in gone:
            if p['bp'] == bp:
                w(f"| {p.get('paidOn')} | R{float(p['amount']):.0f} | {p['no']} | {', '.join(p.get('items') or [])} | **{p['status']}** |\n")
        w('\n')
    w('## Lines linked to nobody\n\nCash deposits without a reference, and payers whose name matches no member (or several).\n\n| Date | Amount | Line |\n|---|---|---|\n')
    for l in unknown:
        w(f"| {l['date']} | R{l['amount']:.0f} | {l['desc']} |\n")


if __name__ == '__main__':
    main()
