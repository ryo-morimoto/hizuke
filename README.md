# hizuke

> **pre-alpha.** 設計と調査だけのリポジトリ。実装は無い。

相対日付を、**読み違えを黙って通さない**候補にする入力の、仕様・設計案・調査をまとめる。暦と週は世界の標準（ISO 8601・CLDR・Temporal・BCP 47）に乗せ、言語ごとの語はロケールの束として差し込む。最初の束は日本語（`明日`・`4日遅れ`・`来月12日`・`1/12`）。

| 性質（仕様） | 例 |
| -- | -- |
| 読みが割れるなら選ばない | `12` → 次の 12 日 と 12 日後 を並べ、どちらも選ばない |
| 存在しない日は補正しない | `2月30日` → 候補なし（3/2 にしない） |
| 誤字の数字は直さない | `3にちご` → `3日後` は出すが `4日後` にはしない |
| 近い言い方は読みで比べる | `あすた` → 「もしかして 明日」（選ばない）。`明日`↔`昨日` を 1 文字違いと見ない |
| 入れ直しは設定日から数える | 設定日 12/15 に `4日遅れ` → 12/19 |

参照実装（非公開）を同じ 35 件で比べると、黙った読み違えは 0 件、chrono-node・dateparser など 8 ライブラリは 3〜12 件だった（[比較](docs/research/prior-art.md)）。

## 中身

| 場所 | 中身 |
| -- | -- |
| `data/` | 構造化データ（YAML）。下の表 |
| `docs/spec/` | 振る舞いの仕様（用語・読める入力・キー・シナリオ） |
| `docs/design/` | API の設計案（読み方・既存の combobox とのつなぎ・decision モデルの差し込み口） |
| `docs/research/` | 調査（先行実装・decision モデル・headless UI・評価の方法）と、論文査読の基準での評価 |
| `bench/` | 先行実装との比較の台（入力・判定・生出力・走らせるスクリプト） |

| データ | 中身 |
| -- | -- |
| [`data/decisions.yaml`](data/decisions.yaml) | 振る舞いで決まったこと。1 項目 1 決定・日付つき。scope（invariant / policy / locale:ja / ui）つき |
| [`data/policies.yaml`](data/policies.yaml) | 人が決める点（週の始まり・暦・読みの順など）と、決めさせない点（invariant） |
| [`data/criteria.yaml`](data/criteria.yaml) | 判断基準。決定を具体として抽象化したもの（下書き。追加・統合・変更がある前提） |
| [`data/revisit.yaml`](data/revisit.yaml) | 決定を見直す時機（checkpoints）と、前提を確かめるための質問 |
| [`data/libraries.yaml`](data/libraries.yaml) | 比べた日付パーサーの版・日本語対応・件数 |
| [`data/references.yaml`](data/references.yaml) | 先行研究と資料。確度（本文を確認 / 一部 / 要旨のみ）つき |
| [`data/review.yaml`](data/review.yaml) | 論文査読の基準で見た評価と、不足（`G-xx`） |

## ライセンス

MIT
