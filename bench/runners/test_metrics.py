#!/usr/bin/env python3
"""metrics.py が D-123 の数値を再現するかの回帰テスト。"""
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(__file__))
import metrics


class MetricsTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.corpus = metrics.load_corpus()
        cls.results = metrics.load_results()
        cls.s = metrics.summarize(cls.corpus, cls.results)

    def test_corpus_counts(self):
        self.assertEqual(len(self.corpus), 47)
        self.assertEqual(sum(1 for r in self.corpus.values() if r['set'] == 'main'), 35)
        self.assertEqual(sum(1 for r in self.corpus.values() if r['set'] == 'extra'), 12)
        ours = self.s['ours']
        self.assertEqual(ours['n_traps'], 15)
        self.assertEqual(ours['trap_kinds']['AMBIGUOUS'], 9)
        self.assertEqual(ours['trap_kinds']['REJECT'], 5)
        self.assertEqual(ours['trap_kinds']['NO_PARSE_OR_SUGGEST'], 1)
        self.assertEqual(ours['n_unique'], 32)
        self.assertEqual(ours['n_supported'], 26)
        self.assertEqual(ours['n_unsupported'], 6)

    def test_hizuke_draft_metrics(self):
        ours = self.s['ours']
        self.assertEqual(ours['silent_wrong'], 0)
        self.assertEqual(ours['trap_silent_wrong'], 0)
        self.assertEqual(ours['ambiguous_silent_wrong'], 0)
        self.assertEqual(ours['reject_silent_wrong'], 0)
        self.assertEqual(ours['false_rejection_supported'], 0)
        self.assertEqual(ours['false_rejection_all'], 6)
        self.assertEqual(ours['deferred_selection_supported'], 0)
        self.assertEqual(ours['coverage_k1_supported'], 26)
        self.assertEqual(ours['coverage_k3_supported'], 26)
        self.assertEqual(ours['coverage_k1_all'], 26)
        self.assertEqual(ours['ambiguous_candidates_returned'], 6)

    def test_zero_upper_bound(self):
        self.assertAlmostEqual(
            round(100.0 * metrics.upper_zero_one_sided(47), 1), 6.2)
        self.assertAlmostEqual(
            round(100.0 * metrics.upper_zero_one_sided(26), 1), 10.9)
        self.assertAlmostEqual(
            round(100.0 * metrics.upper_zero_one_sided(15), 1), 18.1)

    def test_chrono_and_mcnemar(self):
        ours = self.s['ours']
        chrono = self.s['chrono']
        self.assertEqual(chrono['silent_wrong'], 3)
        self.assertEqual(chrono['trap_silent_wrong'], 1)
        b, c, p = metrics.compare(
            ours['silent_wrong_flags'], chrono['silent_wrong_flags'])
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


if __name__ == '__main__':
    unittest.main()
