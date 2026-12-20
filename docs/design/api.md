# API の設計（案）

**結論:** 世界共通の層（暦・中間表現・方針）の上に、ロケールの束（語・正規化）を差し込む。地域・業務で答えが変わる点は policy として人が決め、製品の主張は invariant として設定にしない。decision モデルは候補を 1 行足すだけで、選択中にはしない。出すのは読み取りのロジックだけで、入力欄の部品は作らず、既存の combobox につなぐ例を `examples/` に置く（D-120）。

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
| 3. 入力欄とのつなぎ | 既存の combobox の設定の指針（開く契機、IME、ホストへのキー）。部品は出さない（D-120） | 共通 | WAI-ARIA APG（既存の部品が持つ） |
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
| `hizuke` | 層 0〜1。中間表現・解決・検証・policy | なし（ISO の暦の計算は自前、今日と暦の表示は Intl。Temporal は使わない。D-118） | 案 |
| `@hizuke/locale-ja` | 層 2。日本語の語・正規化（全角・漢数字・助詞）・ひらがなの読みでの比べ方 | `hizuke` | 案 |
| `examples/react-aria-combobox` | 層 3。React Aria の ComboBox につなぐ例（npm には出さない） | `hizuke`・react-aria-components | 案 |
| `examples/shadcn-baseui-command` | 層 3。shadcn（Base UI）の Command・Combobox につなぐ例（npm には出さない） | `hizuke`・@base-ui/react | 案 |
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

## 入力欄とのつなぎ（examples と指針）

部品は作らない（D-120）。core の結果を既存の combobox に渡し、入力欄の振る舞いの決定（`scope: ui`）は、その設定の指針として examples と文書で示す。

| core が渡すもの | combobox の側でどう使うか |
| -- | -- |
| `candidates` | 候補のリスト。各候補の `label` に、読んだ日付を曜日つきで出す |
| `selected`（決まらないときは -1） | -1 なら、どの候補も選択中にしない（I-2）。既存の部品の「最初の候補を自動で選ぶ」設定は切る |
| `status` | `nonexistent`・`unreadable` のときの文を出し分ける |

| 指針 | 中身 | 決定 |
| -- | -- | -- |
| 開く・閉じるキー | Alt+↓ で開き、Esc・Alt+↑ で閉じる。表のセルは打ち始め・space でも開く | D-108 |
| 場面で変わる設定 | 開く契機・確定した Enter を外へ渡すか・選択中なしの Enter。場面から値を選ぶ表を文書に置く（`data/policies.yaml` の choices） | D-096・D-120 |
| IME | 変換中（`isComposing` か `keyCode === 229`）の Enter・Tab・Esc・↑↓ は、確定にもホストにも使わない。既存の部品が守るかを examples で確かめる | — |
| 離脱 | 一意に読めるときだけ入れる | D-098・D-053 |
| エージェント | role と名前は既存の部品が持つ。候補には日付を文字で出す | D-112 |
| 値の型 | `YYYY-MM-DD` の文字列。Temporal のオブジェクトは出さない | D-115 |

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
| 依存 | 持たない。core では Temporal を使わない（D-118） |

## 後で決めること

決める時機は決めてある。

| 項目 | いつ・どう決めるか |
| -- | -- |
| API の名前 | 実装するときに決める（D-109）。長くても明示的な名前にし、隣の標準・ライブラリと同じ語彙を使う |
| AI 向けの同梱 | 同梱する。最初の版ではせず、alpha の後に入れる（D-110） |
