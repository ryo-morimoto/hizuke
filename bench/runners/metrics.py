#!/usr/bin/env python3
"""results/main.tsv と results/extra.tsv の判定から、bench/metrics.md の指標を出す。

指標の定義は bench/metrics.md。出力は Markdown の表（ライブラリごとに 1 行）。
  python3 bench/runners/metrics.py            # main と extra を合わせる
  python3 bench/runners/metrics.py main       # main だけ
"""
import csv, math, os, sys

B = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
ALPHA = 0.05
BASE = 'ours'  # McNemar で比べる基準の列


def binom_cdf(k, n, p):
    return sum(math.comb(n, i) * p**i * (1 - p)**(n - i) for i in range(k + 1))


def upper95(k, n):
    """片側 95% の Clopper-Pearson の上限。k=0 なら 1-(0.05)^(1/n)（約 3/n）。"""
    if n == 0:
        return float('nan')
    if k >= n:
        return 1.0
    lo, hi = k / n, 1.0
    for _ in range(60):
        mid = (lo + hi) / 2
        if binom_cdf(k, n, mid) > ALPHA:
            lo = mid
        else:
            hi = mid
    return hi


def mcnemar_exact(b, c):
    """対応のある 2 列の正確な McNemar（両側）。b, c は食い違った件数。"""
    n = b + c
    if n == 0:
        return 1.0
    k = min(b, c)
    return min(1.0, 2 * binom_cdf(k, n, 0.5))


def kind_of(expected):
    if expected in ('AMBIGUOUS', 'REJECT', 'NO_PARSE_OR_SUGGEST'):
        return expected
    return 'DATE'


def load(modes):
    rows = []
    for m in modes:
        with open(os.path.join(B, 'results', f'{m}.tsv'), encoding='utf-8') as f:
            for r in csv.DictReader(f, delimiter='\t'):
                r['mode'] = m
                rows.append(r)
    return rows


def main():
    modes = sys.argv[1:] or ['main', 'extra']
    rows = load(modes)
    libs = list(dict.fromkeys(r['lib'] for r in rows))
    silent = {}  # lib -> {(mode,id)}
    out = []
    for lib in libs:
        rs = [r for r in rows if r['lib'] == lib]
        n = len(rs)
        sw = {(r['mode'], r['id']) for r in rs if r['class'] == 'MIS'}
        silent[lib] = sw
        uniq = [r for r in rs if kind_of(r['expected']) == 'DATE']
        fr = sum(1 for r in uniq if r['class'] == 'NULL')
        amb = [r for r in rs if kind_of(r['expected']) == 'AMBIGUOUS']
        amb_sel = sum(1 for r in amb if r['class'] == 'MIS')
        rej = [r for r in rs if kind_of(r['expected']) == 'REJECT']
        rej_fix = sum(1 for r in rej if r['class'] == 'MIS')
        ok = sum(1 for r in rs if r['class'] == 'OK')
        out.append((lib, n, ok, len(sw), upper95(len(sw), n), fr, len(uniq),
                    amb_sel, len(amb), rej_fix, len(rej)))

    print(f'対象: {"+".join(modes)}（各ライブラリ n = {out[0][1]}）')
    print()
    print('| ライブラリ | 正しい | 黙った読み違え | 同・95% 上限 | 読み違えの McNemar p（vs ours） | false rejection | 曖昧選択 | 補正 |')
    print('|---|---|---|---|---|---|---|---|')
    for (lib, n, ok, sw, ub, fr, nu, a, na, x, nx) in out:
        if lib == BASE:
            p = '—'
        else:
            b = len(silent[BASE] - silent[lib])
            c = len(silent[lib] - silent[BASE])
            p = f'{mcnemar_exact(b, c):.3f}'
        print(f'| {lib} | {ok}/{n} | {sw}/{n} ({sw/n:.1%}) | {ub:.1%} | {p} | {fr}/{nu} ({fr/nu:.0%}) | {a}/{na} | {x}/{nx} |')


if __name__ == '__main__':
    main()
