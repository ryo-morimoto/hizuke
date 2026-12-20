# 入力欄とのつなぎ（examples）

> **pre-alpha.** hizuke は読み取りのロジックだけを配り、入力欄の部品は作らない（D-120）。
> この文書は、既存の combobox に `hizuke` をつなぐときの設定の指針。各 example の実装メモは
> それぞれの example の README に短く置く。

正本は [`data/decisions.yaml`](../data/decisions.yaml)、人が決める点の表は
[`data/policies.yaml`](../data/policies.yaml) の `choices`、公開する読み取りの型は
[`packages/hizuke/src/types.ts`](../packages/hizuke/src/types.ts) と
[`packages/hizuke/README.md`](../packages/hizuke/README.md) にある。
ここでは決定の値を写さず、ID と正本の場所で指す。

## 入力欄とホストのキー: ファクトベースモデリング

場面で値が変わる 3 つの軸は、それぞれ別の「ホストの事実」1 つで決まる。
3 つの事実は互いに独立で、5 つの場面は 3 通りの組み合わせにしかならない
（フォームの欄とダイアログの中、コマンドパレットと絞り込みのバーが同じ）。
場面の数だけ関数を足すと、同じ組み合わせに別の名前が増える。
軸をホストの事実を問う形にすれば、組み込む人は自分のホストについて答えるだけで値が決まる。

例の場面と値は、参照実装と各場面の一般的な振る舞いから書いた例（実測ではない）。

### 手順 1: 例のデータつきの事実

| 場面 | 外の Enter がすること（閉じているとき） | 欄の値を外の Enter が使うか | 欄を確定したら、続けて外の Enter をしてよいか | キーで移動して欄を通り過ぎることが多いか |
| -- | -- | -- | -- | -- |
| 表のセル | 下の行へ移る | 使わない | してよい（次の行へ進む） | 多い（矢印でセルを渡る） |
| フォームの欄 | フォームを送信する | 使う | しない（ほかの欄が残る） | 少ない |
| ダイアログの中 | 送信する | 使う | しない | 少ない |
| コマンドパレット | 実行する | 使う | してよい（日付が最後の入力） | 少ない |
| 絞り込みのバー | 絞り込みを適用する | 使う | してよい | 少ない |
| 指で操作する端末 | （キーが無い） | — | — | — |

### 手順 2: 事実の型

| # | 事実の型（ホストの事実） | 決まる軸 |
| -- | -- | -- |
| H1 | 〈ホスト〉の Enter は、欄の値を使う | 選択中なしの Enter（A4） |
| H2 | 〈ホスト〉では、欄の確定のあと続けて外の Enter をしてよい | 確定した Enter を外へ渡すか（A3） |
| H3 | 〈ホスト〉では、キーで移動して欄を通り過ぎることが多い | 開く契機（A1） |
| — | 1 打で選ぶキー（A8） | どの場面でも同じ。ホストの事実に依らない |

4 つの軸の名前と決定は D-096、場面ごとに選んだ値の正本は
[`data/policies.yaml`](../data/policies.yaml) の `open-trigger`・`pass-enter-after-commit`・
`unresolved-enter`・`pick-shortcut` の `choices`。この文書では値を写さない。

### 手順 3: 制約

| 制約 | 内容 | 設計への写し |
| -- | -- | -- |
| 必須・一意 | キーのあるホストは、H1〜H3 のそれぞれにちょうど 1 つの答えを持つ | 3 つの軸は必須にし、既定を持たない |
| 独立 | H1〜H3 は互いに決め合わない。表のセル・フォームの欄・コマンドパレットは別の組み合わせになる | 1 つの事実にまとめると、コマンドパレットが表せない |
| 多対一 | 5 つの場面が 3 通りの組み合わせになる | 場面ごとの関数は、同じ組み合わせに別の名前を増やす |
| 固定 | 変換中は IME がキーを使う。欄が使わないキーは外へ渡す | 軸にしない（不変条件・D-097） |

### 手順 4: 分かったこと

1. 組み込む人が知っているのは、自分のホストの事実（H1〜H3）。欄の振る舞いの名前は、
   知らなくても答えられる問いに言い換えられる。
2. 軸の名前と値を H1〜H3 の問いの形にすれば、値の意味の取り違え（E2）は
   「自分のホストについての答え違い」になる。組み込む人が一番よく知っていることなので、
   起きにくい（推測）。
3. 場面の関数は、場面の名前から H1〜H3 の答えを引く表を API にしたもの。
   表は文書と skill に置けば足り、API を増やさなくてよい。

## 入力欄とのつなぎ

