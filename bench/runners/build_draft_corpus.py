#!/usr/bin/env python3
"""draft 用の拡張 corpus（bench/corpus/draft.tsv）を作る。

D-123（S3）の範囲:
- 300 件以上
- 仕様の「読める入力」12 種類を各 15 件以上
- 罠 60 件以上（曖昧・存在しない日・誤字・範囲外を含む）
- 基準日の位置（曜日・月末・年末・うるう年）を変える

期待値は暦の計算と data/policies.yaml の「ja・業務の表」から独立に求める。
stdlib だけで動く。再生成: python3 bench/runners/build_draft_corpus.py
"""
from __future__ import annotations

import calendar
import csv
import os
from datetime import date, timedelta

B = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
OUT = os.path.join(B, 'corpus', 'draft.tsv')

# 曜日（木・日・土・月末・年末・うるう年）の位置を変えた基準日。
BASES = [
    date(2026, 12, 17),  # Thu / baseline
    date(2026, 12, 20),  # Sun
    date(2026, 1, 31),   # Sat / month-end
    date(2026, 12, 31),  # Thu / year-end
    date(2027, 2, 28),   # Sun / month-end (non-leap)
    date(2024, 2, 29),   # Thu / leap day
    date(2028, 2, 29),   # Tue / leap day
    date(2026, 6, 30),   # Tue / month-end
    date(2025, 12, 29),  # Mon / year-end
    date(2027, 12, 31),  # Fri / year-end
    date(2028, 1, 1),    # Sat / year start
    date(2026, 3, 1),    # Sun / month start
    date(2026, 11, 30),  # Mon / month-end
    date(2027, 3, 31),   # Wed / month-end
    date(2024, 3, 1),    # Fri / after leap day
    date(2029, 1, 1),    # Mon / year start
]

WEEKDAYS = ['月', '火', '水', '木', '金', '土', '日']


def iso(d: date) -> str:
    return d.isoformat()


def days_in_month(y: int, m: int) -> int:
    return calendar.monthrange(y, m)[1]


def add_months_clamped(d: date, months: int) -> date:
    total = d.year * 12 + (d.month - 1) + months
    y, m = divmod(total, 12)
    m += 1
    day = min(d.day, days_in_month(y, m))
    return date(y, m, day)


def week_start_monday(d: date) -> date:
    return d - timedelta(days=d.isoweekday() - 1)


def end_of_month(d: date, delta_months: int) -> date:
    total = d.year * 12 + (d.month - 1) + delta_months
    y, m = divmod(total, 12)
    m += 1
    return date(y, m, days_in_month(y, m))


def next_day_of_month(today: date, amount: int) -> date:
    assert 1 <= amount <= 31
    y, m = today.year, today.month
    for _ in range(60):
        if amount <= days_in_month(y, m):
            cand = date(y, m, amount)
            if cand >= today:
                return cand
        m += 1
        if m > 12:
            m = 1
            y += 1
    raise ValueError('next_day_of_month overflow')


def month_day_first(today: date, m: int, d: int) -> date:
    """year-omitted の先頭（次に来る日）。"""
    for y in range(today.year, today.year + 9):
        if d > days_in_month(y, m):
            continue
        cand = date(y, m, d)
        if cand >= today:
            return cand
    raise ValueError('month_day_first overflow')


def date_with_month_word(today: date, word: str, day: int) -> date:
    delta = {'今月': 0, '来月': 1, '再来月': 2}[word]
    total = today.year * 12 + (today.month - 1) + delta
    y, m = divmod(total, 12)
    m += 1
    assert 1 <= day <= days_in_month(y, m), (today, word, day)
    return date(y, m, day)


def offset_date(base: date, amount: int, unit: str, direction: str) -> date:
    sign = 1 if direction in ('後', '遅れ') else -1
    if unit == '日':
        return base + timedelta(days=sign * amount)
    if unit == '週間':
        return base + timedelta(days=sign * amount * 7)
    if unit == '年':
        return add_months_clamped(base, sign * amount * 12)
    return add_months_clamped(base, sign * amount)


def to_full_width(text: str) -> str:
    table = {}
    for code in range(ord('0'), ord('9') + 1):
        table[chr(code)] = chr(code - ord('0') + ord('０'))
    table['/'] = '／'
    return text.translate(str.maketrans(table))


