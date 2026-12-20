# API の設計（案）

**結論:** 世界共通の層（暦・中間表現・方針）の上に、ロケールの束（語・正規化）を差し込む。地域・業務で答えが変わる点は policy として人が決め、製品の主張は invariant として設定にしない。decision モデルは候補を 1 行足すだけで、選択中にはしない。

| 状態 | 案（pre-alpha）。実装は無い。「参照実装の関数」は参照実装（非公開）の API |
| -- | -- |
| 根拠 | [`docs/research/`](../research/)、[`docs/research/standards.md`](../research/standards.md) |
| 人が決める点・決めさせない点 | [`data/policies.yaml`](../../data/policies.yaml) |

## 層

| 層 | 持つもの | 世界共通か | 標準 |
| -- | -- | -- | -- |
| 0. 値と暦 | 日付の値、暦の計算、週・週末、暦の体系、今日 | 共通 | ISO 8601・RFC 9557、Temporal、CLDR（`Intl.Locale`）、BCP 47 の `-u-fw-` `-u-ca-` `-u-tz-` |
| 1. 中間表現と方針 | 相対表現の意味（下）。読みの数と順、選ぶか、寄せるか | 共通。invariant はここで守る | TIMEX3 の正規化の考え方 |
| 2. ロケールの束 | 語から中間表現への写し、正規化、近い候補の比べ方、ラベルの文言 | ロケールごと | CLDR の相対表現（`Intl.RelativeTimeFormat`）を土台に足りない語を足す |
| 3. 入力欄 | 開く契機、IME、ホストへのキー、ARIA | 共通 | WAI-ARIA APG |
| 4. decision モデル | 中間表現の読みのうちどれか、を答えさせる | 共通 | — |

### 中間表現

| 演算 | 例（ja） | 例（en） |
| -- | -- | -- |
| `{ op: "date", y, m, d }` | `2026年12月25日` | `December 25, 2026` |
| `{ op: "monthDay", m, d }` | `1/12` | `Jan 12` |
| `{ op: "dayOfMonth", d }` | `12日` | `the 12th` |
| `{ op: "offset", n, unit, anchor: "base" \| "today" }` | `4日遅れ` `3日後` | `4 days later` `in 3 days` |
| `{ op: "weekday", weekday, which: "coming" \| "this-week" \| "next-week" }` | `金曜` `来週の金曜` | `Friday` `Friday next week` |
| `{ op: "startOfWeek", weeks }` | `来週`（読みの 1 つ） | `next week`（読みの 1 つ） |
| `{ op: "endOfMonth", months }` | `月末` `来月末` | `end of month` |
| `{ op: "weekend", which }` | `週末` | `this weekend` |

ロケールの束は、入力を**中間表現の読みの並び**に写すだけにする。読みが複数なら曖昧（I-2）。日付への解決・検証（I-1）・寄せた印（I-4）は層 1 が持つ。英語の `next Friday` も日本語の `次の金曜` と同じ 2 つの読みになる。

### 人が決める点の決め方

| 順 | 出どころ | 例 |
| -- | -- | -- |
| 1 | 組み込む人の明示の設定 | `{ weekStart: "iso" }` |
| 2 | BCP 47 のタグの拡張 | `ja-JP-u-fw-mon`（月曜始まり）・`ja-JP-u-ca-japanese`（和暦） |
| 3 | CLDR の言語・地域の既定 | `ja-JP` の firstDay は日曜、weekend は土日 |
| 4 | hizuke の既定 | `data/policies.yaml` の `default` |

```ts
type Policy = {
  weekStart?: "locale" | "iso" | Weekday
  weekend?: "locale" | Weekday[]
  calendar?: "gregory" | "locale"
  today?: "device" | { timeZone: string } | { date: string }
  monthOverflow?: "clamp" | "reject"
  yearOmitted?: { order: "next-first" | "this-year-first"; select: "first" | "none" }
  bareNumber?: ("day-of-month" | "day-offset")[]
  // ほかは data/policies.yaml の policies と 1 対 1
}

createReader({ locale: "ja-JP-u-fw-mon", pack: ja, policy: { yearOmitted: { order: "next-first", select: "first" } } })
```

| 規則 | 理由 |
| -- | -- |
| policy の項目は `data/policies.yaml` と 1 対 1。足すときは YAML から足す | 人が決める点の一覧を 1 か所に保つ |
| invariant は `Policy` の型に出さない | 設定で外せると主張を保証できない |
| 解決した policy の値を結果に添える（`resolvedPolicy`） | どの値で読んだかを、人があとから確かめられる |

## パッケージ

