#!/usr/bin/env python3
"""metrics.py と judge.py が D-123 の数値と件数を再現するかの回帰テスト。"""
import csv
import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(__file__))
import judge
import metrics


class MetricsTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        # D-123 の 47 件（main+extra）の回帰。拡張 corpus は DraftMetricsTest。
        cls.corpus = metrics.load_corpus(('main', 'extra'))
        cls.results = metrics.complete_libs(
            cls.corpus, metrics.load_results(('main', 'extra')))
        cls.s = metrics.summarize(cls.corpus, cls.results)
        cls.cats = metrics.category_counts(cls.corpus, cls.results)

    def test_corpus_counts(self):
        self.assertEqual(len(self.corpus), 47)
        self.assertEqual(sum(1 for r in self.corpus.values() if r['set'] == 'main'), 35)
        self.assertEqual(sum(1 for r in self.corpus.values() if r['set'] == 'extra'), 12)
        hizuke = self.s['hizuke']
        self.assertEqual(hizuke['n_traps'], 15)
        self.assertEqual(hizuke['trap_kinds']['AMBIGUOUS'], 9)
        self.assertEqual(hizuke['trap_kinds']['REJECT'], 5)
        self.assertEqual(hizuke['trap_kinds']['NO_PARSE_OR_SUGGEST'], 1)
        self.assertEqual(hizuke['n_unique'], 32)
        self.assertEqual(hizuke['n_supported'], 26)
        self.assertEqual(hizuke['n_unsupported'], 6)

    def test_hizuke_draft_metrics(self):
        hizuke = self.s['hizuke']
        self.assertEqual(hizuke['silent_wrong'], 0)
        self.assertEqual(hizuke['trap_silent_wrong'], 0)
        self.assertEqual(hizuke['ambiguous_silent_wrong'], 0)
        self.assertEqual(hizuke['reject_silent_wrong'], 0)
        self.assertEqual(hizuke['false_rejection_supported'], 0)
        self.assertEqual(hizuke['false_rejection_all'], 6)
        self.assertEqual(hizuke['deferred_selection_supported'], 0)
        self.assertEqual(hizuke['coverage_k1_supported'], 26)
        self.assertEqual(hizuke['coverage_k3_supported'], 26)
        self.assertEqual(hizuke['coverage_k1_all'], 26)
        self.assertEqual(hizuke['ambiguous_candidates_returned'], 6)

    def test_category_counts_per_set(self):
        main = self.cats['hizuke']['main']
        self.assertEqual(main['n'], 35)
        self.assertEqual(main['traps'], 11)
        self.assertEqual(main['correct'], 22)
        self.assertEqual(main['silent_wrong'], 0)
        self.assertEqual(main['no_read'], 7)
        self.assertEqual(main['multiple'], 6)
        self.assertEqual(main['trap_misread'], 0)
        extra = self.cats['hizuke']['extra']
        self.assertEqual(extra['n'], 12)
        self.assertEqual(extra['traps'], 4)
        self.assertEqual(extra['correct'], 4)
        self.assertEqual(extra['silent_wrong'], 0)
        self.assertEqual(extra['no_read'], 7)
        self.assertEqual(extra['multiple'], 1)
        self.assertEqual(extra['trap_misread'], 0)
        total = self.cats['hizuke']['all']
        self.assertEqual(total['n'], 47)
        self.assertEqual(total['traps'], 15)
        self.assertEqual(total['correct'], 26)
        self.assertEqual(total['silent_wrong'], 0)
        self.assertEqual(total['no_read'], 14)
        self.assertEqual(total['multiple'], 7)

    def test_zero_upper_bound(self):
        self.assertAlmostEqual(
            round(100.0 * metrics.upper_zero_one_sided(47), 1), 6.2)
        self.assertAlmostEqual(
            round(100.0 * metrics.upper_zero_one_sided(26), 1), 10.9)
        self.assertAlmostEqual(
            round(100.0 * metrics.upper_zero_one_sided(15), 1), 18.1)

    def test_chrono_and_mcnemar(self):
        hizuke = self.s['hizuke']
        chrono = self.s['chrono']
        self.assertEqual(chrono['silent_wrong'], 3)
        self.assertEqual(chrono['trap_silent_wrong'], 1)
        b, c, p = metrics.compare(
            hizuke['silent_wrong_flags'], chrono['silent_wrong_flags'])
        self.assertEqual((b, c), (3, 0))
        self.assertAlmostEqual(p, 0.25)

    def test_every_corpus_row_has_result(self):
        for lib, rows in self.results.items():
            self.assertEqual(set(rows), set(self.corpus), lib)

    def test_report_contains_headline(self):
        text = metrics.report(self.corpus, self.results)
        self.assertIn('silent wrong: 0/47', text)
        self.assertIn('false rejection (読める一意入力): 0/26', text)
        self.assertIn('p=0.25', text)
        self.assertIn('## hizuke の件数', metrics.brief(self.corpus, self.results))
        self.assertIn('| hizuke | main | 35 | 22 | 0 | 7 | 6 | 0/11 |', text)
        self.assertIn('| hizuke | extra | 12 | 4 | 0 | 7 | 1 | 0/4 |', text)


