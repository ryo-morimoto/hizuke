# 世界の標準と、人が決める点

**結論:** 暦・週・時差・存在しない日の扱いは、標準がすでに「人が決める口」を持つ。hizuke はそれを使い、決め打ちしない。言語ごとに違うのは語と正規化だけで、そこをロケールの束にする。

確かめた環境: Node v26.15.0、2026-12-20。人が決める点の一覧は [`data/policies.yaml`](../../data/policies.yaml)。

## 標準と、そこにある決める口

| 標準 | 持つもの | 決める口 | 確かめたこと |
| -- | -- | -- | -- |
| ISO 8601 / RFC 9557 | 日付の値の書き方、月曜始まりの週 | — | — |
| CLDR（`Intl.Locale`） | 言語・地域ごとの週の始まり・週末 | `getWeekInfo()` | `ja-JP` `en-US` は日曜、`en-GB` は月曜、`ar-EG` `fa-IR` は土曜。週末は `ja-JP` 土日、`ar-EG` 金土、`fa-IR` 金 |
| BCP 47 の Unicode 拡張 | 使う人の上書き | `-u-fw-`（週の始まり）・`-u-ca-`（暦）・`-u-tz-`（時差） | `ja-JP-u-fw-mon` で firstDay が 1 になる |
| Temporal | 暦の計算、暦の体系、溢れの扱い | `withCalendar()`・`overflow: "constrain" \| "reject"` | `japanese` で reiwa 8、`buddhist` で 2569。**既定の constrain は `2/30` を黙って `2/28` にする** |
| `Intl.RelativeTimeFormat` | 相対の言い方の文言 | ロケール | `ja` は 明日・来週、`en` は next week、`ko` は 모레 |
| `Intl.DateTimeFormat` | 日付の見せ方 | ロケール・`-u-ca-` | `ja-JP-u-ca-japanese` で `令和8/12/25` |
| TIMEX3（TimeML） | 時間表現の正規化の型 | — | 未確認（設計の参考） |

## 参照実装の決め打ちと、標準の値

| 決め打ち | 標準の値 | policy |
| -- | -- | -- |
| 週は月曜始まり | CLDR の `ja-JP` は日曜始まり。CLDR には「言葉が指す週」の値が無い | `week-start`（表示）・`week-reckoning`（読み） |
| 週末は土日 | 地域で違う | `weekend` |
| グレゴリオ暦だけ・年は 1900〜2100 | 暦の体系は Temporal と `-u-ca-` が持つ | `calendar`・`year-window` |
| 今日は端末の地方時 | `-u-tz-`・`Temporal.Now.plainDateISO(tz)` | `today` |
| ラベルと日付の書式は日本語の直書き | `Intl.RelativeTimeFormat`・`Intl.DateTimeFormat` | （層 2 の文言） |

## 世界共通の層に残すもの

| 性質 | 言語によらない理由 |
| -- | -- |
| 存在しない日は補正しない（I-1） | 暦の性質。Temporal の `reject` |
| 読みが複数なら選ばない（I-2） | 英語の `next Friday` も this か next かで割れる |
| 近い候補で数字を直さない（I-3） | 数字を直すと別の日付になるのはどの言語でも同じ |
| 寄せたら知らせる（I-4） | 同上 |

## 先例

| 先例 | 分け方 |
| -- | -- |
| Duckling | 言語ごとの規則が共通の型（TimeData）を作り、日付への解決は全言語で共有 |
| Microsoft Recognizers-Text | 言語ごとの抽出・解析と、共通の基盤 |
| chrono-node | ロケールごとの parser と、共通の refiner |
