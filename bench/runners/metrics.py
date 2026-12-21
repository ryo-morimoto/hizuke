#!/usr/bin/env python3
"""bench/corpus/*.tsv と bench/results/*.tsv から draft で出す数値を数える。

定義は bench/metrics.md（D-123）。stdlib だけで動く。
コンソールにはサマリだけを出し、全量は artifacts/bench/metrics.md と
bench/results/metrics.md に書く。
"""
import csv
import math
import os
import sys
from collections import OrderedDict

B = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
ROOT = os.path.abspath(os.path.join(B, '..'))
ARTIFACTS = os.path.abspath(
    os.environ.get('BENCH_ARTIFACTS') or os.path.join(ROOT, 'artifacts', 'bench')
)
TRAPS = {'AMBIGUOUS', 'REJECT', 'NO_PARSE_OR_SUGGEST'}
ALL_SETS = ('main', 'extra', 'draft')
# packages/hizuke/README.md の「読まない入力（今）」に入っている一意の日付:
# 元号4件（main 31, extra 101-103）と時刻2件（main 33, extra 104）。
UNSUPPORTED_IDS = {31, 33, 101, 102, 103, 104}


def is_unsupported(i, row):
    flag = (row.get('supported') or '').strip().lower()
    if flag in ('no', 'false', '0'):
        return True
    if flag in ('yes', 'true', '1'):
        return False
    return i in UNSUPPORTED_IDS

DISPLAY = {
    'hizuke': 'hizuke',
    'chrono': 'chrono-node ja',
    'chrono_fwd': 'chrono-node ja (forwardDate)',
    'sugar': 'Sugar ja',
    'sugar_future': 'Sugar ja (future)',
    'dateparser': 'dateparser ja',
    'dateparser_future': 'dateparser ja (future)',
    'rec_js': 'Recognizers JS ja-jp (fallbackあり)',
    'rec_js_nofb': 'Recognizers JS ja-jp (fallback無し)',
    'rec_py': 'Recognizers Python ja-jp (fallbackあり)',
    'whichtime': 'whichtime ja',
    'rosetta': 'rosetta-date ja',
    'jatimex': 'ja-timex',
    'japanese_date': 'japanese-date',
    'rec_zh': '(参考)Recognizers JS zh-cn',
}


def load_corpus(sets=ALL_SETS):
    rows = OrderedDict()
    for name in sets:
        path = os.path.join(B, 'corpus', name + '.tsv')
        if not os.path.exists(path):
            continue
        with open(path, encoding='utf-8') as f:
            for r in csv.DictReader(f, delimiter='\t'):
                r['id'] = int(r['id'])
                r['set'] = name
                rows[r['id']] = r
    return rows


def load_results(sets=ALL_SETS):
    libs = OrderedDict()
    for name in sets:
        path = os.path.join(B, 'results', name + '.tsv')
        if not os.path.exists(path):
            continue
        with open(path, encoding='utf-8') as f:
            for r in csv.DictReader(f, delimiter='\t'):
                r['id'] = int(r['id'])
                libs.setdefault(r['lib'], {})[r['id']] = r
    return libs


def complete_libs(corpus, results):
    """corpus の全 id の結果を持つライブラリだけを残す。"""
    ids = set(corpus)
    return OrderedDict(
        (lib, rows) for lib, rows in results.items()
        if ids <= set(rows)
    )


def subset(corpus, results, set_names):
    """指定したセットだけの corpus と、その全 id を持つ結果を返す。"""
    sub_corpus = OrderedDict(
        (i, r) for i, r in corpus.items() if r['set'] in set_names
    )
    sub_results = OrderedDict(
        (lib, dict((i, rows[i]) for i in sub_corpus))
        for lib, rows in results.items()
        if set(sub_corpus) <= set(rows)
    )
    return sub_corpus, sub_results


def split_dates(text):
    text = (text or '').strip()
    return text.split(' | ') if text else []


