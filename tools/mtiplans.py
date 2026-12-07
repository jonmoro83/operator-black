#!/usr/bin/env python3
"""Build Mountain Tactical Institute's member training plans into SQL you load into D1.

The plans sit behind the member login on fitness.mtntactical.com, so they are not
fetched from here: a script run inside a logged-in browser tab walks every plan and
its weeks, a page every second and a half, and saves one JSON file. That file and the
SQL go into library/, which .gitignore excludes, and from there into D1 behind
Cloudflare Access, like the books and the articles.

    python3 tools/mtiplans.py library/mti-plans.json     # library/mtip.sql
    npx wrangler d1 execute operator-black --remote --file=library/mtip.sql

The file is {"plans": [{id, name, title, where, overview, weeks: [{label, text}]}]}.

Chunked by training day within a week, since a day is what someone asks about and a
week runs past the cap. Each chunk opens with the plan and week so a search for the
plan's name finds its days, and its ref is the plan and week to cite.
"""
import json, os, re, sys, time

sys.path.insert(0, os.path.dirname(__file__))
from library import sql_str, MAX_CHARS

DOC, TITLE, SHORT = 'mtip', 'Mountain Tactical Institute training plans', 'MTI plans'

# What the page around the programming leaves in the text: tab labels, the tick icon's
# ligature name, the back link, and list bullets with nothing after them.
TAB_LABEL = re.compile(r'^-\s+(Overview|Sessions|Training|Discussion)$')
DAY = re.compile(r'^SESSION \d+\b')

def lines_of(text):
    out = []
    for l in text.split('\n'):
        l = l.strip()
        if not l or TAB_LABEL.match(l) or l in ('-', 'check_circle_outline', '< Back to Plan', 'Back To Plans'): continue
        out.append(l)
    return out

def pack(parts, head):
    """Days (or paragraphs) into chunks under the cap, each opening with `head`."""
    room = MAX_CHARS - len(head) - 1
    out, buf = [], ''
    for p in parts:
        while len(p) > room:
            cut = p.rfind('\n', 0, room)
            cut = cut if cut > room // 2 else room
            if buf: out.append(buf); buf = ''
            out.append(p[:cut].strip()); p = p[cut:].strip()
        if buf and len(buf) + 1 + len(p) > room:
            out.append(buf); buf = ''
        buf = f'{buf}\n{p}'.strip()
    if buf: out.append(buf)
    return [f'{head}\n{b}' for b in out]

def days_of(text, label):
    ls = [l for l in lines_of(text) if l != label]
    days, cur = [], []
    for l in ls:
        if DAY.match(l) and cur: days.append('\n'.join(cur)); cur = []
        cur.append(l)
    if cur: days.append('\n'.join(cur))
    return days

def short(s, n=90):
    s = re.sub(r'\s+', ' ', s).strip()
    return s if len(s) <= n else s[:n].rsplit(' ', 1)[0].rstrip(',:;–-') + '…'

def build(src):
    data = json.load(open(src, encoding='utf-8'))
    plans = data['plans'] if isinstance(data, dict) else data
    lines = [f'DELETE FROM lib_chunk WHERE doc = {sql_str(DOC)};', f'DELETE FROM lib_doc WHERE id = {sql_str(DOC)};']
    n = chars = weeks = 0
    empty = []
    for p in sorted(plans, key=lambda p: int(p['id'])):
        name = short(p.get('title') or p['name'])
        where = '; '.join(p.get('where') or [])
        rows = []
        ov = [l for l in lines_of(p.get('overview') or '') if l != name]
        if ov:
            rows += [(f'{name} · Overview', b) for b in pack(['\n'.join(ov)], f'{name} — overview{" (" + where + ")" if where else ""}')]
        for w in p.get('weeks') or []:
            wk = re.search(r'WEEK\s*\d+|Week\s*\d+', w['label'])
            wl = wk.group(0).title() if wk else short(w['label'], 50)
            ds = days_of(w.get('text') or '', w['label'])
            if not ds: continue
            weeks += 1
            rows += [(f'{name} · {wl}', b) for b in pack(ds, f'{name} — {short(w["label"], 80)}')]
        if not rows: empty.append(p['id']); continue
        for ref, body in rows:
            lines.append(f'INSERT INTO lib_chunk (doc, ref, body) VALUES ({sql_str(DOC)}, {sql_str(ref)}, {sql_str(body)});')
            n += 1; chars += len(body)
    lines.append('INSERT INTO lib_doc (id, title, short, chunks, updated_at) VALUES '
                 f'({sql_str(DOC)}, {sql_str(TITLE)}, {sql_str(SHORT)}, {n}, {int(time.time() * 1000)});')
    out = os.path.join('library', DOC + '.sql')
    tmp = out + '.tmp'
    open(tmp, 'w', encoding='utf-8').write('\n'.join(lines) + '\n')
    os.replace(tmp, out)
    print(f'{DOC}: {len(plans)} plans ({len(empty)} with no text), {weeks} weeks, {n} chunks, {chars:,} chars -> {out}')
    if empty: print('  no text:', ', '.join(empty[:20]) + (' …' if len(empty) > 20 else ''))
    print(f'  npx wrangler d1 execute operator-black --remote --file={out}')

if __name__ == '__main__':
    if len(sys.argv) != 2: sys.exit(__doc__)
    build(sys.argv[1])
