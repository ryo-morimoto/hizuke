# 先行実装との比較（実測）

**結論:** 同じ 35 件で、黙った読み違え（違う日を 1 つだけ返す）は hizuke が 0 件、他の 8 ライブラリは 3〜12 件。負けているのは元号と時刻つきの入力だけ。

| 項目 | 場所 |
| -- | -- |
| 入力 | [`bench/corpus/main.tsv`](../../bench/corpus/main.tsv)（35 件）・[`bench/corpus/extra.tsv`](../../bench/corpus/extra.tsv)（後から独立に足した 12 件） |
| 判定の全表 | [`bench/results/matrix.md`](../../bench/results/matrix.md) |
| ライブラリごとの版・対応の記述・件数 | [`data/libraries.yaml`](../../data/libraries.yaml) |
| 走らせ方 | [`bench/README.md`](../../bench/README.md) |
| 実行日・条件 | 2026-12-20。今日は 2026-12-17、`TZ=Asia/Tokyo`、基準時刻は正午 |

## 判定

| 判定 | 意味 |
| -- | -- |
| 正しい | 期待の日を返す（候補なら先頭が期待で選択中） |
| 黙った読み違え | 違う日を 1 つ返す・存在しない日を補正する・曖昧なのに 1 つに決める |
| 読まない | null・例外・Invalid Date |
| 候補として複数 | 選ばずに複数を出す |

## 件数（main 35 件）

| ライブラリ | 正しい /24 | 黙った読み違え | 読まない | 候補 | 罠 11 件で読み違え |
| -- | -- | -- | -- | -- | -- |
| **hizuke** | 22 | **0** | 7 | 6 | **0** |
| chrono-node ja | 10 | 3 | 22 | 0 | 1 |
| Sugar ja | 13 | 8 | 14 | 0 | 6 |
| dateparser ja | 10 | 6 | 19 | 0 | 2 |
| Recognizers JS（英語に落ちる） | 3 | 1 | 30 | 1 | 0 |
| whichtime ja | 11 | 5 | 19 | 0 | 2 |
| rosetta-date ja | 10 | 12 | 13 | 0 | 6 |
| ja-timex | 13 | 11 | 11 | 0 | 5 |
| japanese-date | 14 | 6 | 15 | 0 | 5 |

罠 = 曖昧 8・実在しない日 2・誤字 1。設定違い（`forwardDate`・`future`）は matrix.md にある。

## 黙った読み違えの型

| 型 | 例 |
| -- | -- |
| 部分一致で別の日 | chrono-node: `一昨日` → 昨日、`来週の金曜` → 今週の金曜 |
| 存在しない日を補正 | Sugar・japanese-date: `2月30日` → 3/2 |
| 曖昧を 1 つに決める | Sugar・dateparser: `来週` → +7 日。chrono-node: `次の金曜` → 12/25 |
| 誤字を直して通す | whichtime・japanese-date: `あすた` → 明日 |
| 数字の取り違え | dateparser: `12日` → 12 日前。rosetta-date: `12` → 1970-01-01 |
| 元号を無視 | japanese-date: `令和7年12月25日` → 2026-12-25 |

## hizuke が負けている入力

| 入力 | 読めたもの |
| -- | -- |
| 元号（`令和8年12月25日`・`平成31年4月30日`・`令和元年5月1日`） | chrono-node・whichtime・ja-timex |
| 時刻つき（`12/25 15時`・`明日15時`） | chrono-node・whichtime ほか |

## 限界

| 限界 | 内容 |
| -- | -- |
| 偏り | main の 35 件は hizuke のテストから作った。extra の 12 件で薄めたが十分ではない（`G-01`） |
| 未実行 | Recognizers-Text の .NET 版（日本語の DateTime を持つ唯一の版）・Duckling |
| 判定の規則 | `1/12` で過去年を単独で返すと誤りにした。抽出器（ja-timex）は先頭のタグで判定した |