def upper_zero_one_sided(n, alpha=0.05):
    """0 件のときの片側 95% 上限（Clopper-Pearson の片側）。"""
    if n <= 0:
        return 1.0
    return 1.0 - alpha ** (1.0 / n)


def wilson(k, n, z=1.96):
    """95% の Wilson 区間。"""
    if n <= 0:
        return (0.0, 0.0)
    p = k / n
    denom = 1.0 + z * z / n
    center = (p + z * z / (2 * n)) / denom
    half = z * math.sqrt((p * (1 - p) + z * z / (4 * n)) / n) / denom
    return (max(0.0, center - half), min(1.0, center + half))


def mcnemar_exact(b, c):
    """対応のある 2 値の差の McNemar 検定（両側・正確検定）。"""
    n = b + c
    if n == 0:
        return 1.0
    tail = sum(math.comb(n, i) for i in range(0, min(b, c) + 1)) * (0.5 ** n)
    return min(1.0, 2.0 * tail)


def summarize(corpus, results):
    out = OrderedDict()
    ids = list(corpus)
    traps = [i for i in ids if corpus[i]['expected'] in TRAPS]
    trap_kinds = OrderedDict()
    for expected in ('AMBIGUOUS', 'REJECT', 'NO_PARSE_OR_SUGGEST'):
        trap_kinds[expected] = sum(1 for i in ids if corpus[i]['expected'] == expected)
    unique = [i for i in ids if corpus[i]['expected'] not in TRAPS]
    supported = [i for i in unique if not is_unsupported(i, corpus[i])]
    unsupported = [i for i in unique if is_unsupported(i, corpus[i])]
    for lib, rows in results.items():
        missing = [i for i in ids if i not in rows]
        if missing:
            raise ValueError('%s に無い id: %s' % (lib, missing))
        d = {
            'n': len(ids),
            'silent_wrong': 0,
            'trap_silent_wrong': 0,
            'ambiguous_silent_wrong': 0,
            'reject_silent_wrong': 0,
            'unique': len(unique),
            'supported_unique': len(supported),
            'false_rejection_supported': 0,
            'false_rejection_all': 0,
            'deferred_selection_supported': 0,
            'coverage_k1_supported': 0,
            'coverage_k3_supported': 0,
            'coverage_k1_all': 0,
            'coverage_k3_all': 0,
            'ambiguous_candidates_returned': 0,
        }
        for i in ids:
            r = rows[i]
            cls = r['class']
            exp = corpus[i]['expected']
            dates = split_dates(r.get('dates'))
            wrong = cls == 'MIS'
            if wrong:
                d['silent_wrong'] += 1
                if exp in TRAPS:
                    d['trap_silent_wrong'] += 1
                if exp == 'AMBIGUOUS':
                    d['ambiguous_silent_wrong'] += 1
                if exp == 'REJECT':
                    d['reject_silent_wrong'] += 1
            if exp == 'AMBIGUOUS' and cls.startswith('MULTI'):
                d['ambiguous_candidates_returned'] += 1
            if exp not in TRAPS:
                fr = cls in ('NULL', 'MULTI-')
                if fr:
                    d['false_rejection_all'] += 1
                    if not is_unsupported(i, corpus[i]):
                        d['false_rejection_supported'] += 1
                if cls == 'MULTI+':
                    d['deferred_selection_supported'] += 1
                if exp in dates[:1]:
                    d['coverage_k1_all'] += 1
                    if not is_unsupported(i, corpus[i]):
                        d['coverage_k1_supported'] += 1
                if exp in dates[:3]:
                    d['coverage_k3_all'] += 1
                    if not is_unsupported(i, corpus[i]):
                        d['coverage_k3_supported'] += 1
        d['silent_wrong_flags'] = {
            i: (rows[i]['class'] == 'MIS') for i in ids
        }
        d['n_traps'] = len(traps)
        d['n_unique'] = len(unique)
        d['n_supported'] = len(supported)
        d['n_unsupported'] = len(unsupported)
        d['trap_kinds'] = trap_kinds
        out[lib] = d
    return out


