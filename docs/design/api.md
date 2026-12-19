# API の設計（案）

**結論:** パッケージを 3 つに分ける。decision モデルは「規則で読めなかったときに候補を 1 行足す」だけで、選択中にはしない。公開の型と、Enter で黙って入らない性質は変わらない。

| 状態 | 案（pre-alpha）。実装は無い。「今ある関数」は参照実装（非公開）の API |
| -- | -- |
| 根拠 | [`docs/research/`](../research/) |

## パッケージ

| パッケージ | 中身 | 依存 | 状態 |
| -- | -- | -- | -- |
| `hizuke` | 読み方。同期の純関数 | なし | 案 |
| `@hizuke/react` | headless の hook（純粋な reducer ＋ prop getters） | React | 案 |
| `@hizuke/resolver-*` | decision モデルのアダプター（任意） | `fetch` | 案 |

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
| 開く契機 | `menuTrigger: "focus" \| "input" \| "manual"`。即時モード = `focus`、起動モード = `input`（space は `manual` で開く） | React Aria の語彙 |
| ホストへキーを渡す | `effects` に `{ type: "propagate" }` を返す。adapter は `stopPropagation` しない | どのライブラリにも無い。表の高速入力を守る契約を型にする |
| 状態の差し替え | `stateReducer`（Downshift 型） | 利用者が Enter の動きを変えられる |
| カレンダー | 描かない。`view: "calendar"` を状態に持ち、描くのは利用者 | react-day-picker 以外も使えるように |
| IME | `isComposing \|\| keyCode === 229` を Enter のゲートの下に置く。変換中は Enter・Tab・Esc・↑↓ のどれもホストへ渡さない | WebKit bug 311717、Chrome の IME ガイド |
| ARIA | `role=combobox` `aria-autocomplete=list` `aria-activedescendant`。カレンダー表示中は `aria-haspopup=dialog` にし `aria-controls` を外す。名前・形式のヒント・エラー文の id を受ける | APG |
| 値の型 | `YYYY-MM-DD` の文字列 | Temporal は Baseline 2026（newly available）。古い環境で polyfill が要る |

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
| 3 | 暦の計算は core が持つ。`parts` は core が組み立てる | TypeSafe の方針「日付はモデルに比べさせず、部品を Choice で読ませ、暦はコードで」 |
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

## まだ決めていないこと

| 項目 | 選択肢 |
| -- | -- |
| ビルド | tsdown（0.x）/ tsup（保守停止）/ tsc だけ |
| 配布 | ESM only（Node 22.12 以降は `require(esm)` が使える）/ dual |
| JSR | core だけ併用 / しない |
| Temporal | 値の型に使う / 文字列のまま |