部品は作らない（D-120）。core の結果を既存の combobox に渡し、入力欄の振る舞いの決定
（`scope: ui`）は、その設定の指針として examples と文書で示す。

| core が渡すもの | combobox の側でどう使うか |
| -- | -- |
| `candidates` | 候補のリスト。各候補の `label` に、読んだ日付を曜日つきで出す |
| `selected`（決まらないときは -1） | -1 なら、どの候補も選択中にしない（I-2）。既存の部品の「最初の候補を自動で選ぶ」設定は切る |
| `status` | `nonexistent`・`unreadable` のときの文を出し分ける |

### キー

決定の値の正本は [`data/decisions.yaml`](../data/decisions.yaml)。操作ごとの決定は次のとおり。

| 操作 | 決定 |
| -- | -- |
| 候補リストを開く・閉じる | D-108（表のセルは D-012 も） |
| 閉じている間のキーをホストへ渡す | D-097 |
| 候補リストの ↑↓ | D-061 |
| 1 打で候補を選ぶ | D-063〜D-065 |
| 選択中の候補が無いときの Enter | D-051・D-052、policy `unresolved-enter` |
| 候補を確定した Enter を外へ渡すか | policy `pass-enter-after-commit`・D-096 |
| 変換中（IME）のキー | D-060 |
| 離脱（フォーカスが外れたとき） | D-053・D-098 |
| カレンダーのキー・フォーカス | D-081・D-082・D-083 |
| 候補の開閉キーの慣習を調べた根拠 | `data/references.yaml` の `apg-combobox`・`apg-datepicker-dialog`・`excel-keyboard-shortcuts` ほか |

候補を開く・閉じるキーの慣習（Excel・Google スプレッドシート・APG combobox/grid・ネイティブ select・
AG Grid・MUI X・Handsontable・Airtable）の比較は、決定の根拠として D-108 の `rationale` に残している。
Alt+↑↓ を行の移動に使う Airtable 型の表では、日付の欄にフォーカスがある間は行を動かせない（D-108 の `note`）。

### IME

変換中（`isComposing` か `keyCode === 229`）の Enter・Tab・Esc・↑↓ は、確定にもホストにも使わない。
既存の部品が守るかを examples で確かめる。`keyCode === 229` の判定は Enter のゲートの下に置く
（Android の仮想キーボードを巻き込まない。`data/review.yaml` の G-13）。
Safari の確定 Enter の順序の修正は差し戻されたため、`isComposing || keyCode === 229` の併用を保つ（G-15）。
根拠は `data/references.yaml` の `chrome-ime-guide`・`webkit-311717`。

### 既存の部品が満たしていない要件

| 要件 | 内容 | 出典 |
| -- | -- | -- |
| IME の変換中のキー | Enter と Tab しか止めず、Esc と ↑↓ がホストへ漏れる | `data/review.yaml` の G-10 |
| `keyCode === 229` | 全キーに効く。Enter のゲートの下に置く | G-13・`chrome-ime-guide` |
| `aria-controls` | カレンダー表示中も、描かれていない listbox を指す | G-11・`apg-combobox` |
| `aria-haspopup` | popup が dialog（カレンダー）になるのに宣言していない | G-11・`apg-combobox` |
| 名前 | `aria-label` / `aria-labelledby` を受ける口が無い | G-12・`apg-combobox` |
| 形式のヒント | `aria-describedby` で結んでいない | G-12・`apg-datepicker-dialog` |
| エラー文 | live region が無い | G-12 |
| Alt+↑↓ | APG の任意キーを行の入れ替えに使う。意図した逸脱として文書に書く | D-108・`apg-combobox` |

参照実装は、元のアプリの `DateSuggestInput.tsx`（shadcn の Popover・Calendar に依存）。
このリポジトリには入れていない。

### エージェント

browser use と computer use には専用の口を作らず、人と同じ画面で使えるようにする（D-112）。
欄と候補は role と名前を持ち、候補には読み取った日付を文字で見せ、キーボードだけで
開く・選ぶ・確定するまでできる。状態を色や位置だけで表さず、候補が出ても欄が動かない配置にする。

WebMCP には hizuke が自分で tool を登録しない（D-113）。アプリが登録する tool の定義を渡す。
入力は ISO 8601 の日付か欄に打つのと同じ文字にし、読みが 1 つに決まらないときは候補を返して選ばない（I-2）。
根拠は `data/references.yaml` の `webmcp-spec`・`playwright-mcp`・`claude-browser-use`・
`claude-computer-use`・`webdev-ai-agent-site-ux`。

### 値の型

公開する値は `YYYY-MM-DD` の文字列。Temporal のオブジェクトは出さない（D-115）。