class DraftMetricsTest(unittest.TestCase):
    """D-123（S3）の拡張 corpus と、hizuke / chrono-node の draft の数値。"""

    @classmethod
    def setUpClass(cls):
        cls.corpus = metrics.load_corpus()
        cls.results = metrics.complete_libs(
            cls.corpus, metrics.load_results())
        cls.s = metrics.summarize(cls.corpus, cls.results)
        cls.draft = metrics.load_corpus(('draft',))
        cls.draft_results = metrics.complete_libs(
            cls.draft, metrics.load_results(('draft',)))
        cls.draft_s = metrics.summarize(cls.draft, cls.draft_results)
        cls.cats = metrics.category_counts(cls.corpus, cls.results)

    def test_corpus_scope(self):
        self.assertEqual(len(self.corpus), 371)
        self.assertEqual(
            sum(1 for r in self.corpus.values() if r['set'] == 'main'), 35)
        self.assertEqual(
            sum(1 for r in self.corpus.values() if r['set'] == 'extra'), 12)
        self.assertEqual(len(self.draft), 324)
        self.assertGreaterEqual(len(self.draft), 300)

    def test_draft_categories_and_bases(self):
        readable = [
            '年月日', '年を省いた月日', '数字だけ', '日だけ', '日の言い方',
            '差分', '週', '曜日', '次の曜日', '週末', '月の日', '月末',
        ]
        for category in readable:
            count = sum(1 for r in self.draft.values() if r['category'] == category)
            self.assertGreaterEqual(count, 15, category)
        traps = [
            r for r in self.draft.values()
            if r['expected'] in metrics.TRAPS
        ]
        self.assertGreaterEqual(len(traps), 60)
        trap_kinds = set(r['note'].split(':')[0] for r in traps)
        self.assertIn('罠', trap_kinds)
        self.assertTrue(any(r['expected'] == 'REJECT' for r in traps))
        self.assertTrue(any(r['expected'] == 'NO_PARSE_OR_SUGGEST' for r in traps))
        self.assertGreaterEqual(len(set(r['base'] for r in self.draft.values())), 10)
        self.assertEqual(
            sum(1 for r in self.draft.values() if r.get('supported') == 'no'), 16)

    def test_hizuke_draft_metrics(self):
        h = self.draft_s['hizuke']
        self.assertEqual(h['n'], 324)
        self.assertEqual(h['n_traps'], 156)
        self.assertEqual(h['silent_wrong'], 0)
        self.assertEqual(h['trap_silent_wrong'], 0)
        self.assertEqual(h['n_supported'], 160)
        self.assertEqual(h['n_unsupported'], 8)
        self.assertEqual(h['false_rejection_supported'], 0)
        self.assertEqual(h['false_rejection_all'], 8)
        self.assertEqual(h['coverage_k1_supported'], 160)
        self.assertEqual(h['coverage_k3_supported'], 160)

    def test_chrono_draft_comparison(self):
        h = self.draft_s['hizuke']
        chrono = self.draft_s['chrono']
        self.assertEqual(chrono['silent_wrong'], 59)
        self.assertEqual(chrono['trap_silent_wrong'], 36)
        b, c, p = metrics.compare(
            h['silent_wrong_flags'], chrono['silent_wrong_flags'])
        self.assertEqual((b, c), (59, 0))
        self.assertLess(p, 0.05)

    def test_combined_report_keeps_47_and_shows_draft(self):
        text = metrics.report(self.corpus, metrics.load_results())
        self.assertIn('| main+extra | 47 | 15 | 0/47 (0.0%) | 0/15 (0.0%) | 6.2% / 18.1% | 26 | 0/26 (0.0%) | 26/26 (100.0%) | 26/26 (100.0%) | b=3 c=0 p=0.25 |', text)
        self.assertIn('| draft | 324 | 156 | 0/324 (0.0%) |', text)
        self.assertIn('| all | 371 | 171 | 0/371 (0.0%) |', text)
        self.assertIn('## draft のカテゴリ別件数', text)
        self.assertIn('| 年月日 | 20 |', text)

    def test_draft_category_counts(self):
        h = self.cats['hizuke']
        self.assertEqual(h['draft']['n'], 324)
        self.assertEqual(h['draft']['correct'], 160)
        self.assertEqual(h['draft']['silent_wrong'], 0)
        self.assertEqual(h['draft']['no_read'], 58)
        self.assertEqual(h['draft']['multiple'], 106)
        self.assertEqual(h['all']['n'], 371)
        self.assertEqual(h['all']['silent_wrong'], 0)


