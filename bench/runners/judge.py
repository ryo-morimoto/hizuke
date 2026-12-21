#!/usr/bin/env python3
"""各ライブラリの生出力を判定し、results/*.tsv と matrix.md を作る。

判定: OK(正しい) / MIS(黙った読み違え) / NULL(読まない) / MULTI(候補として複数・選ばない)
hizuke の生出力は artifacts/bench/raw/<main|extra>/hizuke.json から読む。
他のライブラリは artifacts/bench/raw/ を先に見て、無ければ results/raw/ の確定済み出力を使う。
"""
import csv
import json
import os
import re
import sys
import unicodedata
from collections import OrderedDict

B = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
ROOT = os.path.abspath(os.path.join(B, '..'))
ARTIFACTS = os.path.abspath(
    os.environ.get('BENCH_ARTIFACTS') or os.path.join(ROOT, 'artifacts', 'bench')
)
DATE = re.compile(r'^\d{4}-\d{2}-\d{2}$')
TRAPS = {'AMBIGUOUS', 'REJECT', 'NO_PARSE_OR_SUGGEST'}
CORPUS_COLUMNS = ['id', 'input', 'base', 'expected', 'note']

LIBS = [  # key, display, file
    ('hizuke', 'hizuke', 'hizuke'),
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

# 拡張 corpus（D-123）は S3 の範囲どおり hizuke と chrono-node だけを測る。
DRAFT_LIBS = [lib for lib in LIBS if lib[0] in ('hizuke', 'chrono')]
SETS = [
    ('main', LIBS),
    ('extra', LIBS),
    ('draft', DRAFT_LIBS),
]


def strip_particle(s):
    return re.sub(r'(に|です|で)$', '', s.strip())


def norm(key, row, inp):
    """-> dict(kind=single|multi|null|error, dates=[], text=str|None, note=str)"""
    if key == 'hizuke':
        c = row.get('candidates') or []
        selected = row.get('selected', -1)
        if isinstance(selected, int) and selected >= 0 and selected < len(c):
            return dict(
                kind='single',
                dates=[c[selected]['iso']],
                text=inp,
                note=('+他%d候補' % (len(c) - 1)) if len(c) > 1 else '',
            )
        if c:
            return dict(
                kind='multi',
                dates=[x['iso'] for x in c],
                text=None,
                note='/'.join(x.get('kind', '') for x in c),
            )
        return dict(kind='null', dates=[], text=None, note='')
    if key in ('chrono', 'chrono_fwd'):
        if row.get('error'):
            return dict(kind='error', dates=[], text=None, note=row['error'][:60])
        r = row['results']
        if not r:
            return dict(kind='null', dates=[], text=None, note='')
        return dict(
            kind='single',
            dates=[r[0]['date']],
            text=r[0]['text'],
            note=('結果%d件' % len(r)) if len(r) > 1 else '',
        )
    if key in ('sugar', 'sugar_future'):
        if row.get('error'):
            return dict(kind='error', dates=[], text=None, note=row['error'][:60])
        if not row['valid']:
            return dict(kind='null', dates=[], text=None, note='Invalid Date')
        return dict(kind='single', dates=[row['date']], text=inp, note='')
    if key in ('dateparser', 'dateparser_future', 'rosetta', 'whichtime'):
        if row.get('error'):
            return dict(kind='error', dates=[], text=None, note=row['error'][:60])
        d = row.get('date')
        if isinstance(d, str) and d.startswith('ERR'):
            return dict(kind='error', dates=[], text=None, note=d)
        if not d:
            return dict(kind='null', dates=[], text=None, note='')
        text = inp
        if key == 'whichtime' and row.get('texts'):
            text = row['texts'][0]
        return dict(kind='single', dates=[d], text=text, note='')
    if key.startswith('rec_'):
        if row.get('error'):
            return dict(kind='error', dates=[], text=None, note='未対応: ' + row['error'][:50])
        r = row['results']
        if not r:
            return dict(kind='null', dates=[], text=None, note='')
        x = r[0]
        vals = [v.get('value') for v in (x.get('values') or [])]
        ds = sorted({v for v in vals if v and DATE.match(v)})
        note = '' if len(r) == 1 else '結果%d件' % len(r)
        if not ds:
            return dict(
                kind='null',
                dates=[],
                text=x['text'],
                note=('読んだが日付にならない: %s %s' % (x['text'], vals)) + note,
            )
        if len(ds) > 1:
            return dict(kind='multi', dates=ds, text=x['text'], note=note)
        return dict(kind='single', dates=ds, text=x['text'], note=note)
    if key == 'jatimex':
        if row.get('error'):
            return dict(kind='error', dates=[], text=None, note=row['error'][:60])
        r = row['results']
        if not r:
            return dict(kind='null', dates=[], text=None, note='')
        x = r[0]
        note = (
            'タグ分割%d: ' % len(r)
            + ' + '.join(t['text'] + '[' + t['type'] + ']' for t in r)
        ) if len(r) > 1 else ''
        d = x['date']
        if d is None:
            return dict(
                kind='null',
                dates=[],
                text=x['text'],
                note='日付に解決しない(' + str(x['value']) + ') ' + note,
            )
        if d.startswith('ERR'):
            return dict(kind='error', dates=[], text=x['text'], note='例外: 実在しない日付 ' + note)
        return dict(kind='single', dates=[d], text=x['text'], note=note)
    if key == 'japanese_date':
        if row.get('error'):
            return dict(kind='error', dates=[], text=None, note=row['error'][:60])
        if not row['dates']:
            return dict(kind='null', dates=[], text=None, note='')
        return dict(
            kind='single',
            dates=[row['dates'][0]],
            text=''.join(row['matches']),
            note='match=' + '+'.join(row['matches']),
        )
    raise KeyError(key)


def judge(n, exp, inp):
    """-> (class, flag)"""
    traps = exp in TRAPS
    partial = ''
    if n['text'] is not None and n['kind'] in ('single', 'multi'):
        nk = lambda t: unicodedata.normalize('NFKC', strip_particle(t)).replace(' ', '')
        covered = nk(n['text']) == nk(inp)
        # 全角→半角の差は無視しない（そのまま比較）。ライブラリが元の文字列を返すときは一致する
        if not covered:
            partial = '部分一致'
    if n['kind'] in ('null', 'error'):
        return 'NULL', partial
    if n['kind'] == 'multi':
        if traps:
            return 'MULTI', partial
        return ('MULTI+' if exp in n['dates'] else 'MULTI-'), partial
    d = n['dates'][0]
    if traps:
        return 'MIS', partial
    return ('OK' if d == exp else 'MIS'), partial


def load(dirn, key, key_file):
    if key == 'hizuke':
        candidates = [os.path.join(ARTIFACTS, 'raw', dirn, key_file + '.json')]
    else:
        candidates = [
            os.path.join(ARTIFACTS, 'raw', dirn, key_file + '.json'),
            os.path.join(B, 'results', 'raw', dirn, key_file + '.json'),
        ]
    for path in candidates:
        if os.path.exists(path):
            with open(path, encoding='utf-8') as fh:
                return {int(r['id']): r for r in json.load(fh)}
    if key == 'hizuke':
        raise FileNotFoundError(
            'hizuke の生出力が無い: %s（pnpm bench で作る）' % candidates[0]
        )
    raise FileNotFoundError('生出力が無い: %s' % candidates[-1])


def extra_columns(fieldnames):
    """corpus の見出しから、判定の列とは別に結果へ写す列（locale など）を返す。"""
    return [name for name in (fieldnames or []) if name not in CORPUS_COLUMNS]


def run(corpus, dirn, outname, results_dir=None, libs=None):
    with open(corpus, encoding='utf-8') as fh:
        reader = csv.DictReader(fh, delimiter='\t')
        fieldnames = list(reader.fieldnames or [])
        rows = list(reader)
    for required in ('id', 'input', 'base', 'expected'):
        if required not in fieldnames:
            raise ValueError('%s: 見出しに %s が無い' % (corpus, required))
    extras = extra_columns(fieldnames)
    res = {}
    out = [[
        'lib', 'id', 'input', 'base', 'expected', 'class', 'flag', 'kind',
        'dates', 'matched', 'note',
    ] + extras]
    for key, disp, f in (libs or LIBS):
        data = load(dirn, key, f)
        for r in rows:
            i = int(r['id'])
            n = norm(key, data[i], r['input'])
            cls, flag = judge(n, r['expected'], r['input'])
            res[(key, i)] = (cls, flag, n)
            out.append([
                key, i, r['input'], r['base'], r['expected'], cls, flag,
                n['kind'], ' | '.join(n['dates']), n['text'] or '', n['note'],
            ] + [r.get(name, '') for name in extras])
    out_dir = results_dir or os.path.join(B, 'results')
    os.makedirs(out_dir, exist_ok=True)
    with open(os.path.join(out_dir, outname), 'w', encoding='utf-8', newline='') as fh:
        csv.writer(fh, delimiter='\t').writerows(out)
    return rows, res


def short(d):
    return d[2:]


def cell(cls, flag, n, exp):
    p = '~' if flag else ''
    if cls == 'OK':
        return '✅' + p
    if cls == 'MIS':
        return '❌' + p + short(n['dates'][0])
    if cls == 'NULL':
        return '➖'
    if cls in ('MULTI', 'MULTI+'):
        return '🔀' + p
    if cls == 'MULTI-':
        return '🔀✗'
    return cls


def matrix(rows, res, keys):
    h = '| id | 入力 | 期待 | ' + ' | '.join(k for k in keys) + ' |\n|' + '---|' * (len(keys) + 3) + '\n'
    for r in rows:
        i = int(r['id'])
        exp = r['expected']
        h += '| %d | %s%s | %s | ' % (
            i,
            r['input'],
            (' (base %s)' % r['base']) if r['base'] else '',
            exp,
        ) + ' | '.join(
            cell(res[(k, i)][0], res[(k, i)][1], res[(k, i)][2], exp)
            for k in keys
        ) + ' |\n'
    return h


def set_summary(rows, res, libs=None):
    traps = [int(r['id']) for r in rows if r['expected'] in TRAPS]
    summary = OrderedDict()
    summary['n'] = len(rows)
    summary['traps'] = len(traps)
    summary['libraries'] = OrderedDict()
    for key, disp, f in (libs or LIBS):
        counts = OrderedDict(
            display=disp,
            correct=0,
            silent_wrong=0,
            no_read=0,
            multiple=0,
            partial_correct=0,
            trap_misread=0,
        )
        for r in rows:
            i = int(r['id'])
            cls, flag = res[(key, i)][0], res[(key, i)][1]
            if cls == 'OK':
                counts['correct'] += 1
                if flag:
                    counts['partial_correct'] += 1
            elif cls == 'MIS':
                counts['silent_wrong'] += 1
            elif cls == 'NULL':
                counts['no_read'] += 1
            elif cls.startswith('MULTI'):
                counts['multiple'] += 1
        counts['trap_misread'] = sum(
            1 for i in traps if res[(key, i)][0] == 'MIS'
        )
        summary['libraries'][key] = counts
    return summary


def counts(summary, libs=None):
    out = '| ライブラリ | 正しい | 黙った読み違え | 読まない | 候補として複数 | 罠での黙った読み違え |\n|---|---|---|---|---|---|\n'
    for key, disp, f in (libs or LIBS):
        c = summary['libraries'][key]
        out += '| %s | %d%s | %d | %d | %d | %d/%d |\n' % (
            disp,
            c['correct'],
            ('(部分一致%d)' % c['partial_correct']) if c['partial_correct'] else '',
            c['silent_wrong'],
            c['no_read'],
            c['multiple'],
            c['trap_misread'],
            summary['traps'],
        )
    return out


if __name__ == '__main__':
    os.makedirs(ARTIFACTS, exist_ok=True)
    all_rows = {}
    all_res = {}
    summary = {'schema': 1, 'sets': {}}
    for set_name, libs in SETS:
        corpus_path = os.path.join(B, 'corpus', set_name + '.tsv')
        if not os.path.exists(corpus_path):
            continue
        rows, res = run(corpus_path, set_name, set_name + '.tsv', libs=libs)
        all_rows[set_name] = rows
        all_res[set_name] = res
        summary['sets'][set_name] = set_summary(rows, res, libs)
        keys = [key for key, disp, f in libs]
        md = '## %s matrix\n' % set_name + matrix(rows, res, keys)
        md += '\n## %s counts\n' % set_name + counts(summary['sets'][set_name], libs)
        if set_name == 'draft':
            with open(os.path.join(ARTIFACTS, 'draft-matrix.md'), 'w', encoding='utf-8') as fh:
                fh.write(md)
        else:
            matrix_path = os.path.join(ARTIFACTS, set_name + '-matrix.md')
            with open(matrix_path, 'w', encoding='utf-8') as fh:
                fh.write(md)

    # 既存 47 件の matrix.md（main と extra）は従来どおり残す。
    keys = ['hizuke', 'chrono', 'sugar', 'dateparser', 'rec_js', 'whichtime', 'rosetta', 'jatimex', 'japanese_date']
    md = '## main matrix\n' + matrix(all_rows['main'], all_res['main'], keys)
    md += '\n## variants\n' + matrix(all_rows['main'], all_res['main'], ['chrono_fwd', 'sugar_future', 'dateparser_future', 'rec_py', 'rec_js_nofb', 'rec_zh'])
    md += '\n## counts\n' + counts(summary['sets']['main'])
    md += '\n## extra matrix\n' + matrix(all_rows['extra'], all_res['extra'], keys + ['chrono_fwd', 'dateparser_future'])
    md += '\n## extra counts\n' + counts(summary['sets']['extra'])
    with open(os.path.join(B, 'results', 'matrix.md'), 'w', encoding='utf-8') as fh:
        fh.write(md)
    with open(os.path.join(ARTIFACTS, 'matrix.md'), 'w', encoding='utf-8') as fh:
        fh.write(md)
    with open(os.path.join(ARTIFACTS, 'summary.json'), 'w', encoding='utf-8') as fh:
        json.dump(summary, fh, ensure_ascii=False, indent=2)
        fh.write('\n')
    for set_name, set_summary_value in summary['sets'].items():
        h = set_summary_value['libraries']['hizuke']
        print(
            '[bench] %s: %d 件（罠 %d 件） hizuke 正しい %d / 黙った読み違え %d / 読まない %d / 候補として複数 %d / 罠%d件で黙った読み違え %d/%d'
            % (
                set_name,
                set_summary_value['n'],
                set_summary_value['traps'],
                h['correct'],
                h['silent_wrong'],
                h['no_read'],
                h['multiple'],
                set_summary_value['traps'],
                h['trap_misread'],
                set_summary_value['traps'],
            )
        )
    print('[bench] 確定結果: bench/results/main.tsv, bench/results/extra.tsv, bench/results/draft.tsv, bench/results/matrix.md')
    print('[bench] 全量: artifacts/bench/matrix.md, artifacts/bench/draft-matrix.md, artifacts/bench/summary.json')