def present_sets(corpus):
    return [name for name in ALL_SETS if any(r['set'] == name for r in corpus.values())]


def category_counts(corpus, results):
    """正しい / 黙った読み違え / 読まない / 候補として複数 / 罠での読み違えを数える。"""
    out = OrderedDict()
    sets = present_sets(corpus)
    scopes = sets + ['all']
    for lib, rows in results.items():
        lib_out = OrderedDict()
        for set_name in scopes:
            ids = [
                i for i in corpus
                if set_name == 'all' or corpus[i]['set'] == set_name
            ]
            # そのライブラリが全件を測っていないセットは飛ばす
            if any(i not in rows for i in ids):
                continue
            traps = [i for i in ids if corpus[i]['expected'] in TRAPS]
            d = OrderedDict(
                n=len(ids),
                traps=len(traps),
                correct=0,
                silent_wrong=0,
                no_read=0,
                multiple=0,
                trap_misread=0,
            )
            for i in ids:
                cls = rows[i]['class']
                if cls == 'OK':
                    d['correct'] += 1
                if cls == 'MIS':
                    d['silent_wrong'] += 1
                    if corpus[i]['expected'] in TRAPS:
                        d['trap_misread'] += 1
                if cls == 'NULL':
                    d['no_read'] += 1
                if cls.startswith('MULTI'):
                    d['multiple'] += 1
            lib_out[set_name] = d
        out[lib] = lib_out
    return out


def category_table(corpus, results, keys=None, scopes=None):
    cats = category_counts(corpus, results)
    selected = list(cats) if keys is None else [k for k in keys if k in cats]
    scopes = scopes or (present_sets(corpus) + ['all'])
    lines = [
        '| ライブラリ | セット | 件数 | 正しい | 黙った読み違え | 読まない | 候補として複数 | 罠での黙った読み違え |',
        '|---|---|---|---|---|---|---|---|',
    ]
    for lib in selected:
        for set_name in scopes:
            if set_name not in cats[lib]:
                continue
            d = cats[lib][set_name]
            lines.append(
                '| %s | %s | %d | %d | %d | %d | %d | %d/%d |'
                % (
                    DISPLAY.get(lib, lib),
                    set_name,
                    d['n'],
                    d['correct'],
                    d['silent_wrong'],
                    d['no_read'],
                    d['multiple'],
                    d['trap_misread'],
                    d['traps'],
                )
            )
    return '\n'.join(lines)


def compare(a_flags, b_flags):
    """a=hizuke, b=比較対象。黙った読み違えの有無で対応を取る。"""
    ids = list(a_flags)
    b = sum(1 for i in ids if not a_flags[i] and b_flags[i])
    c = sum(1 for i in ids if a_flags[i] and not b_flags[i])
    return b, c, mcnemar_exact(b, c)


def pct(k, n):
    if not n:
        return '-'
    return '%d/%d (%.1f%%)' % (k, n, 100.0 * k / n)


