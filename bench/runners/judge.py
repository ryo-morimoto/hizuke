#!/usr/bin/env python3
"""out*/ の各ライブラリの生出力を判定して results.tsv / results_extra.tsv / matrix を作る。
判定: OK(正しい) / MIS(黙った読み違え) / NULL(読まない) / MULTI(候補として複数・選ばない)
"""
import csv, json, re, sys, unicodedata
import os
B = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
DATE = re.compile(r'^\d{4}-\d{2}-\d{2}$')

LIBS = [  # key, display, file
 ('ours', '自作', 'ours'),
 ('chrono', 'chrono-node ja', 'chrono'),
 ('chrono_fwd', 'chrono-node ja (forwardDate)', 'chrono_fwd'),
 ('sugar', 'Sugar ja', 'sugar'),
 ('sugar_future', 'Sugar ja (future)', 'sugar_future'),
 ('dateparser', 'dateparser ja', 'dateparser'),
 ('dateparser_future', 'dateparser ja (future)', 'dateparser_future'),
 ('rec_js', 'Recognizers JS ja-jp(既定=英語に落ちる)', 'recognizers_ja_fallback'),
 ('rec_js_nofb', 'Recognizers JS ja-jp(fallback無し)', 'recognizers_ja'),
 ('rec_py', 'Recognizers Python ja-jp(既定=英語に落ちる)', 'recognizers_py_ja_fallback'),
 ('whichtime', 'whichtime ja (Rust 0.1.0, 2026-03)', 'whichtime'),
 ('rosetta', 'rosetta-date ja (Rust 0.3.0, 2026-05)', 'rosetta'),
 ('jatimex', 'ja-timex (Py 0.2.8, 2023)', 'jatimex'),
 ('japanese_date', 'japanese-date (npm 2.0.0, 2024)', 'japanese_date'),
 ('rec_zh', '(参考)Recognizers JS zh-cn', 'recognizers_zh'),
]

def strip_particle(s):
    return re.sub(r'(に|です|で)$', '', s.strip())

def norm(key, row, inp):
    """-> dict(kind=single|multi|null|error, dates=[], text=str|None, note=str)"""
    if key == 'ours':
        c = row['candidates']
        if row['selected'] >= 0:
            return dict(kind='single', dates=[c[row['selected']]['iso']], text=inp, note=('+他%d候補' % (len(c)-1)) if len(c) > 1 else '')
        if c:
            return dict(kind='multi', dates=[x['iso'] for x in c], text=None, note='/'.join(x['kind'] for x in c))
        return dict(kind='null', dates=[], text=None, note='')
    if key in ('chrono', 'chrono_fwd'):
        if row.get('error'): return dict(kind='error', dates=[], text=None, note=row['error'][:60])
        r = row['results']
        if not r: return dict(kind='null', dates=[], text=None, note='')
        return dict(kind='single', dates=[r[0]['date']], text=r[0]['text'], note=('結果%d件' % len(r)) if len(r) > 1 else '')
    if key in ('sugar', 'sugar_future'):
        if row.get('error'): return dict(kind='error', dates=[], text=None, note=row['error'][:60])
        if not row['valid']: return dict(kind='null', dates=[], text=None, note='Invalid Date')
        return dict(kind='single', dates=[row['date']], text=inp, note='')
    if key in ('dateparser', 'dateparser_future', 'rosetta', 'whichtime'):
        if row.get('error'): return dict(kind='error', dates=[], text=None, note=row['error'][:60])
        d = row.get('date')
        if isinstance(d, str) and d.startswith('ERR'): return dict(kind='error', dates=[], text=None, note=d)
        if not d: return dict(kind='null', dates=[], text=None, note='')
        text = inp
        if key == 'whichtime' and row.get('texts'): text = row['texts'][0]
        return dict(kind='single', dates=[d], text=text, note='')
    if key.startswith('rec_'):
        if row.get('error'): return dict(kind='error', dates=[], text=None, note='未対応: ' + row['error'][:50])
        r = row['results']
        if not r: return dict(kind='null', dates=[], text=None, note='')
        x = r[0]
        vals = [v.get('value') for v in (x.get('values') or [])]
        ds = sorted({v for v in vals if v and DATE.match(v)})
        note = '' if len(r) == 1 else '結果%d件' % len(r)
        if not ds:
            return dict(kind='null', dates=[], text=x['text'], note=('読んだが日付にならない: %s %s' % (x['text'], vals)) + note)
        if len(ds) > 1: return dict(kind='multi', dates=ds, text=x['text'], note=note)
        return dict(kind='single', dates=ds, text=x['text'], note=note)
    if key == 'jatimex':
        if row.get('error'): return dict(kind='error', dates=[], text=None, note=row['error'][:60])
        r = row['results']
        if not r: return dict(kind='null', dates=[], text=None, note='')
        x = r[0]
        note = ('タグ分割%d: ' % len(r) + ' + '.join(t['text'] + '[' + t['type'] + ']' for t in r)) if len(r) > 1 else ''
        d = x['date']
        if d is None: return dict(kind='null', dates=[], text=x['text'], note='日付に解決しない(' + str(x['value']) + ') ' + note)
        if d.startswith('ERR'): return dict(kind='error', dates=[], text=x['text'], note='例外: 実在しない日付 ' + note)
        return dict(kind='single', dates=[d], text=x['text'], note=note)
    if key == 'japanese_date':
        if row.get('error'): return dict(kind='error', dates=[], text=None, note=row['error'][:60])
        if not row['dates']: return dict(kind='null', dates=[], text=None, note='')
        return dict(kind='single', dates=[row['dates'][0]], text=''.join(row['matches']), note='match=' + '+'.join(row['matches']))
    raise KeyError(key)

