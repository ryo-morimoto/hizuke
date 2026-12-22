# hizuke

> **pre-alpha.** draft release の範囲（層 0〜2 の読み取りと日本語の束）を実装している。

日本語などの相対日付を、**読み違えを黙って通さない**候補として扱う読み取りのロジック。
世界共通の層（暦・中間表現・方針）の上に、ロケールの束（語・正規化）を差し込む。
入力欄の部品は作らず、既存の combobox につなぐ（D-120）。

## 正本

| 何を決めるか | 正本 |
| -- | -- |
| 振る舞いの決定 | [`data/decisions.yaml`](../../data/decisions.yaml) |
| 人が決める点と決めさせない点 | [`data/policies.yaml`](../../data/policies.yaml) |
| 参照と調査の結論 | [`data/references.yaml`](../../data/references.yaml)・[`data/review.yaml`](../../data/review.yaml) |
| 公開 API の設計型と契約 | [`packages/hizuke/src/types.ts`](src/types.ts)・この README |
| 実行可能な仕様 | [`tests/acceptance/features/`](../../tests/acceptance/features/) |
| 入力欄とのつなぎ | [`examples/README.md`](../../examples/README.md) |

決定・policy の具体的な値は正本の YAML にだけ置き、この README では ID と正本の場所で指す。

## 層

| 層 | 持つもの | 世界共通か |
| -- | -- | -- |
| 0. 値と暦 | 日付の値、暦の計算、週・週末、暦の体系、今日 | 共通 |
| 1. 中間表現と方針 | 相対表現の意味、読みの数と順、選ぶか、寄せるか | 共通。invariant はここで守る |
| 2. ロケールの束 | 語から中間表現への写し、正規化、近い候補の比べ方、ラベルの文言 | ロケールごと |
| 3. 入力欄とのつなぎ | 既存の combobox の設定の指針（開く契機、IME、ホストへのキー）。部品は出さない（D-120） | 共通 |
| 4. decision モデル | 中間表現の読みのうちどれか、を答えさせる | 共通 |

ロケールの束は入力を**中間表現の読みの並び**に写すだけにする。読みが複数なら曖昧（I-2）。
日付への解決・検証（I-1）・寄せた印（I-4）は層 1 が持つ。
中間表現の型は [`packages/hizuke/src/types.ts`](src/types.ts) の `Reading`。

## パッケージ

| パッケージ | 中身 | 依存 | 状態 |
| -- | -- | -- | -- |
| `hizuke` | 層 0〜1。中間表現・解決・検証・policy | なし（ISO の暦の計算は自前、今日と暦の表示は Intl。Temporal は使わない。D-118） | 実装（層 0〜1） |
| `@hizuke/locale-ja` | 層 2。日本語の語・正規化（全角・漢数字・助詞）・ひらがなの読みでの比べ方 | `hizuke` | 実装（層 2 の日本語） |
| `examples/` | 層 3。既存の combobox につなぐ例（npm には出さない） | `hizuke` ほか | 設計 |
| `@hizuke/resolver-*` | 層 4。decision モデルのアダプター（任意） | `fetch` | 設計 |

配布は ESM だけ（D-114）、ビルドは tsdown（D-116）、公開は npm だけ（D-117）、
core は依存を持たず Temporal を使わない（D-118）。公開する日付の値は `YYYY-MM-DD` の文字列（D-115）。

### 層0の暦

層0の純関数は [`packages/hizuke/src/calendar.ts`](src/calendar.ts) にある。入力は `YYYY-MM-DD` の文字列、
出力は同じ形の文字列で、存在しない日付・形の違う値・受け付けない年は補正しない（I-1）。

| 項目 | 契約 | 正本 |
| -- | -- | -- |
| 日付の値 | グレゴリオ暦の実在する日だけを受け付ける。存在しない日・月・年は拒否する | I-1・D-115・policy `year-window` |
| 年の範囲 | 層0が受け付ける年は policy `year-window` の既定の範囲。外の年は拒否する。基準日や計算結果が外に出るときは層1が拒否する | policy `year-window` |
| 加減算 | 日・週・月・年を足し引きする。月・年の加算で元の日が対象の月に無いときは、`clamp` で月末に寄せて `clamped` を立て、`reject` で拒否する | I-4・policy `month-overflow` |
| 月の日数・曜日 | うるう年を含む月の日数と、ISO 8601 の曜日（月曜=1〜日曜=7）を返す | — |
| 週の始まり | 曜日と週の初日から、その週の初日を返す | policy `week-start`・`week-reckoning` |
| 今日 | `device` は端末の地方時、時差の指定はその時差の今日、日付の指定はその日を返す。暦はグレゴリオ暦 | policy `today`・D-118 |
| 週情報 | `Intl.Locale.getWeekInfo()` のメソッド形から週の初日と週末を取る。対応環境は Baseline 2026（2026-07-21 に newly available）。メソッドが無い環境では `undefined` を返し、黙って別の曜日・週末に倒さない。組み込む人が `weekStart` と `weekend` を明示すれば週情報無しで解決できる | D-133・policy `week-start`・`weekend` |

