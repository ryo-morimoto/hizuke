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

## 日本語の週の言い方の先例（2026-12-20）

今日を 2026-12-17（木）と 2026-12-20（日）にして、手元で読ませた。Todoist はヘルプの日本語版（最終更新 2026-12-16）を読んだ。

| 言い方 | Todoist（ヘルプ） | chrono-node 2（`chrono.ja`） | japanese-date 2 | Recognizers-Text（ja-jp） |
| -- | -- | -- | -- | -- |
| 来週 | 翌週の月曜。設定で曜日を変えられる | 読まない | 読まない | 読まない |
| 次の金曜 | 次の次の金曜（次に来る金曜を飛ばす） | 木: 12/25（次に来る 12/18 を飛ばす）。日: 12/25 | 木: 12/18（次に来る金曜）。日: 12/25 | 読まない |
| 来週の金曜 | 記載なし | **12/18（来週を無視し、過去になる日もある）** | 木: 12/25。日: **1/1（日曜始まりの週）** | 読まない |
| 今週末 | 次の土曜。設定で曜日を変えられる | 読まない | 読まない | 読まない |

分かったこと:

- 「来週」を月曜から数えるのは Todoist の既定で、変えられる設定になっている。hizuke の `week-reckoning`（ja は月曜、組み込む人が変えられる）と同じ形。japanese-date は日曜始まりの週で読む。
- 「次の金曜」は、Todoist と chrono-node が翌週の金曜、japanese-date が次に来る金曜で、先例でも割れている。hizuke は両方を出し、翌週の金曜を先頭にして選ばない（D-024・I-2）。
- Todoist のヘルプは「次の [曜日]」の説明と例が食い違っている（原文のまま）。chrono-node の「来週の金曜」は黙った読み違えになる。

## シェアの多いカレンダー（2026-12-20）

「来週」「次の金曜」の共有された決まりを、シェアの多いカレンダーから取れるかを調べた。取れなかった。

| 事実 | 確度 | 出典 |
| -- | -- | -- |
| 日本でカレンダーのシェアを測った全国規模の信頼できる調査は無い。小規模の調査はどれも Google カレンダーが 1 位（n=1,000 の Web 調査で約 33%） | 確認済み（小規模） | zaikei.co.jp/releases/3093117 |
| 日本のモバイル OS は、Web のアクセスで iOS 約 60%。「メインの端末」の調査では Android がやや多い | 確認済み・要約のみ | StatCounter・MMD 研究所 |
| Google カレンダーの週の始まりは、日・月・土から選べる。API の既定は日曜。日本の既定の公式の記載は無い | 確認済み（API） | developers.google.com/workspace/calendar/api/v3/reference/settings |
| Outlook（クラシック）の週の始まりの既定は日曜で、変えられる。Web 版・Samsung・TimeTree・iOS も変えられる | 確認済み（Outlook）・要約のみ（他） | support.microsoft.com |
| Google・Outlook・iOS・Samsung・TimeTree のどれも、日本語の「来週」「次の金曜」の読み方を公式に書いていない。英語の Outlook は日付の欄で next week を受けるが、定義は無い | 確認済み（記載が無いこと） | 各社のヘルプ |

分かったこと: 表示の週を日曜始まりにして変えられるようにする（D-090）のは、シェアの多いカレンダーと同じ形。言葉が指す日の決まりは、シェアの多いカレンダーには無いので、hizuke が定義して明示する。確かめるなら実機で試す。

## Temporal が無い環境への備え（2026-12-20）

| 事実 | 確度 | 出典 |
| -- | -- | -- |
| ネイティブの Temporal: Firefox 139（2025-05）、Chrome・Edge 144（2026-01）、Safari 27.3（2026-12-14）。Baseline は newly available。TC39 は Stage 4（2026-03） | 確認済み | MDN の browser-compat-data、Safari 27.3 のリリースノート、Igalia |
| Node は 26 から既定で有効（26 は 2026-10 に LTS）。22・24 には無い | 確認済み（手元で実測） | nodejs.org の v26.0.0 |
| temporal-polyfill 1.0.9 が事実上の標準。既定（ISO・グレゴリオ暦だけ）は min+gzip で約 19 kB、全部の暦は約 23 kB。和暦・仏暦には全部の暦の版が要る。本体の入口は、ネイティブがあればそれを返す | 確認済み | temporal-polyfill の README |
| temporal-polyfill の関数版（`temporal-polyfill/fns`）は使った関数だけが入る。PlainDate の読み取り・日を足す・暦を変える・今日の 4 つで約 7.5 kB（手元で実測。関数版は自分の実装を使い、ネイティブを使わない） | 実測 | — |
| クラス版で「ネイティブがあればそれ」を書くと約 19.4 kB。ネイティブがあっても polyfill のコードは入る | 実測 | — |
| FullCalendar v7 は temporal-polyfill を必須の peer にし、中は関数版で書く。Schedule-X v3 は利用者に `temporal-polyfill/global` を入れさせる。react-aria・Zag・Ark UI は独自の日付の型を使う | 確認済み（FullCalendar・Schedule-X）・要約のみ（他） | fullcalendar.io/docs/temporal-polyfill、schedule-x.dev |
| @js-temporal/polyfill は 0.5.1（2025-03）から更新が無く、約 52 kB | 確認済み | npm |
| Temporal 無しで、Node 24 の Intl だけで、タイムゾーンを指定した今日（`2026-12-20`）と和暦の境（`平成31/4/30`・`令和1/5/1`）が取れる | 実測 | — |