| パッケージ | 中身 | 依存 | 状態 |
| -- | -- | -- | -- |
| `hizuke` | 層 0〜1。中間表現・解決・検証・policy | なし（Temporal と Intl を使う。古い環境は polyfill） | 案 |
| `@hizuke/locale-ja` | 層 2。日本語の語・正規化（全角・漢数字・助詞）・ひらがなの読みでの比べ方 | `hizuke` | 案 |
| `@hizuke/react` | 層 3。headless の hook（純粋な reducer ＋ prop getters） | React | 案 |
| `@hizuke/resolver-*` | 層 4。decision モデルのアダプター（任意） | `fetch` | 案 |

## core

### 参照実装の関数

| 関数 | 返すもの |
| -- | -- |
| `suggestDates(input, { base?, today? })` | `{ candidates, selected }` |
| `defaultDates({ today? })` | 決まった候補（選択中なし） |
| `normalizeDateText(input)` | 読む前に揃えた文字列 |
| `describeDate(iso, today?)` / `describeDistance(iso, today?)` | `12/18（金）` / `明日` |

### 公開前に固める型

```ts
type DateCandidateKind = "exact" | "fuzzy" | "model"   // "model" は 1.0 の前に union へ入れておく（足すと exhaustive な switch が壊れるため）

interface DateCandidate {
  iso: string            // YYYY-MM-DD
  kind: DateCandidateKind
  label: string          // 何と読んだか
  note?: string          // 月末に寄せた など
  source?: { model: string; confidence?: number }  // kind === "model" のときだけ
}

interface DateSuggestion {
  candidates: DateCandidate[]
  selected: number       // 決まらないときは -1
  status: "decided" | "ambiguous" | "unreadable" | "nonexistent" | "empty"   // 新しく足す
}
```

| `status` | 条件 | 今の `selected` |
| -- | -- | -- |
| `decided` | 読みが 1 つ | 0 |
| `ambiguous` | 読みが割れる（`12`・`来週`） | -1 |
| `unreadable` | どの規則でも読めない（近い候補はあってもよい） | -1 |
| `nonexistent` | 形は読めたが存在しない日（`2月30日`） | -1 |
| `empty` | 空の入力 | -1 |

理由: `selected: -1` 1 つでは、decision モデルへ回すか、どのエラー文を出すかを決められない（`data/review.yaml` の `G-14`）。

## @hizuke/react（headless）

| 決めること | 案 | 根拠 |
| -- | -- | -- |
| 形 | 純粋な reducer `(state, event) → { state, effects }` の上に `useDateSuggest()` が prop getters を返す | Zag（machine ＋ connect）・React Aria（stately ＋ aria）の二層。今の部品の 4 つの ref の二重管理を reducer に畳める |
| prop getters | `getInputProps` `getListboxProps` `getOptionProps(row)` `getCalendarTriggerProps` | Downshift の語彙 |
| 振る舞いの軸 | 4 つ。開く契機（`focus` / `input` / `manual`）・確定した Enter を外へ渡すか・選択中なしの Enter（外へ渡す / 留まる）・1 打で選ぶキー。キーの集合と離脱は軸にしない（D-096〜D-098） | ファクトベースモデリングで、表のセルとフォームの欄を含む 6 つの場面から出した |
| 場面の違い | 場面の組み合わせの関数は出さない。場面で値が変わる 3 つの軸は既定を持たず必須にする: `useDateInput({ menuTrigger: "input", passEnterAfterCommit: true, unresolvedEnter: "pass", onCommit })`（名前は未決）。場面から値を選ぶ表を文書と skill に置く（D-103） | UI SDK は preset を部品を作る層にだけ置く。必須なら書き漏らしを型が捕まえ、API は場面で増えない |
| ホストへキーを渡す | `effects` に `{ type: "propagate" }` を返す。adapter は `stopPropagation` しない | どのライブラリにも無い。表の高速入力を守る契約を型にする |
| 状態の差し替え | 公開 API には出さない。出来事を外の関数に決めさせる形は、プラグインの拡張点としてだけ扱う（D-094） | 出来事の数だけ公開の契約が変わる |
| カレンダー | 描かない。`view: "calendar"` を状態に持ち、描くのは利用者 | react-day-picker 以外も使えるように |
| IME | `isComposing \|\| keyCode === 229` を Enter のゲートの下に置く。変換中は Enter・Tab・Esc・↑↓ のどれもホストへ渡さない | WebKit bug 311717、Chrome の IME ガイド |
| ARIA | `role=combobox` `aria-autocomplete=list` `aria-activedescendant`。カレンダー表示中は `aria-haspopup=dialog` にし `aria-controls` を外す。名前・形式のヒント・エラー文の id を受ける | APG |
| 値の型 | `YYYY-MM-DD` の文字列。Temporal のオブジェクトは出さない（D-115） | Temporal は Baseline 2026（newly available）で、Node 24 LTS には無い |