def headline(corpus, results):
    s = summarize(corpus, results)
    lines = []
    set_counts = present_sets(corpus)
    lines.append('# corpus: %d 件 (%s)' % (
        len(corpus),
        ', '.join(
            '%s %d' % (name, sum(1 for r in corpus.values() if r['set'] == name))
            for name in set_counts
        )))
    sample = next(iter(s.values()))
    lines.append('# traps: %d 件 (曖昧 %d, 存在しない日 %d, 誤字 %d)' % (
        sample['n_traps'],
        sample['trap_kinds']['AMBIGUOUS'],
        sample['trap_kinds']['REJECT'],
        sample['trap_kinds']['NO_PARSE_OR_SUGGEST']))
    lines.append('# unique dates: %d 件 (仕様の読める入力 %d, 読まない入力 %d)' % (
        sample['n_unique'], sample['n_supported'], sample['n_unsupported']))
    hizuke = s.get('hizuke')
    if hizuke:
        lines.append('')
        lines.append('## hizuke')
        lines.append('silent wrong: %s / 罠 %s' % (
            pct(hizuke['silent_wrong'], hizuke['n']),
            pct(hizuke['trap_silent_wrong'], hizuke['n_traps'])))
        lines.append('0 件の片側 95%% 上限: n=%d で %.1f%%、罠 n=%d で %.1f%%' % (
            hizuke['n'],
            100.0 * upper_zero_one_sided(hizuke['n']),
            hizuke['n_traps'],
            100.0 * upper_zero_one_sided(hizuke['n_traps'])))
        lines.append('false rejection (読める一意入力): %s / 全一意入力 %s' % (
            pct(hizuke['false_rejection_supported'], hizuke['n_supported']),
            pct(hizuke['false_rejection_all'], hizuke['n_unique'])))
        lines.append('候補網羅 k=1 (読める一意入力): %s / k=3: %s' % (
            pct(hizuke['coverage_k1_supported'], hizuke['n_supported']),
            pct(hizuke['coverage_k3_supported'], hizuke['n_supported'])))
        lines.append('曖昧で確定 (silent): %s / 候補を返した曖昧: %s' % (
            pct(hizuke['ambiguous_silent_wrong'], sample['trap_kinds']['AMBIGUOUS']),
            pct(hizuke['ambiguous_candidates_returned'], sample['trap_kinds']['AMBIGUOUS'])))
        lines.append('確定遅延 (d* は候補にあるが選択中でない): %s' % (
            pct(hizuke['deferred_selection_supported'], hizuke['n_supported'])))
        comp = s.get('chrono')
        if comp:
            b, c, p = compare(hizuke['silent_wrong_flags'], comp['silent_wrong_flags'])
            lines.append('chrono-node ja との McNemar (silent wrong): b=%d c=%d p=%.2f' % (b, c, p))
    return lines, s


def scope_table(corpus, results):
    sets = present_sets(corpus)
    scopes = [(name, {name}) for name in sets]
    if 'main' in sets and 'extra' in sets:
        scopes.append(('main+extra', {'main', 'extra'}))
    if len(sets) > 1:
        scopes.append(('all', set(sets)))
    lines = [
        '| スコープ | 件数 | 罠 | silent wrong | 罠 silent | 0 件上限 (全体/罠) | 読める一意 | false rejection | 候補網羅 k=1 | 候補網羅 k=3 | chrono-node ja との McNemar |',
        '|---|---|---|---|---|---|---|---|---|---|---|',
    ]
    for label, names in scopes:
        sub_corpus, sub_results = subset(corpus, results, names)
        if not sub_corpus:
            continue
        sub_results = complete_libs(sub_corpus, sub_results)
        summary = summarize(sub_corpus, sub_results)
        h = summary.get('hizuke')
        if h is None:
            continue
        mcnemar = '-'
        comp = summary.get('chrono')
        if comp:
            b, c, p = compare(h['silent_wrong_flags'], comp['silent_wrong_flags'])
            mcnemar = 'b=%d c=%d p=%.2f' % (b, c, p)
        lines.append('| %s | %d | %d | %s | %s | %.1f%% / %.1f%% | %d | %s | %s | %s | %s |' % (
            label,
            h['n'],
            h['n_traps'],
            pct(h['silent_wrong'], h['n']),
            pct(h['trap_silent_wrong'], h['n_traps']),
            100.0 * upper_zero_one_sided(h['n']),
            100.0 * upper_zero_one_sided(h['n_traps']),
            h['n_supported'],
            pct(h['false_rejection_supported'], h['n_supported']),
            pct(h['coverage_k1_supported'], h['n_supported']),
            pct(h['coverage_k3_supported'], h['n_supported']),
            mcnemar,
        ))
    return '\n'.join(lines)


