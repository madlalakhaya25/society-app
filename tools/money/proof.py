#!/usr/bin/env python3
"""Proof pictures for payments recorded from the bank statement.

Usage:
  python3 -I tools/money/proof.py statement.pdf payments.json members.json P-0704 [P-0705 ...] --out <folder> [--line-only]

For each payment: the statement line, cut from the PDF and marked, and under it the member's history over the
statement's dates: every bank line linked to her (statement_check.link) next to the app payment that covers it, the
app payments with no bank line (cash, slips), and which claims are paid by what. That history is why the money belongs
to this claim and is not a second copy of an earlier one. Writes "<P-no> <BP> statement.png" (private: has names; keep
it out of git) for an admin to attach with "Add proof".

The picture shows the one bank line only (the owner, 28 Dec 2026): the account's balance is painted over, and the lines above and
below it (other people's money) are left out.

--line-only (2.111.0): only the title and that one bank line, no history and no contributions. For the new pictures that replace old ones
(robot.mjs new-picture). The history lists bank lines found by surname too (statement_check.link), so one of them can be another
person's of the same surname: look at every picture made with the history.
"""
import argparse, base64, datetime as dt, html, json, os, re, subprocess, sys, tempfile
from collections import defaultdict

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from statement_check import parse_statement, link  # noqa: E402

DPI = 180


def find_row(bbox_pages, line):
    """(page number, yMin, yMax, left edge of the balance, top of the next row or None) of the row with this date and balance."""
    date = line['date'].strftime('%d/%m/%Y')
    bal = f"{line['bal']:,.2f}".replace(',', ' ').split()
    for pno, words in enumerate(bbox_pages, 1):
        rows = defaultdict(list)
        for w in words:
            rows[round(w[1])].append(w)
        for y, ws in rows.items():
            texts = [w[4] for w in sorted(ws)]
            if date in texts and texts[-len(bal):] == bal:
                y1, bal_x = max(w[3] for w in ws), min(w[0] for w in sorted(ws)[-len(bal):])
                below = [w[1] for w in words if w[1] > y1 - 1 and re.fullmatch(r'\d\d/\d\d/\d{4}', w[4])]
                return pno, min(w[1] for w in ws), y1, bal_x, min(below, default=None)
    return None


def crop_box(y0, y1, next_y):
    """(top, bottom) of what is shown: this row and at most a wrapped second line of it, never another row."""
    return y0 - 4, y1 + 14 if next_y is None else max(y1 + 1, min(y1 + 14, next_y - 2))


def clear_above(img, y):
    """The lowest pixel row above y (inside this row's letters) with nothing printed on it, or -1: all above it is not this row. The
    letters start a little higher than the PDF says, so painting up to the row's own top cut them."""
    g = img.convert('L')
    return next((i for i in range(y, -1, -1) if g.crop((0, i, g.width, i + 1)).getextrema()[0] > 150), -1)


def crop_png(pdf, pno, y0, y1, bal_x, next_y, tmp):
    from PIL import Image, ImageDraw
    base = os.path.join(tmp, f'p{pno}')
    if not os.path.exists(base + '.png'):
        subprocess.run(['pdftoppm', '-r', str(DPI), '-f', str(pno), '-l', str(pno), '-png', '-singlefile', pdf, base], check=True)
    s = DPI / 72
    img = Image.open(base + '.png').convert('RGB')
    a, b = crop_box(y0, y1, next_y)
    top, bot = max(0, int(a * s)), min(img.height, int(b * s))
    c = img.crop((int(14 * s), top, img.width - int(14 * s), bot))
    ImageDraw.Draw(c).rectangle((0, -1, c.width, clear_above(c, int((y0 + 3) * s) - top)), fill=(255, 255, 255))  # nor the foot of the row above, when rows are close
    hy0, hy1 = int((y0 - 3) * s) - top, int((y1 + 3) * s) - top
    band = c.crop((0, hy0, c.width, hy1))
    c.paste(Image.blend(band, Image.new('RGB', band.size, (250, 236, 120)), 0.45), (0, hy0))
    draw = ImageDraw.Draw(c)
    draw.rectangle((int((bal_x - 3) * s) - int(14 * s), 0, c.width, c.height), fill=(255, 255, 255))  # the account's balance is never shown
    draw.rectangle((2, max(0, hy0 - 2), c.width - 3, hy1 + 2), outline=(220, 30, 30), width=4)
    path = os.path.join(tmp, f'crop{pno}_{int(y0)}.png')
    c.save(path)
    return path


def rand(x):
    x = float(x)
    return f'R{x:.0f}' if x == int(x) else f'R{x:.2f}'