## 用語

| 言葉 | 意味 |
| -- | -- |
| 日付欄 | 日付を入れる欄 |
| 候補 | 打った文字から読み取った日付。1 行が 1 つの日付 |
| 候補の左 / 右 | 何と読んだか / それはいつか（日付・曜日・今日からの距離） |
| 選択中 | Enter で入る候補。決まらないときは無い |
| 初期の入力 / 再設定 | 欄が空のときの入力 / 入っている日付を入れ直すこと |
| 設定日 | 再設定のとき欄に入っている日付 |
| 基準日 | 相対の言い方を日付にする出発点。初期の入力は今日、再設定は設定日（差分の言い方だけ） |
| 読めない入力 | どの規則でも日付にならない入力 |
| 近い候補 | 読めない入力に近い言い方の候補（「もしかして」） |
| 決まった候補 | 何も打っていないときに出す候補（今日・明日…） |
| カレンダー候補 | 候補リストの中の、カレンダーを開く行 |
| 即時モード | 欄にフォーカスしたら、すぐ候補リストを出す |
| 起動モード | フォーカスだけでは出さない。文字を打ち始めるか space で出す |
| ホスト | 日付欄を中に置く部品（表など）。起動モードで閉じている間のキーはホストへ渡す |

## 読める入力・読まない入力

規範的な一覧は [`tests/acceptance/features/`](../../tests/acceptance/features/) の Gherkin と
[`data/decisions.yaml`](../../data/decisions.yaml)（D-124〜D-128）、人が決める方針は
[`data/policies.yaml`](../../data/policies.yaml) を正本とする。概要だけを次に置く。

| 種類 | 例 | 正本 |
| -- | -- | -- |
| 年月日 | `2026-12-25` `2026/12/25` `2026年12月25日` `20261225` `２０２６／１２／２５` | D-124 |
| 年を省いた月日・日だけ・月の日 | `1/12` `1月12日` `12日` `25日に` `来月12日` | D-125・policy `year-omitted` |
| 日の言い方・差分 | `今日` `明日` `あした` `明後日` `昨日` `一昨日` `3日後` `4日遅れ` `2週間前` `1か月後` `1年後` | D-126・policy `offset-anchor` |
| 週・曜日・週末・月末 | `来週` `再来週` `金曜` `来週の金曜` `次の金曜` `週末` `月末` | D-127・policy `week-reckoning`・`next-week`・`next-weekday` |
| 数字だけ | `12` | D-021・D-105・policy `bare-number` |

| 読まない入力（今） | 例 | 正本 |
| -- | -- | -- |
| 元号・時刻つき・期間・営業日 | `令和8年12月25日` `12/25 15時` `今週中` `3営業日後` | D-128・`data/review.yaml` の G-60 |

存在しない日付は補正せず候補にしない（D-026・I-1）。元号の範囲を越えた年も拒否する（D-093）。
近い候補は数字を直さない（I-3・D-032）。読みが割れる入力ではどの候補も選択中にしない（I-2・D-041）。

## 公開 API の契約

設計型は [`packages/hizuke/src/types.ts`](src/types.ts) にある。名前は実装時に決めた（D-109 → D-132）。

### 入口（D-132）

層 1 の入口は `createDateReader(pack)` が返す `DateReader` の `suggest(input, context?)` と
`resolvePolicy(context?)`。層 2 の束は `LocalePack` として渡し、日本語の束は
`@hizuke/locale-ja` の `jaLocalePack` を使う。`context` は `today`・`base`・`locale`・`policy` を持つ。

```ts
import { createDateReader } from 'hizuke'
import { jaLocalePack } from '@hizuke/locale-ja'

const reader = createDateReader(jaLocalePack)
const suggestion = reader.suggest('明日', { today: '2026-12-17', locale: 'ja-JP' })
const resolved = reader.resolvePolicy({ locale: 'ja-JP', policy: {} })
```

`resolvePolicy` は一般の既定を補う。`data/policies.yaml` の「ja・業務の表」が選んだ値は、
呼ぶ側が `policy` で渡す（一般の既定と業務の表の値を core に埋め込まない）。