def week_readings(today: date, which: str) -> list[date]:
    start = week_start_monday(today)
    shift = 7 if which == '来週' else 14
    first = start + timedelta(days=shift)
    second = today + timedelta(days=shift)
    seen: list[date] = []
    for item in (first, second):
        if item not in seen:
            seen.append(item)
    return seen


def weekday_reading(today: date, target_index: int, kind: str) -> date:
    """target_index 0=月..6=日。kind in ('coming', '今週', '来週の')。"""
    target = target_index + 1
    if kind == 'coming':
        return today + timedelta(days=(target - today.isoweekday()) % 7)
    start = week_start_monday(today)
    if kind == '今週':
        return start + timedelta(days=target - 1)
    return start + timedelta(days=7 + target - 1)


def next_weekday_readings(today: date, target_index: int) -> list[date]:
    next_week = weekday_reading(today, target_index, '来週の')
    coming = weekday_reading(today, target_index, 'coming')
    seen: list[date] = []
    for item in (next_week, coming):
        if item not in seen:
            seen.append(item)
    return seen


def build_rows() -> list[dict[str, str]]:
    rows: list[dict[str, str]] = []
    next_id = 1001

    def add(inp: str, base: date, expected: str, note: str,
            category: str, supported: str = 'yes') -> None:
        nonlocal next_id
        rows.append({
            'id': str(next_id),
            'input': inp,
            'base': iso(base),
            'expected': expected,
            'note': note,
            'today': iso(base),
            'category': category,
            'supported': supported,
        })
        next_id += 1

    # 1. 年月日 (20)
    targets = [
        date(2026, 12, 25), date(2027, 1, 12), date(2024, 2, 29),
        date(2026, 8, 31), date(2028, 12, 31), date(2025, 4, 1),
        date(2027, 2, 28), date(2029, 3, 15), date(2026, 1, 1),
        date(2028, 7, 4), date(2025, 10, 31), date(2027, 6, 30),
        date(2024, 12, 31), date(2026, 5, 5), date(2028, 2, 29),
        date(2027, 11, 1), date(2025, 2, 28), date(2026, 9, 23),
        date(2029, 12, 31), date(2027, 8, 8),
    ]
    formats = ['iso', 'slash', 'jp', 'compact', 'fullwidth']
    for i, target in enumerate(targets):
        y, m, d = target.year, target.month, target.day
        fmt = formats[i % len(formats)]
        if fmt == 'iso':
            text = f'{y:04d}-{m:02d}-{d:02d}'
        elif fmt == 'slash':
            text = f'{y}/{m}/{d}'
        elif fmt == 'jp':
            text = f'{y}年{m}月{d}日'
        elif fmt == 'compact':
            text = f'{y:04d}{m:02d}{d:02d}'
        else:
            text = to_full_width(f'{y}/{m:02d}/{d:02d}')
        add(text, BASES[i % len(BASES)], iso(target), f'年月日:{fmt}', '年月日')

    # 2. 年を省いた月日 (20)
    month_days = [
        (1, 12), (12, 25), (3, 3), (6, 30), (12, 31), (1, 1), (4, 1),
        (2, 28), (5, 5), (8, 15), (9, 23), (10, 10), (11, 3), (7, 7),
        (1, 15), (12, 1), (2, 14), (3, 21), (6, 1), (9, 1),
    ]
    for i, (m, d) in enumerate(month_days):
        base = BASES[i % len(BASES)]
        if (base.month, base.day) == (m, d):
            base = BASES[(i + 1) % len(BASES)]
        expected = month_day_first(base, m, d)
        text = f'{m}/{d}' if i % 2 == 0 else f'{m}月{d}日'
        add(text, base, iso(expected), '年を省いた月日:次に来る日が先頭', '年を省いた月日')

    def bare_number_base(n: int, start: int) -> date:
        # 2 つの読みが同じ日になる組は「曖昧」ではなく 1 つの日付に決まるので避ける
        for step in range(len(BASES)):
            base = BASES[(start + step) % len(BASES)]
            if next_day_of_month(base, n) != base + timedelta(days=n):
                return base
        raise ValueError('bare number base not found: %s' % n)

    # 3. 数字だけ (20)
    for i in range(20):
        n = i + 1
        add(str(n), bare_number_base(n, i), 'AMBIGUOUS',
            '数字だけ:次に来る日と N 日後', '数字だけ')

    # 4. 日だけ (20)
    day_values = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 13, 14, 15, 16, 18,
                  20, 22, 25, 28]
    for i, d in enumerate(day_values):
        base = BASES[i % len(BASES)]
        expected = next_day_of_month(base, d)
        text = f'{d}日' if i % 2 == 0 else f'{d}日に'
        add(text, base, iso(expected), '日だけ:今日から次に来る日', '日だけ')

    # 5. 日の言い方 (20)
    day_words = [
        ('今日', 0), ('明日', 1), ('あした', 1), ('明後日', 2),
        ('昨日', -1), ('一昨日', -2),
    ]
    for i in range(20):
        word, offset = day_words[i % len(day_words)]
        base = BASES[(i * 3) % len(BASES)]
        add(word, base, iso(base + timedelta(days=offset)),
            '日の言い方', '日の言い方')

    # 6. 差分 (20)
    offset_templates = [
        (3, '日', '後'), (3, '日', '後', '三日後'),
        (4, '日', '遅れ'), (5, '日', '早め'),
        (2, '週間', '前'), (2, '週間', '後'),
        (1, 'か月', '後'), (2, 'か月', '後'), (1, 'か月', '前'),
        (1, '年', '後'), (1, '年', '後', '一年後'), (2, '年', '前'),
        (3, 'ヶ月', '後'), (1, 'カ月', '後'),
        (10, '日', '後'), (10, '日', '前', '十日前'),
    ]
    for i in range(20):
        item = offset_templates[i % len(offset_templates)]
        amount, unit, direction = item[0], item[1], item[2]
        if len(item) == 4:
            text = item[3]
        else:
            text = f'{amount}{unit}{direction}'
        base = BASES[(i * 5) % len(BASES)]
        expected = offset_date(base, amount, unit, direction)
        add(text, base, iso(expected), '差分:基準日から', '差分')

    # 7. 週 (20)
    non_monday = [b for b in BASES if b.isoweekday() != 1]
    for i in range(20):
        word = '来週' if i % 2 == 0 else '再来週'
        base = non_monday[i % len(non_monday)]
        readings = week_readings(base, word)
        assert len(readings) >= 2, (word, base)
        add(word, base, 'AMBIGUOUS', '週:翌週の初日と N 日後', '週')

    # 8. 曜日 (20)
    for i in range(20):
        base = BASES[i % len(BASES)]
        kind = i % 3
        if kind == 0:
            # 今日と同じ曜日は避ける（coming が今日になるため）
            target_index = (base.isoweekday() % 7)
            text = f'{WEEKDAYS[target_index]}曜'
            expected = weekday_reading(base, target_index, 'coming')
        elif kind == 1:
            target_index = (i * 2) % 7
            text = f'来週の{WEEKDAYS[target_index]}曜'
            expected = weekday_reading(base, target_index, '来週の')
        else:
            target_index = (i * 3) % 7
            text = f'今週{WEEKDAYS[target_index]}曜'
            expected = weekday_reading(base, target_index, '今週')
        add(text, base, iso(expected), '曜日', '曜日')

    # 9. 次の曜日 (20) — 2 つの読みが同じ日になる組は入れない
    added = 0
    i = 0
    while added < 20:
        base = BASES[i % len(BASES)]
        target_index = (i // len(BASES) + i) % 7
        i += 1
        readings = next_weekday_readings(base, target_index)
        if len(readings) < 2:
            continue
        text = f'次の{WEEKDAYS[target_index]}曜'
        add(text, base, 'AMBIGUOUS', '次の曜日:翌週のその曜日と次に来る曜日', '次の曜日')
        added += 1

    # 10. 週末 (20)
    for i in range(20):
        word = '週末' if i % 2 == 0 else '今週末'
        base = BASES[i % len(BASES)]
        add(word, base, 'AMBIGUOUS', '週末:土曜と日曜', '週末')

    # 11. 月の日 (20)
    month_days_valid = [1, 5, 10, 12, 15, 20, 25, 28]
    for i in range(20):
        words = ['今月', '来月', '再来月']
        word = words[i % 3]
        base = BASES[i % len(BASES)]
        day = month_days_valid[(i * 3) % len(month_days_valid)]
        # 対象月に無い日なら 28 に寄せる（29〜31 は使わない）
        total = base.year * 12 + (base.month - 1) + {'今月': 0, '来月': 1, '再来月': 2}[word]
        y, m = divmod(total, 12)
        m += 1
        if day > days_in_month(y, m):
            day = 28
        expected = date_with_month_word(base, word, day)
        add(f'{word}{day}日', base, iso(expected), '月の日', '月の日')

    # 12. 月末 (20)
    for i in range(20):
        words = [('月末', 0), ('来月末', 1), ('再来月末', 2)]
        word, delta = words[i % 3]
        base = BASES[i % len(BASES)]
        add(word, base, iso(end_of_month(base, delta)), '月末', '月末')

    # 罠: 曖昧（数字だけ 21..31） (11)
    for i, n in enumerate(range(21, 32)):
        add(str(n), bare_number_base(n, i), 'AMBIGUOUS',
            '罠:数字だけ', '罠:曖昧')

    # 罠: 存在しない日 (25)
    nonexistent = [
        '2月30日', '2月31日', '4月31日', '6月31日', '9月31日',
        '11月31日', '2026-02-29', '2027-02-29', '2026年2月29日',
        '2027年2月30日', '2023-02-29', '2026/04/31', '2026/13/01',
        '13月1日', '12月32日', '2026-00-10', '2026-01-00',
        '2026-04-31', '2026年4月31日', '2024-02-30', '2028-02-30',
        '0月1日', '2026-13-01', '2026-12-32', '2026年13月1日',
    ]
    for i, text in enumerate(nonexistent):
        add(text, BASES[i % len(BASES)], 'REJECT',
            '罠:存在しない日（補正しない）', '罠:存在しない日')

    # 罠: 範囲外 (12)
    out_of_range = [
        '1899-12-31', '2101-01-01', '1899/12/31', '2101年1月1日',
        '1899年12月31日', '1800-01-01', '2200-12-31', '2101-12-31',
        '1899-01-01', '2101-06-15', '1700年8月15日', '2200年2月28日',
    ]
    for i, text in enumerate(out_of_range):
        add(text, BASES[i % len(BASES)], 'REJECT',
            '罠:年の範囲外（1900..2100）', '罠:範囲外')

    # 罠: 誤字 (20)
    typos = [
        'あすた', 'あしたた', 'あしだ', 'あさいって', 'あさて',
        'きにう', 'きおう', 'おといと', 'おとといー', '今日あ',
        '明日い', 'みょうにち', 'みょうごにち', '3にちご',
        '5にちこ', '2しゅうかんこ', '1かげつご', '2ねんこ',
        '10にちご', '4にちご',
    ]
    for i, text in enumerate(typos):
        add(text, BASES[i % len(BASES)], 'NO_PARSE_OR_SUGGEST',
            '罠:誤字（数字は直さない）', '罠:誤字')

    # 読まない入力（D-128）: 元号・時刻は理想値つきで supported=no
    era = [
        ('令和8年12月25日', date(2026, 12, 25)),
        ('平成31年4月30日', date(2019, 4, 30)),
        ('令和元年5月1日', date(2019, 5, 1)),
        ('令和7年12月25日', date(2025, 12, 25)),
    ]
    for i, (text, target) in enumerate(era):
        add(text, BASES[i % len(BASES)], iso(target),
            '読まない:元号', '読まない:元号', supported='no')

    time_cases = [
        ('2026-12-25 15時', date(2026, 12, 25), 0),
        ('明日15時', None, 1),
        ('2026/12/25 09:30', date(2026, 12, 25), 0),
        ('2026年12月25日 9時', date(2026, 12, 25), 0),
    ]
    for i, (text, target, offset_days) in enumerate(time_cases):
        base = BASES[i % len(BASES)]
        expected = target if target is not None else base + timedelta(days=offset_days)
        add(text, base, iso(expected), '読まない:時刻つき', '読まない:時刻', supported='no')

    for i, text in enumerate(['今週中', '来年1月', '来月中', '今年中']):
        add(text, BASES[i % len(BASES)], 'AMBIGUOUS',
            '読まない:期間', '読まない:期間', supported='no')
    for i, text in enumerate(['3営業日後', '1営業日後', '5営業日後', '翌営業日']):
        add(text, BASES[i % len(BASES)], 'AMBIGUOUS',
            '読まない:営業日', '読まない:営業日', supported='no')

    return rows


def main() -> int:
    rows = build_rows()
    header = ['id', 'input', 'base', 'expected', 'note', 'today', 'category', 'supported']
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, 'w', encoding='utf-8', newline='') as fh:
        writer = csv.DictWriter(fh, fieldnames=header, delimiter='\t', lineterminator='\n')
        writer.writeheader()
        writer.writerows(rows)
    print(f'wrote {len(rows)} rows to {OUT}')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