def claim_state(how, cid, covers, items):
    """Where a claim stands, in words. how: the member's calls[cid] in the app: 'paid' (a payment), 'credit' (money paid ahead paid
    it), or nothing. covers: what this payment pays; items: what it was recorded for."""
    if how == 'paid': return 'paid'
    if how == 'credit': return 'paid from money paid ahead'
    if cid in covers: return 'this payment'
    return 'still owed' if cid in items else 'not paid yet'


def page_html(head, img64, below=''):
    """The page that becomes the picture: the title, the bank line, and what comes under it (nothing with --line-only)."""
    return f"""<!doctype html><html><head><meta charset='utf-8'><style>
body{{margin:0;font-family:'DejaVu Sans',Arial,sans-serif;color:#0B2A4A;background:#fff}} .w{{width:1412px;padding:0 0 18px}}
h1{{font-size:30px;margin:0;padding:14px 16px 8px;color:#0B2A55}} h2{{font-size:24px;margin:18px 16px 6px;color:#0B2A55}}
img{{display:block;width:1412px}} .c{{font-size:22px;margin:6px 16px;line-height:1.5}}
table{{border-collapse:collapse;margin:0 16px;width:1380px;font-size:20px}} td{{padding:5px 8px;border-top:1px solid #DDE5EE;vertical-align:top}}
td.r{{text-align:right;white-space:nowrap}} tr.this td{{background:#FAF0A8;font-weight:700}} i{{color:#A86A10}}</style></head><body><div class='w'>
<h1>{head}</h1>
<img src='data:image/png;base64,{img64}'>
{below}</div></body></html>"""


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('pdf'); ap.add_argument('payments'); ap.add_argument('members'); ap.add_argument('pay', nargs='+')
    ap.add_argument('--out', required=True); ap.add_argument('--line-only', action='store_true')
    a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True)
    tmp = tempfile.mkdtemp()

    st_txt = os.path.join(tmp, 'st.txt')
    subprocess.run(['pdftotext', '-layout', a.pdf, st_txt], check=True)
    lines = parse_statement(st_txt)
    d0, d1 = min(l['date'] for l in lines), max(l['date'] for l in lines)
    bb = os.path.join(tmp, 'bbox.html')
    subprocess.run(['pdftotext', '-bbox', a.pdf, bb], check=True)
    pages = []
    for p in open(bb, encoding='utf-8').read().split('<page')[1:]:
        pages.append([(float(m[0]), float(m[1]), float(m[2]), float(m[3]), html.unescape(m[4])) for m in
                      re.findall(r'<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([^<]*)</word>', p)])

    allpays = json.load(open(a.payments))
    pays = [p for p in allpays if p.get('status') not in ('rejected', 'undone')]
    mems = {m['bp']: m for m in json.load(open(a.members))}
    bank, _ = link(lines, pays, mems)
    byno = {p['no']: p for p in allpays}

    for no in a.pay:
        p = byno.get(no)
        if not p:
            print(no, 'not found'); continue
        bp, desc = p['bp'], re.sub(r'^Bank statement:\s*', '', p.get('from') or '')
        mine = [l for l in lines if l['desc'] == desc and abs(l['amount'] - float(p['amount'])) < 0.01 and str(l['date']) == str(p['paidOn'])[:10]]
        if len(mine) != 1:
            print(no, f'{len(mine)} statement lines fit, make this one by hand'); continue
        line = mine[0]
        row = find_row(pages, line)
        if not row:
            print(no, 'line not found in the PDF'); continue
        crop = crop_png(a.pdf, *row, tmp)

        # her history over the statement's dates
        theirs = sorted([q for q in pays if q['bp'] == bp and d0 - dt.timedelta(days=3) <= dt.date.fromisoformat(str(q.get('paidOn'))[:10]) <= d1],
                        key=lambda q: str(q.get('paidOn')))
        used, rows = set(), []
        blines = sorted(bank.get(bp, []), key=lambda l: (l['date'], l['i']))
        for l in blines:  # exact: the payment keeps the line's text
            l['pay'] = next((q for q in theirs if q['no'] not in used and (q.get('from') or '') == 'Bank statement: ' + l['desc']
                             and abs(float(q['amount']) - l['amount']) < 0.01 and str(q.get('paidOn'))[:10] == str(l['date'])), None)
            if l['pay']: used.add(l['pay']['no'])
        for q in theirs:  # one app payment for two bank lines (65 + 75 paid separately, captured as R140)
            if q['no'] in used: continue
            free = [l for l in blines if not l['pay']]
            for i, l1 in enumerate(free):
                l2 = next((l2 for l2 in free[i + 1:] if abs(l1['amount'] + l2['amount'] - float(q['amount'])) < 0.01
                           and abs((l2['date'] - l1['date']).days) <= 1), None)
                if l2 and abs((dt.date.fromisoformat(str(q['paidOn'])[:10]) - l1['date']).days) <= 3:
                    l1['pay'] = l2['pay'] = q; l1['both'] = l2['both'] = True; used.add(q['no']); break
        for l in blines:  # otherwise the nearest payment of about the same amount within 3 days
            if l['pay']: continue
            near = [q for q in theirs if q['no'] not in used and 0 <= float(q['amount']) - l['amount'] + 5 <= 20
                    and abs((dt.date.fromisoformat(str(q['paidOn'])[:10]) - l['date']).days) <= 3]
            near.sort(key=lambda q: abs((dt.date.fromisoformat(str(q['paidOn'])[:10]) - l['date']).days))
            l['pay'] = near[0] if near else None
            if l['pay']: used.add(l['pay']['no'])
        other = [q for q in theirs if q['no'] not in used]
        m = mems.get(bp, {})
        calls = m.get('calls') or {}

        def items(q):
            return ', '.join({'REG': 'registration'}.get(i, 'claim ' + i[-1] if i.startswith('L-') else i) for i in (q.get('items') or []))

        # what this payment covers, in the order the app pays items (rules.allocate): oldest first, R5 either way counts
        left, covers = float(p['amount']), set()
        for i in p.get('items') or []:
            need = float(m.get('regFeeAmount') or 65) if i == 'REG' else 75.0
            if left >= need - 5: covers.add(i); left -= need
        tr = []
        for l in blines:
            is_this = l['date'] == line['date'] and l['i'] == line['i']
            q = l['pay']
            tr.append(f"<tr class='{'this' if is_this else ''}'><td>{l['date']:%d %b}</td><td>{html.escape(l['desc'])}</td><td class='r'>{rand(l['amount'])}</td>"
                      f"<td>{(q['no'] + (' (' + rand(q['amount']) + ', both lines)' if l.get('both') else '') + ' · ' + (items(dict(q, items=[i for i in q['items'] if i in covers])) if q['no'] == no else items(q)) + ('' if q['status'] == 'confirmed' else ' · <i>' + q['status'] + '</i>')) if q else ('small test payment' if l['amount'] < 5 else '<b>not in the app</b>')}"
                      f"{' ← <b>this one</b>' if is_this else ''}</td></tr>")
        oth = ''.join(f"<tr><td>{dt.date.fromisoformat(str(q['paidOn'])[:10]):%d %b}</td><td>{q['no']} · {html.escape(q.get('method') or '')}</td><td class='r'>{rand(q['amount'])}</td><td>{items(q)}</td></tr>" for q in other)
        claims = []
        for cid in sorted({i for q in theirs for i in (q.get('items') or []) if i.startswith('L-')} | set(calls)):
            by = [q['no'] for q in theirs if cid in (q.get('items') or []) and q['no'] != no]
            state = claim_state(calls.get(cid), cid, covers, p.get('items') or [])
            claims.append(f"<b>Claim {cid[-1]}</b> ({cid}): {state}{(' · by ' + ', '.join(by)) if by and cid not in (p.get('items') or []) else ''}")
        if cid_reg := (m.get('regFee') or {}).get('status'):
            claims.append(f"<b>Registration</b>: {'paid' if cid_reg == 'paid' else 'this payment' if 'REG' in covers else 'not paid yet'}")

        img64 = base64.b64encode(open(crop, 'rb').read()).decode()
        head = f"{no} · {bp} · Capitec statement, page {row[0]} · {line['date']:%d/%m/%Y} · {rand(line['amount'])}"
        below = '' if a.line_only else f"""<h2>Why it is for this claim: all of {bp}'s money, {d0:%d %b} to {d1:%d %b}</h2>
<div class='c'>{' · '.join(claims)}</div>
<table><tr><td colspan=4><b>Bank lines</b> (found by BP number, payer name or surname)</td></tr>{''.join(tr)}</table>
{('<h2>In the app with no bank line here (cash, slips, other accounts)</h2><table>' + oth + '</table>') if oth else ''}
"""
        page = page_html(head, img64, below)
        hp = os.path.join(tmp, no + '.html')
        open(hp, 'w', encoding='utf-8').write(page)
        out = os.path.join(a.out, f'{no} {bp} statement.png')
        subprocess.run(['node', '-e', """const {chromium}=require('playwright');(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:1412,height:400}});
await p.goto('file://'+process.argv[1]);await (await p.$('.w')).screenshot({path:process.argv[2]});await b.close()})()""", hp, out], check=True)
        print(no, '->', out)


if __name__ == '__main__':
    main()