| 層 2 の束（`LocalePack`） | 役割 |
| -- | -- |
| `parse(input)` | 入力を中間表現 `ParsedReading`（`Reading` と `label`）の並びに写す |
| `near(input)` | 読めない入力に近い読みを返す（近い候補は数字を直さない。I-3） |
| `weekReckoning` | policy `week-reckoning` の `pack` が使う既定 |
| `defaultLabel(token, resolved)` | 決まった候補のラベル |
| `bareNumberLabel(reading, option, resolved)` | 数字だけの入力の、読みごとのラベル（任意。無いときは `parse` の label） |
| `monthClampedNote(resolved)` | 月末に寄せたときの note（任意。無いときは `clamped`） |

中間表現 `Reading` は `date`・`monthDay`・`dayOfMonth`・`monthDayOffset`・`day`・`offset`・
`week`・`weekday`・`nextWeekday`・`bareNumber`・`endOfMonth`・`weekend` のタグ付き union。
暦の計算・検証（I-1）・寄せた印（I-4）・policy の適用は層 1 が持つ。

### 読み取りの結果

`DateSuggestion` は `candidates`・`selected`・`status` を持つ。`status` の意味は次のとおり。

| `status` | 条件 | `selected` |
| -- | -- | -- |
| `decided` | 読みが 1 つ | 0 |
| `ambiguous` | 読みが割れる | -1 |
| `unreadable` | どの規則でも読めない（近い候補はあってもよい） | -1 |
| `nonexistent` | 形は読めたが存在しない日（年の範囲外・月の寄せの拒否を含む） | -1 |
| `empty` | 空の入力 | -1 |

`selected: -1` だけでは decision モデルへ回すか、どのエラー文を出すかを決められないため、
`status` を足す（`data/review.yaml` の G-14）。

参照実装（非公開）の関数には、`suggestDates(input, { base?, today? })`・`defaultDates({ today? })`・
`normalizeDateText(input)`・`describeDate(iso, today?)`・`describeDistance(iso, today?)` がある。
公開 API の名前は D-132 で決めた。

### policy の解決順

人が決める点は `data/policies.yaml` の `policies` と 1 対 1 に対応させる
（対応の検査は [`tests/policy/policy-type.test.ts`](../../tests/policy/policy-type.test.ts)）。
解決は上から順に、先に決まったものが勝つ。各項目がどの層を使うかは
`data/policies.yaml` の `policies[].resolution`、既定は `policies[].default` が正本。

| 層 | 出どころ | 実装で見るもの |
| -- | -- | -- |
| 1. `option` | 組み込む人が明示した設定 | `context.policy` の明示値 |
| 2. `locale` | BCP 47 のタグの拡張 | `-u-fw-`（週の始まり）・`-u-ca-`（暦） |
| 3. `cldr` | タグの言語・地域の既定 | `Intl.Locale.getWeekInfo()` の週の始まり・週末 |
| 4. `pack` | ロケールの束 | `LocalePack.weekReckoning` |
| 5. `default` | hizuke の既定 | `data/policies.yaml` の `policies[].default` |

`today` の `-u-tz-` は、Node 26.15.1 の `Intl.Locale` が短いタイムゾーン ID から IANA 名への
対応を公開していないため、値を照合できない。CLDR の表を写さず（C-07）、
未決として既定に落とす（別の地域の値に倒さない）。
解決と不変性のテストは [`tests/policy/policy-resolution.test.ts`](../../tests/policy/policy-resolution.test.ts)。

`invariant` は `Policy` の型に出さない。解決した policy の値を結果に添える（`resolvedPolicy`）。
policy を足すときは `data/policies.yaml` から足す。

## decision モデルの差し込み口

`DateResolver` と `RefineSuggestion` の型は [`packages/hizuke/src/types.ts`](src/types.ts) にある。
守ることは次のとおり。

| # | 不変条件 | 理由 |
| -- | -- | -- |
| 1 | `status: "decided"` の入力は送らない | 規則が決めたものを覆さない。回送を減らす |
| 2 | モデルの答えは `kind: "model"` の候補として足すだけ。`selected` は変えない | Enter で黙って入らないという中心の性質を保つ（I-5） |
| 3 | 暦の計算は層 0〜1 が持つ。`parts` は層 1 が組み立て、policy で解決する | 日付をモデルに比べさせず、部品を Choice で読ませる |
| 4 | 検証で落とす: 候補の外（`pick`）、存在しない日、入力の曜日と食い違う日、年の範囲の外 | 答えの型は壊れないが中身は誤りうる |
| 5 | 失敗・タイムアウト・拒否は元の suggestion を返す。投げるのは abort だけ | モデルの失敗で入力欄が壊れない |
| 6 | 答えたモデルの ID（バージョンつき）を `source.model` に残す | モデルは非決定的で、別名の先が変わる |
| 7 | core はネットワークを持たない。resolver は利用者が渡す | 依存なし・入力を外へ出すのは利用者の判断（I-6） |
| 8 | 既定で `ambiguous` は送らない（policy `resolver-reasons`） | decision モデルは意見が割れる問題でも 1 つに確率を寄せる |

