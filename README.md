# hizuke

> **pre-alpha.** draft release の範囲（`hizuke` の層 0〜2 の読み取り、日本語の束、2 つの example）を実装している。npm には出さない（D-119）。

相対日付を、**読み違えを黙って通さない**候補にする入力のためのライブラリと仕様をまとめる。暦と週は世界の標準（ISO 8601・CLDR・Temporal・BCP 47）に乗せ、言語ごとの語はロケールの束として差し込む。最初の束は日本語（`明日`・`4日遅れ`・`来月12日`・`1/12`）。

| 性質（仕様） | 例 |
| -- | -- |
| 読みが割れるなら選ばない | `12` → 次の 12 日 と 12 日後 を並べ、どちらも選ばない |
| 存在しない日は補正しない | `2月30日` → 候補なし（3/2 にしない） |
| 誤字の数字は直さない | `3にちご` → `3日後` は出すが `4日後` にはしない |
| 近い言い方は読みで比べる | `あすた` → 「もしかして 明日」（選ばない）。`明日`↔`昨日` を 1 文字違いと見ない |
| 入れ直しは設定日から数える | 設定日 12/15 に `4日遅れ` → 12/19 |

このリポジトリの `hizuke` を同じ 35 件で比べると、黙った読み違えは 0 件、chrono-node・dateparser など 8 ライブラリは 3〜12 件だった（[比較](bench/results/matrix.md)）。

## 中身

| 場所 | 中身 |
| -- | -- |
| [`AGENTS.md`](AGENTS.md) | エージェント向けの入口（正本の場所・読む順・コマンド・context pack の型） |
| [`data/`](data/) | 構造化データ（YAML）。下の表 |
| [`packages/hizuke/README.md`](packages/hizuke/README.md) | 読み取りの層・用語・公開 API の契約・decision モデルの差し込み口 |
| [`examples/README.md`](examples/README.md) | 既存の combobox につなぐ指針（ホストの事実 H1〜H3・4 軸の設定表・キー・IME・ARIA・カレンダー・配らない境界） |
| [`tests/acceptance/features/`](tests/acceptance/features/) | 実行可能な仕様（Gherkin シナリオ） |
| [`bench/`](bench/) | 先行実装との比較の台（入力・判定・生出力・走らせるスクリプト） |

docs と .agents は削除可能な一時領域で、正本ではない（docs は移行済みで追跡しない）。

| データ | 中身 |
| -- | -- |
| [`data/decisions.yaml`](data/decisions.yaml) | 振る舞いで決まったこと。1 項目 1 決定・日付つき。scope（invariant / policy / locale:ja / ui）つき |
| [`data/policies.yaml`](data/policies.yaml) | 人が決める点（週の始まり・暦・読みの順など）と、決めさせない点（invariant） |
| [`data/criteria.yaml`](data/criteria.yaml) | 判断基準。決定を具体として抽象化したもの（下書き。追加・統合・変更がある前提） |
| [`data/revisit.yaml`](data/revisit.yaml) | 決定を見直す時機（checkpoints）と、前提を確かめるための質問 |
| [`data/libraries.yaml`](data/libraries.yaml) | 比べた日付パーサーの版・日本語対応・件数 |
| [`data/references.yaml`](data/references.yaml) | 先行研究と資料。確度（本文を確認 / 一部 / 要旨のみ）つき |
| [`data/review.yaml`](data/review.yaml) | 論文査読の基準で見た評価と、不足（`G-xx`） |

## draft の状態（2026-12-22）

B6 で draft の完了条件を確認した。core と examples/react-aria-combobox・examples/shadcn-baseui-command は動き、影響の説明は [`bench/results/impact.md`](bench/results/impact.md) に数値の見込みつきである。npm には出さない（D-119）。受け入れの確認は [`data/revisit.yaml`](data/revisit.yaml) の M-draft、残る穴と alpha への引き継ぎは M-alpha と [`data/review.yaml`](data/review.yaml) の gaps に置く。

## ライセンス

MIT