def library_table(summary):
    lines = [
        '| ライブラリ | silent wrong | 罠 silent | false rejection (読める一意) | false rejection (全一意) | 候補網羅 k=1 (読める一意) |',
        '|---|---|---|---|---|---|',
    ]
    for key, d in summary.items():
        lines.append('| %s | %s | %s | %s | %s | %s |' % (
            DISPLAY.get(key, key),
            pct(d['silent_wrong'], d['n']),
            pct(d['trap_silent_wrong'], d['n_traps']),
            pct(d['false_rejection_supported'], d['n_supported']),
            pct(d['false_rejection_all'], d['n_unique']),
            pct(d['coverage_k1_supported'], d['n_supported'])))
    return '\n'.join(lines)


def category_breakdown(corpus, results, set_name='draft', lib='hizuke'):
    """カテゴリ列を持つセットの件数と区分を数える（率は件数と上限だけ）。"""
    rows = results.get(lib)
    if rows is None:
        return ''
    ids = [i for i, r in corpus.items() if r['set'] == set_name and r.get('category')]
    if not ids:
        return ''
    cats = OrderedDict()
    for i in ids:
        if i not in rows:
            continue
        name = corpus[i]['category']
        d = cats.setdefault(name, OrderedDict(n=0, ok=0, mis=0, null=0, multi=0))
        d['n'] += 1
        cls = rows[i]['class']
        if cls == 'OK':
            d['ok'] += 1
        elif cls == 'MIS':
            d['mis'] += 1
        elif cls == 'NULL':
            d['null'] += 1
        elif cls.startswith('MULTI'):
            d['multi'] += 1
    lines = [
        '| カテゴリ (%s / %s) | 件数 | 正しい | 黙った読み違え | 読まない | 候補として複数 | 0 件上限 |' % (set_name, DISPLAY.get(lib, lib)),
        '|---|---|---|---|---|---|---|',
    ]
    for name, d in cats.items():
        upper = '%.1f%%' % (100.0 * upper_zero_one_sided(d['n'])) if d['mis'] == 0 else '-'
        lines.append('| %s | %d | %d | %d | %d | %d | %s |' % (
            name, d['n'], d['ok'], d['mis'], d['null'], d['multi'], upper))
    return '\n'.join(lines)


def report(corpus, results):
    complete = complete_libs(corpus, results)
    lines, s = headline(corpus, complete)
    lines.append('')
    lines.append('## セット別の主要指標')
    lines.append(scope_table(corpus, results))
    lines.append('')
    lines.append('## 件数（正しい / 黙った読み違え / 読まない / 候補として複数 / 罠での黙った読み違え）')
    lines.append(category_table(corpus, results))
    lines.append('')
    breakdown = category_breakdown(corpus, results)
    if breakdown:
        lines.append('## draft のカテゴリ別件数')
        lines.append(breakdown)
        lines.append('')
    lines.append('## 全ライブラリ')
    lines.append(library_table(s))
    sets = set(present_sets(corpus))
    if sets == {'main', 'extra', 'draft'}:
        base_corpus, base_results = subset(corpus, results, {'main', 'extra'})
        base_results = complete_libs(base_corpus, base_results)
        lines.append('')
        lines.append('## 既存 47 件 (main+extra) の全ライブラリ')
        lines.append(library_table(summarize(base_corpus, base_results)))
    return '\n'.join(lines)


def brief(corpus, results):
    complete = complete_libs(corpus, results)
    lines, s = headline(corpus, complete)
    lines.append('')
    lines.append('## hizuke の件数')
    lines.append(category_table(corpus, complete, ['hizuke']))
    return '\n'.join(lines)


def main():
    corpus = load_corpus()
    results = load_results()
    text = report(corpus, results)
    os.makedirs(os.path.join(B, 'results'), exist_ok=True)
    os.makedirs(ARTIFACTS, exist_ok=True)
    for path in (
        os.path.join(B, 'results', 'metrics.md'),
        os.path.join(ARTIFACTS, 'metrics.md'),
    ):
        with open(path, 'w', encoding='utf-8') as fh:
            fh.write(text + '\n')
    print(brief(corpus, results))
    print()
    print('[bench] 確定結果: bench/results/metrics.md')
    print('[bench] 全量: artifacts/bench/metrics.md')
    return 0


if __name__ == '__main__':
    sys.exit(main())