### systemone への当て方（`@hizuke/resolver-systemone`）

| 返す形 | 質問 |
| -- | -- |
| `pick` | `choice` 1 問。`criteria` は候補の iso ＋ `none`（どれでもない） |
| `parts` | `choice` を並べる。月（1〜12 ＋ `none`）・日（1〜31 ＋ `none`）・曜日（7 ＋ `none`） |
| `abstain` | `none` が選ばれた・確率がしきい値より低い・`refusal` |

| 項目 | 内容 |
| -- | -- |
| エンドポイント | `POST https://opencode.ai/inference/go/systemone/v1/systemone`、`POST https://api.typesafe.ai/v1/systemone` |
| 本文 | `{ model, state, questions: { <名前>: { type, instructions, criteria } } }`。入力は `state` に入れ、`instructions` に混ぜない |
| 答え | `{ answers: { <名前>: { type: "choice", choice, confidence, probabilities } }, model, usage }` |
| 同じ形の API | OpenAI Decisions API（predicate / choice / score）、Google Gemini Decisions API。アダプターを差し替えるだけ |
| 既定のしきい値 | 保守的に置き、利用者が自分のデータで決める |

出典は [`data/references.yaml`](../../data/references.yaml) の `typesafe-jaggedness`・`typesafe-date-cookbook`・
`decision-model-apis`・`decision-calibration-2026`・`jev-refusal-2026`。

## 実装で分かったこと・未決の解釈

層 1 の読み取り（`packages/hizuke/src`）と日本語の束（`packages/locale-ja/src`）を置き、
契約スイート（`tests/core/contract.test.ts`）・受け入れ例（`tests/core/reading.test.ts`）・
日本語の性質テスト（`tests/locale-ja/properties.test.ts`）・ロケール非依存のテスト
（`tests/core/independence.test.ts`）・P4 の受け入れテスト（`tests/acceptance/`）・
bench 371 件（`pnpm bench`。main 35・extra 12・draft 324）を通した。
仕様と実装の食い違い・未決の解釈・追加が必要な決定とテストは次のとおり。

| 種類 | 内容 |
| -- | -- |
| 意図した差 | bench の期待列の `今週中`・`来年1月`・`3営業日後` は目標値（AMBIGUOUS）。D-128 が open なので実装は読まない（候補なし） |
| 解釈を決めた | `再来週` は D-127 の「読みの順は next-week に従う」に従い、来週と同じ 2 読み（翌週の初日 +14 日、今日 +14 日）を並べる。bench 21 と一致 |
| 解釈を決めた | `来月31日` のように明示した月の日が存在しないときは `month-overflow` を適用せず `nonexistent` にする。`month-overflow` は差分の月計算だけに使う |
| 解釈を決めた | fuzzy の近い候補は、ひらがな読みの編集距離で最も近い語だけを返し、数字を含む差分は数字を変えずに単位・向きを写す（`あすた→明日`・`Nにちご→N日後`・`来月→来月末`）。規則は `packages/locale-ja/src/fuzzy.ts`、検証は `tests/locale-ja/fuzzy.test.ts` と `properties.test.ts`（D-031・D-032） |
| 解釈を決めた | ラベルは、固定語と近い候補では語彙表の代表形（`あした→明日`・`金曜→金曜日`）、規則で読む形では正規化した入力と読みの数字を使う。数字だけの候補・決まった候補・寄せた印の文言はロケールの束が返し、core に日本語の文言を置かない |
| 未決の解釈 | `calendar: "locale"` の非グレゴリオ暦は暦プラグイン（D-092）が未実装のため `locale` のまま返す |
| 決めたこと | D-119 に従い、実装は draft では npm に出さずリポジトリに置く。層 1 の読み取りを B1 の実装として残す |
| 追加が必要なテスト | 月の日の存在しない日（`来月31日`）の扱い、暦プラグインの解決 |

## 後で決めること

| 項目 | いつ・どう決めるか |
| -- | -- |
| 公開 API の名前 | 実装時に決めた（D-109 → D-132） |
| AI 向けの同梱 | alpha の後に入れる（D-110） |