def judge(n, exp, inp):
    """-> (class, flag)"""
    traps = exp in ('AMBIGUOUS', 'REJECT', 'NO_PARSE_OR_SUGGEST')
    partial = ''
    if n['text'] is not None and n['kind'] in ('single', 'multi'):
        nk = lambda t: unicodedata.normalize('NFKC', strip_particle(t)).replace(' ', '')
        covered = nk(n['text']) == nk(inp)
        # 全角→半角の差は無視しない（そのまま比較）。ライブラリが元の文字列を返すときは一致する
        if not covered: partial = '部分一致'
    if n['kind'] in ('null', 'error'):
        return 'NULL', partial
    if n['kind'] == 'multi':
        if traps: return 'MULTI', partial
        return ('MULTI+' if exp in n['dates'] else 'MULTI-'), partial
    d = n['dates'][0]
    if traps: return 'MIS', partial
    return ('OK' if d == exp else 'MIS'), partial

def load(dirn, key_file):
    try:
        return {r['id']: r for r in json.load(open(f'{B}/results/raw/{dirn}/{key_file}.json'))}
    except FileNotFoundError:
        return None

def run(corpus, dirn, outname):
    rows = list(csv.DictReader(open(corpus, encoding='utf-8'), delimiter='\t'))
    res = {}
    out = [['lib', 'id', 'input', 'base', 'expected', 'class', 'flag', 'kind', 'dates', 'matched', 'note']]
    for key, disp, f in LIBS:
        data = load(dirn, f)
        for r in rows:
            i = int(r['id'])
            n = norm(key, data[i], r['input'])
            cls, flag = judge(n, r['expected'], r['input'])
            res[(key, i)] = (cls, flag, n)
            out.append([key, i, r['input'], r['base'], r['expected'], cls, flag, n['kind'], ' | '.join(n['dates']), n['text'] or '', n['note']])
    with open(f'{B}/results/{outname}', 'w', encoding='utf-8', newline='') as fh:
        csv.writer(fh, delimiter='\t').writerows(out)
    return rows, res

def short(d): return d[2:]

def cell(cls, flag, n, exp):
    p = '~' if flag else ''
    if cls == 'OK': return '✅' + p
    if cls == 'MIS': return '❌' + p + short(n['dates'][0])
    if cls == 'NULL': return '➖'
    if cls in ('MULTI', 'MULTI+'): return '🔀' + p
    if cls == 'MULTI-': return '🔀✗'
    return cls

def matrix(rows, res, keys):
    h = '| id | 入力 | 期待 | ' + ' | '.join(k for k in keys) + ' |\n|' + '---|' * (len(keys) + 3) + '\n'
    for r in rows:
        i = int(r['id'])
        exp = r['expected']
        h += '| %d | %s%s | %s | ' % (i, r['input'], (' (base %s)' % r['base']) if r['base'] else '', exp) + ' | '.join(cell(*res[(k, i)][:2], res[(k, i)][2], exp) if False else cell(res[(k, i)][0], res[(k, i)][1], res[(k, i)][2], exp) for k in keys) + ' |\n'
    return h

def counts(rows, res):
    out = '| ライブラリ | 正しい | 黙った読み違え | 読まない | 候補として複数 | (うち罠11件で黙った読み違え) |\n|---|---|---|---|---|---|\n'
    traps = [int(r['id']) for r in rows if r['expected'] in ('AMBIGUOUS', 'REJECT', 'NO_PARSE_OR_SUGGEST')]
    for key, disp, f in LIBS:
        c = {'OK': 0, 'MIS': 0, 'NULL': 0, 'MULTI': 0}
        part = 0
        for r in rows:
            cls = res[(key, int(r['id']))][0]
            c['MULTI' if cls.startswith('MULTI') else cls] += 1
            if cls == 'OK' and res[(key, int(r['id']))][1]: part += 1
        tm = sum(1 for i in traps if res[(key, i)][0] == 'MIS')
        out += '| %s | %d%s | %d | %d | %d | %d/%d |\n' % (disp, c['OK'], ('(部分一致%d)' % part) if part else '', c['MIS'], c['NULL'], c['MULTI'], tm, len(traps))
    return out

if __name__ == '__main__':
    rows, res = run(B + '/corpus/main.tsv', 'main', 'main.tsv')
    rows2, res2 = run(B + '/corpus/extra.tsv', 'extra', 'extra.tsv')
    keys = ['ours', 'chrono', 'sugar', 'dateparser', 'rec_js', 'whichtime', 'rosetta', 'jatimex', 'japanese_date']
    md = '## main matrix\n' + matrix(rows, res, keys) + '\n## variants\n' + matrix(rows, res, ['chrono_fwd', 'sugar_future', 'dateparser_future', 'rec_py', 'rec_js_nofb', 'rec_zh'])
    md += '\n## counts\n' + counts(rows, res) + '\n## extra matrix\n' + matrix(rows2, res2, keys + ['chrono_fwd','dateparser_future']) + '\n## extra counts\n' + counts(rows2, res2)
    open(B + '/results/matrix.md', 'w').write(md)
    print(md)
