#!/usr/bin/env python3
"""bench/corpus/*.tsv と bench/results/*.tsv から draft で出す数値を数える。

定義は bench/metrics.md（D-123）。stdlib だけで動く。
"""
import csv
import math
import os
import sys
from collections import OrderedDict

B = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
TRAPS = {'AMBIGUOUS', 'REJECT', 'NO_PARSE_OR_SUGGEST'}
# packages/hizuke/README.md の「読まない入力（今）」に入っている一意の日付:
# 元号4件（main 31, extra 101-103）と時刻2件（main 33, extra 104）。
UNSUPPORTED_IDS = {31, 33, 101, 102, 103, 104}

DISPLAY = {
    'ours': 'hizuke',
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


def load_corpus():
    rows = OrderedDict()
    for name in ('main', 'extra'):
        path = os.path.join(B, 'corpus', name + '.tsv')
        with open(path, encoding='utf-8') as f:
            for r in csv.DictReader(f, delimiter='\t'):
                r['id'] = int(r['id'])
                r['set'] = name
                rows[r['id']] = r
    return rows


def load_results():
    libs = OrderedDict()
    for name in ('main', 'extra'):
        path = os.path.join(B, 'results', name + '.tsv')
        with open(path, encoding='utf-8') as f:
            for r in csv.DictReader(f, delimiter='\t'):
                r['id'] = int(r['id'])
                libs.setdefault(r['lib'], {})[r['id']] = r
    return libs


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
    supported = [i for i in unique if i not in UNSUPPORTED_IDS]
    unsupported = [i for i in unique if i in UNSUPPORTED_IDS]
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
                    if i in UNSUPPORTED_IDS:
                        pass
                    else:
                        d['false_rejection_supported'] += 1
                if cls == 'MULTI+':
                    d['deferred_selection_supported'] += 1
                if exp in dates[:1]:
                    d['coverage_k1_all'] += 1
                    if i not in UNSUPPORTED_IDS:
                        d['coverage_k1_supported'] += 1
                if exp in dates[:3]:
                    d['coverage_k3_all'] += 1
                    if i not in UNSUPPORTED_IDS:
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


def compare(a_flags, b_flags):
    """a=ours, b=比較対象。黙った読み違えの有無で対応を取る。"""
    ids = list(a_flags)
    b = sum(1 for i in ids if not a_flags[i] and b_flags[i])
    c = sum(1 for i in ids if a_flags[i] and not b_flags[i])
    return b, c, mcnemar_exact(b, c)


def pct(k, n):
    if not n:
        return '-'
    return '%d/%d (%.1f%%)' % (k, n, 100.0 * k / n)


def report(corpus, results):
    s = summarize(corpus, results)
    lines = []
    lines.append('# corpus: %d 件 (main %d, extra %d)' % (
        len(corpus),
        sum(1 for r in corpus.values() if r['set'] == 'main'),
        sum(1 for r in corpus.values() if r['set'] == 'extra')))
    sample = next(iter(s.values()))
    lines.append('# traps: %d 件 (曖昧 %d, 存在しない日 %d, 誤字 %d)' % (
        sample['n_traps'],
        sample['trap_kinds']['AMBIGUOUS'],
        sample['trap_kinds']['REJECT'],
        sample['trap_kinds']['NO_PARSE_OR_SUGGEST']))
    lines.append('# unique dates: %d 件 (仕様の読める入力 %d, 読まない入力 %d)' % (
        sample['n_unique'], sample['n_supported'], sample['n_unsupported']))
    ours = s.get('ours')
    if ours:
        lines.append('')
        lines.append('## hizuke (D-123 で draft に出す値)')
        lines.append('silent wrong: %s / 罠 %s' % (
            pct(ours['silent_wrong'], ours['n']),
            pct(ours['trap_silent_wrong'], ours['n_traps'])))
        lines.append('0 件の片側 95%% 上限: n=%d で %.1f%%、罠 n=%d で %.1f%%' % (
            ours['n'],
            100.0 * upper_zero_one_sided(ours['n']),
            ours['n_traps'],
            100.0 * upper_zero_one_sided(ours['n_traps'])))
        lines.append('false rejection (読める一意入力): %s / 全一意入力 %s' % (
            pct(ours['false_rejection_supported'], ours['n_supported']),
            pct(ours['false_rejection_all'], ours['n_unique'])))
        lines.append('候補網羅 k=1 (読める一意入力): %s / k=3: %s' % (
            pct(ours['coverage_k1_supported'], ours['n_supported']),
            pct(ours['coverage_k3_supported'], ours['n_supported'])))
        lines.append('曖昧で確定 (silent): %s / 候補を返した曖昧: %s' % (
            pct(ours['ambiguous_silent_wrong'], sample['trap_kinds']['AMBIGUOUS']),
            pct(ours['ambiguous_candidates_returned'], sample['trap_kinds']['AMBIGUOUS'])))
        lines.append('確定遅延 (d* は候補にあるが選択中でない): %s' % (
            pct(ours['deferred_selection_supported'], ours['n_supported'])))
        comp = s.get('chrono')
        if comp:
            b, c, p = compare(ours['silent_wrong_flags'], comp['silent_wrong_flags'])
            lines.append('chrono-node ja との McNemar (silent wrong): b=%d c=%d p=%.2f' % (b, c, p))
    lines.append('')
    lines.append('## 全ライブラリ')
    lines.append('| ライブラリ | silent wrong | 罠 silent | false rejection (読める一意) | false rejection (全一意) | 候補網羅 k=1 (読める一意) |')
    lines.append('|---|---|---|---|---|---|')
    for key, d in s.items():
        lines.append('| %s | %s | %s | %s | %s | %s |' % (
            DISPLAY.get(key, key),
            pct(d['silent_wrong'], d['n']),
            pct(d['trap_silent_wrong'], d['n_traps']),
            pct(d['false_rejection_supported'], d['n_supported']),
            pct(d['false_rejection_all'], d['n_unique']),
            pct(d['coverage_k1_supported'], d['n_supported'])))
    return '\n'.join(lines)


def main():
    corpus = load_corpus()
    results = load_results()
    print(report(corpus, results))
    return 0


if __name__ == '__main__':
    sys.exit(main())