class JudgeTest(unittest.TestCase):
    def test_extra_columns_keeps_locale(self):
        self.assertEqual(
            judge.extra_columns(['id', 'input', 'base', 'expected', 'note', 'locale']),
            ['locale'],
        )

    def test_run_keeps_extra_columns(self):
        original_libs = judge.LIBS
        original_load = judge.load
        try:
            judge.LIBS = [('hizuke', 'hizuke', 'hizuke')]
            judge.load = lambda dirn, key, key_file: {
                1: {
                    'id': 1,
                    'selected': 0,
                    'candidates': [
                        {'iso': '2026-12-18', 'kind': 'exact', 'label': '明日'}
                    ],
                }
            }
            with tempfile.TemporaryDirectory() as d:
                corpus = os.path.join(d, 'corpus.tsv')
                with open(corpus, 'w', encoding='utf-8', newline='') as fh:
                    writer = csv.writer(fh, delimiter='\t')
                    writer.writerow(['id', 'input', 'base', 'expected', 'note', 'locale'])
                    writer.writerow(['1', '明日', '', '2026-12-18', '', 'ja-JP'])
                judge.run(corpus, 'main', 'out.tsv', results_dir=d)
                with open(os.path.join(d, 'out.tsv'), encoding='utf-8') as fh:
                    rows = list(csv.DictReader(fh, delimiter='\t'))
                self.assertEqual(len(rows), 1)
                self.assertEqual(rows[0]['locale'], 'ja-JP')
                self.assertEqual(rows[0]['class'], 'OK')
        finally:
            judge.LIBS = original_libs
            judge.load = original_load

    def test_norm_hizuke_reads_selected_and_multi(self):
        single = judge.norm(
            'hizuke',
            {
                'selected': 0,
                'candidates': [
                    {'iso': '2026-12-18', 'kind': 'exact', 'label': '明日'}
                ],
            },
            '明日',
        )
        self.assertEqual(single['kind'], 'single')
        self.assertEqual(single['dates'], ['2026-12-18'])
        multi = judge.norm(
            'hizuke',
            {
                'selected': -1,
                'candidates': [
                    {'iso': '2026-12-21', 'kind': 'exact', 'label': '来週'},
                    {'iso': '2026-12-24', 'kind': 'exact', 'label': '来週'},
                ],
            },
            '来週',
        )
        self.assertEqual(multi['kind'], 'multi')
        self.assertEqual(multi['dates'], ['2026-12-21', '2026-12-24'])


if __name__ == '__main__':
    unittest.main()
