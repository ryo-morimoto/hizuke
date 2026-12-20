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

### 手順 2: 事実の型と 4 軸の設定表

| # | 事実の型（ホストの事実） | 決まる軸 |
| -- | -- | -- |
| H1 | 〈ホスト〉の Enter は、欄の値を使う | 選択中なしの Enter |
| H2 | 〈ホスト〉では、欄の確定のあと続けて外の Enter をしてよい | 確定した Enter を外へ渡すか |
| H3 | 〈ホスト〉では、キーで移動して欄を通り過ぎることが多い | 開く契機 |
| — | 1 打で選ぶキー | どの場面でも同じ。ホストの事実に依らない |

4 軸の名前と決定は D-096。値の正本は [`data/policies.yaml`](../data/policies.yaml) の `choices` で、
この文書では値を写さない。組み込む人は H1〜H3 に答え、対応する軸の policy から正本の値を引く。

| 軸 | 決めるホストの事実 | 正本（policy） | 関連する決定 |
| -- | -- | -- | -- |
| 開く契機 | H3 | `open-trigger` | D-012・D-096・D-108 |
| 確定した Enter を外へ渡すか | H2 | `pass-enter-after-commit` | D-096 |
| 選択中なしの Enter | H1 | `unresolved-enter` | D-051・D-052・D-096 |
| 1 打で選ぶキー | ホストの事実に依らない | `pick-shortcut` | D-063〜D-065・D-096 |

表のセルとフォームの欄の答えは、`data/policies.yaml` の各 policy の `choices` にある。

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
| 開いている間の Esc（打つ前に戻して閉じる） | D-129 |
| 欄が使わないキーをホストへ渡す（閉じている間・開いている間） | D-097、policy `host-keys` |
| 候補リストの ↑↓ | D-061 |
| 1 打で候補を選ぶ | D-063〜D-065 |
| 候補を確定したときのフォーカス（表のセルは下の行） | D-050・D-054 |
| 選択中の候補が無いときの Enter | D-051・D-052、policy `unresolved-enter` |
| 候補を確定した Enter を外へ渡すか | policy `pass-enter-after-commit`・D-096 |
| 変換中（IME）のキー | D-060（下の「IME」） |
| 離脱（フォーカスが外れたとき） | D-053・D-098 |
| カレンダーのキー・フォーカス | D-081〜D-083（下の「カレンダー」） |
| 候補の開閉キーの慣習を調べた根拠 | `data/references.yaml` の `apg-combobox`・`apg-datepicker-dialog`・`excel-keyboard-shortcuts` ほか |

候補を開く・閉じるキーの慣習（Excel・Google スプレッドシート・APG combobox/grid・ネイティブ select・
AG Grid・MUI X・Handsontable・Airtable）の比較は、決定の根拠として D-108 の `rationale` に残している。
Alt+↑↓ を行の移動に使う Airtable 型の表では、日付の欄にフォーカスがある間は行を動かせない（D-108 の `note`）。
Alt+↑↓ を候補の開閉に使うのは、APG の任意キーからの意図した逸脱として文書に書く（D-108・`apg-combobox`）。

### IME

変換中（`isComposing` か `keyCode === 229`）の Enter・Tab・Esc・↑↓ は、確定にもホストにも使わない（D-060）。
既存の部品が守るかを examples で確かめる（`data/review.yaml` の G-10）。
`keyCode === 229` の判定は Enter のゲートの下に置き、Enter・Tab・Esc・↑↓ に限る。
space など文字・空白の入力に付く 229 を巻き込まない（G-13・`chrome-ime-guide`）。
Safari の確定 Enter の順序の修正は差し戻されたため、`isComposing || keyCode === 229` の併用を保つ（G-15）。
根拠は `data/references.yaml` の `chrome-ime-guide`・`webkit-311717`。

### ARIA

欄と候補の role と名前は既存の部品に任せ、足りないものを次で補う（D-112・D-134・D-135、
`data/review.yaml` の G-11・G-12）。参照は `data/references.yaml` の `apg-combobox`・
`apg-datepicker-dialog`。

| 要件 | 指針 | 根拠 |
| -- | -- | -- |
| 名前 | ホストが `aria-label` か `aria-labelledby` で欄に名前を付ける | G-12・D-112・`apg-combobox` |
| 形式のヒント | 形式の案内を `aria-describedby` で結ぶ | G-12・`apg-datepicker-dialog` |
| エラー通知 | エラー文と案内を live region で通知する | G-12 |
| 候補リストの開閉 | 部品が持つ `aria-expanded`・`aria-controls` を使う | `apg-combobox` |
| カレンダー表示中 | popup が dialog になる間だけ `aria-haspopup="dialog"` と dialog の id の `aria-controls` に差し替え、閉じたら戻す。描かれていない listbox を指さない | G-11・D-134・D-135 |
| 選択中の候補 | 開いている間は active descendant で選択中の候補を指し、選択中なしでは指さない（I-2） | D-134・D-135 |
| 外側のエラー・案内 | Popover やダイアログが外側を `aria-hidden` にする部品では、live region を残す印を付ける | D-134・D-135・各 example の README |

具体的な属性の当て方と部品ごとの差分は、[react-aria-combobox](react-aria-combobox/README.md) と
[shadcn-baseui-command](shadcn-baseui-command/README.md) の README に置く。

### カレンダー

カレンダーは候補リストの中の 1 行に置き、読めないときも残す（D-005・D-080）。
キーは APG の Date Picker Dialog と同じにし（D-081）、開いたらカレンダーの中（欄の日。無ければ今日）へ、
閉じたら欄へフォーカスを戻す。候補リストの間はフォーカスを文字欄に残す（D-082）。
キーの説明（ヒント）は出さない（D-083）。

カレンダーの列の並びは表示の週（`week-start`）、言葉が指す週は読みの週（`week-reckoning`）で決める（D-091・D-099）。
どちらも [`data/policies.yaml`](../data/policies.yaml) の `choices` が正本。
部品ごとの差分（Home/End の補正、dialog を閉じた後のフォーカス、Base UI の `modal=false` など）は
各 example の README に置く。

参照実装は、元のアプリの `DateSuggestInput.tsx`（shadcn の Popover・Calendar に依存）。
このリポジトリには入れていない。

## 部品を配らない境界

hizuke が配るのは読み取りのロジックだけ（D-120）。上の「core が渡すもの」と policy・暦のプラグイン・
decision モデルの差し込み口・WebMCP の tool 定義までを持ち、入力欄の部品（headless の hook や
combobox そのもの）は作らない。日付以外の型へは広げない（D-121）。

入力欄の role・フォーカス・キー・ARIA の土台は既存の combobox が持つ（D-120）。
部品だけでは足りない開閉の契機・キーの透過・IME・外側の ARIA・カレンダーのフォーカスは、
各 example の薄いラッパーが補う（D-134・D-135）。指針の値はこの文書の 4 軸の設定表と正本から引き、
example ごとの実装メモはそれぞれの README に置く。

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