## decision モデルの差し込み口

### 型

```ts
interface DateResolver {
  resolve(
    req: {
      input: string
      today: string          // YYYY-MM-DD
      base: string           // YYYY-MM-DD
      reason: "unreadable" | "ambiguous"
      candidates: DateCandidate[]   // 規則が出した閉じた候補の集合（近い候補を含む）
      readings: Reading[]           // 候補の元の中間表現。モデルには言語によらない形で選ばせる
      locale: string                // BCP 47
    },
    signal: AbortSignal,
  ): Promise<
    | { kind: "pick"; iso: string; confidence?: number; model: string }     // 候補から選ぶ
    | { kind: "parts"; y?: number; m?: number; d?: number; weekday?: number; model: string }  // 部品だけ読む
    | { kind: "abstain" }
  >
}

function refineSuggestion(
  suggestion: DateSuggestion,
  input: string,
  context: DateSuggestContext,
  resolver: DateResolver,
  options: { timeoutMs: number; signal?: AbortSignal; reasons?: ("unreadable" | "ambiguous")[] },  // reasons の既定は ["unreadable"]
): Promise<DateSuggestion>
```

### 守ること

| # | 不変条件 | 理由 |
| -- | -- | -- |
| 1 | `status: "decided"` の入力は送らない | 規則が決めたものを覆さない。回送を減らす（MESSY DATETIMES のカスケードは回送 24.1%） |
| 2 | モデルの答えは `kind: "model"` の候補として足すだけ。**`selected` は変えない** | Enter で黙って入らない、という中心の性質を保つ |
| 3 | 暦の計算は層 0〜1 が持つ。`parts` は層 1 が組み立て、policy（週の始まり・暦）で解決する | TypeSafe の方針「日付はモデルに比べさせず、部品を Choice で読ませ、暦はコードで」 |
| 4 | 検証で落とす: 候補の外（`pick`）、存在しない日、入力の曜日と食い違う日、年の範囲の外 | 答えの型は壊れないが、中身は誤りうる |
| 5 | 失敗・タイムアウト・拒否（refusal）は元の `suggestion` を返す。投げるのは abort だけ | モデルの失敗で入力欄が壊れない |
| 6 | 答えたモデルの ID（バージョンつき）を `source.model` に残す | decision モデルは seed・temperature が無く、別名（`jev-latest`）の先が変わる |
| 7 | core はネットワークを持たない。resolver は利用者が渡す | 依存なし・入力を外へ出すのは利用者の判断 |
| 8 | 既定で `ambiguous` は送らない | decision モデルは意見が割れる問題でも 1 つに確率を寄せる（arXiv:2610.29217） |

### systemone への当て方（`@hizuke/resolver-systemone`）

| 返す形 | 質問 |
| -- | -- |
| `pick` | `choice` 1 問。`criteria` は候補の iso ＋ `none`（どれでもない） |
| `parts` | `choice` を並べる。月（1〜12 ＋ `none`）・日（1〜31 ＋ `none`）・曜日（7 ＋ `none`） |
| `abstain` | `none` が選ばれた・確率がしきい値より低い・`refusal` |

| 項目 | 内容 |
| -- | -- |
| エンドポイント | `POST https://opencode.ai/inference/go/systemone/v1/systemone`（OpenCode Go）、`POST https://api.typesafe.ai/v1/systemone`（TypeSafe） |
| 本文 | `{ model, state, questions: { <名前>: { type, instructions, criteria } } }`。入力は `state` に入れ、`instructions` に混ぜない |
| 答え | `{ answers: { <名前>: { type: "choice", choice, confidence, probabilities } }, model, usage }` |
| 同じ形の API | OpenAI Decisions API（predicate / choice / score）、Google Gemini Decisions API。アダプターを差し替えるだけ |
| 既定のしきい値 | 保守的に置き、利用者が自分のデータで決める |

## 決めた配布の形

| 項目 | 決めたこと |
| -- | -- |
| 配布 | ESM だけ（D-114） |
| ビルド | tsdown、版を固定（D-116） |
| JSR | 出さない。npm だけ（D-117） |

## まだ決めていないこと

| 項目 | 選択肢 |
| -- | -- |
| Temporal が無い環境 | core に持ち込まない（ISO の計算は自前・今日と暦の表示は Intl）/ temporal-polyfill を必須の peer にして関数版を使う（FullCalendar v7 の形）/ temporal-polyfill に依存する（ネイティブがあればそちら） |
| 軸と API の名前 | 実装するときに決める（D-109）。候補は `menuTrigger`（React Aria の語彙）など。長くても明示的な名前にする |
| AI 向けの同梱 | 同梱する。最初の版ではせず、alpha の後に入れる（D-110） |
